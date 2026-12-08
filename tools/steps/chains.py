#!/usr/bin/env python3
"""Chain-level checks that line identities do not make.

`check.py` proves the algebra of a line; this checks the chain:

- a claim of "no real solution" (or "no real roots") when the answer is a real
  number;
- an input whose operation (`dsolve`, `desolve`) does not appear anywhere in
  the chain, which means the steps explain something else.

The two known-wrong chains in `corpus/known.txt` are exactly these cases.

    python3 tools/steps/chains.py tools/steps/results/known/steps.jsonl
"""

import argparse
import json
import re
import sys
from pathlib import Path

CLAIM = re.compile(r"no real (?:solution|roots?)", re.I)
TOP = re.compile(r"^\s*([A-Za-z_]\w*)\s*\(")
VALUE = re.compile(r"(?:^|,)\s*[A-Za-z_]\w*\s*=\s*([^,]+)")
REAL = re.compile(r"^[-+]?\d+(?:\.\d+)?$")


def top_op(text):
    m = TOP.match(text or "")
    return m.group(1) if m else None


def real_answer(answer):
    """a plain real number among the solution values (`x=3*i` and `pi/6` are not)"""
    for m in VALUE.finditer(answer or ""):
        if REAL.match(m.group(1).strip()):
            return True
    return False


def check(record):
    problems = []
    if not record.get("ok") or not record.get("steps"):
        return problems
    answer = record.get("answer") or ""
    for step in record["steps"]:
        if CLAIM.search(step.get("title") or "") and real_answer(answer):
            problems.append(("claim-vs-answer", step["title"], answer))
            break
    op = top_op(record.get("input"))
    if op in ("dsolve", "desolve"):
        if not any(op in (s.get("math") or "") for s in record["steps"]):
            problems.append(("wrong-start", op, record["steps"][0].get("math", "")))
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("jsonl", nargs="+")
    args = parser.parse_args()
    found = 0
    for path in args.jsonl:
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            record = json.loads(line)
            problems = check(record)
            if problems:
                found += len(problems)
                for kind, detail, answer in problems:
                    print(f"{kind:16s} {record['expr']}")
                    print(f"                 {detail}  ->  {answer}")
    print(f"\n{found} chain problem(s)")
    sys.exit(1 if found else 0)


if __name__ == "__main__":
    main()
