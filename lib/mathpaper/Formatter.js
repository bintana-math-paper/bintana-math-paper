/*
 * Formatter -- a value's interval written the way the region asks, every
 * digit right.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `Numeric` holds a value as an interval of two BigFloats.  The Formatter
 * rounds both ends to what will be shown -- significant digits in the general
 * form, decimal places, a scientific or an engineering mantissa -- and
 * answers only when the two agree, so the digits are those of every value in
 * the interval, the exact one included.  When they do not agree it answers
 * null and `Numeric` evaluates again with more bits.
 *
 * The general form is the one Qalculate wrote: `digits` significant digits,
 * and an
 * exponent (`1.844674407E19`, `5E−13`) once the number would need more
 * digits than that before or after the point.  Trailing zeros go, as in
 * `ResultFormat` without `trailing`: an interval cannot tell `0.1 + 0.2` is
 * exactly 0.3, so it does not pretend the tenth digit is known to be a zero
 * rather than showing it.  `ResultFormat`'s modes -- decimal, scientific,
 * engineering, places, threshold, trailing -- are applied to the value rather
 * than to text, and keep its spelling (`×10^`, an ASCII minus); the general
 * form's minus is Qalculate's `−`.
 *
 * The result is a MathAst too (`ast`): the number, `×10^n`, the unit, so the
 * typesetter and LaTeX can draw what the text says.
 */
"use strict";

export class Formatter {

    /* The spelling of `iv` (an Interval, in the unit shown) or null to ask
     * again with more bits.  options: digits (10), format (a ResultFormat.of
     * setting, or null for the general form), unit (text or ""); `last` says
     * there are no more bits to ask for.  Answers { text, number, ast,
     * digits }, `digits` the significant digits shown (0 for `value±error`). */
    static spell(iv, options, last) {
        const digits = options.digits || 10;
        const format = options.format || null;
        const lo = iv.lo, hi = iv.hi;
        if (lo.IsNaN || hi.IsNaN)
            throw new NumericError("domain", Locale.Text("the value is not a number"));
        if (!lo.IsFinite || !hi.IsFinite) {
            if (lo.Equals(hi))
                return Formatter.finish({ neg: lo.Sign < 0, infinite: true }, options, digits);
            throw new NumericError("overflow", Locale.Text("the value is too large"));
        }
        if (iv.exact && lo.Sign === 0)
            return Formatter.finish(Formatter.zero, options, digits);
        if (lo.Sign <= 0 && hi.Sign >= 0) {
            if (!last)
                return null;
            /* Decision 23, provisionally: an interval this narrow around 0
             * at the most bits there are is 0 (`sqrt(2)^2 - 2`,
             * `cos(pi/2)`), whatever form was asked. */
            if (hi.Sub(lo).Compare(Formatter.zeroWidth()) <= 0)
                return Formatter.finish(Formatter.zero, options, digits);
            return Formatter.plusMinus(iv, options, digits);
        }

        const mode = Formatter.mode(lo, format);
        let shape = Formatter.shape(lo, hi, mode, format, digits);
        if (!shape) {
            if (!last)
                return null;
            /* A decimal tie (1.005 to two places) is never a point in binary:
             * at the most bits, an interval this narrow that the two ends
             * round apart holds the tie, and the end away from zero rounds
             * as the tie does (decision 23's provisional rule, for ties). */
            const width = hi.Sub(lo, 64, "Up");
            if (width.Compare(lo.Abs().Mul(Formatter.zeroWidth(), 64)) <= 0)
                shape = Formatter.rounded(lo.Sign < 0 ? lo : hi, mode,
                                          format ? format.places : 0, digits);
        }
        if (!shape) {
            /* 4096 bits did not settle them: fewer digits, all of them right */
            if (mode === "general") {
                for (let fewer = digits - 1; fewer >= 1 && !shape; fewer--)
                    shape = Formatter.shape(lo, hi, mode, format, fewer);
            }
            if (!shape)
                return Formatter.plusMinus(iv, options, digits);
        }
        return Formatter.finish(shape, options, digits);
    }

    /* "general" (Qalculate's form), "decimal", "scientific" or
     * "engineering": a general setting with a threshold is scientific from
     * 10^threshold up, as ResultFormat has it. */
    static mode(x, format) {
        if (!format)
            return "general";
        if (format.mode !== "general")
            return format.mode;
        return Formatter.firstOf(x) >= format.threshold ? "scientific" : "general";
    }

    /* Both ends rounded to the shape, or null when they differ:
     * { neg, digits (a string), first (the power of ten of the first digit),
     *   exponent (the power written after ×10^, or null), mode }. */
    static shape(lo, hi, mode, format, digits) {
        const places = format ? format.places : 0;
        const a = Formatter.rounded(lo, mode, places, digits);
        const b = Formatter.rounded(hi, mode, places, digits);
        if (!a || !b || a.neg !== b.neg || a.digits !== b.digits || a.first !== b.first ||
            a.exponent !== b.exponent)
            return null;
        return a;
    }

