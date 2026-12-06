"""Read-only telecom intent model: supervised TF-IDF nearest-prototype classifier.
Fit only on reviewed local examples. The legacy core intents remain separately guarded.
No network, raw personal data retention, model downloads, or executable model files.
"""
import json
import math
import re
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
LEX = json.loads((HERE / "support_lexicon.json").read_text(encoding="utf-8"))
ANCHORS = json.loads((HERE / "support_labels.json").read_text(encoding="utf-8"))
TRAIN = json.loads((HERE / "support_train.json").read_text(encoding="utf-8"))
ALIASES = LEX["aliases"]
EXACT = set(LEX["exact"])
CANONICAL = {value for _, value in ALIASES}
EXACT_MAP = dict(ALIASES)


def expand_phrases(text):
    text = text.casefold().replace("ё", "е")
    text = re.sub(r"https?://\S+|\S+@\S+", " ", text)
    for phrase, replacement in LEX.get("phrases", []):
        text = re.sub(r"(?<![а-яa-z0-9])" + re.escape(phrase) + r"(?![а-яa-z0-9])", replacement, text)
    return text


def normalize(text):
    text = expand_phrases(text)
    text = re.sub(r"\bwi[- ]fi\b", "wifi", text)
    words = re.findall(r"(?<![a-zа-я0-9])[345]g(?![a-zа-я0-9])|[а-яa-z]+", text)
    result = []
    for word in words:
        if word in CANONICAL:
            result.append(word)
            continue
        if word in EXACT_MAP:
            result.append(EXACT_MAP[word])
            continue
        for prefix, canonical in ALIASES:
            if prefix not in EXACT and word.startswith(prefix):
                result.append(canonical)
                break
    return result[:100]


def features(words):
    return set(words) | {"~" + a + ":" + b for a, b in zip(words, words[1:])}


def candidate_intents(text):
    present = set(normalize(text))
    return {label for label, groups in ANCHORS.items()
            if any(set(group) <= present for group in groups)}


class SupportModel:
    def __init__(self, examples):
        # IDF fitted across training examples; no test examples participate.
        docs = [(label, features(normalize(text))) for label, texts in examples.items() for text in texts]
        df = Counter(feature for _, doc in docs for feature in doc)
        self.idf = {feature: 1 + math.log((1 + len(docs)) / (1 + n)) for feature, n in df.items()}
        self.prototypes = [(label, self.vector(doc)) for label, doc in docs if doc and label in ANCHORS]

    def vector(self, doc):
        weights = {f: self.idf[f] for f in doc if f in self.idf}
        norm = math.sqrt(sum(w * w for w in weights.values()))
        return {f: w / norm for f, w in weights.items()} if norm else {}

    def predict(self, text):
        words = normalize(text)
        candidates = candidate_intents(text)
        if not candidates:
            return None
        # A specific subtype should not be hidden by its parent topic.
        for specific, generic in (("sms_bank", "sms_receive"), ("imessage", "sms_send"),
                                  ("app_specific_data", "app_error"), ("lost_sim", "sim_missing")):
            if specific in candidates:
                candidates.discard(generic)
        query = self.vector(features(words))
        if not query:
            return None
        scores = {}
        for label, vector in self.prototypes:
            if label in candidates:
                score = sum(w * vector.get(f, 0) for f, w in query.items())
                scores[label] = max(score, scores.get(label, 0))
        ranked = sorted(scores.items(), key=lambda item: (-item[1], item[0]))
        if not ranked or ranked[0][1] < 0.25:
            return None
        if len(ranked) > 1 and ranked[0][1] - ranked[1][1] < 0.06:
            return None
        return ranked[0][0]


MODEL = SupportModel(TRAIN)


def classify_support(text):
    return MODEL.predict(text)
