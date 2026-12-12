/*
 * Engine -- the calculation half of Math Papper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A paper's definitions are evaluated in dependency order, then expressions
 * in document order.  A region whose text is `name := expression` is a
 * definition and goes to Qalculate.Define; a definition can therefore use a
 * value written below it.  That is a real variable table (libqalculate's),
 * not a textual substitution: `mass := 2 kg` plus `force := mass*accel` is
 * the quantity `6 N`, and a function such as `f(x) := x^2` is a function.
 *
 * `Reset` before each pass is what makes a deleted or edited definition
 * disappear.  Qalculate rebuilds its calculator on the first call after it,
 * so the system definitions are read again and no user name survives.
 *
 * The one substitution left is the plot's independent `x`: it is replaced
 * with a number in the expression, so a worksheet variable called `x` does
 * not stop `sin(x)` from being a curve.
 */
"use strict";

export class Engine {

    /* `name := rhs`, or null for an expression.  The left side may be a
     * plain name or a function signature: `f(x)`, `f(x, y)`. */
    /* The source Math > Factor writes: the expression wrapped in factor(),
     * an equation's left side or a definition's right side.  A comparison or
     * an empty source has nothing to factor, so it answers "". */
    static factorSource(source) {
        const text = String(source === undefined || source === null
                            ? "" : source).trim();
        if (!text || text.indexOf("<") >= 0 || text.indexOf(">") >= 0 ||
            text.indexOf("!=") >= 0 || text.indexOf("==") >= 0)
            return "";
        const assign = text.indexOf(":=");
        if (assign >= 0) {
            const left = text.slice(0, assign).trim();
            const right = text.slice(assign + 2).trim();
            return left && right ? left + " := factor(" + right + ")" : "";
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
            return "factor(" + left + ")" + (right ? " = " + right : " =");
        }
        return "factor(" + text + ")";
    }

    /* Qalculate reads an unknown `name(...)` as the variable "name" times
     * its argument; the quoted name in the answer is the signature.  Answer
     * the call names that were read that way, for a region to warn about. */
    static unknownFunctions(source, result) {
        if (!result || result.Error || !result.Text)
            return [];
        const answer = String(result.Text);
        const pattern = new Regex(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
        const names = [];
        for (const match of pattern.Matches(String(source || ""))) {
            const name = match.Group(1);
            if (names.indexOf(name) < 0 &&
                answer.indexOf('"' + name + '"') >= 0)
                names.push(name);
        }
        return names;
    }

    /* A single letter the paper does not define is a name, not one of
     * Qalculate's units or constants, unless it is one of the SI units a
     * letter writes (m, g, s, A, K, N, J, W, V, C, F, H, T, L, S, Ω) or it
     * is written as a unit: right after its number (`3 t`, `2 h`), under a
     * quantity's fraction bar (`60 km/h`) or after `to`.  So `t` alone is
     * not a tonne, `h` not an hour, `b` not a barn, `φ` not the golden
     * ratio and `σ` not Stefan's constant; e, i, π, c and G keep their
     * meaning.  Such a letter is given a name Qalculate does not know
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

    /* The letters `symbolSource` kept as names in an answer, in order. */
    static symbolNames(text) {
        const names = [];
        for (const match of Engine.keptSymbol.Matches(String(text || ""))) {
            const name = match.Group(1);
            if (names.indexOf(name) < 0)
                names.push(name);
        }
        return names;
    }

    static unsymbol(text) {
        return Engine.keptSymbol.Replace(String(text || ""), "$1");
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
                add(region, region.name + " is also the " +
                    units.get(region.name) + ": in this paper " +
                    region.name + " is this value, also after a number");
            for (const name of uses.get(region) || [])
                if (!(region.definition && region.name === name))
                    add(region, name + " is the paper's " + name +
                        ", not the " + units.get(name));
        }
    }

    /* A new calculator for a pass, with the paper's own constants: ℊ, the
     * script g of the palette, is standard gravity (ISO's g_n), so `g` can
     * stay the gram and a name a paper defines.  Defined in Qalculate, it
     * reaches formulas, solve blocks, ODEs and plots alike. */
    static resetCalculator() {
        if (!Engine.hasCalculator)
            return;
        Qalculate.Reset();
        for (const name in Engine.constants)
            Qalculate.Define(name, Engine.constants[name], { Format: "text" });
    }

    /* What Qalculate answers without a message but a calculation paper
     * must not show as a value: a division by zero, and a sum it left as it
     * was because its terms cannot be added -- 2 kg + 3 s.  Qalculate adds
     * every pair of terms it can, so a sum of two terms that are numbers
     * once their units are stripped, and whose quotient is not a number, is
     * a sum of different dimensions.  Angles are dimensionless by
     * convention (2 rad + 3) and are left alone.  Answers the sentence, or
     * "". */
    static resultProblem(text) {
        const shown = Engine.lastSide(String(text || ""));
        if (!shown)
            return "";
        if (Engine.divisionByZero.IsMatch(shown))
            return "division by zero";
        const terms = Engine.topTerms(shown);
        if (terms.length < 2)
            return "";
        const numbers = [];
        for (const term of terms)
            if (!Engine.angleUnit.IsMatch(term) &&
                Engine.qalculateTrue("isNumber(stripunits(" + term + "))"))
                numbers.push(term);
        for (let i = 1; i < numbers.length; i++)
            if (!Engine.qalculateTrue("isNumber((" + numbers[0] + ") / (" +
                                      numbers[i] + "))"))
                return "the units do not match: " + numbers[0] + " and " +
                       numbers[i] + " cannot be added";
        return "";
    }

