/*
 * Units -- quantities with units, without Qalculate.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A quantity is a value in SI and its dimensions: eight exponents, the seven
 * SI base dimensions and the angle.  The angle counts as dimensionless when
 * two quantities are compared (1 rad + 1 is 2 rad), and is kept so a result
 * can still say rad and a rate converts between turns and radians (1 rpm is
 * 1/60 Hz, 1 Hz is 2π rad/s).  The unit a source wrote does
 * not decide the unit a result is shown in: `Units.format` writes it in a
 * unit system (SI, CGS or US), with the system's named unit when one has the
 * dimensions (N, J, Pa...), and engineering prefixes only when asked.  `to`
 * is `Units.convert`, and always wins.
 *
 * °C and °F are affine: a quantity in one remembers its scale.  It takes a
 * difference (another temperature subtracted, a difference in K added or
 * subtracted) and a conversion; any other operation is an error, since
 * 2 × 20 °C has no single meaning.
 *
 * Errors are UnitError, with a `kind` the evaluator words for the paper:
 * "syntax", "unknown", "mismatch" (a sum), "conversion" (a `to`) and
 * "affine" (a temperature in °C or °F used in a product).
 */
"use strict";

export class UnitError extends Error {
    constructor(kind, message) {
        super(message);
        this.kind = kind;
    }
}

/* A value in SI, its dimensions, and the scale of an affine temperature
 * ("°C", "°F") or null. */
export class Quantity {
    constructor(value, dims, affine) {
        this.value = value;
        this.dims = dims;
        this.affine = affine || null;
    }
}

export class Units {

    /* A unit expression (`m/s^2`, `kg*m^2/s^2`, `kN m`, `°C`, `1/s`):
     * { dims, factor, exact, offset, offsetExact, affine, text }, `exact`
     * and `offsetExact` the factor and offset as exact text for `Numeric`.
     * Throws UnitError. */
    static unit(text) {
        const source = String(text === undefined || text === null ? "" : text).trim();
        if (!source)
            throw new UnitError("syntax", Locale.Text("no unit"));
        const cache = Units.unitCache || (Units.unitCache = new Map());
        if (cache.has(source))
            return cache.get(source);
        const parser = new UnitParser(source);
        const unit = parser.expression();
        if (!parser.end())
            throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", source));
        if (unit.affine && unit.composite)
            throw new UnitError("affine", Locale.Text("°C and °F stand alone in a unit; write a product or a power in K"));
        const out = { dims: unit.dims, factor: unit.factor, exact: unit.exact,
                      offset: unit.offset || 0, offsetExact: unit.offsetExact || "0",
                      affine: unit.affine || null, text: source };
        cache.set(source, out);
        return out;
    }

    /* Whether `name` is one unit symbol, with a prefix or not (`kg`, `kN`,
     * `μm`, `kWh`); a symbol the table has wins over a prefix (`min`,
     * `mol`, `mi`, `cd`, `ha`). */
    static isUnit(name) {
        return Units.symbol(String(name || "")) !== null;
    }

    /* `value` in `unitText` (or a plain number when there is no unit). */
    static quantity(value, unitText) {
        if (unitText === undefined || unitText === null || unitText === "")
            return new Quantity(Number(value), Units.none(), null);
        const unit = Units.unit(unitText);
        return new Quantity(Number(value) * unit.factor + unit.offset,
                            unit.dims.slice(), unit.affine);
    }

    static add(a, b) {
        return Units.sum(a, b, 1);
    }

    static subtract(a, b) {
        return Units.sum(a, b, -1);
    }

    static multiply(a, b) {
        Units.plain(a, b);
        return new Quantity(a.value * b.value,
                            a.dims.map((d, i) => d + b.dims[i]), null);
    }

    static divide(a, b) {
        Units.plain(a, b);
        return new Quantity(a.value / b.value,
                            a.dims.map((d, i) => d - b.dims[i]), null);
    }

