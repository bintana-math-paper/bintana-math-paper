/*
 * Engine -- the calculation half of Math Papper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A paper's definitions are evaluated in dependency order, then expressions
 * in document order.  A region whose text is `name := expression` is a
 * definition, the paper's own (`ownDefinition`): a name is Numeric's value
 * of its source, so `mass := 2 kg` plus `force := mass*accel` is the
 * quantity `6 N`; a function such as `f(x) := x^2` is its source, written
 * out where it is called.  A definition can use a value written below it.
 *
 * A formula is Numeric's when it reads it (`numericAnswer`), every digit
 * shown right; its calculus, and a formula in names with no value, is
 * GiAC's (`Symbolic`), checked numerically before it is shown.  What
 * neither answers is the region's error, saying why (`unanswered`).
 *
 * The one substitution left is the plot's independent `x`: it is replaced
 * with a number in the expression, so a worksheet variable called `x` does
 * not stop `sin(x)` from being a curve.
 */
"use strict";

export class Engine {

    /* `name := rhs`, or null for an expression.  The left side may be a
     * plain name or a function signature: `f(x)`, `f(x, y)`. */
    /* The source Math > Simplify, Expand and Factor write: the expression
     * wrapped in the operation, an equation's left side or a definition's
     * right side.  A comparison or an empty source has nothing to rewrite,
     * so it answers "". */
    static symbolicSource(source, operation) {
        const text = String(source === undefined || source === null
                            ? "" : source).trim();
        if (!text || text.indexOf("<") >= 0 || text.indexOf(">") >= 0 ||
            text.indexOf("!=") >= 0 || text.indexOf("==") >= 0)
            return "";
        const assign = text.indexOf(":=");
        if (assign >= 0) {
            const left = text.slice(0, assign).trim();
            const right = text.slice(assign + 2).trim();
            return left && right ? left + " := " + operation + "(" + right + ")" : "";
        }
        for (let i = 0; i < text.length; i++) {
            if (text[i] !== "=")
                continue;
            const before = text[i - 1], after = text[i + 1];
            if (before === "=" || after === "=")
                continue;
            const left = text.slice(0, i).trim();
            const right = text.slice(i + 1).trim();
            if (!left)
                return "";
            return operation + "(" + left + ")" + (right ? " = " + right : " =");
        }
        return operation + "(" + text + ")";
    }

    /* The source Math > Factor writes, kept for the code and tests that
     * named it. */
    static factorSource(source) {
        return Engine.symbolicSource(source, "factor");
    }

