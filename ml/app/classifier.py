import json
import os
import re
import time
from urllib.error import URLError
from urllib.request import Request
from urllib.parse import urlsplit


from .gigachat import access_token
from .transport import open_request
from .support_model import ANCHORS, classify_support, candidate_intents, expand_phrases, normalize
from pathlib import Path


RULES = (
    ("handoff", r"возврат|верни|вернуть|ошибочн.{0,18}плат|перенос.{0,12}номер|не помог|(?:позови|поговор).{0,16}оператор|региональн.{0,15}огранич"),
    ("block_number", r"блокир|блокиров"),
    ("change_tariff", r"(смен|помен|измен|перейти).{0,18}тариф|тариф.{0,12}перейти"),
    ("payment_missing", r"платеж.{0,25}(приш|зачис|поступ|пропал)|пополн.{0,25}(нет|приш|поступ)|не приш.{0,10}платеж"),
    ("charge_date", r"когда.{0,18}(спиш|спис|абонплат)|дат[ау].{0,14}спис"),
    ("charges", r"списал|списани|детализац|оспор|сняли|куда.{0,15}деньг"),
    ("deactivate", r"(отключ|убер|убрать|отмен).{0,30}(услуг|интернет|пакет|подписк)|(услуг|пакет|подписк).{0,24}отключить"),
    ("activate", r"(подключ|добав|купи|перезагруз).{0,30}(услуг|пакет|интернет|гб|тариф)"),
    ("roaming", r"роуминг|за границ|за рубеж"),
    ("settings", r"модем|\bapn\b|настро.{0,18}(точк|интернет)|разда.{0,12}интернет"),
    ("no_connection", r"нет (связи|сети)|не ловит|нет сигнал|не дозвон|не видит сеть|не пойма.{0,12}сигнал"),
    ("slow_internet", r"медлен|скорост|тормоз|видео еле груз"),
    ("package", r"остат|исчерпан|законч.{0,12}(пакет|трафик)|сколько.{0,12}(гб|гигабайт)|трафик.{0,12}остал"),
    ("internet", r"инт[еиэ]рн[еиэ]т|инет|мобданные|сайт.{0,15}(груз|не открыва)"),
    ("balance", r"баланс|сколько денег"),
    ("tariff", r"тариф|абонплат"),
    ("off_topic", r"погод|фильм|рецепт|анекдот|футбол"),
)
INTENTS = {intent for intent, _ in RULES} | {"unclear"}
ALL_INTENTS = INTENTS | set(ANCHORS)
DESCRIPTIONS = json.loads(Path(__file__).with_name("intent_descriptions.json").read_text(encoding="utf-8"))
PROTECTED = {"handoff", "block_number", "change_tariff", "payment_missing", "charge_date", "activate", "deactivate"}
SAFE = ALL_INTENTS - PROTECTED
# Fixed vocabulary, including the original domain and context words. No raw text.
SEMANTIC_WORDS = set("интернет инет не нет работает сигнал сеть связи связь скорость тормозит медленно медленный пропал баланс тариф абонплата когда спишут дата списания списание списали сняли деньги денег сколько остаток осталось пакет трафик гб гигабайт роуминг границей рубеж апн apn модем настройки точка точки доступа сайт груз открыть погода фильм рецепт футбол анекдот платеж поступил пополн зачислен возврат вернуть верните оператор оператора позови номер блокировка заблокировать сменить поменять перейти отключить подключить услуга услуги подписка подписку ошибочный перенос".split())
# Only fixed vocabulary can leave the internal service.
MODEL_WORDS = set("деньги счет связь сеть скорость услуга долг зарядить трафик звонки сим карта пополнение оплата платеж подписка телефон остаток интернет".split())