    /* `a` to a plain-number power (a square root is 0.5). */
    static power(a, exponent) {
        Units.plain(a);
        const n = Number(exponent);
        return new Quantity(Math.pow(a.value, n),
                            a.dims.map((d) => Units.tidy(d * n)), null);
    }

    static negate(a) {
        Units.plain(a);
        return new Quantity(-a.value, a.dims.slice(), null);
    }

    /* `quantity` in the unit `target` (`ft`, `km/h`, `°C`), or in SI base
     * units for "base": { value, unit }.  An angle rate converted to a
     * frequency is in turns: `1 rpm to Hz` is 1/60 Hz, and `1 Hz to rad/s`
     * is 2π rad/s.  Other angles a target does not carry stay as rad, and a
     * plain number to a pure angle is read in radians. */
    static convert(quantity, target) {
        if (String(target).trim() === "base")
            return Units.composed(quantity, Units.systems.SI, false, true);
        const unit = Units.unit(target);
        if (!Units.sameDims(quantity.dims, unit.dims))
            throw new UnitError("conversion", Locale.Text("cannot convert {0} to {1}", Units.dimsText(quantity.dims), unit.text));
        if (unit.affine)
            return { value: (quantity.value - unit.offset) / unit.factor,
                     unit: unit.text };
        const qa = quantity.dims[7], ua = unit.dims[7];
        const plain = quantity.dims.every((d) => d === 0);
        const pureAngle = ua === 1 && unit.dims.slice(0, 7).every((d) => d === 0);
        /* a plain number to a pure angle is in radians (asin(1) to ° is 90°) */
        if (plain && pureAngle)
            return { value: quantity.value / unit.factor, unit: unit.text };
        /* an angle rate to a frequency counts turns, not radians */
        if (qa === 1 && ua === 0)
            return { value: quantity.value / unit.factor / (2 * Math.PI),
                     unit: unit.text };
        if (qa === 0 && ua === 1)
            return { value: quantity.value * 2 * Math.PI / unit.factor,
                     unit: unit.text };
        const angle = qa - ua;
        return { value: quantity.value / unit.factor,
                 unit: angle ? Units.joinUnits([[unit.text, 1, true], ["rad", angle]])
                             : unit.text };
    }

    /* `quantity` as the paper shows it: { value, unit }, `unit` in source
     * syntax ("" for a plain number).  options: system "SI" (default),
     * "CGS" or "US"; prefixes true for an engineering prefix on a named
     * unit alone (3 kPa rather than 3000 Pa). */
    static format(quantity, options) {
        const opts = options || {};
        const system = Dictionary.Has(Units.systems, opts.system || "SI")
                     ? Dictionary.Get(Units.systems, opts.system || "SI")
                     : Units.systems.SI;
        return Units.composed(quantity, system, !!opts.prefixes, false);
    }

    /* A physical constant the paper knows by name (c, G, ℊ) as a
     * Quantity, or null.  Engine.symbolSource keeps these letters' meaning;
     * any other constant a paper wants, it defines. */
    static constant(name) {
        if (!Dictionary.Has(Units.constants, name))
            return null;
        const [value, unit] = Dictionary.Get(Units.constants, name);
        return Units.quantity(value, unit);
    }

    /* The catalog's quantity name for some dimensions ("Force", "Speed"),
     * or "". */

    // ------------------------------------------------------------ inside

    static none() {
        return [0, 0, 0, 0, 0, 0, 0, 0];
    }

    /* The dimensions are the same, the angle aside. */
    static sameDims(a, b) {
        for (let i = 0; i < 7; i++)
            if (Math.abs(a[i] - b[i]) > 1e-9)
                return false;
        return true;
    }