    /* A single letter the paper does not define is a name, not one of
     * the catalog's units or constants, unless it is one of the SI units a
     * letter writes (m, g, s, A, K, N, J, W, V, C, F, H, T, L, S, Ω) or it
     * is written as a unit: right after its number (`3 t`, `2 h`), under a
     * quantity's fraction bar (`60 km/h`) or after `to`.  So `t` alone is
     * not a tonne, `h` not an hour, `b` not a barn, `φ` not the golden
     * ratio and `σ` not Stefan's constant; e, i, π, c and G keep their
     * meaning.  Such a letter is given a name no unit or constant has
     * (`papersymt`), which `unsymbol` writes back.  A calculus call keeps
     * its own letters (`calculusSource`).  Answers the source to evaluate. */
    static symbolSource(text, params, defined) {
        if (typeof text !== "string" || !Engine.symbolLetter.IsMatch(text))
            return text;
        let node;
        try {
            node = MathAst.parse(text);
        } catch (error) {
            return text;
        }
        params = params || [];
        defined = defined || new Set();
        let changed = false;
        const walk = (n, unit) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "call" &&
                (n.name === "dsolve" || Engine.calculusCalls.has(n.name)))
                return;
            if (n.type === "sym") {
                if (!unit && Engine.symbolLetters.has(n.name) &&
                    !defined.has(n.name) && params.indexOf(n.name) < 0) {
                    n.name = Engine.symbolPrefix + n.name;
                    changed = true;
                }
                return;
            }
            if (n.type === "convert") {
                walk(n.value, false);
                return;
            }
            if (n.type === "binary") {
                const left = n.left;
                const quantity = Engine.endsInNumber(left) ||
                                 (!!left && Engine.writesQuantity(left));
                walk(left, n.op === "^" ? unit : false);
                walk(n.right, n.op === "^" ? false
                    : unit || (quantity && (n.implicit || n.op === "/")));
                return;
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(n[key], false);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    for (const item of list)
                        walk(item, false);
        };
        walk(node, false);
        return changed ? MathAst.source(node) : text;
    }

    /* Whether a product's last factor is a number, so the name after it is
     * written as its unit: `20 m`, and `2 * 20 m`, which the tree groups
     * as (2 * 20) m. */
    static endsInNumber(node) {
        while (node && node.type === "binary" &&
               (node.op === "*" || node.op === "×"))
            node = node.right;
        return !!node && node.type === "num";
    }

    /* A definition whose name is a unit takes the unit's place for the
     * whole paper, as in Mathcad: after m := 2 kg, `20 m` is 20 times the
     * mass.  When the paper also writes that name as a unit -- right after
     * a number -- both regions say so: the definition names the unit it
     * hides, the formula that meant the unit is told it is the paper's.
     * A name defined and never written as a unit (F, t) says nothing.
     * After the pass, over reused results too, which keep their own. */
    static warnHiddenUnits(regions, defined) {
        const units = new Map();
        for (const unit of Catalog.units)
            units.set(unit.symbol, unit.name);
        const uses = new Map();
        for (const region of regions) {
            let tree;
            try {
                tree = MathAst.parse(String(region.source || ""));
            } catch (error) {
                continue;
            }
            const names = [];
            for (const node of MathLayout.unitNodesOf(tree))
                if (units.has(node.name) && defined && defined.has(node.name) &&
                    names.indexOf(node.name) < 0)
                    names.push(node.name);
            uses.set(region, names);
        }
        const used = new Set();
        uses.forEach((names) => names.forEach((name) => used.add(name)));
        const add = (region, text) => {
            region.warning = region.warning ? region.warning + "; " + text
                                            : text;
        };
        for (const region of regions) {
            if (region.error)
                continue;
            if (region.definition && used.has(region.name))
                add(region, Locale.Text(
                    "{0} is also the {1}: in this paper {0} is this value, " +
                    "also after a number", region.name, units.get(region.name)));
            for (const name of uses.get(region) || [])
                if (!(region.definition && region.name === name))
                    add(region, Locale.Text(
                        "{0} is the paper's {0}, not the {1}", name, units.get(name)));
        }
    }

    /* The last side of an answer written exact = mixed ≈ decimal, as
     * Qalculate wrote one; "" for a relation or a list of solutions, which
     * is not one
     * value. */
    static lastSide(text) {
        if (text.indexOf("||") >= 0 || text.indexOf("≠") >= 0 ||
            text.indexOf("<") >= 0 || text.indexOf(">") >= 0 ||
            text.indexOf("≤") >= 0 || text.indexOf("≥") >= 0)
            return "";
        let side = text;
        const approximate = side.lastIndexOf("≈");
        if (approximate >= 0)
            side = side.slice(approximate + 1);
        const equal = side.lastIndexOf(" = ");
        if (equal >= 0)
            side = side.slice(equal + 3);
        return side.trim();
    }

    /* The source Convert to writes: the value followed by `to unit`, before
     * a trailing `=`.  An earlier conversion is replaced, not stacked. */
    static convertSource(source, unit) {
        const target = String(unit === undefined || unit === null
                              ? "" : unit).trim();
        let text = String(source === undefined || source === null
                          ? "" : source).trim();
        if (!text || !target)
            return "";
        let tail = "";
        const ending = text.slice(-2);
        if (text.slice(-1) === "=" && ending !== ":=" && ending !== "<=" &&
            ending !== ">=" && ending !== "!=") {
            text = text.slice(0, -1).trim();
            tail = " =";
        }
        const arrow = text.lastIndexOf(" to ");
        if (arrow >= 0)
            text = text.slice(0, arrow).trim();
        if (!text)
            return "";
        return text + " to " + target + tail;
    }

    /* The unit of a result that is one quantity ("6 N" is N, "3 m/s^2" is
     * m/s^2, "9.84 ft ∕ s²" is ft ∕ s²), or "" for an expression.  The
     * difference from resultQuantity matters: an antiderivative ending in
     * "+ C" would land on the coulomb, and an expression with a variable
     * named a on the are. */
    static resultUnit(result) {
        const clean = Engine.asciiMinus(String(result === undefined || result === null
                                               ? "" : result)).trim();
        const space = clean.indexOf(" ");
        if (space < 0)
            return "";
        const value = Number(clean.slice(0, space));
        if (!Engine.finite(value))
            return "";
        const unit = clean.slice(space + 1).trim();
        if (!unit)
            return "";
        try {
            Units.unit(unit);
        } catch (error) {
            return "";
        }
        return unit;
    }

    /* The Catalog quantity of the unit at the end of a result ("6 N" is
     * Force, "2 m/s" is Speed, "6 N⋅m" is Energy), or "" when no catalog
     * unit has the same dimensions.  A compound unit is looked up by its
     * dimensions, so N⋅m converts like J. */
    static resultQuantity(result) {
        const unit = Engine.resultUnit(result);
        if (!unit)
            return "";
        for (let i = 0; i < Catalog.units.length; i++)
            if (Catalog.units[i].symbol === unit)
                return Catalog.units[i].quantity;
        let dims;
        try {
            dims = Units.unit(unit).dims;
        } catch (error) {
            return "";
        }
        const key = dims.join(" ");
        let byDims = Engine.quantityByDims;
        if (!byDims) {
            byDims = new Map();
            for (const row of Catalog.units) {
                try {
                    const known = Units.unit(row.symbol);
                    const knownKey = known.dims.join(" ");
                    if (!byDims.has(knownKey))
                        byDims.set(knownKey, row.quantity);
                } catch (error) {
                    /* a catalog unit the parser refuses has no quantity */
                }
            }
            Engine.quantityByDims = byDims;
        }
        return byDims.get(key) || "";
    }

    static definition(source) {
        const at = source.indexOf(":=");
        if (at < 0)
            return null;

        const name = source.slice(0, at).trim();
        const rhs  = source.slice(at + 2).trim();

        if (!rhs)
            throw new Error(Locale.Text("\"{0}\" has no expression after :=", name));
        /* 1 nudo := 1852 m/h: a unit the paper declares, in numbers and
         * units (Units.defineUnits); not a name */
        const unitSide = new Regex(/^1\s+(\S+)$/).Match(name);
        if (unitSide)
            return { name: unitSide.Group(1), rhs: rhs, unit: unitSide.Group(1) };
        /* y[1] := 1, y[i + 1] := y[i] + h: an element of the vector y; the
         * paper's y[…] definitions together, in order, are y (prepare) */
        const element = Engine.elementSide(name);
        if (element)
            return { name: name, rhs: rhs, element: element };
        if (name.indexOf("(") < 0 && name.indexOf(")") < 0 &&
            name.indexOf(",") >= 0) {
            const names = name.split(",").map((part) => part.trim());
            if (!names.length || names.some((part) => !Engine.identifier(part)))
                throw new Error(Locale.Text("\"{0}\" is not a variable or function name", name));
            return { name: names.join(", "), names: names, rhs: rhs };
        }
        if (!Engine.leftSide(name))
            throw new Error(Locale.Text("\"{0}\" is not a variable or function name", name));
        return { name: name, rhs: rhs };
    }

    /* `y[i + 1]` on the left of := : { base, index }, or null. */
    static elementSide(text) {
        const open = text.indexOf("[");
        if (open <= 0 || text[text.length - 1] !== "]")
            return null;
        const base = text.slice(0, open).trim();
        const index = text.slice(open + 1, -1).trim();
        if (!Engine.identifier(base) || !index)
            return null;
        try {
            const node = MathAst.parse(text);
            if (!node || node.type !== "index")
                return null;
            if (node.args.length !== 1)
                throw new Error("matrix");
        } catch (error) {
            if (error.message === "matrix")
                throw new Error(Locale.Text("a vector is defined element by element, {0}[i]; a matrix is not", base));
            return null;
        }
        return { base: base, index: index };
    }

    static leftSide(text) {
        if (Engine.identifier(text))
            return true;

        const open = text.indexOf("(");
        if (open <= 0 || text[text.length - 1] !== ")")
            return false;
        if (!Engine.identifier(text.slice(0, open)))
            return false;

        const inside = text.slice(open + 1, text.length - 1).trim();
        if (!inside)
            return true;
        const parameters = inside.split(",");
        for (let i = 0; i < parameters.length; i++)
            if (!Engine.identifier(parameters[i].trim()))
                return false;
        return true;
    }

    static identifier(text) {
        if (!text.length)
            return false;
        const first = text[0];
        if (!Engine.start(first))
            return false;
        for (let i = 1; i < text.length; i++)
            if (!Engine.part(text[i]))
                return false;
        return true;
    }

    /* A name starts with a Latin or a Greek letter -- the palette's ρ, ω
     * and φ are names a paper defines -- or an underscore. */
    static start(c) {
        return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" ||
               (c >= "α" && c <= "ω") || (c >= "Α" && c <= "Ω");
    }

    static part(c) {
        return Engine.start(c) || (c >= "0" && c <= "9");
    }

    /* A trailing `=` is Mathcad's "show the value" and not an equality;
     * strip it, but not the `=` of `:=`, `>=`, `<=` or `!=`. */
    static expression(source) {
        let text = source.trim();
        if (text.length && text[text.length - 1] === "=" &&
            !Engine.endsWith(text, ":=") && !Engine.endsWith(text, ">=") &&
            !Engine.endsWith(text, "<=") && !Engine.endsWith(text, "!="))
            text = text.slice(0, -1).trim();
        else if (Engine.arrow(text))
            text = text.slice(0, Engine.endsWith(text, "→") ? -1 : -2).trim();
        return text;
    }

    /* Whether a formula ends in `→`, the symbolic evaluation. */
    static arrow(source) {
        const text = String(source || "").trim();
        return Engine.endsWith(text, "→") || Engine.endsWith(text, "->");
    }

    static endsWith(text, suffix) {
        return text.length >= suffix.length &&
               text.slice(text.length - suffix.length) === suffix;
    }

    /* Whether the text ends with a whole word (`to`), not the tail of a
     * longer name (`auto`, `photo`). */
    static endsWithWord(text, word) {
        if (!Engine.endsWith(text, word))
            return false;
        const at = text.length - word.length;
        return at === 0 || !Engine.part(text[at - 1]);
    }

    /* Mathcad writes the imaginary unit as a suffix on a number: 1i or
     * 2.5j.  The paper reads i, not j, so a numeric j becomes i; a j that
     * is part of a name or a unit is left alone. */
    static imaginaryJ(text) {
        let out = "", i = 0;
        while (i < text.length) {
            const c = text[i];
            const digit = c >= "0" && c <= "9";
            const point = c === "." && i + 1 < text.length &&
                          text[i + 1] >= "0" && text[i + 1] <= "9";
            if ((digit || point) && (i === 0 || !Engine.part(text[i - 1]))) {
                let j = i + 1;
                while (j < text.length &&
                       ((text[j] >= "0" && text[j] <= "9") || text[j] === "."))
                    j++;
                out += text.slice(i, j);
                if (j < text.length && text[j] === "j" &&
                    (j + 1 >= text.length || !Engine.part(text[j + 1]))) {
                    out += "i";
                    j++;
                }
                i = j;
                continue;
            }
            out += c;
            i++;
        }
        return out;
    }

    static baseName(name) {
        const paren = name.indexOf("("), bracket = name.indexOf("[");
        const open = paren < 0 ? bracket : bracket < 0 ? paren : Math.min(paren, bracket);
        return open >= 0 ? name.slice(0, open) : name;
    }

    /* The source a vector defined by its elements is to Numeric: its
     * definitions in document order, `paperelements(y, i1, v1, i2, v2…)`
     * (NumericRun.buildElements). */
    static elementsSource(base, records) {
        const parts = [base];
        for (const record of records)
            parts.push("(" + record.definition.element.index + ")",
                       "(" + record.definition.rhs + ")");
        return Numeric.elementsCall + "(" + parts.join(", ") + ")";
    }

    static parameters(name) {
        const open = name.indexOf("(");
        if (open < 0 || name[name.length - 1] !== ")")
            return [];
        const inside = name.slice(open + 1, name.length - 1).trim();
        if (!inside)
            return [];
        return inside.split(",").map((part) => part.trim());
    }

    /* Every identifier in an expression, once.  Only names that are also
     * definitions matter to the graph; units and functions fall out there. */
    static namesIn(text) {
        const names = [];
        let i = 0, quote = "";
        while (i < text.length) {
            const c = text[i];
            if (quote) {
                if (c === quote)
                    quote = "";
                i++;
                continue;
            }
            if (c === '"' || c === "'") {
                quote = c;
                i++;
                continue;
            }
            if (Engine.start(c)) {
                let j = i + 1;
                while (j < text.length && Engine.part(text[j]))
                    j++;
                const word = text.slice(i, j);
                if (names.indexOf(word) < 0)
                    names.push(word);
                i = j;
                continue;
            }
            i++;
        }
        return names;
    }

    /* Replace whole identifiers with a value, outside quotes.  Used for a
     * plot's variables; the worksheet's names are read by the evaluators. */
    static substitute(text, variables, skip) {
        let out = "", i = 0, quote = "";

        while (i < text.length) {
            const c = text[i];

            if (quote) {
                out += c;
                if (c === quote)
                    quote = "";
                i++;
                continue;
            }
            if (c === '"' || c === "'") {
                quote = c;
                out += c;
                i++;
                continue;
            }
            if (Engine.start(c)) {
                let j = i + 1;
                while (j < text.length && Engine.part(text[j]))
                    j++;
                const word = text.slice(i, j);
                if (word !== skip && Dictionary.Has(variables, word))
                    out += "(" + Dictionary.Get(variables, word) + ")";
                else
                    out += word;
                i = j;
                continue;
            }
            out += c;
            i++;
        }
        return out;
    }

    /* A result writes a negative number with U+2212; JavaScript's Number
     * reads ASCII.  A plot sample has to be a number. */
    static asciiMinus(text) {
        let out = "";
        for (let i = 0; i < text.length; i++)
            out += text[i] === "−" ? "-" : text[i];
        return out;
    }

    static finite(value) {
        return typeof value === "number" && value === value &&
               value !== Infinity && value !== -Infinity;
    }

    static message(error) {
        if (error && error.message)
            return String(error.message);
        return String(error);
    }

    static precision() {
        return Engine.activePrecision || 10;
    }

    /* A `cases([...])` call is display notation for a piecewise function.
     * The paper reads `if(cond, then, else)`, so a cases with a final
     * single-cell row (the else) becomes a real evaluable function. */
    static hasCall(node, name) {
        if (!node || typeof node !== "object")
            return false;
        if (node.type === "call") {
            if (node.name === name && node.args.length === 1 &&
                node.args[0].type === "matrix")
                return true;
            for (let i = 0; i < node.args.length; i++)
                if (Engine.hasCall(node.args[i], name))
                    return true;
            return false;
        }
        if (node.type === "matrix") {
            for (let r = 0; r < node.rows.length; r++)
                for (let c = 0; c < node.rows[r].length; c++)
                    if (Engine.hasCall(node.rows[r][c], name))
                        return true;
            return false;
        }
        if (node.type === "binary")
            return Engine.hasCall(node.left, name) ||
                   Engine.hasCall(node.right, name);
        if (node.type === "unary" || node.type === "postfix")
            return Engine.hasCall(node.arg, name);
        if (node.type === "group" || node.type === "eval")
            return Engine.hasCall(node.value, name);
        if (node.type === "assign")
            return Engine.hasCall(node.value, name);
        if (node.type === "subscript")
            return Engine.hasCall(node.arg, name) ||
                   Engine.hasCall(node.sub, name);
        return false;
    }

    static hasCases(node) {
        return Engine.hasCall(node, "cases");
    }

    /* `align` is a display-only derivation: it has no value to calculate. */
    static hasAlign(node) {
        return Engine.hasCall(node, "align");
    }

    static hasAlignSource(text) {
        if (typeof text !== "string" || text.indexOf("align") < 0)
            return false;
        try {
            return Engine.hasAlign(MathAst.parse(text));
        } catch (error) {
            return false;
        }
    }

    static casesNode(node) {
        if (!node || typeof node !== "object")
            return node;
        if (node.type === "call") {
            if (node.name === "cases" && node.args.length === 1 &&
                node.args[0].type === "matrix")
                return Engine.casesToIf(node.args[0]);
            const args = [];
            for (let i = 0; i < node.args.length; i++) {
                const arg = Engine.casesNode(node.args[i]);
                if (arg === null)
                    return null;
                args.push(arg);
            }
            return { ...node, args: args };
        }
        if (node.type === "matrix") {
            const rows = [];
            for (let r = 0; r < node.rows.length; r++) {
                const row = [];
                for (let c = 0; c < node.rows[r].length; c++) {
                    const cell = Engine.casesNode(node.rows[r][c]);
                    if (cell === null)
                        return null;
                    row.push(cell);
                }
                rows.push(row);
            }
            return { ...node, rows: rows };
        }
        if (node.type === "binary") {
            const left = Engine.casesNode(node.left);
            const right = Engine.casesNode(node.right);
            if (left === null || right === null)
                return null;
            return { ...node, left: left, right: right };
        }
        if (node.type === "unary" || node.type === "postfix") {
            const arg = Engine.casesNode(node.arg);
            if (arg === null)
                return null;
            return { ...node, arg: arg };
        }
        if (node.type === "group" || node.type === "eval") {
            const value = Engine.casesNode(node.value);
            if (value === null)
                return null;
            return { ...node, value: value };
        }
        if (node.type === "assign") {
            const value = Engine.casesNode(node.value);
            if (value === null)
                return null;
            return { ...node, value: value };
        }
        if (node.type === "subscript") {
            const arg = Engine.casesNode(node.arg);
            const sub = Engine.casesNode(node.sub);
            if (arg === null || sub === null)
                return null;
            return { ...node, arg: arg, sub: sub };
        }
        return node;
    }

    static casesToIf(matrix) {
        const rows = matrix.rows || [];
        if (!rows.length)
            return null;
        let at = rows.length - 1;
        let rest = null;
        if (rows[at].length === 1)
            rest = rows[at][0];
        else
            return null;
        for (at = rows.length - 2; at >= 0; at--) {
            const row = rows[at];
            if (row.length < 2)
                return null;
            rest = { type: "call", name: "if",
                     args: [row[1], row[0], rest] };
        }
        return rest;
    }

    /* The linear source with every cases replaced by nested ifs, or "" when
     * a cases has no final else row.  A source without cases is unchanged. */
    static casesToIfSource(text) {
        if (typeof text !== "string" || text.indexOf("cases") < 0)
            return text;
        let node;
        try {
            node = MathAst.parse(text);
        } catch (error) {
            return text;
        }
        if (!Engine.hasCases(node))
            return text;
        const replaced = Engine.casesNode(node);
        return replaced ? MathAst.source(replaced) : "";
    }

    /* The source with its calculus as Qalculate took it, and the renames to
     * undo in the result:
     *  - a limit in Qalculate's order, limit(f, a, x), whichever order it
     *    was written in (the palette and LaTeX write limit(f, x, a), and it
     *    reads "lim x→a");
     *  - the variable of diff, integrate, limit, sum and product is an
     *    unknown of its own inside that call (`\t`): written plainly, t was
     *    a tonne, u was unknown to integrate, θ was Heaviside's step and m a
     *    metre, so diff(t^2, t) came back unevaluated;
     *  - integrate(f, x) with a bare symbol is the antiderivative (Qalculate
     *    took x for the lower bound);
     *  - a function's parameters are the argument unknowns Qalculate had
     *    \x, \y, \z, \a, …: named, `q(a) := a * 2` read `a ` as the are
     *    and q(3) was 0;
     *  - inside such a call, a single letter the paper does not define
     *    (other than e, i, π, and only when the call writes no number with
     *    a unit, `2 m`) is a symbolic constant, an unknown of its own:
     *    integrate(R^2 sin(φ), 0, pi, φ) is 2R², not in roentgens.
     * `{ text, renames }`, renames from a single letter to the name it
     * stands for.  A source that does not parse, or has nothing to change,
     * is returned as it is. */
    static calculusSource(text, params, defined, vectors) {
        /* implicitdiff carries two bound names (independent, dependent). */
        const out = { text: text, renames: new Map() };
        params = params || [];
        defined = defined || new Set();
        vectors = vectors || new Map();
        if (typeof text !== "string" ||
            (!params.length && !Engine.calculusPattern.IsMatch(text)))
            return out;
        let node;
        try {
            node = MathAst.parse(text);
        } catch (error) {
            return out;
        }
        const argLetters = ["x", "y", "z", "a", "b", "c", "d", "f", "g", "h"];
        if (params.length > argLetters.length)
            return out;
        const reserved = new Set(argLetters.slice(0, params.length));
        const taken = new Set(reserved);
        const free = (name) => {
            const own = new Regex(/^[A-Za-z]$/).IsMatch(name) && name !== "e" && name !== "i" ? [name] : [];
            for (const c of own.concat("tuvwsrqpnmkjlTUVWSRQPNMKJL".split("")))
                if (!taken.has(c)) {
                    taken.add(c);
                    return c;
                }
            return null;
        };
        let changed = params.length > 0;
        const rename = (n, from, to) => {
            if (!n || typeof n !== "object")
                return;
            if (n.type === "sym" && n.name === from) {
                n.name = to;
                return;
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                rename(n[key], from, to);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    for (const item of list)
                        rename(item, from, to);
        };
        const bare = (n) => !!n && n.type === "sym" && n.name[0] !== "\\";
        const walk = (n) => {
            if (!n || typeof n !== "object")
                return;
            /* dsolve's y and x are its own: its diff(y, x) is left alone */
            if (n.type === "call" && n.name === "dsolve")
                return;
            if (n.type === "call") {
                if (n.name === "limit" && n.args.length >= 3) {
                    const parts = MathAst.limitParts(n.args);
                    if (parts.variable !== n.args[2]) {
                        n.args = [parts.body, parts.point, parts.variable].concat(parts.rest);
                        changed = true;
                    }
                }
                if (n.name === "integrate" && n.args.length === 2 && bare(n.args[1])) {
                    n.args = [n.args[0], { type: "sym", name: "undefined" },
                              { type: "sym", name: "undefined" }, n.args[1]];
                    changed = true;
                }
                const at = { diff: 1, integrate: 3, limit: 2, sum: 3,
                             product: 3, implicitdiff: [1, 2] }[n.name];
                const indices = Array.isArray(at) ? at : at !== undefined ? [at] : [];
                for (const index of indices) {
                    const v = n.args && n.args[index] ? n.args[index] : null;
                    if (bare(v) && params.indexOf(v.name) < 0) {
                        const letter = free(v.name);
                        if (letter) {
                            out.renames.set(letter, v.name);
                            rename(n, v.name, "\\" + letter);
                            changed = true;
                        }
                    }
                }
                if (indices.length && !Engine.writesQuantity(n))
                    for (const name of Engine.loneLetters(n)) {
                        if (defined.has(name) || params.indexOf(name) >= 0)
                            continue;
                        const letter = free(name);
                        if (!letter)
                            break;
                        out.renames.set(letter, name);
                        rename(n, name, "\\" + letter);
                        changed = true;
                    }
            }
            for (const key of ["value", "arg", "sub", "left", "right"])
                walk(n[key]);
            for (const list of [n.args, ...(n.rows || [])])
                if (list)
                    list.forEach(walk);
        };
        const expanded = Engine.expandCalculus(node, vectors, (name) => {
            const letter = free(name);
            if (!letter)
                throw new Error(Locale.Text("too many variables in one formula"));
            out.renames.set(letter, name);
            return "\\" + letter;
        });
        if (expanded !== node) {
            node = expanded;
            changed = true;
        }
        walk(node);
        params.forEach((name, k) => rename(node, name, "\\" + argLetters[k]));
        if (changed)
            out.text = MathAst.source(node);
        return out;
    }

    /* The vector calculus a guide asks for, written out in diff so each
     * component is answered on its own (`Symbolic.vectorAnswer`):
     *   diff([f, g], x), integrate([f, g], a, b, x)   component by component
     *   grad(f, [x, y, z])          [∂f/∂x, ∂f/∂y, ∂f/∂z]
     *   div([P, Q, R], [x, y, z])   ∂P/∂x + ∂Q/∂y + ∂R/∂z
     *   curl([P, Q, R], [x, y, z])  the rotor; of [P, Q] in [x, y], ∂Q/∂x − ∂P/∂y
     *   jacobian([f, g], [x, y]), hessian(f, [x, y]), laplacian(f, [x, y])
     *   taylor(f, x, a, n), taylor(f, [x, y], [a, b], n)  the polynomial of
     *     degree n at the point, its coefficients derivatives there
     * A function the paper defines as a vector, r(t) := [cos(t), sin(t), t],
     * is written out where one of these takes it.  `unknown(name)` gives a
     * Taylor polynomial's variable an unknown of its own, since it is
     * outside every diff.  `keepTaylor` leaves a Taylor polynomial in one
     * variable as it is (GiAC's own); one in several is written out.  The
     * tree, the same object when nothing changed. */
    static expandCalculus(node, vectors, unknown, keepTaylor) {
        const clone = (n) => JSON.parse(JSON.stringify(n));
        const sym = (name) => ({ type: "sym", name: name });
        const num = (v) => ({ type: "num", text: String(v) });
        const call = (name, args) => ({ type: "call", name: name, args: args });
        const op = (o, a, b) => ({ type: "binary", op: o, left: a, right: b });
        const group = (n) => ({ type: "group", value: n });
        const row = (items) => ({ type: "matrix", rows: [items] });
        const items = (n) => {
            if (!n || n.type !== "matrix")
                return null;
            if (n.rows.length === 1)
                return n.rows[0];
            return n.rows.every((r) => r.length === 1) ? n.rows.map((r) => r[0]) : null;
        };
        const names = (n) => {
            if (n && n.type === "sym")
                return [n.name];
            const list = items(n);
            return list && list.every((v) => v.type === "sym") ? list.map((v) => v.name) : null;
        };
        const put = (n, name, value) => {
            if (!n || typeof n !== "object")
                return n;
            if (n.type === "sym" && n.name === name)
                return group(clone(value));
            const copy = Array.isArray(n) ? [] : {};
            for (const key in n)
                copy[key] = typeof n[key] === "object" && n[key] !== null ? put(n[key], name, value) : n[key];
            return copy;
        };
        /* r(t) of a vector the paper defines, written out */
        const vectorOf = (n) => {
            if (n && n.type === "call" && vectors.has(n.name)) {
                const def = vectors.get(n.name);
                if (def.params.length === n.args.length) {
                    let body = clone(def.node);
                    def.params.forEach((p, k) => { body = put(body, p, n.args[k]); });
                    return items(body) ? body : null;
                }
            }
            return items(n) ? n : null;
        };
        const d = (f, v, order) => call("diff", order ? [clone(f), sym(v), num(order)] : [clone(f), sym(v)]);
        const sum = (terms) => terms.reduce((a, b) => op("+", a, b));
        const need = (ok, message) => {
            if (!ok)
                throw new Error(message);
        };
        const factorial = (k) => k <= 1 ? 1 : k * factorial(k - 1);

        const expand = (n) => {
            if (!n || typeof n !== "object" || (n.type === "call" && n.name === "dsolve"))
                return n;
            for (const key of ["value", "arg", "sub", "left", "right"])
                if (n[key])
                    n[key] = expand(n[key]);
            if (n.args)
                n.args = n.args.map(expand);
            if (n.rows)
                n.rows = n.rows.map((r) => r.map(expand));
            if (n.type !== "call")
                return n;
            const a = n.args;
            if ((n.name === "diff" || n.name === "integrate") && a.length >= 2) {
                const vec = vectorOf(a[0]);
                if (vec)
                    return row(items(vec).map((c) => call(n.name, [c].concat(a.slice(1).map(clone)))));
                return n;
            }
            const two = ["grad", "div", "curl", "jacobian", "hessian", "laplacian"];
            if (two.indexOf(n.name) >= 0) {
                need(a.length === 2 && names(a[1]),
                     n.name + "(f, [x, y, z]): the variables as a vector of names");
                const vs = names(a[1]);
                const F = n.name === "grad" || n.name === "hessian" || n.name === "laplacian"
                    ? null : vectorOf(a[0]);
                if (n.name === "grad")
                    return row(vs.map((v) => d(a[0], v)));
                if (n.name === "laplacian")
                    return group(sum(vs.map((v) => d(a[0], v, 2))));
                if (n.name === "hessian")
                    return { type: "matrix", rows: vs.map((u) => vs.map((v) =>
                        u === v ? d(a[0], u, 2) : call("diff", [d(a[0], u), sym(v)]))) };
                need(F && items(F).length === vs.length,
                     n.name + "([P, Q, R], [x, y, z]): a vector field of as many components as variables");
                const c = items(F);
                if (n.name === "div")
                    return group(sum(c.map((p, k) => d(p, vs[k]))));
                if (n.name === "jacobian")
                    return { type: "matrix", rows: c.map((p) => vs.map((v) => d(p, v))) };
                if (vs.length === 2)
                    return group(op("-", d(c[1], vs[0]), d(c[0], vs[1])));
                need(vs.length === 3, "curl takes a field in two or three variables");
                return row([op("-", d(c[2], vs[1]), d(c[1], vs[2])),
                            op("-", d(c[0], vs[2]), d(c[2], vs[0])),
                            op("-", d(c[1], vs[0]), d(c[0], vs[1]))]);
            }
            if (n.name === "taylor" && !(keepTaylor && a[1] && a[1].type === "sym")) {
                const vs = names(a[1]);
                const point = a[2] && (items(a[2]) || [a[2]]);
                const degree = a[3] && a[3].type === "num" ? Number(a[3].text) : NaN;
                need(a.length === 4 && vs && point && point.length === vs.length &&
                     Number.isInteger(degree) && degree >= 0 && degree <= 8,
                     "taylor(f, x, a, n) or taylor(f, [x, y], [a, b], n), n a whole number up to 8");
                /* every multi-index of order up to n */
                const indexes = [];
                const fill = (k, left, acc) => {
                    if (k === vs.length) {
                        indexes.push(acc.slice());
                        return;
                    }
                    for (let o = 0; o <= left; o++)
                        fill(k + 1, left - o, acc.concat([o]));
                };
                fill(0, degree, []);
                const terms = [];
                for (const index of indexes) {
                    /* the derivative at the point: a variable of order 0 put
                     * in, the others differentiated there (diff's fourth
                     * argument), one after another */
                    let g = clone(a[0]);
                    vs.forEach((v, k) => { if (!index[k]) g = put(g, v, point[k]); });
                    vs.forEach((v, k) => {
                        if (index[k])
                            g = call("diff", [g, sym(v), num(index[k]), clone(point[k])]);
                    });
                    let term = g;
                    const divisor = index.reduce((m, o) => m * factorial(o), 1);
                    if (divisor > 1)
                        term = op("/", group(term), num(divisor));
                    vs.forEach((v, k) => {
                        if (index[k])
                            term = op("*", term, op("^", group(op("-", sym(v), clone(point[k]))), num(index[k])));
                    });
                    terms.push(term);
                }
                let poly = group(sum(terms));
                /* its variables are outside every diff: unknowns of their own */
                for (const v of vs) {
                    const u = unknown(v);
                    const rename = (m) => {
                        if (!m || typeof m !== "object")
                            return;
                        if (m.type === "sym" && m.name === v)
                            m.name = u;
                        for (const key in m)
                            if (typeof m[key] === "object")
                                rename(m[key]);
                    };
                    rename(poly);
                }
                return poly;
            }
            return n;
        };
        const before = JSON.stringify(node);
        const result = expand(clone(node));
        return JSON.stringify(result) === before ? node : result;
    }

    /* Whether a tree writes a number with a unit, `2 m`: a juxtaposition
     * whose left side is a number. */
    static writesQuantity(n) {
        if (!n || typeof n !== "object")
            return false;
        if (n.type === "unit" ||
            (n.type === "binary" && n.implicit && n.left && n.left.type === "num" &&
             n.right && n.right.type === "sym"))
            return true;
        for (const key of ["value", "arg", "sub", "left", "right"])
            if (Engine.writesQuantity(n[key]))
                return true;
        for (const list of [n.args, ...(n.rows || [])])
            if (list)
                for (const item of list)
                    if (Engine.writesQuantity(item))
                        return true;
        return false;
    }

    /* The single-letter names a tree uses (Latin or Greek), but e, i and
     * π, and not the unknowns already given (\t). */
    static loneLetters(n, out) {
        out = out || [];
        if (!n || typeof n !== "object")
            return out;
        if (n.type === "sym" && new Regex(/^[A-Za-zα-ωΑ-Ω]$/).IsMatch(n.name) &&
            n.name !== "e" && n.name !== "i" && n.name !== "π" && out.indexOf(n.name) < 0)
            out.push(n.name);
        for (const key of ["value", "arg", "sub", "left", "right"])
            Engine.loneLetters(n[key], out);
        for (const list of [n.args, ...(n.rows || [])])
            if (list)
                for (const item of list)
                    Engine.loneLetters(item, out);
        return out;
    }

    /* Evaluate one source string.  A definition goes through Define and a
     * trailing `=` through the expression form; both answer the same shape. */
    /* An `=` region's answer from Numeric (phase 3 of the plan): the value
     * on intervals, every shown digit right, in the region's format and the
     * unit system's unit.  Null when Numeric cannot read it -- a calculus
     * call, dsolve, a function or a name it does not have, a complex value,
     * a syntax it does not read -- and GiAC is asked next.  An error
     * Numeric is sure of (a division by zero, units that do not match, a
     * temperature added, a conversion to other dimensions) is the region's. */
    numericAnswer(expression, text, options) {
        if (typeof BigFloat === "undefined" || !this.names ||
            Engine.calculusPattern.IsMatch(expression) || OdeSolve.read(expression) ||
            Engine.hasAlignSource(expression) || expression.indexOf("∞") >= 0)
            return null;
        let node;
        try {
            node = MathAst.parse(expression);
        } catch (error) {
            return null;
        }
        /* `R = (20 m/s)^2/(10 m/s^2) =` labels a value: a name the paper
         * does not define, then the value, which is what is answered */
        const label = node.type === "eval" ? node.value : node;
        if (label && label.type === "binary" && label.op === "=" && label.left &&
            (label.left.type === "sym" || label.left.type === "subscript") &&
            !(label.left.type === "sym" && this.names.has(label.left.name)))
            node = label.right;
        const format = options && options.format && typeof options.format === "object"
                     ? ResultFormat.of(options.format) : null;
        let result;
        try {
            /* a name whose definite integral GiAC did not work out is the
             * quadrature's (a formula's own calculus goes to GiAC first) */
            result = Numeric.evaluate(node, { digits: Engine.precision(), names: this.names,
                                              format: format, quadrature: true });
        } catch (error) {
            if (error instanceof NumericError) {
                if (Engine.numericErrors.indexOf(error.kind) >= 0)
                    throw new Error(error.message);
                /* neither engine answered: Numeric's reason is more use than
                 * "the paper does not work this out" (`ln(0)`, a pole) */
                if (Engine.numericReasons.indexOf(error.kind) >= 0)
                    this.numericWhy = error.message;
                /* any reason, for a range GiAC is not asked about */
                this.numericLast = error.message;
            }
            return null;
        }
        return { Text: result.text, Latex: "", Approximate: result.approximate,
                 Definition: false, Name: "", Empty: false, Warning: "",
                 Formatted: !!format, Tree: result.ast };
    }

    /* Whether a source's calculus is definite integrals alone, which the
     * quadrature can give a value. */
    static definiteOnly(source) {
        let node;
        try {
            node = MathAst.parse(source);
        } catch (error) {
            return false;
        }
        let only = true, any = false;
        Symbolic.walk(node, (n) => {
            if (n.type !== "call" || !Symbolic.operations.has(n.name))
                return;
            if (n.name === "integrate" && (n.args || []).length === 4)
                any = true;
            else
                only = false;
        });
        return any && only;
    }

    /* A formula with a definite integral GiAC has no closed form for:
     * Numeric's value with the quadrature on (`NumericQuadrature`), every
     * digit shown right, or null when it is not one or the quadrature
     * cannot bound it (the reason kept for the region's error). */
    quadratureAnswer(expression, options) {
        if (typeof BigFloat === "undefined" || !this.names)
            return null;
        let node;
        try {
            node = MathAst.parse(new Regex(/\s*=\s*$/).Replace(expression, ""));
        } catch (error) {
            return null;
        }
        let definite = false;
        Symbolic.walk(node, (n) => {
            if (n.type === "call" && n.name === "integrate" && (n.args || []).length === 4)
                definite = true;
        });
        if (!definite)
            return null;
        const format = options && options.format && typeof options.format === "object"
                     ? ResultFormat.of(options.format) : null;
        let result;
        try {
            result = Numeric.evaluate(node, { digits: Engine.precision(), names: this.names,
                                              format: format, quadrature: true });
        } catch (error) {
            if (error instanceof NumericError &&
                Engine.numericErrors.indexOf(error.kind) >= 0)
                throw new Error(error.message);
            if (typeof Symbolic !== "undefined" && error && error.message)
                Symbolic.why = (Symbolic.why ? Symbolic.why + "; " : "") +
                               Locale.Text("numerically: {0}", error.message);
            return null;
        }
        Engine.numericRegions = (Engine.numericRegions || 0) + 1;
        return { Text: result.text, Latex: "", Approximate: true,
                 Definition: false, Name: "", Empty: false, Warning: "",
                 Formatted: !!format, Tree: result.ast };
    }

    evaluate(source, options) {
        const text = typeof source === "string" ? source.trim() : "";
        if (!text)
            return { Text: "", Approximate: false, Definition: false, Name: "", Empty: true };

        /* A reason is the region's own: an earlier region's failed integral
         * must not explain this one, and the quadrature appends to the
         * reason it finds. */
        if (typeof Symbolic !== "undefined") {
            Symbolic.why = "";
            Symbolic.failure = "";
        }
        this.numericWhy = "";
        this.numericLast = "";

        const definition = Engine.definition(text);
        /* a unit the paper declares: its error, or nothing to show */
        if (definition && definition.unit) {
            const why = Units.extraError(definition.unit);
            if (why)
                throw new Error(why);
            return { Text: "", Latex: "", Approximate: false, Definition: true,
                     Name: definition.unit, Empty: false, Warning: "" };
        }
        let expression = definition ? definition.rhs : Engine.expression(text);
        if (!expression)
            throw new Error(Locale.Text("there is nothing to calculate"));

        /* `2 m to` with no unit yet is not a conversion: the region says
         * what is missing. */
        if (Engine.endsWithWord(expression, "to"))
            throw new Error(Locale.Text("a conversion needs a unit after `to`"));

        expression = Engine.imaginaryJ(expression);
        /* the palette's ∞, written as the name `infinity` */
        expression = expression.split("∞").join("infinity");

        /* A pasted formula may be LaTeX; evaluate its linear reading while the
         * region keeps the source the person wrote. */
        if (typeof MathLatex !== "undefined" && MathLatex.looksLike(expression)) {
            try {
                expression = MathLatex.source(expression);
            } catch (error) {
                /* Keep the original; the evaluators say what they cannot read. */
            }
        }

        /* A cases block is display notation, but its nested if form can be
         * evaluated.  Without a final else row there is no value; a
         * definition that would name nothing is an error, not a display. */
        const withIf = Engine.casesToIfSource(expression);
        if (!withIf) {
            if (definition !== null)
                throw new Error(Locale.Text("a function defined with cases needs a final else row, such as `; 0])`"));
            return { Text: "", Latex: "", Approximate: false,
                     Definition: false, Name: "", Empty: false };
        }
        expression = withIf;
        /* `assuming(a != 0, …)` states conditions for Show steps; the region
         * evaluates the formula inside, and refuses a malformed wrapper */
        if (expression.indexOf("assuming") >= 0 && typeof StepSource !== "undefined") {
            const wrapped = StepSource.assumptions(expression);
            if (wrapped.error)
                throw new Error(wrapped.error);
            expression = wrapped.source;
        }
        /* a worked operation inside a formula -- y[5] - euler(…) -- is
         * answered first and its answer put in its place: Numeric and GiAC
         * then see the rest, the vectors of a range among it */
        if (!definition)
            expression = this.workedInside(expression);
        /* the formula as written, for the quadrature past GiAC */
        const written = expression;

        /* an arrow inside a formula was a conversion; it is `to` now */
        if (expression.indexOf("→") >= 0 || expression.indexOf("->") >= 0)
            throw new Error(Locale.Text("→ works a formula out, at its end; a conversion is written `to`"));

        /* `→` works the formula out symbolically (decision 20): GiAC's
         * exact answer, checked with numbers, or the region says why not */
        if (Engine.arrow(text)) {
            if (definition)
                throw new Error(Locale.Text("→ works a formula out; a definition is written with := alone"));
            const exact = Symbolic.exact(expression, this, options);
            Engine.symbolicRegions = (Engine.symbolicRegions || 0) + 1;
            return exact;
        }

        if (!definition) {
            const numeric = this.numericAnswer(expression, text, options);
            if (numeric) {
                Engine.numericRegions = (Engine.numericRegions || 0) + 1;
                return numeric;
            }
            /* the calculus is GiAC's, each answer checked with numbers */
            if (typeof Symbolic !== "undefined" && !OdeSolve.read(expression)) {
                const symbolic = Symbolic.answer(expression, this, options) ||
                                 Symbolic.formula(expression, this, options);
                if (symbolic) {
                    Engine.symbolicRegions = (Engine.symbolicRegions || 0) + 1;
                    return symbolic;
                }
            }
        }

        const params = definition ? Engine.parameters(definition.name) : [];
        /* a dsolve that is the whole formula: GiAC's desolve, checked in the
         * equation (decision 18), then the paper's own solver (OdeSolve),
         * its answer written out by GiAC (OdeSolve.shown) */
        if (!definition && typeof Symbolic !== "undefined") {
            const solved = Symbolic.dsolve(expression, this, options);
            if (solved) {
                Engine.symbolicRegions = (Engine.symbolicRegions || 0) + 1;
                return solved;
            }
        }
        const ode = OdeSolve.read(expression);
        if (!ode)
            expression = Engine.symbolSource(expression, params,
                                             this.defined);
        const calculus = ode ? OdeSolve.solve(ode, this.defined)
                             : Engine.calculusSource(expression, params, this.defined, this.vectors);
        expression = calculus.text;
        if (ode && !definition) {
            const shown = OdeSolve.shown(calculus.text, calculus.renames, calculus.prefix);
            if (shown) {
                Engine.symbolicRegions = (Engine.symbolicRegions || 0) + 1;
                return Symbolic.result(shown.text, shown.tree, false, false);
            }
        }

        /* `align` is a derivation drawn, with nothing to calculate */
        if (Engine.hasAlignSource(expression))
            return { Text: "", Latex: "", Approximate: false,
                     Definition: definition !== null,
                     Name: definition ? definition.name : "", Empty: false };
        /* a definite integral with no closed form: its value, numerically */
        const numeric = this.quadratureAnswer(written, options);
        if (numeric)
            return numeric;
        /* past Numeric and GiAC, the region's error says what is missing */
        throw new Error(Engine.unanswered(text, this.numericWhy, this.defined, this.numericLast));
    }

    static solveBlock(equations, variables, resolve, initial, bounds, weights,
                      info, options) {
        if (options && options.mode === "minerr")
            return Minerr.minerr(equations, variables, initial, bounds,
                                 weights, options.constraints || "", info);
        const names = SolveBlock.variableNames(variables);
        const declaredUnits = {};
        const declared = SolveBlock.solveVariables(variables);
        let hasDeclaredUnit = false;
        for (let i = 0; i < declared.length; i++)
            if (declared[i].unit) {
                declaredUnits[declared[i].name] = declared[i].unit;
                hasDeclaredUnit = true;
            }
        /* A bound may carry a unit the variable only infers from the
         * equations; without this the early bound read fails before the
         * unit-aware path can see it. */
        if (!hasDeclaredUnit &&
            typeof bounds === "string" &&
            new Regex(/[0-9)\]]\s+[A-Za-zµ°Ω]/).IsMatch(bounds)) {
            SolveBlock.inferUnits(declared, equations);
            for (let i = 0; i < declared.length; i++)
                if (declared[i].unit)
                    declaredUnits[declared[i].name] = declared[i].unit;
        }
        const ranges = SolveBlock.parseBounds(bounds, names, declaredUnits);
        if (info) {
            info.valid = false;
            info.unit = false;
            info.residual = "";
            info.diagnostics = "";
        }
        try {
            const values = SolveBlock.solveLinearValues(equations, variables, resolve,
                                                    weights, info);
            if (!SolveBlock.inBounds(values, names, ranges))
                throw new Error(Locale.Text("the linear solution is outside the solve bounds"));
            if (info)
                info.valid = true;
            return SolveBlock.formatSolution(names, values, ", ");
        } catch (error) {
            /* a block that declares units is the unit-aware path's: the
             * unitless one cannot read `x [m]` */
            if (error && error.linearOnly === true && !hasDeclaredUnit) {
                try {
                    return SolveBlock.solveNonlinear(equations, variables, initial,
                                                 bounds, weights, info);
                } catch (nonlinear) {
                    error = nonlinear;
                }
            }
            if (!initial && !bounds && !weights) {
                const symbolic = SolveBlock.solveSymbolic(equations, variables);
                if (symbolic)
                    return symbolic;
                const system = SolveBlock.solveSystemSymbolic(equations, variables);
                if (system)
                    return system;
            }
            const lines = typeof equations === "string"
                        ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                        : [];
            if (lines.length >= names.length) {
                try {
                    return SolveBlock.solveUnitLeastSquares(
                        equations, variables, initial, bounds, weights, info);
                } catch (unitError) {
                    const declared = SolveBlock.solveVariables(variables)
                        .some((variable) => variable.declared === true);
                    if (declared || !(unitError &&
                                      unitError.couldNotInfer === true))
                        error = unitError;
                }
            }
            throw error;
        }
    }

    /* The text of a quantity: a number, then a unit when there is one. */
    static parseQuantity(text, source, label) {
        const who = label || Locale.Text("the ODE");
        const clean = Engine.asciiMinus(String(text)).trim();
        if (!clean)
            throw new Error(Locale.Text("{0} needs a single quantity{1}", who, (source ? " for " + source : "")));
        const space = clean.indexOf(" ");
        let numberText = clean;
        let unit = "";
        if (space >= 0) {
            numberText = clean.slice(0, space);
            unit = clean.slice(space + 1).trim();
            if (!unit || unit.indexOf(" ") >= 0 || unit.indexOf("\t") >= 0)
                throw new Error(Locale.Text("{0} needs a single quantity, got {1}{2}", who, clean, (source ? " for " + source : "")));
        }
        const value = Number(numberText);
        if (!Engine.finite(value))
            throw new Error(Locale.Text("{0} needs a single quantity, got {1}{2}", who, clean, (source ? " for " + source : "")));
        return { value: value, unit: unit, text: clean };
    }

    static odeParseQuantity(text, source) {
        return Engine.parseQuantity(text, source, Locale.Text("the ODE"));
    }

    /* Convert a quantity text to `unit` by the units' exact factors; null
     * when the answer cannot have exactly that unit. */
    static odeConvert(text, unit) {
        if (!unit)
            return null;
        /* by the units' exact factors, without the calculator */
        try {
            const to = Units.unit(unit);
            if (!to.affine && typeof BigFloat !== "undefined") {
                const r = Numeric.evaluate(MathAst.parse(String(text)), { digits: 17 });
                if (!r.matrix && Units.sameDims(r.dims, to.dims) && r.dims[7] === to.dims[7]) {
                    const si = r.si.lo.Add(r.si.hi, 128).Div(2, 128).ToNumber();
                    const value = si / to.factor;
                    if (Engine.finite(value))
                        return { value: value, unit: unit, text: value + " " + unit };
                }
            }
        } catch (error) {
            return null;
        }
        return null;
    }

    /* A substituted formula's answer as { Error, Text }, the Text a number
     * and an ASCII unit (SI's), from Numeric, the paper's names its own.
     * For a residual, a slope, an event, a weight: each is converted to the
     * unit it is wanted in, or read as a plain number.  What Numeric does
     * not read (a °C or °F after a substitution, a complex value) is an
     * Error. */
    static calculator(source) {
        const text = String(source);
        if (typeof Numeric !== "undefined" && typeof BigFloat !== "undefined" &&
            !new Regex(/°[CF]/).IsMatch(text)) {
            try {
                const engine = Engine.paperEngine;
                const r = Numeric.evaluate(MathAst.parse(text),
                                           { digits: 17, names: engine && engine.names ? engine.names : null });
                if (!r.matrix && !r.complex) {
                    const value = r.lo.Add(r.hi, 128).Div(2, 128).ToNumber();
                    if (Engine.finite(value))
                        return { Error: false, Text: r.unit ? value + " " + r.unit : String(value),
                                 Messages: [] };
                }
            } catch (error) {
                if (error instanceof NumericError && Engine.numericErrors.indexOf(error.kind) >= 0)
                    return { Error: true, Text: "", Messages: [{ Text: error.message }] };
            }
        }
        return { Error: true, Text: "", Messages: [{ Text: Locale.Text("the paper cannot evaluate {0}", text) }] };
    }

    static cacheFields(type) {
        if (type === "control")
            return ["value", "unit", "checked", "error"];
        if (type === "math")
            return ["result", "error", "failure", "definition", "name", "latex",
                    "approximate", "warning", "formatted", "resultTree", "worked"];
        if (type === "solve")
            return ["result", "error", "residual", "diagnostics"];
        if (type === "ode")
            return ["result", "error", "samples", "series", "names", "units",
                    "xUnit", "legend", "eventHit", "eventIndex", "records",
                    "markers", "initialNote", "xmin", "xmax", "labels"];
        /* The scene is built once and only read afterwards, so the cache
         * shares it rather than copying a few thousand points. */
        if (type === "plot3d")
            return ["scene", "error"];
        return [];
    }

    static cloneCacheValue(name, value) {
        if (!Array.isArray(value))
            return value;
        if (name === "markers")
            return value.map((marker) => ({ x: marker.x,
                                            values: marker.values.slice() }));
        if (name === "series")
            return value.map((row) => row.slice());
        return value.slice();
    }

    static resetRegion(region, type) {
        if (type === "math") {
            region.result      = "";
            region.error       = "";
            region.failure     = "";
            region.definition  = false;
            region.name        = "";
            region.latex       = "";
            region.approximate = false;
        } else if (type === "solve") {
            region.result = "";
            region.error = "";
            region.residual = "";
            region.diagnostics = "";
        } else if (type === "ode") {
            region.result = "";
            region.error = "";
            region.samples = [];
            region.series = [];
            region.names = [];
            region.units = [];
            region.xUnit = "";
            region.legend = [];
            region.eventHit = false;
            region.eventIndex = -1;
            region.records = [];
            region.markers = [];
            region.initialNote = "";
            region.xmin = 0;
            region.xmax = 0;
            region.labels = [];
        } else if (type === "plot3d") {
            region.scene = null;
            region.error = "";
        }
    }

    static cacheRegion(region, type) {
        const fields = {};
        const names = Engine.cacheFields(type);
        for (let i = 0; i < names.length; i++)
            fields[names[i]] = Engine.cloneCacheValue(names[i],
                                                      region[names[i]]);
        return fields;
    }

    static restoreRegion(region, type, fields) {
        const names = Engine.cacheFields(type);
        for (let i = 0; i < names.length; i++)
            region[names[i]] = Engine.cloneCacheValue(names[i],
                                                      fields[names[i]]);
    }

    static makeCache(region, type, definitionKey) {
        return {
            key: Document.regionKey(region),
            definitionKey: definitionKey,
            precision: Engine.activePrecision,
            fields: Engine.cacheRegion(region, type)
        };
    }

    /* The identifiers a region's inputs mention.  Built-ins and units are
     * filtered later by the definition table, so a false positive only costs
     * a recalculation, never a stale result. */
    static regionNames(region) {
        if (region.type === "math")
            return Engine.namesIn(region.source || "");
        if (region.type === "solve")
            return Engine.namesIn([
                region.equations || "", region.variables || "",
                region.guess || "", region.bounds || "",
                region.weights || "", region.constraints || ""
            ].join("\n"));
        if (region.type === "ode")
            return Engine.namesIn([
                region.expression || "", region.event || "",
                region.x0 || "", region.x1 || "", region.y0 || "",
                region.dy0 || "", region.tolerance || ""
            ].join("\n"));
        if (region.type === "plot3d")
            return Engine.namesIn(Document.plot3dFormulas(region).join("\n"));
        return [];
    }

    /* The definitions a region depends on, directly or through another
     * definition, as name/body pairs.  A change to an unrelated definition
     * leaves this string alone and the cached result stands. */
    static dependencyKey(region, byName) {
        const parts = [];
        const seen = [];
        const pending = Engine.regionNames(region);
        while (pending.length) {
            const name = pending.pop();
            if (seen.indexOf(name) >= 0)
                continue;
            seen.push(name);
            const record = Dictionary.Get(byName, name);
            if (!record)
                continue;
            parts.push(record.definition.name + "=" + record.definition.rhs);
            for (let i = 0; i < record.dependencies.length; i++)
                pending.push(record.dependencies[i].key);
        }
        parts.sort();
        /* a unit someone defines may be any region's */
        if (Units.extraSignature)
            parts.push("units " + Units.extraSignature);
        return parts.join("\n");
    }

    /* The regions that may define names, in the paper's order: every math
     * region that is evaluated, and for a table with a name a math region
     * of its own per definition (`Tabular.definitions`), which is evaluated
     * like any other and answers into the table (`owner`). */
    static definers(document) {
        const out = [];
        for (const region of document.regions) {
            if (region.type === "math" && region.evaluate !== false)
                out.push(region);
            else if (region.type === "table" && region.name)
                for (const d of Tabular.definitions(region))
                    out.push({ type: "math", source: d.source, owner: region });
        }
        return out;
    }

    /* Every definition's name and body, sorted: a change here can affect any
     * expression, solve or ODE, so it invalidates all of them. */    /* Every definition's name and body, sorted: a change here can affect any
     * expression, solve or ODE, so it invalidates all of them. */
    static definitionKey(document) {
        const parts = [];
        for (const region of Engine.definers(document)) {
            let definition = null;
            try {
                definition = Engine.definition(region.source || "");
            } catch (error) {
                continue;
            }
            if (definition)
                parts.push(definition.name + "=" + definition.rhs);
        }
        return parts.join("\n");
    }

    /* What the pass knows before it evaluates anything: the precision,
     * the definitions and their graph, the
     * keys a cached region is held to, and the paper's functions compiled
     * for the plots (`Compiled.functions`, `defined`, `vectors`).  The window
     * runs it alone when a worker evaluated the paper (`buildScenes`). */
    prepare(document) {
        const precision = document && document.precision;
        Engine.activePrecision = (typeof precision === "number" &&
                                  precision === precision &&
                                  precision >= 1 && precision <= 15)
                               ? Math.floor(precision) : 10;
        /* The definitions and their graph are known before the first region
         * is touched: the cache asks each region which definitions it uses,
         * not whether any definition anywhere changed. */
        const definitions = [];
        const byName = {};
        const definitionRegions = [];
        const paperUnits = [];
        for (const region of Engine.definers(document)) {
            let definition = null;
            try {
                definition = Engine.definition(region.source || "");
            } catch (error) {
                continue;
            }
            if (!definition)
                continue;
            if (definition.unit) {
                paperUnits.push({ symbol: definition.unit, definition: definition.rhs,
                                  from: "paper" });
                continue;
            }
            const names = definition.names ||
                          [Engine.baseName(definition.name)];
            const record = {
                region: region,
                definition: definition,
                key: names[0],
                keys: names,
                parameters: Engine.parameters(definition.name),
                dependencies: []
            };
            for (let d = 0; d < definitions.length; d++) {
                /* y[1] := … and y[i + 1] := … define one y together */
                if (definitions[d].keys.some((k) => names.indexOf(k) >= 0) &&
                    !(definition.element && definitions[d].definition.element)) {
                    record.duplicate = true;
                    break;
                }
            }
            definitions.push(record);
            definitionRegions.push(region);
            for (const key of names)
                if (!Dictionary.Get(byName, key))
                    byName[key] = record;
        }
        /* the units: the person's own (Insert > Unit), those the paper
         * carries (which win over the person's), then the ones it declares
         * (which win over both) */
        const declared = new Set(paperUnits.map((u) => u.symbol));
        const carried = Document.unitsValue(document.units)
            .filter((u) => !declared.has(u.symbol)).map((u) => ({ ...u, from: "carried" }));
        const mine = new Set(carried.map((u) => u.symbol));
        Units.defineUnits((Engine.globalUnits || [])
            .filter((u) => !declared.has(u.symbol) && !mine.has(u.symbol))
            .concat(carried, paperUnits));
        /* a vector defined by its elements: every y[…] record reads the
         * same right side, all of them in order, so the cache, the order
         * and Numeric see one y */
        const elementGroups = new Map();
        for (const d of definitions)
            if (d.definition.element && !d.duplicate) {
                if (!elementGroups.has(d.key))
                    elementGroups.set(d.key, []);
                elementGroups.get(d.key).push(d);
            }
        for (const [base, records] of elementGroups) {
            const combined = Engine.elementsSource(base, records);
            for (const d of records)
                d.definition = { ...d.definition, rhs: combined, own: d.definition.rhs };
        }
        /* what the paper names, which a calculus call keeps as it is, and
         * the functions it defines as vectors, which grad, div, … and diff
         * write out */
        this.defined = new Set();
        for (const d of definitions)
            for (const key of d.keys)
                this.defined.add(key);
        /* the paper's values for Numeric: a name defined once, without
         * parameters, by its source (a function is in Compiled.functions) */
        this.names = new Map();
        for (const d of definitions)
            if (!d.duplicate && !d.parameters.length && !d.definition.names)
                this.names.set(d.key, Engine.workedSource(d));
        /* the names a 3D plot's columns are read with (`Compiled.paperColumn`):
         * the last paper prepared, which in the window is its own even when a
         * worker made the pass */
        Engine.sceneNames = this.names;
        this.vectors = new Map();
        for (const d of definitions) {
            if (d.definition.names || d.definition.element)
                continue;
            let node = null;
            try {
                node = MathAst.parse(d.definition.rhs);
            } catch (error) {
                node = null;
            }
            if (node && node.type === "matrix")
                this.vectors.set(d.key, { params: Engine.parameters(d.definition.name), node: node });
        }
        /* the paper's functions, for a plot that draws f(x, y) = C or a
         * surface z = f(x, y) without reading the source at every point */
        Compiled.functions = new Map();
        for (const d of definitions) {
            const params = Engine.parameters(d.definition.name);
            if (!params.length)
                continue;
            try {
                const source = Engine.casesToIfSource(Engine.workedSource(d));
                if (source)
                    Compiled.functions.set(d.key, { params: params, node: MathAst.parse(source),
                                                    source: source });
            } catch (error) {
                /* not one a plot can write out */
            }
        }
        if (typeof Scene3D !== "undefined" && Scene3D.closures)
            Scene3D.closures.clear();
        for (let i = 0; i < definitions.length; i++) {
            const record = definitions[i];
            const names = Engine.namesIn(record.definition.rhs);
            for (let n = 0; n < names.length; n++) {
                const name = names[n];
                if (record.keys.indexOf(name) >= 0 || record.parameters.indexOf(name) >= 0)
                    continue;
                const dependency = Dictionary.Get(byName, name);
                if (dependency && dependency !== record &&
                    record.dependencies.indexOf(dependency) < 0)
                    record.dependencies.push(dependency);
            }
        }
        let hasDuplicates = false;
        const globalParts = [];
        for (let i = 0; i < definitions.length; i++) {
            globalParts.push(definitions[i].definition.name + "=" +
                             definitions[i].definition.rhs);
            if (definitions[i].duplicate)
                hasDuplicates = true;
        }
        if (Units.extraSignature)
            globalParts.push("units " + Units.extraSignature);
        const globalKey = globalParts.join("\n");
        return { definitions: definitions, byName: byName,
                 definitionRegions: definitionRegions,
                 hasDuplicates: hasDuplicates, globalKey: globalKey };
    }

    /* The definitions a paper gives twice, in document order: the later
     * record is the definition that replaces the earlier one, and `first` is
     * the region it replaced.  Mathcad flags a redefinition where it happens;
     * the window says so in its status and its Problems list. */
    static redefinitions(document) {
        const first = new Map();
        const out = [];
        for (const region of Engine.definers(document)) {
            let definition = null;
            try {
                definition = Engine.definition(region.source || "");
            } catch (error) {
                continue;
            }
            if (!definition)
                continue;
            const keys = definition.names ||
                         [Engine.baseName(definition.name)];
            /* a table's definitions are the table's */
            const shown = region.owner || region;
            const i = document.regions.indexOf(shown);
            for (const key of keys) {
                if (first.has(key)) {
                    /* y[1] := … then y[i + 1] := … is one y, in parts */
                    if (!(definition.element && first.get(key).element))
                        out.push({ region: shown, index: i, name: key,
                                   first: first.get(key) });
                } else {
                    first.set(key, { region: shown, index: i, element: !!definition.element });
                }
            }
        }
        return out;
    }

    /* `options.scenes: false` leaves the 3D plots alone, for `buildScenes`
     * where the scene can live. */
    evaluateDocument(document, options) {
        /* the pass's questions to GiAC share one server (`GiacFlow.Begin`):
         * a process per question cost some 3 ms each, and a paper of ODEs
         * asks hundreds */
        const giac = typeof GiacFlow !== "undefined" && GiacFlow.Available &&
                     typeof GiacFlow.Begin === "function";
        if (giac)
            GiacFlow.Begin();
        try {
            return this.evaluatePass(document, options);
        } finally {
            if (giac)
                GiacFlow.End();
        }
    }

    evaluatePass(document, options) {
        options = options || {};
        /* What a drawing remembered was the last pass's. */
        Engine.forget();
        const { definitions, byName, definitionRegions, hasDuplicates,
                globalKey } = this.prepare(document);
        const math = [];
        const solves = [];
        const odes = [];
        const plots = [];

        Engine.evaluated = 0;
        Engine.reused = 0;
        /* the paper's names may have changed: what was compiled against
         * them is compiled again */
        Engine.compiledCache = null;
        /* how many `=` regions each evaluator answered this pass */
        Engine.numericRegions = 0;
        Engine.ownDefinitions = 0;
        Engine.symbolicRegions = 0;
        /* the paper's values, from Numeric, are this pass's */
        Engine.paperEngine = this;
        Engine.paperValues = null;
        Engine.paperErrors = null;
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "math" && region.type !== "solve" &&
                region.type !== "ode" && region.type !== "plot3d")
                continue;

            const key = Document.regionKey(region);
            const dependencyKey = hasDuplicates
                                ? globalKey
                                : Engine.dependencyKey(region, byName);
            const cached = region.cache;
            const reusable = cached && cached.key === key &&
                             cached.definitionKey === dependencyKey &&
                             cached.precision === Engine.activePrecision;

            if (region.type === "solve") {
                if (reusable) {
                    Engine.restoreRegion(region, "solve", cached.fields);
                    Engine.reused++;
                } else {
                    Engine.resetRegion(region, "solve");
                    solves.push(region);
                }
                continue;
            }
            if (region.type === "ode") {
                if (reusable) {
                    Engine.restoreRegion(region, "ode", cached.fields);
                    Engine.reused++;
                } else {
                    Engine.resetRegion(region, "ode");
                    odes.push(region);
                }
                continue;
            }
            if (region.type === "plot3d") {
                if (options.scenes === false)
                    continue;
                if (reusable) {
                    Engine.restoreRegion(region, "plot3d", cached.fields);
                    Engine.reused++;
                } else {
                    Engine.resetRegion(region, "plot3d");
                    plots.push(region);
                }
                continue;
            }

            if (region.evaluate === false) {
                Engine.resetRegion(region, "math");
                region.cache = null;
            } else if (definitionRegions.indexOf(region) >= 0) {
                Engine.resetRegion(region, "math");
                math.push(region);
            } else if (reusable) {
                Engine.restoreRegion(region, "math", cached.fields);
                Engine.reused++;
            } else {
                Engine.resetRegion(region, "math");
                math.push(region);
            }
        }

        const pending = definitions.slice();
        const ordered = [];
        const done = {};
        while (pending.length) {
            let progress = false;
            for (let i = 0; i < pending.length; ) {
                const record = pending[i];
                let ready = true;
                for (let d = 0; d < record.dependencies.length; d++)
                    if (!Dictionary.Get(done, record.dependencies[d].key)) {
                        ready = false;
                        break;
                    }
                if (!ready) {
                    i++;
                    continue;
                }
                pending.splice(i, 1);
                ordered.push(record);
                done[record.key] = true;
                progress = true;
            }
            if (!progress) {
                for (let i = 0; i < pending.length; i++) {
                    pending[i].region.error = Locale.Text("circular definition: {0}",
                        pending[i].definition.name);
                    pending[i].region.definition = true;
                    pending[i].region.name = pending[i].definition.name;
                    pending[i].region.cache = null;
                }
                break;
            }
        }

        for (let i = 0; i < ordered.length; i++) {
            const record = ordered[i];
            const region = record.region;
            Engine.evaluated++;
            region.cache = null;
            try {
                if (record.definition.names) {
                    const answer = this.evaluate(record.definition.rhs,
                                                 { format: region.format || null });
                    const parts = answer && answer.Tree && answer.Tree.type === "matrix" &&
                                  answer.Tree.rows.length === 1 ? answer.Tree.rows[0] : null;
                    if (!parts || parts.length !== record.definition.names.length)
                        throw new Error(Locale.Text("the right side does not return {0} values",
                            record.definition.names.length));
                    record.definition.names.forEach((name, k) => {
                        this.names.set(name, MathAst.source(parts[k]));
                        if (parts[k] && parts[k].type === "matrix")
                            this.vectors.set(name, { params: [], node: parts[k] });
                    });
                    region.result      = answer.Text || "";
                    region.latex       = answer.Latex || "";
                    region.failure     = "";
                    region.definition  = true;
                    region.name        = record.definition.name;
                    region.approximate = answer.Approximate;
                    region.warning     = answer.Warning || "";
                    continue;
                }
                /* a definition with calculus, worked out once by GiAC */
                this.workOut(record);
                /* the paper's own answer -- Numeric's value, GiAC's worked
                 * calculus; a definition the paper reads but cannot
                 * evaluate (p := x^2 + 1) is its formula: a region that
                 * uses it says what it cannot do */
                let answer = this.ownDefinition(record);
                if (answer)
                    Engine.ownDefinitions = (Engine.ownDefinitions || 0) + 1;
                else
                    answer = { Text: "", Latex: "", Approximate: false, Definition: true,
                               Name: record.definition.name, Empty: false, Warning: "" };
                region.result      = answer.Text;
                region.latex       = answer.Latex || "";
                region.failure     = "";
                region.definition  = true;
                region.name        = answer.Name;
                region.approximate = answer.Approximate;
                region.warning     = answer.Warning || "";
                /* what Numeric knows is wrong: x := 2 m + 3 is a sum of
                 * different dimensions */
                if (!record.parameters.length && !record.duplicate) {
                    SolveBlock.paperValue(record.key);
                    if (Engine.paperErrors && Engine.paperErrors.has(record.key))
                        region.error = Engine.paperErrors.get(record.key);
                }
            } catch (error) {
                region.error = Engine.message(error);
                region.failure = typeof Symbolic !== "undefined" &&
                                 Symbolic.failure ? Symbolic.failure : "";
                region.warning = "";
                region.definition = true;
                region.name = record.definition.name;
            }
        }

        for (let i = 0; i < solves.length; i++) {
            const region = solves[i];
            Engine.evaluated++;
            try {
                const resolve = (name) => {
                    const known = SolveBlock.paperValue(name);
                    if (known && known.dims.every((d) => d === 0))
                        return known.value;
                    const answer = Engine.calculator(name);
                    if (answer.Error)
                        throw new Error(Locale.Text("the solve block does not know {0}", name));
                    const value = Number(Engine.asciiMinus(answer.Text));
                    if (!Engine.finite(value))
                        throw new Error(Locale.Text("the solve block needs scalar numbers, not {0}", name));
                    return value;
                };
                const info = {};
                region.result = Engine.solveBlock(region.equations || "",
                                                  region.variables || "",
                                                  resolve,
                                                  region.guess || "",
                                                  region.bounds || "",
                                                  region.weights || "",
                                                  info,
                                                  { mode: region.mode || "find",
                                                    constraints: region.constraints || "" });
                if (info.minerr) {
                    region.residual = info.residual || "";
                    region.diagnostics = info.diagnostics || "";
                } else if (info.unit) {
                    region.residual = info.residual || "";
                    region.diagnostics = info.diagnostics || "";
                } else {
                    region.residual = SolveBlock.solveResidual(
                        region.equations || "", region.variables || "",
                        region.result);
                    region.diagnostics = SolveBlock.solveDiagnostics(info);
                    if (!region.diagnostics)
                        region.diagnostics = SolveBlock.nonlinearDiagnostics(
                            region.equations || "", region.variables || "",
                            region.result, region.weights || "");
                    const iterations = SolveBlock.solveIterations(info);
                    if (iterations)
                        region.diagnostics += (region.diagnostics ? "\n" : "") +
                                              iterations;
                }
            } catch (error) {
                region.error = Engine.message(error);
                region.warning = "";
            }
            region.cache = Engine.makeCache(
                region, "solve", hasDuplicates ? globalKey
                                               : Engine.dependencyKey(region,
                                                                      byName));
        }

        for (let i = 0; i < odes.length; i++) {
            Engine.evaluated++;
            try {
                odes[i].result = OdeSolver.evaluateOde(odes[i]);
            } catch (error) {
                odes[i].error = Engine.message(error);
                odes[i].samples = [];
                odes[i].series = [];
            }
            odes[i].cache = Engine.makeCache(
                odes[i], "ode", hasDuplicates ? globalKey
                                              : Engine.dependencyKey(odes[i],
                                                                     byName));
        }

        /* A table answers for the definitions it makes: the first error
         * among them is its own. */
        for (const region of document.regions)
            if (region.type === "table")
                region.error = "";
        for (const record of definitions) {
            const owner = record.region.owner;
            if (owner && record.region.error && !owner.error)
                owner.error = record.region.error;
        }

        /* A 3D plot after the definitions: a surface may use them.  Its
         * scene is the computed field; an error in it stays in the region. */
        for (let i = 0; i < plots.length; i++)
            Engine.buildScene(plots[i], hasDuplicates ? globalKey
                                                      : Engine.dependencyKey(plots[i],
                                                                             byName));

        for (let i = 0; i < math.length; i++) {
            const region = math[i];
            if (definitionRegions.indexOf(region) >= 0 ||
                region.evaluate === false)
                continue;
            Engine.evaluated++;
            try {
                const answer = this.evaluate(region.source,
                                             { format: region.format || null });
                region.result      = answer.Text;
                region.latex       = answer.Latex || "";
                region.failure     = "";
                region.approximate = answer.Approximate;
                region.warning     = answer.Warning || "";
                region.formatted   = answer.Formatted === true;
                region.resultTree  = answer.Tree || null;
            } catch (error) {
                region.error = Engine.message(error);
                region.failure = typeof Symbolic !== "undefined" &&
                                 Symbolic.failure ? Symbolic.failure : "";
                region.resultTree = null;
            }
            region.cache = Engine.makeCache(
                region, "math", hasDuplicates ? globalKey
                                              : Engine.dependencyKey(region,
                                                                     byName));
        }
        Engine.warnHiddenUnits(math, this.defined);
        for (const region of document.regions)
            if (region.type === "control")
                SheetControl.sync(document, region);
        return document;
    }

    /* Watched expressions (`PaperWatch`): each source evaluated against this
     * pass's definitions with the paper's precision and units.  A blank
     * source or one neither engine answers is that row's error; one row
     * never stops the others.  The region counters are left as the pass
     * wrote them: a watch is a view, not a region. */
    watchValues(sources) {
        const out = [];
        const numeric = Engine.numericRegions;
        const symbolic = Engine.symbolicRegions;
        const own = Engine.ownDefinitions;
        try {
            for (const raw of sources || []) {
                const source = String(raw === undefined || raw === null
                                      ? "" : raw).trim();
                if (!source) {
                    out.push({ source: source, text: "", approximate: false,
                               error: Locale.Text("a watch needs an expression") });
                    continue;
                }
                try {
                    const answer = this.evaluate(source, { format: null });
                    out.push({ source: source, text: answer.Text || "",
                               approximate: answer.Approximate === true,
                               error: "" });
                } catch (error) {
                    out.push({ source: source, text: "", approximate: false,
                               error: Engine.message(error) });
                }
            }
        } finally {
            Engine.numericRegions = numeric;
            Engine.symbolicRegions = symbolic;
            Engine.ownDefinitions = own;
        }
        return out;
    }

    /* One 3D plot's scene, the computed field; an error in it stays in the
     * region. */
    static buildScene(region, dependencyKey) {
        Engine.evaluated++;
        try {
            region.scene = new Scene3D(region).build();
            region.error = region.scene.errors.join("; ");
        } catch (error) {
            region.scene = null;
            region.error = Engine.message(error);
        }
        region.cache = Engine.makeCache(region, "plot3d", dependencyKey);
    }

    /* The 3D plots of a paper a worker evaluated (`options.scenes: false`):
     * a scene keeps compiled functions and is drawn where it is built, so it
     * is built here, after the pass, with the definitions the pass left in
     * the one calculator -- a reused one as the pass would have reused it. */
    buildScenes(document) {
        for (const job of this.sceneWork(document))
            Engine.buildScene(job.region, job.dependencyKey);
    }

    /* `buildScenes` in two halves: the reused scenes restored now, and the
     * others answered as `{ region, dependencyKey }`, each one cleared, for
     * `buildScene` -- which the window calls one at a time, between two
     * events, so a paper of 3D plots does not hold it for all of them. */
    sceneWork(document) {
        const { byName, hasDuplicates, globalKey } = this.prepare(document);
        const work = [];
        for (const region of document.regions) {
            if (region.type !== "plot3d")
                continue;
            const key = Document.regionKey(region);
            const dependencyKey = hasDuplicates
                                ? globalKey : Engine.dependencyKey(region, byName);
            const cached = region.cache;
            if (cached && cached.key === key &&
                cached.definitionKey === dependencyKey &&
                cached.precision === Engine.activePrecision) {
                Engine.restoreRegion(region, "plot3d", cached.fields);
                Engine.reused++;
                continue;
            }
            Engine.resetRegion(region, "plot3d");
            work.push({ region: region, dependencyKey: dependencyKey });
        }
        return work;
    }

    /* What `SceneTask` needs for one plot: the region's persisted shape and
     * the paper's functions by source, as `Plane.request` sends them.  No
     * constants are sent: the worker reads them through
     * `Compiled.paperConstant`. */
    static sceneRequest(region) {
        const functions = [];
        const names = [];
        const collect = (text) => {
            for (const name of Engine.namesIn(String(text)))
                if (names.indexOf(name) < 0)
                    names.push(name);
        };
        Compiled.functions.forEach((f, key) => {
            if (!f.source)
                return;
            functions.push({ key: key, params: f.params, source: f.source });
            collect(f.source);
        });
        const data = Document.regionData(region);
        const strings = (v) => {
            if (typeof v === "string")
                collect(v);
            else if (v && typeof v === "object")
                for (const key in v)
                    strings(v[key]);
        };
        strings(data);
        /* the paper's value of every name the plot writes, as the window
         * has it: a worker has no pass of the paper */
        const constants = names.map((name) => {
            const value = Compiled.paperConstant(name);
            return [name, Engine.finite(value) ? value : null];
        });
        /* and the columns its data and fits read, as the window has them */
        const columns = [];
        const column = (text) => {
            if (!text || columns.some((c) => c[0] === text))
                return;
            try {
                columns.push([text, Compiled.paperColumn(text)]);
            } catch (error) {
                /* the window's build says why */
            }
        };
        for (const s of (data.surfaces || []).filter((one) => one.kind === "fit").concat(data.data || []))
            [s.x, s.y, s.z].forEach(column);
        return Engine.plainOut({
            /* a worker has no Runtime.LibraryPath to find GiAC's server */
            giacServer: typeof GiacFlow !== "undefined" ? GiacFlow.Server : "",
            region: data,
            functions: functions,
            constants: constants,
            columns: columns
        });
    }

    /* A worker's half (`SceneTask`): the scene of `sceneRequest`'s region,
     * as `Scene3D.toData`, or `{ unavailable: true }` when a name was not
     * resolved by the request, which leaves the scene to the window. */
    static workScene(message) {
        if (typeof GiacFlow !== "undefined")
            GiacFlow.Use(message.giacServer || "");
        const functions = Compiled.functions, constants = Compiled.constants;
        const columns = Compiled.columns;
        Compiled.functions = new Map();
        for (const f of message.functions || [])
            Compiled.functions.set(f.key, { params: f.params,
                                            node: MathAst.parse(f.source),
                                            source: f.source });
        Compiled.constants = new Map(message.constants || []);
        Compiled.columns = new Map(message.columns || []);
        Compiled.unresolved = false;
        try {
            const scene = new Scene3D(message.region).build();
            if (Compiled.unresolved)
                return { unavailable: true };
            return { scene: scene.toData(), error: scene.errors.join("; ") };
        } finally {
            Compiled.functions = functions;
            Compiled.constants = constants;
            Compiled.columns = columns;
            Compiled.unresolved = false;
        }
    }

    /* ------------------------------------------------------ in a worker */

    /* What a worker is sent to evaluate the paper as the window would: the
     * paper as it is saved, and each region's cache, so a region whose inputs
     * and definitions did not change is reused there too.  A 3D plot's cache
     * holds its scene and stays home (`buildScenes`).  Plain data. */
    static passMessage(document, watches) {
        return Engine.plainOut({
            /* a worker has no Runtime.LibraryPath to find GiAC's server */
            giacServer: typeof GiacFlow !== "undefined" ? GiacFlow.Server : "",
            /* the person's own units, which a worker has no settings for */
            units: Engine.globalUnits || [],
            document: document.toJSON(),
            caches: document.regions.map((region) =>
                region.type === "plot3d" || !region.cache ? null : region.cache),
            /* the window's Watch list: a view evaluated after the pass, never
             * part of the document */
            watches: Array.isArray(watches) ? watches.slice() : []
        });
    }

    /* A definition's right side as the paper computes with it: the form GiAC
     * worked its calculus out to (`region.worked`, while the source is the
     * one it was worked from), or the source. */
    static workedSource(record) {
        const worked = record.region && record.region.worked;
        return worked && worked.from === record.definition.rhs ? worked.text
                                                               : record.definition.rhs;
    }

    /* A definition whose right side has calculus -- fx(x, y) := diff(f(x, y),
     * x), I := integrate(x^2, 0, 1, x) -- worked out once by GiAC, exactly
     * and checked, its parameters free names: Numeric, the solvers and the
     * plots compute with the answer, not with the calculus at every point.
     * Kept on the region (`worked`, a runtime field the worker hands the
     * window) with the source it came from. */
    workOut(record) {
        const region = record.region;
        const rhs = record.definition.rhs;
        const ode = typeof OdeSolve !== "undefined" ? OdeSolve.read(rhs) : null;
        if (typeof Symbolic === "undefined" || record.duplicate || !Symbolic.Available ||
            record.definition.element ||
            (!ode && !Engine.calculusPattern.IsMatch(rhs))) {
            region.worked = null;
            return;
        }
        if (region.worked && region.worked.from === rhs)
            return;
        let tree = null;
        try {
            tree = ode ? this.odeFunction(rhs, ode, record.parameters)
                       : Symbolic.answer(rhs, this, { keep: record.parameters, noConstant: true },
                                         true).Tree;
        } catch (error) {
            tree = null;
        }
        region.worked = tree ? { from: rhs, text: MathAst.source(tree) } : null;
        if (!region.worked)
            return;
        if (record.parameters.length) {
            const source = Engine.casesToIfSource(region.worked.text);
            if (source)
                Compiled.functions.set(record.key, { params: record.parameters,
                                                     node: MathAst.parse(source), source: source });
        } else {
            this.names.set(record.key, region.worked.text);
            if (Engine.paperValues)
                Engine.paperValues.delete(record.key);
        }
    }

    /* Y(x) := dsolve(…): the solution as a function of the definition's
     * parameter -- GiAC's desolve, checked, or the paper's own solver
     * written out by GiAC -- when it is one explicit formula in it (an
     * implicit solution, a system or one with free constants is not a
     * function of x alone).  A parameter named otherwise than the equation's
     * variable takes its place: Y(t) := dsolve(y' = y, 1, 0) is e^t. */
    odeFunction(rhs, ode, parameters) {
        let tree = null;
        const solved = Symbolic.dsolve(rhs, this, {});
        if (solved && solved.Tree)
            tree = solved.Tree;
        else {
            const calculus = OdeSolve.solve(ode, this.defined);
            if (calculus.prefix)
                return null;
            const shown = OdeSolve.shown(calculus.text, calculus.renames, "");
            tree = shown ? shown.tree : null;
        }
        if (!tree || tree.type === "matrix" || (tree.type === "binary" && tree.op === "="))
            return null;
        const free = Symbolic.free(tree, this.defined || new Set());
        if (free.every((name) => parameters.indexOf(name) >= 0))
            return tree;
        if (parameters.length === 1 && free.length === 1)
            return Symbolic.renamed(tree, new Map([[free[0], parameters[0]]]));
        return null;
    }

    /* The formula with each worked operation it holds, but not the whole
     * formula's own (Symbolic.answer's), replaced by its answer; the text
     * as it was when there is none or one has no answer. */
    workedInside(expression) {
        if (typeof Worked === "undefined" || !Worked.operations.size)
            return expression;
        let ast;
        try {
            ast = MathAst.parse(expression);
        } catch (error) {
            return expression;
        }
        const top = ast && ast.type === "eval" ? ast.value : ast;
        if (!top || (top.type === "call" && Worked.operations.has(top.name)))
            return expression;
        let changed = false, missing = false;
        const put = (n) => {
            if (!n || typeof n !== "object")
                return n;
            if (Array.isArray(n))
                return n.map(put);
            if (n.type === "call" && Worked.operations.has(n.name)) {
                let answer = null;
                try {
                    answer = Worked.answer(n, this, { format: null, inner: true }, true);
                } catch (error) {
                    answer = null;
                }
                if (!answer || !answer.Tree) {
                    missing = true;
                    return n;
                }
                changed = true;
                return { type: "group", value: answer.Tree };
            }
            const copy = {};
            for (const key in n)
                copy[key] = n[key] && typeof n[key] === "object" ? put(n[key]) : n[key];
            return copy;
        };
        const replaced = put(ast);
        return changed && !missing ? MathAst.source(replaced) : expression;
    }

    /* The person's own units a paper uses -- named in its formulas, solve
     * and ODE blocks and plots, or in another of them it uses -- to carry
     * in it when it is saved (the preference), so it reads the same on a
     * machine without them. */
    static carriedUnits(document, own) {
        const list = own || Engine.globalUnits || [];
        if (!list.length || !document)
            return [];
        const names = new Set();
        for (const region of document.regions) {
            if (["math", "solve", "ode", "plot", "plot3d"].indexOf(region.type) < 0)
                continue;
            /* every text field: a formula, a block's lines, a plot's curves */
            const walk = (value) => {
                if (typeof value === "string") {
                    for (const name of Engine.namesIn(value))
                        names.add(name);
                } else if (Array.isArray(value)) {
                    value.forEach(walk);
                } else if (value && typeof value === "object") {
                    for (const key in value)
                        walk(value[key]);
                }
            };
            walk(Document.regionData(region));
        }
        const used = new Set();
        const add = (symbol) => {
            const unit = list.find((u) => u.symbol === symbol);
            if (!unit || used.has(symbol))
                return;
            used.add(symbol);
            for (const name of Engine.namesIn(unit.definition))
                add(name);
        };
        for (const name of names)
            add(name);
        return list.filter((u) => used.has(u.symbol)).map((u) => Document.unitsValue([u])[0]);
    }

    /* The carried units that are not the person's of the same symbol, as
     * "nudo" for the status line when the paper opens. */
    static unitConflicts(document) {
        const out = [];
        for (const u of Document.unitsValue(document && document.units)) {
            const mine = (Engine.globalUnits || []).find((g) => g.symbol === u.symbol);
            if (mine && mine.definition !== u.definition)
                out.push(u.symbol);
        }
        return out;
    }

    /* Why a formula has no answer: a function no table has, or what the
     * paper's evaluators said (GiAC's reason, then Numeric's own for a
     * domain, a pole or an overflow).  `defined` is the paper's names, so
     * an index of a name it does not define can say so. */
    static unanswered(expression, numericWhy, defined, numericLast) {
        const why = typeof Symbolic !== "undefined" && Symbolic.why ? Symbolic.why : "";
        if ((numericLast || numericWhy) && typeof Symbolic !== "undefined" &&
            Symbolic.failure === "range")
            return numericLast || numericWhy;
        let ast = null;
        try {
            ast = MathAst.parse(new Regex(/\s*=\s*$/).Replace(String(expression).trim(), ""));
        } catch (error) {
            return why || Locale.Text("the formula cannot be read");
        }
        /* a call to a name no table has: a misspelt function */
        const known = (name) => Catalog.functions.some((f) => f.name === name) ||
            Compiled.functions.has(name) || Symbolic.operations.has(name) ||
            (typeof Worked !== "undefined" && Worked.operations.has(name)) ||
            Numeric.knows(name) || ["align", "cases", "if"].indexOf(name) >= 0;
        const unknown = [];
        Symbolic.walk(ast, (n) => {
            if (n.type === "call" && !known(n.name) && unknown.indexOf(n.name) < 0)
                unknown.push(n.name);
        });
        if (unknown.length)
            return unknown.length === 1
                 ? Locale.Text("{0} is not a function the paper knows", unknown[0])
                 : Locale.Text("{0} are not functions the paper knows", unknown.join(", "));
        /* v[2] of a name with no value: no vector to take it from */
        let unindexed = "";
        Symbolic.walk(ast, (n) => {
            if (!unindexed && n.type === "index" && n.arg && n.arg.type === "sym" &&
                !(defined && defined.has(n.arg.name)))
                unindexed = n.arg.name;
        });
        if (unindexed)
            return Locale.Text("{0} has no value: an index takes an element of a vector or a matrix",
                               unindexed);
        return why || numericWhy || Locale.Text("the paper does not work this out");
    }

    /* A definition's answer from the paper itself, or null when it is not the
     * paper's own (a name defined twice, a dsolve, calculus GiAC did not
     * work out, a value Numeric cannot read: a formula in free names, a
     * function it does not have).  A name is Numeric's value of its (worked)
     * source, in the region's format; a function is its source, read but not
     * evaluated (its parameters' units are its calls').  A final error (a division by zero, a sum of two
     * dimensions) throws: the region's error. */
    ownDefinition(record) {
        if (record.duplicate || typeof Numeric === "undefined")
            return null;
        const region = record.region;
        /* a table's vectors are defined for the paper, and shown nowhere */
        if (region.owner)
            return null;
        const rhs = Engine.workedSource(record);
        /* calculus GiAC left is the formula's, but a definite integral of a
         * name, which the quadrature gives a value */
        if ((Engine.calculusPattern.IsMatch(rhs) &&
             !(record.parameters.length === 0 && Engine.definiteOnly(rhs))) ||
            OdeSolve.read(rhs) || Engine.hasAlignSource(rhs))
            return null;
        const source = Engine.casesToIfSource(rhs);
        if (!source)
            throw new Error(Locale.Text("a function defined with cases needs a final else row, such as `; 0])`"));
        let node;
        try {
            node = MathAst.parse(source);
        } catch (error) {
            return null;
        }
        const own = (text, approximate, formatted) => ({
            Text: text, Latex: "", Approximate: approximate, Definition: true,
            Name: record.definition.name, Empty: false, Warning: "", Formatted: formatted });
        const final = (error) => error instanceof NumericError &&
                                 Engine.numericErrors.indexOf(error.kind) >= 0;
        /* a function is its source: its parameters' units are its calls' */
        if (record.parameters.length)
            return own("", false, false);
        const format = region.format && typeof region.format === "object"
                     ? ResultFormat.of(region.format) : null;
        try {
            const r = Numeric.evaluate(node, { digits: Engine.precision(), names: this.names,
                                               format: format, quadrature: true });
            return own(r.text, r.approximate, !!format);
        } catch (error) {
            if (final(error))
                throw new Error(error.message);
            return null;
        }
    }

    /* A worker's half (`EvalTask`): the pass with no scenes, answered as each region's computed fields and its
     * new cache, by index. */
    static workPass(message) {
        const msg = Engine.plainIn(message);
        if (typeof GiacFlow !== "undefined")
            GiacFlow.Use(msg.giacServer || "");
        Engine.globalUnits = msg.units || [];
        const document = Document.parse(msg.document);
        if (document.regions.length !== msg.caches.length)
            throw new Error(Locale.Text("the paper did not reach the worker whole"));
        document.regions.forEach((region, i) => {
            if (msg.caches[i])
                region.cache = msg.caches[i];
        });
        const engine = new Engine();
        engine.evaluateDocument(document, { scenes: false });
        const watches = Array.isArray(msg.watches)
                      ? engine.watchValues(msg.watches) : [];
        return Engine.plainOut({
            regions: document.regions.map((region) => {
                const names = Engine.workerFields(region.type);
                if (!names.length)
                    return null;
                const fields = {};
                for (const name of names)
                    fields[name] = region[name];
                return { type: region.type, fields: fields,
                         cache: region.cache || null };
            }),
            evaluated: Engine.evaluated,
            reused: Engine.reused,
            watches: watches
        });
    }

    /* What a worker writes into a region and the window copies back: the
     * cached fields, and an ODE's reduction, which no cache restores. */
    static workerFields(type) {
        if (type === "plot3d")
            return [];
        if (type === "table")
            return ["error"];
        const names = Engine.cacheFields(type);
        return type === "ode" ? names.concat(["order", "reduced", "reduceDepth"])
                              : names;
    }

    /* The window's half: a worker's answer into the paper it was asked about,
     * region by region; the caller checked that its inputs did not change. */
    static applyPass(document, answer) {
        const a = Engine.plainIn(answer);
        /* The scenes restored below are compiled against this pass's
         * constants, so a closure cached for the last one is stale. */
        if (typeof Scene3D !== "undefined" && Scene3D.closures)
            Scene3D.closures.clear();
        a.regions.forEach((r, i) => {
            const region = document.regions[i];
            if (!r || !region || region.type !== r.type)
                return;
            for (const name in r.fields)
                region[name] = r.fields[name];
            region.cache = r.cache;
        });
        Engine.evaluated = a.evaluated;
        Engine.reused = a.reused;
    }

    /* A message carries plain data and refuses a number that is not finite;
     * an ODE that failed half-way has NaN in it.  Such a number travels as
     * `{ $number: "NaN" }`, an `undefined` property not at all, and an
     * `undefined` in an array as null -- which is what JSON would have done,
     * said here instead of refused there. */
    static plainOut(value) {
        if (typeof value === "number")
            return Number.isFinite(value) ? value : { $number: String(value) };
        if (Array.isArray(value))
            return value.map((v) => v === undefined ? null : Engine.plainOut(v));
        if (value && typeof value === "object") {
            const out = {};
            for (const key in value)
                if (value[key] !== undefined && typeof value[key] !== "function")
                    out[key] = Engine.plainOut(value[key]);
            return out;
        }
        return value === undefined ? null : value;
    }

    static plainIn(value) {
        if (Array.isArray(value))
            return value.map(Engine.plainIn);
        if (value && typeof value === "object") {
            const out = {};
            let count = 0;
            for (const key in value) {
                out[key] = Engine.plainIn(value[key]);
                count++;
            }
            if (count === 1 && typeof value.$number === "string")
                return Number(value.$number);
            return out;
        }
        return value;
    }

    /* Numeric samples of `expression` over [xmin, xmax], for a plot.  The
     * expression's own names are the paper's; only `x` is substituted, with a
     * number, so the curve is the curve. */
    /* A plotted value: the decimal of an exact answer, `√(3) ≈ 1.73` or
     * `1 ∕ 8 = 0.125`, which Number would read as nothing (a hole in the
     * curve where the value is a surd). */
    static sampleValue(text) {
        let t = Engine.asciiMinus(String(text));
        for (const sign of ["≈", "="]) {
            const at = t.lastIndexOf(sign);
            if (at >= 0)
                t = t.slice(at + 1);
        }
        t = t.trim();
        return t ? Number(t) : NaN;
    }

    /* What drawing a region costs and does not change between two passes: a
     * plot's samples, a plane's geometry, a matrix or data summary.  A key
     * is any JSON value; a thrown error is remembered and thrown again.  The
     * pass forgets it all, because the paper's values and the compiled
     * functions a plot reads are the pass's. */
    static remember(key, compute) {
        const text = JSON.stringify(key);
        let entry = Engine.remembered.get(text);
        if (!entry) {
            try {
                entry = { value: compute() };
            } catch (error) {
                entry = { error: error };
            }
            if (Engine.remembered.size >= Engine.rememberLimit)
                Engine.remembered.clear();
            Engine.remembered.set(text, entry);
        }
        if (entry.error)
            throw entry.error;
        return entry.value;
    }

    static forget() {
        Engine.remembered.clear();
        Engine.pass++;
    }

    /* Whether `key` is remembered, and a value computed elsewhere (a
     * worker's) kept as `remember` would have kept it. */
    static remembers(key) {
        return Engine.remembered.has(JSON.stringify(key));
    }

    static keep(key, value) {
        if (Engine.remembered.size >= Engine.rememberLimit)
            Engine.remembered.clear();
        Engine.remembered.set(JSON.stringify(key), { value: value });
    }

    /* A plot is drawn again on every repaint of the sheet (a zoom, the
     * window growing, a click), and its samples are the pass's: the same
     * array until the next `evaluateDocument`.  Read it, do not change it. */
    /* A plot's (x, y) of two columns the paper defines: the points, in SI,
     * null where a value is not real.  The columns have one length. */
    columnPoints(xText, yText) {
        const column = (text) => Numeric.column(MathAst.parse(String(text)),
                                                { digits: Engine.precision(), names: this.names });
        const xs = column(xText), ys = column(yText);
        if (xs.length !== ys.length)
            throw new Error(Locale.Text("({0}, {1}) needs two columns of one length: {2} and {3}",
                                        xText, yText, xs.length, ys.length));
        return xs.map((x, k) => x === null || ys[k] === null ? null : [x, ys[k]]);
    }

    /* One column of the paper as numbers (SI), the cells that are none left
     * out: a histogram's or a box plot's data. */
    columnValues(text) {
        return Numeric.column(MathAst.parse(String(text)), { digits: Engine.precision(), names: this.names })
            .filter((v) => v !== null);
    }

    sample(expression, xmin, xmax, count, variable, log) {
        /* While a worker evaluates, the paper's definitions are on their
         * way: a sample the last pass did not keep waits for this one
         * (`Engine.passing`), and is not remembered. */
        const logScale = log === true;
        const key = ["sample", expression, xmin, xmax, count, variable, logScale];
        if ((Engine.passing || Engine.sceneTasks > 0) && !Engine.remembers(key))
            throw new Error(Locale.Text("Calculating…"));
        return Engine.remember(
            key,
            () => this.sampleNow(expression, xmin, xmax, count, variable, logScale));
    }

    sampleNow(expression, xmin, xmax, count, variable, log) {
        if (!Engine.finite(xmin) || !Engine.finite(xmax))
            throw new Error(Locale.Text("the plot needs a finite range"));
        if (log && (!(xmin > 0) || !(xmax > 0)))
            throw new Error(Locale.Text("a log x axis needs positive bounds"));
        if (xmax === xmin)
            xmax = log ? xmin * 10 : xmin + 1;
        if (count === undefined)
            count = 240;
        count = Math.floor(count);
        if (count < 2)
            count = 2;
        if (count > 1000)
            count = 1000;

        const name = typeof variable === "string" && variable.trim()
                   ? variable.trim() : "x";
        const answers = [];
        /* Plain arithmetic is compiled once and sampled in JavaScript: a
         * plot is redrawn on every zoom and click, and evaluating each point
         * was the cost.  What Compiled does not read Numeric may (a unit that
         * cancels, a factorial, %); what neither reads has no samples
         * below. */
        let compiled = null;
        try {
            const source = name === "x" || Engine.namesIn(expression).indexOf("x") >= 0
                         ? expression
                         : Engine.substitute(expression, { [name]: "x" }, "");
            compiled = Compiled.of(source) || Numeric.plotClosure(expression, [name]);
        } catch (error) {
            compiled = null;
        }
        /* log x samples evenly in log10 x, so every decade has the same
         * number of points instead of starving the small end */
        const lxmin = log ? Math.log10(xmin) : 0;
        const lxmax = log ? Math.log10(xmax) : 0;
        const at = (i) => log
            ? Math.pow(10, lxmin + (lxmax - lxmin) * i / (count - 1))
            : xmin + (xmax - xmin) * i / (count - 1);
        if (compiled) {
            for (let i = 0; i < count; i++) {
                const x = at(i);
                const value = compiled(x, 0, 0);
                answers.push(Engine.finite(value) ? value : null);
            }
            return answers;
        }

        /* what neither compiles has no samples */
        for (let i = 0; i < count; i++)
            answers.push(null);
        return answers;
    }
}

