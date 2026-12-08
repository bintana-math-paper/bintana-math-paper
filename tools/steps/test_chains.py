#!/usr/bin/env python3
"""Pure tests for the chain checks, runnable without the engine."""
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from chains import check, real_answer, top_op  # noqa: E402


class Chain(unittest.TestCase):
    def test_top_op(self):
        self.assertEqual(top_op("dsolve(diff(y,x)=y,y,x)"), "dsolve")
        self.assertEqual(top_op(" solve(x^2=4,x)"), "solve")
        self.assertIsNone(top_op("x+1"))

    def test_real_answer(self):
        self.assertTrue(real_answer("x=-1.1673"))
        self.assertTrue(real_answer("x=2, x=3"))
        self.assertFalse(real_answer("x=3*i, x=-3*i"))
        self.assertFalse(real_answer("x=pi/6, x=5*pi/6"))
        self.assertFalse(real_answer("x^2+1"))

    def test_claim_against_a_real_root(self):
        record = {"expr": "solve(x^5-x+1=0,x)", "ok": True, "input": "solve(x^5-x+1=0,x)",
                  "answer": "x=-1.1673",
                  "steps": [{"title": "No real solution from this factor", "math": "x^5-x+1=0"}]}
        self.assertEqual([p[0] for p in check(record)], ["claim-vs-answer"])

    def test_claim_against_complex_roots_is_fine(self):
        record = {"expr": "solve(x^2+9=0,x)", "ok": True, "input": "solve(x^2+9=0,x)",
                  "answer": "x=3*i, x=-3*i",
                  "steps": [{"title": "A square is never negative: no real solution",
                             "math": "x^2=-9"}]}
        self.assertEqual(check(record), [])

    def test_dsolve_chain_that_does_not_start_at_dsolve(self):
        record = {"expr": "dsolve(diff(y,x)=y,y,x)", "ok": True,
                  "input": "dsolve(diff(y,x)=y,y,x)", "answer": "0.0",
                  "steps": [{"title": "Compute", "math": "diff(y, x)"},
                            {"title": None, "math": "d*solve(diff(y, x)=y,y,x)=0.0"}]}
        self.assertEqual([p[0] for p in check(record)], ["wrong-start"])

    def test_no_problem(self):
        record = {"expr": "integrate(x*sin(x),x)", "ok": True,
                  "input": "integrate(x*sin(x),x)", "answer": "sin(x)-x*cos(x)",
                  "steps": [{"title": "Integration by parts",
                             "math": "integrate(x*sin(x),x)=(-x*cos(x)+integrate(cos(x),x))"}]}
        self.assertEqual(check(record), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
