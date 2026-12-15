#!/usr/bin/env python3
"""Judges an engine's answers to the parity corpus against the references.

    python3 tests/parity/judge.py results.json
    python3 tests/parity/judge.py new.json --against tests/parity/qalculate.json
    python3 tests/parity/judge.py results.json --show wrong

`results.json` is what `bintana tests/parity run` wrote.  Each case with a
reference in cases.json gets a verdict:

  right    the value (to the paper's precision, in SI and dimensions), the
           unit a `to` asked for, the expression or the error
  honest   an interval (`±`) that holds the value, without its digits
  open     no answer: an integral or a sum left as it was (better than a
           wrong one)
  wrong    anything else that answered
  missed   an error expected and not given, or an answer expected and an
           error given
  unread   an answer this script cannot read (said, never counted right)
  untried  a case the run did not put to its engine (GiAC has no units)

--against compares two runs case by case: a case right in one and not in
the other is an improvement or a regression.  The references are never an
engine's: see cases.py.
"""
import argparse
import json
import random
import re
import signal
import sys
from pathlib import Path

import mpmath
import sympy
from sympy.parsing.sympy_parser import (convert_xor, implicit_multiplication_application,
                                        parse_expr, standard_transformations)

HERE = Path(__file__).resolve().parent
mpmath.mp.dps = 50
SUPERSCRIPT = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789-")
TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)


def plain(text):
    """The engine's spelling as SymPy reads it."""
    text = text.replace("−", "-").replace("⋅", "*").replace("∕", "/").replace("×", "*")
    text = text.replace("√", "sqrt").replace("π", "pi").replace("∞", "oo")
    text = re.sub(r"([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)", lambda m: "^(" + m.group(1).translate(SUPERSCRIPT) + ")", text)
    text = re.sub(r"(\d)E([-+]?\d)", r"\1e\2", text)
    text = re.sub(r"\|([^|]+)\|", r"Abs(\1)", text)
    return text


def unevaluated(answer):
    """Why an answer is not an answer: an unknown name Qalculate quoted, an
    integral or a sum left as it was, or an approximation that is not a
    number."""
    result = answer.get("result", "")
    if '"' in result:
        return "an unknown name: " + result
    return ""


def unanswered(answer):
    """An integral or a sum left as it was: no answer, which is not a wrong
    one."""
    result = answer.get("result", "")
    for mark in ("∫", "Σ", "∏", "integrate(", "sum("):
        if mark in result:
            return "not evaluated: " + result
    return ""


def elements(text):
    """[(x - 2)  (x - 3)] -> its elements; a row's elements are two spaces
    apart."""
    inner = text.strip()
    if not (inner.startswith("[") and inner.endswith("]")) or ";" in inner:
        return None
    return [part for part in inner[1:-1].split("  ") if part.strip()]


def sym(text):
    names = {"e": sympy.E, "i": sympy.I, "pi": sympy.pi, "ln": sympy.log,
             "C": sympy.Symbol("C"), "infinity": sympy.oo, "oo": sympy.oo}
    return parse_expr(plain(text), local_dict=names, transformations=TRANSFORMS)


def digits_of(precision):
    return 5 * 10.0 ** -(precision or 10)


def unit_text(text):
    return plain(text).replace(" ", "").replace("^(", "^").replace(")", "") \
        .replace("**", "^").replace("*", "")