    /* The last side of an answer Qalculate writes as exact = mixed ≈
     * decimal; "" for a relation or a list of solutions, which is not one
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

    /* The terms of a sum, outside every bracket: Qalculate writes a binary
     * plus or minus with a space on each side, a sign without one. */
    static topTerms(text) {
        const terms = [];
        let depth = 0, start = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(" || c === "[" || c === "{")
                depth++;
            else if (c === ")" || c === "]" || c === "}")
                depth--;
            else if (depth === 0 && (c === "+" || c === "−" || c === "-") &&
                     text[i - 1] === " " && text[i + 1] === " ") {
                terms.push(text.slice(start, i).trim());
                start = i + 1;
            }
        }
        terms.push(text.slice(start).trim());
        return terms.filter((term) => term.length > 0);
    }

    static qalculateTrue(expression) {
        if (!Engine.hasCalculator)
            return false;
        try {
            const answer = Qalculate.Eval(expression,
                                          { Format: "text", Timeout: 500 });
            return !answer.Error && answer.Text === "1";
        } catch (error) {
            return false;
        }
    }

    /* Qalculate reads digits a space apart as one number -- a thousands
     * gap, 1 000 000 -- so `4 1/s` is 41/s and `x^2 3` is x^23, while the
     * sheet draws a product.  Answers the first such pair outside a matrix
     * as `4 1 is read as 41`, or "". */
    static joinedNumbers(text) {
        const source = String(text || "");
        /* evaluate runs for every sample of a 3D scene: the walk below is
         * only for a source that has a digit, spaces and a digit */
        if (!Engine.spacedDigits.IsMatch(source))
            return "";
        let depth = 0;
        for (let i = 0; i < source.length; i++) {
            const c = source[i];
            /* a matrix's columns are a space apart */
            if (c === "[") depth++;
            else if (c === "]") depth--;
            if (depth > 0 || c !== " ")
                continue;
            const left = Engine.numberBefore.Match(source.slice(0, i));
            const right = Engine.numberAfter.Match(source.slice(i));
            if (left && right)
                return left.Group(1) + " " + right.Group(1) + " is read as " +
                       left.Group(1) + right.Group(1);
        }
        return "";
    }

    /* The names Qalculate quoted in an answer because nothing defines them
     * ('w' in 3'w'), in the order they appear. */
    static undefinedNames(text) {
        const names = [];
        for (const match of Engine.quotedName.Matches(String(text || ""))) {
            const name = match.Group(1);
            if (names.indexOf(name) < 0)
                names.push(name);
        }
        return names;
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
     * m/s^2), or "" for an expression.  The difference from resultQuantity
     * matters: an antiderivative ending in "+ C" would land on the coulomb,
     * and an expression with a variable named a on the are. */
    static resultUnit(result) {
        try {
            return Engine.parseQuantity(result).unit;
        } catch (error) {
            return "";
        }
    }

    /* The Catalog quantity of the unit at the end of a result ("6 N" is
     * Force, "2 m/s" is Speed), or "" when the tail is not a unit the
     * catalog knows. */
    static resultQuantity(result) {
        const text = String(result === undefined || result === null
                            ? "" : result).trim();
        if (!text)
            return "";
        const at = text.lastIndexOf(" ");
        const tail = at >= 0 ? text.slice(at + 1) : "";
        if (!tail)
            return "";
        for (let i = 0; i < Catalog.units.length; i++)
            if (Catalog.units[i].symbol === tail)
                return Catalog.units[i].quantity;
        return "";
    }

    static definition(source) {
        const at = source.indexOf(":=");
        if (at < 0)
            return null;

        const name = source.slice(0, at).trim();
        const rhs  = source.slice(at + 2).trim();

        if (!Engine.leftSide(name))
            throw new Error(`"${name}" is not a variable or function name`);
        if (!rhs)
            throw new Error(`"${name}" has no expression after :=`);
        return { name: name, rhs: rhs };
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

    /* A trailing `=` is Mathcad's "show the value" and not Qalculate's
     * equality; strip it, but not the `=` of `:=`, `>=`, `<=` or `!=`. */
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
     * 2.5j.  Qalculate knows i, not j, so a numeric j is read as i; a j that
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
        const open = name.indexOf("(");
        return open >= 0 ? name.slice(0, open) : name;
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

    /* Replace whole identifiers with a value, outside quotes.  Used for the
     * plot's `x`; the worksheet's names are Qalculate's now. */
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

    /* Qalculate writes a negative number with U+2212; JavaScript's Number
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

    /* `format` is a result format: a number the paper spells itself, so the
     * unit is asked for unprefixed (123.4 µm would hide the value the
     * scientific notation is about). */
    static options(format) {
        const options = { Format: "text", Timeout: 1000, Precision: Engine.precision() };
        if (format)
            options.Prefixes = false;
        return options;
    }

    /* Qalculate 5.12 added LaTeX output.  It is a second evaluation, so only
     * ask when the library can answer; older builds did not have the method. */
    static latexAvailable() {
        if (typeof Qalculate === "undefined" || !Qalculate.Available ||
            typeof Qalculate.Latex !== "function")
            return false;
        const parts = Qalculate.Version.split(".");
        return Number(parts[0]) * 100 + Number(parts[1]) >= 512;
    }

    /* A `cases([...])` call is display notation for a piecewise function.
     * Qalculate has `if(cond, then, else)`, so a cases with a final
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

    /* The source as Qalculate takes its calculus, and the renames to undo
     * in the result:
     *  - a limit in Qalculate's order, limit(f, a, x), whichever order it
     *    was written in (the palette and LaTeX write limit(f, x, a), and it
     *    reads "lim x→a");
     *  - the variable of diff, integrate, limit, sum and product is an
     *    unknown of its own inside that call (`\t`): written plainly, t is a
     *    tonne, u is unknown to integrate, θ is Heaviside's step and m a
     *    metre, so diff(t^2, t) came back unevaluated;
     *  - integrate(f, x) with a bare symbol is the antiderivative (Qalculate
     *    would take x for the lower bound);
     *  - a function's parameters are Qalculate's own argument unknowns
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
                const at = { diff: 1, integrate: 3, limit: 2, sum: 3, product: 3 }[n.name];
                const v = at !== undefined ? n.args[at] : null;
                if (bare(v) && params.indexOf(v.name) < 0) {
                    const letter = free(v.name);
                    if (letter) {
                        out.renames.set(letter, v.name);
                        rename(n, v.name, "\\" + letter);
                        changed = true;
                    }
                }
                if (at !== undefined && !Engine.writesQuantity(n))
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
                throw new Error("too many variables in one formula");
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

    /* The vector calculus a guide asks for, written out in diff before
     * Qalculate sees it (it has none of these, and no derivative of a
     * vector):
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

    /* The answer to `expression` with each ln(z) of a constant complex z
     * written ln|z| + i arg(z), or null when that does not make it free of
     * i.  Qalculate integrates √(4 − y²) with complex logarithms and leaves
     * them so in a definite integral. */
    static realLogs(expression) {
        const options = { Format: "text", Unicode: false, Timeout: 1000, Precision: 15 };
        const first = Qalculate.Eval(expression, options);
        if (first.Error || !first.Text)
            return null;
        const text = Scene3D.exactSide(first.Text);
        let out = "", changed = false;
        for (let i = 0; i < text.length; i++) {
            if (text.startsWith("ln(", i) && (i === 0 || !new Regex(/[A-Za-z_]/).IsMatch(text[i - 1]))) {
                let j = i + 3, depth = 1;
                while (j < text.length && depth > 0) {
                    if (text[j] === "(") depth++;
                    else if (text[j] === ")") depth--;
                    j++;
                }
                const arg = text.slice(i + 3, j - 1);
                const rest = new Regex(/sqrt|cbrt|pi|[0-9.\s+\-*\/^()]/).Replace(arg, "");
                if (new Regex(/^i+$/).IsMatch(rest)) {
                    out += "(ln(abs(" + arg + ")) + i*arg(" + arg + "))";
                    changed = true;
                    i = j - 1;
                    continue;
                }
            }
            out += text[i];
        }
        if (!changed)
            return null;
        const second = Qalculate.Eval(out, Engine.options());
        if (second.Error || !second.Text || Engine.complexLog.IsMatch(second.Text) ||
            Engine.imaginaryUnit.IsMatch(Scene3D.exactSide(second.Text)))
            return null;
        return second;
    }

    /* The exact side of `exact ≈ approximation`, the ≈ outside brackets. */
    static exactPart(text) {
        let depth = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(" || c === "[")
                depth++;
            else if (c === ")" || c === "]")
                depth--;
            else if (depth === 0 && c === "≈" && i > 0)
                return text.slice(0, i).trim();
        }
        return text;
    }

    /* A result with its renamed unknowns given back their names: Qalculate
     * writes the unknown \t as 't'. */
    static unrename(text, renames) {
        let t = String(text);
        for (const entry of renames)
            t = t.split("'" + entry[0] + "'").join(entry[1]);
        return t;
    }

    /* Evaluate one source string.  A definition goes through Define and a
     * trailing `=` through the expression form; both answer the same shape. */
    /* An `=` region's answer from Numeric (phase 3 of the plan): the value
     * on intervals, every shown digit right, in the region's format and the
     * unit system's unit.  Null when Numeric cannot read it -- a calculus
     * call, dsolve, a function or a name it does not have, a complex value,
     * Qalculate's own syntax -- and Qalculate answers as before.  An error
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
         * does not define, then the value -- what Qalculate answered too */
        const label = node.type === "eval" ? node.value : node;
        if (label && label.type === "binary" && label.op === "=" && label.left &&
            (label.left.type === "sym" || label.left.type === "subscript") &&
            !(label.left.type === "sym" && this.names.has(label.left.name)))
            node = label.right;
        const format = options && options.format && typeof options.format === "object"
                     ? ResultFormat.of(options.format) : null;
        let result;
        try {
            result = Numeric.evaluate(node, { digits: Engine.precision(), names: this.names,
                                              format: format });
        } catch (error) {
            if (error instanceof NumericError &&
                Engine.numericErrors.indexOf(error.kind) >= 0)
                throw new Error(error.message);
            return null;
        }
        const warnings = [];
        const joined = Engine.joinedNumbers(text);
        if (joined)
            warnings.push("numbers side by side are one number: " + joined +
                          " (write * for a product)");
        return { Text: result.text, Latex: "", Approximate: result.approximate,
                 Definition: false, Name: "", Empty: false, Warning: warnings.join("; "),
                 Formatted: !!format, Tree: result.ast };
    }

    evaluate(source, options) {
        const text = typeof source === "string" ? source.trim() : "";
        if (!text)
            return { Text: "", Approximate: false, Definition: false, Name: "", Empty: true };

        const definition = Engine.definition(text);
        let expression = definition ? definition.rhs : Engine.expression(text);
        if (!expression)
            throw new Error("there is nothing to calculate");

        /* `2 m to` with no unit yet: Qalculate reads the bare word as a
         * string and answers `value "to" unit`, which is not a conversion.
         * The region says what is missing instead. */
        if (Engine.endsWithWord(expression, "to"))
            throw new Error("a conversion needs a unit after `to`");

        expression = Engine.imaginaryJ(expression);
        /* the palette's ∞, which Qalculate reads as an unknown */
        expression = expression.split("∞").join("infinity");

        /* A pasted formula may be LaTeX; evaluate its linear reading while the
         * region keeps the source the person wrote. */
        if (typeof MathLatex !== "undefined" && MathLatex.looksLike(expression)) {
            try {
                expression = MathLatex.source(expression);
            } catch (error) {
                /* Keep the original; Qalculate will report what it cannot read. */
            }
        }

        /* A cases block is display notation, but Qalculate can evaluate its
         * nested if form.  Without a final else row there is no value; a
         * definition that would name nothing is an error, not a display. */
        const withIf = Engine.casesToIfSource(expression);
        if (!withIf) {
            if (definition !== null)
                throw new Error("a function defined with cases needs a final " +
                                "else row, such as `; 0])`");
            return { Text: "", Latex: "", Approximate: false,
                     Definition: false, Name: "", Empty: false };
        }
        expression = withIf;

        /* an arrow inside a formula was a conversion; it is `to` now */
        if (expression.indexOf("→") >= 0 || expression.indexOf("->") >= 0)
            throw new Error("→ works a formula out, at its end; a conversion is written `to`");

        /* `→` works the formula out symbolically (decision 20): GiAC's
         * exact answer, checked with numbers, or the region says why not */
        if (Engine.arrow(text)) {
            if (definition)
                throw new Error("→ works a formula out; a definition is written with := alone");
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

        /* past here, the calculator's: without it, what the paper does not
         * read is the region's error, the function it lacks named */
        if (!Engine.hasCalculator && !Engine.hasAlignSource(expression))
            throw new Error(Engine.withoutCalculator(expression));

        /* A function defined by a derivative, an integral or a limit of its
         * parameters is that formula, worked out once: defined as it is
         * written, fx(x, y) := diff(f(x, y), x) would differentiate each
         * call's numbers, and fx(1, 3) was 0.  Qalculate writes its
         * argument unknowns as 'x', which go back as \x. */
        if (definition && params.length && Engine.calculusPattern.IsMatch(calculus.text)) {
            try {
                const worked = Qalculate.Eval(expression, { Format: "text", Unicode: false,
                                                           Timeout: 1000, Precision: 15 });
                if (!worked.Error && worked.Text) {
                    let body = Scene3D.exactSide(worked.Text);
                    ["x", "y", "z", "a", "b", "c", "d", "f", "g", "h"].slice(0, params.length)
                        .forEach((l) => { body = body.split("'" + l + "'").join("\\" + l); });
                    if (body.indexOf("diff(") < 0 && body.indexOf("integrate(") < 0)
                        expression = body;
                }
            } catch (error) {
                /* define it as written */
            }
        }

        if (Engine.hasAlignSource(expression))
            return { Text: "", Latex: "", Approximate: false,
                     Definition: definition !== null,
                     Name: definition ? definition.name : "", Empty: false };

        if (!definition)
            Engine.qalculateRegions = (Engine.qalculateRegions || 0) + 1;
        let result;
        try {
            if (definition)
                result = Qalculate.Define(definition.name, expression,
                                          Engine.options(options && options.format));
            else
                result = Qalculate.Eval(expression,
                                        Engine.options(options && options.format));
        } catch (error) {
            throw new Error(Engine.message(error));
        }

        if (result.Error) {
            let messages = [];
            for (let i = 0; i < result.Messages.length; i++)
                messages.push(result.Messages[i].Text);
            throw new Error(messages.length ? messages.join("; ")
                                            : "the expression could not be calculated");
        }
        if (!result.Text)
            throw new Error("the expression has no result");
        /* Qalculate names a quantity by the derived unit it fits best, and
         * some are a radiation dose or a catalytic activity to a physics
         * paper: (3 m/s)^2 was 9 Gy, g h 19.62 Gy, 1/g 101.9 mm/Sv.  Unless
         * the source writes that unit or asks for one with `to`, such an
         * answer is given in base units, without a prefix. */
        if (!definition && !ode && Engine.oddUnit.IsMatch(result.Text) &&
            !Engine.oddUnit.IsMatch(text) && !Engine.asksUnit.IsMatch(expression)) {
            try {
                const based = "(" + expression + ") to base";
                const plain = Engine.options(options && options.format);
                plain.Prefixes = false;
                const base = Qalculate.Eval(based, plain);
                if (!base.Error && base.Text) {
                    result = base;
                    expression = based;
                }
            } catch (error) {
                /* keep Qalculate's own unit */
            }
        }
        if (!ode) {
            const problem = Engine.resultProblem(result.Text);
            if (problem)
                throw new Error(problem);
        }

        let latex = "";
        if (!definition && Engine.latexAvailable()) {
            try {
                latex = Qalculate.Latex(expression, {
                    Precision: Engine.precision(), Timeout: 1000,
                    Fraction: "fraction"
                });
            } catch (error) {
                latex = "";
            }
        }

        /* a real answer Qalculate leaves with logarithms of complex
         * numbers, −2i ln(1 + i√3) + 2i ln(1 − i√3) for 4π/3 */
        if (!definition && !ode && Engine.complexLog.IsMatch(result.Text)) {
            const simpler = Engine.realLogs(expression);
            if (simpler)
                result = simpler;
        }

        /* a solved ODE is its formula: e^x beside 2.718281828^x says
         * nothing and halves the room the answer has; so is an answer in a
         * symbol the paper does not define, where the decimal side only
         * writes π as 1.570796327 (∫ x cos(a x) on [0, π/2] has no value
         * until a has one) */
        let symbolic = false;
        for (const entry of calculus.renames)
            if (result.Text.indexOf("'" + entry[0] + "'") >= 0)
                symbolic = true;
        let answer = Engine.unrename(result.Text, calculus.renames);
        const kept = Engine.symbolNames(answer);
        if (kept.length) {
            symbolic = true;
            answer = Engine.unsymbol(answer);
            latex = latex.split(Engine.symbolPrefix).join("");
        }
        const unknown = definition ? []
                                   : Engine.unknownFunctions(text, result);
        /* a name nothing defines stays a symbol, written as the paper
         * writes it and not in Qalculate's quotes, and the region says so */
        const undefinedNames = kept.concat(Engine.undefinedNames(answer)
            .filter((name) => kept.indexOf(name) < 0));
        for (const name of undefinedNames)
            answer = answer.split("'" + name + "'").join(name);
        const warnings = [];
        if (unknown.length)
            warnings.push("not a known function: " + unknown.join(", ") +
                          " (read as multiplication)");
        if (undefinedNames.length)
            warnings.push("not defined, kept as a symbol: " +
                          undefinedNames.join(", "));
        const joined = Engine.joinedNumbers(text);
        if (joined)
            warnings.push("numbers side by side are one number: " + joined +
                          " (write * for a product)");
        return {
            Text: ode ? (calculus.prefix || "") + Engine.exactPart(answer)
                : symbolic ? Engine.exactPart(answer) : answer,
            Latex: latex,
            Approximate: !ode && !symbolic && result.Approximate === true,
            Definition: definition !== null,
            Name: definition ? definition.name : "",
            Empty: false,
            Warning: warnings.join("; ")
        };
    }

    static linearPart(node, variables, out, resolve) {
        if (!node)
            throw new Error("an equation is empty");
        if (node.type === "num") {
            const value = Number(node.text);
            if (!Engine.finite(value))
                throw new Error("the solve block needs numbers");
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
                    throw new Error("the solve block cannot use " + node.name);
                out.constant += value;
                return;
            }
            throw new Error("the solve block does not know " + node.name);
        }
        if (node.type === "group") {
            Engine.linearPart(node.value, variables, out, resolve);
            return;
        }
        if (node.type === "unary") {
            Engine.linearPart(node.arg, variables, out, resolve);
            if (node.op === "-") {
                out.constant = -out.constant;
                for (let i = 0; i < out.coefficients.length; i++)
                    out.coefficients[i] = -out.coefficients[i];
            }
            return;
        }
        if (node.type === "binary") {
            if (node.op === "+" || node.op === "-") {
                const right = Engine.linearBlank(variables);
                Engine.linearPart(node.left, variables, out, resolve);
                Engine.linearPart(node.right, variables, right, resolve);
                const sign = node.op === "-" ? -1 : 1;
                out.constant += sign * right.constant;
                for (let i = 0; i < out.coefficients.length; i++)
                    out.coefficients[i] += sign * right.coefficients[i];
                return;
            }
            if (node.op === "*" || node.op === "/") {
                const left = Engine.linearBlank(variables);
                const right = Engine.linearBlank(variables);
                Engine.linearPart(node.left, variables, left, resolve);
                Engine.linearPart(node.right, variables, right, resolve);
                if (node.op === "/" && Engine.linearHasVariables(right))
                    throw new Error("the solve block only handles linear equations");
                if (!Engine.linearHasVariables(left) &&
                    !Engine.linearHasVariables(right)) {
                    out.constant = node.op === "*" ? left.constant * right.constant
                                                   : left.constant / right.constant;
                    return;
                }
                if (Engine.linearHasVariables(left) &&
                    Engine.linearHasVariables(right))
                    throw new Error("the solve block only handles linear equations");
                if (Engine.linearHasVariables(left)) {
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
                const exponent = Engine.linearBlank(variables);
                Engine.linearPart(node.right, variables, exponent, resolve);
                if (Engine.linearHasVariables(exponent))
                    throw new Error("the solve block only handles linear equations");
                if (exponent.constant !== 0 && exponent.constant !== 1)
                    throw new Error("the solve block only handles linear equations");
                if (exponent.constant === 1)
                    Engine.linearPart(node.left, variables, out, resolve);
                else
                    out.constant += 1;
                return;
            }
        }
        throw new Error("the solve block only handles linear equations");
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
        return Engine.solveVariables(variables).map((item) => item.name);
    }

    static formatSolution(names, values, separator) {
        const parts = [];
        for (let i = 0; i < names.length; i++)
            parts.push(names[i] + " = " + Engine.formatSolveValue(values[i]));
        return parts.join(separator || ", ");
    }

    /* A linear solve block: one equation per line, comma-separated variables.
     * This is deliberately a numeric linear slice, not Mathcad's full solve. */
    static solveLinearValues(equations, variables, resolve, weightsText, info) {
        const names = Engine.variableNames(variables);
        if (!names.length)
            throw new Error("the solve block needs at least one variable");
        for (let i = 0; i < names.length; i++)
            if (!Engine.identifier(names[i]))
                throw new Error(`"${names[i]}" is not a variable name`);
            else if (names.indexOf(names[i]) !== i)
                throw new Error(`"${names[i]}" is repeated`);

        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (lines.length < names.length)
            throw new Error("the solve block needs at least as many equations as variables");

        let weights = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weights = weightsText.split(",").map((value) => Number(value.trim()));
            if (weights.length !== lines.length ||
                weights.some((value) => !Engine.finite(value) || value < 0))
                throw new Error("the solve weights need one non-negative number per equation");
        }

        const matrix = [], right = [];
        for (let i = 0; i < lines.length; i++) {
            const node = MathAst.parse(lines[i]);
            if (!node || node.type !== "binary" || node.op !== "=")
                throw new Error("every solve block line needs an equation");
            const left = Engine.linearBlank(names);
            const rightPart = Engine.linearBlank(names);
            Engine.linearPart(node.left, names, left, resolve);
            Engine.linearPart(node.right, names, rightPart, resolve);
            const row = [];
            for (let c = 0; c < names.length; c++)
                row.push(left.coefficients[c] - rightPart.coefficients[c]);
            matrix.push(row);
            right.push(-(left.constant - rightPart.constant));
        }

        let solution;
        if (matrix.length === names.length) {
            solution = Engine.solveGaussian(matrix, right);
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
            solution = Engine.solveGaussian(normal, normalRight);
        }

        if (!solution)
            throw new Error("the solve block is singular (no unique solution)");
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

    static solveLinear(equations, variables, resolve, weights) {
        const names = Engine.variableNames(variables);
        return Engine.formatSolution(names,
            Engine.solveLinearValues(equations, variables, resolve, weights), ", ");
    }

    static solveGaussian(matrix, right) {
        const n = right.length;
        for (let col = 0; col < n; col++) {
            let pivot = col;
            for (let row = col + 1; row < n; row++)
                if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col]))
                    pivot = row;
            if (Math.abs(matrix[pivot][col]) < 1e-12)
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
        const fn = Engine.compiledResidual(line, names);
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
            up = Engine.nonlinearResidual(line, names, plus);
        } catch (error) {
            up = null;
        }
        try {
            down = Engine.nonlinearResidual(line, names, minus);
        } catch (error) {
            down = null;
        }
        if (up !== null && down !== null)
            return (up - down) / (2 * h);
        if (up !== null)
            return (up - here) / h;
        if (down !== null)
            return (here - down) / h;
        return Engine.nonlinearResidual(line, names, plus);
    }

    /* An expression compiled once per pass (`Numeric.compile`), or null
     * when it does not compile -- an unknown function, a name with a unit
     * Qalculate keeps -- and the caller keeps its Qalculate path. */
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
     * (`Engine.paperValue`), or the calculator's when Numeric cannot
     * evaluate the definition; null for a name the paper does not define,
     * which Numeric reads itself (a unit, π, c) without asking anyone. */
    static compiledConstant(name) {
        const value = Engine.paperValue(name);
        if (value === undefined)
            return null;
        return value === null ? Compiled.qalculateConstant(name) : value;
    }

    /* The value of a name the paper defines (once, without parameters), from
     * Numeric, once per pass: { value, dims } in SI.  undefined for a name
     * the paper does not define, null for a definition Numeric cannot
     * evaluate (calculus, a matrix, a complex value) -- the calculator has
     * it -- or a temperature in °C or °F.  `Engine.paperErrors` keeps an
     * error Numeric is sure of, for the definition's region. */
    static paperValue(name) {
        const engine = Engine.paperEngine;
        if (!engine || !engine.names || !engine.names.has(name))
            return undefined;
        const values = Engine.paperValues || (Engine.paperValues = new Map());
        if (values.has(name))
            return values.get(name);
        values.set(name, null);   /* a cycle is the calculator's to report */
        let out = null;
        try {
            const source = engine.names.get(name);
            if (!Engine.calculusPattern.IsMatch(source) && !OdeSolve.read(source)) {
                const r = Numeric.evaluate(MathAst.parse(source),
                                           { names: engine.names, digits: 17 });
                if (r.matrix || r.complex)
                    throw new NumericError("unsupported", "a matrix or a complex value is no real value");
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
        return Engine.compiled("residual\u0000" + equation + "\u0000" + names.join(","), () => {
            const at = equation.indexOf("=");
            const node = { type: "binary", op: "-",
                           left: { type: "group", value: MathAst.parse(equation.slice(0, at)) },
                           right: { type: "group", value: MathAst.parse(equation.slice(at + 1)) } };
            const out = Numeric.compile(node, names, { constant: Engine.compiledConstant });
            if (out.affine)
                return null;
            /* an equation with a unit is no scalar residual, which is known
             * without evaluating it (the unit-aware path takes the block) */
            if (!out.dims.every((d) => d === 0))
                return () => {
                    throw new Error("the solve block needs scalar equations: " + equation +
                                    " has a unit");
                };
            return out.fn;
        });
    }

    /* A compiled value (SI, with `dims`) in `unitText` -- a solve block's
     * or a DAE's equation unit, as Qalculate wrote it -- or null when the
     * unit is not one Units reads or has other dimensions (an angle
     * included), and the caller keeps its Qalculate path. */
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
            throw new Error("every solve block line needs an equation");
        const fn = Engine.compiledResidual(equation, names);
        if (fn) {
            const value = fn(values);
            if (!Engine.finite(value))
                throw new Error("the equation " + equation + " has no real value " +
                                "at this point");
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
            throw new Error("the solve block could not evaluate " + expression);
        const value = Number(Engine.asciiMinus(answer.Text));
        if (!Engine.finite(value))
            throw new Error("the solve block needs scalar equations, got " +
                            answer.Text);
        return value;
    }

    static expressionValue(expression, names, values) {
        const fn = Engine.compiled("value\u0000" + expression + "\u0000" + names.join(","), () => {
            const out = Numeric.compile(MathAst.parse(expression), names,
                                        { constant: Engine.compiledConstant });
            return out.dims.every((d) => d === 0) && !out.affine ? out.fn : null;
        });
        if (fn) {
            const value = fn(values);
            if (!Engine.finite(value))
                throw new Error(expression + " has no real value at this point");
            return value;
        }
        const map = {};
        for (let i = 0; i < names.length; i++)
            map[names[i]] = String(values[i]);
        const source = Engine.substitute(expression, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error("the solve block could not evaluate " + source);
        const value = Number(Engine.asciiMinus(answer.Text));
        if (!Engine.finite(value))
            throw new Error("the solve block needs a scalar expression, got " +
                            answer.Text);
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
     * e or 2*pi, which Qalculate reads. */
    static readNumber(text) {
        const source = Engine.asciiMinus(
            String(text === undefined || text === null ? "" : text).trim());
        if (!source)
            return NaN;
        let plain = source;
        if (plain.indexOf(".") < 0 && plain.indexOf(",") >= 0) {
            const parts = plain.split(",");
            if (parts.length === 2)
                plain = parts[0] + "." + parts[1];
        }
        if (new Regex(/^[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)$/).IsMatch(plain))
            return Number(plain);
        const written = Engine.writtenQuantity(plain);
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
            return [Engine.readNumber(source.split(",").join("."))];
        return source.split(",").map((value, index) =>
            units && units[index]
            ? Engine.readQuantity(value, units[index])
            : Engine.readNumber(value));
    }

    /* A number written with the unit of the variable it belongs to: `2`,
     * `1 m`, `100 cm` for a variable in metres.  An expression is evaluated
     * through Qalculate first. */
    static readQuantity(text, unit) {
        const source = String(text === undefined || text === null
                              ? "" : text).trim();
        if (!source)
            return NaN;
        /* written plainly, by the units' exact factors */
        const written = Engine.writtenQuantity(source);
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
                                            source, "the solve block");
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
        const parts = value.split(",");
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i].trim();
            const colon = part.indexOf(":");
            const dots = part.indexOf("..", colon + 1);
            if (colon <= 0 || dots < 0)
                throw new Error("a solve bound looks like x: -5..5");
            const name = part.slice(0, colon).trim();
            if (names.indexOf(name) < 0)
                throw new Error("the solve block has no variable " + name);
            const unit = units && units[name] ? units[name] : "";
            const lower = unit
                        ? Engine.readQuantity(part.slice(colon + 1, dots), unit)
                        : Engine.readNumber(part.slice(colon + 1, dots));
            const upper = unit
                        ? Engine.readQuantity(part.slice(dots + 2), unit)
                        : Engine.readNumber(part.slice(dots + 2));
            if (!Engine.finite(lower) || !Engine.finite(upper) || lower > upper)
                throw new Error("a solve bound needs two finite numbers");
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
            throw new Error("the solve block needs at least as many equations as variables");

        for (let i = 0; i < lines.length; i++)
            if (lines[i].indexOf("=") < 0)
                throw new Error("every solve block line needs an equation");

        let weights = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weights = weightsText.split(",").map((value) => Number(value.trim()));
            if (weights.length !== lines.length ||
                weights.some((value) => !Engine.finite(value) || value < 0))
                throw new Error("the solve weights need one non-negative number per equation");
        }

        const bounds = Engine.parseBounds(boundsText, names);
        let seeds = Engine.nonlinearSeeds(names, bounds);
        if (typeof initial === "string" && initial.trim()) {
            const guess = Engine.guessValues(initial, names.length);
            if (guess.length !== names.length ||
                guess.some((value) => !Engine.finite(value)))
                throw new Error("the solve block guess needs one number per variable");
            if (!Engine.inBounds(guess, names, bounds))
                throw new Error("the solve block guess is outside its bounds");
            seeds = [guess];
        }
        const solutions = [];
        /* a seed or a step where an equation has no real value (√x at
         * x < 0) is given up, not the whole block: another seed may be in
         * the domain */
        let outside = "";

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
                    residual.push(Engine.nonlinearResidual(lines[i], names, values));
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
                        row.push(Engine.slope(lines[r], names, values, plus,
                                              minus, h, residual[r]));
                    }
                    jacobian.push(row);
                }

                const right = [];
                for (let i = 0; i < residual.length; i++)
                    right.push(-residual[i]);
                let step;
                if (lines.length === names.length) {
                    step = Engine.solveGaussian(jacobian, right);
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
                    step = Engine.solveGaussian(normal, normalRight);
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
                            const value = Engine.nonlinearResidual(lines[i], names,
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
                if (!outside)
                    outside = Engine.message(error);
                converged = false;
            }

            if (!converged || !Engine.inBounds(values, names, bounds))
                continue;
            let duplicate = false;
            for (let i = 0; i < solutions.length; i++)
                if (Engine.sameSolution(solutions[i], values)) {
                    duplicate = true;
                    break;
                }
            if (!duplicate) {
                solutions.push(values.slice());
                if (info) {
                    let final = 0;
                    for (let i = 0; i < lines.length; i++)
                        final = Math.max(final,
                            Math.abs(Engine.nonlinearResidual(lines[i], names, values)));
                    if (!info.iterations)
                        info.iterations = [];
                    info.iterations.push({ Count: used, Residual: final });
                }
            }
        }

        if (!solutions.length)
            throw new Error(outside && (Engine.imaginaryUnit.IsMatch(outside) ||
                                        outside.indexOf("has no real value") >= 0)
                ? "the solve block found no real solution: an equation has no " +
                  "real value where it looked (a guess or bounds inside its " +
                  "domain may help)"
                : outside || "the solve block did not find a solution");
        const parts = [];
        for (let s = 0; s < solutions.length; s++) {
            const values = [];
            for (let i = 0; i < names.length; i++)
                values.push(names[i] + " = " + Engine.formatSolveValue(solutions[s][i]));
            parts.push(values.join(", "));
        }
        return parts.join("; ");
    }

    static splitVector(text, count) {
        let inner = text.trim();
        if (inner[0] !== "[" || inner[inner.length - 1] !== "]")
            return null;
        inner = inner.slice(1, -1);
        const tokens = [];
        let current = "", depth = 0;
        for (let i = 0; i < inner.length; i++) {
            const c = inner[i];
            if (c === "(") {
                depth++;
                current += c;
            } else if (c === ")") {
                depth--;
                current += c;
            } else if (depth === 0 && (c === "," || c === " ")) {
                if (current.trim()) {
                    tokens.push(current.trim());
                    current = "";
                }
            } else {
                current += c;
            }
        }
        if (current.trim())
            tokens.push(current.trim());
        if (tokens.length !== count)
            return null;
        for (let i = 0; i < tokens.length; i++)
            if (tokens[i][0] === "(" && tokens[i][tokens[i].length - 1] === ")")
                tokens[i] = tokens[i].slice(1, -1).trim();
        return tokens;
    }

