/*
 * Numeric -- the value of an expression, with the digits it shows guaranteed.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A double has sixteen digits and a subtraction of two close numbers throws
 * most of them away: `1 - cos(1e-6)` keeps four.  This evaluates a `MathAst`
 * on intervals of the runtime's `BigFloat`: every operation is done twice,
 * rounded down and rounded up, so the exact value is always between the two
 * ends.  When the two ends agree on the digits to show, those digits are
 * right; when they do not, the whole expression is evaluated again with twice
 * the bits, from 128 up to 4096.  A value nobody can pin down at 4096 bits is
 * shown with fewer digits or as `value ± error`, never with a wrong digit.
 *
 * The functions follow `Compiled` (Qalculate's meanings): `log(x)` is the
 * natural logarithm and `log(x, b)` has a base, `round` goes half away from
 * zero, angles are radians, and a value that would be complex
 * (`sqrt(-1)`, `(-8)^(1/3)`, `asin(2)`) is an error here.
 *
 * A value carries its dimensions (`Units.js`): a unit in the source is its
 * exact factor to SI (`ft` is 0.3048 m, not the double nearest it), sums
 * need the same dimensions, `°C` and `°F` follow decision 25, and the result
 * is shown in the unit `to` asks for, or in the unit system's (decision 24),
 * the interval divided by that unit's exact factor.
 *
 * The special functions are `Special`'s (gamma, beta, erf, erfc, Lambert's
 * W, zeta, J_n and Y_n, digamma, Si, Ci, Ei, li, Ai).
 */
"use strict";

export class NumericError extends Error {
    constructor(kind, message) {
        super(message);
        this.kind = kind;
    }
}

/* Thrown inside an evaluation when an operation cannot decide at these bits
 * (a divisor or a square root's argument that may be zero, a condition too
 * close to call); the driver asks again with more bits. */
export class NumericUnsure {
    constructor(why) {
        this.why = why;
    }
}

/* An interval of two BigFloats, lo <= hi, holding the exact value. */
export class Interval {
    constructor(lo, hi) {
        this.lo = lo;
        this.hi = hi;
    }

    static point(x) {
        return new Interval(x, x);
    }

    get exact() {
        return this.lo.Equals(this.hi);
    }

    /* Whether 0 is in it, ends included. */
    get touchesZero() {
        return this.lo.Sign <= 0 && this.hi.Sign >= 0;
    }

    get positive() {
        return this.lo.Sign > 0;
    }

    get negative() {
        return this.hi.Sign < 0;
    }

    /* A whole number, exactly: the one an integer power or a factorial takes. */
    get integer() {
        return this.exact && this.lo.IsFinite && this.lo.Round("Zero").Equals(this.lo);
    }
}

/* An interval and its dimensions (Units' eight exponents); `affine` is the
 * temperature scale ("°C", "°F") of an absolute temperature, whose interval
 * is in K; `shownIn` the unit a `to` asked for. */
export class NumericValue {
    constructor(iv, dims, affine) {
        this.iv = iv;
        this.dims = dims || Units.none();
        this.affine = affine || null;
        this.shownIn = null;
        this.temperature = null;   /* a bare °C or °F, waiting for its number */
        this.im = null;            /* the imaginary part's interval, for a complex value */
    }

    /* A complex value: its real part's interval, its imaginary part's. */
    static complex(re, im, dims) {
        const v = new NumericValue(re, dims);
        v.im = im;
        return v;
    }

    get plain() {
        return !this.affine && this.dims.every((d) => d === 0);
    }
}

/* A matrix (or a vector: one row or one column) of NumericValues. */
export class NumericMatrix {
    constructor(rows) {
        this.rows = rows;
    }

    get shape() {
        return [this.rows.length, this.rows.length ? this.rows[0].length : 0];
    }

    map(f) {
        return new NumericMatrix(this.rows.map((row) => row.map(f)));
    }

    /* its elements, row by row */
    get cells() {
        const out = [];
        for (const row of this.rows)
            for (const cell of row)
                out.push(cell);
        return out;
    }

    get isVector() {
        const [r, c] = this.shape;
        return r === 1 || c === 1;
    }
}

export class Numeric {

    /* Whether a function name is one Numeric evaluates (a skeleton of
     * Special's included: it is a function, the paper's in time). */
    static knows(name) {
        return Dictionary.Has(NumericRun.unary, name) || Dictionary.Has(NumericRun.keepsUnit, name) ||
               Dictionary.Has(NumericRun.matrixCalls, name) ||
               ["matrix", "log", "root", "atan2", "lambertw", "beta", "besselj", "bessely",
                "min", "max", "minimize", "maximize", "linprog"].indexOf(name) >= 0;
    }

    /* The value of `node` (a MathAst) shown with `digits` significant digits.
     * Answers { text, number, ast, unit, dims, lo, hi, si, bits, exact, digits }:
     * `text` is `number` and `unit` as they may be shown -- every digit
     * right -- `lo` and `hi` the interval in that unit, `si` the interval in
     * SI, `digits` how many the number has (fewer than asked when 4096 bits
     * could not settle them) and `exact` whether the value is exactly `lo`.
     * Throws NumericError.
     *
     * `ast` is the same as a MathAst (`Formatter`).
     *
     * options: digits (10); format (a ResultFormat.of setting, or null for
     * the general form); names (Map of a paper name to its source text);
     * system ("SI", "CGS", "US") and prefixes (true for engineering
     * prefixes), the unit a result without `to` is shown in. */
    /* `fn(run)`'s interval at `bits`, its centre as a double; NaN for an
     * error (a special function's double, from its interval version). */
    static runDouble(bits, fn) {
        try {
            const run = new NumericRun(bits, {});
            const iv = fn(run);
            return iv.lo.Add(iv.hi, bits).Div(2, bits).ToNumber();
        } catch (error) {
            return NaN;
        }
    }

    /* A value's centre in SI, as a double, from one run, with no digit
     * promised: a comparison's number (a difference that may be zero,
     * whose digits evaluate could never spell).  NaN for what Numeric does
     * not read, a matrix or a complex value. */
    static approximate(node, options) {
        try {
            const run = new NumericRun(2 * Numeric.startBits, options || {});
            const value = run.value(node, false);
            if (!(value instanceof NumericValue) || value.im || value.temperature)
                return NaN;
            return value.iv.lo.Add(value.iv.hi, run.bits).Div(2, run.bits).ToNumber();
        } catch (error) {
            return NaN;
        }
    }

    /* A complex value as two doubles, `{ re, im }`, or null when it is no
     * number (a unit, a matrix, a name with no value). */
    static approximateComplex(node, options) {
        try {
            const run = new NumericRun(2 * Numeric.startBits, options || {});
            const value = run.value(node, false);
            if (!(value instanceof NumericValue) || !value.plain)
                return null;
            const mid = (iv) => iv.lo.Add(iv.hi, run.bits).Div(2, run.bits).ToNumber();
            const out = { re: mid(value.iv), im: value.im ? mid(value.im) : 0 };
            return Number.isFinite(out.re) && Number.isFinite(out.im) ? out : null;
        } catch (error) {
            return null;
        }
    }

    /* A column the paper writes -- a range, a vector, a formula over ranges,
     * a vector defined by its elements -- as plain numbers in SI, null for
     * a value that is not real: a plot's points. */
    static column(node, options) {
        const run = new NumericRun(Numeric.startBits, options || {});
        const v = run.top(node);
        if (!(v instanceof NumericMatrix) || !v.isVector)
            throw new NumericError("unsupported", Locale.Text("a plot's points are two columns of values"));
        return v.cells.map((c) => {
            if (c.im)
                return null;
            const lo = c.iv.lo.ToNumber(), hi = c.iv.hi.ToNumber();
            const mid = (lo + hi) / 2;
            return Number.isFinite(mid) ? mid : null;
        });
    }

    /* A matrix literal of thousands of plain numbers -- a table's vector --
     * answers the same however often the pass asks: its answer is kept on
     * its tree (`MathAst.parse` keeps the tree of a source that long). */
    static dataLiteral(node) {
        if (!node || node.type !== "matrix" || !Array.isArray(node.rows))
            return false;
        if (node._data === undefined) {
            let cells = 0;
            for (const row of node.rows)
                cells += row.length;
            /* a number, or a signed one */
            const plain = (c) => c && (c.type === "num" ||
                                       (c.type === "unary" && (c.op === "-" || c.op === "+") &&
                                        c.arg && c.arg.type === "num"));
            node._data = cells >= 2000 && node.rows.every((row) => row.every(plain));
        }
        return node._data;
    }

    static evaluate(node, options) {
        options = options || {};
        if (Numeric.dataLiteral(node)) {
            const key = [options.digits || 10, options.format || "", options.quadrature ? 1 : 0,
                         options.unit || "", options.to || ""].join("|");
            const kept = node._answers || (node._answers = new Map());
            if (kept.has(key))
                return kept.get(key);
            const answer = Numeric.evaluateNow(node, options);
            kept.set(key, answer);
            return answer;
        }
        return Numeric.evaluateNow(node, options);
    }

    static evaluateNow(node, options) {
        options = options || {};
        const digits = options.digits || 10;
        let bits = Numeric.startBits;
        for (;;) {
            const last = bits >= Numeric.maxBits;
            let shown = null, value = null, display = null;
            try {
                const run = new NumericRun(bits, options);
                value = run.top(node);
                if (value instanceof NumericMatrix) {
                    const answer = Numeric.matrixAnswer(run, value, options, digits, last, bits);
                    if (answer)
                        return answer;
                    if (last)
                        throw new NumericError("precision", Locale.Text("a matrix's digits"));
                    bits *= 2;
                    continue;
                }
                if (value.temperature)
                    throw new NumericError("affine", Locale.Text("{0} stands after a number", value.temperature.text));
                if (value.im) {
                    const answer = Numeric.complexAnswer(run, value, options, digits, last, bits);
                    if (answer)
                        return answer;
                    if (last)
                        throw new NumericError("precision", Locale.Text("a complex value's digits"));
                    bits *= 2;
                    continue;
                }
                display = run.display(value, options, Numeric.keptUnits(node, options));
                shown = Formatter.spell(display.iv, { digits: digits, unit: display.unit,
                                                      format: options.format || null }, last);
            } catch (error) {
                if (error instanceof UnitError)
                    throw new NumericError(error.kind, error.message);
                if (!(error instanceof NumericUnsure))
                    throw error;
                if (last)
                    throw new NumericError("precision", error.why);
            }
            if (shown)
                return { text: shown.text, number: shown.number, ast: shown.ast,
                         unit: display.unit, dims: value.dims,
                         lo: display.iv.lo, hi: display.iv.hi, si: value.iv,
                         bits: bits, exact: display.iv.exact, digits: shown.digits,
                         approximate: !Numeric.couldBe(shown.number, display.iv) };
            bits *= 2;
        }
    }
}

/* A definite integral of a real function of one variable, on Numeric's
 * intervals, every digit it gives right.  The interval [a, b] is cut into
 * pieces; on a piece [c − r, c + r] the function is its Taylor polynomial
 * at c to order N − 1, worked out by automatic differentiation on
 * intervals (`taylor`), and the Lagrange remainder f^(N)(ξ)/N! (x − c)^N,
 * whose coefficient is the order-N coefficient of the series over the
 * whole piece: so ∫ f = Σ_k even a_k 2 r^(k+1)/(k+1) ± |a_N(X)| 2 r^(N+1)
 * /(N+1).  A piece too wide for its share of the tolerance, or one the
 * series cannot bound (a pole, a point off the domain inside it), is cut
 * in two; one still unbounded past `maxDepth` halvings is an error.  The
 * limits are finite and the integrand and the limits plain numbers. */
class NumericQuadrature {

    static integrate(r, body, variable, lo, hi) {
        if (!variable || variable.type !== "sym")
            throw new NumericError("unsupported", Locale.Text("an integral's variable is a name"));
        const x = variable.name;
        const limit = (node) => {
            if (node && node.type === "sym" && (node.name === "infinity" || node.name === "∞"))
                throw new NumericError("unsupported", Locale.Text("an integral to infinity, numerically"));
            return r.plainArgument(r.value(node, false), "an integral's limit");
        };
        let a = limit(lo), b = limit(hi);
        const q = new NumericQuadrature(r, body, x);
        const mid = (iv) => iv.lo.Add(iv.hi, r.bits).Div(2, r.bits).ToNumber();
        let sign = 1;
        if (mid(b) < mid(a)) {
            [a, b] = [b, a];
            sign = -1;
        }
        const length = mid(b) - mid(a);
        if (!(length > 0))
            return r.exact(0);
        /* the tolerance: a little past the digits asked, tighter at each
         * doubling of the bits Numeric.evaluate makes when they did not
         * settle, relative to ∫|f| as the first pieces see it */
        const extra = Math.max(0, Math.log2(r.bits / 128));
        const relative = Math.pow(10, -(r.digits + 3)) * Math.pow(2, -16 * extra);
        /* first pieces at uneven places, so a centre is not a point such as
         * 0 where a removable singularity sits */
        const cuts = [0, 0.3090169943749474, 0.6909830056250525, 1];
        const pieces = [];
        for (let i = 0; i + 1 < cuts.length; i++) {
            const at = (t) => t === 0 ? a : t === 1 ? b
                : r.add(a, r.mul(r.sub(b, a), r.exact(t)));
            pieces.push({ lo: at(cuts[i]), hi: at(cuts[i + 1]), depth: 0 });
        }
        let scale = 0;
        for (const p of pieces) {
            try {
                const c = r.div(r.add(p.lo, p.hi), r.exact(2));
                const f0 = q.series(c, 1)[0];
                scale += Math.abs(mid(f0)) * (mid(p.hi) - mid(p.lo));
            } catch (error) {
                /* a centre off the domain: no scale from it */
            }
        }
        if (!(scale > 0))
            scale = length;
        const tolerance = relative * scale;
        let total = r.exact(0);
        let count = 0;
        while (pieces.length) {
            const p = pieces.pop();
            if (++count > NumericQuadrature.maxPieces)
                throw new NumericError("unsupported", Locale.Text("the integral needs too many pieces"));
            const share = tolerance * (mid(p.hi) - mid(p.lo)) / length;
            let piece = null;
            try {
                piece = q.piece(p.lo, p.hi);
            } catch (error) {
                if (error instanceof NumericError && error.kind === "domain" &&
                    p.depth > NumericQuadrature.maxDepth / 2)
                    throw error;
                piece = null;
            }
            if (piece && piece.hi.Sub(piece.lo, 64, "Up").ToNumber() <= share) {
                total = r.add(total, piece);
                continue;
            }
            if (p.depth >= NumericQuadrature.maxDepth)
            {
                const near = mid(p.lo);
                throw new NumericError("unsupported", Locale.Text("the integrand is not bounded near {0} = {1}", x, (Math.abs(near) < 1e-9 * length ? "0"
                                                : String(Number(near.toPrecision(6))))));
            }
            const m = r.div(r.add(p.lo, p.hi), r.exact(2));
            pieces.push({ lo: p.lo, hi: m, depth: p.depth + 1 });
            pieces.push({ lo: m, hi: p.hi, depth: p.depth + 1 });
        }
        return sign < 0 ? r.neg(total) : total;
    }

    constructor(r, body, variable) {
        this.r = r;
        this.body = body;
        this.variable = variable;
        this.order = NumericQuadrature.order;
        this.constants = new Map();
    }

    /* ∫ over [lo, hi] as an interval, or null-like failure by throwing. */
    piece(lo, hi) {
        const r = this.r, N = this.order;
        const c = r.div(r.add(lo, hi), r.exact(2));
        const half = r.div(r.sub(hi, lo), r.exact(2));
        const at = this.series(c, N);
        const X = new Interval(lo.lo, hi.hi);
        const over = this.series(X, N + 1);
        let sum = r.exact(0);
        let power = half;                                  /* r^(k+1) */
        const h2 = r.mul(half, half);
        for (let k = 0; k < N; k += 2) {
            sum = r.add(sum, r.div(r.mul(r.mul(r.exact(2), at[k]), power), r.exact(k + 1)));
            power = r.mul(power, h2);
        }
        /* the remainder: |a_N(X)| ∫ |t|^N = |a_N(X)| 2 r^(N+1) / (N+1) */
        let rest = r.mul(half, r.exact(1));
        for (let k = 0; k < N; k++)
            rest = r.mul(rest, half);
        const bound = r.div(r.mul(r.mul(r.exact(2), r.abs(over[N])), rest), r.exact(N + 1)).hi;
        return new Interval(sum.lo.Sub(bound, r.bits, "Down"), sum.hi.Add(bound, r.bits, "Up"));
    }

    /* The Taylor coefficients of the body at x0 (a point or an interval),
     * orders 0 to count − 1. */
    series(x0, count) {
        this.count = count;
        const v = [x0, this.r.exact(1)];
        while (v.length < count)
            v.push(this.r.exact(0));
        this.x = v.slice(0, count);
        return this.node(this.body, 0);
    }

    zero(iv) {
        return iv.exact && iv.lo.Sign === 0;
    }

    constant(c) {
        const out = [c];
        for (let k = 1; k < this.count; k++)
            out.push(this.r.exact(0));
        return out;
    }

