/*
 * SolveBlock -- the `find` solve blocks: linear systems and weighted least
 * squares, nonlinear Newton/Gauss-Newton with deterministic multi-start
 * seeds, GiAC's exact solve, unit-aware least squares, and the residuals,
 * iterations, diagnostics and covariance the region reports.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SolveBlock {

    static linearError() {
        const error = new Error(Locale.Text("the solve block only handles linear equations"));
        error.linearOnly = true;
        return error;
    }

    static noRealValue(message) {
        const error = new Error(message);
        error.noRealValue = true;
        return error;
    }

    static linearPart(node, variables, out, resolve) {
        if (!node)
            throw new Error(Locale.Text("an equation is empty"));
        if (node.type === "num") {
            const value = Number(node.text);
            if (!Engine.finite(value))
                throw new Error(Locale.Text("the solve block needs numbers"));
            out.constant += value;
            return;
        }
        if (node.type === "sym") {
            const at = variables.indexOf(node.name);
            if (at >= 0) {
                out.coefficients[at] += 1;
                return;
            }
            if (resolve) {
                const value = resolve(node.name);
                if (!Engine.finite(value))
                    throw new Error(Locale.Text("the solve block cannot use {0}", node.name));
                out.constant += value;
                return;
            }
            throw new Error(Locale.Text("the solve block does not know {0}", node.name));
        }
        if (node.type === "group") {
            SolveBlock.linearPart(node.value, variables, out, resolve);
            return;
        }
        if (node.type === "unary") {
            SolveBlock.linearPart(node.arg, variables, out, resolve);
            if (node.op === "-") {
                out.constant = -out.constant;
                for (let i = 0; i < out.coefficients.length; i++)
                    out.coefficients[i] = -out.coefficients[i];
            }
            return;
        }
        if (node.type === "binary") {
            if (node.op === "+" || node.op === "-") {
                const right = SolveBlock.linearBlank(variables);
                SolveBlock.linearPart(node.left, variables, out, resolve);
                SolveBlock.linearPart(node.right, variables, right, resolve);
                const sign = node.op === "-" ? -1 : 1;
                out.constant += sign * right.constant;
                for (let i = 0; i < out.coefficients.length; i++)
                    out.coefficients[i] += sign * right.coefficients[i];
                return;
            }
            if (node.op === "*" || node.op === "/") {
                const left = SolveBlock.linearBlank(variables);
                const right = SolveBlock.linearBlank(variables);
                SolveBlock.linearPart(node.left, variables, left, resolve);
                SolveBlock.linearPart(node.right, variables, right, resolve);
                if (node.op === "/" && SolveBlock.linearHasVariables(right))
                    throw SolveBlock.linearError();
                if (!SolveBlock.linearHasVariables(left) &&
                    !SolveBlock.linearHasVariables(right)) {
                    out.constant = node.op === "*" ? left.constant * right.constant
                                                   : left.constant / right.constant;
                    return;
                }
                if (SolveBlock.linearHasVariables(left) &&
                    SolveBlock.linearHasVariables(right))
                    throw SolveBlock.linearError();
                if (SolveBlock.linearHasVariables(left)) {
                    const factor = node.op === "*" ? right.constant
                                                   : 1 / right.constant;
                    out.constant = left.constant * factor;
                    for (let i = 0; i < out.coefficients.length; i++)
                        out.coefficients[i] = left.coefficients[i] * factor;
                } else {
                    const factor = left.constant;
                    out.constant = right.constant * factor;
                    for (let i = 0; i < out.coefficients.length; i++)
                        out.coefficients[i] = right.coefficients[i] * factor;
                }
                return;
            }
            if (node.op === "^") {
                const exponent = SolveBlock.linearBlank(variables);
                SolveBlock.linearPart(node.right, variables, exponent, resolve);
                if (SolveBlock.linearHasVariables(exponent))
                    throw SolveBlock.linearError();
                if (exponent.constant !== 0 && exponent.constant !== 1)
                    throw SolveBlock.linearError();
                if (exponent.constant === 1)
                    SolveBlock.linearPart(node.left, variables, out, resolve);
                else
                    out.constant += 1;
                return;
            }
        }
        throw SolveBlock.linearError();
    }

    static linearBlank(variables) {
        const coefficients = [];
        for (let i = 0; i < variables.length; i++)
            coefficients.push(0);
        return { coefficients: coefficients, constant: 0 };
    }

    static linearHasVariables(part) {
        for (let i = 0; i < part.coefficients.length; i++)
            if (Math.abs(part.coefficients[i]) > 1e-15)
                return true;
        return false;
    }

    /* `scale` is the magnitude the answer is read against (a matrix's
     * entries, a right-hand side, a residual's terms): a value far below it
     * is rounding noise and prints 0.  Without a scale the old absolute
     * floor stays, for the callers that have no reference. */
    static formatSolveValue(value, scale) {
        const floor = scale === undefined
                    ? 1e-12
                    : 1e-12 * Math.max(Math.abs(scale), 1e-300);
        if (Math.abs(value) < floor)
            return "0";
        return String(Number(value.toPrecision(Engine.precision())));
    }

    /* `x, y [m]` or `x [kg], y [m]`: a declared unit is in brackets. */
    static solveVariables(variables) {
        const parts = typeof variables === "string" ? variables.split(",") : [];
        const list = [];
        for (let i = 0; i < parts.length; i++) {
            let item = parts[i].trim();
            let unit = "";
            let declared = false;
            const open = item.indexOf("[");
            const close = item.lastIndexOf("]");
            if (open > 0 && close > open) {
                unit = item.slice(open + 1, close).trim();
                item = item.slice(0, open).trim();
                declared = true;
                if (unit === "1" || unit.toLowerCase() === "unitless")
                    unit = "";
            }
            if (item)
                list.push({ name: item, unit: unit, declared: declared });
        }
        return list;
    }

    static variableNames(variables) {
        return SolveBlock.solveVariables(variables).map((item) => item.name);
    }

    static formatSolution(names, values, separator) {
        const parts = [];
        for (let i = 0; i < names.length; i++)
            parts.push(names[i] + " = " + SolveBlock.formatSolveValue(values[i]));
        return parts.join(separator || ", ");
    }

    /* A linear solve block: one equation per line, comma-separated variables.
     * This is deliberately a numeric linear slice, not Mathcad's full solve. */
    static solveLinearValues(equations, variables, resolve, weightsText, info) {
        const names = SolveBlock.variableNames(variables);
        if (!names.length)
            throw new Error(Locale.Text("the solve block needs at least one variable"));
        for (let i = 0; i < names.length; i++)
            if (!Engine.identifier(names[i]))
                throw new Error(Locale.Text("\"{0}\" is not a variable name", names[i]));
            else if (names.indexOf(names[i]) !== i)
                throw new Error(Locale.Text("\"{0}\" is repeated", names[i]));

        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (lines.length < names.length)
            throw new Error(Locale.Text("the solve block needs at least as many equations as variables"));

        let weights = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weights = weightsText.split(",").map((value) => Number(value.trim()));
            if (weights.length !== lines.length ||
                weights.some((value) => !Engine.finite(value) || value < 0))
                throw new Error(Locale.Text("the solve weights need one non-negative number per equation"));
        }

        const matrix = [], right = [];
        for (let i = 0; i < lines.length; i++) {
            const node = MathAst.parse(lines[i]);
            if (!node || node.type !== "binary" || node.op !== "=")
                throw new Error(Locale.Text("every solve block line needs an equation"));
            const left = SolveBlock.linearBlank(names);
            const rightPart = SolveBlock.linearBlank(names);
            SolveBlock.linearPart(node.left, names, left, resolve);
            SolveBlock.linearPart(node.right, names, rightPart, resolve);
            const row = [];
            for (let c = 0; c < names.length; c++)
                row.push(left.coefficients[c] - rightPart.coefficients[c]);
            matrix.push(row);
            right.push(-(left.constant - rightPart.constant));
        }

        let solution;
        if (matrix.length === names.length) {
            solution = SolveBlock.solveGaussian(matrix, right);
        } else {
            const normal = [];
            const normalRight = [];
            for (let c = 0; c < names.length; c++) {
                const row = [];
                for (let d = 0; d < names.length; d++) {
                    let sum = 0;
                    for (let r = 0; r < matrix.length; r++) {
                        const weight = weights.length ? weights[r] : 1;
                        sum += weight * matrix[r][c] * matrix[r][d];
                    }
                    row.push(sum);
                }
                normal.push(row);
                let sum = 0;
                for (let r = 0; r < matrix.length; r++) {
                    const weight = weights.length ? weights[r] : 1;
                    sum += weight * matrix[r][c] * right[r];
                }
                normalRight.push(sum);
            }
            solution = SolveBlock.solveGaussian(normal, normalRight);
        }

        if (!solution)
            throw new Error(Locale.Text("the solve block is singular (no unique solution)"));
        if (info) {
            info.names = names;
            info.matrix = matrix;
            info.right = right;
            info.weights = weights;
            info.solution = solution;
            info.overdetermined = matrix.length > names.length;
        }
        return solution;
    }

    static solveGaussian(matrix, right) {
        const n = right.length;
        let scale = 0;
        for (let row = 0; row < n; row++)
            for (let col = 0; col < n; col++)
                scale = Math.max(scale, Math.abs(matrix[row][col]));
        const tolerance = 1e-12 * (scale > 0 ? scale : 1);
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col]))
                    pivot = row;
            if (Math.abs(matrix[pivot][col]) < tolerance)
                return null;
            if (pivot !== col) {
                const row = matrix[pivot];
                matrix[pivot] = matrix[col];
                matrix[col] = row;
                const value = right[pivot];
                right[pivot] = right[col];
                right[col] = value;
            }
            const divisor = matrix[col][col];
            for (let c = col; c < n; c++)
                matrix[col][c] /= divisor;
            right[col] /= divisor;
            for (let row = 0; row < n; row++) {
                if (row === col)
                    continue;
                const factor = matrix[row][col];
                if (Math.abs(factor) < 1e-15)
                    continue;
                for (let c = col; c < n; c++)
                    matrix[row][c] -= factor * matrix[col][c];
                right[row] -= factor * right[col];
            }
        }
        return right;
    }

    /* ∂residual/∂x by a central difference, or a one-sided one when a side
     * has no real value (√x at x = 0). */
    static slope(line, names, values, plus, minus, h, here) {
        /* compiled, a point costs nothing: a four-point difference, whose
         * error (h^4) is far below a two-point one's (h^2), so a fit's
         * minimum is where its residuals put it and not 1e-9 away */
        const fn = SolveBlock.compiledResidual(line, names);
        if (fn) {
            let c = 0;
            while (c < values.length && plus[c] === values[c])
                c++;
            const step = 10 * h;
            const at = (k) => {
                const point = values.slice();
                point[c] += k * step;
                return fn(point);
            };
            const p1 = at(1), m1 = at(-1), p2 = at(2), m2 = at(-2);
            if (Engine.finite(p1) && Engine.finite(m1) && Engine.finite(p2) && Engine.finite(m2))
                return (8 * (p1 - m1) - (p2 - m2)) / (12 * step);
        }
        let up = null, down = null;
        try {
            up = SolveBlock.nonlinearResidual(line, names, plus);
        } catch (error) {
            up = null;
        }
        try {
            down = SolveBlock.nonlinearResidual(line, names, minus);
        } catch (error) {
            down = null;
        }
        if (up !== null && down !== null)
            return (up - down) / (2 * h);
        if (up !== null)
            return (up - here) / h;
        if (down !== null)
            return (here - down) / h;
        return SolveBlock.nonlinearResidual(line, names, plus);
    }

    /* An expression compiled once per pass (`Numeric.compile`), or null
     * when it does not compile -- an unknown function, a name the paper
     * has no value for -- and the caller keeps its `Engine.calculator`
     * path. */
    static compiled(key, build) {
        const cache = Engine.compiledCache || (Engine.compiledCache = new Map());
        if (cache.has(key))
            return cache.get(key);
        let out = null;
        try {
            out = build();
        } catch (error) {
            out = null;
        }
        cache.set(key, out);
        return out;
    }

    /* A paper's name inside a compiled expression: its value from Numeric
     * (`SolveBlock.paperValue`), or the calculator's when Numeric cannot
     * evaluate the definition; null for a name the paper does not define,
     * which Numeric reads itself (a unit, π, c) without asking anyone. */
    static compiledConstant(name) {
        const value = SolveBlock.paperValue(name);
        if (value === undefined)
            return null;
        return value === null ? Compiled.paperConstant(name) : value;
    }

    /* The value of a name the paper defines (once, without parameters), from
     * Numeric, once per pass: { value, dims } in SI.  undefined for a name
     * the paper does not define, null for a definition Numeric cannot
     * evaluate (calculus, a matrix, a complex value) -- the calculator has
     * it -- or a temperature in °C or °F.  `Engine.paperErrors` keeps an
     * error Numeric is sure of, for the definition's region. */
    static paperValue(name) {
        const engine = Engine.paperEngine;
        if (!engine || !engine.names)
            return undefined;
        /* an element at written indices, c[2], of a name the paper defines */
        const element = name.indexOf("[") > 0 && engine.names.has(name.slice(0, name.indexOf("[")));
        if (!element && !engine.names.has(name))
            return undefined;
        const values = Engine.paperValues || (Engine.paperValues = new Map());
        if (values.has(name))
            return values.get(name);
        values.set(name, null);   /* a cycle is the calculator's to report */
        let out = null;
        try {
            const source = element ? name : engine.names.get(name);
            /* a definite integral GiAC did not work out is the
             * quadrature's; other calculus Numeric does not read */
            const tree = OdeSolve.read(source) ? null : MathAst.parse(source);
            /* a table's vector is no real value, and is not worked out to say so */
            if (tree && !Numeric.dataLiteral(tree)) {
                const r = Numeric.evaluate(tree,
                                           { names: engine.names, digits: 17, quadrature: true });
                if (r.matrix || r.complex)
                    throw new NumericError("unsupported", Locale.Text("a matrix or a complex value is no real value"));
                const value = r.si.lo.Add(r.si.hi, 128).Div(2, 128).ToNumber();
                if (!r.unit || r.unit.indexOf("°") !== 0)
                    out = Engine.finite(value) ? { value: value, dims: r.dims.slice() } : null;
            }
        } catch (error) {
            out = null;
            if (error instanceof NumericError && Engine.numericErrors.indexOf(error.kind) >= 0)
                (Engine.paperErrors || (Engine.paperErrors = new Map())).set(name, error.message);
        }
        values.set(name, out);
        return out;
    }

    /* `left - right` of an equation, compiled with the variables as plain
     * numbers; null unless both sides compile to the same dimensions. */
    static compiledResidual(equation, names) {
        return SolveBlock.compiled("residual\u0000" + equation + "\u0000" + names.join(","), () => {
            const at = equation.indexOf("=");
            const node = { type: "binary", op: "-",
                           left: { type: "group", value: MathAst.parse(equation.slice(0, at)) },
                           right: { type: "group", value: MathAst.parse(equation.slice(at + 1)) } };
            const out = Numeric.compile(node, names, { constant: SolveBlock.compiledConstant });
            if (out.affine)
                return null;
            /* an equation with a unit is no scalar residual, which is known
             * without evaluating it (the unit-aware path takes the block) */
            if (!out.dims.every((d) => d === 0))
                return () => {
                    throw new Error(Locale.Text("the solve block needs scalar equations: {0} has a unit",
                                            equation));
                };
            return out.fn;
        });
    }

    /* A compiled value (SI, with `dims`) in `unitText` -- a solve block's
     * or a DAE's equation unit -- or null when the
     * unit is not one Units reads or has other dimensions (an angle
     * included), and the caller keeps its `Engine.calculator` path. */
    static compiledInUnit(value, dims, unitText) {
        if (!unitText)
            return dims.every((d) => d === 0) ? value : null;
        let u = Engine.compiledUnits && Engine.compiledUnits.get(unitText);
        if (u === undefined) {
            try {
                u = Units.unit(unitText);
            } catch (error) {
                u = null;
            }
            (Engine.compiledUnits || (Engine.compiledUnits = new Map())).set(unitText, u);
        }
        if (!u || u.affine || !Units.sameDims(dims, u.dims) || dims[7] !== u.dims[7])
            return null;
        return value / u.factor;
    }

    static nonlinearResidual(equation, names, values) {
        const at = equation.indexOf("=");
        if (at < 0)
            throw new Error(Locale.Text("every solve block line needs an equation"));
        const fn = SolveBlock.compiledResidual(equation, names);
        if (fn) {
            const value = fn(values);
            if (!Engine.finite(value))
                throw SolveBlock.noRealValue(Locale.Text("the equation {0} has no real value at this point",
                                                         equation));
            return value;
        }
        let expression = "(" + equation.slice(0, at) + ") - (" +
                         equation.slice(at + 1) + ")";
        const map = {};
        for (let i = 0; i < names.length; i++)
            map[names[i]] = String(values[i]);
        expression = Engine.substitute(expression, map, "");
        const answer = Engine.calculator(expression);
        if (answer.Error)
            throw new Error(Locale.Text("the solve block could not evaluate {0}", expression));
        const value = Number(Engine.asciiMinus(answer.Text));
        if (!Engine.finite(value))
            throw new Error(Locale.Text("the solve block needs scalar equations, got {0}",
                                        answer.Text));
        return value;
    }

    static compiledExpression(expression, names) {
        return SolveBlock.compiled("value\u0000" + expression + "\u0000" + names.join(","), () => {
            const out = Numeric.compile(MathAst.parse(expression), names,
                                        { constant: SolveBlock.compiledConstant });
            return out.dims.every((d) => d === 0) && !out.affine ? out.fn : null;
        });
    }

    static expressionValue(expression, names, values) {
        const fn = SolveBlock.compiledExpression(expression, names);
        if (fn) {
            const value = fn(values);
            if (!Engine.finite(value))
                throw SolveBlock.noRealValue(Locale.Text("{0} has no real value at this point",
                                                 expression));
            return value;
        }
        const map = {};
        for (let i = 0; i < names.length; i++)
            map[names[i]] = String(values[i]);
        const source = Engine.substitute(expression, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(Locale.Text("the solve block could not evaluate {0}", source));
        const value = Number(Engine.asciiMinus(answer.Text));
        if (!Engine.finite(value))
            throw new Error(Locale.Text("the solve block needs a scalar expression, got {0}",
                                        answer.Text));
        return value;
    }

    /* A quantity as a person writes one in a field (x0, y0, a guess, a
     * bound): a number, or a number and the unit as written (`2 min`,
     * `-3 m/s`), read by Numeric -- { value, unit, text }, `unit` as written
     * -- or null for what it does not read (a °C, a name with a unit, a
     * quantity written otherwise), which the calculator reads as before. */
    static writtenQuantity(text) {
        const source = String(text === undefined || text === null ? "" : text).trim();
        if (!source || typeof BigFloat === "undefined")
            return null;
        let node;
        try {
            node = MathAst.parse(source);
        } catch (error) {
            return null;
        }
        let negative = false;
        if (node && node.type === "unary" && (node.op === "-" || node.op === "−")) {
            negative = true;
            node = node.arg;
        }
        const names = Engine.paperEngine ? Engine.paperEngine.names : null;
        const number = (n) => {
            const r = Numeric.evaluate(n, { digits: 17, names: names });
            if (!r.dims.every((d) => d === 0))
                return null;
            const v = r.si.lo.Add(r.si.hi, 128).Div(2, 128).ToNumber();
            return Engine.finite(v) ? (negative ? -v : v) : null;
        };
        try {
            if (node && node.type === "binary" && node.op === "*" && node.implicit &&
                node.right && node.right.type !== "num") {
                const unit = new Regex(/\s*([*\/^])\s*/g).Replace(MathAst.source(node.right).trim(), "$1");
                const u = Units.unit(unit);
                if (u.affine)
                    return null;
                const value = number(node.left);
                return value === null ? null
                                      : { value: value, unit: unit, text: value + " " + unit };
            }
            const value = number(node);
            return value === null ? null : { value: value, unit: "", text: String(value) };
        } catch (error) {
            return null;
        }
    }

    /* One number a person wrote in a guess or a bound: a plain decimal (a
     * comma for the decimal point is accepted), or an expression such as pi,
     * e or 2*pi, which `Engine.calculator` reads. */
    static readNumber(text) {
        const source = Engine.asciiMinus(
            String(text === undefined || text === null ? "" : text).trim());
        if (!source)
            return NaN;
        let plain = source;
        if (new Regex(/^[-+]?[0-9]+,[0-9]+$/).IsMatch(plain))
            plain = plain.split(",").join(".");
        if (new Regex(/^[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)$/).IsMatch(plain))
            return Number(plain);
        const written = SolveBlock.writtenQuantity(plain);
        if (written && !written.unit)
            return written.value;
        try {
            const answer = Engine.calculator(plain);
            if (!answer.Error) {
                const value = Number(Engine.asciiMinus(answer.Text));
                if (Engine.finite(value))
                    return value;
            }
        } catch (error) {
            /* not a number this calculator can read */
        }
        return NaN;
    }

    static splitTopCommas(text) {
        const source = String(text === undefined || text === null ? "" : text);
        const out = [];
        let depth = 0, from = 0;
        for (let i = 0; i < source.length; i++) {
            const c = source[i];
            if (c === "(" || c === "[" || c === "{")
                depth++;
            else if (c === ")" || c === "]" || c === "}")
                depth--;
            else if (depth === 0 && c === ",") {
                out.push(source.slice(from, i));
                from = i + 1;
            }
        }
        out.push(source.slice(from));
        return out;
    }

    /* A bound list is comma separated, but a decimal comma (`x: 1,5..2,5`)
     * is not a separator: a comma starts the next bound only when the text
     * after it names one (`y: ...`). */
    static splitBounds(text) {
        const source = String(text === undefined || text === null ? "" : text);
        const out = [];
        let depth = 0, from = 0;
        for (let i = 0; i < source.length; i++) {
            const c = source[i];
            if (c === "(" || c === "[" || c === "{")
                depth++;
            else if (c === ")" || c === "]" || c === "}")
                depth--;
            else if (depth === 0 && c === ",") {
                const rest = source.slice(i + 1);
                const colon = rest.indexOf(":");
                if (colon > 0 &&
                    new Regex(/^[A-Za-z_][A-Za-z_0-9]*$/).IsMatch(
                        rest.slice(0, colon).trim())) {
                    out.push(source.slice(from, i));
                    from = i + 1;
                }
            }
        }
        out.push(source.slice(from));
        return out;
    }

    /* A guess is one number per variable, comma separated.  With one
     * variable, `3,5` is a decimal comma, not two numbers. */
    static guessValues(text, count, units) {
        const source = String(text === undefined || text === null
                              ? "" : text).trim();
        if (!source)
            return [];
        /* With one variable `3,5` is a decimal comma; `1, 2` stays two
         * numbers (and is then refused, as one is expected). */
        if (count === 1 &&
            new Regex(/^[-+]?[0-9]+,[0-9]+$/).IsMatch(source))
            return [SolveBlock.readNumber(source.split(",").join("."))];
        return SolveBlock.splitTopCommas(source).map((value, index) =>
            units && units[index]
            ? SolveBlock.readQuantity(value, units[index])
            : SolveBlock.readNumber(value));
    }

    /* A number written with the unit of the variable it belongs to: `2`,
     * `1 m`, `100 cm` for a variable in metres.  An expression is evaluated
     * by `Engine.calculator`. */
    static readQuantity(text, unit) {
        const source = String(text === undefined || text === null
                              ? "" : text).trim();
        if (!source)
            return NaN;
        /* written plainly, by the units' exact factors */
        const written = SolveBlock.writtenQuantity(source);
        if (written) {
            if (!written.unit)
                return written.value;
            if (!unit)
                return NaN;
            try {
                const from = Units.unit(written.unit), to = Units.unit(unit);
                if (!to.affine && Units.sameDims(from.dims, to.dims) && from.dims[7] === to.dims[7])
                    return written.value * from.factor / to.factor;
            } catch (error) {
                /* the calculator reads it below */
            }
        }
        let answer;
        try {
            answer = Engine.calculator(source);
        } catch (error) {
            return NaN;
        }
        if (!answer || answer.Error)
            return NaN;
        let quantity;
        try {
            quantity = Engine.parseQuantity(Engine.asciiMinus(answer.Text),
                                            source, Locale.Text("the solve block"));
        } catch (error) {
            return NaN;
        }
        if (!quantity.unit)
            return quantity.value;
        if (!unit)
            return NaN;
        if (quantity.unit === unit)
            return quantity.value;
        const converted = Engine.odeConvert(quantity.text, unit);
        return converted ? converted.value : NaN;
    }

    static parseBounds(text, names, units) {
        const bounds = {};
        const value = typeof text === "string" ? text.trim() : "";
        if (!value)
            return bounds;
        const parts = SolveBlock.splitBounds(value);
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i].trim();
            const colon = part.indexOf(":");
            const dots = part.indexOf("..", colon + 1);
            if (colon <= 0 || dots < 0)
                throw new Error(Locale.Text("a solve bound looks like x: -5..5"));
            const name = part.slice(0, colon).trim();
            if (names.indexOf(name) < 0)
                throw new Error(Locale.Text("the solve block has no variable {0}", name));
            const unit = units && units[name] ? units[name] : "";
            const lower = unit
                        ? SolveBlock.readQuantity(part.slice(colon + 1, dots), unit)
                        : SolveBlock.readNumber(part.slice(colon + 1, dots));
            const upper = unit
                        ? SolveBlock.readQuantity(part.slice(dots + 2), unit)
                        : SolveBlock.readNumber(part.slice(dots + 2));
            if (!Engine.finite(lower) || !Engine.finite(upper) || lower > upper)
                throw new Error(Locale.Text("a solve bound needs two finite numbers"));
            bounds[name] = { lower: lower, upper: upper };
        }
        return bounds;
    }

    static inBounds(values, names, bounds) {
        for (let i = 0; i < names.length; i++) {
            const range = Dictionary.Get(bounds, names[i]);
            if (!range)
                continue;
            if (values[i] < range.lower - 1e-7 ||
                values[i] > range.upper + 1e-7)
                return false;
        }
        return true;
    }

    static nonlinearSeeds(names, bounds) {
        const seeds = [[], [], []];
        for (let i = 0; i < names.length; i++) {
            const range = Dictionary.Get(bounds, names[i]);
            const zero = range
                       ? (range.lower <= 0 && range.upper >= 0 ? 0
                          : (range.lower + range.upper) / 2)
                       : 0;
            seeds[0].push(zero);
            seeds[1].push(range ? range.upper : 1);
            seeds[2].push(range ? range.lower : (i % 2 === 0 ? -1 : 2));
        }

        if (names.length === 1) {
            const range = Dictionary.Get(bounds, names[0]);
            const values = range
                         ? [range.lower, range.lower + (range.upper - range.lower) * 0.25,
                            (range.lower + range.upper) / 2,
                            range.lower + (range.upper - range.lower) * 0.75,
                            range.upper]
                         : [-2, -1, 1, 2];
            for (let i = 0; i < values.length; i++)
                seeds.push([values[i]]);
        } else if (names.length === 2) {
            const axes = [];
            for (let i = 0; i < 2; i++) {
                const range = Dictionary.Get(bounds, names[i]);
                axes.push(range
                    ? [range.lower, (range.lower + range.upper) / 2, range.upper]
                    : [-2, -1, 1, 2]);
            }
            for (let i = 0; i < axes[0].length; i++)
                for (let j = 0; j < axes[1].length; j++)
                    seeds.push([axes[0][i], axes[1][j]]);
        } else if (names.length <= 4) {
            /* a 3×3×… grid over the box (or −1, 0, 1), so a Lagrange system
             * in x, y and λ starts from both signs of each */
            const axes = [];
            for (let i = 0; i < names.length; i++) {
                const range = Dictionary.Get(bounds, names[i]);
                axes.push(range
                    ? (range.upper > range.lower
                        ? [range.lower, (range.lower + range.upper) / 2, range.upper]
                        : [range.lower])
                    : [-1, 0, 1]);
            }
            const build = (at, values) => {
                if (at === axes.length) {
                    seeds.push(values.slice());
                    return;
                }
                for (let k = 0; k < axes[at].length; k++) {
                    values.push(axes[at][k]);
                    build(at + 1, values);
                    values.pop();
                }
            };
            build(0, []);
        } else {
            /* too many variables for a full grid: a deterministic spread */
            let state = 2654435761;
            const next = () => {
                state = (1664525 * state + 1013904223) % 4294967296;
                return state / 4294967296;
            };
            for (let s = 0; s < 32; s++) {
                const values = [];
                for (let i = 0; i < names.length; i++) {
                    const range = Dictionary.Get(bounds, names[i]);
                    const r = next();
                    values.push(range ? range.lower + (range.upper - range.lower) * r
                                      : -2 + 4 * r);
                }
                seeds.push(values);
            }
        }
        return seeds;
    }

    static sameSolution(a, b) {
        for (let i = 0; i < a.length; i++)
            if (Math.abs(a[i] - b[i]) > 1e-5)
                return false;
        return true;
    }

    /* Newton with deterministic starts; a numeric fallback for equations
     * the linear extractor cannot read.  All distinct converged roots are
     * returned, not just the first. */
    static solveNonlinear(equations, variables, initial, boundsText, weightsText,
                          info) {
        const names = typeof variables === "string"
                    ? variables.split(",").map((name) => name.trim()).filter((name) => name)
                    : [];
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (!names.length || lines.length < names.length)
            throw new Error(Locale.Text("the solve block needs at least as many equations as variables"));

        for (let i = 0; i < lines.length; i++)
            if (lines[i].indexOf("=") < 0)
                throw new Error(Locale.Text("every solve block line needs an equation"));

        let weights = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weights = weightsText.split(",").map((value) => Number(value.trim()));
            if (weights.length !== lines.length ||
                weights.some((value) => !Engine.finite(value) || value < 0))
                throw new Error(Locale.Text("the solve weights need one non-negative number per equation"));
        }

        const bounds = SolveBlock.parseBounds(boundsText, names);
        let seeds = SolveBlock.nonlinearSeeds(names, bounds);
        if (typeof initial === "string" && initial.trim()) {
            const guess = SolveBlock.guessValues(initial, names.length);
            if (guess.length !== names.length ||
                guess.some((value) => !Engine.finite(value)))
                throw new Error(Locale.Text("the solve block guess needs one number per variable"));
            if (!SolveBlock.inBounds(guess, names, bounds))
                throw new Error(Locale.Text("the solve block guess is outside its bounds"));
            seeds = [guess];
        }
        const solutions = [];
        /* a seed or a step where an equation has no real value (√x at
         * x < 0) is given up, not the whole block: another seed may be in
         * the domain */
        let outside = "", outsideNoReal = false;

        for (let s = 0; s < seeds.length; s++) {
            const values = seeds[s].slice();
            let converged = false;
            let used = 0;
            let lastStep = Infinity;
            try {
            for (let iteration = 0; iteration < 30; iteration++) {
                used = iteration + 1;
                const residual = [];
                for (let i = 0; i < lines.length; i++)
                    residual.push(SolveBlock.nonlinearResidual(lines[i], names, values));
                let largest = 0;
                for (let i = 0; i < residual.length; i++)
                    largest = Math.max(largest, Math.abs(residual[i]));
                /* a root below 1e-7 is found; Newton then polishes it while
                 * the residual still falls, so the digits the paper shows
                 * are the root's (asin(x) = 0.5 stopped 6e-9 off) */
                if (largest < 1e-13) {
                    converged = true;
                    break;
                }
                if (largest < 1e-7)
                    converged = true;

                const jacobian = [];
                for (let r = 0; r < lines.length; r++) {
                    const row = [];
                    for (let c = 0; c < names.length; c++) {
                        const h = 1e-5 * Math.max(1, Math.abs(values[c]));
                        const plus = values.slice();
                        const minus = values.slice();
                        plus[c] += h;
                        minus[c] -= h;
                        row.push(SolveBlock.slope(lines[r], names, values, plus,
                                              minus, h, residual[r]));
                    }
                    jacobian.push(row);
                }

                const right = [];
                for (let i = 0; i < residual.length; i++)
                    right.push(-residual[i]);
                let step;
                if (lines.length === names.length) {
                    step = SolveBlock.solveGaussian(jacobian, right);
                } else {
                    const normal = [];
                    const normalRight = [];
                    for (let c = 0; c < names.length; c++) {
                        const row = [];
                        for (let d = 0; d < names.length; d++) {
                            let sum = 0;
                            for (let r = 0; r < lines.length; r++) {
                                const weight = weights.length ? weights[r] : 1;
                                sum += weight * jacobian[r][c] * jacobian[r][d];
                            }
                            row.push(sum);
                        }
                        normal.push(row);
                        let sum = 0;
                        for (let r = 0; r < lines.length; r++) {
                            const weight = weights.length ? weights[r] : 1;
                            sum += weight * jacobian[r][c] * right[r];
                        }
                        normalRight.push(sum);
                    }
                    step = SolveBlock.solveGaussian(normal, normalRight);
                }
                if (!step)
                    break;

                let current = 0;
                for (let i = 0; i < residual.length; i++) {
                    const weight = weights.length ? weights[i] : 1;
                    current += weight * residual[i] * residual[i];
                }

                let stepSize = 0, accepted = false;
                let alpha = 1;
                for (let attempt = 0; attempt < 12; attempt++) {
                    const trial = [];
                    for (let i = 0; i < values.length; i++)
                        trial.push(values[i] + alpha * step[i]);
                    let score = 0;
                    try {
                        for (let i = 0; i < lines.length; i++) {
                            const value = SolveBlock.nonlinearResidual(lines[i], names,
                                                                   trial);
                            const weight = weights.length ? weights[i] : 1;
                            score += weight * value * value;
                        }
                    } catch (error) {
                        score = Infinity;
                    }
                    if (score <= current) {
                        for (let i = 0; i < values.length; i++) {
                            stepSize = Math.max(stepSize,
                                Math.abs(trial[i] - values[i]));
                            values[i] = trial[i];
                        }
                        accepted = true;
                        break;
                    }
                    alpha /= 2;
                }
                if (!accepted) {
                    /* a fit whose residuals' rounding stops the descent has
                     * converged if its last step was already this small */
                    if (lines.length > names.length && lastStep < 1e-9)
                        converged = true;
                    break;
                }
                lastStep = stepSize;
                /* a fit's step relative to its values: the shown digits are
                 * the minimum's, not those of where a coarser test stopped */
                let scale = 1;
                for (let i = 0; i < values.length; i++)
                    scale = Math.max(scale, Math.abs(values[i]));
                if (stepSize <= 1e-12 * scale && lines.length > names.length) {
                    converged = true;
                    break;
                }
            }
            } catch (error) {
                if (!outside) {
                    outside = Engine.message(error);
                    outsideNoReal = !!(error && error.noRealValue === true);
                }
                converged = false;
            }

            if (!converged || !SolveBlock.inBounds(values, names, bounds))
                continue;
            let duplicate = false;
            for (let i = 0; i < solutions.length; i++)
                if (SolveBlock.sameSolution(solutions[i], values)) {
                    duplicate = true;
                    break;
                }
            if (!duplicate) {
                solutions.push(values.slice());
                if (info) {
                    let final = 0;
                    for (let i = 0; i < lines.length; i++)
                        final = Math.max(final,
                            Math.abs(SolveBlock.nonlinearResidual(lines[i], names, values)));
                    if (!info.iterations)
                        info.iterations = [];
                    info.iterations.push({ Count: used, Residual: final });
                }
            }
        }

        if (!solutions.length)
            throw new Error(outside && (Engine.imaginaryUnit.IsMatch(outside) ||
                                        outsideNoReal)
                ? Locale.Text("the solve block found no real solution: an equation has no " +
                              "real value where it looked (a guess or bounds inside its " +
                              "domain may help)")
                : outside || Locale.Text("the solve block did not find a solution"));
        const parts = [];
        for (let s = 0; s < solutions.length; s++) {
            const values = [];
            for (let i = 0; i < names.length; i++)
                values.push(names[i] + " = " + SolveBlock.formatSolveValue(solutions[s][i]));
            parts.push(values.join(", "));
        }
        return parts.join("; ");
    }

    static solveSystemSymbolic(equations, variables) {
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        const names = SolveBlock.variableNames(variables);
        if (lines.length !== names.length || lines.length < 2)
            return null;
        /* GiAC's solutions, each checked in every equation, written by
         * Numeric; the calculator's only where GiAC has none */
        if (typeof Symbolic !== "undefined") {
            const engine = Engine.paperEngine || { names: new Map(), vectors: new Map() };
            const rows = Symbolic.system(lines, names, engine);
            if (rows && rows.length) {
                try {
                    return rows.map((row) => row.map((cell, i) => names[i] + " = " +
                        Numeric.evaluate(cell, { digits: Engine.precision(),
                                                 names: engine.names || null }).text).join(", "))
                        .join("; ");
                } catch (error) {
                    return null;
                }
            }
        }
        return null;
    }

    static solveSymbolic(equations, variables) {
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        const names = SolveBlock.variableNames(variables);
        if (lines.length !== 1 || names.length !== 1)
            return null;
        /* GiAC's exact roots, checked in the equation, the units constant
         * factors; each written by Numeric */
        if (typeof Symbolic !== "undefined" && Symbolic.Available) {
            try {
                const engine = Engine.paperEngine || { names: new Map(), vectors: new Map() };
                const r = Symbolic.answer("solve(" + lines[0] + ", " + names[0] + ")", engine, {}, true);
                if (r && r.Tree) {
                    const roots = r.Tree.type === "matrix" ? [].concat(...r.Tree.rows) : [r.Tree];
                    const shown = [];
                    for (const root of roots) {
                        const value = Numeric.evaluate(root, { digits: Engine.precision(),
                                                               names: engine.names || null });
                        shown.push(names[0] + " = " + value.text);
                    }
                    if (shown.length)
                        return shown.join("; ");
                }
            } catch (error) {
                return null;
            }
        }
        return null;
    }

    static formatResidual(value) {
        if (!Engine.finite(value))
            return "";
        if (value === 0)
            return "0";
        const magnitude = Math.abs(value);
        if (magnitude < 1e-4 || magnitude >= 1e6)
            return value.toExponential(3);
        return String(Number(value.toPrecision(6)));
    }

    /* The largest absolute equation residual over the numeric roots in a
     * solve result.  Unit-valued or symbolic roots are skipped. */
    static solveResultValues(result, names) {
        const roots = String(result).split(";");
        const values = [];
        for (let r = 0; r < roots.length; r++) {
            const map = {};
            let valid = true;
            const parts = roots[r].split(",");
            for (let p = 0; p < parts.length; p++) {
                const at = parts[p].indexOf("=");
                if (at < 0) {
                    valid = false;
                    break;
                }
                const name = parts[p].slice(0, at).trim();
                const value = Number(parts[p].slice(at + 1).trim());
                if (!Engine.finite(value)) {
                    valid = false;
                    break;
                }
                map[name] = value;
            }
            if (!valid)
                continue;
            const root = [];
            for (let i = 0; i < names.length; i++) {
                if (!Dictionary.Has(map, names[i])) {
                    valid = false;
                    break;
                }
                root.push(Dictionary.Get(map, names[i]));
            }
            if (valid)
                values.push(root);
        }
        return values;
    }

    static solveResidual(equations, variables, result) {
        if (!result)
            return "";
        const names = SolveBlock.variableNames(variables);
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (!names.length || !lines.length)
            return "";
        const roots = SolveBlock.solveResultValues(result, names);
        let largest = 0, count = 0;

        for (let r = 0; r < roots.length; r++) {
            const values = roots[r];
            for (let i = 0; i < lines.length; i++) {
                try {
                    const residual = Math.abs(
                        SolveBlock.nonlinearResidual(lines[i], names, values));
                    largest = Math.max(largest, residual);
                    count++;
                } catch (error) {
                    return "";
                }
            }
        }
        if (!count)
            return "";
        return Locale.Text("max residual {0}", SolveBlock.formatResidual(largest));
    }

    /* Eigenvalues of a small symmetric matrix by Jacobi rotations.  The
     * matrix is divided by its largest entry first, so the tolerance is a
     * fraction of its norm and a matrix scaled by 1e-13 behaves as one
     * scaled by 1; a run that does not converge is an error, not a diagonal
     * passed off as the spectrum. */
    static symmetricEigenvalues(matrix) {
        const n = matrix.length;
        const scale = LinearAlgebra.magnitude(matrix);
        const a = matrix.map((row) => row.map((value) => value / scale));
        let norm = 0;
        for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++)
                norm += a[i][j] * a[i][j];
        norm = Math.sqrt(norm);
        const tolerance = 1e-12 * Math.max(norm, 1e-300);
        const limit = tolerance / Math.max(1, n);
        let converged = false;
        for (let sweep = 0; sweep < 50; sweep++) {
            let off = 0;
            for (let i = 0; i < n; i++)
                for (let j = i + 1; j < n; j++)
                    off += a[i][j] * a[i][j];
            if (Math.sqrt(off) <= tolerance) {
                converged = true;
                break;
            }
            for (let p = 0; p < n - 1; p++) {
                for (let q = p + 1; q < n; q++) {
                    if (Math.abs(a[p][q]) <= limit)
                        continue;
                    const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
                    const t = (theta >= 0 ? 1 : -1) /
                              (Math.abs(theta) + Math.sqrt(theta * theta + 1));
                    const c = 1 / Math.sqrt(t * t + 1);
                    const s = t * c;
                    for (let k = 0; k < n; k++) {
                        const akp = a[k][p], akq = a[k][q];
                        a[k][p] = c * akp - s * akq;
                        a[k][q] = s * akp + c * akq;
                    }
                    for (let k = 0; k < n; k++) {
                        const apk = a[p][k], aqk = a[q][k];
                        a[p][k] = c * apk - s * aqk;
                        a[q][k] = s * apk + c * aqk;
                    }
                }
            }
        }
        if (!converged) {
            let off = 0;
            for (let i = 0; i < n; i++)
                for (let j = i + 1; j < n; j++)
                    off += a[i][j] * a[i][j];
            if (Math.sqrt(off) > tolerance)
                throw new Error(Locale.Text("the eigenvalues did not converge"));
        }
        const values = [];
        for (let i = 0; i < n; i++)
            values.push(a[i][i] * scale);
        return values;
    }

    /* sqrt(max/min eigenvalue) of a weighted normal matrix: the condition of
     * the scaled design matrix, not of A itself (the normal equations square
     * it). */
    static conditionNumber(normal) {
        const values = SolveBlock.symmetricEigenvalues(normal);
        let low = Infinity, high = 0;
        for (let i = 0; i < values.length; i++) {
            if (!Engine.finite(values[i]))
                return "";
            low = Math.min(low, Math.abs(values[i]));
            high = Math.max(high, Math.abs(values[i]));
        }
        if (high <= 0)
            return "";
        if (low <= high * 1e-14)
            return "> 1e14";
        return SolveBlock.formatResidual(Math.sqrt(high / low));
    }

    static solveIterations(info) {
        if (!info || !info.iterations || !info.iterations.length)
            return "";
        const counts = [], residuals = [];
        for (let i = 0; i < info.iterations.length; i++) {
            counts.push(String(info.iterations[i].Count));
            residuals.push(SolveBlock.formatResidual(info.iterations[i].Residual));
        }
        return Locale.Text("iterations: {0}", counts.join(", ")) + "\n" +
               Locale.Text("final residual: {0}", residuals.join(", "));
    }

    /* Standard errors and covariance of a linear least-squares fit.  A square
     * system has no residual degrees of freedom, so it reports nothing. */
    static solveDiagnostics(info) {
        if (!info || !info.valid || !info.overdetermined)
            return "";
        const names = info.names, matrix = info.matrix, right = info.right;
        const n = names.length, m = matrix.length;
        if (!names || m <= n)
            return "";
        const weight = (row) => info.weights.length ? info.weights[row] : 1;
        const normal = [];
        for (let c = 0; c < n; c++) {
            const row = [];
            for (let d = 0; d < n; d++) {
                let sum = 0;
                for (let r = 0; r < m; r++)
                    sum += weight(r) * matrix[r][c] * matrix[r][d];
                row.push(sum);
            }
            normal.push(row);
        }

        const inverse = [];
        for (let j = 0; j < n; j++) {
            const copy = normal.map((row) => row.slice());
            const unit = [];
            for (let i = 0; i < n; i++)
                unit.push(i === j ? 1 : 0);
            try {
                const solved = SolveBlock.solveGaussian(copy, unit);
                if (!solved)
                    return "";
                inverse.push(solved);
            } catch (error) {
                return "";
            }
        }

        let sse = 0;
        for (let r = 0; r < m; r++) {
            let predicted = 0;
            for (let c = 0; c < n; c++)
                predicted += matrix[r][c] * info.solution[c];
            const residual = predicted - right[r];
            sse += weight(r) * residual * residual;
        }
        const variance = sse / (m - n);
        const covariance = [];
        const errors = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(inverse[j][i] * variance);
            covariance.push(row);
            errors.push(Math.sqrt(Math.max(0, row[i])));
        }

        const parts = [];
        for (let i = 0; i < n; i++)
            parts.push(names[i] + " = " + SolveBlock.formatResidual(errors[i]));
        const rows = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(SolveBlock.formatResidual(covariance[i][j]));
            rows.push("[" + row.join(", ") + "]");
        }
        const intervals = [];
        for (let i = 0; i < n; i++) {
            const half = 1.96 * errors[i];
            intervals.push(names[i] + " = [" +
                SolveBlock.formatResidual(info.solution[i] - half) + ", " +
                SolveBlock.formatResidual(info.solution[i] + half) + "]");
        }
        return Locale.Text("standard errors: {0}", parts.join(", ")) + "\n" +
               Locale.Text("covariance: {0}", "[" + rows.join(", ") + "]") + "\n" +
               Locale.Text("condition: {0}", SolveBlock.conditionNumber(normal)) + "\n" +
               Locale.Text("95% normal interval: {0}", intervals.join(", "));
    }

    static nonlinearDiagnostics(equations, variables, result, weightsText) {
        const names = SolveBlock.variableNames(variables);
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (!names.length || lines.length <= names.length)
            return "";

        let weights = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weights = weightsText.split(",").map((value) => Number(value.trim()));
            if (weights.length !== lines.length ||
                weights.some((value) => !Engine.finite(value) || value < 0))
                return "";
        }

        const roots = SolveBlock.solveResultValues(result, names);
        if (!roots.length)
            return "";
        const m = lines.length, n = names.length, df = m - n;
        const diagnostics = [];

        for (let r = 0; r < roots.length; r++) {
            const values = roots[r];
            const residuals = [], jacobian = [];
            let sse = 0, valid = true;
            for (let i = 0; i < m; i++) {
                let residual;
                try {
                    residual = SolveBlock.nonlinearResidual(lines[i], names, values);
                } catch (error) {
                    valid = false;
                    break;
                }
                const weight = weights.length ? weights[i] : 1;
                residuals.push(residual);
                sse += weight * residual * residual;
                const row = [];
                for (let c = 0; c < n; c++) {
                    const eps = 1e-6 * Math.max(1, Math.abs(values[c]));
                    const plus = values.slice();
                    const minus = values.slice();
                    plus[c] += eps;
                    minus[c] -= eps;
                    try {
                        const up = SolveBlock.nonlinearResidual(lines[i], names, plus);
                        const down = SolveBlock.nonlinearResidual(lines[i], names, minus);
                        row.push((up - down) / (2 * eps));
                    } catch (error) {
                        valid = false;
                        break;
                    }
                }
                if (!valid)
                    break;
                jacobian.push(row);
            }
            if (!valid)
                continue;

            const normal = [];
            for (let c = 0; c < n; c++) {
                const row = [];
                for (let d = 0; d < n; d++) {
                    let sum = 0;
                    for (let i = 0; i < m; i++)
                        sum += (weights.length ? weights[i] : 1) *
                               jacobian[i][c] * jacobian[i][d];
                    row.push(sum);
                }
                normal.push(row);
            }
            const inverse = [];
            for (let j = 0; j < n; j++) {
                const copy = normal.map((row) => row.slice());
                const unit = [];
                for (let i = 0; i < n; i++)
                    unit.push(i === j ? 1 : 0);
                try {
                    const solved = SolveBlock.solveGaussian(copy, unit);
                    if (!solved) {
                        valid = false;
                        break;
                    }
                    inverse.push(solved);
                } catch (error) {
                    valid = false;
                    break;
                }
            }
            if (!valid)
                continue;

            const variance = sse / df;
            const covariance = [], errors = [];
            for (let i = 0; i < n; i++) {
                const row = [];
                for (let j = 0; j < n; j++)
                    row.push(inverse[j][i] * variance);
                covariance.push(row);
                errors.push(Math.sqrt(Math.max(0, row[i])));
            }

            const prefix = roots.length > 1 ? Locale.Text("root {0}: ", r + 1) : "";
            const parts = [];
            for (let i = 0; i < n; i++)
                parts.push(names[i] + " = " + SolveBlock.formatResidual(errors[i]));
            const rows = [];
            for (let i = 0; i < n; i++) {
                const row = [];
                for (let j = 0; j < n; j++)
                    row.push(SolveBlock.formatResidual(covariance[i][j]));
                rows.push("[" + row.join(", ") + "]");
            }
            const intervals = [];
            for (let i = 0; i < n; i++) {
                const half = 1.96 * errors[i];
                intervals.push(names[i] + " = [" +
                    SolveBlock.formatResidual(values[i] - half) + ", " +
                    SolveBlock.formatResidual(values[i] + half) + "]");
            }
            diagnostics.push(prefix + Locale.Text("standard errors: {0}", parts.join(", ")) +
                             "\n" + prefix + Locale.Text("covariance: {0}", "[" +
                             rows.join(", ") + "]") +
                             "\n" + prefix + Locale.Text("condition: {0}",
                             SolveBlock.conditionNumber(normal)) +
                             "\n" + prefix + Locale.Text("95% normal interval: {0}",
                             intervals.join(", ")));
        }
        return diagnostics.join("\n");
    }

    static hasWord(text, word) {
        let i = 0;
        while (i < text.length) {
            if (!Engine.start(text[i])) {
                i++;
                continue;
            }
            let j = i + 1;
            while (j < text.length && Engine.part(text[j]))
                j++;
            if (text.slice(i, j) === word)
                return true;
            i = j;
        }
        return false;
    }

    /* Fill the missing units of a solve block from the equations.  A variable
     * is inferred only when it is the one unknown unit in an equation; known
     * variables are substituted with one of their unit, and GiAC solves
     * for the target's value and unit (`solvedQuantity`).  The loop
     * repeats because one equation
     * may make the next one inferable. */
    static inferUnits(variables, equations) {
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        const done = variables.map((variable) => variable.declared === true);
        let progress = true;
        while (progress) {
            progress = false;
            for (let l = 0; l < lines.length; l++) {
                const present = [];
                for (let i = 0; i < variables.length; i++)
                    if (SolveBlock.hasWord(lines[l], variables[i].name))
                        present.push(i);
                if (!present.length)
                    continue;
                let target = -1, missing = 0;
                for (let p = 0; p < present.length; p++) {
                    if (!done[present[p]]) {
                        target = present[p];
                        missing++;
                    }
                }
                if (missing !== 1)
                    continue;

                const map = {};
                let valid = true;
                for (let p = 0; p < present.length; p++) {
                    const index = present[p];
                    if (index === target)
                        continue;
                    if (!done[index]) {
                        valid = false;
                        break;
                    }
                    map[variables[index].name] = variables[index].unit
                        ? "1 " + variables[index].unit : "1";
                }
                if (!valid)
                    continue;

                const source = Engine.substitute(lines[l], map, "");
                const solved = SolveBlock.solvedQuantity(source, variables[target].name);
                if (solved === null)
                    continue;
                let text = solved.trim();
                if (!text || text.indexOf("solve(") === 0 ||
                    text.indexOf(variables[target].name) >= 0)
                    continue;
                const alternative = text.indexOf(" or ") >= 0
                                  ? text.slice(0, text.indexOf(" or ")).trim()
                                  : text;
                let quantity;
                try {
                    quantity = Engine.parseQuantity(alternative, source,
                                                    Locale.Text("the solve block"));
                } catch (error) {
                    continue;
                }
                variables[target].unit = quantity.unit;
                done[target] = true;
                progress = true;
            }
        }

        const missing = [];
        for (let i = 0; i < variables.length; i++)
            if (!done[i])
                missing.push(variables[i].name);
        if (missing.length) {
            const error = new Error(Locale.Text(
                "the solve block could not infer the unit of {0}; " +
                "write x [unit] in variables", missing.join(", ")));
            error.couldNotInfer = true;
            throw error;
        }
    }

    /* `solve(source, name)` as one quantity's text, for the unit of a
     * variable a block does not declare: GiAC's root (the units constant
     * factors), written as a quantity by Numeric; null when GiAC has none. */
    static solvedQuantity(source, name) {
        if (typeof Symbolic !== "undefined" && Symbolic.Available) {
            try {
                const engine = Engine.paperEngine || { names: new Map(), vectors: new Map() };
                const r = Symbolic.answer("solve(" + source + ", " + name + ")", engine, {}, true);
                if (r && r.Tree) {
                    const root = r.Tree.type === "matrix" ? r.Tree.rows[0][0] : r.Tree;
                    const answer = Engine.calculator(MathAst.source(root));
                    if (!answer.Error && answer.Text)
                        return answer.Text;
                }
            } catch (error) {
                return null;
            }
        }
        return null;
    }

    static unitExpression(line) {
        const at = line.indexOf("=");
        if (at < 0)
            throw new Error(Locale.Text("every solve block line needs an equation"));
        return "(" + line.slice(0, at) + ") - (" + line.slice(at + 1) + ")";
    }

    static unitResidualQuantity(line, variables, values) {
        const map = {};
        for (let i = 0; i < variables.length; i++)
            map[variables[i].name] = variables[i].unit
                ? String(values[i]) + " " + variables[i].unit : String(values[i]);
        const source = Engine.substitute(SolveBlock.unitExpression(line), map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(Locale.Text("the solve block could not evaluate {0}", source));
        return Engine.parseQuantity(answer.Text, source, Locale.Text("the solve block"));
    }

    /* A solve block line with units, compiled once: { fn, dims }, or null. */
    static compiledUnitResidual(line, variables) {
        const key = "unit\u0000" + line + "\u0000" +
                    variables.map((v) => v.name + "[" + (v.unit || "") + "]").join(",");
        return SolveBlock.compiled(key, () => {
            const vars = variables.map((v) => v.unit ? { name: v.name, unit: v.unit } : v.name);
            const out = Numeric.compile(MathAst.parse(SolveBlock.unitExpression(line)), vars,
                                        { constant: SolveBlock.compiledConstant });
            return out.affine ? null : out;
        });
    }

    /* The SI unit of some dimensions (`N`, `m/s^2`), as an equation's unit:
     * "" for none, null when Units has no name for them. */
    static dimsUnit(dims) {
        if (dims.every((d) => d === 0))
            return "";
        try {
            const unit = Units.format(new Quantity(1, dims, null), { system: "SI" }).unit;
            Units.unit(unit);
            return unit;
        } catch (error) {
            return null;
        }
    }

    static unitResidualNumber(line, variables, values, eqUnit) {
        const compiled = SolveBlock.compiledUnitResidual(line, variables);
        if (compiled) {
            const value = compiled.fn(values);
            if (Engine.finite(value)) {
                const shown = SolveBlock.compiledInUnit(value, compiled.dims, eqUnit);
                if (shown !== null)
                    return shown;
            }
        }
        const quantity = SolveBlock.unitResidualQuantity(line, variables, values);
        if (!eqUnit) {
            if (quantity.unit)
                throw new Error(Locale.Text("the solve block residual has the unit {0}, not a plain number",
                                            quantity.unit));
            return quantity.value;
        }
        if (!quantity.unit)
            throw new Error(Locale.Text("the solve block residual is unitless; expected {0}",
                                            eqUnit));
        if (quantity.unit === eqUnit)
            return quantity.value;
        const converted = Engine.odeConvert(quantity.text, eqUnit);
        if (!converted)
            throw new Error(Locale.Text("the solve block residual is in {0}, not {1}",
                                        quantity.unit, eqUnit));
        return converted.value;
    }

    /* Numeric scale of each equation's weight for a common weighted-residual
     * unit.  `factor` is w·(1 unit)²; converting it to the first equation's
     * unit makes all squared weighted residuals comparable. */
    static unitWeightScales(weightTexts, eqUnits) {
        const factor = (i) => {
            const weight = weightTexts.length ? weightTexts[i] : "1";
            return "(" + weight + ")" +
                   (eqUnits[i] ? " * (1 " + eqUnits[i] + ")^2" : "");
        };
        const weight = (text) => {
            const answer = Engine.calculator(text);
            if (answer.Error)
                throw new Error(Locale.Text("the solve weight could not be evaluated"));
            return Engine.parseQuantity(answer.Text, text, Locale.Text("the solve weight"));
        };
        const first = weight(factor(0));
        const objectiveUnit = first.unit;
        const scales = [];
        for (let i = 0; i < eqUnits.length; i++) {
            const value = weight(factor(i));
            let scale;
            if (!objectiveUnit) {
                if (value.unit)
                    throw new Error(Locale.Text("the solve weights and equations do not share a unit"));
                scale = value.value;
            } else {
                const converted = Engine.odeConvert(value.text, objectiveUnit);
                if (!converted)
                    throw new Error(Locale.Text("the solve weights and equations do not share a unit"));
                scale = converted.value;
            }
            if (!Engine.finite(scale) || scale < 0)
                throw new Error(Locale.Text("the solve weight must be a finite non-negative quantity"));
            scales.push(scale);
        }
        return scales;
    }

    static unitProduct(a, b) {
        if (!a)
            return b;
        if (!b)
            return a;
        if (a === b)
            return a + "^2";
        return a + "*" + b;
    }

    /* Unit-aware least squares for overdetermined solves.  Variables carry
     * coefficients in their declared or inferred units; every residual is
     * converted to the unit it had at the seed, and every weight is scaled so
     * the squared weighted residuals share one unit. */
    static solveUnitLeastSquares(equations, variables, initial, boundsText,
                                 weightsText, info) {
        const vars = SolveBlock.solveVariables(variables);
        const names = vars.map((variable) => variable.name);
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (lines.length < names.length)
            return "";

        SolveBlock.inferUnits(vars, equations);
        const units = vars.map((variable) => variable.unit);
        const unitByName = {};
        for (let i = 0; i < vars.length; i++)
            if (vars[i].unit)
                unitByName[vars[i].name] = vars[i].unit;
        const bounds = SolveBlock.parseBounds(boundsText, names, unitByName);
        let seeds = SolveBlock.nonlinearSeeds(names, bounds);
        if (typeof initial === "string" && initial.trim()) {
            const guess = SolveBlock.guessValues(initial, names.length, units);
            if (guess.length !== names.length ||
                guess.some((value) => !Engine.finite(value)))
                throw new Error(Locale.Text("the solve block guess needs one number per variable"));
            if (!SolveBlock.inBounds(guess, names, bounds))
                throw new Error(Locale.Text("the solve block guess is outside its bounds"));
            seeds = [guess];
        }

        let weightTexts = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weightTexts = weightsText.split(",").map((value) => value.trim());
            if (weightTexts.length !== lines.length)
                throw new Error(Locale.Text("the solve weights need one per equation"));
        }

        const m = lines.length, n = names.length, df = m - n;
        const solutions = [], roots = [];
        const eqUnits = [];
        for (let i = 0; i < lines.length; i++) {
            /* The unit of an equation is read at a seed that can evaluate
             * it: a bound that crosses a pole (x: -1..1 for 1/x) has an
             * undefined first seed, and the search below skips it anyway. */
            let unit = "", found = false, last = null;
            /* compiled, its unit is its dimensions' */
            const compiled = SolveBlock.compiledUnitResidual(lines[i], vars);
            const known = compiled ? SolveBlock.dimsUnit(compiled.dims) : null;
            if (known !== null) {
                unit = known;
                found = true;
            }
            for (let s = 0; s < seeds.length && !found; s++) {
                try {
                    unit = SolveBlock.unitResidualQuantity(lines[i], vars,
                                                       seeds[s]).unit;
                    found = true;
                    break;
                } catch (error) {
                    last = error;
                }
            }
            if (!found)
                throw last || new Error(Locale.Text("the solve block could not evaluate {0}",
                                                lines[i]));
            eqUnits.push(unit);
        }
        const scales = m > n
                     ? SolveBlock.unitWeightScales(weightTexts, eqUnits)
                     : eqUnits.map(() => 1);

        for (let s = 0; s < seeds.length; s++) {
            const values = seeds[s].slice();
            let converged = false, used = 0;
            for (let iteration = 0; iteration < 30; iteration++) {
                used = iteration + 1;
                const residuals = [];
                let largest = 0;
                let valid = true;
                for (let i = 0; i < lines.length; i++) {
                    try {
                        const raw = SolveBlock.unitResidualNumber(
                            lines[i], vars, values, eqUnits[i]);
                        const scaled = Math.sqrt(scales[i]) * raw;
                        residuals.push(scaled);
                        largest = Math.max(largest, Math.abs(scaled));
                    } catch (error) {
                        valid = false;
                        break;
                    }
                }
                if (!valid)
                    break;
                if (largest < 1e-7) {
                    converged = true;
                    break;
                }

                const jacobian = [];
                for (let i = 0; i < lines.length; i++) {
                    const row = [];
                    for (let c = 0; c < names.length; c++) {
                        const h = 1e-6 * Math.max(1, Math.abs(values[c]));
                        const plus = values.slice();
                        const minus = values.slice();
                        plus[c] += h;
                        minus[c] -= h;
                        try {
                            const up = SolveBlock.unitResidualNumber(
                                lines[i], vars, plus, eqUnits[i]);
                            const down = SolveBlock.unitResidualNumber(
                                lines[i], vars, minus, eqUnits[i]);
                            row.push(Math.sqrt(scales[i]) *
                                     (up - down) / (2 * h));
                        } catch (error) {
                            valid = false;
                            break;
                        }
                    }
                    if (!valid)
                        break;
                    jacobian.push(row);
                }
                if (!valid)
                    break;

                const normal = [], right = [];
                for (let c = 0; c < names.length; c++) {
                    const row = [];
                    for (let d = 0; d < names.length; d++) {
                        let sum = 0;
                        for (let i = 0; i < lines.length; i++)
                            sum += jacobian[i][c] * jacobian[i][d];
                        row.push(sum);
                    }
                    normal.push(row);
                    let sum = 0;
                    for (let i = 0; i < lines.length; i++)
                        sum -= jacobian[i][c] * residuals[i];
                    right.push(sum);
                }
                let step;
                try {
                    step = SolveBlock.solveGaussian(normal, right);
                } catch (error) {
                    break;
                }
                if (!step)
                    break;

                let current = 0;
                for (let i = 0; i < residuals.length; i++)
                    current += residuals[i] * residuals[i];
                let accepted = false, stepSize = 0, alpha = 1;
                for (let attempt = 0; attempt < 12; attempt++) {
                    const trial = [];
                    for (let i = 0; i < values.length; i++)
                        trial.push(values[i] + alpha * step[i]);
                    let score = 0;
                    try {
                        for (let i = 0; i < lines.length; i++) {
                            const raw = SolveBlock.unitResidualNumber(
                                lines[i], vars, trial, eqUnits[i]);
                            const scaled = Math.sqrt(scales[i]) * raw;
                            score += scaled * scaled;
                        }
                    } catch (error) {
                        score = Infinity;
                    }
                    if (score <= current) {
                        for (let i = 0; i < values.length; i++) {
                            stepSize = Math.max(stepSize,
                                Math.abs(trial[i] - values[i]));
                            values[i] = trial[i];
                        }
                        accepted = true;
                        break;
                    }
                    alpha /= 2;
                }
                if (!accepted)
                    break;
                if (stepSize < 1e-9) {
                    converged = true;
                    break;
                }
            }

            if (!converged || !SolveBlock.inBounds(values, names, bounds))
                continue;
            let duplicate = false;
            for (let i = 0; i < solutions.length; i++)
                if (SolveBlock.sameSolution(solutions[i], values)) {
                    duplicate = true;
                    break;
                }
            if (duplicate)
                continue;
            solutions.push(values.slice());

            const residuals = [];
            for (let i = 0; i < lines.length; i++)
                residuals.push(SolveBlock.unitResidualNumber(
                    lines[i], vars, values, eqUnits[i]));

            let covariance = null, errors = null;
            if (df > 0) try {
                const jacobian = [];
                for (let i = 0; i < lines.length; i++) {
                    const row = [];
                    for (let c = 0; c < names.length; c++) {
                        const h = 1e-6 * Math.max(1, Math.abs(values[c]));
                        const plus = values.slice();
                        const minus = values.slice();
                        plus[c] += h;
                        minus[c] -= h;
                        const up = SolveBlock.unitResidualNumber(
                            lines[i], vars, plus, eqUnits[i]);
                        const down = SolveBlock.unitResidualNumber(
                            lines[i], vars, minus, eqUnits[i]);
                        row.push(Math.sqrt(scales[i]) *
                                 (up - down) / (2 * h));
                    }
                    jacobian.push(row);
                }
                const normal = [];
                for (let c = 0; c < names.length; c++) {
                    const row = [];
                    for (let d = 0; d < names.length; d++) {
                        let sum = 0;
                        for (let i = 0; i < lines.length; i++)
                            sum += jacobian[i][c] * jacobian[i][d];
                        row.push(sum);
                    }
                    normal.push(row);
                }
                const inverse = [];
                for (let j = 0; j < names.length; j++) {
                    const copy = normal.map((row) => row.slice());
                    const unit = [];
                    for (let i = 0; i < names.length; i++)
                        unit.push(i === j ? 1 : 0);
                    const solved = SolveBlock.solveGaussian(copy, unit);
                    if (!solved)
                        throw new Error(Locale.Text("singular normal matrix"));
                    inverse.push(solved);
                }
                let sse = 0;
                for (let i = 0; i < lines.length; i++)
                    sse += scales[i] * residuals[i] * residuals[i];
                const variance = sse / df;
                covariance = [];
                errors = [];
                for (let i = 0; i < names.length; i++) {
                    const row = [];
                    for (let j = 0; j < names.length; j++)
                        row.push(inverse[j][i] * variance);
                    covariance.push(row);
                    errors.push(Math.sqrt(Math.max(0, row[i])));
                }
            } catch (error) {
                covariance = null;
                errors = null;
            }
            roots.push({ values: values.slice(), residuals: residuals,
                         eqUnits: eqUnits.slice(), used: used,
                         covariance: covariance, errors: errors });
        }

        if (!solutions.length)
            throw new Error(Locale.Text("the solve block did not find a solution"));

        const parts = [];
        for (let r = 0; r < solutions.length; r++) {
            const values = [];
            for (let i = 0; i < names.length; i++)
                values.push(names[i] + " = " +
                    SolveBlock.formatSolveValue(solutions[r][i]) +
                    (units[i] ? " " + units[i] : ""));
            parts.push(values.join(", "));
        }

        const residualLines = [], diagnosticLines = [];
        for (let r = 0; r < roots.length; r++) {
            const root = roots[r];
            const prefix = roots.length > 1 ? Locale.Text("root {0}: ", r + 1) : "";
            const residualParts = [];
            for (let i = 0; i < root.residuals.length; i++)
                residualParts.push(Locale.Text("eq {0} = {1}{2}", i + 1,
                    SolveBlock.formatResidual(root.residuals[i]),
                    root.eqUnits[i] ? " " + root.eqUnits[i] : ""));
            residualLines.push(prefix + residualParts.join(", "));

            if (root.errors) {
                const seParts = [];
                const intervalParts = [];
                for (let i = 0; i < names.length; i++) {
                    const unit = units[i] ? " " + units[i] : "";
                    seParts.push(names[i] + " = " +
                        SolveBlock.formatResidual(root.errors[i]) + unit);
                    const low = root.values[i] - 1.96 * root.errors[i];
                    const high = root.values[i] + 1.96 * root.errors[i];
                    intervalParts.push(names[i] + " = [" +
                        SolveBlock.formatResidual(low) + ", " +
                        SolveBlock.formatResidual(high) + "]" + unit);
                }
                const rows = [];
                for (let i = 0; i < names.length; i++) {
                    const row = [];
                    for (let j = 0; j < names.length; j++) {
                        const unit = SolveBlock.unitProduct(units[i], units[j]);
                        row.push(SolveBlock.formatResidual(
                            root.covariance[i][j]) + (unit ? " " + unit : ""));
                    }
                    rows.push("[" + row.join(", ") + "]");
                }
                diagnosticLines.push(prefix + Locale.Text("standard errors: {0}",
                                     seParts.join(", ")));
                diagnosticLines.push(prefix + Locale.Text("covariance: {0}",
                                     "[" + rows.join(", ") + "]"));
                diagnosticLines.push(prefix + Locale.Text("95% normal interval: {0}",
                                     intervalParts.join(", ")));
            }
            diagnosticLines.push(prefix + Locale.Text("iterations: {0}", root.used));
        }

        if (info) {
            info.unit = true;
            info.residual = residualLines.join("\n");
            info.diagnostics = diagnosticLines.join("\n");
        }
        return parts.join("; ");
    }
}