    static solveSystemSymbolic(equations, variables) {
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        const names = Engine.variableNames(variables);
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
                    /* a solution Numeric cannot write: the calculator's */
                }
            }
        }
        if (typeof Qalculate === "undefined" || !Qalculate.Available)
            return null;
        const eq = "[" + lines.join(", ") + "]";
        const vars = "[" + names.join(", ") + "]";
        const answer = Qalculate.Eval(`multisolve(${eq}, ${vars})`,
                                      { Format: "text", Precision: 15 });
        if (answer.Error || !answer.Text ||
            answer.Text.indexOf("multisolve(") === 0)
            return null;
        const values = Engine.splitVector(answer.Text, names.length);
        if (!values)
            return null;
        const parts = [];
        for (let i = 0; i < names.length; i++)
            parts.push(names[i] + " = " + values[i]);
        return parts.join(", ");
    }

    static solveSymbolic(equations, variables) {
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        const names = Engine.variableNames(variables);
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
                /* the calculator's, below */
            }
        }
        if (typeof Qalculate === "undefined" || !Qalculate.Available)
            return null;
        const answer = Qalculate.Eval(`solve(${lines[0]}, ${names[0]})`,
                                      { Format: "text", Precision: 15 });
        if (answer.Error || !answer.Text ||
            answer.Text.indexOf("solve(") === 0)
            return null;
        return names[0] + " = " + answer.Text;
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
        const names = Engine.variableNames(variables);
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (!names.length || !lines.length)
            return "";
        const roots = Engine.solveResultValues(result, names);
        let largest = 0, count = 0;

        for (let r = 0; r < roots.length; r++) {
            const values = roots[r];
            for (let i = 0; i < lines.length; i++) {
                try {
                    const residual = Math.abs(
                        Engine.nonlinearResidual(lines[i], names, values));
                    largest = Math.max(largest, residual);
                    count++;
                } catch (error) {
                    return "";
                }
            }
        }
        if (!count)
            return "";
        return "max residual " + Engine.formatResidual(largest);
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
                throw new Error("the eigenvalues did not converge");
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
        const values = Engine.symmetricEigenvalues(normal);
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
        return Engine.formatResidual(Math.sqrt(high / low));
    }

    static solveIterations(info) {
        if (!info || !info.iterations || !info.iterations.length)
            return "";
        const counts = [], residuals = [];
        for (let i = 0; i < info.iterations.length; i++) {
            counts.push(String(info.iterations[i].Count));
            residuals.push(Engine.formatResidual(info.iterations[i].Residual));
        }
        return "iterations: " + counts.join(", ") +
               "\nfinal residual: " + residuals.join(", ");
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
                inverse.push(Engine.solveGaussian(copy, unit));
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
            parts.push(names[i] + " = " + Engine.formatResidual(errors[i]));
        const rows = [];
        for (let i = 0; i < n; i++) {
            const row = [];
            for (let j = 0; j < n; j++)
                row.push(Engine.formatResidual(covariance[i][j]));
            rows.push("[" + row.join(", ") + "]");
        }
        const intervals = [];
        for (let i = 0; i < n; i++) {
            const half = 1.96 * errors[i];
            intervals.push(names[i] + " = [" +
                Engine.formatResidual(info.solution[i] - half) + ", " +
                Engine.formatResidual(info.solution[i] + half) + "]");
        }
        return "standard errors: " + parts.join(", ") +
               "\ncovariance: [" + rows.join(", ") + "]" +
               "\ncondition: " + Engine.conditionNumber(normal) +
               "\n95% normal interval: " + intervals.join(", ");
    }

    static nonlinearDiagnostics(equations, variables, result, weightsText) {
        const names = Engine.variableNames(variables);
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

        const roots = Engine.solveResultValues(result, names);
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
                    residual = Engine.nonlinearResidual(lines[i], names, values);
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
                        const up = Engine.nonlinearResidual(lines[i], names, plus);
                        const down = Engine.nonlinearResidual(lines[i], names, minus);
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
                    inverse.push(Engine.solveGaussian(copy, unit));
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

            const prefix = roots.length > 1 ? "root " + (r + 1) + ": " : "";
            const parts = [];
            for (let i = 0; i < n; i++)
                parts.push(names[i] + " = " + Engine.formatResidual(errors[i]));
            const rows = [];
            for (let i = 0; i < n; i++) {
                const row = [];
                for (let j = 0; j < n; j++)
                    row.push(Engine.formatResidual(covariance[i][j]));
                rows.push("[" + row.join(", ") + "]");
            }
            const intervals = [];
            for (let i = 0; i < n; i++) {
                const half = 1.96 * errors[i];
                intervals.push(names[i] + " = [" +
                    Engine.formatResidual(values[i] - half) + ", " +
                    Engine.formatResidual(values[i] + half) + "]");
            }
            diagnostics.push(prefix + "standard errors: " + parts.join(", ") +
                             "\n" + prefix + "covariance: [" +
                             rows.join(", ") + "]" +
                             "\n" + prefix + "condition: " +
                             Engine.conditionNumber(normal) +
                             "\n" + prefix + "95% normal interval: " +
                             intervals.join(", "));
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
     * variables are substituted with one of their unit, and Qalculate solves
     * for the target's value and unit.  The loop repeats because one equation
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
                    if (Engine.hasWord(lines[l], variables[i].name))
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
                const solved = Engine.solvedQuantity(source, variables[target].name);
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
                                                    "the solve block");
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
        if (missing.length)
            throw new Error("the solve block could not infer the unit of " +
                            missing.join(", ") +
                            "; write x [unit] in variables");
    }

    /* `solve(source, name)` as one quantity's text, for the unit of a
     * variable a block does not declare: GiAC's root (the units constant
     * factors), written as a quantity by Numeric; the calculator's answer
     * where GiAC has none; null when neither solves it. */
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
                /* the calculator's, below */
            }
        }
        if (typeof Qalculate === "undefined" || !Qalculate.Available)
            return null;
        const answer = Qalculate.Eval("solve(" + source + ", " + name + ")", Engine.odeOptions());
        return answer.Error ? null : answer.Text;
    }

    static unitExpression(line) {
        const at = line.indexOf("=");
        if (at < 0)
            throw new Error("every solve block line needs an equation");
        return "(" + line.slice(0, at) + ") - (" + line.slice(at + 1) + ")";
    }

    static unitResidualQuantity(line, variables, values) {
        const map = {};
        for (let i = 0; i < variables.length; i++)
            map[variables[i].name] = variables[i].unit
                ? String(values[i]) + " " + variables[i].unit : String(values[i]);
        const source = Engine.substitute(Engine.unitExpression(line), map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error("the solve block could not evaluate " + source);
        return Engine.parseQuantity(answer.Text, source, "the solve block");
    }

    /* A solve block line with units, compiled once: { fn, dims }, or null. */
    static compiledUnitResidual(line, variables) {
        const key = "unit\u0000" + line + "\u0000" +
                    variables.map((v) => v.name + "[" + (v.unit || "") + "]").join(",");
        return Engine.compiled(key, () => {
            const vars = variables.map((v) => v.unit ? { name: v.name, unit: v.unit } : v.name);
            const out = Numeric.compile(MathAst.parse(Engine.unitExpression(line)), vars,
                                        { constant: Engine.compiledConstant });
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
        const compiled = Engine.compiledUnitResidual(line, variables);
        if (compiled) {
            const value = compiled.fn(values);
            if (Engine.finite(value)) {
                const shown = Engine.compiledInUnit(value, compiled.dims, eqUnit);
                if (shown !== null)
                    return shown;
            }
        }
        const quantity = Engine.unitResidualQuantity(line, variables, values);
        if (!eqUnit) {
            if (quantity.unit)
                throw new Error("the solve block residual has the unit " +
                                quantity.unit + ", not a plain number");
            return quantity.value;
        }
        if (!quantity.unit)
            throw new Error("the solve block residual is unitless; expected " +
                            eqUnit);
        if (quantity.unit === eqUnit)
            return quantity.value;
        const converted = Engine.odeConvert(quantity.text, eqUnit);
        if (!converted)
            throw new Error("the solve block residual is in " + quantity.unit +
                            ", not " + eqUnit);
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
                throw new Error("the solve weight could not be evaluated");
            return Engine.parseQuantity(answer.Text, text, "the solve weight");
        };
        const first = weight(factor(0));
        const objectiveUnit = first.unit;
        const scales = [];
        for (let i = 0; i < eqUnits.length; i++) {
            const value = weight(factor(i));
            let scale;
            if (!objectiveUnit) {
                if (value.unit)
                    throw new Error("the solve weights and equations do not share a unit");
                scale = value.value;
            } else {
                const converted = Engine.odeConvert(value.text, objectiveUnit);
                if (!converted)
                    throw new Error("the solve weights and equations do not share a unit");
                scale = converted.value;
            }
            if (!Engine.finite(scale) || scale < 0)
                throw new Error("the solve weight must be a finite non-negative quantity");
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
        const vars = Engine.solveVariables(variables);
        const names = vars.map((variable) => variable.name);
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                    : [];
        if (lines.length < names.length)
            return "";

        Engine.inferUnits(vars, equations);
        const units = vars.map((variable) => variable.unit);
        const unitByName = {};
        for (let i = 0; i < vars.length; i++)
            if (vars[i].unit)
                unitByName[vars[i].name] = vars[i].unit;
        const bounds = Engine.parseBounds(boundsText, names, unitByName);
        let seeds = Engine.nonlinearSeeds(names, bounds);
        if (typeof initial === "string" && initial.trim()) {
            const guess = Engine.guessValues(initial, names.length, units);
            if (guess.length !== names.length ||
                guess.some((value) => !Engine.finite(value)))
                throw new Error("the solve block guess needs one number per variable");
            if (!Engine.inBounds(guess, names, bounds))
                throw new Error("the solve block guess is outside its bounds");
            seeds = [guess];
        }

        let weightTexts = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weightTexts = weightsText.split(",").map((value) => value.trim());
            if (weightTexts.length !== lines.length)
                throw new Error("the solve weights need one per equation");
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
            const compiled = Engine.compiledUnitResidual(lines[i], vars);
            const known = compiled ? Engine.dimsUnit(compiled.dims) : null;
            if (known !== null) {
                unit = known;
                found = true;
            }
            for (let s = 0; s < seeds.length && !found; s++) {
                try {
                    unit = Engine.unitResidualQuantity(lines[i], vars,
                                                       seeds[s]).unit;
                    found = true;
                    break;
                } catch (error) {
                    last = error;
                }
            }
            if (!found)
                throw last || new Error("the solve block could not evaluate " +
                                        lines[i]);
            eqUnits.push(unit);
        }
        const scales = m > n
                     ? Engine.unitWeightScales(weightTexts, eqUnits)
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
                        const raw = Engine.unitResidualNumber(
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
                            const up = Engine.unitResidualNumber(
                                lines[i], vars, plus, eqUnits[i]);
                            const down = Engine.unitResidualNumber(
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
                    step = Engine.solveGaussian(normal, right);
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
                            const raw = Engine.unitResidualNumber(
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

            if (!converged || !Engine.inBounds(values, names, bounds))
                continue;
            let duplicate = false;
            for (let i = 0; i < solutions.length; i++)
                if (Engine.sameSolution(solutions[i], values)) {
                    duplicate = true;
                    break;
                }
            if (duplicate)
                continue;
            solutions.push(values.slice());

            const residuals = [];
            for (let i = 0; i < lines.length; i++)
                residuals.push(Engine.unitResidualNumber(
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
                        const up = Engine.unitResidualNumber(
                            lines[i], vars, plus, eqUnits[i]);
                        const down = Engine.unitResidualNumber(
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
                    inverse.push(Engine.solveGaussian(copy, unit));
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
            throw new Error("the solve block did not find a solution");

        const parts = [];
        for (let r = 0; r < solutions.length; r++) {
            const values = [];
            for (let i = 0; i < names.length; i++)
                values.push(names[i] + " = " +
                    Engine.formatSolveValue(solutions[r][i]) +
                    (units[i] ? " " + units[i] : ""));
            parts.push(values.join(", "));
        }

        const residualLines = [], diagnosticLines = [];
        for (let r = 0; r < roots.length; r++) {
            const root = roots[r];
            const prefix = roots.length > 1 ? "root " + (r + 1) + ": " : "";
            const residualParts = [];
            for (let i = 0; i < root.residuals.length; i++)
                residualParts.push("eq " + (i + 1) + " = " +
                    Engine.formatResidual(root.residuals[i]) +
                    (root.eqUnits[i] ? " " + root.eqUnits[i] : ""));
            residualLines.push(prefix + residualParts.join(", "));

            if (root.errors) {
                const seParts = [];
                const intervalParts = [];
                for (let i = 0; i < names.length; i++) {
                    const unit = units[i] ? " " + units[i] : "";
                    seParts.push(names[i] + " = " +
                        Engine.formatResidual(root.errors[i]) + unit);
                    const low = root.values[i] - 1.96 * root.errors[i];
                    const high = root.values[i] + 1.96 * root.errors[i];
                    intervalParts.push(names[i] + " = [" +
                        Engine.formatResidual(low) + ", " +
                        Engine.formatResidual(high) + "]" + unit);
                }
                const rows = [];
                for (let i = 0; i < names.length; i++) {
                    const row = [];
                    for (let j = 0; j < names.length; j++) {
                        const unit = Engine.unitProduct(units[i], units[j]);
                        row.push(Engine.formatResidual(
                            root.covariance[i][j]) + (unit ? " " + unit : ""));
                    }
                    rows.push("[" + row.join(", ") + "]");
                }
                diagnosticLines.push(prefix + "standard errors: " +
                                     seParts.join(", "));
                diagnosticLines.push(prefix + "covariance: [" +
                                     rows.join(", ") + "]");
                diagnosticLines.push(prefix + "95% normal interval: " +
                                     intervalParts.join(", "));
            }
            diagnosticLines.push(prefix + "iterations: " + root.used);
        }

        if (info) {
            info.unit = true;
            info.residual = residualLines.join("\n");
            info.diagnostics = diagnosticLines.join("\n");
        }
        return parts.join("; ");
    }

    /* `x <= 5`, `x + y >= 2`, one per line or semicolon.  Strict < and >
     * are treated as their closed forms; the numeric solver is not exact. */
    static parseConstraints(text, names) {
        const lines = Engine.odeLines(typeof text === "string" ? text : "");
        const constraints = [];
        for (let i = 0; i < lines.length; i++) {
            /* The palette inserts ≤ and ≥; the scanner below knows the ASCII
             * forms, so normalise the two before looking for the operator. */
            const line = new Regex(/≤/).Replace(
                new Regex(/≥/).Replace(lines[i], ">="), "<=");
            let at = -1, op = "";
            const candidates = ["<=", ">=", "<", ">"];
            for (let c = 0; c < candidates.length; c++) {
                const index = line.indexOf(candidates[c]);
                if (index > 0 && (at < 0 || index < at)) {
                    at = index;
                    op = candidates[c];
                }
            }
            if (at < 0)
                throw new Error("a solve constraint needs <=, >=, < or >");
            const lhs = line.slice(0, at).trim();
            const rhs = line.slice(at + op.length).trim();
            if (!lhs || !rhs)
                throw new Error("a solve constraint is missing a side");
            constraints.push({
                equation: "(" + lhs + ") = (" + rhs + ")",
                sense: op[0] === "<" ? "le" : "ge",
                text: lines[i]
            });
        }
        return constraints;
    }

    static clampBounds(values, names, bounds) {
        const out = values.slice();
        for (let i = 0; i < names.length; i++) {
            const range = Dictionary.Get(bounds, names[i]);
            if (!range)
                continue;
            if (out[i] < range.lower)
                out[i] = range.lower;
            if (out[i] > range.upper)
                out[i] = range.upper;
        }
        return out;
    }

    static sumSquares(values) {
        let sum = 0;
        for (let i = 0; i < values.length; i++)
            sum += values[i] * values[i];
        return sum;
    }

    static minerrResidual(lines, constraints, names, values, weights, penalty) {
        const residual = [];
        for (let i = 0; i < lines.length; i++) {
            const weight = weights.length ? Math.sqrt(weights[i]) : 1;
            residual.push(weight *
                          Engine.nonlinearResidual(lines[i], names, values));
        }
        for (let i = 0; i < constraints.length; i++) {
            const value = Engine.nonlinearResidual(
                constraints[i].equation, names, values);
            const violation = constraints[i].sense === "le"
                            ? Math.max(0, value) : Math.max(0, -value);
            residual.push(penalty * violation);
        }
        return residual;
    }

    static constraintViolation(constraints, names, values) {
        let largest = 0;
        for (let i = 0; i < constraints.length; i++) {
            const value = Engine.nonlinearResidual(
                constraints[i].equation, names, values);
            const violation = constraints[i].sense === "le"
                            ? Math.max(0, value) : Math.max(0, -value);
            largest = Math.max(largest, violation);
        }
        return largest;
    }

    /* One seed of the minerr Gauss-Newton with a Levenberg-Marquardt damping
     * and a projected line search.  It stops at a small step or a flat
     * objective; a nonzero residual is the answer, not a failure. */
    static minerrSeed(lines, constraints, names, seed, weights, bounds,
                      penalty) {
        let values = Engine.clampBounds(seed, names, bounds);
        let used = 0;
        for (let iteration = 0; iteration < 60; iteration++) {
            used = iteration + 1;
            const residual = Engine.minerrResidual(
                lines, constraints, names, values, weights, penalty);
            const score = Engine.sumSquares(residual);
            if (score < 1e-20)
                break;

            const jacobian = [];
            for (let r = 0; r < residual.length; r++)
                jacobian.push([]);
            for (let c = 0; c < names.length; c++) {
                const h = 1e-6 * Math.max(1, Math.abs(values[c]));
                const plus = values.slice();
                const minus = values.slice();
                plus[c] += h;
                minus[c] -= h;
                const up = Engine.minerrResidual(
                    lines, constraints, names,
                    Engine.clampBounds(plus, names, bounds), weights, penalty);
                const down = Engine.minerrResidual(
                    lines, constraints, names,
                    Engine.clampBounds(minus, names, bounds), weights, penalty);
                for (let r = 0; r < residual.length; r++)
                    jacobian[r].push((up[r] - down[r]) / (2 * h));
            }

            let step = null;
            let lambda = 1e-8;
            for (let attempt = 0; attempt < 6; attempt++) {
                const normal = [];
                const right = [];
                let trace = 0;
                for (let a = 0; a < names.length; a++) {
                    const row = [];
                    for (let b = 0; b < names.length; b++) {
                        let sum = 0;
                        for (let r = 0; r < residual.length; r++)
                            sum += jacobian[r][a] * jacobian[r][b];
                        row.push(sum);
                    }
                    trace += row[a];
                    normal.push(row);
                    let sum = 0;
                    for (let r = 0; r < residual.length; r++)
                        sum += jacobian[r][a] * residual[r];
                    right.push(-sum);
                }
                const damping = lambda * Math.max(1, trace);
                for (let a = 0; a < names.length; a++)
                    normal[a][a] += damping;
                step = Engine.solveGaussian(normal, right);
                if (step)
                    break;
                lambda *= 10;
            }
            if (!step)
                break;

            let accepted = false;
            let trialScore = score;
            let alpha = 1;
            for (let attempt = 0; attempt < 20; attempt++) {
                const trial = [];
                for (let i = 0; i < values.length; i++)
                    trial.push(values[i] + alpha * step[i]);
                const projected = Engine.clampBounds(trial, names, bounds);
                const trialResidual = Engine.minerrResidual(
                    lines, constraints, names, projected, weights, penalty);
                trialScore = Engine.sumSquares(trialResidual);
                if (trialScore < score) {
                    values = projected;
                    accepted = true;
                    break;
                }
                alpha /= 2;
            }
            if (!accepted)
                break;
            let largestStep = 0;
            for (let i = 0; i < step.length; i++)
                largestStep = Math.max(largestStep, Math.abs(alpha * step[i]));
            if (largestStep < 1e-9 ||
                score - trialScore < 1e-14 * Math.max(1, score))
                break;
        }
        const finalResidual = Engine.minerrResidual(
            lines, constraints, names, values, weights, penalty);
        return { values: values, score: Engine.sumSquares(finalResidual),
                 used: used };
    }

    /* Minerr: minimize the weighted squared residuals, with box bounds and
     * optional inequalities.  A penalty grows over a few rounds until the
     * constraints are met, then the best point is reported. */
    static minerr(equations, variables, initial, boundsText, weightsText,
                  constraintsText, info) {
        const vars = Engine.solveVariables(variables);
        if (vars.some((item) => item.declared && item.unit))
            throw new Error("minerr does not support units; use mode find " +
                            "or remove the unit declaration");
        const names = vars.map((item) => item.name);
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim())
                        .filter((line) => line)
                    : [];
        if (!names.length || !lines.length)
            throw new Error("the solve block needs at least one equation and one variable");
        for (let i = 0; i < lines.length; i++)
            if (lines[i].indexOf("=") < 0)
                throw new Error("every solve block line needs an equation");

        let weights = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weights = weightsText.split(",").map((value) => Number(value.trim()));
            if (weights.length !== lines.length ||
                weights.some((value) => !Engine.finite(value) || value < 0))
                throw new Error("the solve weights need one non-negative number per equation");
        }

        const bounds = Engine.parseBounds(boundsText, names);
        const constraints = Engine.parseConstraints(constraintsText, names);
        let seeds = Engine.nonlinearSeeds(names, bounds);
        if (typeof initial === "string" && initial.trim()) {
            const guess = Engine.guessValues(initial, names.length);
            if (guess.length !== names.length ||
                guess.some((value) => !Engine.finite(value)))
                throw new Error("the solve block guess needs one number per variable");
            seeds = [Engine.clampBounds(guess, names, bounds)];
        }

        let best = null, bestScore = Infinity, bestUsed = 0;
        let penalty = 1e4;
        for (let round = 0; round < 4; round++) {
            const roundSeeds = round === 0 ? seeds : [best];
            let roundBest = null, roundScore = Infinity, roundUsed = 0;
            for (let s = 0; s < roundSeeds.length; s++) {
                const result = Engine.minerrSeed(
                    lines, constraints, names, roundSeeds[s], weights,
                    bounds, penalty);
                if (result.score < roundScore) {
                    roundBest = result.values;
                    roundScore = result.score;
                    roundUsed = result.used;
                }
            }
            if (!roundBest)
                break;
            best = roundBest;
            bestScore = roundScore;
            bestUsed = roundUsed;
            if (Engine.constraintViolation(constraints, names, best) < 1e-6)
                break;
            penalty *= 100;
        }
        if (!best)
            throw new Error("the solve block did not find a minimum");

        const equationResiduals = [];
        let largest = 0;
        for (let i = 0; i < lines.length; i++) {
            const value = Engine.nonlinearResidual(lines[i], names, best);
            equationResiduals.push(value);
            largest = Math.max(largest, Math.abs(value));
        }
        const constraintLines = [];
        for (let i = 0; i < constraints.length; i++) {
            const value = Engine.nonlinearResidual(
                constraints[i].equation, names, best);
            const violation = constraints[i].sense === "le"
                            ? Math.max(0, value) : Math.max(0, -value);
            constraintLines.push(constraints[i].text + " (" +
                (violation <= 1e-6 ? "ok" : "violated by " +
                 Engine.formatSolveValue(violation)) + ")");
        }
        const residual = "equation residual = " +
                         Engine.formatSolveValue(largest) +
                         (constraintLines.length
                          ? "\nconstraints: " + constraintLines.join("; ")
                          : "");
        const diagnostics = "minerr: objective = " +
                            Engine.formatSolveValue(bestScore) +
                            ", iterations = " + bestUsed;

        if (info) {
            info.valid = true;
            info.unit = false;
            info.minerr = true;
            info.names = names;
            info.values = best;
            info.iterations = [{ Count: bestUsed, Residual: largest }];
            info.residual = residual;
            info.diagnostics = diagnostics;
        }
        return Engine.formatSolution(names, best, ", ");
    }

    static solveBlock(equations, variables, resolve, initial, bounds, weights,
                      info, options) {
        if (options && options.mode === "minerr")
            return Engine.minerr(equations, variables, initial, bounds,
                                 weights, options.constraints || "", info);
        const names = Engine.variableNames(variables);
        const declaredUnits = {};
        const declared = Engine.solveVariables(variables);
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
            Engine.inferUnits(declared, equations);
            for (let i = 0; i < declared.length; i++)
                if (declared[i].unit)
                    declaredUnits[declared[i].name] = declared[i].unit;
        }
        const ranges = Engine.parseBounds(bounds, names, declaredUnits);
        if (info) {
            info.valid = false;
            info.unit = false;
            info.residual = "";
            info.diagnostics = "";
        }
        try {
            const values = Engine.solveLinearValues(equations, variables, resolve,
                                                    weights, info);
            if (!Engine.inBounds(values, names, ranges))
                throw new Error("the linear solution is outside the solve bounds");
            if (info)
                info.valid = true;
            return Engine.formatSolution(names, values, ", ");
        } catch (error) {
            const message = Engine.message(error);
            /* a block that declares units is the unit-aware path's: the
             * unitless one cannot read `x [m]` */
            if (message.indexOf("linear equation") >= 0 && !hasDeclaredUnit) {
                try {
                    return Engine.solveNonlinear(equations, variables, initial,
                                                 bounds, weights, info);
                } catch (nonlinear) {
                    error = nonlinear;
                }
            }
            if (!initial && !bounds && !weights) {
                const symbolic = Engine.solveSymbolic(equations, variables);
                if (symbolic)
                    return symbolic;
                const system = Engine.solveSystemSymbolic(equations, variables);
                if (system)
                    return system;
            }
            const lines = typeof equations === "string"
                        ? equations.split("\n").map((line) => line.trim()).filter((line) => line)
                        : [];
            if (lines.length >= names.length) {
                try {
                    return Engine.solveUnitLeastSquares(
                        equations, variables, initial, bounds, weights, info);
                } catch (unitError) {
                    const declared = Engine.solveVariables(variables)
                        .some((variable) => variable.declared === true);
                    if (declared ||
                        String(unitError.message).indexOf("could not infer") < 0)
                        error = unitError;
                }
            }
            throw error;
        }
    }

    static odeOptions() {
        return { Format: "text", Fraction: "decimal", Unicode: false,
                 Precision: 15, Timeout: 1000 };
    }

    /* The text of a quantity: a number, then a unit when there is one. */
    static parseQuantity(text, source, label) {
        const who = label || "the ODE";
        const clean = Engine.asciiMinus(String(text)).trim();
        if (!clean)
            throw new Error(who + " needs a single quantity" +
                            (source ? " for " + source : ""));
        const space = clean.indexOf(" ");
        let numberText = clean;
        let unit = "";
        if (space >= 0) {
            numberText = clean.slice(0, space);
            unit = clean.slice(space + 1).trim();
            if (!unit || unit.indexOf(" ") >= 0 || unit.indexOf("\t") >= 0)
                throw new Error(who + " needs a single quantity, got " + clean +
                                (source ? " for " + source : ""));
        }
        const value = Number(numberText);
        if (!Engine.finite(value))
            throw new Error(who + " needs a single quantity, got " + clean +
                            (source ? " for " + source : ""));
        return { value: value, unit: unit, text: clean };
    }

    static odeParseQuantity(text, source) {
        return Engine.parseQuantity(text, source, "the ODE");
    }

    /* Convert a quantity text to `unit`; null when Qalculate cannot make the
     * answer have exactly that unit. */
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
            /* the calculator reads it below */
        }
        if (!Engine.hasCalculator)
            return null;
        const answer = Qalculate.Eval("(" + text + ") to (" + unit + ")",
                                      Engine.odeOptions());
        if (answer.Error)
            return null;
        try {
            const quantity = Engine.odeParseQuantity(answer.Text, text);
            return quantity.unit === unit ? quantity : null;
        } catch (error) {
            return null;
        }
    }

    /* A substituted formula's answer in Qalculate.Eval's shape -- { Error,
     * Text }, the Text a number and an ASCII unit (SI's) -- from Numeric,
     * the paper's names its own; the calculator's only for what Numeric does
     * not read (a °C or °F, a function it has not got, a complex value).  For
     * a residual, a slope, an event, a weight: each is converted to the unit
     * it is wanted in, or read as a plain number. */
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
        if (typeof Qalculate === "undefined" || !Qalculate.Available)
            return { Error: true, Text: "", Messages: [{ Text: "the paper cannot evaluate " + text }] };
        return Qalculate.Eval(text, Engine.odeOptions());
    }

    /* x0, x1 or y0 as a value and its unit. */
    static odeConstant(text, label) {
        const source = typeof text === "string" ? text.trim() : "";
        if (!source)
            throw new Error(label + " is empty");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(label + " could not be evaluated");
        try {
            return Engine.odeParseQuantity(answer.Text, source);
        } catch (error) {
            throw new Error(label + ": " + error.message);
        }
    }

    /* x0/x1 keep the unit the person wrote, because an implicit right-hand
     * side is read per that unit: `y' = -y` over minutes decays per minute,
     * not per second.  Qalculate's normalized unit is the fallback when the
     * text is not a simple number followed by a unit. */
    static odeUserConstant(text, label) {
        const written = Engine.writtenQuantity(text);
        if (written)
            return written;
        const quantity = Engine.odeConstant(text, label);
        if (!quantity.unit)
            return quantity;
        const source = String(text).trim();
        const space = source.lastIndexOf(" ");
        if (space < 0)
            return quantity;
        const prefix = source.slice(0, space).trim();
        const token = source.slice(space + 1).trim();
        if (!prefix || !token || Engine.finite(Number(token)))
            return quantity;
        const answer = Engine.calculator(prefix);
        if (answer.Error)
            return quantity;
        let value;
        try {
            const number = Engine.odeParseQuantity(answer.Text, prefix);
            if (number.unit)
                return quantity;
            value = number.value;
        } catch (error) {
            return quantity;
        }
        const converted = Engine.odeConvert(value + " " + token, quantity.unit);
        if (!converted)
            return quantity;
        if (Math.abs(converted.value - quantity.value) >
            1e-9 * Math.max(1, Math.abs(quantity.value)))
            return quantity;
        return { value: value, unit: token, text: value + " " + token };
    }

    /* A state keeps a simple length or derived unit, but a time is kept in
     * seconds: Qalculate prints hours as hours, minutes and seconds, which is
     * not one number to integrate. */
    static odeStateConstant(text, label) {
        const quantity = Engine.odeUserConstant(text, label);
        if (quantity.unit) {
            /* a time, by its exact factor */
            let u = null;
            try {
                u = Units.unit(quantity.unit);
            } catch (error) {
                u = null;
            }
            if (u && !u.affine && u.dims.every((d, i) => d === (i === 2 ? 1 : 0))) {
                const value = quantity.value * u.factor;
                return { value: value, unit: "s", text: value + " s" };
            }
            if (u && !u.affine)
                return quantity;
            const seconds = Engine.odeConvert(quantity.text, "s");
            if (seconds)
                return seconds;
        }
        return quantity;
    }

    /* Evaluate one right-hand side or event with the state as quantities. */
    static odeQuantity(expression, x, xUnit, names, values, units, unitHint) {
        const map = { x: xUnit ? String(x) + " " + xUnit : String(x) };
        for (let i = 0; i < names.length; i++)
            map[names[i]] = units[i] ? String(values[i]) + " " + units[i]
                                     : String(values[i]);
        const source = Engine.substitute(expression, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error("the ODE could not evaluate " + source);
        try {
            return Engine.odeParseQuantity(answer.Text, source);
        } catch (error) {
            /* Qalculate prints a large time as hours, minutes and seconds;
             * the state's own unit makes it one number again. */
            if (!unitHint)
                throw error;
            const converted = Engine.odeConvert(source, unitHint);
            if (converted)
                return converted;
            throw error;
        }
    }

    /* Qalculate's own spelling of a unit: `m/s/s` becomes `m/s^2`.  Cached
     * because a derivative asks for the same units thousands of times. */
    static normalizeUnit(unit) {
        if (!unit)
            return "";
        if (!Engine.unitCache)
            Engine.unitCache = {};
        if (Dictionary.Has(Engine.unitCache, unit))
            return Dictionary.Get(Engine.unitCache, unit);
        /* a unit Units reads is kept as written: it is put after a number
         * (a derivative's `(3 m/min)`), so its factor must stay, and a
         * spelling that differs is converted where it is compared */
        let normalized = unit;
        try {
            Units.unit(unit);
        } catch (error) {
            normalized = unit;
        }
        Engine.unitCache[unit] = normalized;
        return normalized;
    }

    /* A slope in the state's unit, or in state-per-x when it says so. */
    /* An ODE expression compiled with its states in their units and x in
     * its: { fn, dims }, `fn([...states, x])` in SI; null when it does not
     * compile. */
    static compiledOde(expression, names, units, xUnit) {
        const key = "ode\u0000" + expression + "\u0000" + names.join(",") + "\u0000" +
                    units.join(",") + "\u0000" + (xUnit || "");
        return Engine.compiled(key, () => {
            const variables = names.map((n, i) => units[i] ? { name: n, unit: units[i] } : n);
            variables.push(xUnit ? { name: "x", unit: xUnit } : "x");
            const out = Numeric.compile(MathAst.parse(expression), variables,
                                        { constant: Engine.compiledConstant });
            return out.affine ? null : out;
        });
    }

    /* A compiled slope in the state's unit, or in state-per-x when that is
     * what it has; null when the dimensions are neither (the Qalculate path
     * then says so in its words). */
    static compiledSlope(compiled, x, values, expected, xUnit) {
        const value = compiled.fn(values.concat([x]));
        if (!Engine.finite(value))
            return null;
        const dims = compiled.dims;
        const tryUnit = (text) => {
            if (!text)
                return dims.every((d) => d === 0) ? value : null;
            try {
                const u = Units.unit(text);
                return !u.affine && Units.sameDims(dims, u.dims) &&
                       dims[7] === u.dims[7] ? value / u.factor : null;
            } catch (error) {
                return null;
            }
        };
        let out = tryUnit(expected);
        if (out === null && xUnit)
            out = tryUnit(expected ? expected + "/(" + xUnit + ")" : "1/(" + xUnit + ")");
        return out;
    }

    static odeSlope(expression, name, x, xUnit, names, values, units,
                    expectedUnit) {
        const compiled = Engine.compiledOde(expression, names, units, xUnit);
        if (compiled) {
            const slope = Engine.compiledSlope(compiled, x, values, expectedUnit, xUnit);
            if (slope !== null)
                return slope;
        }
        const expected = Engine.normalizeUnit(expectedUnit);
        const explicit = expected && xUnit
                       ? Engine.normalizeUnit(expected + "/" + xUnit) : "";
        const quantity = Engine.odeQuantity(expression, x, xUnit, names,
                                            values, units, expected);
        if (!expected) {
            if (!quantity.unit)
                return quantity.value;
            if (xUnit) {
                const perX = "1/" + xUnit;
                if (quantity.unit === perX)
                    return quantity.value;
                const converted = Engine.odeConvert(quantity.text, perX);
                if (converted)
                    return converted.value;
            }
            throw new Error("the ODE right-hand side for " + name +
                            " has the unit " + quantity.unit +
                            "; " + name + " is unitless");
        }
        if (!quantity.unit)
            throw new Error("the ODE right-hand side for " + name +
                            " is unitless; " + name + " is in " + expected);
        if (quantity.unit === expected ||
            (explicit && quantity.unit === explicit))
            return quantity.value;

        const candidates = [expected];
        if (explicit && explicit !== expectedUnit)
            candidates.push(explicit);
        for (let i = 0; i < candidates.length; i++) {
            const converted = Engine.odeConvert(quantity.text, candidates[i]);
            if (converted)
                return converted.value;
        }
        throw new Error("the ODE right-hand side for " + name + " is in " +
                        quantity.unit + "; expected " +
                        candidates.join(" or "));
    }

    static odeLines(text) {
        const lines = [];
        let current = "";
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "\n" || c === ";") {
                if (current.trim())
                    lines.push(current.trim());
                current = "";
            } else {
                current += c;
            }
        }
        if (current.trim())
            lines.push(current.trim());
        return lines;
    }

    /* Replace `y'` with the reduced state name before Qalculate sees it. */
    static derivativeState(text, variable, state) {
        return String(text).split(variable + "'").join(state)
                           .split(variable + "\u2032").join(state);
    }

    static odeDerivatives(expressions, names, x, values, units, xUnit) {
        const derivatives = [];
        for (let i = 0; i < expressions.length; i++)
            derivatives.push(Engine.odeSlope(expressions[i], names[i], x, xUnit,
                                             names, values, units, units[i]));
        return derivatives;
    }

    static odeRk4(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const k1 = Engine.odeDerivatives(expressions, names, x, values,
                                        units, xUnit);
        const y2 = [];
        for (let i = 0; i < n; i++)
            y2.push(values[i] + h * k1[i] / 2);
        const k2 = Engine.odeDerivatives(expressions, names, x + h / 2, y2,
                                        units, xUnit);
        const y3 = [];
        for (let i = 0; i < n; i++)
            y3.push(values[i] + h * k2[i] / 2);
        const k3 = Engine.odeDerivatives(expressions, names, x + h / 2, y3,
                                        units, xUnit);
        const y4 = [];
        for (let i = 0; i < n; i++)
            y4.push(values[i] + h * k3[i]);
        const k4 = Engine.odeDerivatives(expressions, names, x + h, y4,
                                        units, xUnit);
        const next = [];
        for (let i = 0; i < n; i++)
            next.push(values[i] + h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6);
        return next;
    }

    /* Dormand-Prince 5(4): the next state and the estimate of its error. */
    static odeRk45(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const k1 = Engine.odeDerivatives(expressions, names, x, values,
                                        units, xUnit);

        const y2 = [];
        for (let i = 0; i < n; i++)
            y2.push(values[i] + h * k1[i] / 5);
        const k2 = Engine.odeDerivatives(expressions, names, x + h / 5, y2,
                                        units, xUnit);

        const y3 = [];
        for (let i = 0; i < n; i++)
            y3.push(values[i] + h * (3 * k1[i] / 40 + 9 * k2[i] / 40));
        const k3 = Engine.odeDerivatives(expressions, names, x + 3 * h / 10, y3,
                                        units, xUnit);

        const y4 = [];
        for (let i = 0; i < n; i++)
            y4.push(values[i] + h * (44 * k1[i] / 45 - 56 * k2[i] / 15 +
                                    32 * k3[i] / 9));
        const k4 = Engine.odeDerivatives(expressions, names, x + 4 * h / 5, y4,
                                        units, xUnit);

        const y5 = [];
        for (let i = 0; i < n; i++)
            y5.push(values[i] + h * (19372 * k1[i] / 6561 -
                                    25360 * k2[i] / 2187 +
                                    64448 * k3[i] / 6561 -
                                    212 * k4[i] / 729));
        const k5 = Engine.odeDerivatives(expressions, names, x + 8 * h / 9, y5,
                                        units, xUnit);

        const y6 = [];
        for (let i = 0; i < n; i++)
            y6.push(values[i] + h * (9017 * k1[i] / 3168 -
                                    355 * k2[i] / 33 +
                                    46732 * k3[i] / 5247 +
                                    49 * k4[i] / 176 -
                                    5103 * k5[i] / 18656));
        const k6 = Engine.odeDerivatives(expressions, names, x + h, y6,
                                        units, xUnit);

        const next = [];
        for (let i = 0; i < n; i++)
            next.push(values[i] + h * (35 * k1[i] / 384 +
                                       500 * k3[i] / 1113 +
                                       125 * k4[i] / 192 -
                                       2187 * k5[i] / 6784 +
                                       11 * k6[i] / 84));
        const k7 = Engine.odeDerivatives(expressions, names, x + h, next,
                                        units, xUnit);

        const error = [];
        for (let i = 0; i < n; i++) {
            const fourth = values[i] + h * (5179 * k1[i] / 57600 +
                                            7571 * k3[i] / 16695 +
                                            393 * k4[i] / 640 -
                                            92097 * k5[i] / 339200 +
                                            187 * k6[i] / 2100 +
                                            k7[i] / 40);
            error.push(next[i] - fourth);
        }
        return { next: next, error: error };
    }

    /* One event per line (or semicolon): `y - 0.5`, `up: y - 0.5` or
     * `down: y - 0.5`.  The words rising/falling are accepted too. */
    /* Implicit Euler: solve y_next = y + h f(x + h, y_next) by Newton with a
     * numerical Jacobian.  It is the stiff fallback; the step size is the
     * region's own `steps`, not an adaptive tolerance. */
    static odeImplicitStep(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const at = x + h;
        let guess = values.slice();

        for (let iteration = 0; iteration < 30; iteration++) {
            const f = Engine.odeDerivatives(expressions, names, at, guess,
                                            units, xUnit);
            const residual = [];
            let largest = 0, scale = 1;
            for (let i = 0; i < n; i++) {
                residual.push(guess[i] - values[i] - h * f[i]);
                largest = Math.max(largest, Math.abs(residual[i]));
                scale = Math.max(scale, Math.abs(guess[i]));
            }
            if (largest <= 1e-10 * scale)
                return guess;

            const jacobian = [];
            for (let i = 0; i < n; i++)
                jacobian.push([]);
            for (let j = 0; j < n; j++) {
                const eps = 1e-6 * Math.max(1, Math.abs(guess[j]));
                const plus = guess.slice();
                plus[j] += eps;
                const shifted = Engine.odeDerivatives(expressions, names, at,
                                                      plus, units, xUnit);
                for (let i = 0; i < n; i++) {
                    const derivative = (shifted[i] - f[i]) / eps;
                    jacobian[i].push((i === j ? 1 : 0) - h * derivative);
                }
            }

            const right = [];
            for (let i = 0; i < n; i++)
                right.push(-residual[i]);
            let delta;
            try {
                delta = Engine.solveGaussian(jacobian, right);
            } catch (error) {
                throw new Error("the stiff ODE could not solve its Newton step");
            }
            for (let i = 0; i < n; i++)
                guess[i] += delta[i];
        }

        throw new Error("the stiff ODE did not converge");
    }

    /* Implicit trapezoidal step: y_next = y + h/2 (f(x, y) + f(x+h, y_next)).
     * The adaptive stiff path uses it because first-order Euler needs too many
     * steps for a tight tolerance. */
    static odeImplicitTrapezoid(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const at = x + h;
        const f0 = Engine.odeDerivatives(expressions, names, x, values,
                                         units, xUnit);
        let guess = values.slice();

        for (let iteration = 0; iteration < 30; iteration++) {
            const f1 = Engine.odeDerivatives(expressions, names, at, guess,
                                             units, xUnit);
            const residual = [];
            let largest = 0, scale = 1;
            for (let i = 0; i < n; i++) {
                residual.push(guess[i] - values[i] -
                              h * (f0[i] + f1[i]) / 2);
                largest = Math.max(largest, Math.abs(residual[i]));
                scale = Math.max(scale, Math.abs(guess[i]));
            }
            if (largest <= 1e-10 * scale)
                return guess;

            const jacobian = [];
            for (let i = 0; i < n; i++)
                jacobian.push([]);
            for (let j = 0; j < n; j++) {
                const eps = 1e-6 * Math.max(1, Math.abs(guess[j]));
                const plus = guess.slice();
                plus[j] += eps;
                const shifted = Engine.odeDerivatives(expressions, names, at,
                                                      plus, units, xUnit);
                for (let i = 0; i < n; i++) {
                    const derivative = (shifted[i] - f1[i]) / eps;
                    jacobian[i].push((i === j ? 1 : 0) - h * derivative / 2);
                }
            }

            const right = [];
            for (let i = 0; i < n; i++)
                right.push(-residual[i]);
            let delta;
            try {
                delta = Engine.solveGaussian(jacobian, right);
            } catch (error) {
                throw new Error("the stiff ODE could not solve its Newton step");
            }
            for (let i = 0; i < n; i++)
                guess[i] += delta[i];
        }

        throw new Error("the stiff ODE did not converge");
    }

    /* Adaptive implicit Euler by step doubling: one h step against two h/2
     * steps, with the same tolerance shape as the RK45 path. */
    static odeImplicitAdaptive(expressions, names, x0, x1, initial, steps,
                               tolerance, events, units, xUnit, labels) {
        const span = Math.abs(x1 - x0);
        const direction = x1 > x0 ? 1 : -1;
        let x = x0;
        let state = initial.slice();
        const xs = [x0];
        const points = names.map((_, i) => [initial[i]]);
        let h = direction * span / steps;
        const maxAttempts = Math.min(10000, Math.max(1000, steps * 20));
        const minStep = span * 1e-14;
        let attempts = 0;
        let eventIndex = -1;
        const records = [];
        const markers = [];

        for (let e = 0; e < events.length; e++) {
            if (events[e].action !== "record" &&
                Engine.odeEventValue(events[e].expression, names, x0, xUnit,
                                     state, units) === 0) {
                eventIndex = e;
                break;
            }
        }
        if (eventIndex >= 0) {
            return {
                state: state,
                series: points,
                endX: x0,
                eventIndex: eventIndex,
                records: records,
                markers: markers
            };
        }

        const stepAt = (size) => {
            const half = Engine.odeImplicitTrapezoid(expressions, names, x,
                                                     state, size / 2, units,
                                                     xUnit);
            return Engine.odeImplicitTrapezoid(expressions, names,
                                               x + size / 2, half, size / 2,
                                               units, xUnit);
        };

        while (Math.abs(x1 - x) > span * 1e-13) {
            if (attempts++ >= maxAttempts)
                throw new Error("the stiff ODE did not converge within " +
                                maxAttempts + " adaptive attempts");
            if (Math.abs(h) > Math.abs(x1 - x))
                h = x1 - x;
            if (Math.abs(h) < minStep)
                throw new Error("the stiff ODE step became too small");

            const one = Engine.odeImplicitTrapezoid(expressions, names, x,
                                                   state, h, units, xUnit);
            const two = stepAt(h);
            let error = 0;
            for (let i = 0; i < state.length; i++) {
                const scale = tolerance * Math.max(1, Math.abs(state[i]),
                                                   Math.abs(two[i]));
                const ratio = Math.abs(two[i] - one[i]) / scale;
                if (ratio > error)
                    error = ratio;
            }

            if (error <= 1) {
                const candidates = [];
                for (let e = 0; e < events.length; e++) {
                    const hit = Engine.odeEvent(
                        events[e].expression, events[e].direction, names,
                        units, xUnit, stepAt, x, state, h, two);
                    if (hit)
                        candidates.push({ index: e, hit: hit,
                                          distance: Math.abs(hit.x - x) });
                }
                const stop = Engine.odeApplyEvents(events, candidates, names,
                                                  units, xUnit, records,
                                                  markers, labels);
                if (stop) {
                    state = stop.hit.state;
                    x = stop.hit.x;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error("the ODE left the finite numbers");
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                    eventIndex = stop.index;
                    break;
                }

                state = two;
                x += h;
                for (let i = 0; i < state.length; i++) {
                    if (!Engine.finite(state[i]))
                        throw new Error("the ODE left the finite numbers");
                    points[i].push(state[i]);
                }
                xs.push(x);
                if (error === 0)
                    h *= 5;
                else
                    h *= Math.min(5, Math.max(0.2,
                                             0.9 * Math.pow(error, -1 / 3)));
                if (Math.abs(h) > span)
                    h = direction * span;
            } else {
                h *= Math.max(0.1, 0.9 * Math.pow(error, -1 / 3));
            }
        }

        return {
            state: state,
            series: Engine.odeResample(points, xs, x0, x, steps),
            endX: x,
            eventIndex: eventIndex,
            records: records,
            markers: markers
        };
    }

    /* One event per line (or semicolon).  The words before the colon are
     * `stop` (the default), `record`, `up`/`rising` or `down`/`falling`, in
     * any order: `record down: y - 0.5`. */
    static odeEvents(text) {
        const lines = Engine.odeLines(typeof text === "string" ? text : "");
        const events = [];
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i];
            let direction = "any";
            let action = "stop";
            const colon = line.indexOf(":");
            if (colon > 0 && line.slice(0, colon).trim()) {
                const words = line.slice(0, colon).trim().toLowerCase().split(" ");
                for (let w = 0; w < words.length; w++) {
                    const word = words[w].trim();
                    if (!word)
                        continue;
                    if (word === "up" || word === "rising")
                        direction = "up";
                    else if (word === "down" || word === "falling")
                        direction = "down";
                    else if (word === "record")
                        action = "record";
                    else if (word === "stop")
                        action = "stop";
                    else
                        throw new Error("the ODE event prefix must be stop, " +
                                        "record, up or down");
                }
                line = line.slice(colon + 1).trim();
            }
            if (line)
                events.push({ expression: line, direction: direction,
                              action: action });
        }
        return events;
    }

    static odeRecordText(events, index, x, xUnit, names, values, units,
                         labels) {
        const event = events[index];
        let label = events.length === 1 ? "event" : "event " + (index + 1);
        if (event.direction !== "any")
            label += " " + event.direction;
        const at = Engine.formatSolveValue(x) + (xUnit ? " " + xUnit : "");
        const parts = [];
        const display = labels || names;
        for (let i = 0; i < names.length; i++) {
            const unit = units[i] ? " " + units[i] : "";
            parts.push(display[i] + " = " + Engine.formatSolveValue(values[i]) +
                       unit);
        }
        return label + " at x = " + at + ": " + parts.join(", ");
    }

    /* Records in chronological order, then the first stop candidate, if any. */
    static odeApplyEvents(events, candidates, names, units, xUnit, records,
                          markers, labels) {
        candidates.sort((a, b) => a.distance - b.distance || a.index - b.index);
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            if (events[candidate.index].action === "record") {
                records.push(Engine.odeRecordText(
                    events, candidate.index, candidate.hit.x, xUnit,
                    names, candidate.hit.state, units, labels));
                markers.push({ x: candidate.hit.x,
                               values: candidate.hit.state.slice() });
            } else {
                return candidate;
            }
        }
        return null;
    }

    static odeEventLabel(events, index) {
        if (index < 0 || index >= events.length)
            return "";
        if (events.length === 1)
            return events[0].direction === "any"
                 ? " (event)" : " (event " + events[0].direction + ")";
        let label = " (event " + (index + 1);
        if (events[index].direction !== "any")
            label += " " + events[index].direction;
        return label + ")";
    }

    static odeEventValue(expression, names, x, xUnit, values, units) {
        /* only its sign and where it crosses zero matter: SI is as good as
         * any unit */
        const compiled = Engine.compiledOde(expression, names, units, xUnit);
        if (compiled) {
            const value = compiled.fn(values.concat([x]));
            if (Engine.finite(value))
                return value;
        }
        const map = { x: xUnit ? String(x) + " " + xUnit : String(x) };
        for (let i = 0; i < names.length; i++)
            map[names[i]] = units[i] ? String(values[i]) + " " + units[i]
                                     : String(values[i]);
        const source = Engine.substitute(expression, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error("the ODE could not evaluate " + source);
        try {
            return Engine.odeParseQuantity(answer.Text, source).value;
        } catch (error) {
            /* A time difference prints as minutes and seconds; the unit of
             * any state makes it one number, and only the sign is wanted. */
            for (let i = 0; i < units.length; i++) {
                const converted = units[i]
                                ? Engine.odeConvert(source, units[i]) : null;
                if (converted)
                    return converted.value;
            }
            throw error;
        }
    }

    /* The first allowed crossing of `event` inside one step, by bisection on
     * the step size.  `step(size)` integrates the same equations from
     * (x, state) with that size, so the event lands on the method's own path. */
    static odeEvent(event, direction, names, units, xUnit, step, x, state, h,
                    endState, valueAt) {
        const value = (atX, atState) => valueAt
            ? valueAt(event, atX, atState)
            : Engine.odeEventValue(event, names, atX, xUnit, atState, units);
        const start = value(x, state);
        if (start === 0)
            return { x: x, state: state };
        const end = value(x + h, endState);
        if (end === 0) {
            if (direction === "up" && start > 0)
                return null;
            if (direction === "down" && start < 0)
                return null;
            return { x: x + h, state: endState };
        }
        if (direction === "up") {
            if (!(start < 0 && end > 0))
                return null;
        } else if (direction === "down") {
            if (!(start > 0 && end < 0))
                return null;
        } else if ((start < 0) === (end < 0)) {
            return null;
        }

        let lo = 0, hi = h, atLo = start;
        const tolerance = Math.abs(h) * 1e-12;
        for (let i = 0; i < 60 && Math.abs(hi - lo) > tolerance; i++) {
            const mid = (lo + hi) / 2;
            const midState = step(mid);
            const midValue = value(x + mid, midState);
            if (midValue === 0) {
                lo = mid;
                hi = mid;
                break;
            }
            if ((atLo < 0) === (midValue < 0)) {
                lo = mid;
                atLo = midValue;
            } else {
                hi = mid;
            }
        }

        const size = (lo + hi) / 2;
        return { x: x + size, state: step(size) };
    }

    /* The accepted adaptive points, resampled uniformly so the plot and the
     * PDF keep their simple index-to-x mapping. */
    static odeResample(points, xs, x0, x1, steps) {
        const series = points.map(() => []);
        let index = 0;
        for (let i = 0; i <= steps; i++) {
            const target = x0 + (x1 - x0) * i / steps;
            while (index + 1 < xs.length &&
                   ((x1 > x0 && xs[index + 1] < target) ||
                    (x1 < x0 && xs[index + 1] > target)))
                index++;
            if (index + 1 >= xs.length) {
                for (let j = 0; j < points.length; j++)
                    series[j].push(points[j][points[j].length - 1]);
            } else {
                const xa = xs[index], xb = xs[index + 1];
                const t = xb === xa ? 0 : (target - xa) / (xb - xa);
                for (let j = 0; j < points.length; j++)
                    series[j].push(points[j][index] +
                                   (points[j][index + 1] - points[j][index]) * t);
            }
        }
        return series;
    }

    static odeAdaptive(expressions, names, x0, x1, initial, steps, tolerance,
                       events, units, xUnit, labels) {
        const span = Math.abs(x1 - x0);
        const direction = x1 > x0 ? 1 : -1;
        let x = x0;
        let state = initial.slice();
        const xs = [x0];
        const points = names.map((_, i) => [initial[i]]);
        let h = direction * span / steps;
        const maxAttempts = Math.min(10000, Math.max(1000, steps * 20));
        const minStep = span * 1e-14;
        let attempts = 0;
        let eventIndex = -1;
        const records = [];
        const markers = [];

        for (let e = 0; e < events.length; e++) {
            if (events[e].action !== "record" &&
                Engine.odeEventValue(events[e].expression, names, x0, xUnit,
                                     state, units) === 0) {
                eventIndex = e;
                break;
            }
        }
        if (eventIndex >= 0) {
            return {
                state: state,
                series: points,
                endX: x0,
                eventIndex: eventIndex,
                records: records,
                markers: markers
            };
        }

        while (Math.abs(x1 - x) > span * 1e-13) {
            if (attempts++ >= maxAttempts)
                throw new Error("the ODE did not converge within " +
                                maxAttempts + " adaptive attempts");
            if (Math.abs(h) > Math.abs(x1 - x))
                h = x1 - x;
            if (Math.abs(h) < minStep)
                throw new Error("the ODE step became too small");

            const step = Engine.odeRk45(expressions, names, x, state, h,
                                        units, xUnit);
            let error = 0;
            for (let i = 0; i < state.length; i++) {
                const scale = tolerance * Math.max(1, Math.abs(state[i]),
                                                   Math.abs(step.next[i]));
                const ratio = Math.abs(step.error[i]) / scale;
                if (ratio > error)
                    error = ratio;
            }

            if (error <= 1) {
                const candidates = [];
                for (let e = 0; e < events.length; e++) {
                    const hit = Engine.odeEvent(
                        events[e].expression, events[e].direction, names,
                        units, xUnit,
                        (size) => Engine.odeRk45(expressions, names, x, state,
                                                 size, units, xUnit).next,
                        x, state, h, step.next);
                    if (hit)
                        candidates.push({ index: e, hit: hit,
                                          distance: Math.abs(hit.x - x) });
                }
                const stop = Engine.odeApplyEvents(events, candidates, names,
                                                  units, xUnit, records,
                                                  markers, labels);
                if (stop) {
                    state = stop.hit.state;
                    x = stop.hit.x;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error("the ODE left the finite numbers");
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                    eventIndex = stop.index;
                    break;
                }

                state = step.next;
                x += h;
                for (let i = 0; i < state.length; i++) {
                    if (!Engine.finite(state[i]))
                        throw new Error("the ODE left the finite numbers");
                    points[i].push(state[i]);
                }
                xs.push(x);
                if (error === 0)
                    h *= 5;
                else
                    h *= Math.min(5, Math.max(0.2,
                                             0.9 * Math.pow(error, -0.2)));
                if (Math.abs(h) > span)
                    h = direction * span;
            } else {
                h *= Math.max(0.1, 0.9 * Math.pow(error, -0.2));
            }
        }

        return {
            state: state,
            series: Engine.odeResample(points, xs, x0, x, steps),
            endX: x,
            eventIndex: eventIndex,
            records: records,
            markers: markers
        };
    }

    /* One DAE equation as a quantity, with each y_i' replaced by the
     * backward-Euler difference and each y_i by its trial value. */
    static daeResidualQuantity(line, vars, at, guess, previous, h, xUnit) {
        const equal = line.indexOf("=");
        if (equal < 0)
            throw new Error("every DAE line needs an equation");
        let source = "(" + line.slice(0, equal) + ") - (" +
                     line.slice(equal + 1) + ")";
        for (let i = 0; i < vars.length; i++) {
            let unit = vars[i].unit;
            if (xUnit)
                unit = Engine.normalizeUnit(unit ? unit + "/" + xUnit
                                                : "1/" + xUnit);
            const value = (guess[i] - previous[i]) / h;
            const derivative = "(" + value + (unit ? " " + unit : "") + ")";
            source = source.split(vars[i].name + "'").join(derivative)
                           .split(vars[i].name + "\u2032").join(derivative);
        }
        const map = { x: xUnit ? String(at) + " " + xUnit : String(at) };
        for (let i = 0; i < vars.length; i++)
            map[vars[i].name] = vars[i].unit
                ? String(guess[i]) + " " + vars[i].unit : String(guess[i]);
        source = Engine.substitute(source, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error("the DAE could not evaluate " + source);
        return Engine.parseQuantity(answer.Text, source, "the DAE");
    }

    /* A DAE line or event compiled once: each `y'` (or y′) is a variable of
     * its own, in the state's unit per x's, beside the states and x:
     * `fn([...states, ...slopes, x])`, in SI; null when it does not
     * compile. */
    static compiledDae(text, vars, xUnit) {
        const key = "dae\u0000" + text + "\u0000" +
                    vars.map((v) => v.name + "[" + (v.unit || "") + "]").join(",") +
                    "\u0000" + (xUnit || "");
        return Engine.compiled(key, () => {
            let source = String(text);
            const variables = vars.map((v) => v.unit ? { name: v.name, unit: v.unit } : v.name);
            for (let i = 0; i < vars.length; i++) {
                const slope = "daeslope" + i;
                source = source.split(vars[i].name + "'").join(slope)
                               .split(vars[i].name + "\u2032").join(slope);
                const unit = vars[i].unit
                    ? (xUnit ? vars[i].unit + "/(" + xUnit + ")" : vars[i].unit)
                    : (xUnit ? "1/(" + xUnit + ")" : "");
                variables.push(unit ? { name: slope, unit: unit } : slope);
            }
            variables.push(xUnit ? { name: "x", unit: xUnit } : "x");
            const out = Numeric.compile(MathAst.parse(source), variables,
                                        { constant: Engine.compiledConstant });
            return out.affine ? null : out;
        });
    }

    static daeResidualNumber(line, vars, at, guess, previous, h, xUnit,
                             eqUnit) {
        if (line && typeof line === "object" &&
            typeof line.residual === "function")
            return line.residual(at, guess, previous, h);
        const equal = typeof line === "string" ? line.indexOf("=") : -1;
        const compiled = equal >= 0
            ? Engine.compiledDae("(" + line.slice(0, equal) + ") - (" + line.slice(equal + 1) + ")",
                                 vars, xUnit)
            : null;
        if (compiled) {
            const values = guess.slice();
            for (let i = 0; i < vars.length; i++)
                values.push((guess[i] - previous[i]) / h);
            values.push(at);
            const value = compiled.fn(values);
            if (Engine.finite(value)) {
                const shown = Engine.compiledInUnit(value, compiled.dims, eqUnit);
                if (shown !== null)
                    return shown;
            }
        }
        const quantity = Engine.daeResidualQuantity(line, vars, at, guess,
                                                    previous, h, xUnit);
        if (!eqUnit) {
            if (quantity.unit)
                throw new Error("the DAE residual has the unit " +
                                quantity.unit + ", not a plain number");
            return quantity.value;
        }
        if (!quantity.unit)
            throw new Error("the DAE residual is unitless; expected " + eqUnit);
        if (quantity.unit === eqUnit)
            return quantity.value;
        const converted = Engine.odeConvert(quantity.text, eqUnit);
        if (!converted)
            throw new Error("the DAE residual is in " + quantity.unit +
                            ", not " + eqUnit);
        return converted.value;
    }

    /* Whether a line differentiates `name`; the ASCII apostrophe and the
     * prime Qalculate prints are both accepted. */
    static daeHasDerivative(line, name) {
        return line.indexOf(name + "'") >= 0 ||
               line.indexOf(name + "\u2032") >= 0;
    }

    /* The variables whose derivative token appears in `expression`. */
    static daeDerivativeUsed(expression, vars) {
        const used = [];
        for (let i = 0; i < vars.length; i++)
            if (Engine.daeHasDerivative(String(expression), vars[i].name))
                used.push(vars[i]);
        return used;
    }

    /* One event with `y_i'` read as the backward-Euler slope between
     * `previous` and the candidate `values` over `h`.  The derivative is a
     * first-order estimate, the same one the step itself uses. */
    static daeEventValue(expression, vars, x, values, previous, h, xUnit,
                         derivatives) {
        /* only its sign and where it crosses zero matter: SI will do */
        const compiled = Engine.compiledDae(String(expression), vars, xUnit);
        if (compiled) {
            const point = values.slice();
            for (let i = 0; i < vars.length; i++)
                point.push(derivatives ? derivatives[i] : (values[i] - previous[i]) / h);
            point.push(x);
            const value = compiled.fn(point);
            if (Engine.finite(value))
                return value;
        }
        let source = String(expression);
        for (let i = 0; i < vars.length; i++) {
            if (!Engine.daeHasDerivative(source, vars[i].name))
                continue;
            let unit = vars[i].unit;
            if (xUnit)
                unit = Engine.normalizeUnit(unit ? unit + "/" + xUnit
                                                 : "1/" + xUnit);
            const value = derivatives
                        ? derivatives[i] : (values[i] - previous[i]) / h;
            const derivative = "(" + value + (unit ? " " + unit : "") + ")";
            source = source.split(vars[i].name + "'").join(derivative)
                           .split(vars[i].name + "\u2032").join(derivative);
        }
        const map = { x: xUnit ? String(x) + " " + xUnit : String(x) };
        for (let i = 0; i < vars.length; i++)
            map[vars[i].name] = vars[i].unit
                ? String(values[i]) + " " + vars[i].unit : String(values[i]);
        source = Engine.substitute(source, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error("the DAE could not evaluate " + source);
        return Engine.parseQuantity(answer.Text, source, "the DAE").value;
    }

    /* The equations without a derivative: they constrain the state itself,
     * not its slope, and must hold at every accepted point. */
    static daeAlgebraicLines(lines, vars) {
        const indices = [];
        for (let i = 0; i < lines.length; i++) {
            let differentiated = false;
            for (let v = 0; v < vars.length; v++) {
                if (Engine.daeHasDerivative(lines[i], vars[v].name)) {
                    differentiated = true;
                    break;
                }
            }
            if (!differentiated)
                indices.push(i);
        }
        return indices;
    }

    static daeIsDifferential(name, lines) {
        for (let i = 0; i < lines.length; i++)
            if (Engine.daeHasDerivative(lines[i], name))
                return true;
        return false;
    }

    /* A derivative event names the states whose `y'` it uses; whether an
     * algebraic derivative is determined is decided when the event is
     * evaluated, from the differentiated constraints. */
    static daeCheckEvents(events, lines, vars) {
        for (let e = 0; e < events.length; e++) {
            const used = Engine.daeDerivativeUsed(events[e].expression, vars);
            events[e].derivatives = [];
            for (let u = 0; u < used.length; u++)
                events[e].derivatives.push(used[u].name);
        }
        return events;
    }

    /* The backward-Euler slopes, with the algebraic ones replaced by the
     * solution of the differentiated algebraic constraints:
     *   g_x + sum_i g_yi * y_i' = 0.
     * If that system is not square or is singular, the algebraic derivative
     * is not determined by one differentiation and `determined` is false. */
    static daeEventDerivatives(lines, vars, x, values, previous, h, xUnit,
                               eqUnits) {
        const slopes = [];
        for (let i = 0; i < vars.length; i++)
            slopes.push((values[i] - previous[i]) / h);

        const algebraicVars = [];
        for (let i = 0; i < vars.length; i++)
            if (!Engine.daeIsDifferential(vars[i].name, lines))
                algebraicVars.push(i);
        if (!algebraicVars.length)
            return { values: slopes, determined: true };

        const algebraicLines = Engine.daeAlgebraicLines(lines, vars);
        if (algebraicLines.length !== algebraicVars.length)
            return { values: slopes, determined: false };

        const matrix = [], right = [];
        const epsX = 1e-6 * Math.max(1, Math.abs(x));
        for (let k = 0; k < algebraicLines.length; k++) {
            const line = lines[algebraicLines[k]];
            const eqUnit = eqUnits[algebraicLines[k]];
            const at = (xx, vv) => Engine.daeConstraintResidual(
                line, vars, xx, vv, xUnit, eqUnit);
            const gx = (at(x + epsX, values) - at(x - epsX, values)) /
                       (2 * epsX);
            const row = [];
            let rhs = -gx;
            for (let i = 0; i < vars.length; i++) {
                const eps = 1e-6 * Math.max(1, Math.abs(values[i]));
                const plus = values.slice();
                const minus = values.slice();
                plus[i] += eps;
                minus[i] -= eps;
                const gy = (at(x, plus) - at(x, minus)) / (2 * eps);
                if (algebraicVars.indexOf(i) >= 0)
                    row.push(gy);
                else
                    rhs -= gy * slopes[i];
            }
            matrix.push(row);
            right.push(rhs);
        }
        const solution = Engine.solveGaussian(matrix, right);
        if (!solution)
            return { values: slopes, determined: false };
        for (let i = 0; i < algebraicVars.length; i++)
            slopes[algebraicVars[i]] = solution[i];
        return { values: slopes, determined: true };
    }

    static daeConstraintResidual(line, vars, x, values, xUnit, eqUnit) {
        return Engine.daeResidualNumber(line, vars, x, values, values, 1,
                                        xUnit, eqUnit);
    }

    /* The shortest move of `values` onto the algebraic constraints, by a
     * minimum-norm Gauss-Newton step.  Returns the corrected values and the
     * largest residual left; a singular Jacobian throws. */
    static daeProject(lines, vars, x, initial, xUnit, eqUnits) {
        const algebraic = Engine.daeAlgebraicLines(lines, vars);
        if (!algebraic.length)
            return { values: initial.slice(), largest: 0, scale: 1 };

        let values = initial.slice();
        let largest = Infinity;
        const scale = Math.max(1, initial.reduce(
            (size, value) => Math.max(size, Math.abs(value)), 0));

        for (let iteration = 0; iteration < 50; iteration++) {
            const residual = [];
            largest = 0;
            for (let k = 0; k < algebraic.length; k++) {
                const value = Engine.daeConstraintResidual(
                    lines[algebraic[k]], vars, x, values, xUnit,
                    eqUnits[algebraic[k]]);
                residual.push(value);
                largest = Math.max(largest, Math.abs(value));
            }
            if (largest <= 1e-10 * scale)
                break;

            const rows = algebraic.length;
            const columns = vars.length;
            const jacobian = [];
            for (let a = 0; a < rows; a++)
                jacobian.push([]);
            for (let c = 0; c < columns; c++) {
                const epsilon = 1e-6 * Math.max(1, Math.abs(values[c]));
                const plus = values.slice();
                const minus = values.slice();
                plus[c] += epsilon;
                minus[c] -= epsilon;
                for (let a = 0; a < rows; a++) {
                    const up = Engine.daeConstraintResidual(
                        lines[algebraic[a]], vars, x, plus, xUnit,
                        eqUnits[algebraic[a]]);
                    const down = Engine.daeConstraintResidual(
                        lines[algebraic[a]], vars, x, minus, xUnit,
                        eqUnits[algebraic[a]]);
                    jacobian[a].push((up - down) / (2 * epsilon));
                }
            }

            const normal = [];
            let trace = 0;
            for (let a = 0; a < rows; a++) {
                const row = [];
                for (let b = 0; b < rows; b++) {
                    let sum = 0;
                    for (let c = 0; c < columns; c++)
                        sum += jacobian[a][c] * jacobian[b][c];
                    row.push(sum);
                }
                trace += row[a];
                normal.push(row);
            }
            const regularization = 1e-12 * Math.max(1, trace);
            for (let a = 0; a < rows; a++)
                normal[a][a] += regularization;

            const lambda = Engine.solveGaussian(normal, residual.slice());
            if (!lambda) {
                throw new Error("the algebraic constraints are singular at " +
                                "x = " + Engine.formatSolveValue(x) +
                                "; check their equations");
            }
            const delta = [];
            for (let c = 0; c < columns; c++) {
                let sum = 0;
                for (let a = 0; a < rows; a++)
                    sum += jacobian[a][c] * lambda[a];
                delta.push(-sum);
            }

            let accepted = false, alpha = 1;
            for (let attempt = 0; attempt < 20; attempt++) {
                const trial = values.map(
                    (value, i) => value + alpha * delta[i]);
                let trialLargest = 0;
                try {
                    for (let a = 0; a < rows; a++) {
                        const value = Engine.daeConstraintResidual(
                            lines[algebraic[a]], vars, x, trial, xUnit,
                            eqUnits[algebraic[a]]);
                        trialLargest = Math.max(trialLargest, Math.abs(value));
                    }
                } catch (error) {
                    trialLargest = Infinity;
                }
                if (trialLargest < largest) {
                    values = trial;
                    accepted = true;
                    break;
                }
                alpha /= 2;
            }
            if (!accepted)
                break;
        }
        return { values: values, largest: largest, scale: scale };
    }

    /* A projection after an accepted step; a residual that will not close is
     * a step that cannot stay on the constraint manifold. */
    static daeProjectStep(lines, vars, x, values, xUnit, eqUnits) {
        const projected = Engine.daeProject(lines, vars, x, values, xUnit,
                                            eqUnits);
        if (projected.largest > 1e-7 * projected.scale) {
            throw new Error("the DAE could not be projected onto the " +
                            "algebraic constraints at x = " +
                            Engine.formatSolveValue(x) + " (residual " +
                            Engine.formatSolveValue(projected.largest) +
                            "); reduce the step or tolerance");
        }
        return projected.values;
    }

    /* Move the user's initial state the shortest distance onto the algebraic
     * constraints before the first step.  The correction solves
     * J*J^T*lambda = r and takes delta = -J^T*lambda, so an underdetermined
     * constraint (a pendulum's x^2 + y^2 = L^2, say) moves every variable a
     * little instead of one of them a lot.  Returns the corrected values and
     * a note naming what changed. */
    static daeInitialValues(lines, vars, x0, initial, xUnit, eqUnits) {
        const projected = Engine.daeProject(lines, vars, x0, initial, xUnit,
                                            eqUnits);
        if (projected.largest > 1e-7 * projected.scale) {
            throw new Error("the initial values do not satisfy the algebraic " +
                            "constraints at x = " +
                            Engine.formatSolveValue(x0) + " (residual " +
                            Engine.formatSolveValue(projected.largest) +
                            "); check y0");
        }
        const values = projected.values;

        const changes = [];
        for (let i = 0; i < values.length; i++) {
            if (Math.abs(values[i] - initial[i]) >
                1e-9 * Math.max(1, Math.abs(initial[i]))) {
                const unit = vars[i].unit ? " " + vars[i].unit : "";
                changes.push(vars[i].name + " = " +
                             Engine.formatSolveValue(values[i]) + unit);
            }
        }
        return {
            values: values,
            note: changes.length
                ? "initial values adjusted: " + changes.join(", ") : ""
        };
    }

    /* The explicit `y_i' = f_i` right-hand sides, by variable name. */
    static daeExplicit(lines, vars) {
        const explicit = {};
        for (let i = 0; i < lines.length; i++) {
            const at = lines[i].indexOf("=");
            if (at < 0)
                continue;
            const left = lines[i].slice(0, at).trim();
            for (let v = 0; v < vars.length; v++) {
                if (left === vars[v].name + "'" ||
                    left === vars[v].name + "\u2032")
                    explicit[vars[v].name] = lines[i].slice(at + 1).trim();
            }
        }
        return explicit;
    }

    /* The second total derivative of one algebraic constraint, as a residual
     * in the integrated system.  It uses the gradient and Hessian of the
     * constraint and the explicit `y_i' = f_i` equations for `y_i''`; a
     * variable without such an equation makes the reduction ambiguous. */
    static daeSecondResidual(line, vars, explicit, xUnit, eqUnit) {
        const names = vars.map((variable) => variable.name);
        return (x, values, previous, h) => {
            const at = (xx, vv) => Engine.daeConstraintResidual(
                line, vars, xx, vv, xUnit, eqUnit);
            const epsX = 1e-4 * Math.max(1, Math.abs(x));
            const base = at(x, values);
            const gx = (at(x + epsX, values) - at(x - epsX, values)) /
                       (2 * epsX);
            const gxx = (at(x + epsX, values) - 2 * base +
                         at(x - epsX, values)) / (epsX * epsX);

            const eps = [];
            const gy = [];
            for (let i = 0; i < vars.length; i++) {
                eps.push(1e-4 * Math.max(1, Math.abs(values[i])));
                const plus = values.slice();
                const minus = values.slice();
                plus[i] += eps[i];
                minus[i] -= eps[i];
                gy.push((at(x, plus) - at(x, minus)) / (2 * eps[i]));
            }

            const gxAt = (vv) => (at(x + epsX, vv) -
                                  at(x - epsX, vv)) / (2 * epsX);
            const gyAt = (vv) => {
                const out = [];
                for (let i = 0; i < vars.length; i++) {
                    const plus = vv.slice();
                    const minus = vv.slice();
                    plus[i] += eps[i];
                    minus[i] -= eps[i];
                    out.push((at(x, plus) - at(x, minus)) / (2 * eps[i]));
                }
                return out;
            };

            const gxy = [];
            const gyy = [];
            for (let i = 0; i < vars.length; i++) {
                gxy.push(0);
                gyy.push([]);
                for (let j = 0; j < vars.length; j++)
                    gyy[i].push(0);
            }
            for (let j = 0; j < vars.length; j++) {
                const plus = values.slice();
                const minus = values.slice();
                plus[j] += eps[j];
                minus[j] -= eps[j];
                gxy[j] = (gxAt(plus) - gxAt(minus)) / (2 * eps[j]);
                const up = gyAt(plus);
                const down = gyAt(minus);
                for (let i = 0; i < vars.length; i++)
                    gyy[i][j] = (up[i] - down[i]) / (2 * eps[j]);
            }

            /* The continuous first derivatives: an explicit `y_i' = f_i`
             * gives f_i at the trial state; an algebraic variable falls back
             * to the backward-Euler slope, but its second derivative is not
             * determined and is refused below. */
            const yp = [];
            for (let i = 0; i < vars.length; i++) {
                const rhs = Dictionary.Get(explicit, vars[i].name);
                yp.push(rhs ? Engine.expressionValue(rhs, names, values)
                            : (values[i] - previous[i]) / h);
            }

            const ypp = [];
            for (let i = 0; i < vars.length; i++) {
                if (Math.abs(gy[i]) <= 1e-9) {
                    ypp.push(0);
                    continue;
                }
                const rhs = Dictionary.Get(explicit, vars[i].name);
                if (!rhs)
                    throw new Error("the second differentiation needs an " +
                                    "explicit " + vars[i].name + "' = f equation");
                const f = (xx, vv) => Engine.expressionValue(rhs, names, vv);
                let value = (f(x + epsX, values) - f(x - epsX, values)) /
                            (2 * epsX);
                for (let j = 0; j < vars.length; j++) {
                    const plus = values.slice();
                    const minus = values.slice();
                    plus[j] += eps[j];
                    minus[j] -= eps[j];
                    const fy = (f(x, plus) - f(x, minus)) / (2 * eps[j]);
                    if (Math.abs(fy) > 1e-9 &&
                        !Dictionary.Get(explicit, vars[j].name))
                        throw new Error("the second differentiation needs an " +
                                        "explicit " + vars[j].name +
                                        "' = f equation");
                    value += fy * yp[j];
                }
                ypp.push(value);
            }

            let total = gxx;
            for (let i = 0; i < vars.length; i++) {
                total += 2 * gxy[i] * yp[i];
                total += gy[i] * ypp[i];
                for (let j = 0; j < vars.length; j++)
                    total += gyy[i][j] * yp[i] * yp[j];
            }
            return total;
        };
    }

    /* One differentiation of each algebraic constraint, as a residual    /* One differentiation of each algebraic constraint, as a residual
     * function in the integrated system.  The original constraints stay for
     * projection, so the state is put back on them after every step.  The
     * differentiated residual is evaluated numerically from the constraint,
     * which avoids Qalculate's own variable parsing of names like `y1`. */
    static daeReduce(lines, vars, x0, initial, xUnit, eqUnits, depth) {
        depth = depth === 2 ? 2 : 1;
        const algebraic = Engine.daeAlgebraicLines(lines, vars);
        if (!algebraic.length)
            return { lines: lines.slice(), units: eqUnits.slice(),
                     reduced: false };
        const algebraicVars = [];
        for (let i = 0; i < vars.length; i++)
            if (!Engine.daeIsDifferential(vars[i].name, lines))
                algebraicVars.push(i);
        if (algebraic.length !== algebraicVars.length) {
            throw new Error("index reduction needs one algebraic equation " +
                            "per algebraic variable (" + algebraic.length +
                            " equations, " + algebraicVars.length +
                            " variables)");
        }

        const integrated = [];
        const units = [];
        for (let i = 0; i < lines.length; i++) {
            if (algebraic.indexOf(i) < 0) {
                integrated.push(lines[i]);
                units.push(eqUnits[i]);
                continue;
            }
            const line = lines[i];
            const eqUnit = eqUnits[i];
            const derivativeUnit = xUnit
                ? Engine.normalizeUnit(eqUnit ? eqUnit + "/" + xUnit
                                              : "1/" + xUnit)
                : eqUnit;
            if (depth === 2) {
                const secondUnit = xUnit
                    ? Engine.normalizeUnit(eqUnit
                        ? eqUnit + "/" + xUnit + "/" + xUnit
                        : "1/" + xUnit + "/" + xUnit)
                    : eqUnit;
                const explicit = Engine.daeExplicit(lines, vars);
                const second = Engine.daeSecondResidual(
                    line, vars, explicit, xUnit, eqUnit);
                second(x0, initial, initial, 1);
                integrated.push({ residual: second, unit: secondUnit });
                units.push(secondUnit);
                continue;
            }
            integrated.push({
                residual: (x, values, previous, h) => {
                    const at = (xx, vv) => Engine.daeConstraintResidual(
                        line, vars, xx, vv, xUnit, eqUnit);
                    const epsX = 1e-6 * Math.max(1, Math.abs(x));
                    let total = (at(x + epsX, values) -
                                 at(x - epsX, values)) / (2 * epsX);
                    for (let v = 0; v < vars.length; v++) {
                        const eps = 1e-6 * Math.max(1, Math.abs(values[v]));
                        const plus = values.slice();
                        const minus = values.slice();
                        plus[v] += eps;
                        minus[v] -= eps;
                        const gy = (at(x, plus) - at(x, minus)) / (2 * eps);
                        total += gy * (values[v] - previous[v]) / h;
                    }
                    return total;
                },
                unit: derivativeUnit
            });
            units.push(derivativeUnit);
        }
        return { lines: integrated, units: units, reduced: true };
    }

    static daeStep(lines, vars, x, previous, h, xUnit, eqUnits) {
        let guess = previous.slice();
        for (let iteration = 0; iteration < 30; iteration++) {
            const residual = [];
            let largest = 0, scale = 1;
            for (let i = 0; i < lines.length; i++) {
                residual.push(Engine.daeResidualNumber(
                    lines[i], vars, x + h, guess, previous, h, xUnit,
                    eqUnits[i]));
                largest = Math.max(largest, Math.abs(residual[i]));
                scale = Math.max(scale, Math.abs(guess[i]));
            }
            if (largest <= 1e-7 * scale)
                return guess;

            const jacobian = [];
            for (let i = 0; i < lines.length; i++)
                jacobian.push([]);
            for (let c = 0; c < vars.length; c++) {
                const eps = 1e-6 * Math.max(1, Math.abs(guess[c]));
                const plus = guess.slice();
                const minus = guess.slice();
                plus[c] += eps;
                minus[c] -= eps;
                for (let i = 0; i < lines.length; i++) {
                    const up = Engine.daeResidualNumber(
                        lines[i], vars, x + h, plus, previous, h, xUnit,
                        eqUnits[i]);
                    const down = Engine.daeResidualNumber(
                        lines[i], vars, x + h, minus, previous, h, xUnit,
                        eqUnits[i]);
                    jacobian[i].push((up - down) / (2 * eps));
                }
            }

            const right = [];
            for (let i = 0; i < residual.length; i++)
                right.push(-residual[i]);
            const step = Engine.solveGaussian(jacobian, right);
            if (!step)
                throw new Error("the DAE is singular at x = " + x);

            let current = 0;
            for (let i = 0; i < residual.length; i++)
                current += residual[i] * residual[i];
            let accepted = false, alpha = 1;
            for (let attempt = 0; attempt < 12; attempt++) {
                const trial = [];
                for (let i = 0; i < guess.length; i++)
                    trial.push(guess[i] + alpha * step[i]);
                let score = 0;
                try {
                    for (let i = 0; i < lines.length; i++) {
                        const value = Engine.daeResidualNumber(
                            lines[i], vars, x + h, trial, previous, h, xUnit,
                            eqUnits[i]);
                        score += value * value;
                    }
                } catch (error) {
                    score = Infinity;
                }
                if (score <= current) {
                    guess = trial;
                    accepted = true;
                    break;
                }
                alpha /= 2;
            }
            if (!accepted)
                break;
        }
        throw new Error("the DAE did not converge at x = " + x);
    }

    /* Adaptive backward Euler for a DAE by step doubling. */
    static daeAdaptive(lines, eqUnits, projectLines, projectUnits, vars, x0,
                       x1, initial, steps, tolerance, xUnit, events, labels) {
        const span = Math.abs(x1 - x0);
        const direction = x1 > x0 ? 1 : -1;
        let x = x0;
        let state = initial.slice();
        let previous = null, previousH = 0;
        const xs = [x0];
        const points = vars.map((_, i) => [initial[i]]);
        let h = direction * span / steps;
        const maxAttempts = Math.min(10000, Math.max(1000, steps * 20));
        const minStep = span * 1e-14;
        let attempts = 0;
        let eventIndex = -1;
        const records = [], markers = [];
        const names = vars.map((variable) => variable.name);
        const units = vars.map((variable) => variable.unit);

        for (let e = 0; e < events.length; e++) {
            if (events[e].derivatives.length > 0)
                continue;
            if (events[e].action !== "record" &&
                Engine.odeEventValue(events[e].expression, names, x0, xUnit,
                                     state, units) === 0) {
                eventIndex = e;
                break;
            }
        }
        if (eventIndex >= 0) {
            return {
                state: state,
                series: points,
                endX: x0,
                eventIndex: eventIndex,
                records: records,
                markers: markers
            };
        }

        while (Math.abs(x1 - x) > span * 1e-13) {
            if (attempts++ >= maxAttempts)
                throw new Error("the DAE did not converge within " +
                                maxAttempts + " adaptive attempts");
            if (Math.abs(h) > Math.abs(x1 - x))
                h = x1 - x;
            if (Math.abs(h) < minStep)
                throw new Error("the DAE step became too small");

            let one = Engine.daeStep(lines, vars, x, state, h, xUnit,
                                     eqUnits);
            const half = Engine.daeStep(lines, vars, x, state, h / 2, xUnit,
                                        eqUnits);
            let two = Engine.daeStep(lines, vars, x + h / 2, half, h / 2,
                                     xUnit, eqUnits);
            one = Engine.daeProjectStep(projectLines, vars, x + h, one,
                                        xUnit, projectUnits);
            two = Engine.daeProjectStep(projectLines, vars, x + h, two,
                                        xUnit, projectUnits);
            let error = 0;
            for (let i = 0; i < state.length; i++) {
                const scale = tolerance * Math.max(1, Math.abs(state[i]),
                                                   Math.abs(two[i]));
                error = Math.max(error, Math.abs(two[i] - one[i]) / scale);
            }

            if (error <= 1) {
                const candidates = [];
                for (let e = 0; e < events.length; e++) {
                    if (events[e].derivatives.length > 0 && !previous)
                        continue;
                    const valueAt = events[e].derivatives.length > 0
                        ? (expression, atX, atState) => {
                            const prior = atX === x ? previous : state;
                            const step = atX === x ? previousH : atX - x;
                            const computed = Engine.daeEventDerivatives(
                                projectLines, vars, atX, atState, prior, step,
                                xUnit, projectUnits);
                            if (!computed.determined) {
                                const used = Engine.daeDerivativeUsed(
                                    expression, vars);
                                for (let u = 0; u < used.length; u++)
                                    if (!Engine.daeIsDifferential(
                                            used[u].name, projectLines))
                                        throw new Error(
                                            "the DAE event uses " +
                                            used[u].name + "', but the " +
                                            "algebraic constraints do not " +
                                            "determine it; index reduction " +
                                            "is needed");
                            }
                            return Engine.daeEventValue(
                                expression, vars, atX, atState, prior, step,
                                xUnit, computed.values);
                        }
                        : undefined;
                    const hit = Engine.odeEvent(
                        events[e].expression, events[e].direction, names,
                        units, xUnit,
                        (size) => Engine.daeProjectStep(
                            projectLines, vars, x + size,
                            Engine.daeStep(lines, vars, x, state, size,
                                           xUnit, eqUnits),
                            xUnit, projectUnits),
                        x, state, h, two, valueAt);
                    if (hit)
                        candidates.push({ index: e, hit: hit,
                                          distance: Math.abs(hit.x - x) });
                }
                const stop = Engine.odeApplyEvents(events, candidates, names,
                                                  units, xUnit, records,
                                                  markers, labels);
                if (stop) {
                    state = stop.hit.state;
                    x = stop.hit.x;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error("the DAE left the finite numbers");
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                    eventIndex = stop.index;
                    break;
                }

                previous = state.slice();
                previousH = h;
                state = two;
                x += h;
                for (let i = 0; i < state.length; i++) {
                    if (!Engine.finite(state[i]))
                        throw new Error("the DAE left the finite numbers");
                    points[i].push(state[i]);
                }
                xs.push(x);
                if (error === 0)
                    h *= 5;
                else
                    h *= Math.min(5, Math.max(0.2,
                                             0.9 * Math.pow(error, -0.5)));
                if (Math.abs(h) > span)
                    h = direction * span;
            } else {
                h *= Math.max(0.1, 0.9 * Math.pow(error, -0.5));
            }
        }

        return {
            state: state,
            series: Engine.odeResample(points, xs, x0, x, steps),
            endX: x,
            eventIndex: eventIndex,
            records: records,
            markers: markers
        };
    }

    static evaluateDae(region) {
        const lines = Engine.odeLines(
            typeof region.expression === "string" ? region.expression.trim() : "");
        if (!lines.length)
            throw new Error("the DAE needs an equation");

        const start = Engine.odeUserConstant(region.x0, "the DAE x0");
        const finish = Engine.odeUserConstant(region.x1, "the DAE x1");
        let x0 = start.value, x1 = finish.value;
        const xUnit = start.unit;
        if (start.unit !== finish.unit) {
            if (!start.unit || !finish.unit)
                throw new Error("the DAE needs x0 and x1 in the same unit");
            const converted = Engine.odeConvert(
                finish.value + " " + finish.unit, start.unit);
            if (!converted)
                throw new Error("the DAE needs x0 and x1 in the same unit");
            x1 = converted.value;
        }
        let steps = Math.floor(Number(region.steps));
        if (!Engine.finite(x0) || !Engine.finite(x1))
            throw new Error("the DAE needs finite x0 and x1");
        if (!Engine.finite(steps) || steps < 2)
            steps = 2;
        if (steps > 10000)
            steps = 10000;
        if (x0 === x1)
            throw new Error("the DAE needs x1 different from x0");

        const values = String(region.y0 === undefined ? "" : region.y0)
            .split(",").map((value) => value.trim());
        if (values.length !== lines.length)
            throw new Error("a DAE needs one initial value per equation");
        const vars = [];
        let initial = [];
        for (let i = 0; i < values.length; i++) {
            const value = Engine.odeStateConstant(values[i], "the DAE y0");
            vars.push({ name: "y" + (i + 1), unit: value.unit });
            initial.push(value.value);
        }

        const eqUnits = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const equal = typeof line === "string" ? line.indexOf("=") : -1;
            const compiled = equal >= 0
                ? Engine.compiledDae("(" + line.slice(0, equal) + ") - (" + line.slice(equal + 1) + ")",
                                     vars, xUnit)
                : null;
            const known = compiled ? Engine.dimsUnit(compiled.dims) : null;
            eqUnits.push(known !== null ? known
                         : Engine.daeResidualQuantity(line, vars, x0, initial, initial, 1,
                                                      xUnit).unit);
        }
        const consistent = Engine.daeInitialValues(lines, vars, x0, initial,
                                                   xUnit, eqUnits);
        initial = consistent.values;
        region.initialNote = consistent.note;
        const names = vars.map((variable) => variable.name);
        const events = Engine.daeCheckEvents(
            Engine.odeEvents(
                typeof region.event === "string" ? region.event.trim() : ""),
            lines, vars);
        const labels = names.slice();

        let integrated = lines;
        let integratedUnits = eqUnits;
        let reduced = false;
        let depth = 0;
        if (region.reduce === true || region.reduce === "once")
            depth = 1;
        else if (region.reduce === "twice")
            depth = 2;
        if (depth > 0) {
            const result = Engine.daeReduce(lines, vars, x0, initial, xUnit,
                                            eqUnits, depth);
            integrated = result.lines;
            integratedUnits = result.units;
            reduced = result.reduced;
        }

        const toleranceText = typeof region.tolerance === "string"
                            ? region.tolerance.trim() : "";
        let tolerance = 0;
        if (toleranceText) {
            tolerance = Number(toleranceText);
            if (!Engine.finite(tolerance) || tolerance <= 0)
                throw new Error("the DAE tolerance must be a positive number");
        }

        let series, state;
        let eventIndex = -1;
        let endX = x1;
        let records = [];
        let markers = [];
        if (tolerance) {
            const adaptive = Engine.daeAdaptive(
                integrated, integratedUnits, lines, eqUnits, vars, x0, x1,
                initial, steps, tolerance, xUnit, events, labels);
            state = adaptive.state;
            series = adaptive.series;
            eventIndex = adaptive.eventIndex;
            endX = adaptive.endX;
            records = adaptive.records;
            markers = adaptive.markers;
        } else {
            series = vars.map((_, i) => [initial[i]]);
            state = initial.slice();
            let x = x0;
            const h = (x1 - x0) / steps;
            let previous = null, previousH = 0;
            eventIndex = -1;
            records = [];
            markers = [];

            for (let e = 0; e < events.length; e++) {
                if (events[e].derivatives.length > 0)
                    continue;
                if (events[e].action !== "record" &&
                    Engine.odeEventValue(events[e].expression, names, x, xUnit,
                                         state, vars.map((v) => v.unit)) === 0) {
                    eventIndex = e;
                    endX = x;
                    break;
                }
            }
            if (eventIndex < 0) {
                for (let step = 0; step < steps; step++) {
                    let next = Engine.daeStep(integrated, vars, x, state, h,
                                              xUnit, integratedUnits);
                    next = Engine.daeProjectStep(lines, vars, x + h, next,
                                                 xUnit, eqUnits);
                    const candidates = [];
                    const units = vars.map((v) => v.unit);
                    for (let e = 0; e < events.length; e++) {
                        if (events[e].derivatives.length > 0 && !previous)
                            continue;
                        const valueAt = events[e].derivatives.length > 0
                            ? (expression, atX, atState) => {
                                const prior = atX === x ? previous : state;
                                const step = atX === x ? previousH : atX - x;
                                const computed = Engine.daeEventDerivatives(
                                    lines, vars, atX, atState, prior, step,
                                    xUnit, eqUnits);
                                if (!computed.determined) {
                                    const used = Engine.daeDerivativeUsed(
                                        expression, vars);
                                    for (let u = 0; u < used.length; u++)
                                        if (!Engine.daeIsDifferential(
                                                used[u].name, lines))
                                            throw new Error(
                                                "the DAE event uses " +
                                                used[u].name + "', but the " +
                                                "algebraic constraints do " +
                                                "not determine it; index " +
                                                "reduction is needed");
                                }
                                return Engine.daeEventValue(
                                    expression, vars, atX, atState, prior,
                                    step, xUnit, computed.values);
                            }
                            : undefined;
                        const hit = Engine.odeEvent(
                            events[e].expression, events[e].direction, names,
                            units, xUnit,
                            (size) => Engine.daeProjectStep(
                                lines, vars, x + size,
                                Engine.daeStep(integrated, vars, x, state,
                                               size, xUnit, integratedUnits),
                                xUnit, eqUnits),
                            x, state, h, next, valueAt);
                        if (hit)
                            candidates.push({ index: e, hit: hit,
                                              distance: Math.abs(hit.x - x) });
                    }
                    const stop = Engine.odeApplyEvents(
                        events, candidates, names, units, xUnit, records,
                        markers, labels);
                    if (stop) {
                        state = stop.hit.state;
                        x = stop.hit.x;
                        for (let i = 0; i < state.length; i++) {
                            if (!Engine.finite(state[i]))
                                throw new Error("the DAE left the finite numbers");
                            series[i].push(state[i]);
                        }
                        eventIndex = stop.index;
                        endX = x;
                        break;
                    }
                    previous = state.slice();
                    previousH = h;
                    state = next;
                    x += h;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error("the DAE left the finite numbers");
                        series[i].push(state[i]);
                    }
                }
            }
        }

        const units = vars.map((variable) => variable.unit);
        region.xmin = x0;
        region.xmax = endX;
        region.xUnit = xUnit;
        region.units = units;
        region.labels = names.slice();
        region.legend = names.map((name, i) =>
            units[i] ? name + " [" + units[i] + "]" : name);
        region.names = names;
        region.series = series;
        region.samples = series[0];
        region.records = records;
        region.markers = markers;
        region.eventHit = eventIndex >= 0;
        region.eventIndex = eventIndex;
        region.reduced = reduced;
        region.reduceDepth = depth;

        const atX = endX;
        const at = Engine.formatSolveValue(atX) + (xUnit ? " " + xUnit : "");
        const parts = [];
        for (let i = 0; i < names.length; i++) {
            const unit = units[i] ? " " + units[i] : "";
            parts.push(names[i] + "(" + at + ") = " +
                       Engine.formatSolveValue(state[i]) + unit);
        }
        return parts.join(", ") + Engine.odeEventLabel(events, eventIndex);
    }

    /* y' = f(x,y), fourth-order Runge-Kutta, or an adaptive Dormand-Prince
     * 5(4) when `tolerance` is set.  x and the states may carry units: an
     * implicit right-hand side is read per x unit, an explicit one must be in
     * the state's unit or state/x. */
    /* An ODE region, or one whose x1 is two ends `a, b` around x0
     * (y(0) = 2 on [−1, 1]): run from x0 to each end, its steps shared in
     * proportion, and the two runs joined into one curve from a to b. */
    static evaluateOde(region) {
        const ends = region.dae === true || typeof region.x1 !== "string"
                   ? [] : region.x1.split(",").map((part) => part.trim());
        if (ends.length !== 2)
            return Engine.evaluateOdeFrom(region);
        const x0 = Engine.odeUserConstant(region.x0, "the ODE x0").value;
        const a = Engine.odeUserConstant(ends[0], "the ODE x1").value;
        const b = Engine.odeUserConstant(ends[1], "the ODE x1").value;
        if (!(a < x0 && x0 < b))
            throw new Error("two ends of the ODE go one each side of x0: x1 = a, b with a < x0 < b");
        let steps = Math.floor(Number(region.steps));
        if (!Engine.finite(steps) || steps < 4)
            steps = 4;
        const leftSteps = Math.max(2, Math.round(steps * (x0 - a) / (b - a)));
        const left = { ...region, x1: ends[0], steps: String(leftSteps) };
        const right = { ...region, x1: ends[1], steps: String(Math.max(2, steps - leftSteps)) };
        const leftText = Engine.evaluateOdeFrom(left);
        const rightText = Engine.evaluateOdeFrom(right);
        if (left.eventHit || right.eventHit)
            throw new Error("a stop event ends one run: give the ODE one end in x1");
        for (const key of ["xUnit", "order", "labels", "units", "legend", "names", "eventHit", "eventIndex"])
            region[key] = right[key];
        region.xmin = a;
        region.xmax = b;
        region.records = left.records.concat(right.records);
        region.markers = left.markers.concat(right.markers);
        region.series = right.series.map((points, i) =>
            left.series[i].slice().reverse().concat(points.slice(1)));
        region.samples = region.series[0];
        return leftText + "; " + rightText;
    }

    static evaluateOdeFrom(region) {
        if (region.dae === true)
            return Engine.evaluateDae(region);
        let expressions = Engine.odeLines(
            typeof region.expression === "string" ? region.expression.trim() : "");
        if (!expressions.length)
            throw new Error("the ODE needs a right-hand side");
        let order = Math.floor(Number(region.order));
        if (!Engine.finite(order) || order < 1)
            order = 1;
        if (order > 6)
            order = 6;


        const start = Engine.odeUserConstant(region.x0, "the ODE x0");
        const finish = Engine.odeUserConstant(region.x1, "the ODE x1");
        let x0 = start.value;
        let x1 = finish.value;
        const xUnit = start.unit;
        if (start.unit !== finish.unit) {
            if (!start.unit || !finish.unit)
                throw new Error("the ODE needs x0 and x1 in the same unit");
            const converted = Engine.odeConvert(
                finish.value + " " + finish.unit, start.unit);
            if (!converted)
                throw new Error("the ODE needs x0 and x1 in the same unit");
            x1 = converted.value;
        }
        let steps = Math.floor(Number(region.steps));
        if (!Engine.finite(x0) || !Engine.finite(x1))
            throw new Error("the ODE needs finite x0 and x1");
        if (!Engine.finite(steps) || steps < 2)
            steps = 2;
        if (steps > 10000)
            steps = 10000;
        if (x1 === x0)
            throw new Error("the ODE needs x1 different from x0");

        const stiff = region.stiff === true;
        const toleranceText = typeof region.tolerance === "string"
                            ? region.tolerance.trim() : "";
        let tolerance = 0;
        if (toleranceText) {
            tolerance = Number(toleranceText);
            if (!Engine.finite(tolerance) || tolerance <= 0)
                throw new Error("the ODE tolerance must be a positive number");
        }
        const events = Engine.odeEvents(
            typeof region.event === "string" ? region.event.trim() : "");

        const names = [];
        const initial = [];
        const units = [];
        let labels;
        if (order > 1) {
            const count = expressions.length;
            const yValues = String(region.y0 === undefined ? "" : region.y0)
                .split(",").map((item) => item.trim());
            if (yValues.length !== count)
                throw new Error("an order-" + order +
                                " ODE needs one initial value per equation");
            const dValues = String(region.dy0 === undefined ? "" : region.dy0)
                .split(",").map((item) => item.trim());
            if (dValues.length !== count * (order - 1))
                throw new Error("an order-" + order + " ODE needs " +
                                (count * (order - 1)) + " initial derivatives");

            names.length = 0;
            labels = [];
            initial.length = 0;
            units.length = 0;
            for (let i = 0; i < count; i++) {
                const base = count === 1 ? "y" : "y" + (i + 1);
                const value = Engine.odeStateConstant(yValues[i], "the ODE y0");
                names.push(base);
                labels.push(base);
                initial.push(value.value);
                units.push(value.unit);
                for (let k = 1; k < order; k++) {
                    const derivative = Engine.odeStateConstant(
                        dValues[(k - 1) * count + i], "the ODE derivative " + k);
                    names.push("v" + (i + 1) + "_" + k);
                    labels.push(base + "'".repeat(k));
                    initial.push(derivative.value);
                    units.push(derivative.unit);
                }
            }

            const reduced = [];
            for (let i = 0; i < count; i++) {
                const base = count === 1 ? "y" : "y" + (i + 1);
                reduced.push("v" + (i + 1) + "_1");
                for (let k = 1; k < order - 1; k++)
                    reduced.push("v" + (i + 1) + "_" + (k + 1));
                let rhs = expressions[i];
                for (let k = order - 1; k >= 1; k--)
                    rhs = Engine.derivativeState(
                        rhs, base + "'".repeat(k - 1), "v" + (i + 1) + "_" + k);
                reduced.push(rhs);
            }
            expressions = reduced;

            for (let e = 0; e < events.length; e++) {
                let event = events[e].expression;
                for (let i = 0; i < count; i++) {
                    const base = count === 1 ? "y" : "y" + (i + 1);
                    for (let k = order - 1; k >= 1; k--)
                        event = Engine.derivativeState(
                            event, base + "'".repeat(k - 1),
                            "v" + (i + 1) + "_" + k);
                }
                events[e].expression = event;
            }
        } else if (expressions.length === 1) {
            const value = Engine.odeStateConstant(region.y0, "the ODE y0");
            names.push("y");
            labels = ["y"];
            initial.push(value.value);
            units.push(value.unit);
        } else {
            const values = String(region.y0 === undefined ? "" : region.y0)
                .split(",").map((value) => value.trim());
            if (values.length !== expressions.length)
                throw new Error("an ODE system needs one initial value per equation");
            for (let i = 0; i < expressions.length; i++) {
                const value = Engine.odeStateConstant(values[i], "the ODE y0");
                names.push("y" + (i + 1));
                initial.push(value.value);
                units.push(value.unit);
            }
            labels = names.slice();
        }
        for (let i = 0; i < initial.length; i++)
            if (!Engine.finite(initial[i]))
                throw new Error("the ODE needs finite initial values");

        let state;
        let series;
        let endX = x1;
        let eventIndex = -1;
        let records = [];
        let markers = [];
        if (tolerance) {
            const adaptive = stiff
                ? Engine.odeImplicitAdaptive(expressions, names, x0, x1,
                                             initial, steps, tolerance, events,
                                             units, xUnit, labels)
                : Engine.odeAdaptive(expressions, names, x0, x1,
                                     initial, steps, tolerance, events,
                                     units, xUnit, labels);
            state = adaptive.state;
            series = adaptive.series;
            endX = adaptive.endX;
            eventIndex = adaptive.eventIndex;
            endX = adaptive.endX;
            records = adaptive.records;
            markers = adaptive.markers;
        } else {
            const h = (x1 - x0) / steps;
            let x = x0;
            state = initial.slice();
            const points = names.map((_, i) => [initial[i]]);
            const xs = [x0];
            const stepAt = stiff
                ? (at, values, size) => Engine.odeImplicitStep(
                      expressions, names, at, values, size, units, xUnit)
                : (at, values, size) => Engine.odeRk4(
                      expressions, names, at, values, size, units, xUnit);

            for (let e = 0; e < events.length; e++) {
                if (events[e].action !== "record" &&
                    Engine.odeEventValue(events[e].expression, names, x, xUnit,
                                         state, units) === 0) {
                    eventIndex = e;
                    endX = x;
                    break;
                }
            }

            if (eventIndex < 0) {
                for (let step = 0; step < steps; step++) {
                    const next = stepAt(x, state, h);
                    const candidates = [];
                    for (let e = 0; e < events.length; e++) {
                        const hit = Engine.odeEvent(
                            events[e].expression, events[e].direction, names,
                            units, xUnit,
                            (size) => stepAt(x, state, size),
                            x, state, h, next);
                        if (hit)
                            candidates.push({ index: e, hit: hit,
                                              distance: Math.abs(hit.x - x) });
                    }
                    const stop = Engine.odeApplyEvents(events, candidates,
                                                      names, units, xUnit,
                                                      records, markers, labels);
                    if (stop) {
                        state = stop.hit.state;
                        x = stop.hit.x;
                        for (let i = 0; i < state.length; i++) {
                            if (!Engine.finite(state[i]))
                                throw new Error("the ODE left the finite numbers");
                            points[i].push(state[i]);
                        }
                        xs.push(x);
                        endX = x;
                        eventIndex = stop.index;
                        endX = x;
                        break;
                    }

                    state = next;
                    x += h;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error("the ODE left the finite numbers");
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                }
            }

            if (eventIndex >= 0 && points[0].length > 1)
                series = Engine.odeResample(points, xs, x0, endX, steps);
            else
                series = points;
        }

        const eventHit = eventIndex >= 0;
        region.xmin = x0;
        region.xmax = endX;
        region.xUnit = xUnit;
        region.order = order;
        region.labels = labels;
        region.units = units;
        region.legend = labels.map((name, i) =>
            units[i] ? name + " [" + units[i] + "]" : name);
        region.eventHit = eventHit;
        region.eventIndex = eventIndex;
        region.records = records;
        region.markers = markers;
        region.names = names;
        region.series = series;
        region.samples = series[0];

        const at = eventHit ? endX : x1;
        const atText = Engine.formatSolveValue(at) +
                       (xUnit ? " " + xUnit : "");
        const parts = [];
        for (let i = 0; i < names.length; i++) {
            const unit = units[i] ? " " + units[i] : "";
            parts.push(labels[i] + "(" + atText + ") = " +
                       Engine.formatSolveValue(state[i]) + unit);
        }
        return parts.join(", ") + Engine.odeEventLabel(events, eventIndex);
    }

    /* Definitions are evaluated in dependency order, then expressions in
     * document order.  A paper can therefore use a value defined below it,
     * while a cycle is reported instead of guessed. */
    /* The computed fields of a region, and only those: a cache restores what
     * the evaluator wrote, never an input. */
    static cacheFields(type) {
        if (type === "math")
            return ["result", "error", "definition", "name", "latex",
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
        if (region.type === "plot3d") {
            const parts = [];
            for (const s of region.surfaces || [])
                parts.push(s.equation || "");
            for (const q of region.points || [])
                parts.push(q.at || "");
            for (const q of region.paths || [])
                parts.push(q.at || "");
            if (region.levels) {
                parts.push(region.levels.values || "",
                           region.levels.gradient || "");
            }
            if (region.curve)
                parts.push(region.curve.from || "", region.curve.to || "");
            return Engine.namesIn(parts.join("\n"));
        }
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
        return parts.join("\n");
    }

    /* Every definition's name and body, sorted: a change here can affect any
     * expression, solve or ODE, so it invalidates all of them. */    /* Every definition's name and body, sorted: a change here can affect any
     * expression, solve or ODE, so it invalidates all of them. */
    static definitionKey(document) {
        const parts = [];
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "math" || region.evaluate === false)
                continue;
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

    /* What the pass knows before it evaluates anything, and asks nothing of
     * Qalculate for: the precision, the definitions and their graph, the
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
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "math" || region.evaluate === false)
                continue;
            let definition = null;
            try {
                definition = Engine.definition(region.source || "");
            } catch (error) {
                continue;
            }
            if (!definition)
                continue;
            const key = Engine.baseName(definition.name);
            const record = {
                region: region,
                definition: definition,
                key: key,
                parameters: Engine.parameters(definition.name),
                dependencies: []
            };
            for (let d = 0; d < definitions.length; d++) {
                if (definitions[d].key === key) {
                    record.duplicate = true;
                    break;
                }
            }
            definitions.push(record);
            definitionRegions.push(region);
            if (!Dictionary.Get(byName, key))
                byName[key] = record;
        }
        /* what the paper names, which a calculus call keeps as it is, and
         * the functions it defines as vectors, which grad, div, … and diff
         * write out */
        this.defined = new Set(definitions.map((d) => d.key));
        /* the paper's values for Numeric: a name defined once, without
         * parameters, by its source (a function is in Compiled.functions) */
        this.names = new Map();
        for (const d of definitions)
            if (!d.duplicate && !d.parameters.length)
                this.names.set(d.key, Engine.workedSource(d));
        this.vectors = new Map();
        for (const d of definitions) {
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
         * surface z = f(x, y) without asking Qalculate at every point */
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
                if (name === record.key || record.parameters.indexOf(name) >= 0)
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
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type !== "math" || region.evaluate === false)
                continue;
            let definition = null;
            try {
                definition = Engine.definition(region.source || "");
            } catch (error) {
                continue;
            }
            if (!definition)
                continue;
            const key = Engine.baseName(definition.name);
            if (first.has(key)) {
                out.push({ region: region, index: i, name: key,
                           first: first.get(key) });
            } else {
                first.set(key, { region: region, index: i });
            }
        }
        return out;
    }

    /* `options.reset: false` leaves `Qalculate.Reset` to the caller (the
     * window resets before a worker evaluates: the reset builds a calculator,
     * and its constructor sets the process's locale); `options.scenes: false`
     * leaves the 3D plots alone, for `buildScenes` where the scene can live. */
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
        Engine.qalculateRegions = 0;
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

        try {
            if (options.reset !== false)
                Engine.resetCalculator();
        } catch (error) {
            for (let i = 0; i < document.regions.length; i++) {
                const region = document.regions[i];
                if (region.type !== "math" && region.type !== "solve" &&
                    region.type !== "ode" && region.type !== "plot3d")
                    continue;
                Engine.resetRegion(region, region.type);
                region.error = Engine.message(error);
                region.cache = null;
            }
            return document;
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
                    pending[i].region.error = "circular definition: " +
                        pending[i].definition.name;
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
                /* a definition with calculus, worked out once by GiAC */
                this.workOut(record);
                /* the paper's own answer -- Numeric's value, GiAC's worked
                 * calculus -- and Qalculate a mirror of it, for what is
                 * still its own; Qalculate answers only what neither reads */
                let answer = this.ownDefinition(record);
                /* without the calculator, a definition the paper reads but
                 * cannot evaluate (p := x^2 + 1) is its formula: a region
                 * that uses it says what it cannot do */
                if (!answer && !Engine.hasCalculator)
                    answer = { Text: "", Latex: "", Approximate: false, Definition: true,
                               Name: record.definition.name, Empty: false, Warning: "" };
                if (answer)
                    Engine.ownDefinitions = (Engine.ownDefinitions || 0) + 1;
                const mirrored = this.mirrorDefinition(record, !answer);
                if (!answer)
                    answer = mirrored;
                region.result      = answer.Text;
                region.latex       = answer.Latex || "";
                region.definition  = true;
                region.name        = answer.Name;
                region.approximate = answer.Approximate;
                region.warning     = answer.Warning || "";
                /* what the calculator defined, Numeric may know is wrong:
                 * x := 2 m + 3 is a sum of different dimensions */
                if (!record.parameters.length && !record.duplicate) {
                    Engine.paperValue(record.key);
                    if (Engine.paperErrors && Engine.paperErrors.has(record.key))
                        region.error = Engine.paperErrors.get(record.key);
                }
            } catch (error) {
                region.error = Engine.message(error);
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
                    const known = Engine.paperValue(name);
                    if (known && known.dims.every((d) => d === 0))
                        return known.value;
                    const answer = Engine.calculator(name);
                    if (answer.Error)
                        throw new Error("the solve block does not know " + name);
                    const value = Number(Engine.asciiMinus(answer.Text));
                    if (!Engine.finite(value))
                        throw new Error("the solve block needs scalar numbers, not " + name);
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
                    region.residual = Engine.solveResidual(
                        region.equations || "", region.variables || "",
                        region.result);
                    region.diagnostics = Engine.solveDiagnostics(info);
                    if (!region.diagnostics)
                        region.diagnostics = Engine.nonlinearDiagnostics(
                            region.equations || "", region.variables || "",
                            region.result, region.weights || "");
                    const iterations = Engine.solveIterations(info);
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
                odes[i].result = Engine.evaluateOde(odes[i]);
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
                region.approximate = answer.Approximate;
                region.warning     = answer.Warning || "";
                region.formatted   = answer.Formatted === true;
                region.resultTree  = answer.Tree || null;
            } catch (error) {
                region.error = Engine.message(error);
                region.resultTree = null;
            }
            region.cache = Engine.makeCache(
                region, "math", hasDuplicates ? globalKey
                                              : Engine.dependencyKey(region,
                                                                     byName));
        }
        Engine.warnHiddenUnits(math, this.defined);
        return document;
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
     * the paper's functions by source, as `Plane.request` sends them.  The
     * worker has Qalculate, so the constants are asked of the calculator
     * the pass left the definitions in. */
    static sceneRequest(region) {
        const functions = [];
        Compiled.functions.forEach((f, key) => {
            if (f.source)
                functions.push({ key: key, params: f.params, source: f.source });
        });
        return Engine.plainOut({
            region: Document.regionData(region),
            functions: functions
        });
    }

    /* ------------------------------------------------------ in a worker */

    /* What a worker is sent to evaluate the paper as the window would: the
     * paper as it is saved, and each region's cache, so a region whose inputs
     * and definitions did not change is reused there too.  A 3D plot's cache
     * holds its scene and stays home (`buildScenes`).  Plain data. */
    static passMessage(document) {
        return Engine.plainOut({
            /* a worker has no Runtime.LibraryPath to find GiAC's server */
            giacServer: typeof GiacFlow !== "undefined" ? GiacFlow.Server : "",
            document: document.toJSON(),
            caches: document.regions.map((region) =>
                region.type === "plot3d" || !region.cache ? null : region.cache)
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

    /* Whether the calculator (the optional qalculate library) is there. */
    static get hasCalculator() {
        return typeof Qalculate !== "undefined" && Qalculate.Available;
    }

    /* Why a formula has no answer without the calculator: a function the
     * paper has not got yet (Special's skeletons, Qalculate's own), or
     * what the paper's evaluators said. */
    static withoutCalculator(expression) {
        let ast = null;
        try {
            ast = MathAst.parse(expression);
        } catch (error) {
            return "the formula cannot be read";
        }
        const missing = [];
        Symbolic.walk(ast, (n) => {
            if (n.type === "call" && Special.pendingNames.indexOf(n.name) >= 0 &&
                missing.indexOf(n.name) < 0)
                missing.push(n.name);
        });
        if (missing.length)
            return missing.join(", ") + (missing.length === 1 ? " is" : " are") +
                   " not the paper's yet (it needs the calculator, the qalculate library)";
        /* a call to a name no table has: a misspelt function */
        const known = (name) => Catalog.functions.some((f) => f.name === name) ||
            Compiled.functions.has(name) || Symbolic.operations.has(name) ||
            Numeric.knows(name) || ["align", "cases", "if"].indexOf(name) >= 0;
        const unknown = [];
        Symbolic.walk(ast, (n) => {
            if (n.type === "call" && !known(n.name) && unknown.indexOf(n.name) < 0)
                unknown.push(n.name);
        });
        if (unknown.length)
            return unknown.join(", ") + (unknown.length === 1 ? " is not a function" :
                                         " are not functions") + " the paper knows";
        const why = typeof Symbolic !== "undefined" && Symbolic.why ? Symbolic.why : "";
        return (why || "the paper does not work this out") +
               " (the calculator, the qalculate library, is not installed)";
    }

    /* A definition's answer without Qalculate, or null when it is not the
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
        const rhs = Engine.workedSource(record);
        if (Engine.calculusPattern.IsMatch(rhs) || OdeSolve.read(rhs) ||
            Engine.hasAlignSource(rhs))
            return null;
        const source = Engine.casesToIfSource(rhs);
        if (!source)
            throw new Error("a function defined with cases needs a final else row, such as `; 0])`");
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
                                               format: format });
            return own(r.text, r.approximate, !!format);
        } catch (error) {
            if (final(error))
                throw new Error(error.message);
            return null;
        }
    }

    /* The definition in Qalculate's table, for a region, a solve or a scene
     * that is still Qalculate's: its answer, or null when the paper has its
     * own (`needed` false) and Qalculate could not take it. */
    mirrorDefinition(record, needed) {
        const region = record.region;
        if (!needed && (typeof Qalculate === "undefined" || !Qalculate.Available))
            return null;
        /* the calculus GiAC worked out goes in worked: Qalculate need not
         * work it out again */
        const source = region.worked && region.worked.from === record.definition.rhs
                     ? record.definition.name + " := " + region.worked.text : region.source;
        try {
            return this.evaluate(source, { format: region.format || null });
        } catch (error) {
            if (needed)
                throw error;
            return null;
        }
    }

    /* A worker's half (`EvalTask`): the pass with no reset -- the window did
     * it -- and no scenes, answered as each region's computed fields and its
     * new cache, by index. */
    static workPass(message) {
        const msg = Engine.plainIn(message);
        if (typeof GiacFlow !== "undefined")
            GiacFlow.Use(msg.giacServer || "");
        const document = Document.parse(msg.document);
        if (document.regions.length !== msg.caches.length)
            throw new Error("the paper did not reach the worker whole");
        document.regions.forEach((region, i) => {
            if (msg.caches[i])
                region.cache = msg.caches[i];
        });
        new Engine().evaluateDocument(document, { reset: false, scenes: false });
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
            reused: Engine.reused
        });
    }

    /* What a worker writes into a region and the window copies back: the
     * cached fields, and an ODE's reduction, which no cache restores. */
    static workerFields(type) {
        if (type === "plot3d")
            return [];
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
     * expression's own names are Qalculate's; only `x` is substituted, with a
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
     * pass forgets it all, because Qalculate's table and the compiled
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
    sample(expression, xmin, xmax, count, variable) {
        /* While a worker evaluates, the calculator is half way through its
         * definitions: a sample the last pass did not keep waits for this
         * one (`Engine.passing`), and is not remembered. */
        const key = ["sample", expression, xmin, xmax, count, variable];
        if ((Engine.passing || Engine.sceneTasks > 0) && !Engine.remembers(key))
            throw new Error("Calculating…");
        return Engine.remember(
            key,
            () => this.sampleNow(expression, xmin, xmax, count, variable));
    }

    sampleNow(expression, xmin, xmax, count, variable) {
        if (!Engine.finite(xmin) || !Engine.finite(xmax))
            throw new Error("the plot needs a finite range");
        if (xmax === xmin)
            xmax = xmin + 1;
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
         * plot is redrawn on every zoom and click, and Qalculate per point
         * was the cost.  What Compiled does not read Numeric may (a unit that
         * cancels, a factorial, %); a function neither has keeps the
         * calculator path below. */
        let compiled = null;
        try {
            const source = name === "x" || Engine.namesIn(expression).indexOf("x") >= 0
                         ? expression
                         : Engine.substitute(expression, { [name]: "x" }, "");
            compiled = Compiled.of(source) || Numeric.plotClosure(expression, [name]);
        } catch (error) {
            compiled = null;
        }
        if (compiled) {
            for (let i = 0; i < count; i++) {
                const x = xmin + (xmax - xmin) * i / (count - 1);
                const value = compiled(x, 0, 0);
                answers.push(Engine.finite(value) ? value : null);
            }
            return answers;
        }

        if (!Engine.hasCalculator) {
            for (let i = 0; i < count; i++)
                answers.push(null);
            return answers;
        }
        for (let i = 0; i < count; i++) {
            const x = xmin + (xmax - xmin) * i / (count - 1);
            const variables = {};
            variables[name] = String(x);
            const source = Engine.substitute(expression, variables, "");

            try {
                const result = Qalculate.Eval(source, {
                    Format: "text",
                    Timeout: 200,
                    Precision: 10
                });
                if (result.Error) {
                    answers.push(null);
                    continue;
                }
                const value = Engine.sampleValue(result.Text);
                answers.push(Engine.finite(value) ? value : null);
            } catch (error) {
                answers.push(null);
            }
        }
        return answers;
    }
}

/* `Engine.remember`'s table and how many entries it keeps. */
Engine.remembered = new Map();
Engine.rememberLimit = 512;
/* Counts the passes: an answer computed for an earlier one is stale. */
Engine.pass = 0;
/* True in the window while a worker evaluates the paper: Qalculate is the
 * worker's until the answer is applied. */
Engine.passing = false;
/* How many 3D scenes a worker is building: the settings preview and the unit
 * dialog wait for Qalculate while they run. */
Engine.sceneTasks = 0;

/* A formula whose calculus Engine.calculusSource rewrites. */
Engine.complexLog = new Regex(/i ⋅ ln\(|i\*ln\(|i ln\(/);
/* The Numeric errors that are the region's; any other kind (a function or
 * a name it lacks, a complex value) is Qalculate's to answer. */
Engine.numericErrors = ["division", "mismatch", "affine", "conversion"];
Engine.symbolPrefix = "papersym";
Engine.symbolLetters = new Set(["a", "b", "d", "h", "l", "o", "t", "u",
                                "B", "D", "P", "R", "U",
                                "α", "γ", "δ", "θ", "ρ", "σ", "τ", "φ",
                                "Π", "Σ"]);
Engine.symbolLetter = new Regex(/(^|[^A-Za-z0-9_\\])[abdhlotuBDPRUαγδθρστφΠΣ]($|[^A-Za-z0-9_(])/);
Engine.keptSymbol = new Regex(/["']?papersym([A-Za-z\u0370-\u03ff])["']?/);
Engine.calculusCalls = new Set(["limit", "diff", "integrate", "sum", "product",
                                "grad", "div", "curl", "jacobian", "hessian",
                                "laplacian", "taylor"]);
Engine.spacedDigits = new Regex(/[0-9] +[0-9]/);
Engine.numberBefore = new Regex(/(?:^|[^A-Za-z0-9_.])([0-9]+(?:\.[0-9]+)?)$/);
Engine.numberAfter = new Regex(/^ +([0-9]+(?:\.[0-9]+)?)/);
Engine.constants = { "ℊ": "9.80665 m/s^2" };
Engine.oddUnit = new Regex(/(^|[^A-Za-z])[a-zA-Zμµ]?(Gy|Sv|kat)([^A-Za-z]|$)|Hz[²³]/);
Engine.asksUnit = new Regex(/(^|[^A-Za-z])to([^A-Za-z]|$)/);
Engine.divisionByZero = new Regex(/[∕\/] ?0(?![0-9.,])/);
Engine.angleUnit = new Regex(/(^|[^A-Za-z])(rad|deg|gra|arcmin|arcsec)([^A-Za-z]|$)|[°′″]/);
Engine.quotedName = new Regex(/'([A-Za-z_\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*)'/);
Engine.imaginaryUnit = new Regex(/(^|[^A-Za-z])i([^A-Za-z]|$)/);
Engine.calculusPattern = new Regex(/(limit|diff|integrate|sum|product|grad|div|curl|jacobian|hessian|laplacian|taylor)\s*\(/);
