"""Stage reviewed, Russian translated external telecom examples for a human review.
Input: JSONL with text_ru, intent, source, source_id, group_id, license, split.
This is intentionally an offline importer, not a scraper or automatic production deployment.
"""
import argparse
import json
import re
from collections import defaultdict
from pathlib import Path
from app.support_model import ANCHORS, TRAIN, normalize

SOURCES = {"bitext": "CDLA-Sharing-1.0", "talkmap": "MIT", "internal-approved": "approved"}
PII = re.compile(r"https?://|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:\d[\s()+.-]*){7,}", re.I)

def stage(input_path, output_path):
    if output_path.exists():
        raise ValueError("Output already exists; choose a fresh path")
    data = {"train": defaultdict(list), "validation": defaultdict(list), "test": defaultdict(list)}
    seen = {tuple(normalize(text)) for texts in TRAIN.values() for text in texts}
    holdout = json.loads(Path(__file__).with_name("support-holdout.json").read_text(encoding="utf-8"))
    seen.update(tuple(normalize(text)) for texts in holdout.values() for text in texts)
    groups = {}
    provenance = []
    with input_path.open(encoding="utf-8") as handle:
        for i, line in enumerate(handle, 1):
            if not line.strip():
                continue
            row = json.loads(line)
            required = ("text_ru", "intent", "source", "source_id", "group_id", "license", "split")
            if not isinstance(row, dict) or any(not isinstance(row.get(k), str) or not row[k].strip() for k in required):
                raise ValueError(f"Line {i}: invalid schema")
            label, text, source, split = (row[k] for k in ("intent","text_ru","source","split"))
            if label not in ANCHORS or source not in SOURCES or row["license"] != SOURCES[source] or split not in data:
                raise ValueError(f"Line {i}: unapproved label, source, license or split")
            if len(text) > 500 or not re.search("[а-яё]", text, re.I) or PII.search(text):
                raise ValueError(f"Line {i}: invalid or potentially identifying text")
            group = (source, row["group_id"])
            if group in groups and groups[group] != split:
                raise ValueError(f"Line {i}: group crosses splits")
            groups[group] = split
            key = tuple(normalize(text))
            if not key or key in seen:
                continue
            if not any(set(anchor) <= set(key) for anchor in ANCHORS[label]):
                raise ValueError(f"Line {i}: no reviewed topic anchor; revise taxonomy first")
            seen.add(key)
            data[split][label].append(text)
            provenance.append({k: row[k] for k in required if k != "text_ru"})
    result = {"splits": data, "provenance": provenance,
              "warning": "Human privacy/licensing review is still required. No runtime model was changed."}
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print({split: sum(map(len, labels.values())) for split, labels in data.items()})

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    stage(args.input, args.output)