    has(n) {
        if (!n || typeof n !== "object")
            return false;
        if (n.type === "sym" && n.name === this.variable)
            return true;
        if (n.type === "call" && Compiled.functions.has(n.name))
            return true;
        for (const key in n) {
            const v = n[key];
            if (Array.isArray(v) ? v.some((m) => this.has(m)) : typeof v === "object" && this.has(v))
                return true;
        }
        return false;
    }

    /* A part without the variable: Numeric's value, once. */
    value(n) {
        const key = JSON.stringify(n);
        if (!this.constants.has(key)) {
            const v = this.r.value(n, false);
            if (v instanceof NumericMatrix || v.im)
                throw new NumericError("unsupported", Locale.Text("an integrand that is not a real number"));
            this.constants.set(key, this.r.plainArgument(v, "an integrand"));
        }
        return this.constants.get(key);
    }

    node(n, depth) {
        const r = this.r;
        if (!this.has(n))
            return this.constant(this.value(n));
        switch (n.type) {
        case "sym":
            return this.x.slice();
        case "group":
            return this.node(n.value, depth);
        case "unary":
            if (n.op === "-" || n.op === "−")
                return this.node(n.arg, depth).map((c) => r.neg(c));
            if (n.op === "+")
                return this.node(n.arg, depth);
            break;
        case "binary": {
            const op = n.op;
            if (op === "+" || op === "-" || op === "−") {
                const a = this.node(n.left, depth), b = this.node(n.right, depth);
                return a.map((c, k) => op === "+" ? r.add(c, b[k]) : r.sub(c, b[k]));
            }
            if (op === "*" || op === "·" || op === "⋅" || op === "×")
                return this.mul(this.node(n.left, depth), this.node(n.right, depth));
            if (op === "/" || op === "÷" || op === "∕")
                return this.div(this.node(n.left, depth), this.node(n.right, depth));
            if (op === "^")
                return this.power(n.left, n.right, depth);
            break;
        }
        case "call":
            return this.call(n, depth);
        }
        throw new NumericError("unsupported", Locale.Text("an integrand the quadrature does not read"));
    }

    power(base, exponent, depth) {
        const r = this.r;
        if (!this.has(exponent)) {
            const p = this.value(exponent);
            const a = this.node(base, depth);
            if (p.integer) {
                const n = p.lo.ToNumber();
                let out = this.constant(r.exact(1)), sq = a, m = Math.abs(n);
                while (m > 0) {
                    if (m & 1)
                        out = this.mul(out, sq);
                    m >>= 1;
                    if (m)
                        sq = this.mul(sq, sq);
                }
                return n < 0 ? this.div(this.constant(r.exact(1)), out) : out;
            }
            return this.pow(a, p);
        }
        /* b^e = e^(e ln b) */
        return this.exp(this.mul(this.node(exponent, depth), this.log(this.node(base, depth))));
    }

    call(n, depth) {
        const r = this.r, name = n.name, args = n.args || [];
        if (Compiled.functions.has(name)) {
            const def = Compiled.functions.get(name);
            if (def.params.length !== args.length || depth > 16)
                throw new NumericError("unsupported", Locale.Text("the integrand's {0}", name));
            const bound = new Map();
            def.params.forEach((p, k) => bound.set(p, args[k]));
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
            return this.node(put(def.node), depth + 1);
        }
        if (name === "root" && args.length === 2 && !this.has(args[1]))
            return this.pow(this.node(args[0], depth),
                            r.div(r.exact(1), this.value(args[1])));
        if (name === "log" && args.length === 2 && !this.has(args[1]))
            return this.log(this.node(args[0], depth)).map((c) => r.div(c, r.log(this.value(args[1]))));
        if (args.length !== 1)
            throw new NumericError("unsupported", Locale.Text("the integrand's {0}", name));
        const a = this.node(args[0], depth);
        switch (name) {
        case "exp": return this.exp(a);
        case "ln": case "log": return this.log(a);
        case "log10": return this.log(a).map((c) => r.div(c, r.log(r.exact(10))));
        case "log2": return this.log(a).map((c) => r.div(c, r.log(r.exact(2))));
        case "sqrt": return this.pow(a, r.div(r.exact(1), r.exact(2)));
        case "cbrt":
            if (a[0].hi.Sign < 0)
                return this.pow(a.map((c) => r.neg(c)), r.div(r.exact(1), r.exact(3))).map((c) => r.neg(c));
            return this.pow(a, r.div(r.exact(1), r.exact(3)));
        case "sin": return this.sincos(a)[0];
        case "cos": return this.sincos(a)[1];
        case "tan": { const [s, c] = this.sincos(a); return this.div(s, c); }
        case "cot": { const [s, c] = this.sincos(a); return this.div(c, s); }
        case "sec": return this.div(this.constant(r.exact(1)), this.sincos(a)[1]);
        case "csc": return this.div(this.constant(r.exact(1)), this.sincos(a)[0]);
        case "sinh": case "cosh": case "tanh": {
            const e = this.exp(a), f = this.exp(a.map((c) => r.neg(c)));
            const s = e.map((c, k) => r.div(r.sub(c, f[k]), r.exact(2)));
            const ch = e.map((c, k) => r.div(r.add(c, f[k]), r.exact(2)));
            return name === "sinh" ? s : name === "cosh" ? ch : this.div(s, ch);
        }
        case "atan": case "arctan": {
            const one = this.constant(r.exact(1));
            const d = this.div(this.derivative(a), this.add(one, this.mul(a, a)));
            return this.antiderivative(d, r.increasing(a[0], "Atan"));
        }
        case "asin": case "arcsin": case "acos": case "arccos": {
            const one = this.constant(r.exact(1));
            const root = this.pow(this.sub(one, this.mul(a, a)), r.div(r.exact(1), r.exact(2)));
            let d = this.div(this.derivative(a), root);
            const asin = name === "asin" || name === "arcsin";
            if (!asin)
                d = d.map((c) => r.neg(c));
            return this.antiderivative(d, r.inverseTrig(a[0], asin ? "Asin" : "Acos"));
        }
        case "abs":
            if (a[0].lo.Sign > 0)
                return a;
            if (a[0].hi.Sign < 0)
                return a.map((c) => r.neg(c));
            throw new NumericUnsure(Locale.Text("an absolute value across 0"));
        }
        throw new NumericError("unsupported", Locale.Text("the quadrature has no series for {0}", name));
    }

    add(a, b) {
        return a.map((c, k) => this.r.add(c, b[k]));
    }

    sub(a, b) {
        return a.map((c, k) => this.r.sub(c, b[k]));
    }

    mul(a, b) {
        const r = this.r, n = Math.min(a.length, b.length), out = [];
        for (let k = 0; k < n; k++) {
            let s = r.exact(0);
            for (let j = 0; j <= k; j++)
                if (!this.zero(a[j]) && !this.zero(b[k - j]))
                    s = r.add(s, r.mul(a[j], b[k - j]));
            out.push(s);
        }
        return out;
    }

    div(a, b) {
        const r = this.r, n = Math.min(a.length, b.length), out = [];
        if (b[0].lo.Sign <= 0 && b[0].hi.Sign >= 0)
            throw new NumericUnsure(Locale.Text("a division by a value that may be 0"));
        for (let k = 0; k < n; k++) {
            let s = a[k];
            for (let j = 1; j <= k; j++)
                if (!this.zero(b[j]))
                    s = r.sub(s, r.mul(b[j], out[k - j]));
            out.push(r.div(s, b[0]));
        }
        return out;
    }

    exp(a) {
        const r = this.r, out = [r.increasing(a[0], "Exp")];
        for (let k = 1; k < a.length; k++) {
            let s = r.exact(0);
            for (let j = 1; j <= k; j++)
                if (!this.zero(a[j]))
                    s = r.add(s, r.mul(r.mul(r.exact(j), a[j]), out[k - j]));
            out.push(r.div(s, r.exact(k)));
        }
        return out;
    }

    log(a) {
        const r = this.r;
        if (a[0].hi.Sign <= 0)
            throw new NumericError("domain", Locale.Text("the integrand's logarithm of a number not above 0"));
        const out = [r.log(a[0])];
        for (let k = 1; k < a.length; k++) {
            let s = r.exact(0);
            for (let j = 1; j < k; j++)
                if (!this.zero(a[k - j]))
                    s = r.add(s, r.mul(r.mul(r.exact(j), out[j]), a[k - j]));
            out.push(r.div(r.sub(a[k], r.div(s, r.exact(k))), a[0]));
        }
        return out;
    }

    /* a^p, p a number that is not whole, a above 0 */
    pow(a, p) {
        const r = this.r;
        if (a[0].hi.Sign <= 0)
            throw new NumericError("domain", Locale.Text("the integrand's power of a number not above 0"));
        if (a[0].lo.Sign <= 0)
            throw new NumericUnsure(Locale.Text("a power of a value that may be 0"));
        const out = [r.increasing(r.mul(p, r.log(a[0])), "Exp")];
        const p1 = r.add(p, r.exact(1));
        for (let k = 1; k < a.length; k++) {
            let s = r.exact(0);
            for (let j = 1; j <= k; j++)
                if (!this.zero(a[j]))
                    s = r.add(s, r.mul(r.mul(r.sub(r.mul(p1, r.exact(j)), r.exact(k)), a[j]), out[k - j]));
            out.push(r.div(s, r.mul(r.exact(k), a[0])));
        }
        return out;
    }

    sincos(a) {
        const r = this.r;
        const s = [r.trig(a[0], "Sin", 0.5)], c = [r.trig(a[0], "Cos", 0)];
        for (let k = 1; k < a.length; k++) {
            let ss = r.exact(0), cc = r.exact(0);
            for (let j = 1; j <= k; j++) {
                if (this.zero(a[j]))
                    continue;
                const ja = r.mul(r.exact(j), a[j]);
                ss = r.add(ss, r.mul(ja, c[k - j]));
                cc = r.add(cc, r.mul(ja, s[k - j]));
            }
            s.push(r.div(ss, r.exact(k)));
            c.push(r.neg(r.div(cc, r.exact(k))));
        }
        return [s, c];
    }

    /* the series of a' (one order shorter) */
    derivative(a) {
        const out = [];
        for (let k = 0; k + 1 < a.length; k++)
            out.push(this.r.mul(this.r.exact(k + 1), a[k + 1]));
        out.push(this.r.exact(0));
        return out;
    }

    /* the series whose derivative is d, with f(x0) = f0 */
    antiderivative(d, f0) {
        const out = [f0];
        for (let k = 1; k < d.length; k++)
            out.push(this.r.div(d[k - 1], this.r.exact(k)));
        return out;
    }
}

/* The order of the Taylor polynomials, how many halvings a piece may take,
 * and how many pieces an integral may have. */
NumericQuadrature.order = 16;
NumericQuadrature.maxDepth = 40;
NumericQuadrature.maxPieces = 3000;

/* A complex value's answer, `a + bi` (Qalculate's and Mathcad's spelling),
 * each part with its digits right, or null to ask for more bits.  A part
 * below 10^-10 of the other is left out, as Mathcad's complex threshold
 * does (the answer is then ≈); an exactly zero part is not written. */
Numeric.complexAnswer = function (run, value, options, digits, last, bits) {
    const spelled = Numeric.complexSpelled(run, value, options, digits, last);
    if (!spelled)
        return null;
    return { text: spelled.text, number: spelled.text, unit: spelled.unit, dims: value.dims,
             complex: true, ast: spelled.ast, bits: bits, exact: spelled.exact,
             digits: digits, approximate: spelled.approximate };
};

Numeric.complexThreshold = 10;

Numeric.complexSpelled = function (run, value, options, digits, last) {
    const re = run.display(new NumericValue(value.iv, value.dims.slice()), options);
    const im = run.display(new NumericValue(value.im, value.dims.slice()), options);
    if (re.unit !== im.unit)
        throw new NumericError("unsupported", Locale.Text("a complex value in two units"));
    const zero = (iv) => iv.exact && iv.lo.Sign === 0;
    /* the threshold: a part this much smaller than the other is noise */
    const small = (a, b) => {
        if (zero(b.iv) || b.iv.touchesZero)
            return false;
        const bound = NumericRun.most([a.iv.lo.Abs(), a.iv.hi.Abs()]);
        const other = NumericRun.least([b.iv.lo.Abs(), b.iv.hi.Abs()]);
        return bound.Mul(new BigFloat(10, run.bits).Pow(Numeric.complexThreshold, run.bits),
                         run.bits, "Up").Compare(other) < 0;
    };
    let dropRe = zero(re.iv), dropIm = zero(im.iv), approximate = false;
    if (!dropIm && small(im, re)) {
        dropIm = true;
        approximate = true;
    } else if (!dropRe && small(re, im)) {
        dropRe = true;
        approximate = true;
    }
    const spell = (d) => Formatter.spell(d.iv, { digits: digits, unit: "",
                                                  format: options.format || null }, last);
    let a = dropRe ? null : spell(re), b = dropIm ? null : spell(im);
    if ((!dropRe && !a) || (!dropIm && !b))
        return null;
    /* a part the zero rule wrote as 0 is not written: e^(iπ) + 1 is 0 */
    if (a && b && b.number === "0")
        b = null;
    if (a && b && a.number === "0")
        a = null;
    if (a && !Numeric.couldBe(a.number, re.iv))
        approximate = true;
    if (b && !Numeric.couldBe(b.number, im.iv))
        approximate = true;
    const unit = re.unit;
    const i = { type: "sym", name: "i" };
    let text, ast;
    if (!b) {
        text = a.text;
        ast = a.ast;
    } else {
        /* the imaginary part's size, and its sign written between the parts */
        const negative = b.text[0] === "−" || b.text[0] === "-";
        const size = negative ? b.text.slice(1) : b.text;
        const sizeAst = negative && b.ast.type === "unary" ? b.ast.arg : b.ast;
        const one = size === "1";
        const imText = (one ? "" : size) + "i";
        const imAst = one ? i : { type: "binary", op: "*", left: sizeAst, right: i, implicit: true };
        if (!a) {
            text = (negative ? "−" : "") + imText;
            ast = negative ? { type: "unary", op: "-", arg: imAst } : imAst;
        } else {
            text = a.text + (negative ? " − " : " + ") + imText;
            ast = { type: "binary", op: negative ? "-" : "+", left: a.ast, right: imAst };
        }
    }
    if (unit) {
        text = (b && a ? "(" + text + ")" : text) + Formatter.unitText(unit);
        ast = { type: "binary", op: "*", implicit: true,
                left: b && a ? { type: "group", value: ast } : ast,
                right: Formatter.tree("1", unit).right };
    }
    return { text: text, ast: ast, unit: unit, approximate: approximate,
             exact: (!a || re.iv.exact) && (!b || im.iv.exact) };
};

/* A matrix's answer: each element written as a scalar result is, in
 * Qalculate's spelling (`[0.5  0; 0  0.25]`), or null to ask for more
 * bits. */
Numeric.matrixAnswer = function (run, matrix, options, digits, last, bits) {
    let approximate = false, exact = true;
    const cells = [];
    for (const row of matrix.rows) {
        const line = [];
        for (const cell of row) {
            if (cell.im) {
                const z = Numeric.complexSpelled(run, cell, options, digits, last);
                if (!z)
                    return null;
                if (z.approximate)
                    approximate = true;
                if (!z.exact)
                    exact = false;
                line.push({ text: z.text, ast: z.ast, number: z.text });
                continue;
            }
            const display = run.display(cell, options);
            const shown = Formatter.spell(display.iv, { digits: digits, unit: display.unit,
                                                        format: options.format || null }, last);
            if (!shown)
                return null;
            if (!Numeric.couldBe(shown.number, display.iv))
                approximate = true;
            if (!display.iv.exact)
                exact = false;
            line.push(shown);
        }
        cells.push(line);
    }
    /* Qalculate's spelling: two spaces between elements, a quantity in
     * parentheses */
    const cellText = (c) => c.text.indexOf(" ") >= 0 ? "(" + c.text + ")" : c.text;
    const text = "[" + cells.map((line) => line.map(cellText).join("  ")).join("; ") + "]";
    /* a long column -- a range's table -- is drawn as its first rows, a
     * row of ⋮ and its last, as an output table is; the text keeps all */
    let shownRows = cells.map((line) => line.map((c) => c.ast));
    if (shownRows.length > Numeric.shownRows + 4)
        shownRows = shownRows.slice(0, Numeric.shownRows)
            .concat([shownRows[0].map(() => ({ type: "sym", name: "⋮" }))])
            .concat([shownRows[shownRows.length - 1]]);
    return { text: text, number: text, unit: "", dims: null, matrix: true,
             ast: { type: "matrix", rows: shownRows },
             bits: bits, exact: exact, digits: digits, approximate: approximate };
};

/* Whether the written number could be the value itself -- it lies inside
 * the interval -- so it is not marked ≈: `0.1 + 0.2` shows 0.3, `1/3` shows
 * ≈ 0.3333333333.  `value±error` and an infinity are approximate. */
Numeric.couldBe = function (number, iv) {
    if (number.indexOf("±") >= 0 || number.indexOf("∞") >= 0)
        return false;
    let text = number.split("−").join("-").split("×10^").join("e").split("E").join("e");
    const bits = Math.max(iv.lo.Bits, iv.hi.Bits) + 64;
    let below, above;
    try {
        below = new BigFloat(text, bits, "Down");
        above = new BigFloat(text, bits, "Up");
    } catch (error) {
        return false;
    }
    return iv.lo.Compare(above) <= 0 && below.Compare(iv.hi) <= 0;
};