    /* One end rounded as the mode asks. */
    static rounded(x, mode, places, digits) {
        if (mode === "general") {
            const d = Formatter.digitsOf(x, digits);
            const exponent = d.first >= digits || d.first < -digits ? d.first : null;
            return { neg: d.neg, digits: d.digits, first: d.first, exponent: exponent,
                     mode: mode };
        }
        if (mode === "scientific") {
            const d = Formatter.digitsOf(x, places + 1);
            return { neg: d.neg, digits: d.digits, first: d.first, exponent: d.first,
                     mode: mode };
        }
        if (mode === "engineering") {
            const first = Formatter.firstOf(x);
            const e3 = Math.floor(first / 3) * 3;
            const d = Formatter.digitsOf(x, first - e3 + 1 + places);
            /* a carry into the next thousand (999.996 to 1000.00) is
             * 1.00×10^3: the rounded value is exactly that power */
            if (Math.floor(d.first / 3) * 3 !== e3)
                return { neg: d.neg, digits: "1".padEnd(places + 1, "0"), first: e3 + 3,
                         exponent: e3 + 3, mode: mode };
            return { neg: d.neg, digits: d.digits.padEnd(d.first - e3 + 1 + places, "0"),
                     first: d.first, exponent: e3 === 0 ? null : e3, mode: mode };
        }
        /* decimal: `places` after the point, whatever the size */
        const significant = Formatter.firstOf(x) + 1 + places;
        if (significant < 1) {
            /* below half a unit of the last place it rounds to 0, at most
             * to one unit of it */
            const unit = new BigFloat(10, 64).Pow(-places, x.Bits, "Up").Div(2, x.Bits, "Up");
            if (x.Abs().Compare(unit) < 0)
                return { neg: false, digits: "0", first: -places, exponent: null,
                         mode: mode, zero: true };
            return { neg: x.Sign < 0, digits: "1", first: -places, exponent: null, mode: mode };
        }
        const d = Formatter.digitsOf(x, significant);
        /* a carry (9.9996 to 10.000) added a digit in front: the places are
         * the same, a zero more at the end */
        const width = d.first + 1 + places;
        return { neg: d.neg, digits: d.digits.padEnd(Math.max(width, 1), "0"), first: d.first,
                 exponent: null, mode: mode };
    }

    /* The power of ten of x's first digit, truncated so no carry moves it
     * (9.9996 is 10^0, not 10^1). */
    static firstOf(x) {
        return Formatter.digitsOf(x, 3, "Zero").first;
    }

    /* `x` rounded to `n` significant digits, half away from zero as
     * ResultFormat's toFixed does on an exact value (or as `how` says):
     * { neg, digits (n characters), first }. */
    static digitsOf(x, n, how) {
        const text = x.ToText(Math.max(1, n), how || "Away");
        let body = text, neg = false;
        if (body[0] === "-") {
            neg = true;
            body = body.slice(1);
        }
        let exp = 0;
        const at = body.indexOf("e");
        if (at >= 0) {
            exp = Number(body.slice(at + 1));
            body = body.slice(0, at);
        }
        const point = body.indexOf(".");
        const whole = point < 0 ? body : body.slice(0, point);
        const all = body.split(".").join("");
        let lead = 0;
        while (lead < all.length - 1 && all[lead] === "0")
            lead++;
        const digits = all.slice(lead);
        /* the first digit's power: the whole part's length, less the zeros
         * skipped, plus a written exponent */
        const first = whole.length - 1 - lead + exp;
        return { neg: neg, digits: digits, first: first };
    }

    /* Text and tree of a shape. */
    static finish(shape, options, digits) {
        const format = options.format || null;
        const unit = options.unit || "";
        let number;
        if (shape.infinite)
            number = (shape.neg ? "−" : "") + "∞";
        else if (shape.isZero || (shape.zero && !format))
            number = "0";
        else
            number = Formatter.write(shape, format);
        const ast = Formatter.tree(number, unit);
        return { text: number + Formatter.unitText(unit), number: number, ast: ast,
                 digits: shape.isZero ? digits : shape.digits ? shape.digits.length : digits };
    }

    /* The unit after a number, spelled as Qalculate did (`m ∕ s²`); a
     * degree sign attaches (`57.3°`). */
    static unitText(unit) {
        if (!unit)
            return "";
        const spelled = Units.spelled(unit);
        return spelled === "°" ? spelled : " " + spelled;
    }

