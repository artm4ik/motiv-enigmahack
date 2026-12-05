"""Frozen synthetic validation set; run from the repository root with node and Python."""
import json
import statistics
import subprocess
import time
from collections import Counter
from pathlib import Path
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
if __name__ == "__main__":
    pairs = [(label, text) for label, texts in CASES.items() for text in texts]
    js = """import {classifyInput} from './backend/src/security.js';
    let s='';for await(const c of process.stdin)s+=c;
    console.log(JSON.stringify(JSON.parse(s).map(classifyInput)));"""
    words = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js],
        cwd=Path(__file__).resolve().parents[1], input=json.dumps([s for _,s in pairs]).encode()))
    counts, sources, latency = Counter(), Counter(), []
    for (label,text), filtered in zip(pairs, words, strict=True):
        start=time.monotonic()
        result=classify(filtered)
        latency.append(time.monotonic()-start)
        counts[label,result["intent"]]+=1
        sources[result["source"]]+=1
        if label!=result["intent"]: print(label, "->", result["intent"], text)
    scores={k:2*counts[k,k]/sum(n*((a==k)+(b==k)) for (a,b),n in counts.items()) for k in CASES}
    print("Correct",sum(counts[k,k] for k in CASES),"/",len(pairs),"Macro-F1 (18)",round(statistics.mean(scores.values()),3),
          "Macro-F1 (15 case intents)",round(statistics.mean(v for k,v in scores.items() if k not in ("unclear","off_topic","handoff")),3),
          "sources",dict(sources),"median ms",round(1000*statistics.median(latency),2))
