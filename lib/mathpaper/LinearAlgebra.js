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
                const value = Number(cells[c]);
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

    static determinant(matrix) {
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("the determinant needs a square matrix");
        const a = matrix.map((row) => row.slice());
        let det = 1;
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < 1e-12)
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
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < 1e-12)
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
        const n = matrix.length;
        if (matrix[0].length !== n)
            throw new Error("eigenvalues need a square matrix");
        for (let r = 0; r < n; r++)
            for (let c = 0; c < n; c++)
                if (Math.abs(matrix[r][c] - matrix[c][r]) > 1e-9)
                    throw new Error("eigenvalues need a symmetric matrix");
        return Engine.symmetricEigenvalues(matrix)
                     .sort((a, b) => a - b);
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
        let rank = 0;
        for (let col = 0; col < cols && rank < rows; col++) {
            let pivot = rank;
            for (let row = rank + 1; row < rows; row++)
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col]))
                    pivot = row;
            if (Math.abs(a[pivot][col]) < 1e-12)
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
            const value = Number(item);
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
            if (Math.abs(a[pivot][col]) < 1e-12)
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
            if (Math.abs(a[pivot][col]) < 1e-12)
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

    static formatMatrix(matrix) {
        const rows = [];
        for (let r = 0; r < matrix.length; r++) {
            const cells = [];
            for (let c = 0; c < matrix[r].length; c++)
                cells.push(Engine.formatSolveValue(matrix[r][c]));
            rows.push("[" + cells.join(", ") + "]");
        }
        return "[" + rows.join(", ") + "]";
    }

    static summary(text, operation, right) {
        const matrix = LinearAlgebra.parse(text);
        if (operation === "inverse")
            return "inverse = " + LinearAlgebra.formatMatrix(
                LinearAlgebra.inverse(matrix));
        if (operation === "eigenvalues") {
            const values = LinearAlgebra.eigenvalues(matrix);
            return "eigenvalues = " + values.map(
                (value) => Engine.formatSolveValue(value)).join(", ");
        }
        if (operation === "trace")
            return "trace = " + Engine.formatSolveValue(
                LinearAlgebra.trace(matrix));
        if (operation === "rank")
            return "rank = " + LinearAlgebra.rank(matrix);
        if (operation === "transpose")
            return "transpose = " + LinearAlgebra.formatMatrix(
                LinearAlgebra.transpose(matrix));
        if (operation === "solve") {
            const values = LinearAlgebra.solve(matrix, right || "");
            return "solution = [" + values.map(
                (value) => Engine.formatSolveValue(value)).join(", ") + "]";
        }
        if (operation === "lu") {
            const parts = LinearAlgebra.lu(matrix);
            return "L = " + LinearAlgebra.formatMatrix(parts.L) +
                   "\nU = " + LinearAlgebra.formatMatrix(parts.U) +
                   "\nP = " + LinearAlgebra.formatMatrix(parts.P);
        }
        return "det = " + Engine.formatSolveValue(
            LinearAlgebra.determinant(matrix));
    }
}