/* `Numeric.compile(node, variables, options)`: the expression as a
 * function of numbers, for the solvers -- a Newton residual, an ODE slope,
 * an event -- which ask for it thousands of times.  It is read and its
 * dimensions checked once; the function then does a double's arithmetic, in
 * SI, with Compiled's meanings for the functions.  Answers { fn, dims }:
 * `fn(values)` takes one number per variable, in the variable's own unit,
 * and answers the value in SI (NaN outside a function's domain); `dims` are
 * the value's.  Throws NumericError when the expression mixes dimensions or
 * has something this does not read (the caller keeps its other path).
 *
 * variables: names, or { name, unit } with the unit its value comes in.
 * options.constant(name): a name of the paper, as a plain number or
 * { value, dims } in SI, or null when it is not one. */
Numeric.compile = function (node, variables, options) {
    try {
        return new NumericCompiler(variables || [], options || {}).compile(node);
    } catch (error) {
        if (error instanceof UnitError)
            throw new NumericError(error.kind, error.message);
        throw error;
    }
};

/* A plot's closure for what `Compiled.of` does not read (a unit inside it,
 * a postfix %, a factorial): (a, b, c) → a number or null, its arguments the
 * `names` in order, null where the value is not a finite number.  Null for
 * a value with a unit -- a plot draws numbers -- or when it does not compile.
 * `constant` answers a paper's name, as `Compiled.paperConstant`. */
Numeric.plotClosure = function (source, names, constant) {
    let out;
    try {
        out = Numeric.compile(MathAst.parse(String(source)), names,
                              { constant: constant || Compiled.paperConstant });
    } catch (error) {
        return null;
    }
    if (out.affine || !out.dims.every((d) => d === 0))
        return null;
    const fn = out.fn;
    return (a, b, c) => {
        const v = fn([a, b, c]);
        return typeof v === "number" && Number.isFinite(v) ? v : null;
    };
};

/* The parsed texts of units' factors and the paper's names, kept across
 * evaluations; a long session's many texts start it again. */
/* The units a result keeps when the source writes one that asks to be kept
 * (UnitCatalog's `k`): Gy, Sv, Bq, kat, lm, lx, a curie's Bq.  A name the
 * paper defines is not a unit. */
Numeric.keptUnits = function (node, options) {
    const out = [];
    const names = options && options.names;
    const walk = (n) => {
        if (!n || typeof n !== "object")
            return;
        if (Array.isArray(n)) {
            n.forEach(walk);
            return;
        }
        if (n.type === "sym" && !(names && names.has(n.name))) {
            const unit = Units.symbol(n.name);
            if (unit && unit.kept && out.indexOf(unit.kept) < 0)
                out.push(unit.kept);
        }
        for (const key in n)
            if (n[key] && typeof n[key] === "object")
                walk(n[key]);
    };
    walk(node);
    return out;
};

Numeric.parsedCache = function () {
    if (!Numeric.parsed || Numeric.parsed.size > 4096)
        Numeric.parsed = new Map();
    return Numeric.parsed;
};

Numeric.startBits = 128;
/* the most values a range may have */
Numeric.rangeLimit = 10000;
/* the call a vector defined by its elements is written as (Engine) */
Numeric.elementsCall = "paperelements";
/* the rows a long column draws before its ⋮ and its last row */
Numeric.shownRows = 12;
Numeric.maxBits = 4096;

/* One evaluation at a number of bits. */
class NumericRun {
    constructor(bits, options) {
        this.bits = bits;
        this.names = options.names || null;
        /* a definite integral is worked out numerically (NumericQuadrature)
         * only when asked: GiAC's closed form comes first */
        this.quadrature = !!options.quadrature;
        this.digits = options.digits || 10;
    }

    /* ----------------------------------------------------------- the tree */

    /* `unit` says the node stands where a unit is written -- after a number
     * (`3 h`) or a quantity (`3 km/h`) -- which is where a single letter
     * outside SI (`h`, `d`, `t`) is a unit rather than a name, as in
     * `Engine.symbolSource`. */
    value(n, unit) {
        if (!n)
            throw new NumericError("syntax", Locale.Text("an empty expression"));
        switch (n.type) {
        case "num":
            return new NumericValue(this.literal(n.text));
        case "group":
            return this.value(n.value, false);
        case "eval":
            return this.value(n.value, unit);
        case "sym":
        case "unit":
            return this.symbol(n.name, unit);
        case "matrix":
            return new NumericMatrix(n.rows.map((row) => row.map((cell) => {
                const v = this.value(cell, false);
                if (v instanceof NumericMatrix)
                    throw new NumericError("unsupported", Locale.Text("a matrix inside a matrix"));
                this.notTemperature(v);
                return v;
            })));
        case "unary": {
            const a = this.value(n.arg, false);
            if (n.op === "+")
                return a;
            if (a instanceof NumericMatrix && (n.op === "-" || n.op === "−"))
                return a.map((v) => {
                    Units.plain(v);
                    return new NumericValue(this.neg(v.iv), v.dims.slice());
                });
            if (n.op === "-" || n.op === "−") {
                this.notTemperature(a);
                Units.plain(a);
                if (a.im)
                    return this.made(this.neg(a.iv), this.neg(a.im), a.dims.slice());
                return new NumericValue(this.neg(a.iv), a.dims.slice());
            }
            break;
        }
        case "binary":
            return this.binary(n, unit);
        case "postfix":
            return this.postfix(n);
        case "call":
            return this.call(n);
        case "convert":
            return this.convert(n);
        case "index":
            return this.element(n);
        case "range":
            return this.current && this.current.has(n) ? this.current.get(n)
                                                         : this.rangeValues(n);
        }
        throw new NumericError("unsupported", Locale.Text("the numeric evaluator does not read {0} yet", n.type));
    }

    /* ------------------------------------------------------------ ranges
     *
     * A range is a column of values: `1..5`, `0, 0.25..1`.  A formula that
     * uses one -- by name or written in it -- is worked out once per value
     * and its answers are the column (a row of answers per value is a
     * table); a definition that does is a range of its own (y := x^2).
     * Several ranges in one formula run together, value k with value k.
     * Inside an index (x[3]) and in the argument of a function of vectors
     * (mean(x^2), dimension(x), max(x)) the range is the whole column. */

    /* The values from first to last: the step 1 (or −1, counting down) or
     * second − first. */
    rangeValues(n) {
        const parts = n.args.map((a) => this.value(a, false));
        if (parts.some((p) => p instanceof NumericMatrix || p.im || p.affine))
            throw new NumericError("domain", Locale.Text("a range runs over real numbers"));
        const first = parts[0], last = parts[parts.length - 1];
        if (!parts.every((p) => Units.sameDims(p.dims, first.dims)))
            throw new UnitError("mismatch", Locale.Text("the values of a range have different units"));
        let step;
        if (parts.length === 3)
            step = this.sub(parts[1].iv, first.iv);
        else {
            const down = last.iv.hi.Sub(first.iv.lo, this.bits, "Up").Sign < 0;
            if (!first.dims.every((d) => d === 0))
                throw new NumericError("domain", Locale.Text("a range with units writes its step: a, b..c"));
            step = this.exact(down ? -1 : 1);
        }
        const stepNumber = step.lo.ToNumber();
        const span = this.sub(last.iv, first.iv).lo.ToNumber();
        if (!(Math.abs(stepNumber) > 0))
            throw new NumericError("domain", Locale.Text("a range's step is 0"));
        const q = span / stepNumber;
        if (q < -1e-9)
            throw new NumericError("domain", Locale.Text("a range's step goes away from its end"));
        const count = Math.floor(q + 1e-9 * Math.max(1, Math.abs(q))) + 1;
        if (count > Numeric.rangeLimit)
            throw new NumericError("domain", Locale.Text("a range of more than {0} values", Numeric.rangeLimit));
        const rows = [];
        for (let k = 0; k < count; k++)
            rows.push([new NumericValue(this.add(first.iv, this.mul(this.exact(k), step)),
                                        first.dims.slice())]);
        return new NumericMatrix(rows);
    }

    /* Whether a name the paper defines is a range or worked out from one. */
    isRanged(name) {
        if (!this.names || !this.names.has(name))
            return false;
        const known = this.rangedMemo || (this.rangedMemo = new Map());
        if (known.has(name))
            return known.get(name) === true;
        known.set(name, false);
        const cache = Numeric.parsedCache();
        const source = this.names.get(name);
        let node = null;
        try {
            if (!cache.has(source))
                cache.set(source, MathAst.parse(source));
            node = cache.get(source);
        } catch (error) {
            return false;
        }
        const ranged = !!node && (node.type === "range" || NumericRun.isElements(node) ||
                                  this.rangedItems(node).length > 0);
        known.set(name, ranged);
        return ranged;
    }

    /* The ranges a formula runs over: names and written ranges, outside an
     * index's vector and a function of vectors' argument. */
    rangedItems(node) {
        const out = [];
        const seen = new Set();
        const walk = (n) => {
            if (!n || typeof n !== "object")
                return;
            if (Array.isArray(n)) {
                n.forEach(walk);
                return;
            }
            if (n.type === "sym") {
                if (!seen.has(n.name) && !(this.building && this.building.has(n.name)) &&
                    this.isRanged(n.name)) {
                    seen.add(n.name);
                    out.push({ name: n.name });
                }
                return;
            }
            if (n.type === "range") {
                out.push({ node: n });
                return;
            }
            if (n.type === "index") {
                if (!(n.arg && n.arg.type === "sym"))
                    walk(n.arg);
                walk(n.args);
                return;
            }
            /* a function of vectors takes each argument as its whole
             * column: mean(x^2) is the mean of the squares */
            if (n.type === "call" && !Compiled.functions.has(n.name) &&
                Dictionary.Get(NumericRun.matrixCalls, n.name))
                return;
            for (const key of ["value", "arg", "sub", "left", "right", "unit"])
                walk(n[key]);
            if (n.args)
                walk(n.args);
            if (n.rows)
                n.rows.forEach(walk);
        };
        walk(node);
        return out;
    }

    /* A range name's whole column. */
    rangeVector(name) {
        const vectors = this.rangeVectors || (this.rangeVectors = new Map());
        if (vectors.has(name))
            return vectors.get(name);
        const cache = Numeric.parsedCache();
        const source = this.names.get(name);
        if (!cache.has(source))
            cache.set(source, MathAst.parse(source));
        const node = cache.get(source);
        if (NumericRun.isElements(node))
            return this.buildElements(node);
        const value = node.type === "range" ? this.rangeValues(node) : this.iterated(node);
        vectors.set(name, value);
        return value;
    }

    static isElements(node) {
        return !!node && node.type === "call" && node.name === Numeric.elementsCall;
    }

    /* A vector defined by its elements, `paperelements(y, i1, v1, …)`
     * (Engine.elementsSource): each definition in the paper's order, once
     * per value of the ranges it uses, so y[i + 1] := y[i] + h reads the
     * elements defined before it.  Every element from 1 to the last must
     * be defined. */
    buildElements(node) {
        const name = node.args[0].name;
        const vectors = this.rangeVectors || (this.rangeVectors = new Map());
        if (vectors.has(name))
            return vectors.get(name);
        const building = this.building || (this.building = new Map());
        if (building.has(name))
            throw new NumericError("elements", Locale.Text("circular definition: {0}", name));
        const values = [];
        building.set(name, values);
        try {
            for (let p = 1; p + 1 < node.args.length; p += 2) {
                const index = node.args[p], value = node.args[p + 1];
                const items = this.rangedItems([index, value]).filter((item) => item.name !== name);
                this.eachValue(items, () => {
                    const i = this.indexValue(index);
                    if (i > Numeric.rangeLimit)
                        throw new NumericError("domain", Locale.Text("a range of more than {0} values", Numeric.rangeLimit));
                    const v = this.value(value, false);
                    if (v instanceof NumericMatrix)
                        throw new NumericError("elements", Locale.Text("an element of {0} is a number", name));
                    values[i - 1] = v;
                });
            }
            for (let k = 0; k < values.length; k++)
                if (!values[k])
                    throw new NumericError("elements", Locale.Text("{0}[{1}] is not defined", name, k + 1));
        } finally {
            building.delete(name);
        }
        const column = new NumericMatrix(values.map((v) => [v]));
        vectors.set(name, column);
        return column;
    }

    /* An index's value: a whole number from 1. */
    indexValue(arg) {
        const v = this.value(arg, false);
        if (v instanceof NumericMatrix || v.im || v.affine ||
            !v.dims.every((d) => d === 0) || !v.iv.integer)
            throw new NumericError("domain", Locale.Text("an index is a whole number from 1"));
        return v.iv.lo.ToNumber();
    }

    /* `work(k)` once per value of the ranges (all of one length), each
     * range's name or written node standing for its value k; once, with
     * nothing in place, when there are none. */
    eachValue(items, work) {
        if (!items.length) {
            work(0);
            return 1;
        }
        const columns = items.map((item) => item.name ? this.rangeVector(item.name)
                                                      : this.rangeValues(item.node));
        const count = columns[0].rows.length;
        columns.forEach((column) => {
            if (column.rows.length !== count)
                throw new NumericError("domain", Locale.Text(
                    "ranges of {0} and {1} values in one formula", count, column.rows.length));
        });
        const memo = this.memo || (this.memo = new Map());
        const current = this.current || (this.current = new Map());
        const saved = items.map((item) => item.name
            ? [memo.has(item.name), memo.get(item.name)]
            : [current.has(item.node), current.get(item.node)]);
        try {
            for (let k = 0; k < count; k++) {
                items.forEach((item, j) => {
                    const v = columns[j].rows[k][0];
                    if (item.name)
                        memo.set(item.name, v);
                    else
                        current.set(item.node, v);
                });
                work(k);
            }
        } finally {
            items.forEach((item, j) => {
                const [had, old] = saved[j];
                const map = item.name ? memo : current;
                const key = item.name || item.node;
                if (had)
                    map.set(key, old);
                else
                    map.delete(key);
            });
        }
        return count;
    }

    /* A formula's value: once per value of its ranges, or once. */
    top(node) {
        if (NumericRun.isElements(node))
            return this.buildElements(node);
        return this.iterated(node) || this.value(node, false);
    }

    /* The column of a formula's answers over its ranges, or null when it
     * uses none. */
    iterated(node) {
        const items = this.rangedItems(node);
        if (!items.length)
            return null;
        const rows = [];
        this.eachValue(items, () => {
            const v = this.value(node, false);
            if (v instanceof NumericMatrix) {
                if (v.shape[0] !== 1)
                    throw new NumericError("unsupported", Locale.Text("an answer per value is a number or a row"));
                rows.push(v.rows[0]);
            } else
                rows.push([v]);
        });
        if (rows.some((row) => row.length !== rows[0].length))
            throw new NumericError("unsupported", Locale.Text("an answer per value is a number or a row"));
        return new NumericMatrix(rows);
    }

    /* v[i] and M[i, j]: an element, counted from 1 as a course counts.  A
     * vector takes one index, row or column alike; a matrix a row and a
     * column.  The element of a vector written out -- a[3] of
     * a := [p, q, 7], or ([p, q, 7])[3] -- is evaluated alone, so the others
     * may have no value. */
    element(n) {
        /* y[i] inside y's own definitions: an element already defined */
        if (n.arg.type === "sym" && this.building && this.building.has(n.arg.name)) {
            if (n.args.length !== 1)
                throw new NumericError("domain", Locale.Text("an index is a whole number from 1"));
            const i = this.indexValue(n.args[0]);
            const v = i >= 1 ? this.building.get(n.arg.name)[i - 1] : null;
            if (!v)
                throw new NumericError("elements", Locale.Text("{0}[{1}] is used before it is defined",
                                                           n.arg.name, i));
            return v;
        }
        if (n.arg.type === "sym" && this.isRanged(n.arg.name)) {
            const column = this.rangeVector(n.arg.name);
            return this.cellAt(column.rows.length, 1, n.args, (i) => column.rows[i][0]);
        }
        let written = n.arg;
        while (written && written.type === "group")
            written = written.value;
        if (written && written.type === "sym" && this.names && this.names.has(written.name)) {
            const cache = Numeric.parsedCache();
            const source = this.names.get(written.name);
            if (!cache.has(source))
                cache.set(source, MathAst.parse(source));
            written = cache.get(source);
        }
        if (written && written.type === "matrix") {
            const rows = written.rows;
            const cell = this.cellAt(rows.length, rows.length ? rows[0].length : 0, n.args,
                                     (i, j) => rows[i][j]);
            const v = this.value(cell, false);
            if (v instanceof NumericMatrix)
                throw new NumericError("unsupported", Locale.Text("a matrix inside a matrix"));
            return v;
        }
        const base = this.value(n.arg, false);
        if (!(base instanceof NumericMatrix))
            throw new NumericError("domain", Locale.Text("only a vector or a matrix has elements"));
        const [rows, columns] = base.shape;
        return this.cellAt(rows, columns, n.args, (i, j) => base.rows[i][j]);
    }

