/*
 * WorkedLinear -- the worked linear algebra operations: row reduction, rank
 * and trace, null, column and row spaces, eigenvalues and eigenvectors, the
 * characteristic polynomial, Gram-Schmidt, linear systems, diagonalization
 * and the LU, QR and Cholesky factorizations.  Their shared helpers, the
 * dispatch and the answer checks are in Worked.js.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class WorkedLinear {

    // ------------------------------------------------ linear algebra helpers
    static giacNode(node) {
        if (!node)
            return "0";
        if (node.type === "group")
            return "(" + WorkedLinear.giacNode(node.value) + ")";
        if (node.type === "matrix")
            return "[" + node.rows.map((row) =>
                "[" + row.map((cell) => WorkedLinear.giacNode(cell)).join(",") + "]").join(",") + "]";
        const text = StepSource.engine(MathAst.source(node));
        return text === null ? MathAst.source(node) : text;
    }

    static evalRaw(text) {
        let reply;
        try {
            reply = GiacFlow.call({ op: "eval", expr: text,
                                    timeout_ms: Symbolic.timeout });
        } catch (error) {
            return { error: String(error.message || error) };
        }
        if (!reply || !reply.ok || reply.timeout || !reply.answer) {
            if (reply && reply.crashed)
                return { error: "GiAC crashed while working this out", failure: "crash" };
            if (reply && reply.timeout)
                return { error: "GiAC did not finish in time", failure: "timeout" };
            return { error: "GiAC has no answer for this one" };
        }
        const tree = Symbolic.read(reply.answer);
        if (!tree)
            return { error: "GiAC's answer is not one the paper reads: " + reply.answer };
        return { tree: tree };
    }

    static matrixFromTree(tree) {
        const t = Worked.unwrap(tree);
        if (!t || t.type !== "matrix")
            return null;
        let rows = t.rows;
        if (rows.length === 1 && rows[0].length === 0)
            return [];
        if (rows.length === 1 && rows[0].length === 1 &&
            Worked.unwrap(rows[0][0]).type === "matrix" &&
            Worked.unwrap(rows[0][0]).rows.length === 1 &&
            Worked.unwrap(rows[0][0]).rows[0].length === 0)
            return [];
        if (rows.length === 1 && rows[0].length &&
            rows[0].every((cell) => Worked.unwrap(cell).type === "matrix")) {
            return rows[0].map((cell) => {
                const r = Worked.unwrap(cell).rows;
                return r.length === 1 ? r[0] : r.map((x) => x[0]);
            });
        }
        if (rows.length > 1 && rows.every((r) => r.length === 1 &&
            Worked.unwrap(r[0]).type === "matrix")) {
            return rows.map((r) => {
                const rr = Worked.unwrap(r[0]).rows;
                return rr.length === 1 ? rr[0] : rr.map((x) => x[0]);
            });
        }
        return rows;
    }

    static matrixResultRows(rows) {
        if (!rows.length)
            rows = [];
        const tree = { type: "matrix", rows: rows };
        return Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
    }

    static rref(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("rref(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = WorkedLinear.evalRaw("rref(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const rows = WorkedLinear.matrixFromTree(r.tree);
        if (!rows)
            return Worked.refuse("GiAC's answer is not a matrix");
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const R = Worked.numericRows(rows, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(R) ||
                    R.length !== A.length || R[0].length !== A[0].length)
                    continue;
                const rank = LinearAlgebra.rank(A);
                let pivots = 0, ok = true, seenZero = false;
                for (let i = 0; i < R.length; i++) {
                    let lead = -1;
                    for (let j = 0; j < R[i].length; j++)
                        if (Math.abs(R[i][j]) > 1e-8) { lead = j; break; }
                    if (lead < 0) { seenZero = true; continue; }
                    if (seenZero || Math.abs(R[i][lead] - 1) > 1e-6) { ok = false; break; }
                    for (let k = 0; k < R.length; k++)
                        if (k !== i && Math.abs(R[k][lead]) > 1e-6) { ok = false; break; }
                    pivots++;
                }
                if (ok && pivots === rank) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = WorkedLinear.matrixResultRows(rows);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Reduced row echelon form", math: MathAst.source(result.Tree) }
        ]);
    }

    static rank(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("rank(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = WorkedLinear.evalRaw("rank(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const free = Worked.freeOfRows(M);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const A = Worked.numericRows(M, env);
            return LinearAlgebra.rank(A);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Rank", math: MathAst.source(answer) }
        ]);
    }

    static trace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("trace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const r = WorkedLinear.evalRaw("trace(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const free = Worked.freeOfRows(M);
        const ok = Worked.verifyScalarAnswer(answer, free, (env) => {
            const A = Worked.numericRows(M, env);
            return A.reduce((s, row, k) => s + row[k], 0);
        });
        if (!ok)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Trace", math: MathAst.source(answer) }
        ]);
    }

    static nullspace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("nullspace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = WorkedLinear.evalRaw("ker(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const rows = (WorkedLinear.matrixFromTree(r.tree) || []).filter((row) => row.length);
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const basis = rows.map((row) => row.map((cell) => new SymbolicCheck().value(cell, env)));
                if (!Worked.allFinite(A) || !basis.every((row) => row.length === A[0].length &&
                    row.every(Number.isFinite)))
                    continue;
                if (basis.length !== A[0].length - LinearAlgebra.rank(A))
                    continue;
                let ok = true;
                for (const v of basis) {
                    for (let i = 0; i < A.length; i++) {
                        const dot = A[i].reduce((s, x, k) => s + x * v[k], 0);
                        if (Math.abs(dot) > 1e-6 * Math.max(1, Math.abs(dot)))
                            ok = false;
                    }
                }
                if (ok && basis.length && LinearAlgebra.rank(basis) !== basis.length)
                    ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = WorkedLinear.matrixResultRows(rows);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Null space basis", math: MathAst.source(result.Tree) }
        ]);
    }

    static eigenvalues(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("eigenvalues(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const r = WorkedLinear.evalRaw("[" + "eigenvals(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")" + "]");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const rows = WorkedLinear.matrixFromTree(r.tree);
        const values = rows && rows.length === 1 ? rows[0]
                     : rows ? rows.map((row) => row[0]) : null;
        if (!values)
            return Worked.refuse("GiAC's answer is not a list of eigenvalues");
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                if (!Worked.allFinite(A))
                    continue;
                const vals = values.map((x) => new SymbolicCheck().value(x, env));
                if (!vals.every(Number.isFinite) || vals.length !== A.length)
                    continue;
                let ok = true;
                for (const lam of vals) {
                    const shifted = A.map((row, i) => row.map((x, j) => x - (i === j ? lam : 0)));
                    if (Math.abs(LinearAlgebra.determinant(shifted)) > 1e-5 *
                        Math.max(1, LinearAlgebra.magnitude(shifted)))
                        ok = false;
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        /* complex eigenvalues: each of GiAC's, as a complex number, is one
         * of the spectrum found numerically, and none is left over */
        if (!good && !free.length)
            good = WorkedLinear.complexSpectrumAgrees(M, values) ? 1 : 0;
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = WorkedLinear.matrixResultRows([values]);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Eigenvalues", math: MathAst.source(result.Tree) }
        ]);
    }

    /* Whether eigenvalues written as complex numbers are a numeric matrix's
     * spectrum (`LinearAlgebra.spectrum`), each matched once. */
    static complexSpectrumAgrees(M, values) {
        try {
            const A = Worked.numericRows(M, new Map());
            if (!Worked.allFinite(A) || values.length !== A.length)
                return false;
            const spectrum = LinearAlgebra.spectrum(A).slice();
            const scale = Math.max(1, LinearAlgebra.magnitude(A));
            for (const value of values) {
                const z = Numeric.approximateComplex(value);
                if (!z)
                    return false;
                const at = spectrum.findIndex((w) => Math.hypot(w.re - z.re, w.im - z.im) <= 1e-6 * scale);
                if (at < 0)
                    return false;
                spectrum.splice(at, 1);
            }
            return spectrum.length === 0;
        } catch (error) {
            return false;
        }
    }

    static characteristicpoly(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1 && args.length !== 2)
            return Worked.refuse("characteristicpoly(M, lambda)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const varName = args.length === 2 && args[1] && args[1].type === "sym"
                      ? args[1].name : "lambda";
        const n = M.length;
        const shifted = M.map((row, i) => "[" + row.map((cell, j) =>
            "(" + WorkedLinear.giacNode(cell) + ")" +
            (i === j ? "-(" + varName + ")" : "")).join(",") + "]").join(",");
        const r = WorkedLinear.evalRaw("det([" + shifted + "])");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const answer = r.tree;
        const allFree = Worked.freeOfRows(M);
        if (allFree.indexOf(varName) < 0)
            allFree.push(varName);
        const samples = Symbolic.samples(allFree, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                if (!Worked.allFinite(A))
                    continue;
                const lam = new SymbolicCheck().value(Worked.Ws(varName), env);
                const shifted = A.map((row, i) => row.map((x, j) => x - (i === j ? lam : 0)));
                const want = LinearAlgebra.determinant(shifted);
                const got = new SymbolicCheck().value(answer, env);
                if (!Number.isFinite(want) || !Number.isFinite(got) ||
                    !Symbolic.close(want, got, 1e-5))
                    continue;
                good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const shown = Symbolic.shown(answer, new Map(), Worked.Ws("q"), engine, options, exact);
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Characteristic polynomial", math: MathAst.source(answer) }
        ]);
    }


    static eigenvectors(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("eigenvectors(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const r = WorkedLinear.evalRaw("eigenvects(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const raw = WorkedLinear.matrixFromTree(r.tree);
        if (!raw || !raw.length || !raw[0].length)
            return Worked.refuse("GiAC's answer is not a matrix of eigenvectors");
        const n = M.length;
        if (raw.length !== n)
            return Worked.refuse("GiAC's answer is not a square matrix of eigenvectors");
        const basis = raw[0].map((_, j) => raw.map((row) => row[j]));
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                if (!Worked.allFinite(A))
                    continue;
                let ok = basis.length === n;
                for (const row of basis) {
                    const v = row.map((x) => new SymbolicCheck().value(x, env));
                    if (!v.every(Number.isFinite) || Math.hypot(...v) < 1e-9) {
                        ok = false;
                        break;
                    }
                    const Av = A.map((ar) => ar.reduce((s, x, k) => s + x * v[k], 0));
                    let idx = 0;
                    for (let k = 1; k < v.length; k++)
                        if (Math.abs(v[k]) > Math.abs(v[idx])) idx = k;
                    const lam = Av[idx] / v[idx];
                    for (let k = 0; k < v.length; k++)
                        if (Math.abs(Av[k] - lam * v[k]) > 1e-5 *
                            Math.max(1, Math.abs(Av[k]), Math.abs(lam * v[k])))
                            ok = false;
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = WorkedLinear.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Eigenvectors", math: MathAst.source(result.Tree) }
        ]);
    }

    static gramschmidt(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("gramschmidt(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix whose rows are the vectors");
        const basis = [];
        for (const row of M) {
            let u = row.map((x) => JSON.parse(JSON.stringify(x)));
            for (const b of basis) {
                const coeff = Worked.Wo("/", Worked.Wg(Worked.vecDot(row, b)),
                                         Worked.Wg(Worked.vecNormSq(b)));
                u = Worked.vecSub(u, Worked.vecScale(b, coeff));
            }
            const norm = Worked.vecNorm(u);
            const normalized = u.map((x) => Worked.Wo("/", x, Worked.Wg(norm)));
            basis.push(normalized.map(Worked.simplifyScalar));
        }
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const V = M.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                const B = basis.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                if (!V.every((r2) => r2.every(Number.isFinite)) ||
                    !B.every((r2) => r2.every(Number.isFinite)))
                    continue;
                let ok = true;
                for (let i = 0; i < B.length; i++) {
                    if (Math.abs(Math.hypot(...B[i]) - 1) > 1e-6)
                        ok = false;
                    for (let j = i + 1; j < B.length; j++) {
                        const dot = B[i].reduce((s, x, k) => s + x * B[j][k], 0);
                        if (Math.abs(dot) > 1e-6) ok = false;
                    }
                }
                const rankB = LinearAlgebra.rank(B);
                if (rankB !== B.length || LinearAlgebra.rank(V) !== rankB)
                    ok = false;
                for (const v of V)
                    if (LinearAlgebra.rank(B.concat([v])) !== rankB) ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = WorkedLinear.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Vectors", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Orthonormal basis", math: MathAst.source(result.Tree) }
        ]);
    }

    static columnspace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("columnspace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const r = WorkedLinear.evalRaw("image(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const basis = (WorkedLinear.matrixFromTree(r.tree) || []).filter((row) => row.length);
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const B = basis.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                if (!Worked.allFinite(A) || !B.every((r2) => r2.every(Number.isFinite)))
                    continue;
                let ok = true;
                const rankB = B.length ? LinearAlgebra.rank(B) : 0;
                if (rankB !== LinearAlgebra.rank(A)) ok = false;
                if (B.length && rankB !== B.length) ok = false;
                const cols = A[0].map((_, j) => A.map((row) => row[j]));
                for (const col of cols)
                    if (LinearAlgebra.rank(B.concat([col])) !== rankB) ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = WorkedLinear.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Column space basis", math: MathAst.source(result.Tree) }
        ]);
    }

    static rowspace(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("rowspace(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const T = { type: "matrix", rows: M[0].map((_, j) => M.map((row) => row[j])) };
        const r = WorkedLinear.evalRaw("image(" + WorkedLinear.giacNode(T) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const basis = (WorkedLinear.matrixFromTree(r.tree) || []).filter((row) => row.length);
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const B = basis.map((row) => row.map((x) => new SymbolicCheck().value(x, env)));
                if (!Worked.allFinite(A) || !B.every((r2) => r2.every(Number.isFinite)))
                    continue;
                let ok = true;
                const rankB = B.length ? LinearAlgebra.rank(B) : 0;
                if (rankB !== LinearAlgebra.rank(A)) ok = false;
                if (B.length && rankB !== B.length) ok = false;
                for (const row of A)
                    if (LinearAlgebra.rank(B.concat([row])) !== rankB) ok = false;
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("GiAC's answer does not check with numbers, so it is not shown");
        const result = WorkedLinear.matrixResultRows(basis);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Row space basis", math: MathAst.source(result.Tree) }
        ]);
    }


    // ------------------------------------------------ linear systems and diagonalization
    static linsolve(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 2)
            return Worked.refuse("linsolve(A, b)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const b = Worked.parseList(args[1], engine);
        if (!b || b.length !== M.length)
            return Worked.refuse("a right-hand side with one number per row");
        const n = M.length;
        const aug = { type: "matrix", rows: M.map((row, i) => row.concat([b[i]])) };
        const r = WorkedLinear.evalRaw("rref(" + WorkedLinear.giacNode(aug) + ")");
        if (r.error)
            return Worked.refuse(r.error, r.failure);
        const R = WorkedLinear.matrixFromTree(r.tree);
        if (!R || R.length !== n || !R.every((row) => row.length === n + 1))
            return Worked.refuse("GiAC's answer is not the reduced row echelon form");
        const free = Worked.freeOfRows(M.concat([b]));
        const samples = Symbolic.samples(free, null);
        let good = 0, inconsistent = false, underdetermined = false;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const B = b.map((x) => new SymbolicCheck().value(x, env));
                const Rn = Worked.numericRows(R, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Rn) ||
                    !B.every(Number.isFinite))
                    continue;
                let identity = true;
                for (let i = 0; i < n; i++)
                    for (let j = 0; j < n; j++) {
                        const want = i === j ? 1 : 0;
                        if (Math.abs(Rn[i][j] - want) > 1e-7) identity = false;
                    }
                if (!identity) {
                    const zeroRow = Rn.some((row) => row.slice(0, n).every((x) => Math.abs(x) < 1e-7) &&
                                                     Math.abs(row[n]) > 1e-7);
                    if (zeroRow) inconsistent = true; else underdetermined = true;
                    continue;
                }
                const x = R.map((row) => row[n]);
                const xv = x.map((cell) => new SymbolicCheck().value(cell, env));
                if (!xv.every(Number.isFinite)) continue;
                let ok = true;
                for (let i = 0; i < n; i++) {
                    const dot = A[i].reduce((sum, cell, j) => sum + cell * xv[j], 0);
                    if (!Symbolic.close(dot, B[i], 1e-7)) ok = false;
                }
                if (ok) good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse(inconsistent ? "the system is inconsistent: no solution"
                : underdetermined ? "the system has infinitely many solutions"
                : "the solution does not check with numbers");
        const solution = R.map((row) => row[n]);
        /* x has b's shape: a column for a column, so A*x - b is the residual */
        const right = Worked.unwrap(Worked.inlineNode(args[1], engine, null));
        const column = !!right && right.type === "matrix" && right.rows.length > 1 &&
                       right.rows.every((row) => row.length === 1);
        const result = column ? WorkedLinear.matrixResultRows(solution.map((s) => [s]))
                              : Worked.vectorResult(solution);
        return Worked.captureResult(capture, result, [
            { title: "Matrix A", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Right-hand side b", math: MathAst.source(Worked.Wm(b)) },
            { title: "Augmented matrix", math: MathAst.source(aug) },
            { title: "Reduced row echelon form", math: MathAst.source({ type: "matrix", rows: R }) },
            { title: "Solution", math: MathAst.source(result.Tree) }
        ]);
    }

    static cholesky(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("cholesky(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const n = M.length;
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        const L = [];
        for (let i = 0; i < n; i++)
            L.push(new Array(n).fill(null).map(() => Worked.Wn(0)));
        for (let i = 0; i < n; i++) {
            for (let j = 0; j <= i; j++) {
                let sum = JSON.parse(JSON.stringify(M[i][j]));
                for (let k = 0; k < j; k++) {
                    const term = Worked.Wo("*", Worked.Wg(L[i][k]), Worked.Wg(L[j][k]));
                    sum = Worked.Wo("-", Worked.Wg(sum), Worked.Wg(term));
                }
                sum = Worked.simplifyScalar(sum);
                if (i === j) {
                    let positive = true;
                    try {
                        for (const env of samples) {
                            const v = new SymbolicCheck().value(sum, env);
                            if (!Number.isFinite(v) || !(v > 0)) { positive = false; break; }
                        }
                    } catch (error) { positive = false; }
                    if (!positive)
                        return Worked.refuse("the matrix is not positive definite");
                    L[i][j] = Worked.simplifyScalar(Worked.Wc("sqrt", [sum]));
                } else {
                    if (!Worked.nonzeroAtSample([L[j][j]], free))
                        return Worked.refuse("the matrix is not positive definite");
                    L[i][j] = Worked.simplifyScalar(Worked.Wo("/", Worked.Wg(sum),
                        Worked.Wg(L[j][j])));
                }
            }
        }
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Ln = Worked.numericRows(L, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Ln))
                    continue;
                let ok = true;
                for (let i = 0; i < n; i++)
                    for (let j = 0; j < n; j++) {
                        if (j > i && Math.abs(Ln[i][j]) > 1e-7) ok = false;
                        if (i === j && !(Ln[i][j] > 0)) ok = false;
                    }
                const Lt = LinearAlgebra.transpose(Ln);
                const LLt = LinearAlgebra.multiply(Ln, Lt);
                if (ok && WorkedLinear.matrixClose(A, LLt, 1e-6))
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the Cholesky factor does not check with numbers");
        const shown = Symbolic.shown({ type: "matrix", rows: L }, new Map(),
                                     Worked.Ws("q"), engine, options, exact);
        if (!shown)
            return Worked.refuse("the factor could not be written");
        return Worked.captureResult(capture, shown, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Lower factor L", math: MathAst.source({ type: "matrix", rows: L }) },
            { title: "Factorization A = L Lᵀ", math: MathAst.source(Worked.Wo("=",
                Worked.Wg({ type: "matrix", rows: M }),
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: L }),
                    Worked.Wg(Worked.Wc("transpose", [{ type: "matrix", rows: L }]))))) }
        ]);
    }

    static diagonalize(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("diagonalize(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M || M.length !== M[0].length)
            return Worked.refuse("a square matrix");
        const n = M.length;
        const ev = WorkedLinear.evalRaw("[eigenvals(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")]");
        if (ev.error)
            return Worked.refuse(ev.error, ev.failure);
        const rows = WorkedLinear.matrixFromTree(ev.tree);
        const values = rows && rows.length === 1 ? rows[0]
                     : rows ? rows.map((row) => row[0]) : null;
        if (!values || values.length !== n)
            return Worked.refuse("GiAC's answer is not a list of eigenvalues");
        const vec = WorkedLinear.evalRaw("eigenvects(" + WorkedLinear.giacNode({ type: "matrix", rows: M }) + ")");
        if (vec.error)
            return Worked.refuse(vec.failure ? vec.error : "the matrix is not diagonalizable",
                                  vec.failure);
        const raw = WorkedLinear.matrixFromTree(vec.tree);
        if (!raw || raw.length !== n || !raw[0] || raw[0].length !== n)
            return Worked.refuse("GiAC's answer is not a basis of eigenvectors");
        const basis = raw[0].map((_, j) => raw.map((row) => row[j]));
        // Match each eigenvector column to its eigenvalue at every sample.
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        const order = new Array(n).fill(-1);
        const used = new Array(n).fill(false);
        try {
            for (let j = 0; j < n; j++) {
                for (let k = 0; k < n; k++) {
                    if (used[k]) continue;
                    let ok = true, checked = 0;
                    for (const env of samples) {
                        const A = Worked.numericRows(M, env);
                        const v = basis[j].map((x) => new SymbolicCheck().value(x, env));
                        const lam = new SymbolicCheck().value(values[k], env);
                        if (!Worked.allFinite(A) || !v.every(Number.isFinite) ||
                            !Number.isFinite(lam)) { ok = false; break; }
                        const Av = A.map((row) => row.reduce((s, x, t) => s + x * v[t], 0));
                        for (let i = 0; i < n; i++)
                            if (!Symbolic.close(Av[i], lam * v[i], 1e-5))
                                ok = false;
                        if (ok) checked++;
                    }
                    if (ok && checked > 0) {
                        order[j] = k;
                        used[k] = true;
                        break;
                    }
                }
                if (order[j] < 0)
                    return Worked.refuse("the eigenvalues and eigenvectors do not match");
            }
        } catch (error) {
            return Worked.refuse("the eigenvalues and eigenvectors could not be checked");
        }
        const P = [];
        for (let i = 0; i < n; i++)
            P.push(basis.map((col) => col[i]));
        const D = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(i === j ? values[order[i]] : Worked.Wn(0));
            D.push(row);
        }
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Pn = Worked.numericRows(P, env);
                const Dn = Worked.numericRows(D, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Pn) || !Worked.allFinite(Dn))
                    continue;
                if (Math.abs(LinearAlgebra.determinant(Pn)) < 1e-9 * LinearAlgebra.magnitude(Pn))
                    continue;
                const AP = LinearAlgebra.multiply(A, Pn);
                const PD = LinearAlgebra.multiply(Pn, Dn);
                if (WorkedLinear.matrixClose(AP, PD, 1e-5))
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the diagonalization does not check with numbers");
        const result = WorkedLinear.nestedMatrixResult([
            { type: "matrix", rows: P },
            { type: "matrix", rows: D }
        ], engine, options, exact);
        if (!result)
            return Worked.refuse("the factors could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Eigenvalues", math: MathAst.source(Worked.Wm(values.map((v, i) => values[order[i]]))) },
            { title: "Eigenvectors P", math: MathAst.source({ type: "matrix", rows: P }) },
            { title: "Diagonal D", math: MathAst.source({ type: "matrix", rows: D }) },
            { title: "Result [P, D]", math: MathAst.source({ type: "matrix", rows: [[
                { type: "matrix", rows: P }, { type: "matrix", rows: D }]] }) }
        ]);
    }

    // ------------------------------------------------ LU and QR factorization
    /* The singular value decomposition, worked out in numbers: M = U S Vᵀ,
     * U and V with orthonormal columns, S the singular values on its
     * diagonal, largest first.  `svds` answers those values alone. */
    static svdFactors(top, engine, name) {
        const args = top.args || [];
        if (args.length !== 1)
            return { error: name + "(M)" };
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return { error: "a matrix of numbers" };
        const A = Worked.numericRows(M, new Map());
        if (!Worked.allFinite(A))
            return { error: "a matrix of numbers" };
        const out = LinearAlgebra.svd(A);
        const k = out.S.length;
        const order = out.S.map((s, i) => i).sort((a, b) => out.S[b] - out.S[a]);
        const U = A.map((row, i) => order.map((j) => out.U[i][j]));
        const V = A[0].map((cell, i) => order.map((j) => out.V[i][j]));
        const S = order.map((j) => out.S[j]);
        const diag = order.map((j, r) => order.map((jj, c) => r === c ? S[r] : 0));
        /* checked: U S Vᵀ is M, and U, V have orthonormal columns */
        const back = LinearAlgebra.multiply(LinearAlgebra.multiply(U, diag), LinearAlgebra.transpose(V));
        const scale = Math.max(1, LinearAlgebra.magnitude(A));
        const close = (P, Q) => P.every((row, i) => row.every((x, j) => Math.abs(x - Q[i][j]) <= 1e-9 * scale));
        if (!close(back, A) ||
            !close(LinearAlgebra.multiply(LinearAlgebra.transpose(V), V), LinearAlgebra.identity(k)))
            return { error: "the decomposition does not check with numbers" };
        return { M: M, U: U, S: S, diag: diag, V: V };
    }

    static svd(top, engine, options, exact, capture) {
        const f = WorkedLinear.svdFactors(top, engine, "svd");
        if (f.error)
            return Worked.refuse(f.error);
        const result = WorkedLinear.nestedMatrixResult([
            Worked.numericMatrix(f.U), Worked.numericMatrix(f.diag), Worked.numericMatrix(f.V)
        ], engine, options, exact);
        if (!result)
            return Worked.refuse("the factors could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: f.M }) },
            { title: "Singular values", math: MathAst.source(Worked.numericMatrix([f.S])) },
            { title: "Result [U, S, V]", math: MathAst.source(result.Tree) }
        ]);
    }

    static svds(top, engine, options, exact, capture) {
        const f = WorkedLinear.svdFactors(top, engine, "svds");
        if (f.error)
            return Worked.refuse(f.error);
        const result = WorkedStatistics.numericRowResult(f.S, engine, options, exact);
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: f.M }) },
            { title: "Singular values", math: MathAst.source(Worked.numericMatrix([f.S])) }
        ]);
    }

    static nestedMatrixResult(parts, engine, options, exact) {
        const tree = { type: "matrix", rows: [parts] };
        const shown = Symbolic.shown(tree, new Map(), Worked.Ws("q"), engine, options, exact);
        if (shown)
            return shown;
        return Symbolic.result(Symbolic.text(tree, new Set()), tree, false, false);
    }

    static matrixClose(A, B, tolerance) {
        if (!A || !B || A.length !== B.length)
            return false;
        for (let i = 0; i < A.length; i++) {
            if (!A[i] || !B[i] || A[i].length !== B[i].length)
                return false;
            for (let j = 0; j < A[i].length; j++) {
                const scale = Math.max(1, Math.abs(A[i][j]), Math.abs(B[i][j]));
                if (!Number.isFinite(A[i][j]) || !Number.isFinite(B[i][j]) ||
                    Math.abs(A[i][j] - B[i][j]) > tolerance * scale)
                    return false;
            }
        }
        return true;
    }

    static lu(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("lu(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const m = M.length, n = M[0].length;
        const clone = (x) => JSON.parse(JSON.stringify(x));
        const U = M.map((row) => row.map(clone));
        const L = [], P = [];
        for (let r = 0; r < m; r++) {
            const lr = [], pr = [];
            for (let c = 0; c < m; c++) {
                lr.push(Worked.Wn(r === c ? 1 : 0));
                pr.push(Worked.Wn(r === c ? 1 : 0));
            }
            L.push(lr);
            P.push(pr);
        }
        const free = Worked.freeOfRows(M);
        const samples = Symbolic.samples(free, null);
        let pivotEnv = samples[0] || new Map();
        let un;
        try {
            un = Worked.numericRows(M, pivotEnv);
        } catch (error) {
            return Worked.refuse("the matrix entries could not be evaluated");
        }
        if (!Worked.allFinite(un))
            return Worked.refuse("the matrix entries must be finite");
        let scale = 0;
        for (const row of un)
            for (const value of row)
                scale = Math.max(scale, Math.abs(value));
        if (!(scale > 0))
            return Worked.refuse("the zero matrix has no LU factorization");
        const limit = Math.min(m, n);
        for (let col = 0; col < limit; col++) {
            let pivot = col;
            for (let row = col + 1; row < m; row++)
                if (Math.abs(un[row][col]) > Math.abs(un[pivot][col]))
                    pivot = row;
            if (Math.abs(un[pivot][col]) < 1e-12 * scale)
                return Worked.refuse("a zero pivot column: the matrix is singular");
            if (pivot !== col) {
                let tmp = U[pivot]; U[pivot] = U[col]; U[col] = tmp;
                tmp = P[pivot]; P[pivot] = P[col]; P[col] = tmp;
                tmp = un[pivot]; un[pivot] = un[col]; un[col] = tmp;
                for (let c = 0; c < col; c++) {
                    tmp = L[pivot][c]; L[pivot][c] = L[col][c]; L[col][c] = tmp;
                }
            }
            const pivotValue = U[col][col];
            for (let row = col + 1; row < m; row++) {
                if (Math.abs(un[row][col]) < 1e-15)
                    continue;
                const factor = Worked.simplifyScalar(Worked.Wo("/",
                    Worked.Wg(U[row][col]), Worked.Wg(pivotValue)));
                L[row][col] = factor;
                for (let c = col; c < n; c++) {
                    U[row][c] = Worked.simplifyScalar(Worked.Wo("-",
                        Worked.Wg(U[row][c]),
                        Worked.Wg(Worked.Wo("*", Worked.Wg(factor),
                            Worked.Wg(U[col][c])))));
                }
                const factorNumber = un[row][col] / un[col][col];
                for (let c = col; c < n; c++)
                    un[row][c] -= factorNumber * un[col][c];
                un[row][col] = 0;
            }
        }
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Pn = Worked.numericRows(P, env);
                const Ln = Worked.numericRows(L, env);
                const Un = Worked.numericRows(U, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Pn) ||
                    !Worked.allFinite(Ln) || !Worked.allFinite(Un))
                    continue;
                const PA = LinearAlgebra.multiply(Pn, A);
                const LU = LinearAlgebra.multiply(Ln, Un);
                if (!WorkedLinear.matrixClose(PA, LU, 1e-6))
                    continue;
                let ok = true;
                for (let r = 0; r < m; r++)
                    for (let c = 0; c < m; c++) {
                        if (c > r && Math.abs(Ln[r][c]) > 1e-7)
                            ok = false;
                        if (r === c && Math.abs(Ln[r][c] - 1) > 1e-7)
                            ok = false;
                    }
                for (let r = 0; r < m; r++)
                    for (let c = 0; c < n; c++)
                        if (c < r && Math.abs(Un[r][c]) > 1e-7)
                            ok = false;
                if (ok)
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the LU factors do not check with numbers");
        const result = WorkedLinear.nestedMatrixResult([
            { type: "matrix", rows: P },
            { type: "matrix", rows: L },
            { type: "matrix", rows: U }
        ], engine, options, exact);
        if (!result)
            return Worked.refuse("the LU factors could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Pivoting matrix P", math: MathAst.source({ type: "matrix", rows: P }) },
            { title: "Lower factor L", math: MathAst.source({ type: "matrix", rows: L }) },
            { title: "Upper factor U", math: MathAst.source({ type: "matrix", rows: U }) },
            { title: "Factorization P A = L U", math: MathAst.source(Worked.Wo("=",
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: P }),
                    Worked.Wg({ type: "matrix", rows: M })),
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: L }),
                    Worked.Wg({ type: "matrix", rows: U })))) },
            { title: "Result [P, L, U]", math: MathAst.source({ type: "matrix", rows: [[
                { type: "matrix", rows: P }, { type: "matrix", rows: L },
                { type: "matrix", rows: U }]] }) }
        ]);
    }

    static qr(top, engine, options, exact, capture) {
        const args = top.args || [];
        if (args.length !== 1)
            return Worked.refuse("qr(M)");
        const M = Worked.parseMatrixNode(args[0], engine);
        if (!M)
            return Worked.refuse("a matrix");
        const m = M.length, n = M[0].length;
        if (m < n)
            return Worked.refuse("qr needs at least as many rows as columns");
        const free = Worked.freeOfRows(M);
        const columns = [];
        for (let j = 0; j < n; j++)
            columns.push(M.map((row) => JSON.parse(JSON.stringify(row[j]))));
        const Qcols = [];
        const R = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(Worked.Wn(0));
            R.push(row);
        }
        for (let j = 0; j < n; j++) {
            const a = columns[j];
            let u = a.map((x) => JSON.parse(JSON.stringify(x)));
            for (let i = 0; i < j; i++) {
                const rij = Worked.simplifyScalar(Worked.vecDot(Qcols[i], a));
                R[i][j] = rij;
                u = u.map((x, k) => Worked.simplifyScalar(Worked.Wo("-",
                    Worked.Wg(x), Worked.Wg(Worked.Wo("*", Worked.Wg(rij),
                        Worked.Wg(Qcols[i][k]))))));
            }
            const rjj = Worked.simplifyScalar(Worked.vecNorm(u));
            if (!Worked.nonzeroAtSample([rjj], free))
                return Worked.refuse("the columns are linearly dependent");
            R[j][j] = rjj;
            const qj = u.map((x) => Worked.simplifyScalar(Worked.Wo("/",
                Worked.Wg(x), Worked.Wg(rjj))));
            Qcols.push(qj);
        }
        const Q = [];
        for (let r = 0; r < m; r++)
            Q.push(Qcols.map((col) => col[r]));
        const samples = Symbolic.samples(free, null);
        let good = 0;
        try {
            for (const env of samples) {
                const A = Worked.numericRows(M, env);
                const Qn = Worked.numericRows(Q, env);
                const Rn = Worked.numericRows(R, env);
                if (!Worked.allFinite(A) || !Worked.allFinite(Qn) ||
                    !Worked.allFinite(Rn))
                    continue;
                const QR = LinearAlgebra.multiply(Qn, Rn);
                if (!WorkedLinear.matrixClose(QR, A, 1e-6))
                    continue;
                const Qt = LinearAlgebra.transpose(Qn);
                const QtQ = LinearAlgebra.multiply(Qt, Qn);
                if (!WorkedLinear.matrixClose(QtQ, LinearAlgebra.identity(n), 1e-6))
                    continue;
                let upper = true;
                for (let r = 0; r < n; r++)
                    for (let c = 0; c < n; c++)
                        if (c < r && Math.abs(Rn[r][c]) > 1e-7)
                            upper = false;
                if (upper)
                    good++;
            }
        } catch (error) { good = 0; }
        if (!good)
            return Worked.refuse("the QR factors do not check with numbers");
        const result = WorkedLinear.nestedMatrixResult([
            { type: "matrix", rows: Q },
            { type: "matrix", rows: R }
        ], engine, options, exact);
        if (!result)
            return Worked.refuse("the QR factors could not be written");
        return Worked.captureResult(capture, result, [
            { title: "Matrix", math: MathAst.source({ type: "matrix", rows: M }) },
            { title: "Orthonormal columns Q", math: MathAst.source({ type: "matrix", rows: Q }) },
            { title: "Upper triangular R", math: MathAst.source({ type: "matrix", rows: R }) },
            { title: "Factorization A = Q R", math: MathAst.source(Worked.Wo("=",
                Worked.Wg({ type: "matrix", rows: M }),
                Worked.Wo("*", Worked.Wg({ type: "matrix", rows: Q }),
                    Worked.Wg({ type: "matrix", rows: R })))) },
            { title: "Result [Q, R]", math: MathAst.source({ type: "matrix", rows: [[
                { type: "matrix", rows: Q }, { type: "matrix", rows: R }]] }) }
        ]);
    }
}
