import re

from .gigachat import complete, provider_config
from .support import FAQ, faq_intent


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


def _fallback(text):
    answer = complete(provider_config(), [
        {"role": "system", "content": "Верни ровно одну метку намерения из списка: " + ", ".join(sorted(INTENTS))},
        {"role": "user", "content": text},
    ], max_tokens=22, temperature=0.1)
    intent = answer.lower() if answer else "unclear"
    return intent if intent in INTENTS else "unclear"


def classify(text, previous=None):
    normalized = text.casefold().replace("ё", "е")
    if re.match(r"^(как|где|что делать|куда обратиться|кто|порядок)\b", normalized):
        topic = faq_intent(normalized)
        if topic:
            return {"intent": topic, "source": "examples", "guidance": FAQ[topic][0]}
    for intent, pattern in RULES:
        if re.search(pattern, normalized):
            return {"intent": intent, "source": "rules"}
    if previous == "roaming" and re.fullmatch(r"а?\s*в\s+[а-я-]+[?!. ]*", normalized.strip()):
        return {"intent": "roaming", "source": "context"}
    words = [word for word in re.findall(r"[а-я]+", normalized) if word in MODEL_WORDS]
    if not words:
        return {"intent": "unclear", "source": "rules"}
    intent = _fallback(" ".join(words))
    return {"intent": intent, "source": "fallback" if intent != "unclear" else "unresolved"}
