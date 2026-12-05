"""Synthetic validation after Backend filtering. Use --live to enable model calls."""
import argparse
import json
import statistics
import subprocess
import time
from collections import Counter
from pathlib import Path
from unittest.mock import patch
from app.classifier import classify

CASES = {
    "internet": ["На телефоне интернет перестал работать", "Мобильные данные включены, сайты не открываются"],
    "tariff": ["Напомните мой тариф", "По какому плану я обслуживаюсь?"],
    "no_connection": ["На даче нет сигнала", "Симка не видит сеть"],
    "charges": ["Почему списали деньги в пятницу?", "Куда ушли средства со счёта?"],
    "payment_missing": ["Платёж не зачислен уже час", "Вчера оплатил, а на счету пусто"],
    "block_number": ["Как заблокировать номер после кражи?", "Снимите блокировку с симки"],
    "slow_internet": ["Очень медленный интернет по вечерам", "Видео еле грузится"],
    "change_tariff": ["Хочу сменить тариф на другой", "Как перейти на более дешёвый план?"],
    "deactivate": ["Отключите услугу на моём номере", "Можно убрать подписку прямо сейчас?"],
    "roaming": ["У вас работает роуминг в Китае?", "Сколько стоит звонок за границей?"],
    "settings": ["Как настроить режим модема?", "Где указать APN для телефона?"],
    "charge_date": ["Когда спишут абонплату за месяц?", "Интересует дата следующего списания"],
    "package": ["Какой у меня остаток трафика?", "Сколько гигабайт осталось до конца месяца?"],
    "activate": ["Подключите пакет интернета до завтра", "Добавьте услугу мобильный интернет"],
    "balance": ["Как посмотреть баланс номера?", "Сколько сейчас денег на телефоне?"],
    "unclear": ["Добрый вечер! Можно вопрос?", "Меня зовут Антон"],
    "off_topic": ["Посоветуй фильм про космос", "Расскажи шутку про кота"],
    "handoff": ["Хочу вернуть ошибочный платеж", "Нужен перенос номера от другого оператора"],
}


def evaluate():
    pairs = [(label, text) for label, texts in CASES.items() for text in texts]
    js = """import { classifyInput } from './backend/src/security.js';
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    console.log(JSON.stringify(JSON.parse(input).map(classifyInput)));"""
    words = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", js],
        cwd=Path(__file__).resolve().parents[1],
        input=json.dumps([message for _, message in pairs]).encode(),
    ))
    counts, sources, latency = Counter(), Counter(), []
    for (label, message), filtered in zip(pairs, words, strict=True):
        start = time.monotonic()
        result = classify(filtered)
        latency.append(time.monotonic() - start)
        intent = result["intent"]
        counts[label, intent] += 1
        sources[result["source"]] += 1
        if label != intent:
            print(label, "->", intent, message)

    scores = {
        label: 2 * counts[label, label] / sum(
            count * ((expected == label) + (actual == label))
            for (expected, actual), count in counts.items()
        )
        for label in CASES
    }
    case_scores = [score for label, score in scores.items() if label not in ("unclear", "off_topic", "handoff")]
    print(f"Correct {sum(counts[label, label] for label in CASES)}/{len(pairs)}")
    print(f"Macro-F1 (18): {statistics.mean(scores.values()):.3f}")
    print(f"Macro-F1 (15 case intents): {statistics.mean(case_scores):.3f}")
    print(f"Sources: {dict(sources)}, median ms: {1000 * statistics.median(latency):.2f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Allow the configured model API to be called")
    if parser.parse_args().live:
        evaluate()
    else:
        with patch("app.classifier._fallback", return_value="unclear"):
            evaluate()
