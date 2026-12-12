/*
 * Compiled -- an expression of x, y and z as a JavaScript function.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A 3D plot evaluates its surfaces at tens of thousands of points, and
 * Qalculate takes tens of microseconds for each.  `Compiled.of`
 * reads the source with `MathAst` and builds a closure for the plain
 * arithmetic a surface is written in -- numbers, x, y, z, + − · / ^, the
 * elementary functions -- which is hundreds of times faster.  Anything else
 * answers null and the caller keeps Qalculate: a unit, a function the paper
 * defines, a factorial, a matrix, a name that is not a plain number.
 *
 * The functions follow Qalculate's meaning, not JavaScript's: `log(x)` is the
 * natural logarithm and `log(x, b)` has a base, `round` goes half away from
 * zero, angles are radians, and a value Qalculate would answer as complex is
 * null here as it is there (`sqrt(-1)`, `(-8)^(1/3)`, `asin(2)`).  A name
 * that is not x, y, z, `pi`, `π` or `e` is asked of Qalculate once, so a
 * paper's definition `a := 2` is the number 2 inside the closure.  The test
 * suite compares the two on a corpus.
 */
"use strict";

export class Compiled {

    /* A closure (x, y, z) → number or null, or null when the source needs
     * Qalculate.  `constant(name)` answers a plain number or null. */
    static of(source, constant) {
        let ast;
        try {
            ast = MathAst.parse(String(source));
        } catch (error) {
            return null;
        }
        const ask = constant || Compiled.qalculateConstant;
        let f;
        try {
            f = Compiled.build(ast, ask);
        } catch (error) {
            return null;
        }
        if (!f)
            return null;
        return (x, y, z) => {
            const v = f(x, y, z === undefined ? 0 : z);
            return typeof v === "number" && v === v && v !== Infinity && v !== -Infinity
                 ? v : null;
        };
    }

    /* The paper's value of a name, when it is a plain number. */
    static qalculateConstant(name) {
        /* a worker has no Qalculate: the window's answers, and a name it
         * did not resolve makes the work the window's */
        if (Compiled.constants) {
            if (Compiled.constants.has(name))
                return Compiled.constants.get(name);
            Compiled.unresolved = true;
            return null;
        }
        /* a name the paper defines, from Numeric, without the calculator;
         * the calculator only for a definition Numeric cannot evaluate */
        const known = Engine.paperValue(name);
        if (known !== null && known !== undefined)
            return known.dims.every((d) => d === 0) ? known.value : null;
        if (known === undefined)
            return Compiled.namedConstant(name);
        if (typeof Qalculate === "undefined" || !Qalculate.Available)
            return null;
        try {
            const r = Qalculate.Eval(name, { Format: "text", Unicode: false,
                                             Fraction: "decimal", Precision: 16 });
            if (r.Error)
                return null;
            const text = Engine.asciiMinus(r.Text).trim();
            const at = text.lastIndexOf("=");
            const value = Number((at >= 0 ? text.slice(at + 1) : text)
                                 .split("approx.").join("").split("aprox.").join("").trim());
            return Engine.finite(value) ? value : null;
        } catch (error) {
            return null;
        }
    }

    /* A name the paper does not define: a constant of Units' table with no
     * unit, or nothing -- the calculator is not asked. */
    static namedConstant(name) {
        if (!Dictionary.Has(Units.constants, name))
            return null;
        const [value, unit] = Dictionary.Get(Units.constants, name);
        try {
            const u = Units.unit(unit);
            return u.dims.every((d) => d === 0) ? Number(value) * u.factor : null;
        } catch (error) {
            return null;
        }
    }