    /* A unit as a result writes it, in Qalculate's spelling: `kg⋅m`,
     * `m ∕ s²`, `s⁻¹` -- a product dot, a spaced division slash and
     * superscript powers. */
    static spelled(unit) {
        const text = String(unit || "");
        if (!text)
            return "";
        const superscript = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵",
                              "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };
        let out = "";
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "^") {
                let j = i + 1, power = "";
                while (j < text.length && (text[j] === "-" || (text[j] >= "0" && text[j] <= "9"))) {
                    power += text[j];
                    j++;
                }
                /* a decimal power or a bracket (`^(1/2)`) keeps its caret */
                if (power && !(j < text.length && text[j] === ".")) {
                    for (const d of power)
                        out += Dictionary.Get(superscript, d);
                    i = j - 1;
                    continue;
                }
                out += c;
            } else if (c === "*") {
                out += "⋅";
            } else if (c === "/") {
                out += " ∕ ";
            } else {
                out += c;
            }
        }
        return out;
    }

    /* An exact factor's text as a double: numbers, pi, * / ^ and brackets. */
    static number(text) {
        const f = Compiled.of(text, () => null);
        const v = f ? f(0, 0, 0) : null;
        if (v === null)
            throw new UnitError("syntax", Locale.Text("the factor '{0}' is not a number", text));
        return v;
    }

    static tidy(x) {
        const r = Math.round(x);
        return Math.abs(x - r) < 1e-9 ? r : x;
    }

    static plain(a, b) {
        if ((a && a.affine) || (b && b.affine))
            throw new UnitError("affine", Locale.Text("a temperature in °C or °F only takes a difference or a conversion with to; write a product in K"));
    }

    static sum(a, b, sign) {
        if (!Units.sameDims(a.dims, b.dims))
            throw new UnitError("mismatch", Locale.Text("the units do not match"));
        const value = a.value + sign * b.value;
        if (a.affine && b.affine) {
            if (sign > 0)
                throw new UnitError("affine", Locale.Text("two temperatures in °C or °F do not add; subtract them for a difference"));
            return new Quantity(value, a.dims.slice(), null);
        }
        if (a.affine)
            return new Quantity(value, a.dims.slice(), a.affine);
        if (b.affine) {
            if (sign < 0)
                throw new UnitError("affine", Locale.Text("a temperature in °C or °F is not subtracted from a difference"));
            return new Quantity(value, a.dims.slice(), b.affine);
        }
        return new Quantity(value, a.dims.slice(), null);
    }

    /* A symbol of the table, or one with a prefix: { dims, factor, offset,
     * affine, root, prefix } or null. */
    static symbol(name) {
        if (!name)
            return null;
        const table = Units.table();
        if (Dictionary.Has(table, name))
            return Dictionary.Get(table, name);
        for (const prefix of Units.prefixOrder) {
            if (name.length <= prefix.length || name.indexOf(prefix) !== 0)
                continue;
            const root = name.slice(prefix.length);
            if (!Dictionary.Has(table, root))
                continue;
            const unit = Dictionary.Get(table, root);
            if (!unit.prefixable)
                continue;
            const scale = Dictionary.Get(Units.prefixes, prefix);
            return { dims: unit.dims, factor: unit.factor * scale,
                     exact: "(" + unit.exact + ")*1e" + Math.round(Math.log10(scale)),
                     offset: 0, offsetExact: "0", affine: null, root: root,
                     prefix: prefix, prefixable: false, kept: unit.kept || null };
        }
        return null;
    }

    /* Every symbol of `UnitCatalog`, its definition read in the units above
     * it: { dims, factor, exact, offset, offsetExact, affine, prefixable,
     * root, prefix }.  A symbol twice is the catalog's mistake. */
    static table() {
        if (Units.symbols)
            return Units.symbols;
        const out = {};
        /* in place while it is built: a definition reads the rows above */
        Units.symbols = out;
        try {
            for (const row of UnitCatalog.rows) {
                const def = Units.definition(row.definition);
                const affine = row.offset !== null;
                for (const symbol of row.symbols) {
                    if (Dictionary.Has(out, symbol))
                        throw new Error(Locale.Text("UnitCatalog: {0} is defined twice", symbol));
                    out[symbol] = { dims: def.dims,
                                    /* the double nearest the exact factor, when asked */
                                    get factor() {
                                        if (this.double === undefined)
                                            this.double = Units.nearest(this.exact);
                                        return this.double;
                                    },
                                    exact: def.exact,
                                    offset: affine ? Units.number(row.offset) : 0,
                                    offsetExact: affine ? row.offset : "0",
                                    affine: affine ? row.symbols[0] : null,
                                    prefixable: row.prefixable, kept: row.kept,
                                    root: symbol, prefix: "" };
                }
            }
        } catch (error) {
            Units.symbols = null;
            throw error;
        }
        /* the units a person defines, after the catalog's: one that cannot
         * be read or takes a symbol already there is its own error, not the
         * table's */
        Units.extraErrors = new Map();
        for (const unit of Units.extra) {
            const fail = (why) => Units.extraErrors.set(unit.symbol, why);
            if (!new Regex(/^[^\s\d*\/^()\[\]°.,;:=+\-]{2,}$/).IsMatch(unit.symbol)) {
                fail(Locale.Text("\"{0}\" is not a unit symbol: two or more letters, no digits", unit.symbol));
                continue;
            }
            if (Units.symbol(unit.symbol) !== null) {
                fail(Locale.Text("{0} is a unit already", unit.symbol));
                continue;
            }
            let def;
            try {
                def = Units.definition(unit.definition);
            } catch (error) {
                fail(Locale.Text("{0}: \"{1}\" is not numbers and units", unit.symbol, unit.definition));
                continue;
            }
            out[unit.symbol] = { dims: def.dims,
                                 get factor() {
                                     if (this.double === undefined)
                                         this.double = Units.nearest(this.exact);
                                     return this.double;
                                 },
                                 exact: def.exact, offset: 0, offsetExact: "0",
                                 affine: null, prefixable: false, kept: null,
                                 root: unit.symbol, prefix: "", user: true };
        }
        return out;
    }

    /* The units a person defines -- a paper's `1 nudo := 1852 m/h`, Insert >
     * Unit's own -- after the catalog's: [{ symbol, definition, name,
     * quantity, from }] in order, each read in the catalog's units and the
     * ones before it.  Every cache built on the table starts again. */
    static defineUnits(list) {
        const next = (list || []).filter((u) => u && u.symbol && u.definition)
            .map((u) => ({ symbol: String(u.symbol).trim(), definition: String(u.definition).trim(),
                           name: String(u.name || ""), quantity: String(u.quantity || ""),
                           from: String(u.from || "") }));
        const signature = next.length ? JSON.stringify(next) : "";
        if (signature === Units.extraSignature)
            return;
        Units.extra = next;
        Units.extraSignature = signature;
        Units.symbols = null;
        Units.unitCache = null;
        Units.extraErrors = new Map();
        if (typeof Catalog !== "undefined")
            Catalog.unitList = null;
        if (typeof StepSource !== "undefined")
            StepSource.atoms = null;
        if (typeof Engine !== "undefined")
            Engine.quantityByDims = null;
    }

    /* Why a unit a person defined is not in the table, or "". */
    static extraError(symbol) {
        Units.table();
        return Units.extraErrors && Units.extraErrors.has(symbol) ? Units.extraErrors.get(symbol) : "";
    }

    /* The double nearest an exact factor's text: Numeric's, rounded once
     * (550 ft*lbf/s is 745.69987158227022 W to the last bit; a double at
     * each step of the definition is one bit off), or the doubles' when
     * Numeric is not there. */
    static nearest(text) {
        if (typeof Numeric !== "undefined") {
            try {
                const r = Numeric.evaluate(MathAst.parse(text), { digits: 17 });
                return r.si.lo.Add(r.si.hi, 256).Div(2, 256).ToNumber();
            } catch (error) {
                /* the doubles' */
            }
        }
        return Units.number(text);
    }

    /* A catalog definition (`lbf/in^2`, `648000/pi au`, `0.001 [M]`) as
     * { dims, exact }: numbers, pi, the units above it (with a prefix),
     * base dimensions in brackets, * / ^ and brackets, a space a product. */
    static definition(text) {
        const tokens = new Regex(/\[[^\]]*\]|[0-9]+(?:\.[0-9]+)?(?:e[-+]?[0-9]+)?|[A-Za-zµμΩÅ°À-ÖØ-öø-ÿ_]+|[*\/^()-]/g)
            .Matches(text).map((m) => m.Value);
        let at = 0;
        const fail = () => {
            throw new Error(Locale.Text("UnitCatalog: cannot read the definition '{0}'", text));
        };
        const product = (a, b, op) => ({
            exact: "(" + a.exact + ")" + op + "(" + b.exact + ")",
            dims: a.dims.map((d, i) => op === "*" ? d + b.dims[i] : d - b.dims[i])
        });
        const factor = () => {
            const t = tokens[at++];
            if (t === undefined)
                fail();
            if (t === "(") {
                const inner = expression();
                if (tokens[at++] !== ")")
                    fail();
                return inner;
            }
            if (t[0] === "[")
                return { exact: "1", dims: Units.dimsOf(t.slice(1, -1)) };
            if (new Regex(/^[0-9]/).IsMatch(t))
                return { exact: t, dims: Units.none() };
            if (t === "pi")
                return { exact: "pi", dims: Units.none() };
            const unit = Units.symbol(t);
            if (!unit)
                fail();
            return { exact: unit.exact, dims: unit.dims.slice() };
        };
        const power = () => {
            const base = factor();
            if (tokens[at] !== "^")
                return base;
            at++;
            let sign = 1;
            if (tokens[at] === "-") {
                sign = -1;
                at++;
            }
            const n = sign * Number(tokens[at++]);
            if (!Number.isFinite(n))
                fail();
            return { exact: "(" + base.exact + ")^(" + n + ")", dims: base.dims.map((d) => d * n) };
        };
        const expression = () => {
            let out = power();
            for (;;) {
                const t = tokens[at];
                if (t === "*" || t === "/") {
                    at++;
                    out = product(out, power(), t);
                } else if (t !== undefined && t !== ")") {
                    out = product(out, power(), "*");
                } else {
                    return out;
                }
            }
        };
        const out = expression();
        if (at !== tokens.length)
            fail();
        return out;
    }

    /* "M L^2 T^-2" as eight exponents. */
    static dimsOf(text) {
        const dims = Units.none();
        for (const part of String(text).split(" ")) {
            if (!part)
                continue;
            const at = part.indexOf("^");
            const name = at < 0 ? part : part.slice(0, at);
            const power = at < 0 ? 1 : Number(part.slice(at + 1));
            dims[Units.dimensionNames.indexOf(name)] += power;
        }
        return dims;
    }

    static dimsText(dims) {
        return Units.joinUnits(Units.dimensionNames.map((name, i) =>
            [name, dims[i]]).filter((pair) => pair[1] !== 0)) || "1";
    }

    /* [[symbol, power], ...] as source text: kg*m/s^2, kg/(m*s^2), 1/s.
     * A third element true keeps a symbol that is already an expression
     * (a `to` target) in parentheses when it is divided. */
    static joinUnits(pairs) {
        const write = (symbol, power, group) => {
            const p = Math.abs(power);
            const base = group && p !== 1 && Units.compound(symbol)
                       ? "(" + symbol + ")" : symbol;
            return p === 1 ? base : base + "^" + Units.exponentText(p);
        };
        const up = [];
        const down = [];
        for (const [symbol, power, group] of pairs) {
            if (power > 0)
                up.push(write(symbol, power, group));
            else if (power < 0)
                down.push(write(symbol, power, group));
        }
        if (!down.length)
            return up.join("*");
        const top = up.length ? up.join("*") : "1";
        return top + "/" + (down.length > 1 ? "(" + down.join("*") + ")"
                                            : down[0]);
    }

    /* A unit text that is a product or a quotient, not one symbol. */
    static compound(text) {
        for (const c of "*/ ")
            if (text.indexOf(c) >= 0)
                return true;
        return false;
    }

    static exponentText(p) {
        if (Number.isInteger(p))
            return String(p);
        for (let q = 2; q <= 12; q++) {
            const n = p * q;
            if (Math.abs(n - Math.round(n)) < 1e-9)
                return "(" + Math.round(n) + "/" + q + ")";
        }
        return String(p);
    }

    /* The quantity written in `system`: its named unit, a named unit times
     * one base power, or the bases; `base` forces the bases. */
    static composed(quantity, system, prefixes, base) {
        if (quantity.affine && !base) {
            const temperature = Units.symbol(system.base[4]);
            return { value: quantity.value / temperature.factor,
                     unit: system.base[4] };
        }
        const dims = quantity.dims;
        const angle = dims[7];
        const rest = dims.slice(0, 7).concat([0]);
        const factorOf = (pairs) => {
            let f = 1;
            for (const [symbol, power] of pairs)
                f *= Math.pow(Units.symbol(symbol).factor, power);
            return f;
        };
        const bases = [];
        for (const i of [1, 0, 2, 3, 4, 5, 6])
            if (rest[i] !== 0)
                bases.push([system.base[i], rest[i]]);
        let pairs = bases;
        if (!base) {
            const named = Units.named(rest, system, angle);
            if (named)
                pairs = named;
        }
        if (angle)
            pairs = pairs.concat([["rad", angle]]);
        let value = quantity.value / factorOf(pairs);
        let unit = Units.joinUnits(pairs);
        if (prefixes && pairs.length === 1 && pairs[0][1] === 1)
            [value, unit] = Units.prefixed(value, pairs[0][0]);
        return { value: value, unit: unit };
    }

    /* The system's named unit with these dimensions, or a named unit times
     * one base power when that is shorter than the bases (W/m^2, Pa*s). */
    static named(dims, system, angle) {
        const key = dims.join(",");
        let count = 0;
        for (let i = 0; i < 7; i++)
            if (dims[i] !== 0)
                count++;
        if (count === 0)
            return null;
        /* one base dimension is written as the base, except 1/s: Hz, unless
         * an angle is there (rad/s, not Hz·rad) */
        if (count === 1)
            return key === Units.dimsOf("T^-1").join(",") && !angle
                 ? [[system.named.indexOf("Hz") >= 0 ? "Hz" : "s", 1]] : null;
        for (const symbol of system.named)
            if (Units.symbol(symbol).dims.join(",") === key)
                return [[symbol, 1]];
        for (const symbol of system.named) {
            const residual = dims.map((d, i) => Units.tidy(d - Units.symbol(symbol).dims[i]));
            const left = [];
            for (let i = 0; i < 7; i++)
                if (residual[i] !== 0)
                    left.push(i);
            if (left.length === 1 && count > 2)
                return [[symbol, 1], [system.base[left[0]], residual[left[0]]]];
        }
        return null;
    }

    /* `value` in `symbol`, with the engineering prefix that puts it in
     * [1, 1000): [value, unit].  Mass stops at kg. */
    static prefixed(value, symbol) {
        const unit = Units.symbol(symbol);
        if (!unit || value === 0 || !Number.isFinite(value))
            return [value, symbol];
        const root = Units.symbol(unit.root);
        if (!root || !root.prefixable)
            return [value, symbol];
        const inRoot = value * unit.factor / root.factor;
        let exponent = Math.floor(Math.log10(Math.abs(inRoot)) / 3) * 3;
        exponent = Math.max(-12, Math.min(12, exponent));
        if (unit.root === "g")
            exponent = Math.min(3, exponent);
        const prefix = Dictionary.Get(Units.engineering, String(exponent));
        return [inRoot / Math.pow(10, exponent), prefix + unit.root];
    }
}

