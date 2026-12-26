/*
 * Optimize -- minimize, maximize and linear programming for formulas.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `minimize(f, [x, y], constraints…, guess)` (and `maximize`) minimizes a
 * scalar objective by a deterministic multi-start augmented Lagrangian with
 * BFGS, then polishes the best point on the active constraints with a Newton
 * KKT solve.  Variables may declare their unit with `x to m`; the objective
 * and every constraint are compiled with those units and checked for
 * dimension.  Box bounds written as simple constraints seed the search.
 * `linprog(c, A, b, Aeq, beq, lb, ub)` solves a linear program (A x <= b,
 * Aeq x = beq, lb <= x <= ub; lb is 0 and ub is unbounded when left out) by
 * a two-phase simplex with Bland's rule.
 */
"use strict";

export class Optimize {

    static error(message) {
        return new NumericError("optimization", message);
    }

    static unwrap(node) {
        let n = node;
        while (n && n.type === "group")
            n = n.value;
        return n;
    }

    static usesName(node, names) {
        let found = false;
        const walk = (n) => {
            if (!n || typeof n !== "object" || found)
                return;
            if (n.type === "sym" && names.indexOf(n.name) >= 0) {
                found = true;
                return;
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                if (n[key] && typeof n[key] === "object")
                    walk(n[key]);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item);
        };
        walk(node);
        return found;
    }

    static midpoint(run, value) {
        const iv = value.iv || value;
        return iv.lo.Add(iv.hi, run.bits || 64).Div(2, run.bits || 64).ToNumber();
    }

    static sameDims(a, b) {
        if (!a || !b || a.length !== b.length)
            return false;
        for (let i = 0; i < a.length; i++)
            if (Math.abs(a[i] - b[i]) > 1e-9)
                return false;
        return true;
    }

    static unitOf(text) {
        try {
            return Units.unit(text);
        } catch (error) {
            throw Optimize.error(error.message || Locale.Text("unknown unit {0}", text));
        }
    }

    /* The variables argument: one name (`x` or `x to m`) or a row/column of
     * them.  A conversion declares the unit its value is written in. */
    static parseVariables(node) {
        let n = Optimize.unwrap(node);
        let items = null, shape = "scalar";
        if (n && (n.type === "sym" || n.type === "convert")) {
            items = [n];
        } else if (n && n.type === "matrix") {
            if (!n.rows.length || !n.rows[0].length)
                throw Optimize.error(Locale.Text("the variables list needs at least one variable"));
            if (n.rows.length === 1) {
                items = n.rows[0];
                shape = "row";
            } else if (n.rows.every((row) => row.length === 1)) {
                items = n.rows.map((row) => row[0]);
                shape = "column";
            } else {
                throw Optimize.error(Locale.Text("the variables must be a name or a vector of names, like [x, y]"));
            }
        } else {
            throw Optimize.error(Locale.Text("the variables must be a name or a vector of names, like [x, y]"));
        }
        const vars = [];
        for (const item of items) {
            const decl = Optimize.unwrap(item);
            let name = "", unit = "";
            if (decl && decl.type === "sym") {
                name = decl.name;
            } else if (decl && decl.type === "convert" &&
                       Optimize.unwrap(decl.value) &&
                       Optimize.unwrap(decl.value).type === "sym" &&
                       decl.unit && decl.unit.type !== "empty") {
                name = Optimize.unwrap(decl.value).name;
                const text = MathAst.source(decl.unit).trim();
                if (text && text !== "1" && text.toLowerCase() !== "unitless")
                    unit = text;
            } else {
                throw Optimize.error(Locale.Text("a variable is a name, optionally with its unit: x to m"));
            }
            if (!Engine.identifier(name))
                throw Optimize.error(Locale.Text("\"{0}\" is not a variable name", name));
            if (vars.some((variable) => variable.name === name))
                throw Optimize.error(Locale.Text("the variable {0} is repeated", name));
            let factor = 1, dims = Units.none();
            if (unit) {
                const u = Optimize.unitOf(unit);
                if (u.affine)
                    throw Optimize.error(Locale.Text("{0} needs a unit that is not an affine temperature", name));
                factor = u.factor;
                dims = u.dims.slice();
            }
            vars.push({ name: name, unit: unit, factor: factor, dims: dims });
        }
        return { list: vars, shape: shape };
    }

    static compile(node, vars, label, source) {
        const varsForCompile = vars.map((v) => v.unit ? { name: v.name, unit: v.unit } : v.name);
        let out;
        try {
            out = Numeric.compile(node, varsForCompile, { constant: SolveBlock.compiledConstant });
        } catch (error) {
            if (error instanceof NumericError) {
                if (source !== undefined)
                    throw Optimize.error(Locale.Text("constraint {0} does not read: {1}",
                                                     source, error.message));
                throw Optimize.error(Locale.Text("the objective does not read: {0}", error.message));
            }
            throw error;
        }
        if (out.affine || out.temperature)
            throw Optimize.error(source !== undefined
                ? Locale.Text("constraint {0} compares a temperature; use a difference in K", source)
                : Locale.Text("the objective cannot be a temperature"));
        return out;
    }

    static relationOp(op) {
        return ["<=", "<", ">=", ">", "=", "!=", "≈", "=="].indexOf(op) >= 0;
    }

    /* `a <= x <= b` parses as a comparison whose left side is a comparison.
     * Flatten such chains into their adjacent pairs. */
    static relationPairs(node) {
        const n = Optimize.unwrap(node);
        if (!n || n.type !== "binary" || !Optimize.relationOp(n.op))
            return null;
        const pairs = [];
        const visit = (current) => {
            const c = Optimize.unwrap(current);
            if (!c || c.type !== "binary" || !Optimize.relationOp(c.op))
                return false;
            const left = Optimize.unwrap(c.left);
            if (left && left.type === "binary" && Optimize.relationOp(left.op)) {
                if (!visit(left))
                    return false;
                pairs.push({ op: c.op, left: left.right, right: c.right });
            } else {
                pairs.push({ op: c.op, left: c.left, right: c.right });
            }
            return true;
        };
        return visit(n) && pairs.length ? pairs : null;
    }

    /* The objective and constraints are numeric with the paper's constants;
     * each constraint is a comparison node.  Relations may be separate
     * arguments or cells of a vector; a non-relation vector is the guess. */
    static splitArguments(args) {
        const relations = [];
        let guess = null;
        for (let i = 0; i < args.length; i++) {
            const node = Optimize.unwrap(args[i]);
            const isRelation = (n) => {
                const u = Optimize.unwrap(n);
                return u && u.type === "binary" && Optimize.relationOp(u.op);
            };
            const addRelations = (n) => {
                const pairs = Optimize.relationPairs(n);
                if (!pairs)
                    return false;
                for (const pair of pairs)
                    relations.push({ type: "binary", op: pair.op,
                                     left: pair.left, right: pair.right,
                                     implicit: false });
                return true;
            };
            if (isRelation(node)) {
                addRelations(node);
                continue;
            }
            if (node && node.type === "matrix") {
                const cells = [];
                for (const row of node.rows)
                    for (const cell of row)
                        cells.push(cell);
                if (!cells.length)
                    continue;
                if (cells.every((cell) => isRelation(cell))) {
                    for (const cell of cells)
                        addRelations(cell);
                    continue;
                }
                if (cells.some((cell) => isRelation(cell)))
                    throw Optimize.error(Locale.Text("a constraint list mixes relations and other values"));
            }
            if (guess !== null)
                throw Optimize.error(Locale.Text("only one guess vector is allowed"));
            guess = args[i];
        }
        return { relations: relations, guess: guess };
    }