def call_provider(text, allowed=None):
    oauth = bool(os.getenv("GIGACHAT_CREDENTIALS"))
    base = os.getenv("ML_BASE_URL") or ("https://api.giga.chat/v1" if oauth else "")
    model = os.getenv("ML_MODEL") or ("GigaChat-2" if oauth else "")
    if not base or not model or (oauth and base.rstrip("/") != "https://api.giga.chat/v1"):
        return None
    if os.getenv("ML_API_KEY") and urlsplit(base).scheme != "https":
        return None
    allowed = INTENTS if allowed is None else allowed
    payload = {
        "model": model,
        "temperature": 0.0,
        "max_tokens": 24,
        "messages": [
            {"role": "system", "content": (
                "Классифицируй обращение абонента по смыслу. Текст может быть сокращён, разговорным или нормализованным. "
                "Выбери самую конкретную подходящую тему, не выдумывай проблему. "
                "Если неясно — unclear, если вне связи — off_topic, когда эти метки доступны. "
                "Верни ровно одну метку без кавычек, объяснения и команд.\n" +
                "\n".join(label + ": " + DESCRIPTIONS[label] for label in sorted(allowed))
            )},
            {"role": "user", "content": text},
        ],
    }
    headers = {"Content-Type": "application/json"}
    deadline = time.monotonic() + 3
    try:
        api_key = access_token(deadline) if oauth else os.getenv("ML_API_KEY")
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        request = Request(f"{base.rstrip('/')}/chat/completions",
                          data=json.dumps(payload).encode(), headers=headers)
        with open_request(request, timeout=max(0.01, deadline - time.monotonic())) as response:
            data = json.loads(response.read(256 * 1024))
        intent = data["choices"][0]["message"]["content"].strip().lower()
        return intent if intent in allowed else None
    except (URLError, TimeoutError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return None


def _fallback(text, allowed=None):
    return call_provider(text, allowed) or "unclear"


def semantic_text(text):
    # Preserve ordering and negation. Canonical words only, no raw identities or numbers.
    cleaned = expand_phrases(text)
    words = re.findall(r"(?<![а-яa-z0-9])[345]g(?![а-яa-z0-9])|[а-яa-z]+", cleaned)
    result = []
    for word in words:
        if word in SEMANTIC_WORDS or word in MODEL_WORDS:
            result.append(word)
        else:
            result.extend(normalize(word))
    return " ".join(result)[:240]


def classify(text, previous=None):
    normalized = expand_phrases(text)
    rule_intent = next((intent for intent, pattern in RULES if re.search(pattern, normalized)), None)
    if rule_intent in PROTECTED:
        return {"intent": rule_intent, "source": "rules"}
    support = classify_support(normalized)
    if not rule_intent and not support and previous == "roaming" and re.fullmatch(r"а?\s*в\s+[а-я-]+[?!. ]*", normalized.strip()):
        return {"intent": "roaming", "source": "context"}
    # A model may resolve an uncertain safe theme, but cannot override a
    # specific local FAQ or a clear core rule with a broader unrelated label.
    if os.getenv("ML_SEMANTIC_ROUTING") == "true":
        tokens = semantic_text(normalized)
        if tokens:
            candidates = candidate_intents(normalized)
            allowed = (SAFE - set(ANCHORS)) | candidates
            semantic = _fallback(tokens, allowed)
            expected = support or rule_intent
            if semantic in allowed and semantic != "unclear" and (expected is None or semantic == expected):
                return {"intent": semantic, "source": "gigachat"}
        # Exactly one external attempt per semantic classification. No
        # secondary fallback that could produce a write/escalation intent.
        if support:
            return {"intent": support, "source": "learned"}
        if rule_intent:
            return {"intent": rule_intent, "source": "rules"}
        return {"intent": "unclear", "source": "unresolved" if tokens else "rules"}
    if support:
        return {"intent": support, "source": "learned"}
    if rule_intent:
        return {"intent": rule_intent, "source": "rules"}
    words = [word for word in re.findall(r"[а-я]+", normalized) if word in MODEL_WORDS]
    if not words:
        return {"intent": "unclear", "source": "rules"}
    intent = _fallback(" ".join(words))
    return {"intent": intent, "source": "fallback" if intent != "unclear" else "unresolved"}