/* A unit expression: products, quotients, powers and parentheses of unit
 * symbols, and a leading 1 (`1/s`). */
class UnitParser {
    constructor(text) {
        this.tokens = UnitParser.tokens(text);
        this.at = 0;
        this.text = text;
    }

    static tokens(text) {
        const out = [];
        const superscripts = { "⁰": "0", "¹": "1", "²": "2", "³": "3",
                               "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7",
                               "⁸": "8", "⁹": "9", "⁻": "-" };
        let i = 0;
        while (i < text.length) {
            const c = text[i];
            if (c === " ") {
                i++;
                continue;
            }
            if (c === "*" || c === "·" || c === "⋅" || c === "×" ||
                c === "/" || c === "∕" || c === "(" || c === ")" || c === "^") {
                out.push({ k: "op", v: c === "∕" ? "/" : (c === "/" || c === "(" ||
                                       c === ")" || c === "^") ? c : "*" });
                i++;
                continue;
            }
            if (Dictionary.Has(superscripts, c)) {
                let digits = "";
                while (i < text.length && Dictionary.Has(superscripts, text[i]))
                    digits += Dictionary.Get(superscripts, text[i++]);
                out.push({ k: "op", v: "^" });
                out.push({ k: "num", v: digits });
                continue;
            }
            if ("0123456789.-".indexOf(c) >= 0) {
                let j = i + 1;
                while (j < text.length && "0123456789.".indexOf(text[j]) >= 0)
                    j++;
                out.push({ k: "num", v: text.slice(i, j) });
                i = j;
                continue;
            }
            if (c === "°") {
                const next = text[i + 1];
                if (next === "C" || next === "F" || next === "R") {
                    out.push({ k: "id", v: "°" + next });
                    i += 2;
                } else {
                    out.push({ k: "id", v: "°" });
                    i++;
                }
                continue;
            }
            let j = i;
            while (j < text.length && UnitParser.stops.indexOf(text[j]) < 0)
                j++;
            if (j === i)
                throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", text));
            out.push({ k: "id", v: text.slice(i, j) });
            i = j;
        }
        return out;
    }