    /* The cell the indices name in a rows × columns table, `cell(i, j)`
     * from 0; one index runs along a vector. */
    cellAt(rows, columns, indices, cell) {
        const at = indices.map((arg, k) => {
            const v = this.value(arg, false);
            if (v instanceof NumericMatrix || v.im || v.affine ||
                !v.dims.every((d) => d === 0) || !v.iv.integer)
                throw new NumericError("domain", Locale.Text("an index is a whole number from 1"));
            const i = v.iv.lo.ToNumber();
            const size = indices.length === 1 ? rows * columns : k === 0 ? rows : columns;
            if (i < 1 || i > size)
                throw new NumericError("domain", Locale.Text("index {0} is outside 1..{1}", i, size));
            return i - 1;
        });
        if (at.length === 2)
            return cell(at[0], at[1]);
        if (rows === 1)
            return cell(0, at[0]);
        if (columns === 1)
            return cell(at[0], 0);
        throw new NumericError("domain", Locale.Text("a matrix takes a row and a column: M[i, j]"));
    }

    literal(text) {
        const source = String(text).trim();
        if (!new Regex(/^(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/).IsMatch(source))
            throw new NumericError("syntax", Locale.Text("'{0}' is not a number", source));
        const lo = new BigFloat(source, this.bits, "Down");
        const hi = new BigFloat(source, this.bits, "Up");
        return new Interval(lo, hi);
    }

    /* An exact factor's text (`pi/180`, `4.4482216152605/0.0254^2`) at
     * these bits. */
    exactText(text) {
        const cache = Numeric.parsedCache();
        if (!cache.has(text))
            cache.set(text, MathAst.parse(text));
        const v = this.value(cache.get(text), false);
        return v.iv;
    }

    symbol(name, unit) {
        if (this.names && this.names.has(name)) {
            /* once per run: a paper reuses its names (c := b*b, b := a*a),
             * and evaluated at each use a chain of them doubles at each
             * step; a name met again inside itself is a cycle */
            const memo = this.memo || (this.memo = new Map());
            if (memo.has(name)) {
                const known = memo.get(name);
                if (known === null)
                    throw new NumericError("name", Locale.Text("circular definition: {0}", name));
                return known;
            }
            memo.set(name, null);
            try {
                const cache = Numeric.parsedCache();
                const source = this.names.get(name);
                if (!cache.has(source))
                    cache.set(source, MathAst.parse(source));
                const value = this.top(cache.get(source));
                memo.set(name, value);
                return value;
            } catch (error) {
                memo.delete(name);
                throw error;
            }
        }
        /* the imaginary unit, unless the paper names something i */
        if (name === "i")
            return NumericValue.complex(this.exact(0), this.exact(1));
        if (name === "pi" || name === "π")
            return new NumericValue(new Interval(BigFloat.Pi(this.bits, "Down"),
                                                 BigFloat.Pi(this.bits, "Up")));
        if (name === "e") {
            const one = new BigFloat(1, this.bits);
            return new NumericValue(new Interval(one.Exp(this.bits, "Down"),
                                                 one.Exp(this.bits, "Up")));
        }
        if (Dictionary.Has(Units.constants, name)) {
            const [value, unitText] = Dictionary.Get(Units.constants, name);
            const u = Units.unit(unitText);
            return new NumericValue(this.mul(this.exactText(String(value)),
                                             this.exactText(u.exact)), u.dims.slice());
        }
        if (Units.isUnit(name) && (unit || !Engine.symbolLetters.has(name))) {
            const u = Units.unit(name);
            const v = new NumericValue(this.exactText(u.exact), u.dims.slice());
            if (u.affine)
                v.temperature = u;
            return v;
        }
        throw new NumericError("name", Locale.Text("{0} is not defined", name));
    }

    notTemperature(v) {
        if (v.temperature)
            throw new NumericError("affine", Locale.Text("{0} stands after a number: write 20 {1}", v.temperature.text, v.temperature.text));
    }

    binary(n, unit) {
        const op = n.op;
        const quantity = Engine.endsInNumber(n.left) ||
                         (!!n.left && Engine.writesQuantity(n.left));
        const rightUnit = op === "^" ? false
                        : unit || (quantity && ((op === "*" && n.implicit) || op === "/"));
        const a = this.value(n.left, op === "^" ? unit : false);
        const b = this.value(n.right, rightUnit);
        if (a instanceof NumericMatrix || b instanceof NumericMatrix)
            return this.matrixBinary(op, a, b);
        if (b.temperature && op === "*" && n.implicit && !a.temperature)
            return this.temperature(n.left, a, b.temperature);
        this.notTemperature(a);
        this.notTemperature(b);
        if (a.im || b.im) {
            if (op === "<" || op === ">" || op === "<=" || op === ">=" || op === "!=")
                throw new NumericError("unsupported", Locale.Text("complex numbers have no order"));
            return this.complexBinary(op, a, b);
        }
        if (op === "<" || op === ">" || op === "<=" || op === ">=" || op === "!=") {
            this.sameDims(a, b);
            return new NumericValue(this.compare(op, a.iv, b.iv));
        }
        return this.combine(op, a, b);
    }

    /* + - * / ^ on two numbers or quantities */
    combine(op, a, b) {
        if (a.im || b.im)
            return this.complexBinary(op, a, b);
        switch (op) {
        case "+": return this.sum(a, b, 1);
        case "-": case "−": return this.sum(a, b, -1);
        case "*": case "·": case "×":
            Units.plain(a, b);
            return new NumericValue(this.mul(a.iv, b.iv), a.dims.map((d, i) => d + b.dims[i]));
        case "/": case "÷": case "∕":
            Units.plain(a, b);
            return new NumericValue(this.div(a.iv, b.iv), a.dims.map((d, i) => d - b.dims[i]));
        case "^": return this.power(a, b);
        }
        throw new NumericError("unsupported", Locale.Text("the operator {0} is not numeric", op));
    }

    /* An operator with a matrix on one side: + and - element by element (a
     * number goes to each element), a product of matrices or by a number, a
     * division by a number and a whole power of a square matrix.  Anything
     * else, and sizes that do not fit, is the calculator's. */
    matrixBinary(op, a, b) {
        const ma = a instanceof NumericMatrix, mb = b instanceof NumericMatrix;
        if (!ma)
            this.notTemperature(a);
        if (!mb)
            this.notTemperature(b);
        const each = (x, y) => this.combine(op, x, y);
        const plus = op === "+" || op === "-" || op === "−";
        const times = op === "*" || op === "·" || op === "×";
        if (plus || times) {
            if (ma && mb) {
                if (times)
                    return this.matrixProduct(a, b);
                const [r, c] = a.shape, [r2, c2] = b.shape;
                if (r !== r2 || c !== c2)
                    throw new NumericError("unsupported", Locale.Text("matrices of different sizes"));
                return new NumericMatrix(a.rows.map((row, i) =>
                    row.map((x, j) => each(x, b.rows[i][j]))));
            }
            return ma ? a.map((x) => each(x, b)) : b.map((y) => each(a, y));
        }
        const divide = op === "/" || op === "÷" || op === "∕";
        if (divide && ma && !mb)
            return a.map((x) => each(x, b));
        /* A vector has no other meaning for these, so they are taken cell
         * by cell, as a table's column is used: 1 ∕ v, v ∕ w, v^2, 2^v,
         * v^w.  A square matrix's power stays the matrix power. */
        if ((divide || op === "^") && (!ma || a.isVector) && (!mb || b.isVector) &&
            !(op === "^" && ma && !mb && a.shape[0] === a.shape[1])) {
            if (ma && mb) {
                const [r, c] = a.shape, [r2, c2] = b.shape;
                if (r !== r2 || c !== c2)
                    throw new NumericError("unsupported", Locale.Text("vectors of different sizes"));
                return new NumericMatrix(a.rows.map((row, i) => row.map((x, j) => each(x, b.rows[i][j]))));
            }
            return ma ? a.map((x) => each(x, b)) : b.map((y) => each(a, y));
        }
        if (op === "^" && ma && !mb) {
            if (!b.plain || !b.iv.integer)
                throw new NumericError("unsupported", Locale.Text("a matrix to a power that is not whole"));
            let k = b.iv.lo.ToNumber();
            const [r, c] = a.shape;
            if (r !== c || Math.abs(k) > 4096)
                throw new NumericError("unsupported", Locale.Text("a power of a matrix that is not square"));
            let base = k < 0 ? this.gauss(a, true).inverse : a;
            k = Math.abs(k);
            let out = this.identityMatrix(r);
            while (k > 0) {
                if (k % 2)
                    out = this.matrixProduct(out, base);
                k = Math.floor(k / 2);
                if (k)
                    base = this.matrixProduct(base, base);
            }
            return out;
        }
        throw new NumericError("unsupported", Locale.Text("the operator {0} on a matrix", op));
    }

    matrixProduct(a, b) {
        const [r, k] = a.shape, [k2, c] = b.shape;
        if (k !== k2)
            throw new NumericError("unsupported", Locale.Text("matrices whose sizes do not multiply"));
        const rows = [];
        for (let i = 0; i < r; i++) {
            const row = [];
            for (let j = 0; j < c; j++) {
                let total = null;
                for (let m = 0; m < k; m++) {
                    const term = this.combine("*", a.rows[i][m], b.rows[m][j]);
                    total = total ? this.sum(total, term, 1) : term;
                }
                row.push(total);
            }
            rows.push(row);
        }
        return new NumericMatrix(rows);
    }

    identityMatrix(n) {
        const rows = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(new NumericValue(this.exact(i === j ? 1 : 0)));
            rows.push(row);
        }
        return new NumericMatrix(rows);
    }

    /* Gaussian elimination on intervals, of a square matrix of numbers:
     * { det, inverse } (the inverse when asked).  The pivot is the element
     * surely not zero with the largest magnitude; a column whose elements
     * may all be zero asks for more bits, and one whose elements are all
     * exactly zero makes the determinant 0 and the inverse none. */
    gauss(m, inverse) {
        const [r, c] = m.shape;
        if (r !== c || r === 0)
            throw new NumericError("unsupported", Locale.Text("a matrix that is not square"));
        const n = r;
        const a = m.rows.map((row) => row.map((v) => {
            this.notTemperature(v);
            if (!v.dims.every((d) => d === 0))
                throw new NumericError("unsupported", Locale.Text("a matrix with units"));
            return v.iv;
        }));
        const e = inverse ? this.identityMatrix(n).rows.map((row) => row.map((v) => v.iv)) : null;
        let det = this.exact(1);
        for (let col = 0; col < n; col++) {
            let best = -1, bestMag = null, allZero = true;
            for (let row = col; row < n; row++) {
                const x = a[row][col];
                if (!(x.exact && x.lo.Sign === 0))
                    allZero = false;
                if (x.touchesZero)
                    continue;
                const mag = x.positive ? x.lo : x.hi.Neg();
                if (best < 0 || mag.Compare(bestMag) > 0) {
                    best = row;
                    bestMag = mag;
                }
            }
            if (best < 0) {
                if (!inverse && (allZero || col === n - 1))
                    return { det: allZero ? this.exact(0) : this.mul(det, a[col][col]) };
                if (allZero)
                    throw new NumericError("unsupported", Locale.Text("a singular matrix"));
                throw new NumericUnsure(Locale.Text("a pivot too close to zero"));
            }
            if (best !== col) {
                [a[col], a[best]] = [a[best], a[col]];
                if (e)
                    [e[col], e[best]] = [e[best], e[col]];
                det = this.neg(det);
            }
            const p = a[col][col];
            det = this.mul(det, p);
            if (e) {
                /* Gauss-Jordan: the pivot's row divided by it first, the
                 * inverse's side too, then taken from every other row */
                for (let k = col + 1; k < n; k++)
                    a[col][k] = this.div(a[col][k], p);
                a[col][col] = this.exact(1);
                for (let k = 0; k < n; k++)
                    e[col][k] = this.div(e[col][k], p);
            }
            for (let row = e ? 0 : col + 1; row < n; row++) {
                if (row === col)
                    continue;
                const f = e ? a[row][col] : this.div(a[row][col], p);
                for (let k = col + 1; k < n; k++)
                    a[row][k] = this.sub(a[row][k], this.mul(f, a[col][k]));
                a[row][col] = this.exact(0);
                if (e)
                    for (let k = 0; k < n; k++)
                        e[row][k] = this.sub(e[row][k], this.mul(f, e[col][k]));
            }
        }
        return { det: det,
                 inverse: e ? new NumericMatrix(e.map((row) => row.map((iv) => new NumericValue(iv))))
                            : null };
    }

    /* The elements of a vector (one row or one column). */
    vector(v, name) {
        if (!(v instanceof NumericMatrix) || !v.isVector)
            throw new NumericError("unsupported", Locale.Text("{0} of something that is not a vector", name));
        return v.cells;
    }

    /* min or max of numbers or quantities of one unit */
    extreme(name, parts) {
        for (const part of parts) {
            this.notTemperature(part);
            Units.plain(part);
            this.sameDims(parts[0], part);
        }
        const pick = name === "min" ? NumericRun.least : NumericRun.most;
        return new NumericValue(new Interval(pick(parts.map((v) => v.iv.lo)),
                                             pick(parts.map((v) => v.iv.hi))),
                                parts[0].dims.slice());
    }

    /* the sum of values of one unit */
    total(values) {
        let out = values[0];
        for (let i = 1; i < values.length; i++)
            out = this.sum(out, values[i], 1);
        return out;
    }

    mean(values) {
        const t = this.total(values);
        return new NumericValue(this.div(t.iv, this.exact(values.length)), t.dims.slice());
    }

    /* the sample variance, n - 1 below */
    variance(values) {
        if (values.length < 2)
            throw new NumericError("unsupported", Locale.Text("a variance of fewer than two values"));
        const m = this.mean(values);
        const squares = values.map((v) => {
            const d = this.sum(v, m, -1);
            return this.combine("*", d, d);
        });
        const t = this.total(squares);
        return new NumericValue(this.div(t.iv, this.exact(values.length - 1)), t.dims.slice());
    }

    /* the middle value; values whose order is not settled ask for more bits */
    median(values) {
        const sorted = values.slice().sort((x, y) => x.iv.lo.Compare(y.iv.lo));
        for (let i = 1; i < sorted.length; i++) {
            const x = sorted[i - 1].iv, y = sorted[i].iv;
            if (x.hi.Compare(y.lo) > 0 && !(x.exact && y.exact && x.lo.Equals(y.lo)))
                throw new NumericUnsure(Locale.Text("values too close to order"));
        }
        for (const v of sorted)
            this.sameDims(sorted[0], v);
        const n = sorted.length, h = Math.floor(n / 2);
        if (n % 2)
            return sorted[h];
        return this.mean([sorted[h - 1], sorted[h]]);
    }

    /* `20 °C`: the number, written as a number, in K with its scale.  A
     * temperature is not multiplied (decision 25), so `2 * 20 °C` -- which
     * the tree groups as (2 * 20) °C -- is refused. */
    temperature(left, a, u) {
        const written = left.type === "num" ||
            (left.type === "unary" && (left.op === "-" || left.op === "−") &&
             left.arg && left.arg.type === "num");
        if (!written || !a.plain)
            throw new UnitError("affine", Locale.Text("a temperature in {0} is not multiplied; write a product in K", u.text));
        const iv = this.add(this.mul(a.iv, this.exactText(u.exact)), this.exactText(u.offsetExact));
        return new NumericValue(iv, u.dims.slice(), u.affine);
    }

    sameDims(a, b) {
        if (!Units.sameDims(a.dims, b.dims))
            throw new UnitError("mismatch", Locale.Text("the units do not match"));
    }

    /* Units.sum on intervals: the dimensions match, and of two temperatures
     * in °C or °F only the difference is one (a difference, in K). */
    sum(a, b, sign) {
        if (a.im || b.im)
            return this.complexBinary(sign > 0 ? "+" : "-", a, b);
        /* a zero is any unit's: 0 = y1 + y2 - 1 m, 0 + 2 m */
        const zero = (v) => v.plain && !v.affine && v.iv.exact && v.iv.lo.Sign === 0;
        if (zero(a) && !b.affine && !b.plain)
            a = new NumericValue(a.iv, b.dims.slice());
        else if (zero(b) && !a.affine && !a.plain)
            b = new NumericValue(b.iv, a.dims.slice());
        this.sameDims(a, b);
        const iv = sign > 0 ? this.add(a.iv, b.iv) : this.sub(a.iv, b.iv);
        let affine = null;
        if (a.affine && b.affine) {
            if (sign > 0)
                throw new UnitError("affine", Locale.Text("two temperatures in °C or °F do not add; subtract them for a difference"));
        } else if (a.affine) {
            affine = a.affine;
        } else if (b.affine) {
            if (sign < 0)
                throw new UnitError("affine", Locale.Text("a temperature in °C or °F is not subtracted from a difference"));
            affine = b.affine;
        }
        return new NumericValue(iv, a.dims.slice(), affine);
    }

    power(a, b) {
        if (a.im || b.im)
            return this.complexPow(a, b);
        try {
            return this.realPower(a, b);
        } catch (error) {
            /* (-8)^(1/3) is its principal value, 1 + 1.732i, as Mathcad's
             * and Qalculate's; root(-8, 3) is the real one */
            if (error instanceof NumericError && error.kind === "domain" && a.plain && b.plain)
                return this.complexPow(a, b);
            throw error;
        }
    }