def judge_value(case, answer, reference):
    if answer.get("error"):
        return "missed", "error: " + answer["error"]
    if unanswered(answer):
        return "open", unanswered(answer)
    if unevaluated(answer):
        return "wrong", unevaluated(answer)
    si = answer.get("si")
    if si is None and "≈" in answer.get("result", ""):
        # past a double (exp(1000) ≈ 1.970071114E434): read the text
        side = plain(answer["result"].split("≈")[-1]).strip()
        if not re.fullmatch(r"[-+]?\d+\.?\d*(?:e[-+]?\d+)?", side):
            return "wrong", "the approximation is not a number: " + answer["result"][:80]
        si = {"value": mpmath.mpf(side), "dims": "0 0 0 0 0 0 0 0"}
    ref = mpmath.mpf(reference["value"])
    if si is None:
        # an exact form SymPy reads: 2*sqrt(2), pi^2/6
        try:
            value = mpmath.mpf(str(sympy.N(sym(answer.get("linear") or answer["result"]), 40)))
        except Exception:
            return "unread", answer.get("result", "")
        si = {"value": value, "dims": "0 0 0 0 0 0 0 0"}
    want = reference["dims"].split()[:7]
    got = si["dims"].split()[:7]
    if want != got:
        return "wrong", "dimensions %s, want %s: %s" % (" ".join(got), " ".join(want),
                                                       answer.get("result"))
    value = mpmath.mpf(si["value"])
    tolerance = digits_of(case.get("precision"))
    off = abs(value - ref)
    scale = abs(ref)
    if "spread" in si:
        spread = mpmath.mpf(si["spread"])
        if off <= spread * (1 + 1e-9):
            if scale and spread <= tolerance * scale:
                return "right", ""
            return "honest", answer["result"]
        return "wrong", "%s does not hold %s" % (answer["result"], reference["value"])
    if scale == 0 and value != 0 or scale and off > tolerance * scale:
        good = -mpmath.log10(off / scale) if scale and off else 0
        return "wrong", "%s, want %s (%.1f digits)" % (answer.get("result"),
                                                       mpmath.nstr(ref, 15), float(good))
    if "unit" in reference:
        shown = answer["result"].split("≈")[-1].split(" = ")[-1].strip()
        number = re.match(r"[-−+]?[\d.]+(?:E[-−+]?\d+)?", shown)
        unit = shown[number.end():] if number else shown
        if unit_text(unit) != unit_text(reference["unit"]):
            return "wrong", "in %s, asked %s" % (unit.strip(), reference["unit"])
    return "right", ""


def samples(names, count=5):
    rng = random.Random(7)
    return [{n: sympy.Rational(rng.randint(130, 290), 100) for n in names} for _ in range(count)]


def judge_equivalent(answer, reference):
    if answer.get("error"):
        return "missed", "error: " + answer["error"]
    if unanswered(answer):
        return "open", unanswered(answer)
    if unevaluated(answer):
        return "wrong", unevaluated(answer)
    try:
        parts = elements(answer["result"])
        # factor's answer may be the list of its factors
        got = sympy.Mul(*[sym(p) for p in parts]) if parts else \
            sym(answer.get("linear") or answer["result"])
        want = sym(reference["equivalent"])
    except Exception:
        return "unread", answer.get("result", "")
    names = [sympy.Symbol(n) for n in reference.get("vars", [])]
    for point in samples(names) if names else [{}]:
        a = complex(sympy.N(got.subs(point), 30))
        b = complex(sympy.N(want.subs(point), 30))
        if abs(a - b) > 1e-9 * max(1, abs(b)):
            return "wrong", "%s at %s" % (answer["result"], point)
    return "right", ""


def judge_components(answer, reference):
    """A vector or a matrix, each element equivalent to its reference: rows
    `; ` apart, elements two spaces apart."""
    if answer.get("error"):
        return "missed", "error: " + answer["error"]
    if unanswered(answer):
        return "open", unanswered(answer)
    if unevaluated(answer):
        return "wrong", unevaluated(answer)
    text = answer["result"].split("≈")[-1].strip()
    if not (text.startswith("[") and text.endswith("]")):
        return "wrong", "not a vector: " + answer["result"]
    rows = [[p for p in row.split("  ") if p.strip()] for row in text[1:-1].split("; ")]
    want = reference["components"]
    want = [want] if want and not isinstance(want[0], list) else want
    if [len(r) for r in rows] != [len(r) for r in want]:
        return "wrong", "%s, want the shape of %s" % (answer["result"], want)
    try:
        got = [[sym(p) for p in row] for row in rows]
        expected = [[sym(p) for p in row] for row in want]
    except Exception:
        return "unread", answer.get("result", "")
    names = [sympy.Symbol(n) for n in reference.get("vars", [])]
    for point in samples(names) if names else [{}]:
        for g_row, w_row in zip(got, expected):
            for g, w in zip(g_row, w_row):
                a = complex(sympy.N(g.subs(point), 30))
                b = complex(sympy.N(w.subs(point), 30))
                if abs(a - b) > 1e-9 * max(1, abs(b)):
                    return "wrong", "%s at %s" % (answer["result"], point)
    return "right", ""


