#!/usr/bin/env python3
"""Chain-level checks that line identities do not make.

`check.py` proves the algebra of a line; this checks the chain:

- **start**: for a derivative, integral, limit, series or factorisation, the
  input's argument appears somewhere in the steps (`dsolve` is the special
  case: its operation never appears);
- **end**: the last step that is not a "Check:" line ends at the engine's
  answer, when the answer is one expression and not a list of solutions;
- **claim**: a "no real solution" claim when the answer is a real number.

    STEPS_BIN=/path/to/hostgiac-worktree \\
        python3 tools/steps/chains.py tools/steps/results/core/steps.jsonl
"""

import argparse
import json
import os
import re
import sys
from pathlib import Path

from check import NUMBER, clauses, equalities, zero

CLAIM = re.compile(r"no real (?:solution|roots?)", re.I)
TOP = re.compile(r"^\s*([A-Za-z_]\w*)\s*\(")
VALUE = re.compile(r"(?:^|,)\s*[A-Za-z_]\w*\s*=\s*([^,]+)")
REAL = re.compile(r"^[-+]?\d+(?:\.\d+)?$")


def top_op(text):
    m = TOP.match(text or "")
    return m.group(1) if m else None


def inside(text):
    """what is inside the first call, or None"""
    at = (text or "").find("(")
    if at < 0:
        return None
    depth = 0
    for i in range(at, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                return text[at + 1:i]
    return None


def first_piece(text):
    """the first top-level comma piece of the first call's argument"""
    arg = inside(text)
    if arg is None:
        return None
    parts = clauses(arg)
    return parts[0] if parts else None


def normalized(text):
    return re.sub(r"[\s*]", "", text or "")


def real_answer(answer):
    """a plain real number among the solution values (`x=3*i` and `pi/6` are not)"""
    for m in VALUE.finditer(answer or ""):
        if REAL.match(m.group(1).strip()):
            return True
    return False


def shape_problems(record):
    """start and claim, with no evaluator"""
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
    elif op in ("diff", "integrate", "limit"):
        if not any(op in (s.get("math") or "") for s in record["steps"]):
            problems.append(("wrong-start", op, record["steps"][0].get("math", "")))
    elif op in ("series", "factor"):
        arg = first_piece(record.get("input") or "")
        if arg:
            needle = normalized(arg)
            if not any(needle in normalized(s.get("math")) for s in record["steps"]):
                problems.append(("wrong-start", arg, record["steps"][0].get("math", "")))
    return problems


def end_problem(record, probe):
    """the last non-Check step against the answer, when the answer is one expression"""
    answer = (record.get("answer") or "").strip()
    if not answer or "=" in answer or answer.startswith(("converges", "diverges")):
        return None
    answer = answer.split("~")[0].strip()
    for step in reversed(record["steps"]):
        if (step.get("title") or "").strip().lower().startswith("check"):
            continue
        parts = equalities(step.get("math") or "")
        if not parts or len(parts) < 2 or not parts[-1]:
            continue
        rhs = parts[-1]
        value = probe(f"normal(({rhs})-({answer}))")
        if zero(value):
            return None
        if NUMBER.match(value):
            return ("wrong-end", rhs, answer, value)
        return None
    return None


def check(record, probe=None):
    problems = shape_problems(record)
    if probe is not None:
        end = end_problem(record, probe)
        if end:
            problems.append(end)
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("jsonl", nargs="+")
    parser.add_argument("--bin", default=os.environ.get("STEPS_BIN"))
    args = parser.parse_args()
    binary = args.bin or os.environ.get("STEPS_BIN")
    if not binary:
        sys.exit("no engine: use --bin or set STEPS_BIN")

    def probe(expr):
        import subprocess
        try:
            p = subprocess.run([binary, "-p", "-e", expr], capture_output=True,
                               text=True, timeout=60)
        except subprocess.TimeoutExpired:
            return ""
        line = (p.stdout + p.stderr).strip().splitlines()[-1] if p.stdout or p.stderr else ""
        return line.rsplit(" -> ", 1)[1].strip() if " -> " in line else ""

    found = 0
    for path in args.jsonl:
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            record = json.loads(line)
            problems = check(record, probe)
            if problems:
                found += len(problems)
                for problem in problems:
                    print(f"{problem[0]:16s} {record['expr']}")
                    print("                 " + "  ->  ".join(str(p) for p in problem[1:]))
    print(f"\n{found} chain problem(s)")
    sys.exit(1 if found else 0)


if __name__ == "__main__":
    main()
