"""Regression checks for the local learned model, both raw and live-filtered text.
Synthetic examples are not an independent real-world test set.
"""
import json
import statistics
import subprocess
import time
from collections import Counter
from pathlib import Path
from unittest.mock import patch
from app.classifier import classify
from app.support_model import ANCHORS, TRAIN, normalize

ROOT = Path(__file__).resolve().parents[1]
HOLDOUT = json.loads((ROOT / "ml/support-holdout.json").read_text(encoding="utf-8"))
KB = json.loads((ROOT / "backend/src/support-knowledge.json").read_text(encoding="utf-8"))
assert set(ANCHORS) == set(TRAIN) == set(HOLDOUT) == set(KB)
assert (ROOT / "backend/src/support-lexicon.json").read_bytes() == (ROOT / "ml/app/support_lexicon.json").read_bytes()
assert not set(text for texts in TRAIN.values() for text in texts) & set(text for texts in HOLDOUT.values() for text in texts)

def filtered(messages):
    js = """import { classifyInput } from './backend/src/security.js';
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    console.log(JSON.stringify(JSON.parse(input).map(classifyInput)));"""
    return json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", js], cwd=ROOT,
        input=json.dumps(messages, ensure_ascii=False).encode(), timeout=20))

def evaluate(data, use_filter):
    pairs = [(label, text) for label, texts in data.items() for text in texts]
    messages = [text for _, text in pairs]
    inputs = filtered(messages) if use_filter else messages
    counts, latencies, sources = Counter(), [], Counter()
    training_keys = {tuple(normalize(text)) for texts in TRAIN.values() for text in texts}
    novel, novel_correct = 0, 0
    for (expected, original), text in zip(pairs, inputs, strict=True):
        start = time.perf_counter()
        result = classify(text)
        latencies.append((time.perf_counter() - start) * 1000)
        actual = result["intent"]
        counts[expected, actual] += 1
        sources[result["source"]] += 1
        if tuple(normalize(text)) not in training_keys:
            novel += 1
            novel_correct += actual == expected
        if actual != expected:
            print(f"{expected} -> {actual}: {original!r} ({text!r})")
    labels = sorted({label for pair in counts for label in pair})
    f1 = statistics.mean(
        2 * counts[label, label] / sum(n * ((a == label) + (b == label)) for (a, b), n in counts.items())
        for label in labels)
    correct = sum(counts[label, label] for label in labels)
    print(f"{'live-filtered' if use_filter else 'raw'}: {correct}/{len(pairs)}, Macro-F1={f1:.3f}, "
          f"novel normalized {novel_correct}/{novel}, median={statistics.median(latencies):.3f} ms, sources={dict(sources)}")
    assert correct == len(pairs)
    assert sources["learned"] == len(pairs)

def safety():
    cases = {
        "не работает интернет": "internet",
        "подключите пакет интернета": "activate",
        "отключите мобильный интернет": "deactivate",
        "верните ошибочный платеж": "handoff",
        "позови оператора": "handoff",
        "платеж не зачислен": "payment_missing",
        "потерял телефон заблокируйте номер": "block_number",
        "какая погода": "off_topic",
        "добрый день": "unclear",
        "сим": "unclear",
        "телефон": "unclear",
        "интернет": "internet",
    }
    for raw, value in zip(cases, filtered(list(cases)), strict=True):
        assert classify(value)["intent"] == cases[raw], (raw, value, classify(value))
    print(f"Protected legacy and abstention cases: {len(cases)}/{len(cases)}")

if __name__ == "__main__":
    with patch("app.classifier._fallback", return_value="unclear"):
        print(f"Training examples: {sum(map(len, TRAIN.values()))}, added labels: {len(ANCHORS)}")
        evaluate(HOLDOUT, False)
        evaluate(HOLDOUT, True)
        safety()