    end() {
        return this.at >= this.tokens.length;
    }

    peek() {
        return this.tokens[this.at] || null;
    }

    expression() {
        let left = this.term();
        while (!this.end()) {
            const token = this.peek();
            let op = "*";
            if (token.k === "op" && (token.v === "*" || token.v === "/")) {
                op = token.v;
                this.at++;
            } else if (!(token.k === "id" || (token.k === "op" && token.v === "("))) {
                break;
            }
            const right = this.term();
            const sign = op === "/" ? -1 : 1;
            left = { dims: left.dims.map((d, i) => d + sign * right.dims[i]),
                     factor: op === "/" ? left.factor / right.factor
                                        : left.factor * right.factor,
                     exact: "(" + left.exact + ")" + op + "(" + right.exact + ")",
                     affine: left.affine || right.affine,
                     composite: true };
        }
        return left;
    }

    term() {
        const base = this.factor();
        const token = this.peek();
        if (!token || token.k !== "op" || token.v !== "^")
            return base;
        this.at++;
        const power = this.exponent();
        return { dims: base.dims.map((d) => Units.tidy(d * power)),
                 factor: Math.pow(base.factor, power),
                 exact: "(" + base.exact + ")^(" + this.exponentText + ")",
                 affine: base.affine, composite: true };
    }

