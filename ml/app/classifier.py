import json
import os
import re
import time
from urllib.error import URLError
from urllib.request import Request
from urllib.parse import urlsplit


from .gigachat import access_token
from .transport import open_request
from .support_model import ANCHORS, classify_support, normalize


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
    ("internet", r"инт[еиэ]рн[еиэ]т|инет|сайт.{0,15}(груз|не открыва)"),
    ("balance", r"баланс|сколько денег"),
    ("tariff", r"тариф|абонплат"),
    ("off_topic", r"погод|фильм|рецепт|анекдот|футбол"),
)
INTENTS = {intent for intent, _ in RULES} | {"unclear"}
# Only fixed vocabulary can leave the internal service.
MODEL_WORDS = set("деньги счет связь сеть скорость услуга долг зарядить трафик звонки сим карта пополнение оплата платеж подписка телефон остаток интернет".split())


def _fallback(text, allowed=None):
    oauth = bool(os.getenv("GIGACHAT_CREDENTIALS"))
    base = os.getenv("ML_BASE_URL") or ("https://api.giga.chat/v1" if oauth else "")
    model = os.getenv("ML_MODEL") or ("GigaChat-2" if oauth else "")
    if not base or not model or (oauth and base.rstrip("/") != "https://api.giga.chat/v1"):
        return "unclear"
    if os.getenv("ML_API_KEY") and urlsplit(base).scheme != "https":
        return "unclear"
    allowed = INTENTS if allowed is None else allowed
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "Верни ровно одну метку намерения из списка: " + ", ".join(sorted(allowed))},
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
        return intent if intent in allowed else "unclear"
    except (URLError, TimeoutError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return "unclear"


def classify(text, previous=None):
    normalized = text.casefold().replace("ё", "е")
    # Keep the existing transactional/escalation rules ahead of optional FAQ routing.
    rule_intent = next((intent for intent, pattern in RULES if re.search(pattern, normalized)), None)
    if rule_intent in {"handoff", "block_number", "change_tariff", "payment_missing", "charge_date", "activate", "deactivate"}:
        return {"intent": rule_intent, "source": "rules"}
    support = classify_support(normalized)
    # Optional semantic-first mode: model participates even when a generic rule
    # matched. It can only select a public FAQ or read-only account/diagnostic route.
    # No external text or model-generated parameters are returned to Backend.
    if os.getenv("ML_SEMANTIC_ROUTING") == "true":
        safe = set(ANCHORS) | {"internet", "balance", "tariff", "package", "charges",
                               "no_connection", "slow_internet", "settings", "roaming", "off_topic", "unclear"}
        tokens = normalize(normalized)
        # Discard unknown words, digits, URLs and credentials. Only the closed
        # vocabulary reaches the provider, including in the demo route.
        if tokens:
            semantic = _fallback(" ".join(tokens), safe)
            if semantic in safe and semantic != "unclear":
                # A known core read route must not be replaced by an unrelated FAQ.
                if semantic in ANCHORS and semantic != support:
                    semantic = "unclear"
                if semantic != "unclear":
                    return {"intent": semantic, "source": "gigachat"}
    if support:
        return {"intent": support, "source": "learned"}
    if rule_intent:
        return {"intent": rule_intent, "source": "rules"}
    if previous == "roaming" and re.fullmatch(r"а?\s*в\s+[а-я-]+[?!. ]*", normalized.strip()):
        return {"intent": "roaming", "source": "context"}
    words = [word for word in re.findall(r"[а-я]+", normalized) if word in MODEL_WORDS]
    if not words:
        return {"intent": "unclear", "source": "rules"}
    intent = _fallback(" ".join(words))
    return {"intent": intent, "source": "fallback" if intent != "unclear" else "unresolved"}