    /* The number of a shape, as the mode writes it: Qalculate's − in the
     * general form, and ResultFormat's ASCII - in its modes, as both wrote
     * them before. */
    static write(shape, format) {
        const keep = format ? format.trailing : false;
        let digits = shape.digits;
        let head, power = null;
        if (shape.exponent !== null && shape.exponent !== undefined) {
            /* d.ddd ×10^e (or E for the general form) */
            const intDigits = shape.first - shape.exponent + 1;
            head = Formatter.placePoint(digits, intDigits);
            power = shape.exponent;
        } else {
            head = Formatter.placePoint(digits, shape.first + 1);
        }
        if (!keep)
            head = Formatter.trimZeros(head);
        const minus = shape.mode === "general" ? "−" : "-";
        const sign = shape.neg && !shape.zero ? minus : "";
        if (power === null)
            return sign + head;
        const exponent = (power < 0 ? minus : "") + Math.abs(power);
        return sign + head + (shape.mode === "general" ? "E" + exponent : "×10^" + exponent);
    }

    /* `digits` with the point after `intDigits` of them (zeros added before
     * or after as needed). */
    static placePoint(digits, intDigits) {
        if (intDigits <= 0)
            return "0." + "0".repeat(-intDigits) + digits;
        if (intDigits >= digits.length)
            return digits + "0".repeat(intDigits - digits.length);
        return digits.slice(0, intDigits) + "." + digits.slice(intDigits);
    }

    static trimZeros(text) {
        if (text.indexOf(".") < 0)
            return text;
        let clean = text;
        while (clean.length && clean[clean.length - 1] === "0")
            clean = clean.slice(0, -1);
        if (clean.length && clean[clean.length - 1] === ".")
            clean = clean.slice(0, -1);
        return clean;
    }

    /* `middle±error`, the error rounded up to two digits. */
    static plusMinus(iv, options, digits) {
        const bits = Math.max(iv.lo.Bits, iv.hi.Bits);
        const middle = iv.lo.Add(iv.hi, bits).Div(2, bits);
        const half = iv.hi.Sub(iv.lo, bits, "Up").Div(2, bits, "Up");
        const m = Formatter.digitsOf(middle, digits), h = Formatter.digitsOf(half, 2);
        const write = (d) => Formatter.write({ neg: d.neg, digits: d.digits, first: d.first,
                                               exponent: d.first >= digits || d.first < -digits
                                                   ? d.first : null, mode: "general" }, null);
        const number = write(m) + "±" + write(h);
        const unit = options.unit || "";
        return { text: number + Formatter.unitText(unit), number: number,
                 ast: Formatter.tree(number, unit), digits: 0 };
    }

    /* The MathAst of a written number and its unit: −, the mantissa, ×10^e
     * (an `E` is drawn as the same), and the unit as a product. */
    static tree(number, unit) {
        let node;
        const plusMinus = number.indexOf("±");
        if (plusMinus >= 0) {
            node = { type: "binary", op: "±", left: Formatter.numberTree(number.slice(0, plusMinus)),
                     right: Formatter.numberTree(number.slice(plusMinus + 1)) };
        } else {
            node = Formatter.numberTree(number);
        }
        if (!unit)
            return node;
        let unitNode;
        try {
            unitNode = MathAst.parse(unit);
        } catch (error) {
            unitNode = { type: "unit", name: unit };
        }
        return { type: "binary", op: "*", implicit: true, left: node, right: unitNode };
    }

    static numberTree(number) {
        let text = number, neg = false;
        if (text[0] === "−" || text[0] === "-") {
            neg = true;
            text = text.slice(1);
        }
        let node;
        const sci = text.indexOf("×10^"), e = text.indexOf("E");
        if (text === "∞") {
            node = { type: "sym", name: "∞" };
        } else if (sci >= 0 || e >= 0) {
            const at = sci >= 0 ? sci : e;
            const mantissa = text.slice(0, at);
            const power = text.slice(at + (sci >= 0 ? 4 : 1));
            const exponent = power[0] === "−" || power[0] === "-"
                ? { type: "unary", op: "-", arg: { type: "num", text: power.slice(1) } }
                : { type: "num", text: power };
            node = { type: "binary", op: "×", left: { type: "num", text: mantissa },
                     right: { type: "binary", op: "^", left: { type: "num", text: "10" },
                              right: exponent } };
        } else {
            node = { type: "num", text: text };
        }
        return neg ? { type: "unary", op: "-", arg: node } : node;
    }

    static zeroWidth() {
        if (!Formatter.zeroWidthValue)
            Formatter.zeroWidthValue = new BigFloat(2, 64).Pow(-2000, 64);
        return Formatter.zeroWidthValue;
    }
}

Formatter.zero = { isZero: true, neg: false, digits: "0", first: 0, exponent: null,
                   mode: "general" };
Formatter.zeroWidthValue = null;