    realPower(a, b) {
        Units.plain(a);
        if (!b.plain)
            throw new UnitError("mismatch", Locale.Text("an exponent has no unit"));
        if (a.dims.every((d) => d === 0))
            return new NumericValue(this.pow(a.iv, b.iv));
        if (!b.iv.exact)
            throw new UnitError("mismatch", Locale.Text("a quantity with a unit takes an exact power"));
        const k = b.iv.lo.ToNumber();
        return new NumericValue(this.pow(a.iv, b.iv), a.dims.map((d) => Units.tidy(d * k)));
    }

    /* A function's argument, which has no unit (an angle is a number). */
    plainArgument(v, name) {
        this.notTemperature(v);
        if (v.affine || !v.dims.every((d, i) => d === 0 || i === 7))
            throw new UnitError("mismatch", Locale.Text("{0} takes a number, not a quantity with a unit", name));
        return v.iv;
    }

    postfix(n) {
        const a = this.value(n.arg, false);
        if (a instanceof NumericMatrix || a.im)
            throw new NumericError("unsupported", Locale.Text("a postfix on a matrix or a complex value"));
        this.notTemperature(a);
        if (n.op === "%") {
            Units.plain(a);
            return new NumericValue(this.div(a.iv, this.exact(100)), a.dims.slice());
        }
        if (n.op === "!")
            return new NumericValue(this.factorial(this.plainArgument(a, "a factorial")));
        if (n.op === "!!")
            return new NumericValue(this.doubleFactorial(this.plainArgument(a, "a double factorial")));
        throw new NumericError("unsupported", Locale.Text("the operator {0} is not numeric", n.op));
    }

    call(n) {
        const name = n.name, args = n.args;
        /* matrix(rows, columns, a, b, …): the matrix its cells fill row by
         * row (the calculator's notation) */
        if (name === "matrix" && args.length >= 2 && !Compiled.functions.has(name)) {
            const whole = (node) => {
                const v = this.value(node, false);
                if (!(v instanceof NumericValue) || v.im || !v.iv.integer || v.iv.lo.Sign <= 0)
                    throw new NumericError("unsupported", Locale.Text("a matrix's size is two whole numbers"));
                return v.iv.lo.ToNumber();
            };
            const rows = whole(args[0]), columns = whole(args[1]);
            if (args.length !== 2 + rows * columns)
                throw new NumericError("unsupported", Locale.Text("matrix({0}, {1}, …) takes {2} cells", rows, columns, rows * columns));
            const cells = [];
            for (let r = 0; r < rows; r++)
                cells.push(args.slice(2 + r * columns, 2 + (r + 1) * columns));
            return this.value({ type: "matrix", rows: cells }, false);
        }
        /* a definite integral, numerically, with a bound on what it leaves
         * out */
        if (name === "integrate" && args.length === 4 && this.quadrature &&
            !Compiled.functions.has(name))
            return new NumericValue(NumericQuadrature.integrate(this, args[0], args[3],
                                                               args[1], args[2]));
        /* optimization formulas: their variables are names, not values to
         * read first */
        if (!Compiled.functions.has(name) &&
            (name === "minimize" || name === "maximize" || name === "linprog") &&
            typeof Optimize !== "undefined")
            return Optimize.call(this, name, args);
        /* a function the paper defines, written out with its arguments in
         * place of its parameters, as Compiled does */
        if (Compiled.functions.has(name)) {
            const def = Compiled.functions.get(name);
            if (def.params.length !== args.length)
                throw new NumericError("function", Locale.Text("{0} takes {1} argument{2}", name, def.params.length, (def.params.length === 1 ? "" : "s")));
            if ((this.depth || 0) > 16)
                throw new NumericError("function", Locale.Text("{0} calls itself too deep", name));
            const bound = new Map();
            def.params.forEach((p, k) => bound.set(p, args[k]));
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
            this.depth = (this.depth || 0) + 1;
            try {
                return this.value(put(def.node), false);
            } finally {
                this.depth--;
            }
        }
        const matrixCall = Dictionary.Get(NumericRun.matrixCalls, name);
        if (matrixCall) {
            /* a range is the whole vector here: mean(x), dimension(x) */
            const values = args.map((arg) =>
                arg && arg.type === "sym" && this.isRanged(arg.name) ? this.rangeVector(arg.name)
                : this.iterated(arg) || this.value(arg, false));
            if (name === "identity" || values.some((v) => v instanceof NumericMatrix))
                return matrixCall(this, values);
        }
        /* gcd and lcm of more than two: two at a time */
        if ((name === "gcd" || name === "lcm") && args.length > 2) {
            let folded = args[0];
            for (let i = 1; i < args.length; i++)
                folded = { type: "call", name: name, args: [folded, args[i]] };
            return this.value(folded, false);
        }
        if (name === "if" && args.length === 3) {
            const c = this.plainArgument(this.value(args[0], false), "if");
            if (c.touchesZero && !c.exact)
                throw new NumericUnsure(Locale.Text("a condition too close to call"));
            return this.value(c.exact && c.lo.Sign === 0 ? args[2] : args[1], false);
        }
        if (args.length === 2) {
            const a = this.value(args[0], false), b = this.value(args[1], false);
            if (a instanceof NumericMatrix || b instanceof NumericMatrix)
                throw new NumericError("unsupported", Locale.Text("{0} of a matrix", name));
            /* an even root of a negative number is the principal one, root(-4,
             * 2) = 2i; an odd root of one stays real, root(-8, 3) = −2 */
            const even = (k) => k.integer && k.lo.Div(2).Round("Zero").Mul(2).Equals(k.lo);
            if (name === "root" && !b.im && b.plain &&
                (a.im || (a.plain && a.iv.negative && even(b.iv))))
                return this.complexPow(a, new NumericValue(this.div(this.exact(1), b.iv)));
            if (a.im || b.im)
                throw new NumericError("unsupported", Locale.Text("{0} of a complex value", name));
            if (name === "log")
                return new NumericValue(this.div(this.log(this.plainArgument(a, "log")),
                                                 this.log(this.plainArgument(b, "log"))));
            if (name === "root") {
                const k = this.plainArgument(b, "root");
                Units.plain(a);
                const out = new NumericValue(this.root(a.iv, k), a.dims.slice());
                if (!a.dims.every((d) => d === 0)) {
                    if (!k.exact)
                        throw new UnitError("mismatch", Locale.Text("a root of a quantity takes an exact index"));
                    const index = k.lo.ToNumber();
                    out.dims = a.dims.map((d) => Units.tidy(d / index));
                }
                return out;
            }
            if (name === "atan2") {
                this.sameDims(a, b);
                return new NumericValue(this.atan2(a.iv, b.iv));
            }
            if (name === "hypot") {
                this.sameDims(a, b);
                Units.plain(a, b);
                return new NumericValue(this.sqrt(this.add(this.mul(a.iv, a.iv),
                                                           this.mul(b.iv, b.iv))),
                                        a.dims.slice());
            }
            if (name === "mod" || name === "rem") {
                this.sameDims(a, b);
                Units.plain(a, b);
                return new NumericValue(this.remainder(a.iv, b.iv, name === "mod" ? "Down" : "Zero"),
                                        a.dims.slice());
            }
            if (name === "gcd" || name === "lcm") {
                const x = this.whole(this.plainArgument(a, name), name);
                const y = this.whole(this.plainArgument(b, name), name);
                let p = Math.abs(x), q = Math.abs(y);
                while (q) {
                    const t = p % q;
                    p = q;
                    q = t;
                }
                return new NumericValue(this.exact(name === "gcd" ? p
                                                   : p === 0 ? 0 : Math.abs(x / p * y)));
            }
            if (name === "beta")
                return new NumericValue(Special.beta(this, this.plainArgument(a, name),
                                                     this.plainArgument(b, name)));
            if (name === "bessely") {
                const order = this.plainArgument(a, name);
                if (!order.integer)
                    throw new NumericError("unsupported", Locale.Text("bessely of an order that is not whole"));
                return new NumericValue(Special.bessely(this, order.lo.ToNumber(),
                                                        this.plainArgument(b, name)));
            }
            if (name === "besselj") {
                const order = this.plainArgument(a, name);
                if (!order.integer)
                    throw new NumericError("unsupported", Locale.Text("besselj of an order that is not whole"));
                return new NumericValue(Special.besselj(this, order.lo.ToNumber(),
                                                        this.plainArgument(b, name)));
            }
            if (name === "lambertw") {
                const k = this.plainArgument(b, name);
                const branch = k.integer ? k.lo.ToNumber() : NaN;
                if (branch !== 0 && branch !== -1)
                    throw new NumericError("unsupported", Locale.Text("lambertw's branches other than 0 and −1"));
                const x = this.plainArgument(a, name);
                /* below −1/e both branches are complex, a conjugate pair */
                if (Special.belowBranchPoint(this, x))
                    return Special.lambertwComplex(this, x, branch);
                return new NumericValue(Special.lambertw(this, x, branch));
            }
            if (name === "binomial") {
                const n = this.whole(this.plainArgument(a, name), name);
                const k = this.whole(this.plainArgument(b, name), name);
                return new NumericValue(this.binomial(n, k));
            }
        }
        if ((name === "min" || name === "max") && args.length >= 1)
            return this.extreme(name, args.map((arg) => this.value(arg, false)));
        if (args.length === 1) {
            const a = this.value(args[0], false);
            /* a function of a number, on each element of a matrix */
            if (a instanceof NumericMatrix)
                return a.map((v) => this.unaryCall(name, v, args.length));
            return this.unaryCall(name, a, args.length);
        }
        throw new NumericError("function", Locale.Text("{0} is not a numeric function{1}", name, (args.length ? " of " + args.length + " argument" +
                                (args.length === 1 ? "" : "s") : "")));
    }

    /* A one-argument function of a number. */
    unaryCall(name, a, count) {
        this.notTemperature(a);
        /* the parts of a complex value, and their angle */
        if (name === "re" || name === "im" || name === "conj" || name === "arg") {
            if (name === "re")
                return new NumericValue(a.iv, a.dims.slice());
            if (name === "im")
                return new NumericValue(this.imOf(a), a.dims.slice());
            if (name === "conj")
                return this.made(a.iv, this.neg(this.imOf(a)), a.dims.slice());
            return new NumericValue(this.atan2(this.imOf(a), a.iv));
        }
        if (a.im) {
            if (name === "abs")
                return new NumericValue(this.modulus(a), a.dims.slice());
            const f = Dictionary.Get(NumericRun.complexUnary, name);
            if (!f)
                throw new NumericError("unsupported", Locale.Text("{0} of a complex value", name));
            if (!a.plain)
                throw new UnitError("mismatch", Locale.Text("{0} takes a number, not a quantity with a unit", name));
            return f(this, a);
        }
        try {
            return this.realCall(name, a, count);
        } catch (error) {
            /* sqrt(-4), ln(-1), asin(2): the principal complex value */
            const f = Dictionary.Get(NumericRun.complexUnary, name);
            if (f && error instanceof NumericError && error.kind === "domain" && a.plain)
                return f(this, NumericValue.complex(a.iv, this.exact(0)));
            throw error;
        }
    }

    realCall(name, a, count) {
        {
            this.notTemperature(a);
            const kept = Dictionary.Get(NumericRun.keepsUnit, name);
            if (kept) {
                Units.plain(a);
                return new NumericValue(kept.f(this, a.iv),
                                        a.dims.map((d) => Units.tidy(d * kept.power)));
            }
            const f = Dictionary.Get(NumericRun.unary, name);
            if (f) {
                /* an interval, or a complex value (lambertw below −1/e) */
                const out = f(this, this.plainArgument(a, name));
                return out instanceof NumericValue ? out : new NumericValue(out);
            }
        }
        throw new NumericError("function", Locale.Text("{0} is not a numeric function{1}", name, (count ? " of " + count + " argument" +
                                (count === 1 ? "" : "s") : "")));
    }

    /* `value to unit`: the value is the same; the unit it is shown in is
     * the one asked for, which must have its dimensions (`2 m to s` is an
     * error, decision 24). */
    convert(n) {
        const v = this.value(n.value, false);
        if (v instanceof NumericMatrix || v.im)
            throw new NumericError("unsupported", Locale.Text("a matrix or a complex value converted"));
        this.notTemperature(v);
        if (!n.unit || n.unit.type === "empty")
            throw new UnitError("conversion", Locale.Text("to needs a unit"));
        const text = new Regex(/\s*([*\/^])\s*/g).Replace(MathAst.source(n.unit).trim(), "$1");
        const out = new NumericValue(v.iv, v.dims.slice(), v.affine);
        if (text === "base") {
            out.shownIn = "base";
            return out;
        }
        /* a unit the paper defines -- nudo := 1852 m/h, then `v to nudo`,
         * `to nudo/h` -- is the quantity it names; a paper's name wins over a
         * unit's symbol, as everywhere */
        let paperName = false;
        Symbolic.walk(n.unit, (m) => {
            if (m.type === "sym" && this.names && this.names.has(m.name))
                paperName = true;
        });
        if (paperName) {
            const target = this.value(n.unit, true);
            if (target instanceof NumericMatrix || target.im || target.affine ||
                target.iv.lo.Sign <= 0)
                throw new UnitError("conversion", Locale.Text("{0} is not a unit to convert to", MathAst.source(n.unit)));
            if (!Units.sameDims(v.dims, target.dims))
                throw new UnitError("conversion", Locale.Text("cannot convert {0} to {1}", Units.dimsText(v.dims), MathAst.source(n.unit)));
            out.shownIn = { paper: true, text: text, iv: target.iv, dims: target.dims };
            return out;
        }
        const u = Units.unit(text);
        if (!Units.sameDims(v.dims, u.dims))
            throw new UnitError("conversion", Locale.Text("cannot convert {0} to {1}", Units.dimsText(v.dims), u.text));
        out.shownIn = u;
        return out;
    }

    /* The unit a value is shown in and its interval there: the one `to`
     * asked for, else none for a number, else the system's (decision 24),
     * chosen at the value's double. */
    display(v, options, kept) {
        const near = new Quantity(v.iv.lo.ToNumber(), v.dims, v.affine);
        let unitText, u;
        /* a unit the source writes that a result keeps (2 Gy, 1 Ci in Bq) */
        const keeps = !v.shownIn && !v.plain && kept
                    ? kept.find((symbol) => Units.sameDims(Units.unit(symbol).dims, v.dims)) : null;
        if (keeps) {
            u = Units.unit(keeps);
            unitText = keeps;
        } else if (v.shownIn && v.shownIn.paper) {
            /* in a unit the paper defines: the value over the unit's */
            return { iv: this.div(v.iv, v.shownIn.iv), unit: v.shownIn.text };
        } else if (v.shownIn === "base") {
            unitText = Units.convert(near, "base").unit;
            u = unitText ? Units.unit(unitText) : null;
        } else if (v.shownIn) {
            u = v.shownIn;
            unitText = Units.convert(near, u.text).unit;
        } else if (v.plain) {
            return { iv: v.iv, unit: "" };
        } else {
            unitText = Units.format(near, { system: options.system || "SI",
                                            prefixes: !!options.prefixes }).unit;
            u = unitText ? Units.unit(unitText) : null;
        }
        if (!u)
            return { iv: v.iv, unit: unitText || "" };
        let iv = v.iv;
        if (u.affine)
            iv = this.sub(iv, this.exactText(u.offsetExact));
        const qa = v.dims[7] || 0, ua = u.dims[7] || 0;
        const plain = v.dims.every((d) => d === 0);
        const pureAngle = ua === 1 && u.dims.slice(0, 7).every((d) => d === 0);
        if (!(plain && pureAngle)) {
            /* an angle rate to a frequency counts turns, not radians
             * (1 rpm is 1/60 Hz, 1 Hz is 2π rad/s) */
            if (qa === 1 && ua === 0)
                iv = this.div(iv, this.exactText("2*pi"));
            else if (qa === 0 && ua === 1)
                iv = this.mul(iv, this.exactText("2*pi"));
        }
        iv = this.div(iv, this.exactText(u.exact));
        return { iv: iv, unit: unitText };
    }

    /* ------------------------------------------------------- arithmetic */

    exact(x) {
        return Interval.point(new BigFloat(x, this.bits));
    }

    neg(a) {
        return new Interval(a.hi.Neg(), a.lo.Neg());
    }

    add(a, b) {
        return new Interval(a.lo.Add(b.lo, this.bits, "Down"), a.hi.Add(b.hi, this.bits, "Up"));
    }

    sub(a, b) {
        return new Interval(a.lo.Sub(b.hi, this.bits, "Down"), a.hi.Sub(b.lo, this.bits, "Up"));
    }

    mul(a, b) {
        const bits = this.bits;
        const downs = [a.lo.Mul(b.lo, bits, "Down"), a.lo.Mul(b.hi, bits, "Down"),
                       a.hi.Mul(b.lo, bits, "Down"), a.hi.Mul(b.hi, bits, "Down")];
        const ups = [a.lo.Mul(b.lo, bits, "Up"), a.lo.Mul(b.hi, bits, "Up"),
                     a.hi.Mul(b.lo, bits, "Up"), a.hi.Mul(b.hi, bits, "Up")];
        return new Interval(NumericRun.least(downs), NumericRun.most(ups));
    }

