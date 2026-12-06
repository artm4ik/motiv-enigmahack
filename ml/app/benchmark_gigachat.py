"""Real GigaChat benchmark using synthetic cases only. Run inside ML container.
No credentials, raw subscriber information or request headers are printed.
"""
import argparse
import json
import os
import statistics
import time
from collections import Counter
from pathlib import Path
from .classifier import ALL_INTENTS, SAFE, classify, call_provider, semantic_text

CASES = json.loads(Path(__file__).with_name("benchmark_cases.json").read_text(encoding="utf-8"))
LEGACY = set(CASES["original_48"])
def metrics(rows):
    labels = sorted({r["expected"] for r in rows} | {r["actual"] for r in rows})
    counts = Counter((r["expected"],r["actual"]) for r in rows)
    f1 = statistics.mean(2 * counts[k,k] / sum(n*((a==k)+(b==k)) for (a,b),n in counts.items()) for k in labels)
    times = sorted(r["ms"] for r in rows)
    return {"n":len(rows),"correct":sum(r["expected"]==r["actual"] for r in rows),
            "macro_f1":round(f1,4),"sources":dict(Counter(r["source"] for r in rows)),
            "p50_ms":round(statistics.median(times),1),"p95_ms":round(times[max(0, (95*len(times)+99)//100-1)],1)}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scope", choices=("48","60"), default="48")
    parser.add_argument("--per-label", type=int, choices=(1,3), default=3)
    parser.add_argument("--mode", choices=("hybrid","provider","both"), default="both")
    parser.add_argument("--pause", type=float, default=0.25)
    args = parser.parse_args()
    if not os.getenv("GIGACHAT_CREDENTIALS"):
        raise SystemExit("GIGACHAT_CREDENTIALS is not set")
    if os.getenv("ML_BASE_URL","").rstrip("/") not in ("","https://api.giga.chat/v1"):
        raise SystemExit("Benchmark requires official GigaChat endpoint")
    os.environ["ML_SEMANTIC_ROUTING"]="true"
    data = CASES["cases"]
    assert set(data)==ALL_INTENTS and len(LEGACY)==48
    labels = LEGACY if args.scope=="48" else ALL_INTENTS
    # Provider-only classification is an evaluation, never an executable route.
    # Include protected labels here solely to assess model understanding.
    modes = ("hybrid","provider") if args.mode=="both" else (args.mode,)
    for mode in modes:
        rows=[]
        for expected in sorted(labels):
            for text in data[expected][:args.per_label]:
                start=time.monotonic()
                if mode=="provider":
                    value=call_provider(semantic_text(text) or "неясное обращение",set(labels))
                    result={"intent":value or "provider_error","source":"gigachat" if value is not None else "provider_error"}
                else:
                    result=classify(text)
                row={"expected":expected,"actual":result["intent"],"source":result["source"],"ms":round((time.monotonic()-start)*1000,1)}
                rows.append(row)
                print(json.dumps({"mode":mode,"text":text,**row},ensure_ascii=False),flush=True)
                time.sleep(max(0,args.pause))
        print(json.dumps({"mode":mode,"scope":args.scope,"labels":len(labels),**metrics(rows)},ensure_ascii=False),flush=True)

if __name__=="__main__":
    main()