/* `Engine.remember`'s table and how many entries it keeps. */
Engine.remembered = new Map();
Engine.rememberLimit = 512;
/* Counts the passes: an answer computed for an earlier one is stale. */
Engine.pass = 0;
/* True in the window while a worker evaluates the paper: the definitions
 * the plots read are the worker's until the answer is applied. */
Engine.passing = false;
/* How many 3D scenes a worker is building: the settings preview and the unit
 * dialog wait for them. */
Engine.sceneTasks = 0;

/* The Numeric errors that are final, the region's; any other kind (a
 * function or a name it lacks) lets GiAC try the formula. */
/* the kinds of Numeric's errors no other engine is asked about; `elements`
 * is a vector defined by its elements that misses one or uses one early */
Engine.numericErrors = ["division", "mismatch", "affine", "conversion", "elements", "optimization"];
/* Numeric's reasons worth keeping for a region neither engine answers: a
 * logarithm of zero, a tangent's pole, a factorial past its interval. */
Engine.numericReasons = ["domain", "precision", "overflow", "function"];
/* The catalog's first quantity for each dimension key, built on first use
 * by `Engine.resultQuantity` for a compound unit (N⋅m is Energy). */
Engine.quantityByDims = null;
Engine.symbolPrefix = "papersym";
Engine.symbolLetters = new Set(["a", "b", "d", "h", "l", "o", "t", "u",
                                "B", "D", "P", "R", "U",
                                "α", "γ", "δ", "θ", "ρ", "σ", "τ", "φ",
                                "Π", "Σ"]);