    exponent() {
        const token = this.peek();
        if (token && token.k === "num") {
            this.at++;
            const n = Number(token.v);
            if (!Number.isFinite(n))
                throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
            this.exponentText = token.v;
            return n;
        }
        if (token && token.k === "op" && token.v === "(") {
            this.at++;
            const top = this.peek();
            if (!top || top.k !== "num")
                throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
            this.at++;
            let n = Number(top.v);
            this.exponentText = top.v;
            const slash = this.peek();
            if (slash && slash.k === "op" && slash.v === "/") {
                this.at++;
                const bottom = this.peek();
                if (!bottom || bottom.k !== "num")
                    throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
                this.at++;
                n = n / Number(bottom.v);
                this.exponentText = top.v + "/" + bottom.v;
            }
            const close = this.peek();
            if (!close || close.k !== "op" || close.v !== ")")
                throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
            this.at++;
            return n;
        }
        throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
    }

    factor() {
        const token = this.peek();
        if (!token)
            throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
        if (token.k === "op" && token.v === "(") {
            this.at++;
            const inner = this.expression();
            const close = this.peek();
            if (!close || close.k !== "op" || close.v !== ")")
                throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
            this.at++;
            return { dims: inner.dims, factor: inner.factor, exact: inner.exact,
                     affine: inner.affine, composite: true };
        }
        if (token.k === "num" && Number(token.v) === 1) {
            this.at++;
            return { dims: Units.none(), factor: 1, exact: "1", affine: null,
                     composite: true };
        }
        if (token.k !== "id")
            throw new UnitError("syntax", Locale.Text("cannot read the unit '{0}'", this.text));
        this.at++;
        const unit = Units.symbol(token.v);
        if (!unit)
            throw new UnitError("unknown", Locale.Text("'{0}' is not a unit", token.v));
        return { dims: unit.dims.slice(), factor: unit.factor, exact: unit.exact,
                 offset: unit.offset, offsetExact: unit.offsetExact,
                 affine: unit.affine, composite: false };
    }
}