    div(a, b) {
        if (b.touchesZero) {
            if (b.exact)
                throw new NumericError("division", Locale.Text("division by zero"));
            throw new NumericUnsure(Locale.Text("a divisor that may be zero"));
        }
        const bits = this.bits;
        const downs = [a.lo.Div(b.lo, bits, "Down"), a.lo.Div(b.hi, bits, "Down"),
                       a.hi.Div(b.lo, bits, "Down"), a.hi.Div(b.hi, bits, "Down")];
        const ups = [a.lo.Div(b.lo, bits, "Up"), a.lo.Div(b.hi, bits, "Up"),
                     a.hi.Div(b.lo, bits, "Up"), a.hi.Div(b.hi, bits, "Up")];
        return new Interval(NumericRun.least(downs), NumericRun.most(ups));
    }

    pow(a, b) {
        const bits = this.bits;
        if (b.integer) {
            const k = b.lo;
            if (k.Sign === 0)
                return this.exact(1);
            if (a.touchesZero && k.Sign < 0) {
                if (a.exact)
                    throw new NumericError("division", Locale.Text("division by zero"));
                throw new NumericUnsure(Locale.Text("a base that may be zero"));
            }
            const even = k.Div(2).Round("Zero").Mul(2).Equals(k);
            if (a.lo.Sign >= 0)
                return this.monotonePow(a, k, k.Sign > 0);
            if (a.hi.Sign <= 0) {
                const r = this.monotonePow(this.neg(a), k, k.Sign > 0);
                return even ? r : this.neg(r);
            }
            /* a base across zero, a positive power */
            if (!even)
                return new Interval(a.lo.Pow(k, bits, "Down"), a.hi.Pow(k, bits, "Up"));
            const top = NumericRun.most([a.lo.Pow(k, bits, "Up"), a.hi.Pow(k, bits, "Up")]);
            return new Interval(new BigFloat(0, bits), top);
        }
        if (a.negative)
            throw new NumericError("domain", Locale.Text("a negative number to a power that is not whole is not real"));
        if (!a.positive) {
            if (a.exact && b.positive)
                return this.exact(0);
            throw new NumericUnsure(Locale.Text("a base that may be negative"));
        }
        /* positive base: monotone in each argument, so the corners bound it */
        const corners = [[a.lo, b.lo], [a.lo, b.hi], [a.hi, b.lo], [a.hi, b.hi]];
        return new Interval(NumericRun.least(corners.map((c) => c[0].Pow(c[1], bits, "Down"))),
                            NumericRun.most(corners.map((c) => c[0].Pow(c[1], bits, "Up"))));
    }

    /* a >= 0 to a whole power k: increasing in a when k > 0. */
    monotonePow(a, k, increasing) {
        const bits = this.bits;
        return increasing
            ? new Interval(a.lo.Pow(k, bits, "Down"), a.hi.Pow(k, bits, "Up"))
            : new Interval(a.hi.Pow(k, bits, "Down"), a.lo.Pow(k, bits, "Up"));
    }

    root(a, k) {
        if (!k.integer || k.lo.Sign <= 0)
            throw new NumericError("domain", Locale.Text("a root's index is a positive whole number"));
        const odd = !k.lo.Div(2).Round("Zero").Mul(2).Equals(k.lo);
        const inverse = this.div(this.exact(1), k);
        if (a.negative) {
            if (!odd)
                throw new NumericError("domain", Locale.Text("an even root of a negative number is not real"));
            return this.neg(this.pow(this.neg(a), inverse));
        }
        if (!a.positive && !a.exact)
            throw new NumericUnsure(Locale.Text("a root of a value that may be negative"));
        return this.pow(a, inverse);
    }

    factorial(a) {
        if (!a.integer || a.lo.Sign < 0)
            throw new NumericError("domain", Locale.Text("a factorial takes a whole number from 0"));
        const n = a.lo.ToNumber();
        if (n > 100000)
            throw new NumericError("overflow", Locale.Text("a factorial past 100000"));
        let lo = new BigFloat(1, this.bits), hi = lo;
        for (let i = 2; i <= n; i++) {
            lo = lo.Mul(i, this.bits, "Down");
            hi = hi.Mul(i, this.bits, "Up");
        }
        return new Interval(lo, hi);
    }

    /* n!! = n(n−2)(n−4)…, the last factor 2 or 1; 0!! = 1. */
    doubleFactorial(a) {
        if (!a.integer || a.lo.Sign < 0)
            throw new NumericError("domain", Locale.Text("a double factorial takes a whole number from 0"));
        const n = a.lo.ToNumber();
        if (n > 100000)
            throw new NumericError("overflow", Locale.Text("a double factorial past 100000"));
        let lo = new BigFloat(1, this.bits), hi = lo;
        for (let i = n; i > 1; i -= 2) {
            lo = lo.Mul(i, this.bits, "Down");
            hi = hi.Mul(i, this.bits, "Up");
        }
        return new Interval(lo, hi);
    }

    compare(op, a, b) {
        const d = this.sub(a, b);
        let answer;
        if (d.exact) {
            const s = d.lo.Sign;
            answer = op === "<" ? s < 0 : op === ">" ? s > 0 : op === "<=" ? s <= 0
                   : op === ">=" ? s >= 0 : s !== 0;
        } else if (d.positive) {
            answer = op === ">" || op === ">=" || op === "!=";
        } else if (d.negative) {
            answer = op === "<" || op === "<=" || op === "!=";
        } else {
            throw new NumericUnsure(Locale.Text("two values too close to compare"));
        }
        return this.exact(answer ? 1 : 0);
    }

    /* ------------------------------------------------------- functions */

    /* An increasing function the BigFloat has: f(lo) down, f(hi) up. */
    increasing(a, method) {
        return new Interval(a.lo[method](this.bits, "Down"), a.hi[method](this.bits, "Up"));
    }

    sqrt(a) {
        if (a.negative)
            throw new NumericError("domain", Locale.Text("the square root of a negative number is not real"));
        if (a.lo.Sign < 0) {
            if (a.exact)
                return a;
            throw new NumericUnsure(Locale.Text("a square root of a value that may be negative"));
        }
        return this.increasing(a, "Sqrt");
    }

    log(a) {
        if (a.hi.Sign <= 0)
            throw new NumericError("domain", Locale.Text("the logarithm of {0} is not defined", (a.exact && a.lo.Sign === 0 ? "zero" : "a negative number")));
        if (a.lo.Sign <= 0)
            throw new NumericUnsure(Locale.Text("a logarithm of a value that may be zero"));
        return this.increasing(a, "Log");
    }

    /* sin and cos: monotone between their extremes, so the ends bound them
     * unless an extreme is inside, which then is the bound.  `shift` is a
     * quarter turn for sin (its extremes are at pi/2 + k pi) and none for
     * cos (at k pi); an even k is a maximum (1), an odd k a minimum (-1). */
    trig(a, method, shift) {
        const bits = this.bits;
        const ends = [a.lo[method](bits, "Down"), a.hi[method](bits, "Down")];
        const tops = [a.lo[method](bits, "Up"), a.hi[method](bits, "Up")];
        let lo = NumericRun.least(ends), hi = NumericRun.most(tops);
        const [first, last] = this.turns(a, shift);
        if (last - first >= 2) {
            lo = new BigFloat(-1, bits);
            hi = new BigFloat(1, bits);
        } else {
            for (let k = first; k <= last; k++) {
                if (NumericRun.isEven(k))
                    hi = new BigFloat(1, bits);
                else
                    lo = new BigFloat(-1, bits);
            }
        }
        return new Interval(lo, hi);
    }

    /* The whole k with shift + k pi possibly inside a, generously: the first
     * and the last (last < first when there is none). */
    turns(a, shift) {
        const bits = this.bits;
        const pi = BigFloat.Pi(bits);
        const at = (x) => x.Sub(pi.Mul(shift, bits), bits).Div(pi, bits);
        const cLo = at(a.lo), cHi = at(a.hi);
        /* slack for the rounding of c, relative to its size */
        const slack = new BigFloat(2, 64).Pow(-(bits / 2), 64)
            .Add(cLo.Abs().Add(cHi.Abs(), 64).Mul(new BigFloat(2, 64).Pow(8 - bits, 64), 64), 64);
        const first = cLo.Sub(slack, bits, "Down").Round("Up");
        const last = cHi.Add(slack, bits, "Up").Round("Down");
        if (last.Compare(first) < 0)
            return [1, 0];
        /* more than two whole turns: the whole range */
        if (last.Sub(first).Compare(2) >= 0)
            return [0, 2];
        const f = first.ToNumber(), l = last.ToNumber();
        /* past 2^53 the parity of a double is lost; keep it from the BigFloat */
        return Math.abs(f) < 9e15 ? [f, l]
             : [first.Div(2).Round("Zero").Mul(2).Equals(first) ? 0 : 1,
                (first.Div(2).Round("Zero").Mul(2).Equals(first) ? 0 : 1) + (l - f)];
    }

    tan(a) {
        const [first, last] = this.turns(a, 0.5);
        if (last >= first)
            throw new NumericUnsure(Locale.Text("a tangent across one of its poles"));
        return this.increasing(a, "Tan");
    }

    /* asin and acos: defined on -1..1 */
    inverseTrig(a, method) {
        const one = new BigFloat(1, this.bits);
        if (a.lo.Compare(one) > 0 || a.hi.Compare(one.Neg()) < 0)
            throw new NumericError("domain", Locale.Text("{0} of a value past 1 is not real", method.toLowerCase()));
        if (a.lo.Compare(one.Neg()) < 0 || a.hi.Compare(one) > 0)
            throw new NumericUnsure(Locale.Text("an arcsine or arccosine at the edge of its domain"));
        if (method === "Asin")
            return this.increasing(a, "Asin");
        return new Interval(a.hi.Acos(this.bits, "Down"), a.lo.Acos(this.bits, "Up"));
    }

    atan2(y, x) {
        if (x.touchesZero && y.touchesZero)
            throw new NumericUnsure(Locale.Text("an angle of a point that may be the origin"));
        if (x.touchesZero && !x.exact && !y.positive && !y.negative)
            throw new NumericUnsure(Locale.Text("an angle near its cut"));
        if (x.negative && y.touchesZero && !y.exact)
            throw new NumericUnsure(Locale.Text("an angle across its cut"));
        const bits = this.bits;
        const corners = [[y.lo, x.lo], [y.lo, x.hi], [y.hi, x.lo], [y.hi, x.hi]];
        return new Interval(NumericRun.least(corners.map((c) => c[0].Atan2(c[1], bits, "Down"))),
                            NumericRun.most(corners.map((c) => c[0].Atan2(c[1], bits, "Up"))));
    }

    /* A function written as an interval formula, at each end of an increasing
     * one: the formula's interval at a point holds f(point), so its lower
     * end at lo and its upper end at hi hold f over [lo, hi]. */
    throughEnds(a, formula, increasing) {
        const atLo = formula(Interval.point(a.lo)), atHi = formula(Interval.point(a.hi));
        return increasing ? new Interval(atLo.lo, atHi.hi) : new Interval(atHi.lo, atLo.hi);
    }

    sinh(a) {
        const f = (x) => this.div(this.sub(this.increasing(x, "Exp"),
                                           this.increasing(this.neg(x), "Exp")), this.exact(2));
        return this.throughEnds(a, f, true);
    }

    cosh(a) {
        const f = (x) => this.div(this.add(this.increasing(x, "Exp"),
                                           this.increasing(this.neg(x), "Exp")), this.exact(2));
        if (a.lo.Sign >= 0)
            return this.throughEnds(a, f, true);
        if (a.hi.Sign <= 0)
            return this.throughEnds(a, f, false);
        const top = NumericRun.most([f(Interval.point(a.lo)).hi, f(Interval.point(a.hi)).hi]);
        return new Interval(new BigFloat(1, this.bits), top);
    }

    tanh(a) {
        /* 1 - 2 / (e^(2x) + 1), increasing */
        const f = (x) => {
            const e2 = this.increasing(this.mul(this.exact(2), x), "Exp");
            return this.sub(this.exact(1), this.div(this.exact(2), this.add(e2, this.exact(1))));
        };
        return this.throughEnds(a, f, true);
    }

    asinh(a) {
        /* sign(x) ln(|x| + sqrt(x^2 + 1)), increasing and odd */
        const f = (x) => {
            const m = x.lo.Sign < 0 ? this.neg(x) : x;
            const r = this.log(this.add(m, this.sqrt(this.add(this.mul(m, m), this.exact(1)))));
            return x.lo.Sign < 0 ? this.neg(r) : r;
        };
        return this.throughEnds(a, f, true);
    }

    acosh(a) {
        const one = this.exact(1);
        if (a.hi.Compare(1) < 0)
            throw new NumericError("domain", Locale.Text("acosh of a value below 1 is not real"));
        if (a.lo.Compare(1) < 0)
            throw new NumericUnsure(Locale.Text("acosh at the edge of its domain"));
        const f = (x) => this.log(this.add(x, this.sqrt(this.sub(this.mul(x, x), one))));
        return this.throughEnds(a, f, true);
    }

    atanh(a) {
        if (a.lo.Compare(1) >= 0 || a.hi.Compare(-1) <= 0)
            throw new NumericError("domain", Locale.Text("atanh of a value past 1 is not real"));
        if (a.lo.Compare(-1) <= 0 || a.hi.Compare(1) >= 0)
            throw new NumericUnsure(Locale.Text("atanh at the edge of its domain"));
        const one = this.exact(1);
        const f = (x) => this.div(this.log(this.div(this.add(one, x), this.sub(one, x))),
                                  this.exact(2));
        return this.throughEnds(a, f, true);
    }

    abs(a) {
        if (a.lo.Sign >= 0)
            return a;
        if (a.hi.Sign <= 0)
            return this.neg(a);
        return new Interval(new BigFloat(0, this.bits),
                            NumericRun.most([a.lo.Abs(), a.hi.Abs()]));
    }

    /* floor, ceil and round are monotone: their value at each end bounds
     * them, and the two meet once the bits settle which side x is on. */
    rounding(a, how) {
        return new Interval(a.lo.Round(how), a.hi.Round(how));
    }

    /* ------------------------------------------------- complex values */

    imOf(v) {
        return v.im || this.exact(0);
    }

    /* A complex value, or a real one when its imaginary part is exactly 0. */
    made(re, im, dims) {
        if (im.exact && im.lo.Sign === 0)
            return new NumericValue(re, dims || Units.none());
        return NumericValue.complex(re, im, dims || Units.none());
    }

    /* |z|; exact for a real or an imaginary value */
    modulus(z) {
        const re = z.iv, im = this.imOf(z);
        const zero = (iv) => iv.exact && iv.lo.Sign === 0;
        if (zero(im))
            return this.absolute(re);
        if (zero(re))
            return this.absolute(im);
        return this.sqrt(this.add(this.mul(re, re), this.mul(im, im)));
    }

    absolute(iv) {
        if (iv.lo.Sign >= 0)
            return iv;
        if (iv.hi.Sign <= 0)
            return this.neg(iv);
        return new Interval(new BigFloat(0, this.bits), NumericRun.most([iv.lo.Abs(), iv.hi.Abs()]));
    }

    complexBinary(op, a, b) {
        const ar = a.iv, ai = this.imOf(a), br = b.iv, bi = this.imOf(b);
        switch (op) {
        case "+": case "-": case "−": {
            this.sameDims(a, b);
            Units.plain(a, b);
            const plus = op === "+";
            return this.made(plus ? this.add(ar, br) : this.sub(ar, br),
                             plus ? this.add(ai, bi) : this.sub(ai, bi), a.dims.slice());
        }
        case "*": case "·": case "×": case "⋅":
            Units.plain(a, b);
            return this.made(this.sub(this.mul(ar, br), this.mul(ai, bi)),
                             this.add(this.mul(ar, bi), this.mul(ai, br)),
                             a.dims.map((d, i) => d + b.dims[i]));
        case "/": case "÷": case "∕": {
            Units.plain(a, b);
            const den = this.add(this.mul(br, br), this.mul(bi, bi));
            if (den.touchesZero) {
                if (den.exact)
                    throw new NumericError("division", Locale.Text("division by zero"));
                throw new NumericUnsure(Locale.Text("a divisor that may be zero"));
            }
            return this.made(this.div(this.add(this.mul(ar, br), this.mul(ai, bi)), den),
                             this.div(this.sub(this.mul(ai, br), this.mul(ar, bi)), den),
                             a.dims.map((d, i) => d - b.dims[i]));
        }
        case "^":
            return this.complexPow(a, b);
        }
        throw new NumericError("unsupported", Locale.Text("the operator {0} on a complex value", op));
    }