def judge_antiderivative(answer, reference):
    if answer.get("error"):
        return "missed", "error: " + answer["error"]
    if unanswered(answer):
        return "open", unanswered(answer)
    if unevaluated(answer):
        return "wrong", unevaluated(answer)
    try:
        got = sym(answer.get("linear") or answer["result"])
    except Exception:
        return "unread", answer.get("result", "")
    x = sympy.Symbol(reference["var"], real=True)
    got = got.subs(sympy.Symbol(reference["var"]), x)
    integrand = sym(reference["antiderivative"]).subs(sympy.Symbol(reference["var"]), x)
    derivative = sympy.diff(got.subs(sympy.Symbol("C"), 0), x)
    for point in samples([x]):
        a = complex(sympy.N(derivative.subs(point), 30))
        b = complex(sympy.N(integrand.subs(point), 30))
        if abs(a - b) > 1e-8 * max(1, abs(b)):
            return "wrong", "d/dx gives %.10g, the integrand %.10g at %s" % (
                a.real, b.real, point[x])
    return "right", ""


def judge_values(answer, reference):
    if answer.get("error"):
        return "missed", "error: " + answer["error"]
    shown = plain(answer["result"].split(" = ")[-1])
    found = sorted(float(n) for n in re.findall(r"-?\d+\.?\d*(?:e-?\d+)?", shown))
    want = sorted(float(v) for v in reference["values"])
    if len(found) == len(want) and all(abs(a - b) <= 1e-9 * max(1, abs(b))
                                       for a, b in zip(found, want)):
        return "right", ""
    return "wrong", "%s, want %s" % (answer["result"], reference["values"])


def judge_roots(answer, reference):
    """A solve's roots as a set: each root the paper shows within 1e-9 of a
    reference root (SymPy's own complex number), the counts equal."""
    if answer.get("error"):
        return "missed", "error: " + answer["error"]
    if unanswered(answer):
        return "open", unanswered(answer)
    if unevaluated(answer):
        return "wrong", unevaluated(answer)
    parts = elements(answer.get("result", ""))
    if parts is None:
        return "wrong", "not a root list: " + answer["result"]
    try:
        got = [complex(sympy.N(sym(part), 40)) for part in parts]
        want = [complex(sympy.N(sym(item), 40)) for item in reference["roots"]]
    except Exception:
        return "unread", answer["result"]
    if len(got) != len(want):
        return "wrong", "%s, want %d roots %s" % (answer["result"], len(want),
                                                  reference["roots"])
    used = [False] * len(want)
    for value in got:
        best = -1
        for at, target in enumerate(want):
            if used[at]:
                continue
            scale = max(1.0, abs(target))
            if abs(value - target) <= 1e-9 * scale and best < 0:
                best = at
        if best < 0:
            return "wrong", "%s, want %s" % (answer["result"], reference["roots"])
        used[best] = True
    return "right", ""


def judge_complex(case, answer, reference):
    """A complex value: the answer's text (its last side, after ≈) as SymPy
    reads it, within the digits shown of the reference's modulus -- a part
    Mathcad's threshold leaves out is within them."""
    if answer.get("error"):
        return "missed", "error: " + answer["error"]
    if unanswered(answer):
        return "open", unanswered(answer)
    if unevaluated(answer):
        return "wrong", unevaluated(answer)
    try:
        got = complex(sympy.N(sym(answer["result"].split("≈")[-1].split(" = ")[-1]), 40))
    except Exception:
        return "unread", answer.get("result", "")
    want = complex(float(mpmath.mpf(reference["complex"][0])),
                   float(mpmath.mpf(reference["complex"][1])))
    tolerance = digits_of(case.get("precision"))
    if abs(got - want) > tolerance * abs(want) or (want == 0 and got != 0):
        return "wrong", "%s, want %s" % (answer["result"], want)
    return "right", ""