Engine.symbolLetter = new Regex(/(^|[^A-Za-z0-9_\\])[abdhlotuBDPRUαγδθρστφΠΣ]($|[^A-Za-z0-9_(])/);
Engine.keptSymbol = new Regex(/["']?papersym([A-Za-z\u0370-\u03ff])["']?/);
Engine.calculusCalls = new Set(["limit", "diff", "integrate", "sum", "product",
                                "implicitdiff", "dirderiv", "dirderivto", "tangentplane",
                                "grad", "div", "curl", "jacobian",
                                "hessian", "laplacian", "taylor",
                                "linearize", "chainrule", "changevars",
                                "secondderivtest", "tripleproduct",
                                "multiintegrate", "averagevalue", "centerofmass",
                                "surfacearea", "errorprop", "lagrange",
                                "relatedrates", "line", "linedir", "plane",
                                "planen", "lineeq", "lineeqd", "planeeq",
                                "distpointline", "distpointplane", "distlines",
                                "projectpointline", "projectpointplane",
                                "intersectlineplane", "midpoint", "slope",
                                "distance", "completesquare", "partialfractions",
                                "trigexpand", "rref", "rank", "trace",
                                "nullspace", "eigenvalues", "eigenvectors",
                                "characteristicpoly", "gramschmidt",
                                "columnspace", "rowspace", "unit", "proj",
                                "angle", "correlation", "normalpdf", "normalcdf",
                                "binomialpdf", "trapezoid", "simpson",
                                "separable", "firstorderlinear", "secondorder",
                                "byundeterminedcoefficients", "byvariationofparameters",
                                "cauchyEuler", "bylaplacetransform", "byseries",
                                "reduceorder", "covariance", "skewness", "kurtosis",
                                "quartile", "percentile", "mode", "binomialcdf",
                                "normalquantile", "bisection", "brent", "newton", "secant", "broyden", "neldermead",
                                "interpolate", "euler", "rungekutta", "lu", "qr",
                                "binomialquantile", "studenttpdf", "studenttcdf",
                                "studenttquantile", "chisquarepdf", "chisquarecdf",
                                "chisquarequantile", "frequencytable", "ztest",
                                "ttest", "chi2test", "poissonpdf", "poissoncdf",
                                "poissonquantile", "ttest2", "chi2independence",
                                "richardson", "adaptive", "heun", "cubicspline", "lspline", "pspline", "cspline",
                                "linsolve", "diagonalize", "anova1", "linregtest",
                                "fpdf", "fcdf", "fquantile", "cholesky", "ztest2",
                                "ttestpaired", "svd", "svds",
                                "polyfit",
                                "polyfitc",
                                "polyfitstat",
                                "polyfitband",
                                "expfit",
                                "expfitc",
                                "expfitstat",
                                "expfitband",
                                "powerfit",
                                "powerfitc",
                                "powerfitstat",
                                "powerfitband",
                                "logisticfit",
                                "logisticfitc",
                                "logisticfitstat",
                                "logisticfitband",
                                "regress",
                                "regressc",
                                "regressstat",
                                "regressband"]);
Engine.spacedDigits = new Regex(/[0-9] +[0-9]/);
Engine.numberBefore = new Regex(/(?:^|[^A-Za-z0-9_.])([0-9]+(?:\.[0-9]+)?)$/);
Engine.numberAfter = new Regex(/^ +([0-9]+(?:\.[0-9]+)?)/);
Engine.constants = { "ℊ": "9.80665 m/s^2" };
Engine.imaginaryUnit = new Regex(/(^|[^A-Za-z])i([^A-Za-z]|$)/);
Engine.calculusPattern = new Regex(/(limit|diff|integrate|sum|product|implicitdiff|dirderiv|dirderivto|tangentplane|grad|div|curl|jacobian|hessian|laplacian|taylor|linearize|chainrule|changevars|secondderivtest|tripleproduct|multiintegrate|averagevalue|centerofmass|surfacearea|errorprop|lagrange|relatedrates|line|linedir|plane|planen|lineeq|lineeqd|planeeq|distpointline|distpointplane|distlines|projectpointline|projectpointplane|intersectlineplane|midpoint|slope|distance|completesquare|partialfractions|trigexpand|rref|rank|trace|nullspace|eigenvalues|eigenvectors|characteristicpoly|gramschmidt|columnspace|rowspace|unit|proj|angle|correlation|normalpdf|normalcdf|binomialpdf|trapezoid|simpson|separable|firstorderlinear|secondorder|byundeterminedcoefficients|byvariationofparameters|cauchyEuler|bylaplacetransform|byseries|reduceorder|covariance|skewness|kurtosis|quartile|percentile|mode|binomialcdf|normalquantile|bisection|brent|newton|secant|broyden|neldermead|interpolate|euler|rungekutta|lu|qr|binomialquantile|studenttpdf|studenttcdf|studenttquantile|chisquarepdf|chisquarecdf|chisquarequantile|frequencytable|ztest|ttest|chi2test|poissonpdf|poissoncdf|poissonquantile|ttest2|chi2independence|richardson|adaptive|heun|cubicspline|lspline|pspline|cspline|linsolve|diagonalize|anova1|linregtest|fpdf|fcdf|fquantile|cholesky|ztest2|ttestpaired|svd|svds|polyfit|polyfitc|polyfitstat|polyfitband|expfit|expfitc|expfitstat|expfitband|powerfit|powerfitc|powerfitstat|powerfitband|logisticfit|logisticfitc|logisticfitstat|logisticfitband|regress|regressc|regressstat|regressband)\s*\(/);
/* the units a person defines in Insert > Unit, which every paper has; the
 * window sets them from its settings, a worker from the pass's message */
Engine.globalUnits = [];