    static build(n, ask) {
        if (!n)
            return null;
        if (n.type === "num") {
            const v = Number(n.text);
            return Engine.finite(v) ? () => v : null;
        }
        if (n.type === "group")
            return Compiled.build(n.value, ask);
        if (n.type === "sym") {
            if (n.name === "x") return (x) => x;
            if (n.name === "y") return (x, y) => y;
            if (n.name === "z") return (x, y, z) => z;
            if (n.name === "pi" || n.name === "π") return () => Math.PI;
            if (n.name === "e") return () => Math.E;
            const v = ask(n.name);
            return v === null || v === undefined ? null : () => v;
        }
        if (n.type === "unary") {
            const a = Compiled.build(n.arg, ask);
            if (!a) return null;
            if (n.op === "-" || n.op === "−") return (x, y, z) => -a(x, y, z);
            if (n.op === "+") return a;
            return null;
        }
        if (n.type === "binary") {
            const a = Compiled.build(n.left, ask), b = Compiled.build(n.right, ask);
            if (!a || !b) return null;
            switch (n.op) {
            case "+": return (x, y, z) => a(x, y, z) + b(x, y, z);
            case "-": case "−": return (x, y, z) => a(x, y, z) - b(x, y, z);
            case "*": case "·": case "×": return (x, y, z) => a(x, y, z) * b(x, y, z);
            case "/": case "÷": case "∕": return (x, y, z) => a(x, y, z) / b(x, y, z);
            case "^": return (x, y, z) => Compiled.power(a(x, y, z), b(x, y, z));
            /* a condition, 1 or 0, for if() and a cases written as one */
            case "<": return (x, y, z) => a(x, y, z) < b(x, y, z) ? 1 : 0;
            case ">": return (x, y, z) => a(x, y, z) > b(x, y, z) ? 1 : 0;
            case "<=": return (x, y, z) => a(x, y, z) <= b(x, y, z) ? 1 : 0;
            case ">=": return (x, y, z) => a(x, y, z) >= b(x, y, z) ? 1 : 0;
            case "!=": return (x, y, z) => a(x, y, z) !== b(x, y, z) ? 1 : 0;
            }
            return null;
        }
        if (n.type === "call" && n.name === "if" && n.args.length === 3) {
            const c = Compiled.build(n.args[0], ask), a = Compiled.build(n.args[1], ask),
                  b = Compiled.build(n.args[2], ask);
            if (!c || !a || !b) return null;
            return (x, y, z) => {
                const v = c(x, y, z);
                return v === null || v !== v ? NaN : v !== 0 ? a(x, y, z) : b(x, y, z);
            };
        }
        /* a function the paper defines, f(x, y) := …, written out with its
         * arguments in place of its parameters */
        if (n.type === "call" && Compiled.functions.has(n.name)) {
            const f = Compiled.functions.get(n.name);
            if (f.params.length !== n.args.length || Compiled.depth > 8)
                return null;
            const bound = new Map();
            f.params.forEach((p, k) => bound.set(p, n.args[k]));
            const put = (m) => {
                if (!m || typeof m !== "object")
                    return m;
                if (m.type === "sym" && bound.has(m.name))
                    return { type: "group", value: bound.get(m.name) };
                const copy = Array.isArray(m) ? [] : {};
                for (const key in m)
                    copy[key] = typeof m[key] === "object" && m[key] !== null ? put(m[key]) : m[key];
                return copy;
            };
            Compiled.depth++;
            try {
                return Compiled.build(put(f.node), ask);
            } finally {
                Compiled.depth--;
            }
        }
        if (n.type === "call") {
            const args = [];
            for (const arg of n.args) {
                const f = Compiled.build(arg, ask);
                if (!f) return null;
                args.push(f);
            }
            return Compiled.call(n.name, args);
        }
        return null;
    }

    /* A real power: a negative base only with an integer exponent, as
     * Qalculate's principal value is complex otherwise. */
    static power(a, b) {
        if (a < 0 && Math.floor(b) !== b)
            return NaN;
        return Math.pow(a, b);
    }

    static call(name, args) {
        const one = Dictionary.Get(Compiled.unary, name);
        if (one && args.length === 1) {
            const a = args[0];
            return (x, y, z) => one(a(x, y, z));
        }
        if (args.length === 2) {
            const a = args[0], b = args[1];
            if (name === "log")
                return (x, y, z) => Math.log(a(x, y, z)) / Math.log(b(x, y, z));
            if (name === "beta")
                return (x, y, z) => Special.betaDouble(a(x, y, z), b(x, y, z));
            if (name === "lambertw")
                return (x, y, z) => Special.lambertwDouble(a(x, y, z), b(x, y, z));
            if (name === "besselj")
                return (x, y, z) => Special.besseljDouble(a(x, y, z), b(x, y, z));
            if (name === "root")
                return (x, y, z) => {
                    const v = a(x, y, z), k = b(x, y, z);
                    if (Math.floor(k) !== k || k <= 0) return NaN;
                    if (v < 0) return k % 2 === 1 ? -Math.pow(-v, 1 / k) : NaN;
                    return Math.pow(v, 1 / k);
                };
        }
        return null;
    }
}

/* One-argument functions, as Qalculate reads them. */
Compiled.unary = {
    sqrt: (v) => Math.sqrt(v),
    cbrt: (v) => Math.cbrt(v),
    exp: (v) => Math.exp(v),
    ln: (v) => Math.log(v),
    log: (v) => Math.log(v),
    log10: (v) => Math.log10(v),
    log2: (v) => Math.log2(v),
    sin: (v) => Math.sin(v),
    cos: (v) => Math.cos(v),
    tan: (v) => Math.tan(v),
    sec: (v) => 1 / Math.cos(v),
    csc: (v) => 1 / Math.sin(v),
    cot: (v) => 1 / Math.tan(v),
    asin: (v) => Math.asin(v),
    acos: (v) => Math.acos(v),
    atan: (v) => Math.atan(v),
    arcsin: (v) => Math.asin(v),
    arccos: (v) => Math.acos(v),
    arctan: (v) => Math.atan(v),
    sinh: (v) => Math.sinh(v),
    cosh: (v) => Math.cosh(v),
    tanh: (v) => Math.tanh(v),
    asinh: (v) => Math.asinh(v),
    acosh: (v) => Math.acosh(v),
    atanh: (v) => Math.atanh(v),
    abs: (v) => Math.abs(v),
    floor: (v) => Math.floor(v),
    ceil: (v) => Math.ceil(v),
    round: (v) => v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5),
    sinc: (v) => v === 0 ? 1 : Math.sin(v) / v,
    gamma: (v) => Special.gammaDouble(v),
    erf: (v) => Special.erfDouble(v),
    erfc: (v) => Special.erfcDouble(v),
    lambertw: (v) => Special.lambertwDouble(v, 0),
    zeta: (v) => Special.zetaDouble(v)
};

/* The paper's functions, name → { params, node, source }, set by each
 * document pass (`Engine.evaluateDocument`); a cases already written as
 * if(). */
Compiled.functions = new Map();
Compiled.depth = 0;

/* In a worker (`Plane.work`), the window's value of each name, and whether
 * a name outside it was asked for; null in the window. */
Compiled.constants = null;
Compiled.unresolved = false;