    /* A guess cell in the variable's own unit: a plain number is written in
     * that unit, a quantity is converted to it from SI. */
    static guessNumber(run, node, variable, varNames) {
        if (Optimize.usesName(node, varNames))
            throw Optimize.error(Locale.Text("the guess for {0} cannot use the variables", variable.name));
        let v;
        try {
            v = run.value(node, false);
        } catch (error) {
            throw Optimize.error(Locale.Text("the guess could not be evaluated: {0}",
                                             error.message || String(error)));
        }
        if (!(v instanceof NumericValue) || v instanceof NumericMatrix || v.im ||
            v.temperature || v.affine)
            throw Optimize.error(Locale.Text("the guess for {0} must be a real number", variable.name));
        if (v.plain)
            return Optimize.midpoint(run, v);
        if (!variable.unit || !Optimize.sameDims(v.dims, variable.dims))
            throw Optimize.error(Locale.Text("the guess for {0} has different units", variable.name));
        return Optimize.midpoint(run, v) / variable.factor;
    }

    static guessValues(run, node, vars) {
        if (node === null || node === undefined)
            return null;
        const names = vars.map((variable) => variable.name);
        let n = Optimize.unwrap(node);
        let cells = null;
        if (n && n.type === "matrix") {
            if (!n.rows.length || !n.rows[0].length) {
                if (vars.length === 1)
                    return null;
                throw Optimize.error(Locale.Text("the guess needs one value per variable"));
            }
            if (n.rows.length === 1)
                cells = n.rows[0];
            else if (n.rows.every((row) => row.length === 1))
                cells = n.rows.map((row) => row[0]);
            else
                throw Optimize.error(Locale.Text("the guess needs one value per variable"));
        } else {
            if (vars.length !== 1)
                throw Optimize.error(Locale.Text("the guess needs one value per variable"));
            cells = [n];
        }
        if (cells.length !== vars.length)
            throw Optimize.error(Locale.Text("the guess needs one value per variable"));
        return cells.map((cell, i) => Optimize.guessNumber(run, cell, vars[i], names));
    }

    /* The constant of a relation that names one variable, or null. */
    static relationConstant(run, node, varNames) {
        const n = Optimize.unwrap(node);
        if (!n || n.type !== "binary")
            return null;
        let variable = null, other = null;
        for (const side of [[n.left, n.right], [n.right, n.left]]) {
            const left = Optimize.unwrap(side[0]), right = Optimize.unwrap(side[1]);
            if (left && left.type === "sym" && varNames.indexOf(left.name) >= 0 &&
                !Optimize.usesName(right, varNames)) {
                variable = left.name;
                other = right;
                break;
            }
        }
        if (!variable || !other)
            return null;
        return { name: variable, other: other };
    }

    static boundValue(run, node, variable, varNames) {
        if (Optimize.usesName(node, varNames))
            return null;
        let v;
        try {
            v = run.value(node, false);
        } catch (error) {
            return null;
        }
        if (!(v instanceof NumericValue) || v.im || v.temperature || v.affine)
            return null;
        if (v.plain)
            return Optimize.midpoint(run, v);
        if (!variable.unit || !Optimize.sameDims(v.dims, variable.dims))
            return null;
        return Optimize.midpoint(run, v) / variable.factor;
    }

    /* Seed bounds from simple inequalities x <= c, x >= c and x = c.  They
     * guide the starts only; every relation stays a constraint of the solve. */
    static seedBounds(run, relations, vars) {
        const names = vars.map((variable) => variable.name);
        const bounds = {};
        const set = (name, lower, upper) => {
            const range = bounds[name] || (bounds[name] = { lower: -Infinity, upper: Infinity });
            if (lower !== null && lower !== undefined)
                range.lower = Math.max(range.lower, lower);
            if (upper !== null && upper !== undefined)
                range.upper = Math.min(range.upper, upper);
        };
        for (const relation of relations) {
            const n = Optimize.unwrap(relation);
            const op = n.op;
            if (["<=", "<", ">=", ">", "="].indexOf(op) < 0)
                continue;
            const simple = Optimize.relationConstant(run, n, names);
            if (!simple)
                continue;
            const variable = vars.find((item) => item.name === simple.name);
            const value = Optimize.boundValue(run, simple.other, variable, names);
            if (!Engine.finite(value))
                continue;
            let left = op;
            if (Optimize.unwrap(n.left).type !== "sym" || Optimize.unwrap(n.left).name !== simple.name)
                left = op === "<=" ? ">=" : op === "<" ? ">" : op === ">=" ? "<=" : op === ">" ? "<" : "=";
            if (left === "<=" || left === "<")
                set(variable.name, null, value);
            else if (left === ">=" || left === ">")
                set(variable.name, value, null);
            else
                set(variable.name, value, value);
        }
        const out = {};
        for (const variable of vars) {
            const range = bounds[variable.name];
            if (!range)
                continue;
            let lower = range.lower, upper = range.upper;
            if (!Number.isFinite(lower) && !Number.isFinite(upper))
                continue;
            if (!Number.isFinite(lower)) {
                const span = Math.max(1, Math.abs(upper)) * 2;
                lower = upper - span;
            }
            if (!Number.isFinite(upper)) {
                const span = Math.max(1, Math.abs(lower)) * 2;
                upper = lower + span;
            }
            if (lower > upper) {
                /* contradictory bounds: leave them for the solve to refuse */
                const mid = (lower + upper) / 2;
                out[variable.name] = { lower: mid, upper: mid };
            } else {
                out[variable.name] = { lower: lower, upper: upper };
            }
        }
        return out;
    }

    static sameSeed(a, b) {
        for (let i = 0; i < a.length; i++)
            if (Math.abs(a[i] - b[i]) > 1e-9 * Math.max(1, Math.abs(a[i]), Math.abs(b[i])))
                return false;
        return true;
    }

    static seedsFor(names, bounds, guess) {
        const all = [];
        const add = (seed) => {
            if (!seed || seed.length !== names.length || seed.some((v) => !Number.isFinite(v)))
                return;
            if (!all.some((known) => Optimize.sameSeed(known, seed)))
                all.push(seed.slice());
        };
        if (guess)
            add(guess);
        for (const seed of SolveBlock.nonlinearSeeds(names, bounds))
            add(seed);
        for (const seed of Minerr.spreadSeeds(names, bounds))
            add(seed);
        return all;
    }

    static variableChars(vars, bounds, guess, seeds) {
        return vars.map((variable, i) => {
            const base = variable.unit ? variable.factor : 1;
            let mag = 1;
            if (guess)
                mag = Math.max(mag, Math.abs(guess[i]));
            for (const seed of seeds)
                mag = Math.max(mag, Math.abs(seed[i]));
            const range = bounds[variable.name];
            if (range) {
                mag = Math.max(mag, Math.abs(range.lower), Math.abs(range.upper));
                if (mag > 1e8)
                    mag = 1e8;
            }
            return base * mag;
        });
    }

    static gradient(fn, x, chars) {
        const n = x.length;
        const out = new Array(n);
        for (let j = 0; j < n; j++) {
            const h = 1e-6 * Math.max(1, Math.abs(x[j]));
            const plus = x.slice(), minus = x.slice();
            plus[j] += h;
            minus[j] -= h;
            let up = NaN, down = NaN;
            try { up = fn(plus); } catch (error) { up = NaN; }
            try { down = fn(minus); } catch (error) { down = NaN; }
            if (Number.isFinite(up) && Number.isFinite(down))
                out[j] = (up - down) / (2 * h);
            else if (Number.isFinite(up) && Number.isFinite(fn(x)))
                out[j] = (up - fn(x)) / h;
            else if (Number.isFinite(down) && Number.isFinite(fn(x)))
                out[j] = (fn(x) - down) / h;
            else
                out[j] = NaN;
        }
        return out;
    }