    /* z^w: a whole power by squaring (exact for exact parts), a half by the
     * square root, any other the principal e^(w ln z). */
    complexPow(a, b) {
        if (!b.plain)
            throw new UnitError("mismatch", Locale.Text("an exponent has no unit"));
        if (!b.im && b.iv.integer && Math.abs(b.iv.lo.ToNumber()) <= 4096) {
            let k = b.iv.lo.ToNumber();
            const dims = a.dims.map((d) => Units.tidy(d * k));
            let base = NumericValue.complex(a.iv, this.imOf(a), Units.none());
            let out = new NumericValue(this.exact(1));
            const negative = k < 0;
            k = Math.abs(k);
            while (k > 0) {
                if (k % 2)
                    out = this.complexBinary("*", out, base);
                k = Math.floor(k / 2);
                if (k)
                    base = this.complexBinary("*", base, base);
            }
            if (negative)
                out = this.complexBinary("/", new NumericValue(this.exact(1)), out);
            out.dims = dims;
            return out;
        }
        if (!a.plain)
            throw new UnitError("mismatch", Locale.Text("a quantity with a unit takes an exact power"));
        if (!b.im && b.iv.exact && b.iv.lo.Equals(new BigFloat("0.5", this.bits)))
            return this.complexSqrt(a);
        const z = NumericValue.complex(a.iv, this.imOf(a));
        if (z.iv.exact && z.iv.lo.Sign === 0 && z.im.exact && z.im.lo.Sign === 0) {
            if (!b.im && b.iv.positive)
                return new NumericValue(this.exact(0));
            throw new NumericError("division", Locale.Text("zero to a power that is not positive"));
        }
        return this.complexExp(this.complexBinary("*", b, this.complexLog(z)));
    }

    complexExp(z) {
        const m = this.increasing(z.iv, "Exp"), y = this.imOf(z);
        if (y.exact && y.lo.Sign === 0)
            return new NumericValue(m);
        return this.made(this.mul(m, this.trig(y, "Cos", 0)), this.mul(m, this.trig(y, "Sin", 0.5)));
    }

    /* ln|z| + i arg z, arg in (−π, π] */
    complexLog(z) {
        const im = this.imOf(z);
        if (z.iv.exact && z.iv.lo.Sign === 0 && im.exact && im.lo.Sign === 0)
            throw new NumericError("domain", Locale.Text("the logarithm of zero is not defined"));
        return this.made(this.log(this.modulus(z)), this.atan2(im, z.iv));
    }

    /* the principal root: √((|z| + a)/2) + i sgn(b) √((|z| − a)/2) */
    complexSqrt(z) {
        const a = z.iv, b = this.imOf(z), r = this.modulus(z);
        const two = this.exact(2);
        const re = this.sqrtAtLeast0(this.div(this.add(r, a), two));
        if (b.exact && b.lo.Sign === 0) {
            /* a real number: its root, or i times the root of its opposite */
            if (a.lo.Sign >= 0)
                return new NumericValue(this.sqrt(a));
            if (a.negative)
                return this.made(this.exact(0), this.sqrt(this.neg(a)));
            throw new NumericUnsure(Locale.Text("a square root of a value that may be negative"));
        }
        if (b.positive || b.negative) {
            const size = this.sqrtAtLeast0(this.div(this.sub(r, a), two));
            return this.made(re, b.positive ? size : this.neg(size));
        }
        if (a.positive)
            return this.made(re, this.div(b, this.mul(two, re)));
        throw new NumericUnsure(Locale.Text("a square root near its cut"));
    }

    /* √ of a value that is 0 or more, its interval rounded a hair below 0 */
    sqrtAtLeast0(iv) {
        if (iv.lo.Sign < 0)
            iv = new Interval(new BigFloat(0, this.bits), iv.hi.Sign < 0 ? new BigFloat(0, this.bits)
                                                                          : iv.hi);
        return this.sqrt(iv);
    }

    /* the complex functions, from exp, ln and √ */
    complexTrig(z, name) {
        const a = z.iv, b = this.imOf(z);
        const sinA = this.trig(a, "Sin", 0.5), cosA = this.trig(a, "Cos", 0);
        const sinhB = this.sinh(b), coshB = this.cosh(b);
        if (name === "sin")
            return this.made(this.mul(sinA, coshB), this.mul(cosA, sinhB));
        return this.made(this.mul(cosA, coshB), this.neg(this.mul(sinA, sinhB)));
    }

    complexHyperbolic(z, name) {
        const a = z.iv, b = this.imOf(z);
        const sinB = this.trig(b, "Sin", 0.5), cosB = this.trig(b, "Cos", 0);
        if (name === "sinh")
            return this.made(this.mul(this.sinh(a), cosB), this.mul(this.cosh(a), sinB));
        return this.made(this.mul(this.cosh(a), cosB), this.mul(this.sinh(a), sinB));
    }

    pi() {
        return new Interval(BigFloat.Pi(this.bits, "Down"), BigFloat.Pi(this.bits, "Up"));
    }

    complexOf(re, im) {
        return NumericValue.complex(this.exact(re), this.exact(im));
    }

    /* a whole number written exactly, small enough to count with (gcd,
     * lcm, binomial take those) */
    whole(iv, name) {
        if (!iv.integer)
            throw new NumericError("domain", Locale.Text("{0} takes whole numbers", name));
        const n = iv.lo.ToNumber();
        if (Math.abs(n) > 9007199254740991)
            throw new NumericError("function", Locale.Text("{0} of numbers this large is the calculator's", name));
        return n;
    }

    /* mod (floored: the sign of n) and rem (truncated: the sign of a):
     * a - n q with q = a/n rounded, which must be one whole number over
     * the interval -- near a jump more bits are asked for. */
    remainder(a, n, how) {
        if (n.touchesZero) {
            if (n.exact)
                throw new NumericError("division", Locale.Text("division by zero"));
            throw new NumericUnsure(Locale.Text("a modulus that may be zero"));
        }
        const q = this.div(a, n);
        const qlo = q.lo.Round(how), qhi = q.hi.Round(how);
        if (!qlo.Equals(qhi))
            throw new NumericUnsure(Locale.Text("a remainder at its jump"));
        return this.sub(a, this.mul(n, Interval.point(qlo)));
    }

    /* n choose k, exactly while the bits hold it: each step c (n-k+i)/i is
     * a whole number. */
    binomial(n, k) {
        if (k < 0 || n < 0 || k > n)
            return this.exact(0);
        k = Math.min(k, n - k);
        if (k > 100000)
            throw new NumericError("function", Locale.Text("binomial of numbers this large is the calculator's"));
        let lo = new BigFloat(1, this.bits), hi = lo;
        for (let i = 1; i <= k; i++) {
            lo = lo.Mul(n - k + i, this.bits, "Down").Div(i, this.bits, "Down");
            hi = hi.Mul(n - k + i, this.bits, "Up").Div(i, this.bits, "Up");
        }
        return new Interval(lo, hi);
    }

    /* sgn: -1, 0 or 1; across 0 it is not settled. */
    sign(a) {
        if (a.positive)
            return this.exact(1);
        if (a.negative)
            return this.exact(-1);
        if (a.exact)
            return this.exact(0);
        throw new NumericUnsure(Locale.Text("a sign too close to zero"));
    }

    /* frac: x - trunc(x), one piece of it over the interval */
    fraction(a) {
        const t = this.rounding(a, "Zero");
        if (!t.lo.Equals(t.hi))
            throw new NumericUnsure(Locale.Text("a fractional part at its jump"));
        return this.sub(a, t);
    }

    static least(values) {
        let m = values[0];
        for (const v of values)
            if (v.Compare(m) < 0)
                m = v;
        return m;
    }

    static most(values) {
        let m = values[0];
        for (const v of values)
            if (v.Compare(m) > 0)
                m = v;
        return m;
    }

    static isEven(k) {
        return ((k % 2) + 2) % 2 === 0;
    }
}

/* One-argument functions that keep a unit, its dimensions times `power`. */
NumericRun.keepsUnit = {
    sqrt: { power: 0.5, f: (r, a) => r.sqrt(a) },
    cbrt: { power: 1 / 3, f: (r, a) => r.root(a, r.exact(3)) },
    abs: { power: 1, f: (r, a) => r.abs(a) },
    floor: { power: 1, f: (r, a) => r.rounding(a, "Down") },
    ceil: { power: 1, f: (r, a) => r.rounding(a, "Up") },
    round: { power: 1, f: (r, a) => r.rounding(a, "Away") },
    trunc: { power: 1, f: (r, a) => r.rounding(a, "Zero") },
    frac: { power: 1, f: (r, a) => r.fraction(a) }
};

/* One-argument functions of a number, by the names Compiled reads, as
 * Qalculate did. */
/* The functions of a complex value (or of a real one past its real
 * domain), principal branches as Mathcad's, Qalculate's and mpmath's. */
NumericRun.complexUnary = {
    sqrt: (r, z) => r.complexSqrt(z),
    exp: (r, z) => r.complexExp(z),
    ln: (r, z) => r.complexLog(z),
    log: (r, z) => r.complexLog(z),
    log10: (r, z) => r.complexBinary("/", r.complexLog(z), new NumericValue(r.log(r.exact(10)))),
    log2: (r, z) => r.complexBinary("/", r.complexLog(z), new NumericValue(r.log(r.exact(2)))),
    sin: (r, z) => r.complexTrig(z, "sin"),
    cos: (r, z) => r.complexTrig(z, "cos"),
    tan: (r, z) => r.complexBinary("/", r.complexTrig(z, "sin"), r.complexTrig(z, "cos")),
    cot: (r, z) => r.complexBinary("/", r.complexTrig(z, "cos"), r.complexTrig(z, "sin")),
    sec: (r, z) => r.complexBinary("/", new NumericValue(r.exact(1)), r.complexTrig(z, "cos")),
    csc: (r, z) => r.complexBinary("/", new NumericValue(r.exact(1)), r.complexTrig(z, "sin")),
    sinh: (r, z) => r.complexHyperbolic(z, "sinh"),
    cosh: (r, z) => r.complexHyperbolic(z, "cosh"),
    tanh: (r, z) => r.complexBinary("/", r.complexHyperbolic(z, "sinh"),
                                    r.complexHyperbolic(z, "cosh")),
    /* −i ln(iz + √(1 − z²)) */
    asin: (r, z) => NumericRun.complexAsin(r, z),
    arcsin: (r, z) => NumericRun.complexAsin(r, z),
    /* π/2 − asin z */
    acos: (r, z) => r.complexBinary("-", new NumericValue(r.div(r.pi(), r.exact(2))),
                                    NumericRun.complexAsin(r, z)),
    arccos: (r, z) => r.complexBinary("-", new NumericValue(r.div(r.pi(), r.exact(2))),
                                      NumericRun.complexAsin(r, z)),
    /* (i/2)(ln(1 − iz) − ln(1 + iz)) */
    atan: (r, z) => NumericRun.complexAtan(r, z),
    arctan: (r, z) => NumericRun.complexAtan(r, z),
    /* ln(z + √(z² + 1)) */
    asinh: (r, z) => r.complexLog(r.complexBinary("+", z, r.complexSqrt(
        r.complexBinary("+", r.complexBinary("*", z, z), new NumericValue(r.exact(1)))))),
    /* ln(z + √(z + 1) √(z − 1)) */
    acosh: (r, z) => r.complexLog(r.complexBinary("+", z, r.complexBinary("*",
        r.complexSqrt(r.complexBinary("+", z, new NumericValue(r.exact(1)))),
        r.complexSqrt(r.complexBinary("-", z, new NumericValue(r.exact(1))))))),
    /* (ln(1 + z) − ln(1 − z)) / 2 */
    atanh: (r, z) => r.complexBinary("/", r.complexBinary("-",
        r.complexLog(r.complexBinary("+", new NumericValue(r.exact(1)), z)),
        r.complexLog(r.complexBinary("-", new NumericValue(r.exact(1)), z))),
        new NumericValue(r.exact(2)))
};

NumericRun.complexAsin = function (r, z) {
    const one = new NumericValue(r.exact(1)), i = r.complexOf(0, 1);
    const root = r.complexSqrt(r.complexBinary("-", one, r.complexBinary("*", z, z)));
    const inner = r.complexBinary("+", r.complexBinary("*", i, z), root);
    return r.complexBinary("*", r.complexOf(0, -1), r.complexLog(inner));
};

NumericRun.complexAtan = function (r, z) {
    const one = new NumericValue(r.exact(1)), i = r.complexOf(0, 1);
    const iz = r.complexBinary("*", i, z);
    const difference = r.complexBinary("-", r.complexLog(r.complexBinary("-", one, iz)),
                                       r.complexLog(r.complexBinary("+", one, iz)));
    return r.complexBinary("*", NumericValue.complex(r.exact(0), r.div(r.exact(1), r.exact(2))),
                           difference);
};

/* The functions of a matrix or a vector, given the values of their
 * arguments; identity takes a number, the rest a matrix somewhere. */
NumericRun.matrixCalls = {
    det: (r, [m]) => new NumericValue(r.gauss(NumericRun.oneMatrix(m, "det"), false).det),
    inverse: (r, [m]) => r.gauss(NumericRun.oneMatrix(m, "inverse"), true).inverse,
    transpose: (r, [m]) => {
        NumericRun.oneMatrix(m, "transpose");
        const [rows, columns] = m.shape, out = [];
        for (let j = 0; j < columns; j++) {
            const row = [];
            for (let i = 0; i < rows; i++)
                row.push(m.rows[i][j]);
            out.push(row);
        }
        return new NumericMatrix(out);
    },
    identity: (r, args) => {
        if (args.length !== 1 || args[0] instanceof NumericMatrix)
            throw new NumericError("unsupported", Locale.Text("identity takes a size"));
        const n = r.whole(r.plainArgument(args[0], "identity"), "identity");
        if (n < 1 || n > 64)
            throw new NumericError("unsupported", Locale.Text("an identity of that size"));
        return r.identityMatrix(n);
    },
    rows: (r, [m]) => new NumericValue(r.exact(NumericRun.oneMatrix(m, "rows").shape[0])),
    columns: (r, [m]) => new NumericValue(r.exact(NumericRun.oneMatrix(m, "columns").shape[1])),
    dimension: (r, [m]) => new NumericValue(r.exact(r.vector(m, "dimension").length)),
    dot: (r, args) => {
        const [u, v] = NumericRun.twoVectors(r, args, "dot");
        return r.total(u.map((x, i) => r.combine("*", x, v[i])));
    },
    cross: (r, args) => {
        const [u, v] = NumericRun.twoVectors(r, args, "cross");
        if (u.length !== 3)
            throw new NumericError("unsupported", Locale.Text("a cross product of vectors that are not 3D"));
        const term = (i, j) => r.sum(r.combine("*", u[i], v[j]), r.combine("*", u[j], v[i]), -1);
        const cells = [term(1, 2), term(2, 0), term(0, 1)];
        return new NumericMatrix(args[0].shape[0] === 1 ? [cells] : cells.map((x) => [x]));
    },
    norm: (r, args) => {
        const u = r.vector(NumericRun.oneMatrix(args[0], "norm"), "norm");
        const s = r.total(u.map((x) => r.combine("*", x, x)));
        return new NumericValue(r.sqrt(s.iv), s.dims.map((d) => Units.tidy(d / 2)));
    },
    mean: (r, args) => r.mean(r.vector(NumericRun.oneMatrix(args[0], "mean"), "mean")),
    median: (r, args) => r.median(r.vector(NumericRun.oneMatrix(args[0], "median"), "median")),
    var: (r, args) => r.variance(r.vector(NumericRun.oneMatrix(args[0], "var"), "var")),
    stdev: (r, args) => {
        const v = r.variance(r.vector(NumericRun.oneMatrix(args[0], "stdev"), "stdev"));
        return new NumericValue(r.sqrt(v.iv), v.dims.map((d) => Units.tidy(d / 2)));
    },
    min: (r, args) => r.extreme("min", NumericRun.cellsOf(args)),
    max: (r, args) => r.extreme("max", NumericRun.cellsOf(args))
};

NumericRun.oneMatrix = function (m, name) {
    if (!(m instanceof NumericMatrix))
        throw new NumericError("unsupported", Locale.Text("{0} takes a matrix", name));
    return m;
};

NumericRun.twoVectors = function (r, args, name) {
    if (args.length !== 2)
        throw new NumericError("unsupported", Locale.Text("{0} takes two vectors", name));
    const u = r.vector(args[0], name), v = r.vector(args[1], name);
    if (u.length !== v.length)
        throw new NumericError("unsupported", Locale.Text("{0} of vectors of different lengths", name));
    return [u, v];
};

/* every element of the arguments, numbers and matrices together */
NumericRun.cellsOf = function (args) {
    const out = [];
    for (const a of args)
        if (a instanceof NumericMatrix)
            out.push(...a.cells);
        else
            out.push(a);
    return out;
};

