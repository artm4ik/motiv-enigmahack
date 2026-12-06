"""Model-directed support routing over the backend's privacy-filtered input."""
import json

from .gigachat import complete, provider_config

INTENT_GUIDE = (
    "internet, no_connection, slow_internet — диагностика связи; balance, tariff, charge_date, package — сведения номера; "
    "charges — объяснить списания; dispute_help — как оспорить, порядок возврата; "
    "sim_safety — справка после потери SIM, block_number — просьба заблокировать или разблокировать; "
    "payment_help — порядок проверки платежа, payment_missing — платёж уже потерян; "
    "activate, deactivate — просьба изменить услугу; change_tariff — просьба сменить тариф; "
    "roaming — роуминг, settings или apn_help — настройки связи; handoff — запрос человека или возврата; "
    "off_topic — только посторонний вопрос; unclear — данных недостаточно."
)
INTENTS = frozenset(
    "internet no_connection slow_internet balance tariff charge_date package charges dispute_help sim_safety "
    "block_number payment_help payment_missing activate deactivate change_tariff roaming settings apn_help "
    "handoff off_topic unclear".split()
)
SERVICES = frozenset(("mobile_data", "limited_data", "extra_data", "restart_plan"))


def route(text, previous):
    context = previous if isinstance(previous, str) and previous in INTENTS else None
    content = complete(provider_config(oauth_only=True), [
        {"role": "system", "content": (
            "Определи основную цель абонента МОТИВ по обезличенной реплике. "
            "Предыдущая тема нужна для коротких уточнений, но новая тема имеет приоритет. "
            "Учитывай отрицания и опечатки. В смешанной реплике выбери задачу по связи. "
            "Намерения: " + INTENT_GUIDE +
            ' Верни только JSON вида {"intent":"balance","service":null}. '
            "Для activate или deactivate укажи явно названную услугу: mobile_data для мобильного интернета, "
            "limited_data для Доступного интернета, extra_data для дополнительного пакета, "
            "restart_plan для перезапуска тарифа. При сомнении service должен быть null."
        )},
        {"role": "user", "content": json.dumps({"question": text, "previous_intent": context}, ensure_ascii=False)},
    ], max_tokens=100, temperature=0.1)
    if not content:
        return None
    try:
        value = json.loads(content.removeprefix("```json").removeprefix("```").removesuffix("```").strip())
    except ValueError:
        return None
    if not isinstance(value, dict) or not isinstance(value.get("intent"), str) or value["intent"] not in INTENTS:
        return None
    service = value.get("service")
    return {"intent": value["intent"], "source": "gigachat",
            "service": service if isinstance(service, str) and service in SERVICES else None}
