/*
 * MathSyntax -- the keyboard's decimal symbol and argument separator,
 * apart from the canonical source of the paper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A `.mpaper` always writes `.` for a decimal point and `,` between function
 * arguments.  The preference controls what the person types and sees on
 * the sheet: `3,14` displays a canonical `3.14`, and `f(1; 2)` a canonical
 * `f(1, 2)`.  MathLayout reads these two symbols for display and the
 * formula editor maps keys through `MathSyntax` for input.
 */
"use strict";

export class MathSyntax {

    static decimal = ".";
    static argument = ",";

    static normalizeDecimal(value) {
        return value === "," ? "," : ".";
    }

    /* A decimal and an argument separator cannot be the same character:
     * decimal comma implies semicolon arguments, decimal point keeps the
     * usual comma unless the person chose semicolon. */
    static normalizeArgument(decimal, value) {
        const d = MathSyntax.normalizeDecimal(decimal);
        let a = value === ";" ? ";" : ",";
        if (a === d)
            a = d === "," ? ";" : ",";
        return a;
    }

    static set(decimal, argument) {
        const d = MathSyntax.normalizeDecimal(decimal);
        const a = MathSyntax.normalizeArgument(d, argument);
        MathSyntax.decimal = d;
        MathSyntax.argument = a;
        return { decimal: d, argument: a };
    }

    /* A canonical number's text as the sheet draws it. */
    static displayNumber(text) {
        const value = String(text === undefined || text === null ? "" : text);
        return MathSyntax.decimal === ","
             ? value.split(".").join(",")
             : value;
    }

    static displayArgument() {
        return MathSyntax.argument;
    }

    /* Formula source text in the chosen syntax: canonical `.` numbers and
     * argument/list commas become the display symbols.  A range's `..` and
     * a matrix's row separator keep their meaning; inside `[...]` a row
     * uses `|` only while the argument separator is `;` so the two do not
     * collide. */
    static toDisplay(source) {
        const text = String(source === undefined || source === null ? "" : source);
        if (MathSyntax.decimal === "." && MathSyntax.argument === ",")
            return text;
        let out = "";
        let depth = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "[") {
                depth++;
                out += c;
                continue;
            }
            if (c === "]") {
                if (depth > 0)
                    depth--;
                out += c;
                continue;
            }
            if (c === ".") {
                const prev = text[i - 1], next = text[i + 1];
                if (MathSyntax.decimal === "," && prev !== "." && next !== ".")
                    out += ",";
                else
                    out += ".";
                continue;
            }
            if (c === ",") {
                out += MathSyntax.argument === ";" ? ";" : ",";
                continue;
            }
            if (c === ";") {
                if (MathSyntax.argument === ";" && depth > 0)
                    out += "|";
                else
                    out += ";";
                continue;
            }
            out += c;
        }
        return out;
    }

    /* The inverse of `toDisplay`: what was typed with the chosen symbols
     * becomes canonical source for the paper and the engine. */
    static toCanonical(text) {
        const source = String(text === undefined || text === null ? "" : text);
        if (MathSyntax.decimal === "." && MathSyntax.argument === ",")
            return source;
        let out = "";
        let depth = 0;
        for (let i = 0; i < source.length; i++) {
            const c = source[i];
            if (c === "[") {
                depth++;
                out += c;
                continue;
            }
            if (c === "]") {
                if (depth > 0)
                    depth--;
                out += c;
                continue;
            }
            if (c === "," && MathSyntax.decimal === ",") {
                out += ".";
                continue;
            }
            if (c === ";" && MathSyntax.argument === ";") {
                out += ",";
                continue;
            }
            if (c === "|" && depth > 0 && MathSyntax.argument === ";") {
                out += ";";
                continue;
            }
            out += c;
        }
        return out;
    }

    /* What a key on the formula keyboard means in canonical source terms:
     * the decimal key of the numeric keypad is always the number's point,
     * and the main keyboard's comma and semicolon follow the preference.
     * Returns "" for a key the chosen syntax does not use. */
    static inputKey(key) {
        const normalized = MathEdit.normalizeKey(key);
        if (key === "KP_Decimal" || key === "KP_Separator")
            return ".";
        if (key === "period")
            return ".";
        if (key === "comma") {
            if (MathSyntax.decimal === ",")
                return ".";
            return MathSyntax.argument === "," ? "," : "";
        }
        if (key === "semicolon")
            return MathSyntax.argument === ";" ? "," : "";
        return normalized;
    }
}