Units.dimensionNames = ["L", "M", "T", "I", "Θ", "N", "J", "A"];
UnitParser.stops = " *·⋅×/∕()^0123456789°⁰¹²³⁴⁵⁶⁷⁸⁹⁻";

Units.prefixes = {
    "Y": 1e24, "Z": 1e21, "E": 1e18, "P": 1e15, "T": 1e12, "G": 1e9,
    "M": 1e6, "k": 1e3, "h": 1e2, "da": 1e1, "d": 1e-1, "c": 1e-2,
    "m": 1e-3, "μ": 1e-6, "µ": 1e-6, "u": 1e-6, "n": 1e-9, "p": 1e-12,
    "f": 1e-15, "a": 1e-18, "z": 1e-21, "y": 1e-24
};
Units.prefixOrder = ["da", "Y", "Z", "E", "P", "T", "G", "M", "k", "h", "d",
                     "c", "m", "μ", "µ", "u", "n", "p", "f", "a", "z", "y"];
Units.engineering = {
    "-12": "p", "-9": "n", "-6": "μ", "-3": "m", "0": "", "3": "k",
    "6": "M", "9": "G", "12": "T"
};

/* A system writes each base dimension in `base` (L M T I Θ N J) and prefers
 * its `named` units, in this order, for a result with their dimensions. */
Units.systems = {
    SI: { base: ["m", "kg", "s", "A", "K", "mol", "cd"],
          named: ["N", "Pa", "J", "W", "C", "V", "F", "Ω", "S", "H", "T",
                  "Wb", "Hz"] },
    CGS: { base: ["cm", "g", "s", "A", "K", "mol", "cd"],
           named: ["dyn", "erg", "C", "V", "F", "Ω", "S", "H", "T", "Wb",
                   "Hz"] },
    US: { base: ["ft", "lb", "s", "A", "°R", "mol", "cd"],
          named: ["lbf", "psi", "BTU", "hp", "C", "V", "F", "Ω", "S", "H",
                  "T", "Wb", "Hz"] }
};

/* name: [value, unit], CODATA 2018 / SI 2019. */
Units.constants = {
    "c": [299792458, "m/s"],
    "G": [6.67430e-11, "m^3/(kg*s^2)"],
    "ℊ": [9.80665, "m/s^2"]
};
/* the units a person defines (Units.defineUnits) */
Units.extra = [];
Units.extraSignature = "";
Units.extraErrors = new Map();