    /* A five-point stencil for the KKT polish: the derivative is accurate
     * enough that an unconstrained optimum such as x = 3 is reported as 3,
     * not 2.999999999. */
    static gradient5(fn, x) {
        const n = x.length;
        const out = new Array(n);
        for (let j = 0; j < n; j++) {
            const h = 1e-4 * Math.max(1, Math.abs(x[j]));
            const value = (offset) => {
                const point = x.slice();
                point[j] += offset * h;
                try {
                    const v = fn(point);
                    return Number.isFinite(v) ? v : NaN;
                } catch (error) {
                    return NaN;
                }
            };
            const f1 = value(1), f2 = value(2), m1 = value(-1), m2 = value(-2);
            if (Number.isFinite(f1) && Number.isFinite(f2) &&
                Number.isFinite(m1) && Number.isFinite(m2))
                out[j] = (-f2 + 8 * f1 - 8 * m1 + m2) / (12 * h);
            else {
                const central = Optimize.gradient(fn, x);
                out[j] = central[j];
            }
        }
        return out;
    }

    static normInf(vector) {
        let largest = 0;
        for (const value of vector)
            largest = Math.max(largest, Math.abs(value));
        return largest;
    }

    static arithmeticSeries(y, x) {
        let largest = 0;
        for (let i = 0; i < x.length; i++) {
            const step = Math.max(1, Math.abs(x[i]));
            if (y[i] === undefined || !Number.isFinite(y[i]))
                return null;
            largest = Math.max(largest, Math.abs(y[i]) * step);
        }
        return largest;
    }

    static objectiveScale(fn, seeds, chars) {
        let scale = 0;
        for (const seed of seeds) {
            let value;
            try { value = fn(seed); } catch (error) { continue; }
            if (Number.isFinite(value))
                scale = Math.max(scale, Math.abs(value));
        }
        for (const seed of seeds.slice(0, 4)) {
            const grad = Optimize.gradient(fn, seed, chars);
            if (grad.every(Number.isFinite)) {
                for (let i = 0; i < grad.length; i++)
                    scale = Math.max(scale, Math.abs(grad[i]) * chars[i]);
            }
        }
        return scale > 0 && Number.isFinite(scale) ? scale : 1;
    }

    static constraintScale(fn, seeds, chars) {
        let scale = 0;
        for (const seed of seeds) {
            let value;
            try { value = fn(seed); } catch (error) { continue; }
            if (Number.isFinite(value))
                scale = Math.max(scale, Math.abs(value));
        }
        for (const seed of seeds.slice(0, 4)) {
            const grad = Optimize.gradient(fn, seed, chars);
            if (grad.every(Number.isFinite)) {
                for (let i = 0; i < grad.length; i++)
                    scale = Math.max(scale, Math.abs(grad[i]) * chars[i]);
            }
        }
        return scale > 1e-300 && Number.isFinite(scale) ? scale : 1;
    }