def judge(case, answer):
    reference = case.get("reference")
    if reference is None:
        return None, ""
    if answer is None:
        return "unread", "no answer"
    if answer.get("skipped"):
        return "untried", answer["skipped"]
    if reference.get("error"):
        return ("right", "") if answer.get("error") else ("missed", answer.get("result", ""))
    if "value" in reference:
        return judge_value(case, answer, reference)
    if "complex" in reference:
        return judge_complex(case, answer, reference)
    if "roots" in reference:
        return judge_roots(answer, reference)
    if "equivalent" in reference:
        return judge_equivalent(answer, reference)
    if "components" in reference:
        return judge_components(answer, reference)
    if "antiderivative" in reference:
        return judge_antiderivative(answer, reference)
    if "values" in reference:
        return judge_values(answer, reference)
    return "unread", "unknown reference"


class Slow(Exception):
    pass


def verdicts(cases, results):
    """Each case's verdict; a case SymPy cannot settle in 10 s is unread."""
    def alarm(signum, frame):
        raise Slow()
    signal.signal(signal.SIGALRM, alarm)
    out = {}
    for case in cases:
        answer = results["answers"].get(case["id"])
        signal.alarm(10)
        try:
            out[case["id"]] = judge(case, answer)
        except Slow:
            out[case["id"]] = ("unread", "not settled in 10 s: %s" %
                               (answer or {}).get("result", "")[:60])
        except Exception as error:  # a reading this script did not foresee
            out[case["id"]] = ("unread", "%s: %s" % (type(error).__name__, error))
        finally:
            signal.alarm(0)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("results")
    parser.add_argument("--against")
    parser.add_argument("--show", action="append", default=[],
                        help="list the cases with this verdict (wrong, open, missed, honest, unread)")
    args = parser.parse_args()
    cases = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))["cases"]
    by_id = {c["id"]: c for c in cases}
    results = json.loads(Path(args.results).read_text(encoding="utf-8"))
    mine = verdicts(cases, results)

    kinds = ["right", "honest", "open", "wrong", "missed", "unread", "untried"]
    groups = {}
    for case in cases:
        verdict = mine[case["id"]][0]
        if verdict:
            groups.setdefault(case["group"], {}).setdefault(verdict, 0)
            groups[case["group"]][verdict] += 1
    print("%s: %d cases with a reference" % (results.get("engine", "?"),
                                              sum(1 for v in mine.values() if v[0])))
    print("%-12s %s" % ("group", " ".join("%6s" % k for k in kinds)))
    for group, counts in groups.items():
        print("%-12s %s" % (group, " ".join("%6d" % counts.get(k, 0) for k in kinds)))
    total = {k: sum(c.get(k, 0) for c in groups.values()) for k in kinds}
    print("%-12s %s" % ("total", " ".join("%6d" % total[k] for k in kinds)))

    for kind in args.show:
        print("\n%s:" % kind)
        for case in cases:
            verdict, detail = mine[case["id"]]
            if verdict == kind:
                note = case["reference"].get("note")
                print("  %-26s %-40s %s%s" % (case["id"], (case.get("source") or
                      case["regions"][-1])[:40], detail[:110],
                      ("\n%30s(%s)" % ("", note)) if note else ""))

    if args.against:
        other = json.loads(Path(args.against).read_text(encoding="utf-8"))
        theirs = verdicts(cases, other)
        tried = lambda v: v not in (None, "untried")
        better = [i for i in mine if mine[i][0] == "right" and tried(theirs[i][0])
                  and theirs[i][0] != "right"]
        worse = [i for i in mine if theirs[i][0] == "right" and tried(mine[i][0])
                 and mine[i][0] != "right"]
        print("\nagainst %s: %d better, %d worse" % (other.get("engine", "?"), len(better), len(worse)))
        for title, ids in (("better", better), ("worse", worse)):
            for i in ids:
                print("  %-6s %-26s %s | was %s %s" % (title, i, (by_id[i].get("source") or
                      by_id[i]["regions"][-1])[:36], theirs[i][0] if title == "better" else mine[i][0],
                      (theirs[i][1] if title == "better" else mine[i][1])[:80]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
