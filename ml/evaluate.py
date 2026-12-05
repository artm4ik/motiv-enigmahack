"""Reproducible local smoke evaluation, separate from the organizers' hidden data."""
import os
import json
import subprocess
from pathlib import Path
import statistics
import time
from collections import Counter
from unittest.mock import patch

from app.classifier import classify


CASES = [
    ("Сеть показывает LTE, но сайты не грузятся", "internet"),
    ("Не работает инет", "internet"),
    ("Как называется мой тариф?", "tariff"),
    ("Нет сигнала на телефоне", "no_connection"),
    ("Почему вчера сняли деньги?", "charges"),
    ("Пополнение не поступило", "payment_missing"),
    ("Хочу разблокировать номер", "block_number"),
    ("После обеда всё тормозит", "slow_internet"),
    ("Можно перейти на другой тариф?", "change_tariff"),
    ("Уберите подписку с номера", "deactivate"),
    ("Сколько стоит связь за рубежом?", "roaming"),
    ("Как раздать интернет с телефона?", "settings"),
    ("Когда спишут абонплату?", "charge_date"),
    ("Сколько гигабайт осталось?", "package"),
    ("Добавьте пакет на три гигабайта", "activate"),
    ("Сколько денег на счёте?", "balance"),
    ("Помогите, пожалуйста", "unclear"),
    ("Какой фильм посмотреть?", "off_topic"),
    ("Верните ошибочный платёж", "handoff"),
    ("Какая погода и почему сняли деньги?", "charges"),
]

CHECK_CASES = [
    ("Алло, на улице нет сети", "no_connection"),
    ("Здравствуйте, остаток гигабайт интересует", "package"),
    ("Интернет совсем медленный", "slow_internet"),
    ("Интернет пропал утром", "internet"),
    ("Не подскажете, какой тариф сейчас?", "tariff"),
    ("За что списали со счета?", "charges"),
    ("Хочу поменять тариф сегодня", "change_tariff"),
    ("Можно заблокировать номер?", "block_number"),
    ("Оплатил, деньги так и не дошли", "payment_missing"),
    ("Как пользоваться телефоном в роуминге?", "roaming"),
    ("Нужны настройки APN", "settings"),
    ("Когда спишут деньги за месяц?", "charge_date"),
    ("Добрый вечер, какой баланс?", "balance"),
    ("Отключите мобильный интернет", "deactivate"),
    ("Подключите пакет интернета", "activate"),
    ("Здравствуйте, специалист", "unclear"),
    ("Дай рецепт супа", "off_topic"),
    ("Верните деньги за вчера", "handoff"),
]


FINAL_CASES = [
    ("Со вчера не работает интернет на даче", "internet"),
    ("Как узнать название тарифа?", "tariff"),
    ("Нет связи второй день", "no_connection"),
    ("Ребята, куда делись деньги?", "charges"),
    ("Внесла через терминал, средства не пришли", "payment_missing"),
    ("Потерял телефон, заблокируйте номер", "block_number"),
    ("Видео постоянно зависает, скорость упала", "slow_internet"),
    ("Хочу сменить тариф с понедельника", "change_tariff"),
    ("Можно убрать эту услугу?", "deactivate"),
    ("Будут ли работать звонки за границей?", "roaming"),
    ("Подскажите настройки режима модема", "settings"),
    ("Какая дата списания абонплаты?", "charge_date"),
    ("Сколько гб у меня в пакете?", "package"),
    ("Подключите мобильный интернет, пожалуйста", "activate"),
    ("Баланс сейчас положительный?", "balance"),
    ("Добрый день", "unclear"),
    ("Посоветуй сериал на выходные", "off_topic"),
    ("Верните ошибочный платеж на карту", "handoff"),
]


def measure(cases):
    counts = Counter()
    timings = []
    with patch.dict(os.environ, {"GIGACHAT_CREDENTIALS": "", "ML_BASE_URL": "", "ML_MODEL": ""}):
        for text, expected in cases:
            start = time.perf_counter()
            actual = classify(text)["intent"]
            timings.append((time.perf_counter() - start) * 1000)
            counts[expected, actual] += 1
            if expected != actual:
                print(f"{expected} -> {actual}: {text}")
    labels = sorted({label for pair in counts for label in pair})
    scores = []
    for label in labels:
        support = sum(n for (a, _), n in counts.items() if a == label)
        predicted = sum(n for (_, b), n in counts.items() if b == label)
        scores.append(2 * counts[label, label] / (support + predicted))
    print(f"n={len(cases)} correct={sum(counts[k,k] for k in labels)} "
          f"macro-F1={statistics.mean(scores):.3f} median_local_ms={statistics.median(timings):.3f}")


if __name__ == "__main__":
    print("Development examples, raw input")
    measure(CASES)
    print("Same examples, backend vocabulary filter")
    program = """
        import {classifyInput} from './backend/src/security.js';
        let input = '';
        for await (const chunk of process.stdin) input += chunk;
        console.log(JSON.stringify(JSON.parse(input).map(classifyInput)));
    """
    cases = CASES + CHECK_CASES + FINAL_CASES
    inputs = subprocess.check_output(
        ["node", "--input-type=module", "-e", program],
        cwd=Path(__file__).resolve().parents[1],
        input=json.dumps([text for text, _ in cases]).encode(),
    )
    filtered = [(text, expected) for text, (_, expected) in zip(json.loads(inputs), cases, strict=True)]
    measure(filtered[:len(CASES)])
    boundary = len(CASES) + len(CHECK_CASES)
    print("Regression set, backend vocabulary filter")
    measure(filtered[len(CASES):boundary])
    print("Final local synthetic set, backend vocabulary filter")
    measure(filtered[boundary:])