    /* Minimize/maximize a compiled objective with normalized constraints. */
    static solve(vars, compiledObjective, constraints, seeds, guess,
                 direction, options) {
        const n = vars.length;
        const m = constraints.length;
        const bounds = options.bounds;
        const chars = Optimize.variableChars(vars, bounds, guess, seeds);

        const rawF = (x) => {
            try {
                const value = compiledObjective.fn(x);
                return Number.isFinite(value) ? value : NaN;
            } catch (error) {
                return NaN;
            }
        };
        for (const constraint of constraints)
            constraint.fn = (x) => {
                try {
                    const value = constraint.compiled.fn(x);
                    return Number.isFinite(value) ? value : NaN;
                } catch (error) {
                    return NaN;
                }
            };
        for (const constraint of constraints)
            constraint.scale = Optimize.constraintScale(constraint.fn, seeds, chars);
        const fScale = Optimize.objectiveScale(rawF, seeds, chars);

        const evalNorm = (x) => {
            const raw = rawF(x);
            if (!Number.isFinite(raw))
                return null;
            const f = direction * raw / fScale;
            const g = new Array(m);
            for (let i = 0; i < m; i++) {
                const value = constraints[i].fn(x);
                if (!Number.isFinite(value))
                    return null;
                g[i] = value / constraints[i].scale;
            }
            return { raw: raw, f: f, g: g };
        };
        const violationOf = (g) => {
            let largest = 0;
            for (let i = 0; i < m; i++) {
                const v = constraints[i].kind === "eq" ? Math.abs(g[i]) : Math.max(0, g[i]);
                largest = Math.max(largest, v);
            }
            return largest;
        };
        const seedMerit = (seed) => {
            const val = evalNorm(seed);
            if (!val)
                return Infinity;
            let violation = 0;
            for (let i = 0; i < m; i++) {
                const v = constraints[i].kind === "eq" ? Math.abs(val.g[i])
                                                       : Math.max(0, val.g[i]);
                violation += v * v;
            }
            return val.f + 1e4 * violation;
        };

        const scored = seeds.map((seed) => ({ seed: seed, score: seedMerit(seed) }))
            .filter((item) => Number.isFinite(item.score));
        if (!scored.length)
            throw Optimize.error(Locale.Text("the objective has no real value at the starting points"));
        scored.sort((a, b) => a.score - b.score);
        const starts = [];
        const maxStarts = n <= 2 ? 6 : 4;
        for (const item of scored) {
            if (starts.length >= maxStarts)
                break;
            starts.push(item.seed);
        }
        if (guess && !starts.some((seed) => Optimize.sameSeed(seed, guess)))
            starts.unshift(guess);

        /* BFGS on a scalar merit function, with central differences and an
         * Armijo backtracking line search. */
        const minimizeFunction = (L, start, maxIterations, tolerance) => {
            let x = start.slice();
            let value = L(x);
            if (!Number.isFinite(value))
                return { x: x, value: value, iterations: 0 };
            let g = Optimize.gradient(L, x, chars);
            if (!g.every(Number.isFinite))
                return { x: x, value: value, iterations: 0 };
            let H = [];
            for (let i = 0; i < n; i++) {
                H.push(new Array(n).fill(0));
                H[i][i] = 1;
            }
            let iterations = 0;
            for (let iter = 0; iter < maxIterations; iter++) {
                iterations = iter + 1;
                if (Optimize.normInf(g) <= tolerance)
                    break;
                let p = new Array(n);
                for (let i = 0; i < n; i++) {
                    let sum = 0;
                    for (let j = 0; j < n; j++)
                        sum += H[i][j] * g[j];
                    p[i] = -sum;
                }
                let gd = 0;
                for (let i = 0; i < n; i++)
                    gd += g[i] * p[i];
                const gradNorm = Math.sqrt(g.reduce((sum, v) => sum + v * v, 0));
                const pNorm = Math.sqrt(p.reduce((sum, v) => sum + v * v, 0));
                if (!(gd < -1e-14 * Math.max(1e-300, gradNorm * pNorm))) {
                    p = g.map((v) => -v);
                    gd = -gradNorm * gradNorm;
                    H = [];
                    for (let i = 0; i < n; i++) {
                        H.push(new Array(n).fill(0));
                        H[i][i] = 1;
                    }
                }
                let alpha = 1, accepted = false, trialValue = value;
                for (let ls = 0; ls < 35; ls++) {
                    const trial = new Array(n);
                    let ok = true;
                    for (let i = 0; i < n; i++) {
                        trial[i] = x[i] + alpha * p[i];
                        if (!Number.isFinite(trial[i]) || Math.abs(trial[i]) > 1e100)
                            ok = false;
                    }
                    if (ok) {
                        trialValue = L(trial);
                        if (Number.isFinite(trialValue) &&
                            trialValue <= value + 1e-4 * alpha * gd) {
                            accepted = true;
                            for (let i = 0; i < n; i++)
                                x[i] = trial[i];
                            break;
                        }
                    }
                    alpha *= 0.5;
                }
                if (!accepted)
                    break;
                const s = p.map((v) => alpha * v);
                value = trialValue;
                const newG = Optimize.gradient(L, x, chars);
                if (!newG.every(Number.isFinite))
                    break;
                const y = newG.map((v, i) => v - g[i]);
                let sy = 0, yHy = 0;
                const Hy = new Array(n).fill(0);
                for (let i = 0; i < n; i++) {
                    sy += s[i] * y[i];
                    for (let j = 0; j < n; j++)
                        Hy[i] += H[i][j] * y[j];
                }
                for (let i = 0; i < n; i++)
                    yHy += y[i] * Hy[i];
                if (sy > 1e-12 * Math.sqrt(s.reduce((a, b) => a + b * b, 0)) *
                                 Math.sqrt(y.reduce((a, b) => a + b * b, 0)) && sy > 0) {
                    const factor = (sy + yHy) / (sy * sy);
                    for (let i = 0; i < n; i++)
                        for (let j = 0; j < n; j++)
                            H[i][j] += factor * s[i] * s[j] -
                                       (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
                }
                g = newG;
                let stepNorm = 0;
                for (let i = 0; i < n; i++)
                    stepNorm = Math.max(stepNorm, Math.abs(s[i]));
                if (stepNorm <= 1e-12 * Math.max(1, Optimize.normInf(x)))
                    break;
            }
            return { x: x, value: value, iterations: iterations };
        };

        const makeMerit = (lambda, mu) => (x) => {
            const val = evalNorm(x);
            if (!val)
                return Infinity;
            let total = val.f;
            for (let i = 0; i < m; i++) {
                if (constraints[i].kind === "eq") {
                    const t = lambda[i] + mu * val.g[i];
                    total += (t * t - lambda[i] * lambda[i]) / (2 * mu);
                } else {
                    const t = Math.max(0, lambda[i] + mu * val.g[i]);
                    total += (t * t - lambda[i] * lambda[i]) / (2 * mu);
                }
            }
            return Number.isFinite(total) ? total : Infinity;
        };

        const candidates = [];
        const runSeed = (seed) => {
            let x = seed.slice();
            const lambda = new Array(m).fill(0);
            let mu = 10;
            let previous = Infinity;
            let iterations = 0;
            let bestLocal = null, bestViolation = Infinity;
            let lastX = null, lastLambda = null;
            for (let outer = 0; outer < 10; outer++) {
                const L = makeMerit(lambda, mu);
                const res = minimizeFunction(L, x, m ? 70 : 90, 1e-7);
                x = res.x;
                iterations += res.iterations;
                const val = evalNorm(x);
                if (!val)
                    break;
                const violation = violationOf(val.g);
                const objectiveValue = direction * val.raw;
                if (!bestLocal || violation < bestViolation - 1e-12 ||
                    (Math.abs(violation - bestViolation) <= 1e-12 &&
                     objectiveValue < bestLocal.objective - 1e-12)) {
                    bestLocal = { x: x.slice(), objective: objectiveValue,
                                  raw: val.raw, violation: violation,
                                  iterations: iterations };
                    bestViolation = violation;
                }
                if (!m)
                    break;
                const nextLambda = lambda.slice();
                for (let i = 0; i < m; i++) {
                    if (constraints[i].kind === "eq")
                        nextLambda[i] = lambda[i] + mu * val.g[i];
                    else
                        nextLambda[i] = Math.max(0, lambda[i] + mu * val.g[i]);
                }
                if (!Number.isFinite(previous) || violation > 0.25 * previous ||
                    (violation > 1e-5 && outer >= 2))
                    mu = Math.min(1e12, mu * 10);
                else if (violation > 1e-8 && outer >= 2)
                    mu = Math.min(1e12, mu * 2);
                let xChange = 0;
                if (lastX)
                    for (let i = 0; i < n; i++)
                        xChange = Math.max(xChange, Math.abs(x[i] - lastX[i]) /
                                                    Math.max(1, Math.abs(x[i])));
                let lambdaChange = 0;
                if (lastLambda)
                    for (let i = 0; i < m; i++)
                        lambdaChange = Math.max(lambdaChange,
                                                Math.abs(nextLambda[i] - lastLambda[i]) /
                                                Math.max(1, Math.abs(nextLambda[i])));
                for (let i = 0; i < m; i++)
                    lambda[i] = nextLambda[i];
                previous = violation;
                lastX = x.slice();
                lastLambda = nextLambda.slice();
                if (outer >= 2 && violation <= 1e-9 && xChange <= 1e-7 &&
                    lambdaChange <= 1e-7)
                    break;
                if (mu >= 1e12 && outer >= 7)
                    break;
            }
            if (bestLocal)
                candidates.push(bestLocal);
        };

        for (const seed of starts)
            runSeed(seed);

        if (!candidates.length)
            throw Optimize.error(Locale.Text("the optimization did not converge"));

        const feasibleOnes = candidates.filter((item) => item.violation <= 1e-5)
            .sort((a, b) => a.objective - b.objective);
        const pool = feasibleOnes.length ? feasibleOnes.slice(0, 3)
            : candidates.slice().sort((a, b) => a.violation - b.violation).slice(0, 2);

        const constraintEval = (i, x) => constraints[i].fn(x) / constraints[i].scale;
        const constraintGrad = (i, x) => Optimize.gradient5(
            (point) => constraintEval(i, point), x);
        const objectiveGrad = (x) => Optimize.gradient5(
            (point) => direction * rawF(point) / fScale, x);

        const polish = (start) => {
            let x = start.x.slice();
            const lambda = new Array(m).fill(0);
            let iterations = 0;
            let converged = false;
            for (let round = 0; round < 45; round++) {
                iterations++;
                let values;
                try {
                    values = evalNorm(x);
                } catch (error) {
                    return null;
                }
                if (!values)
                    return null;
                const fGrad = objectiveGrad(x);
                if (!fGrad.every(Number.isFinite))
                    return null;
                let active = [];
                for (let i = 0; i < m; i++) {
                    if (constraints[i].kind === "eq" || values.g[i] > -1e-5)
                        active.push(i);
                }
                /* Drop an active inequality with a negative multiplier. */
                for (let guard = 0; guard < m + 2; guard++) {
                    let drop = -1;
                    for (const i of active)
                        if (constraints[i].kind !== "eq" && lambda[i] < -1e-8 &&
                            (drop < 0 || lambda[i] < lambda[drop]))
                            drop = i;
                    if (drop < 0)
                        break;
                    lambda[drop] = 0;
                    active = active.filter((i) => i !== drop);
                }
                const inactive = [];
                for (let i = 0; i < m; i++)
                    if (active.indexOf(i) < 0 && constraints[i].kind !== "eq" &&
                        values.g[i] > 1e-7)
                        inactive.push(i);
                if (inactive.length) {
                    /* A constraint left active is violated again: add it
                     * back and solve once more. */
                    inactive.sort((a, b) => values.g[b] - values.g[a]);
                    const worst = inactive[0];
                    if (values.g[worst] > 1e-6)
                        active.push(worst);
                }
                let grads = active.map((i) => constraintGrad(i, x));
                if (grads.some((g) => !g.every(Number.isFinite)))
                    return null;
                /* Keep a linearly independent active set for the Newton
                 * system: at a vertex several bounds meet and one gradient
                 * may be a positive combination of the others.  Equalities
                 * and the most active constraints come first. */
                if (active.length) {
                    const order = active.map((i, a) => ({ index: i, grad: grads[a],
                                                          value: values.g[i],
                                                          eq: constraints[i].kind === "eq" }))
                        .sort((a, b) => (a.eq === b.eq ? b.value - a.value : (a.eq ? -1 : 1)));
                    const ortho = [], kept = [], keptGrads = [];
                    for (const item of order) {
                        let vector = item.grad.slice();
                        let norm0 = 0;
                        for (const v of vector)
                            norm0 += v * v;
                        norm0 = Math.sqrt(norm0);
                        if (norm0 < 1e-12)
                            continue;
                        for (const base of ortho) {
                            let dot = 0;
                            for (let j = 0; j < n; j++)
                                dot += vector[j] * base[j];
                            for (let j = 0; j < n; j++)
                                vector[j] -= dot * base[j];
                        }
                        let norm = 0;
                        for (const v of vector)
                            norm += v * v;
                        norm = Math.sqrt(norm);
                        if (norm > 1e-7 * norm0) {
                            ortho.push(vector.map((v) => v / norm));
                            kept.push(item.index);
                            keptGrads.push(item.grad);
                        }
                    }
                    for (const i of active)
                        if (kept.indexOf(i) < 0)
                            lambda[i] = 0;
                    active = kept;
                    grads = keptGrads;
                }
                const stationarity = fGrad.slice();
                for (let a = 0; a < active.length; a++)
                    for (let j = 0; j < n; j++)
                        stationarity[j] += lambda[active[a]] * grads[a][j];
                const residual = stationarity.slice();
                for (const i of active)
                    residual.push(values.g[i]);
                const residualNorm = Optimize.normInf(residual);
                if (residualNorm <= 1e-12) {
                    converged = true;
                    break;
                }
                const k = active.length;
                const size = n + k;
                const matrix = [];
                const rhs = [];
                /* Top-left: Hessian of the Lagrangian by differencing its
                 * gradient. */
                const lagGrad = (point) => {
                    const gg = objectiveGrad(point);
                    if (!gg.every(Number.isFinite))
                        return null;
                    for (let a = 0; a < active.length; a++) {
                        const cg = constraintGrad(active[a], point);
                        if (!cg.every(Number.isFinite))
                            return null;
                        for (let j = 0; j < n; j++)
                            gg[j] += lambda[active[a]] * cg[j];
                    }
                    return gg;
                };
                const done = [];
                for (let j = 0; j < n; j++) {
                    const h = 1e-4 * Math.max(1, Math.abs(x[j]));
                    const plus = x.slice(), minus = x.slice();
                    plus[j] += h;
                    minus[j] -= h;
                    const up = lagGrad(plus), down = lagGrad(minus);
                    if (!up || !down)
                        return null;
                    done.push(up.map((v, i) => (v - down[i]) / (2 * h)));
                }
                for (let i = 0; i < n; i++)
                    matrix.push(new Array(size).fill(0));
                for (let j = 0; j < k; j++)
                    matrix.push(new Array(size).fill(0));
                for (let i = 0; i < n; i++)
                    for (let j = 0; j < n; j++)
                        matrix[i][j] = 0.5 * (done[j][i] + done[i][j]);
                for (let a = 0; a < k; a++) {
                    for (let j = 0; j < n; j++) {
                        matrix[j][n + a] = grads[a][j];
                        matrix[n + a][j] = grads[a][j];
                    }
                    matrix[n + a][n + a] = 0;
                }
                for (let i = 0; i < size; i++)
                    rhs.push(-residual[i]);
                let solution = null, regular = 0;
                for (let attempt = 0; attempt < 4 && !solution; attempt++) {
                    const copy = matrix.map((row) => row.slice());
                    if (regular > 0) {
                        let scale = 0;
                        for (let i = 0; i < n; i++)
                            scale = Math.max(scale, Math.abs(copy[i][i]));
                        const eps = regular * Math.max(1, scale);
                        for (let i = 0; i < n; i++)
                            copy[i][i] += eps;
                    }
                    try {
                        solution = SolveBlock.solveGaussian(copy, rhs.slice());
                    } catch (error) {
                        solution = null;
                    }
                    regular = regular === 0 ? 1e-8 : regular * 100;
                }
                if (!solution || solution.some((v) => !Number.isFinite(v)))
                    break;
                const dx = solution.slice(0, n);
                const dLambda = solution.slice(n);
                const meritOf = (point, lams) => {
                    const val = evalNorm(point);
                    if (!val)
                        return Infinity;
                    const gg = objectiveGrad(point);
                    if (!gg.every(Number.isFinite))
                        return Infinity;
                    for (let a = 0; a < active.length; a++) {
                        const cg = constraintGrad(active[a], point);
                        if (!cg.every(Number.isFinite))
                            return Infinity;
                        const mult = lams[active[a]];
                        for (let j = 0; j < n; j++)
                            gg[j] += mult * cg[j];
                    }
                    let largest = Optimize.normInf(gg);
                    for (const i of active)
                        largest = Math.max(largest, Math.abs(val.g[i]));
                    return largest;
                };
                let alpha = 1, accepted = false;
                for (let ls = 0; ls < 17; ls++) {
                    const trial = x.map((v, j) => v + alpha * dx[j]);
                    const trialLambda = lambda.slice();
                    for (let a = 0; a < k; a++)
                        trialLambda[active[a]] = lambda[active[a]] + alpha * dLambda[a];
                    const merit = meritOf(trial, trialLambda);
                    if (Number.isFinite(merit) && merit < residualNorm * (1 - 1e-4 * alpha) + 1e-15) {
                        x = trial;
                        for (let a = 0; a < k; a++)
                            lambda[active[a]] = trialLambda[active[a]];
                        accepted = true;
                        break;
                    }
                    alpha *= 0.5;
                }
                if (!accepted)
                    break;
            }
            if (!converged)
                return null;
            const finalVal = evalNorm(x);
            if (!finalVal || violationOf(finalVal.g) > 1e-7)
                return null;
            return { x: x, raw: finalVal.raw, objective: direction * finalVal.raw,
                     violation: violationOf(finalVal.g), iterations: iterations };
        };

        let best = null;
        for (const candidate of pool) {
            const polished = polish(candidate);
            let chosen = polished;
            if (!chosen || chosen.objective > candidate.objective +
                1e-7 * Math.max(1, Math.abs(candidate.objective)))
                chosen = null;
            if (!chosen && candidate.violation <= 1e-7) {
                /* A flat or non-smooth objective can stop the Newton step at
                 * a point whose gradient is already zero. */
                const grad = objectiveGrad(candidate.x);
                if (grad.every(Number.isFinite) && Optimize.normInf(grad) <= 1e-6)
                    chosen = candidate;
            }
            if (!chosen)
                continue;
            if (!best || chosen.objective < best.objective - 1e-12 ||
                (Math.abs(chosen.objective - best.objective) <= 1e-12 &&
                 chosen.violation < best.violation))
                best = chosen;
        }
        if (!best) {
            const fallback = candidates.slice().sort((a, b) => a.violation - b.violation)[0];
            if (fallback && fallback.violation > 1e-5)
                throw Optimize.error(Locale.Text("the optimization found no feasible point"));
            throw Optimize.error(Locale.Text("the optimization did not find a stationary point; the objective may be unbounded"));
        }
        return {
            values: best.x,
            objective: best.raw,
            violation: best.violation,
            iterations: candidates.reduce((sum, item) => sum + (item.iterations || 0), 0)
        };
    }

    static literalInterval(run, text) {
        const source = String(text);
        try {
            return run.literal(source);
        } catch (error) {
            return run.value(MathAst.parse(source), false).iv;
        }
    }

    static outputValue(run, value, variable) {
        const cleaned = Math.abs(value) < 1e-12 ? 0 : Number(value.toPrecision(Engine.precision()));
        const text = String(cleaned === 0 ? "0" : cleaned);
        if (variable && variable.unit) {
            const si = cleaned * variable.factor;
            return new NumericValue(Optimize.literalInterval(run, String(si)), variable.dims.slice());
        }
        return new NumericValue(Optimize.literalInterval(run, text), Units.none());
    }

    static resultValue(run, values, shape, vars) {
        if (shape === "scalar")
            return Optimize.outputValue(run, values[0], vars[0]);
        const cells = values.map((value, i) => Optimize.outputValue(run, value, vars[i]));
        if (shape === "column")
            return new NumericMatrix(cells.map((cell) => [cell]));
        return new NumericMatrix([cells]);
    }

    static optimizeCall(run, name, args) {
        if (args.length < 2)
            throw Optimize.error(name === "maximize"
                ? Locale.Text("maximize needs an objective and its variables")
                : Locale.Text("minimize needs an objective and its variables"));
        const objectiveNode = args[0];
        const parsed = Optimize.parseVariables(args[1]);
        const rest = Optimize.splitArguments(args.slice(2));
        const vars = parsed.list;
        const names = vars.map((variable) => variable.name);
        const guess = Optimize.guessValues(run, rest.guess, vars);

        const objective = Optimize.compile(objectiveNode, vars, name);
        const constraints = [];
        for (const relation of rest.relations) {
            const node = Optimize.unwrap(relation);
            if (["!=", "≈", "=="].indexOf(node.op) >= 0 ||
                ["<=", "<", ">=", ">", "="].indexOf(node.op) < 0)
                throw Optimize.error(Locale.Text("a constraint needs <=, >=, <, > or ="));
            const lhs = node.left, rhs = node.right;
            let residual;
            let kind = "le";
            if (node.op === "<=" || node.op === "<") {
                residual = { type: "binary", op: "-",
                             left: { type: "group", value: lhs },
                             right: { type: "group", value: rhs }, implicit: false };
            } else if (node.op === ">=" || node.op === ">") {
                residual = { type: "binary", op: "-",
                             left: { type: "group", value: rhs },
                             right: { type: "group", value: lhs }, implicit: false };
            } else {
                residual = { type: "binary", op: "-",
                             left: { type: "group", value: lhs },
                             right: { type: "group", value: rhs }, implicit: false };
                kind = "eq";
            }
            const compiled = Optimize.compile(residual, vars, name, MathAst.source(relation));
            constraints.push({ compiled: compiled, kind: kind, source: MathAst.source(relation) });
        }
        const bounds = Optimize.seedBounds(run, rest.relations, vars);
        let seeds = Optimize.seedsFor(names, bounds, guess);

        /* An optimizer with a completely flat objective or no finite start
         * is not useful; the scale helper reports it. */
        const direction = name === "maximize" ? -1 : 1;
        const result = Optimize.solve(vars, objective, constraints,
                                      seeds, guess, direction, { bounds: bounds });
        return Optimize.resultValue(run, result.values, parsed.shape, vars);
    }

    /* -------------------------------------------------------- linear programs */

    static numberCell(run, cell, label, allowInfinity) {
        const node = Optimize.unwrap(cell);
        if (allowInfinity && node && node.type === "sym" &&
            ["infinity", "inf", "∞"].indexOf(node.name) >= 0)
            return Infinity;
        if (allowInfinity && node && node.type === "unary" && node.op === "-") {
            const inner = Optimize.unwrap(node.arg);
            if (inner && inner.type === "sym" &&
                ["infinity", "inf", "∞"].indexOf(inner.name) >= 0)
                return -Infinity;
        }
        let v;
        try {
            v = run.value(cell, false);
        } catch (error) {
            throw Optimize.error(error.message || String(error));
        }
        return Optimize.numericNumber(run, v, label, allowInfinity);
    }

    static numericNumber(run, value, label, allowInfinity) {
        if (value instanceof NumericMatrix)
            throw Optimize.error(Locale.Text("{0} needs a number", label));
        if (!(value instanceof NumericValue) || value.im || value.temperature || value.affine)
            throw Optimize.error(Locale.Text("{0} needs a real number", label));
        if (!value.plain)
            throw Optimize.error(Locale.Text("linprog takes plain numbers; use minimize or maximize for units"));
        const number = Optimize.midpoint(run, value);
        if (Number.isFinite(number))
            return number;
        if (allowInfinity && (number === Infinity || number === -Infinity))
            return number;
        throw Optimize.error(Locale.Text("{0} needs a real number", label));
    }

    static matrixArgument(run, node, label, allowInfinity, allowEmpty) {
        const n = Optimize.unwrap(node);
        if (n && n.type === "matrix") {
            if (!n.rows.length) {
                if (allowEmpty)
                    return { empty: true, rows: [] };
                throw Optimize.error(Locale.Text("{0} is empty", label));
            }
            const rows = n.rows.map((row) => row.map((cell) =>
                Optimize.numberCell(run, cell, label, allowInfinity)));
            const width = rows[0].length;
            if (!width || rows.some((row) => row.length !== width))
                throw Optimize.error(Locale.Text("{0} is not a rectangular matrix", label));
            return { empty: false, rows: rows };
        }
        let value;
        try {
            value = run.value(node, false);
        } catch (error) {
            throw Optimize.error(error.message || String(error));
        }
        if (value instanceof NumericMatrix) {
            if (value.rows.length === 0) {
                if (allowEmpty)
                    return { empty: true, rows: [] };
                throw Optimize.error(Locale.Text("{0} is empty", label));
            }
            const rows = value.rows.map((row) => row.map((cell) =>
                Optimize.numericNumber(run, cell, label, allowInfinity)));
            return { empty: false, rows: rows };
        }
        return { empty: false, scalar: Optimize.numericNumber(run, value, label, allowInfinity) };
    }

    static vectorArgument(run, node, label, allowInfinity, allowEmpty) {
        const parsed = Optimize.matrixArgument(run, node, label, allowInfinity, allowEmpty);
        if (parsed.empty)
            return { empty: true, values: [], shape: "empty" };
        if (parsed.scalar !== undefined)
            return { empty: false, values: [parsed.scalar], shape: "scalar" };
        const rows = parsed.rows;
        if (rows.length === 1) {
            if (rows[0].length === 1)
                return { empty: false, values: [rows[0][0]], shape: "row" };
            return { empty: false, values: rows[0], shape: "row" };
        }
        if (rows.every((row) => row.length === 1))
            return { empty: false, values: rows.map((row) => row[0]), shape: "column" };
        throw Optimize.error(Locale.Text("{0} must be a vector", label));
    }

    static linprogCall(run, args) {
        if (args.length < 3)
            throw Optimize.error(Locale.Text("linprog needs a cost vector, a matrix and a right-hand side"));
        const costArg = Optimize.vectorArgument(run, args[0], "the cost", false, false);
        if (costArg.empty || !costArg.values.length)
            throw Optimize.error(Locale.Text("linprog needs at least one variable"));
        const n = costArg.values.length;
        const Aarg = Optimize.matrixArgument(run, args[1], "the inequality matrix", false, true);
        let rowsA;
        if (Aarg.empty)
            rowsA = [];
        else if (Aarg.scalar !== undefined) {
            if (n !== 1)
                throw Optimize.error(Locale.Text("linprog expects a matrix with one column per variable"));
            rowsA = [[Aarg.scalar]];
        } else
            rowsA = Aarg.rows;
        const bArg = Optimize.vectorArgument(run, args[2], "the right-hand side", false, true);
        const b = bArg.empty ? [] : bArg.values;
        if (b.length !== rowsA.length)
            throw Optimize.error(Locale.Text("linprog needs one right-hand side per row"));
        for (const row of rowsA)
            if (row.length !== n)
                throw Optimize.error(Locale.Text("linprog expects a matrix with one column per variable"));

        let rowsAE = [], bE = [];
        if (args.length >= 4) {
            const AEarg = Optimize.matrixArgument(run, args[3], "the equality matrix", false, true);
            if (!AEarg.empty) {
                if (AEarg.scalar !== undefined) {
                    if (n !== 1)
                        throw Optimize.error(Locale.Text("linprog expects a matrix with one column per variable"));
                    rowsAE = [[AEarg.scalar]];
                } else
                    rowsAE = AEarg.rows;
                for (const row of rowsAE)
                    if (row.length !== n)
                        throw Optimize.error(Locale.Text("linprog expects a matrix with one column per variable"));
            }
            if (args.length >= 5) {
                const bEarg = Optimize.vectorArgument(run, args[4], "the equality right-hand side", false, true);
                bE = bEarg.empty ? [] : bEarg.values;
                if (bE.length !== rowsAE.length)
                    throw Optimize.error(Locale.Text("linprog needs one equality right-hand side per row"));
            } else if (rowsAE.length) {
                throw Optimize.error(Locale.Text("linprog needs one equality right-hand side per row"));
            }
        }
        let lower = null, upper = null;
        if (args.length >= 6) {
            const lo = Optimize.vectorArgument(run, args[5], "the lower bounds", true, true);
            if (!lo.empty) {
                if (lo.values.length !== n)
                    throw Optimize.error(Locale.Text("linprog bounds need one value per variable"));
                lower = lo.values;
            }
        }
        if (args.length >= 7) {
            const hi = Optimize.vectorArgument(run, args[6], "the upper bounds", true, true);
            if (!hi.empty) {
                if (hi.values.length !== n)
                    throw Optimize.error(Locale.Text("linprog bounds need one value per variable"));
                upper = hi.values;
            }
        }
        if (!lower)
            lower = new Array(n).fill(0);
        if (!upper)
            upper = new Array(n).fill(Infinity);
        const solved = Optimize.linearProgram(costArg.values, rowsA, b, rowsAE, bE, lower, upper);
        const cells = solved.x.map((value) => {
            const cleaned = Math.abs(value) < 1e-12 ? 0 : Number(value.toPrecision(Engine.precision()));
            return new NumericValue(Optimize.literalInterval(run, String(cleaned === 0 ? "0" : cleaned)), Units.none());
        });
        if (costArg.shape === "scalar")
            return cells[0];
        if (costArg.shape === "column")
            return new NumericMatrix(cells.map((cell) => [cell]));
        return new NumericMatrix([cells]);
    }

    static linearProgram(c, A, b, Aeq, beq, lb, ub) {
        const n = c.length;
        for (const row of A)
            if (row.length !== n)
                throw Optimize.error(Locale.Text("linprog expects a matrix with one column per variable"));
        for (const row of Aeq)
            if (row.length !== n)
                throw Optimize.error(Locale.Text("linprog expects a matrix with one column per variable"));
        if (b.length !== A.length || beq.length !== Aeq.length)
            throw Optimize.error(Locale.Text("linprog needs one right-hand side per row"));
        if (lb.length !== n || ub.length !== n)
            throw Optimize.error(Locale.Text("linprog bounds need one value per variable"));

        const base = [], terms = [];
        let nY = 0;
        const upperRows = [];
        for (let j = 0; j < n; j++) {
            let lo = lb[j], hi = ub[j];
            if (lo === undefined)
                lo = 0;
            if (hi === undefined)
                hi = Infinity;
            if (lo === Infinity || hi === -Infinity)
                throw Optimize.error(Locale.Text("linprog bounds have lower greater than upper"));
            if (Number.isNaN(lo) || Number.isNaN(hi) ||
                (Number.isFinite(lo) && Number.isFinite(hi) && lo > hi))
                throw Optimize.error(Locale.Text("linprog bounds have lower greater than upper"));
            if (Number.isFinite(lo) && Number.isFinite(hi)) {
                base[j] = lo;
                terms[j] = [[nY, 1]];
                nY++;
                if (hi - lo !== Infinity) {
                    const row = new Array(nY).fill(0);
                    /* the column is nY - 1; the row grows with later variables below */
                    upperRows.push({ index: nY - 1, value: hi - lo, width: nY });
                }
            } else if (Number.isFinite(lo)) {
                base[j] = lo;
                terms[j] = [[nY, 1]];
                nY++;
            } else if (Number.isFinite(hi)) {
                base[j] = hi;
                terms[j] = [[nY, -1]];
                nY++;
            } else {
                base[j] = 0;
                terms[j] = [[nY, 1], [nY + 1, -1]];
                nY += 2;
            }
        }
        /* Upper-bound rows are widened to the final variable count. */
        const upperA = [], upperB = [];
        for (const item of upperRows) {
            const row = new Array(nY).fill(0);
            row[item.index] = 1;
            upperA.push(row);
            upperB.push(item.value);
        }
        const transform = (rows, rhs) => {
            const outA = [], outB = [];
            for (let r = 0; r < rows.length; r++) {
                const row = new Array(nY).fill(0);
                let right = rhs[r];
                for (let j = 0; j < n; j++) {
                    const coefficient = rows[r][j];
                    right -= coefficient * base[j];
                    for (const [index, factor] of terms[j])
                        row[index] += coefficient * factor;
                }
                outA.push(row);
                outB.push(right);
            }
            return { rows: outA, rhs: outB };
        };
        const tA = transform(A, b);
        const tUpper = transform(upperA, upperB);
        const tEq = transform(Aeq, beq);
        const costY = new Array(nY).fill(0);
        for (let j = 0; j < n; j++)
            for (const [index, factor] of terms[j])
                costY[index] += c[j] * factor;

        const inequalities = [];
        for (const pair of [[tA.rows, tA.rhs], [tUpper.rows, tUpper.rhs]]) {
            for (let r = 0; r < pair[0].length; r++) {
                let row = pair[0][r].slice(), right = pair[1][r];
                if (!Number.isFinite(right))
                    throw Optimize.error(Locale.Text("linprog's numbers must be finite"));
                let largest = 0;
                for (const value of row) {
                    if (!Number.isFinite(value))
                        throw Optimize.error(Locale.Text("linprog's numbers must be finite"));
                    largest = Math.max(largest, Math.abs(value));
                }
                if (largest < 1e-14) {
                    if (right < -1e-9)
                        throw Optimize.error(Locale.Text("the linear program is infeasible: its constraints cannot all be met"));
                    continue;
                }
                const scale = Math.max(largest, Math.abs(right), 1);
                row = row.map((value) => value / scale);
                right /= scale;
                inequalities.push({ row: row, rhs: right });
            }
        }
        const equalities = [];
        for (let r = 0; r < tEq.rows.length; r++) {
            let row = tEq.rows[r].slice(), right = tEq.rhs[r];
            if (!Number.isFinite(right))
                throw Optimize.error(Locale.Text("linprog's numbers must be finite"));
            let largest = 0;
            for (const value of row) {
                if (!Number.isFinite(value))
                    throw Optimize.error(Locale.Text("linprog's numbers must be finite"));
                largest = Math.max(largest, Math.abs(value));
            }
            if (largest < 1e-14) {
                if (Math.abs(right) > 1e-9)
                    throw Optimize.error(Locale.Text("the linear program is infeasible: its constraints cannot all be met"));
                continue;
            }
            const scale = Math.max(largest, Math.abs(right), 1);
            row = row.map((value) => value / scale);
            right /= scale;
            equalities.push({ row: row, rhs: right });
        }

        /* Build the two-phase tableau: y vars, slacks, artificials. */
        const records = [];
        for (const item of inequalities) {
            if (item.rhs >= 0)
                records.push({ row: item.row, rhs: item.rhs, slack: 1, art: false });
            else
                records.push({ row: item.row.map((v) => -v), rhs: -item.rhs, slack: -1, art: true });
        }
        for (const item of equalities) {
            if (item.rhs >= 0)
                records.push({ row: item.row, rhs: item.rhs, slack: 0, art: true });
            else
                records.push({ row: item.row.map((v) => -v), rhs: -item.rhs, slack: 0, art: true });
        }
        let slackCount = 0, artCount = 0;
        for (const record of records) {
            if (record.slack !== 0) {
                record.slackIndex = nY + slackCount;
                slackCount++;
            }
        }
        for (const record of records) {
            if (record.art) {
                record.artIndex = nY + slackCount + artCount;
                artCount++;
            }
        }
        const N = nY + slackCount + artCount;
        const artStart = nY + slackCount;
        const T = [], basis = [];
        for (let r = 0; r < records.length; r++) {
            const record = records[r];
            const row = new Array(N + 1).fill(0);
            for (let j = 0; j < nY; j++)
                row[j] = record.row[j];
            if (record.slack === 1) {
                row[record.slackIndex] = 1;
                basis[r] = record.slackIndex;
            } else if (record.slack === -1) {
                row[record.slackIndex] = -1;
                row[record.artIndex] = 1;
                basis[r] = record.artIndex;
            } else {
                row[record.artIndex] = 1;
                basis[r] = record.artIndex;
            }
            row[N] = record.rhs;
            T.push(row);
        }

        const maxIterations = 20000;
        const tolerance = 1e-10;
        const runSimplex = (cost, allowed) => {
            const m = T.length;
            const inBasis = (j) => basis.indexOf(j) >= 0;
            for (let iteration = 0; iteration < maxIterations; iteration++) {
                let enter = -1;
                for (const j of allowed) {
                    if (inBasis(j))
                        continue;
                    let reduced = cost[j] || 0;
                    for (let i = 0; i < m; i++) {
                        const cb = cost[basis[i]] || 0;
                        if (cb)
                            reduced -= cb * T[i][j];
                    }
                    if (reduced < -tolerance) {
                        enter = j;
                        break;
                    }
                }
                if (enter < 0)
                    return { status: "optimal" };
                let leave = -1, bestRatio = Infinity, bestVar = Infinity;
                for (let i = 0; i < m; i++) {
                    const a = T[i][enter];
                    if (a > tolerance) {
                        let ratio = T[i][N] / a;
                        if (ratio < 0 && ratio > -1e-8)
                            ratio = 0;
                        if (leave < 0 ||
                            ratio < bestRatio - 1e-10 * Math.max(1, Math.abs(bestRatio)) ||
                            (Math.abs(ratio - bestRatio) <= 1e-10 * Math.max(1, Math.abs(bestRatio)) &&
                             basis[i] < bestVar)) {
                            bestRatio = ratio;
                            bestVar = basis[i];
                            leave = i;
                        }
                    }
                }
                if (leave < 0)
                    return { status: "unbounded" };
                const pivot = T[leave][enter];
                for (let c = 0; c <= N; c++)
                    T[leave][c] /= pivot;
                for (let i = 0; i < m; i++) {
                    if (i === leave)
                        continue;
                    const factor = T[i][enter];
                    if (Math.abs(factor) < 1e-300)
                        continue;
                    for (let c = 0; c <= N; c++)
                        T[i][c] -= factor * T[leave][c];
                    T[i][enter] = 0;
                }
                basis[leave] = enter;
            }
            return { status: "limit" };
        };

        const phase1Cost = new Array(N).fill(0);
        for (let j = artStart; j < N; j++)
            phase1Cost[j] = 1;
        const allAllowed = [];
        for (let j = 0; j < N; j++)
            allAllowed.push(j);
        if (artCount) {
            const first = runSimplex(phase1Cost, allAllowed);
            if (first.status === "limit")
                throw Optimize.error(Locale.Text("the linear program did not converge"));
            let artificialSum = 0;
            for (let i = 0; i < T.length; i++)
                if (basis[i] >= artStart)
                    artificialSum += Math.max(0, T[i][N]);
            if (artificialSum > 1e-7)
                throw Optimize.error(Locale.Text("the linear program is infeasible: its constraints cannot all be met"));
            /* Drive every artificial out of the basis. */
            for (let i = T.length - 1; i >= 0; i--) {
                if (basis[i] < artStart)
                    continue;
                let column = -1;
                for (let j = 0; j < artStart; j++) {
                    if (basis.indexOf(j) >= 0)
                        continue;
                    if (Math.abs(T[i][j]) > tolerance) {
                        column = j;
                        break;
                    }
                }
                if (column < 0) {
                    if (Math.abs(T[i][N]) > 1e-7)
                        throw Optimize.error(Locale.Text("the linear program is infeasible: its constraints cannot all be met"));
                    T.splice(i, 1);
                    basis.splice(i, 1);
                    continue;
                }
                const pivot = T[i][column];
                for (let c = 0; c <= N; c++)
                    T[i][c] /= pivot;
                for (let k = 0; k < T.length; k++) {
                    if (k === i)
                        continue;
                    const factor = T[k][column];
                    if (Math.abs(factor) < 1e-300)
                        continue;
                    for (let c = 0; c <= N; c++)
                        T[k][c] -= factor * T[i][c];
                    T[k][column] = 0;
                }
                basis[i] = column;
            }
        }

        let costScale = 0;
        for (const value of costY)
            costScale = Math.max(costScale, Math.abs(value));
        const phase2Cost = new Array(N).fill(0);
        for (let j = 0; j < nY; j++)
            phase2Cost[j] = costScale > 0 ? costY[j] / costScale : 0;
        const entering = [];
        for (let j = 0; j < artStart; j++)
            entering.push(j);
        const second = runSimplex(phase2Cost, entering);
        if (second.status === "unbounded")
            throw Optimize.error(Locale.Text("the linear program is unbounded"));
        if (second.status === "limit")
            throw Optimize.error(Locale.Text("the linear program did not converge"));

        const y = new Array(nY).fill(0);
        for (let i = 0; i < basis.length; i++)
            if (basis[i] < nY) {
                let value = T[i][N];
                if (Math.abs(value) < 1e-11)
                    value = 0;
                if (value < -1e-7)
                    throw Optimize.error(Locale.Text("the linear program did not converge"));
                y[basis[i]] = value;
            }
        const x = new Array(n);
        for (let j = 0; j < n; j++) {
            let value = base[j];
            for (const [index, factor] of terms[j])
                value += factor * y[index];
            x[j] = Math.abs(value) < 1e-12 ? 0 : value;
        }
        for (let r = 0; r < A.length; r++) {
            let sum = 0;
            for (let j = 0; j < n; j++)
                sum += A[r][j] * x[j];
            if (sum > b[r] + 1e-6 * Math.max(1, Math.abs(b[r]), Math.abs(sum))) {
                /* a tiny numerical slip is tolerated; a real breach is not */
                if (sum > b[r] + 1e-4 * Math.max(1, Math.abs(b[r]), Math.abs(sum)))
                    throw Optimize.error(Locale.Text("the linear program did not converge"));
            }
        }
        return { x: x };
    }

    static call(run, name, args) {
        if (name === "linprog")
            return Optimize.linprogCall(run, args);
        return Optimize.optimizeCall(run, name, args);
    }

}
