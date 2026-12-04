import json
import os
import re
from urllib.error import URLError
from urllib.request import Request, urlopen


RULES = (
    ("handoff", r"верни|верну[тл]|возврат|ошибочн.{0,15}плат|перенос.{0,12}номер|позови.{0,12}оператор|не помог"),
    ("account", r"дат[ау].{0,12}списан|когда.{0,12}спиш"),
    ("charges", r"списал[иаось]*|списание|детализац|оспорить|куда.{0,12}деньг"),
    ("deactivate", r"(отключ|убер).{0,30}(услуг|интернет|пакет)"),
    ("activate", r"(подключ|добав).{0,30}(услуг|интернет|пакет|гб)"),
    ("internet", r"инт[еи]рн[еи]т|онлайн|мобил.{0,10}данн|сайт.{0,12}груз"),
    ("account", r"баланс|тариф|остат[ок]|абонплат"),
)
INTENTS = {intent for intent, _ in RULES} | {"unclear"}


def _fallback(text):
    base = os.getenv("ML_BASE_URL")
    model = os.getenv("ML_MODEL")
    if not base or not model:
        return "unclear"
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "Верни ровно одну метку намерения из списка: " + ", ".join(sorted(INTENTS))},
            {"role": "user", "content": text},
        ],
    }
    headers = {"Content-Type": "application/json"}
    api_key = os.getenv("ML_API_KEY")
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    request = Request(f"{base.rstrip('/')}/chat/completions",
                      data=json.dumps(payload).encode(), headers=headers)
    try:
        with urlopen(request, timeout=3) as response:
            data = json.loads(response.read(256 * 1024))
        intent = data["choices"][0]["message"]["content"].strip().lower()
        return intent if intent in INTENTS else "unclear"
    except (URLError, TimeoutError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return "unclear"


def classify(text):
    normalized = text.casefold().replace("ё", "е")
    for intent, pattern in RULES:
        if re.search(pattern, normalized):
            return {"intent": intent, "source": "rules"}
    if len(normalized.split()) <= 1:
        return {"intent": "unclear", "source": "rules"}
    return {"intent": _fallback(text), "source": "fallback"}
