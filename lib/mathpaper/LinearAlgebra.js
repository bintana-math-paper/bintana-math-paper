/*
 * LinearAlgebra -- small dense matrices without widgets.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Rows are separated by semicolons or newlines, cells by commas, and optional
 * brackets are ignored.  Determinants and inverses use Gaussian elimination;
 * eigenvalues reuse the symmetric Jacobi routine in Engine.
 */
"use strict";

export class LinearAlgebra {

    static parse(text) {
        let source = typeof text === "string" ? text : "";
        source = source.split("[").join("").split("]").join("");
        const lines = source.indexOf(";") >= 0
                    ? source.split(";")
                    : source.split("\n");
        const matrix = [];
        for (let r = 0; r < lines.length; r++) {
            const line = lines[r].trim();
            if (!line)
                continue;
            const cells = line.split(",").map((cell) => cell.trim());
            const row = [];
            for (let c = 0; c < cells.length; c++) {
                const value = SolveBlock.readNumber(cells[c]);
                if (!Engine.finite(value))
                    throw new Error("a matrix cell is not a number: " + cells[c]);
                row.push(value);
            }
            if (!row.length)
                throw new Error("a matrix row is empty");
            if (matrix.length && row.length !== matrix[0].length)
                throw new Error("every matrix row needs the same number of cells");
            matrix.push(row);
        }
        if (!matrix.length)
            throw new Error("the matrix is empty");
        return matrix;
    }

    /* The largest absolute entry: what a tolerance is relative to. */
    static magnitude(matrix) {
        let max = 0;
        for (let r = 0; r < matrix.length; r++)
            for (let c = 0; c < matrix[r].length; c++)
                max = Math.max(max, Math.abs(matrix[r][c]));
        return max > 0 ? max : 1;
    }

    /* The largest absolute value in a list, 0 when it is empty. */
    static maxAbs(values) {
        let max = 0;
        for (let i = 0; i < values.length; i++)
            max = Math.max(max, Math.abs(values[i]));
        return max;
    }

    /* The largest absolute right-hand side, 1 when it cannot be read. */
    static rightMagnitude(right, n) {
        try {
            const values = LinearAlgebra.parseRight(right, n);
            const max = LinearAlgebra.maxAbs(values);
            return max > 0 ? max : 1;
        } catch (error) {
            return 1;
        }
    }

