"""Operator support topics and checked facts. No subscriber data belongs here."""
import json
import re
from collections import Counter
from math import sqrt

from .gigachat import complete, provider_config


FAQ = {
    "dispute_help": (
        "Проверьте детализацию списаний. Возврат, отмену операции и корректировку баланса рассматривает оператор.",
        ("как оспорить списание", "куда обратиться по поводу двойного списания",
         "что делать если оплату за тариф сняли два раза", "как подать претензию на списание",
         "как оспаривают начисление за связь", "кто рассматривает спорное списание"),
    ),
    "sim_safety": (
        "При потере телефона свяжитесь с оператором. Блокировку и восстановление SIM оператор проводит после проверки личности.",
        ("что делать если украли телефон", "что делать если потерял симку",
         "как защитить сим при потере телефона", "куда обратиться если потерял телефон",
         "как восстановить сим после кражи", "порядок восстановления утерянной сим"),
    ),
    "payment_help": (
        "Для пополнения используйте официальный кабинет. Если деньги списались, а баланс не обновился, проверьте статус платежа и сохраните чек для оператора.",
        ("как проверить статус пополнения", "где посмотреть зачисление оплаты",
         "как узнать прошла ли оплата", "где проверить поступление средств",
         "где посмотреть статус платежа", "как проверить оплату счета"),
    ),
    "apn_help": (
        "Откройте настройки мобильной сети и проверьте точку доступа APN. Сверьте параметры со справкой МОТИВ для вашего устройства.",
        ("где находится настройка apn", "где найти точку доступа в телефоне",
         "как посмотреть параметры точки доступа", "где открыть настройки мобильной сети",
         "где в телефоне посмотреть apn", "как проверить настройки точки доступа"),
    ),
}

FACTS = {
    **{key: text for key, (text, _) in FAQ.items()},
    "whitelist": "Доступ ограничен списком разрешённых ресурсов. Срок снятия ограничения неизвестен.",
    "cooldown": "Для SIM действует временное ограничение. Для восстановления доступа нужна проверка.",
    "unpaid": "Абонплата ещё не списалась. Размер необходимого пополнения, если оно требуется, указан сервером отдельно.",
    "package_empty": "Пакет трафика исчерпан. Доступные варианты восстановления показаны в карточке.",
    "negative_balance": "Баланс отрицательный, это влияет на доступ в интернет. Сумма пополнения указана сервером.",
    "no_mobile_internet": "Услуга мобильного интернета отключена. Условия доступны в карточке предложения, если оно показано.",
    "limited_internet": "Подключён режим ограниченного доступа. Доступные действия указаны в интерфейсе.",
    "normal": "Биллинг не выявил ограничения. Имеет смысл проверить настройки точки доступа.",
    "account": "Данные по номеру проверены. В карточке показаны доступные данные тарифа, баланса и пакета.",
    "charges": "В карточке показаны найденные операции по номеру. Спорные начисления рассматривает оператор.",
    "service": "Цена и условия показаны в карточке. Изменение требует согласия и подтверждения, статус пока не менялся.",
    "roaming": "Информация зависит от страны и тарифа. Актуальные условия нужно сверять с официальным справочником МОТИВ.",
    "settings": "Проверьте точку доступа APN в настройках мобильной сети. Параметры зависят от устройства.",
    "unclear": "Уточни, какой вопрос по связи, тарифу, оплате или услугам хочет решить абонент.",
    "off_topic": "Помогаю с мобильной связью МОТИВ. Предложи задать вопрос о связи.",
}

FOCUS = {
    "balance": "баланс", "tariff": "тариф", "package": "остаток пакета",
    "charge_date": "следующее списание", "no_connection": "доступность связи",
    "slow_internet": "медленный интернет",
}


def _features(text):
    normalized = " ".join(re.findall(r"[а-я]+|apn", text.casefold().replace("ё", "е")))
    if not normalized:
        return Counter()
    padded = f" {normalized} "
    return Counter(padded[i:i + 3] for i in range(len(padded) - 2))


def _unit(text):
    features = _features(text)
    norm = sqrt(sum(count * count for count in features.values()))
    return {key: count / norm for key, count in features.items()}


# Fit a small local example-based classifier on synthetic paraphrases at startup.
_EXAMPLES = [(topic, _unit(example)) for topic, (_, examples) in FAQ.items() for example in examples]


def faq_intent(text):
    query = _unit(text)
    scores = dict.fromkeys(FAQ, 0.0)
    for topic, example in _EXAMPLES:
        score = sum(weight * query.get(key, 0) for key, weight in example.items())
        scores[topic] = max(score, scores[topic])
    ranked = sorted(scores, key=scores.get, reverse=True)
    best, second = ranked[:2]
    return best if scores[best] >= 0.57 and scores[best] - scores[second] >= 0.14 else None


def explain(scenario, focus=None, question=None):
    config = provider_config(oauth_only=True)
    if not config or not isinstance(scenario, str) or scenario not in FACTS:
        return None
    subject = FOCUS.get(focus, "") if isinstance(focus, str) else ""
    output = complete(config, [
        {"role": "system", "content": (
            "Ты помощник поддержки МОТИВ. Сформулируй одно короткое пояснение абоненту естественным русским языком. "
            "Используй только факты из сообщения. Не добавляй суммы, сроки, ссылки, контакты, инструкции для оплаты "
            "или передачи кодов и личных данных. Не утверждай, что выполнил действие. Только обычный текст."
        )},
        {"role": "user", "content": json.dumps({
            "facts": FACTS[scenario], "focus": subject,
            "question": question[:240] if isinstance(question, str) else "",
        }, ensure_ascii=False)},
    ], max_tokens=125, temperature=0.35)
    if not output:
        return None
    text = " ".join(output.split())
    letters = text.replace("APN", "апн").replace("SIM", "сим")
    if not 20 <= len(text) <= 300 or not re.fullmatch(r"[А-Яа-яЁё«» ,.!?:;—–()\-]+", letters):
        return None
    forbidden = (
        r"парол|паспорт|банковск|переведите|пришлите|отправьте|сообщите.{0,30}код|ссылк|гарантир|"
        r"подключил|отключил|вернул|заблокировал|оплатил|рубл|копеек|копейк|тысяч|миллион"
    )
    if re.search(forbidden, text, re.I):
        return None
    return text