NumericRun.unary = {
    sgn: (r, a) => r.sign(a),
    sign: (r, a) => r.sign(a),
    factorial: (r, a) => r.factorial(a),
    exp: (r, a) => r.increasing(a, "Exp"),
    ln: (r, a) => r.log(a),
    log: (r, a) => r.log(a),
    log10: (r, a) => r.div(r.log(a), r.log(r.exact(10))),
    log2: (r, a) => r.div(r.log(a), r.log(r.exact(2))),
    sin: (r, a) => r.trig(a, "Sin", 0.5),
    cos: (r, a) => r.trig(a, "Cos", 0),
    tan: (r, a) => r.tan(a),
    sec: (r, a) => r.div(r.exact(1), r.trig(a, "Cos", 0)),
    csc: (r, a) => r.div(r.exact(1), r.trig(a, "Sin", 0.5)),
    cot: (r, a) => r.div(r.exact(1), r.tan(a)),
    asin: (r, a) => r.inverseTrig(a, "Asin"),
    acos: (r, a) => r.inverseTrig(a, "Acos"),
    atan: (r, a) => r.increasing(a, "Atan"),
    arcsin: (r, a) => r.inverseTrig(a, "Asin"),
    arccos: (r, a) => r.inverseTrig(a, "Acos"),
    arctan: (r, a) => r.increasing(a, "Atan"),
    sinh: (r, a) => r.sinh(a),
    /* sin(x)/x, 1 at 0 (the unnormalized sinc, as Compiled's) */
    sinc: (r, a) => {
        if (a.exact && a.lo.Sign === 0)
            return r.exact(1);
        if (a.lo.Sign <= 0 && a.hi.Sign >= 0)
            throw new NumericUnsure(Locale.Text("a sinc of a value that may be 0"));
        return r.div(r.trig(a, "Sin", 0.5), a);
    },
    cosh: (r, a) => r.cosh(a),
    tanh: (r, a) => r.tanh(a),
    asinh: (r, a) => r.asinh(a),
    acosh: (r, a) => r.acosh(a),
    atanh: (r, a) => r.atanh(a),
    gamma: (r, a) => Special.gamma(r, a),
    erf: (r, a) => Special.erf(r, a),
    erfc: (r, a) => Special.erfc(r, a),
    lambertw: (r, a) => Special.belowBranchPoint(r, a) ? Special.lambertwComplex(r, a, 0)
                                                       : Special.lambertw(r, a, 0),
    zeta: (r, a) => Special.zeta(r, a),
    Si: (r, a) => Special.si(r, a),
    Ci: (r, a) => Special.ci(r, a),
    Ei: (r, a) => Special.ei(r, a),
    li: (r, a) => Special.li(r, a),
    digamma: (r, a) => Special.digamma(r, a),
    airy: (r, a) => Special.airy(r, a)
};


/* One compilation: each node becomes { f, dims, affine, k }, `k` its value
 * when it does not depend on the variables (folded once). */
class NumericCompiler {
    constructor(variables, options) {
        this.variables = variables.map((v) => typeof v === "string" ? { name: v } : v);
        this.constant = options.constant || null;
        this.depth = 0;
    }

    compile(node) {
        const out = this.node(node, false);
        if (out.temperature)
            throw new NumericError("affine", Locale.Text("{0} stands after a number", out.temperature.text));
        const f = out.f;
        return { fn: f, dims: out.dims, affine: out.affine };
    }

    known(k, dims, affine) {
        return { f: () => k, dims: dims || Units.none(), affine: affine || null, k: k };
    }

    built(f, dims, parts, affine) {
        /* folded when every part is known */
        if (parts.every((p) => p.k !== undefined)) {
            const k = f([]);
            return this.known(k, dims, affine);
        }
        return { f: f, dims: dims || Units.none(), affine: affine || null };
    }

    node(n, unit) {
        if (!n)
            throw new NumericError("syntax", Locale.Text("an empty expression"));
        switch (n.type) {
        case "num": {
            const v = Number(n.text);
            if (!Number.isFinite(v))
                throw new NumericError("syntax", Locale.Text("'{0}' is not a number", n.text));
            return this.known(v);
        }
        case "group":
            return this.node(n.value, false);
        case "eval":
            return this.node(n.value, unit);
        case "sym":
        case "unit":
            return this.symbol(n.name, unit);
        case "unary": {
            const a = this.node(n.arg, false);
            if (n.op === "+")
                return a;
            if (n.op === "-" || n.op === "−") {
                this.notTemperature(a);
                Units.plain(a);
                const f = a.f;
                return this.built((v) => -f(v), a.dims.slice(), [a]);
            }
            break;
        }
        case "binary":
            return this.binary(n, unit);
        case "postfix":
            return this.postfix(n);
        case "call":
            return this.call(n);
        case "index":
            /* an element of a paper's vector or matrix at written indices,
             * c[2]: a constant of the paper as a name is */
            if (n.arg && n.arg.type === "sym" && (n.args || []).every((a) => a && a.type === "num") &&
                !this.variables.some((v) => v.name === n.arg.name)) {
                const paper = this.constant ? this.constant(MathAst.source(n)) : null;
                if (typeof paper === "number" && Number.isFinite(paper))
                    return this.known(paper);
                if (paper && typeof paper === "object" && Number.isFinite(paper.value))
                    return this.known(paper.value, (paper.dims || Units.none()).slice());
                throw new NumericError("name", Locale.Text("{0} is not defined", MathAst.source(n)));
            }
            break;
        }
        throw new NumericError("unsupported", Locale.Text("a compiled expression does not read {0} yet", n.type));
    }

    symbol(name, unit) {
        for (let i = 0; i < this.variables.length; i++) {
            const variable = this.variables[i];
            if (variable.name !== name)
                continue;
            if (!variable.unit)
                return { f: (v) => v[i], dims: Units.none(), affine: null };
            const u = Units.unit(variable.unit);
            const factor = u.factor, offset = u.offset;
            return { f: (v) => v[i] * factor + offset, dims: u.dims.slice(),
                     affine: u.affine };
        }
        /* a name the paper defines wins over a constant and a unit, as it
         * does in the calculator */
        const paper = this.constant ? this.constant(name) : null;
        if (typeof paper === "number" && Number.isFinite(paper))
            return this.known(paper);
        if (paper && typeof paper === "object" && Number.isFinite(paper.value))
            return this.known(paper.value, (paper.dims || Units.none()).slice());
        if (name === "pi" || name === "π")
            return this.known(Math.PI);
        if (name === "e")
            return this.known(Math.E);
        if (Dictionary.Has(Units.constants, name)) {
            const [value, unitText] = Dictionary.Get(Units.constants, name);
            const u = Units.unit(unitText);
            return this.known(value * u.factor, u.dims.slice());
        }
        if (Units.isUnit(name) && (unit || !Engine.symbolLetters.has(name))) {
            const u = Units.unit(name);
            const out = this.known(u.factor, u.dims.slice());
            if (u.affine)
                out.temperature = u;
            return out;
        }
        throw new NumericError("name", Locale.Text("{0} is not defined", name));
    }

    notTemperature(a) {
        if (a.temperature)
            throw new NumericError("affine", Locale.Text("{0} stands after a number", a.temperature.text));
    }

    binary(n, unit) {
        const op = n.op;
        const quantity = Engine.endsInNumber(n.left) ||
                         (!!n.left && Engine.writesQuantity(n.left));
        const rightUnit = op === "^" ? false
                        : unit || (quantity && ((op === "*" && n.implicit) || op === "/"));
        const a = this.node(n.left, op === "^" ? unit : false);
        const b = this.node(n.right, rightUnit);
        if (b.temperature && op === "*" && n.implicit && !a.temperature) {
            const written = n.left.type === "num" ||
                (n.left.type === "unary" && n.left.arg && n.left.arg.type === "num");
            if (!written || a.k === undefined || !a.dims.every((d) => d === 0))
                throw new UnitError("affine", Locale.Text("a temperature in {0} is not multiplied; write a product in K", b.temperature.text));
            const u = b.temperature;
            return this.known(a.k * u.factor + u.offset, u.dims.slice(), u.affine);
        }
        this.notTemperature(a);
        this.notTemperature(b);
        const f = a.f, g = b.f;
        const same = () => {
            /* a zero is any unit's: 0 = y1 + y2 - 1 m */
            const zero = (p, q) => p.k === 0 && !p.affine && !q.affine &&
                                   p.dims.every((d) => d === 0);
            if (zero(a, b) || zero(b, a))
                return;
            if (!Units.sameDims(a.dims, b.dims))
                throw new UnitError("mismatch", Locale.Text("the units do not match"));
        };
        switch (op) {
        case "+": case "-": case "−": {
            same();
            const sign = op === "+" ? 1 : -1;
            let affine = null;
            if (a.affine && b.affine) {
                if (sign > 0)
                    throw new UnitError("affine", Locale.Text("two temperatures in °C or °F do not add"));
            } else if (a.affine) {
                affine = a.affine;
            } else if (b.affine) {
                if (sign < 0)
                    throw new UnitError("affine", Locale.Text("a temperature in °C or °F is not subtracted from a difference"));
                affine = b.affine;
            }
            const dims = a.k === 0 && a.dims.every((d) => d === 0) ? b.dims : a.dims;
            return this.built(sign > 0 ? (v) => f(v) + g(v) : (v) => f(v) - g(v),
                              dims.slice(), [a, b], affine);
        }
        case "*": case "·": case "×":
            Units.plain(a, b);
            return this.built((v) => f(v) * g(v), a.dims.map((d, i) => d + b.dims[i]), [a, b]);
        case "/": case "÷": case "∕":
            Units.plain(a, b);
            return this.built((v) => f(v) / g(v), a.dims.map((d, i) => d - b.dims[i]), [a, b]);
        case "^": {
            Units.plain(a);
            if (!b.dims.every((d) => d === 0) || b.affine)
                throw new UnitError("mismatch", Locale.Text("an exponent has no unit"));
            let dims = Units.none();
            if (!a.dims.every((d) => d === 0)) {
                if (b.k === undefined)
                    throw new UnitError("mismatch", Locale.Text("a quantity with a unit takes a fixed power"));
                dims = a.dims.map((d) => Units.tidy(d * b.k));
            }
            return this.built((v) => Compiled.power(f(v), g(v)), dims, [a, b]);
        }
        case "<": case ">": case "<=": case ">=": case "!=": {
            same();
            const test = op === "<" ? (x, y) => x < y : op === ">" ? (x, y) => x > y
                       : op === "<=" ? (x, y) => x <= y : op === ">=" ? (x, y) => x >= y
                       : (x, y) => x !== y;
            return this.built((v) => test(f(v), g(v)) ? 1 : 0, Units.none(), [a, b]);
        }
        }
        throw new NumericError("unsupported", Locale.Text("the operator {0} is not numeric", op));
    }

    /* A function's argument has no unit (an angle is a number). */
    plain(a, name) {
        this.notTemperature(a);
        if (a.affine || !a.dims.every((d, i) => d === 0 || i === 7))
            throw new UnitError("mismatch", Locale.Text("{0} takes a number, not a quantity with a unit", name));
        return a.f;
    }

    postfix(n) {
        const a = this.node(n.arg, false);
        this.notTemperature(a);
        const f = a.f;
        if (n.op === "%") {
            Units.plain(a);
            return this.built((v) => f(v) / 100, a.dims.slice(), [a]);
        }
        if (n.op === "!") {
            this.plain(a, "a factorial");
            return this.built((v) => NumericCompiler.factorial(f(v)), Units.none(), [a]);
        }
        if (n.op === "!!") {
            this.plain(a, "a double factorial");
            return this.built((v) => NumericCompiler.doubleFactorial(f(v)), Units.none(), [a]);
        }
        throw new NumericError("unsupported", Locale.Text("the operator {0} is not numeric", n.op));
    }

    static factorial(x) {
        if (!(x >= 0) || Math.floor(x) !== x || x > 170)
            return NaN;
        let r = 1;
        for (let i = 2; i <= x; i++)
            r *= i;
        return r;
    }

    static doubleFactorial(x) {
        if (!(x >= 0) || Math.floor(x) !== x || x > 300)
            return NaN;
        let r = 1;
        for (let i = x; i > 1; i -= 2)
            r *= i;
        return r;
    }

    call(n) {
        const name = n.name, args = n.args;
        if (name === "if" && args.length === 3) {
            const c = this.plain(this.node(args[0], false), "if");
            const a = this.node(args[1], false), b = this.node(args[2], false);
            if (!Units.sameDims(a.dims, b.dims))
                throw new UnitError("mismatch", Locale.Text("the two branches of if have different units"));
            const f = a.f, g = b.f;
            return { f: (v) => {
                const t = c(v);
                return t !== t ? NaN : t !== 0 ? f(v) : g(v);
            }, dims: a.dims.slice(), affine: null };
        }
        /* a function the paper defines, written out with its arguments */
        if (Compiled.functions.has(name)) {
            const def = Compiled.functions.get(name);
            if (def.params.length !== args.length || this.depth > 8)
                throw new NumericError("function", Locale.Text("{0} takes {1} arguments", name, def.params.length));
            const bound = new Map();
            def.params.forEach((p, k) => bound.set(p, args[k]));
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
            this.depth++;
            try {
                return this.node(put(def.node), false);
            } finally {
                this.depth--;
            }
        }
        const parts = args.map((arg) => this.node(arg, false));
        if (parts.length === 2) {
            const [a, b] = parts;
            if (name === "log") {
                const f = this.plain(a, "log"), g = this.plain(b, "log");
                return this.built((v) => Math.log(f(v)) / Math.log(g(v)), Units.none(), parts);
            }
            if (name === "atan2") {
                if (!Units.sameDims(a.dims, b.dims))
                    throw new UnitError("mismatch", Locale.Text("atan2 takes two values of one unit"));
                const f = a.f, g = b.f;
                return this.built((v) => Math.atan2(f(v), g(v)), Units.none(), parts);
            }
            const two = Dictionary.Get(NumericCompiler.binary, name);
            if (two) {
                /* hypot, mod and rem take one unit and keep it; the rest
                 * take numbers */
                const keeps = name === "hypot" || name === "mod" || name === "rem";
                if (keeps) {
                    Units.plain(a, b);
                    if (!Units.sameDims(a.dims, b.dims))
                        throw new UnitError("mismatch", Locale.Text("{0} takes two values of one unit", name));
                } else {
                    this.plain(a, name);
                    this.plain(b, name);
                }
                const f = a.f, g = b.f;
                return this.built((v) => two(f(v), g(v)), keeps ? a.dims.slice() : Units.none(),
                                  parts);
            }
            if (name === "root") {
                Units.plain(a);
                const g = this.plain(b, "root");
                let dims = Units.none();
                if (!a.dims.every((d) => d === 0)) {
                    if (b.k === undefined)
                        throw new UnitError("mismatch", Locale.Text("a root of a quantity takes a fixed index"));
                    dims = a.dims.map((d) => Units.tidy(d / b.k));
                }
                const root = Compiled.call("root", [a.f, (v) => g(v)]);
                return this.built((v) => root(v, 0, 0), dims, parts);
            }
        }
        if ((name === "min" || name === "max") && parts.length >= 1) {
            for (const part of parts) {
                this.notTemperature(part);
                Units.plain(part);
                if (!Units.sameDims(parts[0].dims, part.dims))
                    throw new UnitError("mismatch", Locale.Text("{0} takes values of one unit", name));
            }
            const fs = parts.map((p) => p.f);
            const pick = name === "min" ? Math.min : Math.max;
            return this.built((v) => pick(...fs.map((f) => f(v))), parts[0].dims.slice(), parts);
        }
        if (parts.length === 1) {
            const a = parts[0];
            this.notTemperature(a);
            const keep = Dictionary.Get(NumericCompiler.keepsUnit, name);
            if (keep) {
                Units.plain(a);
                const f = a.f, h = Dictionary.Get(Compiled.unary, name) ||
                                   Dictionary.Get(NumericCompiler.more, name);
                return this.built((v) => h(f(v)), a.dims.map((d) => Units.tidy(d * keep)), parts);
            }
            const h = Dictionary.Get(Compiled.unary, name) ||
                      Dictionary.Get(NumericCompiler.more, name);
            if (h) {
                const f = this.plain(a, name);
                return this.built((v) => h(f(v)), Units.none(), parts);
            }
        }
        throw new NumericError("function", Locale.Text("{0} is not a numeric function{1}", name, (args.length ? " of " + args.length + " argument" +
                                (args.length === 1 ? "" : "s") : "")));
    }
}

/* The functions that keep a unit, and the power its dimensions take. */
NumericCompiler.keepsUnit = { sqrt: 0.5, cbrt: 1 / 3, abs: 1, floor: 1, ceil: 1, round: 1,
                              trunc: 1, frac: 1 };

/* Functions Compiled does not have, in doubles, with Numeric's meanings. */
NumericCompiler.more = {
    trunc: (v) => Math.trunc(v),
    frac: (v) => v - Math.trunc(v),
    sgn: (v) => Math.sign(v),
    sign: (v) => Math.sign(v),
    factorial: (v) => NumericCompiler.factorial(v),
    doubleFactorial: (v) => NumericCompiler.doubleFactorial(v)
};
NumericCompiler.binary = {
    hypot: (a, b) => Math.hypot(a, b),
    beta: (a, b) => Special.betaDouble(a, b),
    besselj: (n, x) => Special.besseljDouble(n, x),
    bessely: (n, x) => Special.besselyDouble(n, x),
    lambertw: (x, k) => Special.lambertwDouble(x, k),
    mod: (a, n) => n === 0 ? NaN : a - n * Math.floor(a / n),
    rem: (a, n) => n === 0 ? NaN : a - n * Math.trunc(a / n),
    gcd: (a, b) => {
        if (Math.floor(a) !== a || Math.floor(b) !== b)
            return NaN;
        let p = Math.abs(a), q = Math.abs(b);
        while (q) {
            const t = p % q;
            p = q;
            q = t;
        }
        return p;
    },
    lcm: (a, b) => {
        const g = NumericCompiler.binary.gcd(a, b);
        return g !== g ? NaN : g === 0 ? 0 : Math.abs(a / g * b);
    },
    binomial: (n, k) => {
        if (Math.floor(n) !== n || Math.floor(k) !== k)
            return NaN;
        if (k < 0 || k > n)
            return 0;
        k = Math.min(k, n - k);
        let c = 1;
        for (let i = 1; i <= k; i++)
            c = c * (n - k + i) / i;
        return Math.round(c);
    }
};