    static determinant(matrix) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("the determinant needs a square matrix");
        const a = matrix.map((row) => row.slice());
        const tolerance = 1e-12 * LinearAlgebra.magnitude(matrix);
        let det = 1;
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < tolerance)
                return 0;
            if (pivot !== col) {
                const row = a[pivot];
                a[pivot] = a[col];
                a[col] = row;
                det = -det;
            }
            det *= a[col][col];
            for (let row = col + 1; row < n; row++) {
                const factor = a[row][col] / a[col][col];
                for (let c = col; c < n; c++)
                    a[row][c] -= factor * a[col][c];
            }
        }
        return det;
    }

    static inverse(matrix) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("the inverse needs a square matrix");
        const a = [];
        for (let r = 0; r < n; r++) {
            const row = matrix[r].slice();
            for (let c = 0; c < n; c++)
                row.push(r === c ? 1 : 0);
            a.push(row);
        }
        const tolerance = 1e-12 * LinearAlgebra.magnitude(matrix);
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < tolerance)
                throw new Error("the matrix is singular");
            if (pivot !== col) {
                const row = a[pivot];
                a[pivot] = a[col];
                a[col] = row;
            }
            const divisor = a[col][col];
            for (let c = 0; c < 2 * n; c++)
                a[col][c] /= divisor;
            for (let row = 0; row < n; row++) {
                if (row === col)
                    continue;
                const factor = a[row][col];
                for (let c = 0; c < 2 * n; c++)
                    a[row][c] -= factor * a[col][c];
            }
        }
        const result = [];
        for (let r = 0; r < n; r++)
            result.push(a[r].slice(n));
        return result;
    }

    static eigenvalues(matrix) {
        return LinearAlgebra.spectrum(matrix);
    }

    /* A thin QR by Householder reflections: A = Q*R with Q m x m and R m x n.
     * The sign of each reflector is chosen so the diagonal of R is not made
     * worse by cancellation. */
    static qr(matrix) {
        const m = matrix.length, n = matrix[0].length;
        const a = matrix.map((row) => row.slice());
        const q = LinearAlgebra.identity(m);
        const k = Math.min(m, n);
        const scale = LinearAlgebra.magnitude(matrix);
        for (let col = 0; col < k; col++) {
            let norm = 0;
            for (let i = col; i < m; i++)
                norm += a[i][col] * a[i][col];
            norm = Math.sqrt(norm);
            if (norm < 1e-14 * scale)
                continue;
            const alpha = a[col][col] >= 0 ? -norm : norm;
            const v = [];
            for (let i = col; i < m; i++)
                v.push(a[i][col]);
            v[0] -= alpha;
            let vnorm = 0;
            for (let i = 0; i < v.length; i++)
                vnorm += v[i] * v[i];
            if (vnorm < 1e-30 * scale * scale)
                continue;
            for (let j = col; j < n; j++) {
                let dot = 0;
                for (let i = col; i < m; i++)
                    dot += v[i - col] * a[i][j];
                const factor = 2 * dot / vnorm;
                for (let i = col; i < m; i++)
                    a[i][j] -= factor * v[i - col];
            }
            for (let i = 0; i < m; i++) {
                let dot = 0;
                for (let j = col; j < m; j++)
                    dot += q[i][j] * v[j - col];
                const factor = 2 * dot / vnorm;
                for (let j = col; j < m; j++)
                    q[i][j] -= factor * v[j - col];
            }
        }
        for (let i = 0; i < m; i++)
            for (let j = 0; j < n && j < i; j++)
                a[i][j] = 0;
        return { Q: q, R: a };
    }

    /* One-sided Jacobi SVD, thin: A = U*diag(S)*V^T with U m x k, V n x k
     * and k = min(m, n).  The columns of A are rotated until they are
     * orthogonal; their norms are the singular values. */
    static svd(matrix) {
        const m = matrix.length, n = matrix[0].length;
        if (m < n) {
            const transposed = LinearAlgebra.svd(
                LinearAlgebra.transpose(matrix));
            return { U: transposed.V, S: transposed.S, V: transposed.U };
        }
        const b = matrix.map((row) => row.slice());
        const v = LinearAlgebra.identity(n);
        for (let sweep = 0; sweep < 80; sweep++) {
            let rotated = false;
            for (let p = 0; p < n - 1; p++) {
                for (let q = p + 1; q < n; q++) {
                    let alpha = 0, beta = 0, gamma = 0;
                    for (let i = 0; i < m; i++) {
                        alpha += b[i][p] * b[i][p];
                        beta += b[i][q] * b[i][q];
                        gamma += b[i][p] * b[i][q];
                    }
                    if (Math.abs(gamma) <=
                        1e-14 * Math.sqrt(alpha * beta))
                        continue;
                    rotated = true;
                    const zeta = (beta - alpha) / (2 * gamma);
                    const t = (zeta >= 0 ? 1 : -1) /
                              (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
                    const c = 1 / Math.sqrt(1 + t * t);
                    const s = c * t;
                    for (let i = 0; i < m; i++) {
                        const bp = b[i][p], bq = b[i][q];
                        b[i][p] = c * bp - s * bq;
                        b[i][q] = s * bp + c * bq;
                    }
                    for (let i = 0; i < n; i++) {
                        const vp = v[i][p], vq = v[i][q];
                        v[i][p] = c * vp - s * vq;
                        v[i][q] = s * vp + c * vq;
                    }
                }
            }
            if (!rotated)
                break;
        }

        const order = [];
        for (let j = 0; j < n; j++) {
            let sum = 0;
            for (let i = 0; i < m; i++)
                sum += b[i][j] * b[i][j];
            order.push({ index: j, value: Math.sqrt(sum) });
        }
        order.sort((left, right) => right.value - left.value);

        const u = LinearAlgebra.zeros(m, n);
        const vout = LinearAlgebra.zeros(n, n);
        const values = [];
        const tolerance = 1e-14 * (order.length ? order[0].value : 0);
        for (let k = 0; k < n; k++) {
            const item = order[k];
            values.push(item.value);
            for (let i = 0; i < m; i++)
                u[i][k] = item.value > tolerance
                        ? b[i][item.index] / item.value : 0;
            for (let i = 0; i < n; i++)
                vout[i][k] = v[i][item.index];
        }
        for (let k = 0; k < n; k++) {
            if (values[k] > tolerance)
                continue;
            for (let candidate = 0; candidate < m; candidate++) {
                const vector = [];
                for (let i = 0; i < m; i++)
                    vector.push(i === candidate ? 1 : 0);
                for (let j = 0; j < n; j++) {
                    let dot = 0;
                    for (let i = 0; i < m; i++)
                        dot += vector[i] * u[i][j];
                    for (let i = 0; i < m; i++)
                        vector[i] -= dot * u[i][j];
                }
                let norm = 0;
                for (let i = 0; i < m; i++)
                    norm += vector[i] * vector[i];
                norm = Math.sqrt(norm);
                if (norm > 1e-8) {
                    for (let i = 0; i < m; i++)
                        u[i][k] = vector[i] / norm;
                    break;
                }
            }
        }
        return { U: u, S: values, V: vout };
    }

    static identity(n) {
        const result = [];
        for (let r = 0; r < n; r++) {
            const row = [];
            for (let c = 0; c < n; c++)
                row.push(r === c ? 1 : 0);
            result.push(row);
        }
        return result;
    }

    static zeros(rows, columns) {
        const result = [];
        for (let r = 0; r < rows; r++) {
            const row = [];
            for (let c = 0; c < columns; c++)
                row.push(0);
            result.push(row);
        }
        return result;
    }

    static multiply(left, right) {
        if (left[0].length !== right.length)
            throw new Error("multiplying needs the left columns to match " +
                            "the right rows");
        const result = LinearAlgebra.zeros(left.length, right[0].length);
        for (let i = 0; i < left.length; i++)
            for (let j = 0; j < right[0].length; j++) {
                let sum = 0;
                for (let k = 0; k < right.length; k++)
                    sum += left[i][k] * right[k][j];
                result[i][j] = sum;
            }
        return result;
    }

    static solveResidual(matrix, values, right) {
        const b = LinearAlgebra.parseRight(right, matrix.length);
        let largest = 0;
        for (let i = 0; i < matrix.length; i++) {
            let sum = 0;
            for (let j = 0; j < matrix[i].length; j++)
                sum += matrix[i][j] * values[j];
            largest = Math.max(largest, Math.abs(sum - b[i]));
        }
        return largest;
    }

    static isSymmetric(matrix, tolerance) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            return false;
        const limit = tolerance === undefined
                    ? 1e-9 * LinearAlgebra.magnitude(matrix) : tolerance;
        for (let r = 0; r < n; r++)
            for (let c = 0; c < n; c++)
                if (Math.abs(matrix[r][c] - matrix[c][r]) > limit)
                    return false;
        return true;
    }

    /* Faddeev-LeVerrier: the coefficients of
     * lambda^n + c[1] lambda^(n-1) + ... + c[n]. */
    static characteristic(matrix) {
        const n = matrix.length;
        const c = [1];
        let m = LinearAlgebra.identity(n);
        for (let k = 1; k <= n; k++) {
            m = LinearAlgebra.multiply(m, matrix);
            let trace = 0;
            for (let i = 0; i < n; i++)
                trace += m[i][i];
            const coefficient = -trace / k;
            c.push(coefficient);
            for (let i = 0; i < n; i++)
                m[i][i] += coefficient;
        }
        return c;
    }

    static cAdd(a, b) {
        return { re: a.re + b.re, im: a.im + b.im };
    }

    static cSub(a, b) {
        return { re: a.re - b.re, im: a.im - b.im };
    }

    static cMul(a, b) {
        return { re: a.re * b.re - a.im * b.im,
                 im: a.re * b.im + a.im * b.re };
    }

    static cDiv(a, b) {
        const size = b.re * b.re + b.im * b.im;
        return { re: (a.re * b.re + a.im * b.im) / size,
                 im: (a.im * b.re - a.re * b.im) / size };
    }

    static cAbs(a) {
        return Math.sqrt(a.re * a.re + a.im * a.im);
    }

    static polynomial(c, z) {
        let value = { re: c[0], im: 0 };
        for (let i = 1; i < c.length; i++)
            value = LinearAlgebra.cAdd(
                LinearAlgebra.cMul(value, z), { re: c[i], im: 0 });
        return value;
    }

    /* Durand-Kerner on the characteristic polynomial.  Small matrices are
     * what a paper shows; the iteration is enough there and reports complex
     * pairs as they are instead of pretending every root is real. */
    static polynomialRoots(c) {
        const n = c.length - 1;
        if (n === 1)
            return [{ re: -c[1], im: 0 }];
        let radius = 0;
        for (let i = 1; i < c.length; i++)
            radius = Math.max(radius, Math.abs(c[i]));
        radius = 1 + radius;
        const roots = [];
        for (let i = 0; i < n; i++) {
            const angle = 2 * Math.PI * i / n + 0.4;
            roots.push({ re: radius * Math.cos(angle),
                         im: radius * Math.sin(angle) });
        }
        let converged = false;
        for (let iteration = 0; iteration < 2000; iteration++) {
            let largest = 0;
            for (let i = 0; i < n; i++) {
                const value = LinearAlgebra.polynomial(c, roots[i]);
                let denominator = { re: 1, im: 0 };
                for (let j = 0; j < n; j++) {
                    if (j === i)
                        continue;
                    denominator = LinearAlgebra.cMul(
                        denominator, LinearAlgebra.cSub(roots[i], roots[j]));
                }
                if (LinearAlgebra.cAbs(denominator) < 1e-300) {
                    roots[i] = LinearAlgebra.cAdd(
                        roots[i], { re: 1e-6, im: 1e-6 });
                    continue;
                }
                const delta = LinearAlgebra.cDiv(value, denominator);
                roots[i] = LinearAlgebra.cSub(roots[i], delta);
                largest = Math.max(largest,
                                   LinearAlgebra.cAbs(delta) /
                                   (1 + LinearAlgebra.cAbs(roots[i])));
            }
            if (largest < 1e-13) {
                converged = true;
                break;
            }
        }
        if (!converged)
            throw new Error("the eigenvalues did not converge");
        for (let i = 0; i < n; i++) {
            const r = LinearAlgebra.cAbs(roots[i]);
            let bound = 0;
            for (let k = 0; k < c.length; k++)
                bound = bound * r + Math.abs(c[k]);
            if (LinearAlgebra.cAbs(LinearAlgebra.polynomial(c, roots[i])) >
                1e-6 * Math.max(1, bound))
                throw new Error("the eigenvalues did not converge");
        }
        const clean = [];
        for (let i = 0; i < roots.length; i++) {
            const root = roots[i];
            const scale = Math.max(1, Math.abs(root.re));
            clean.push(Math.abs(root.im) <= 1e-7 * scale
                       ? { re: root.re, im: 0 }
                       : { re: root.re, im: root.im });
        }
        clean.sort((left, right) => left.re - right.re ||
                                    left.im - right.im);
        return clean;
    }

    static spectrum(matrix) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("eigenvalues need a square matrix");
        if (LinearAlgebra.isSymmetric(matrix))
            return SolveBlock.symmetricEigenvalues(matrix)
                         .sort((a, b) => a - b)
                         .map((value) => ({ re: value, im: 0 }));
        /* The characteristic polynomial is built on the matrix divided by
         * its largest entry: its coefficients then stay bounded, and the
         * roots are scaled back once. */
        const scale = LinearAlgebra.magnitude(matrix);
        const normalized = matrix.map((row) =>
            row.map((value) => value / scale));
        const roots = LinearAlgebra.polynomialRoots(
            LinearAlgebra.characteristic(normalized));
        return roots.map((root) => ({ re: root.re * scale,
                                      im: root.im * scale }));
    }

    static formatComplex(value, scale) {
        if (!value.im)
            return SolveBlock.formatSolveValue(value.re, scale);
        const sign = value.im < 0 ? " - " : " + ";
        return SolveBlock.formatSolveValue(value.re, scale) + sign +
               SolveBlock.formatSolveValue(Math.abs(value.im), scale) + "i";
    }

    static trace(matrix) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("the trace needs a square matrix");
        let sum = 0;
        for (let i = 0; i < n; i++)
            sum += matrix[i][i];
        return sum;
    }

    static rank(matrix) {
        const a = matrix.map((row) => row.slice());
        const rows = a.length, cols = a[0].length;
        const tolerance = 1e-12 * LinearAlgebra.magnitude(matrix);
        let rank = 0;
        for (let col = 0; col < cols && rank < rows; col++) {
            let pivot = rank;
            for (let row = rank + 1; row < rows; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < tolerance)
                continue;
            if (pivot !== rank) {
                const row = a[pivot];
                a[pivot] = a[rank];
                a[rank] = row;
            }
            const divisor = a[rank][col];
            for (let c = col; c < cols; c++)
                a[rank][c] /= divisor;
            for (let row = 0; row < rows; row++) {
                if (row === rank)
                    continue;
                const factor = a[row][col];
                if (Math.abs(factor) < 1e-15)
                    continue;
                for (let c = col; c < cols; c++)
                    a[row][c] -= factor * a[rank][c];
            }
            rank++;
        }
        return rank;
    }

    static transpose(matrix) {
        const result = [];
        for (let c = 0; c < matrix[0].length; c++) {
            const row = [];
            for (let r = 0; r < matrix.length; r++)
                row.push(matrix[r][c]);
            result.push(row);
        }
        return result;
    }

    static parseRight(text, count) {
        let source = typeof text === "string" ? text : "";
        source = source.split(";").join(",").split("\n").join(",");
        const values = [];
        const parts = source.split(",");
        for (let i = 0; i < parts.length; i++) {
            const item = parts[i].trim();
            if (!item)
                continue;
            const value = SolveBlock.readNumber(item);
            if (!Engine.finite(value))
                throw new Error("a right-hand value is not a number: " + item);
            values.push(value);
        }
        if (values.length !== count)
            throw new Error("the right-hand side needs " + count + " values");
        return values;
    }

    static solve(matrix, right) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("solving needs a square matrix");
        const values = LinearAlgebra.parseRight(right, n);
        const tolerance = 1e-12 * LinearAlgebra.magnitude(matrix);
        const a = [];
        for (let r = 0; r < n; r++) {
            const row = matrix[r].slice();
            row.push(values[r]);
            a.push(row);
        }
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < tolerance)
                throw new Error("the matrix is singular");
            if (pivot !== col) {
                const row = a[pivot];
                a[pivot] = a[col];
                a[col] = row;
            }
            const divisor = a[col][col];
            for (let c = col; c <= n; c++)
                a[col][c] /= divisor;
            for (let row = 0; row < n; row++) {
                if (row === col)
                    continue;
                const factor = a[row][col];
                for (let c = col; c <= n; c++)
                    a[row][c] -= factor * a[col][c];
            }
        }
        const result = [];
        for (let r = 0; r < n; r++)
            result.push(a[r][n]);
        return result;
    }

    static lu(matrix) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("LU needs a square matrix");
        const a = matrix.map((row) => row.slice());
        const tolerance = 1e-12 * LinearAlgebra.magnitude(matrix);
        const lower = [], perm = [];
        for (let r = 0; r < n; r++) {
            const row = [], p = [];
            for (let c = 0; c < n; c++) {
                row.push(r === c ? 1 : 0);
                p.push(r === c ? 1 : 0);
            }
            lower.push(row);
            perm.push(p);
        }
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < tolerance)
                throw new Error("the matrix is singular");
            if (pivot !== col) {
                let row = a[pivot]; a[pivot] = a[col]; a[col] = row;
                row = perm[pivot]; perm[pivot] = perm[col]; perm[col] = row;
                for (let c = 0; c < col; c++) {
                    const value = lower[pivot][c];
                    lower[pivot][c] = lower[col][c];
                    lower[col][c] = value;
                }
            }
            for (let row = col + 1; row < n; row++) {
                const factor = a[row][col] / a[col][col];
                lower[row][col] = factor;
                for (let c = col; c < n; c++)
                    a[row][c] -= factor * a[col][c];
            }
        }
        return { L: lower, U: a, P: perm };
    }

    static formatMatrix(matrix, scale) {
        const rows = [];
        for (let r = 0; r < matrix.length; r++) {
            const cells = [];
            for (let c = 0; c < matrix[r].length; c++)
                cells.push(SolveBlock.formatSolveValue(matrix[r][c], scale));
            rows.push("[" + cells.join(", ") + "]");
        }
        return "[" + rows.join(", ") + "]";
    }

    /* What the matrix region would report, without drawing it: "" when the
     * operation succeeds.  The window counts this beside the other errors. */
    static errorOf(text, operation, right) {
        try {
            LinearAlgebra.summary(text, operation, right);
            return "";
        } catch (error) {
            return Engine.message(error);
        }
    }

    static summary(text, operation, right) {
        const matrix = LinearAlgebra.parse(text);
        const scale = LinearAlgebra.magnitude(matrix);
        const n = matrix.length;
        const rhs = LinearAlgebra.rightMagnitude(right || "", n);
        if (operation === "inverse")
            return Locale.Text("inverse = {0}", LinearAlgebra.formatMatrix(
                LinearAlgebra.inverse(matrix), 1 / scale));
        if (operation === "eigenvalues") {
            const values = LinearAlgebra.spectrum(matrix);
            return Locale.Text("eigenvalues = {0}", values.map(
                (value) => LinearAlgebra.formatComplex(value, scale)).join(", "));
        }
        if (operation === "qr") {
            const parts = LinearAlgebra.qr(matrix);
            return Locale.Text("Q = {0}\nR = {1}",
                               LinearAlgebra.formatMatrix(parts.Q, scale),
                               LinearAlgebra.formatMatrix(parts.R, scale));
        }
        if (operation === "svd") {
            const parts = LinearAlgebra.svd(matrix);
            return Locale.Text("S = [{0}]\nU = {1}\nV = {2}",
                               parts.S.map((value) =>
                                   SolveBlock.formatSolveValue(value, scale)).join(", "),
                               LinearAlgebra.formatMatrix(parts.U),
                               LinearAlgebra.formatMatrix(parts.V));
        }
        if (operation === "multiply") {
            const second = LinearAlgebra.parse(right || "");
            const product = LinearAlgebra.multiply(matrix, second);
            return Locale.Text("product = {0}", LinearAlgebra.formatMatrix(
                product, LinearAlgebra.magnitude(product)));
        }
        if (operation === "residual") {
            const values = LinearAlgebra.solve(matrix, right || "");
            const residual = LinearAlgebra.solveResidual(matrix, values,
                                                          right || "");
            const terms = scale * LinearAlgebra.maxAbs(values) + rhs;
            return Locale.Text("solution = [{0}], residual = {1}",
                               values.map((value) =>
                                   SolveBlock.formatSolveValue(value, rhs)).join(", "),
                               SolveBlock.formatSolveValue(residual, terms));
        }
        if (operation === "trace")
            return Locale.Text("trace = {0}", SolveBlock.formatSolveValue(
                LinearAlgebra.trace(matrix), scale));
        if (operation === "rank")
            return Locale.Text("rank = {0}", LinearAlgebra.rank(matrix));
        if (operation === "transpose")
            return Locale.Text("transpose = {0}", LinearAlgebra.formatMatrix(
                LinearAlgebra.transpose(matrix), scale));
        if (operation === "solve") {
            const values = LinearAlgebra.solve(matrix, right || "");
            return Locale.Text("solution = [{0}]", values.map(
                (value) => SolveBlock.formatSolveValue(value, rhs)).join(", "));
        }
        if (operation === "lu") {
            const parts = LinearAlgebra.lu(matrix);
            return Locale.Text("L = {0}\nU = {1}\nP = {2}",
                               LinearAlgebra.formatMatrix(parts.L, scale),
                               LinearAlgebra.formatMatrix(parts.U, scale),
                               LinearAlgebra.formatMatrix(parts.P));
        }
        const detScale = Math.pow(scale, n);
        return Locale.Text("det = {0}", SolveBlock.formatSolveValue(
            LinearAlgebra.determinant(matrix),
            Engine.finite(detScale) && detScale > 0 ? detScale : scale));
    }
}
