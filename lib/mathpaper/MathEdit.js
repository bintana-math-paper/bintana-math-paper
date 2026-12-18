/*
 * MathEdit -- the small mutations a 2D cursor needs, on MathAst trees.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A tree is plain objects and arrays.  These helpers mutate it in place and
 * answer the root (which changes when the root itself is replaced).  They are
 * deliberately separate from the widget: a console test can edit a formula
 * without a window.
 */
"use strict";

export class MathEdit {

    /* The node a slot edits.  The slot carries its parent and its role, which
     * is what lets a click on a denominator reach the denominator node. */
    static target(slot) {
        if (!slot || !slot.node)
            return null;
        const node = slot.node;

        switch (slot.kind) {
        case "leaf":
        case "empty":
            return node;
        case "binary.op":
        case "fraction.op":
        case "eval.op":
        case "convert.op":
            return node;
        case "fraction.numerator":
            /* The numerator is the division's left side, unless the slot
             * names the node it edits (the unit of `25 m/s`). */
            return node.type === "binary" && node.op === "/"
                 ? (node.left || null) : node;
        case "fraction.denominator":
            return node.right || null;
        case "power.exponent":
            return node.right || null;
        case "subscript":
            return node.sub || null;
        case "root.content":
            return node.args[0] || null;
        case "root.index":
            return node.args[1] || null;
        case "call.argument":
        case "index.argument":
        case "range.argument":
            return node.args[slot.index] || null;
        case "matrix.cell":
            return node.rows[slot.row] ? node.rows[slot.row][slot.column] : null;
        case "paren.content":
        case "abs.content":
            return node.type === "group" ? node.value : (node.args[0] || null);
        case "assign.lhs":
        case "assign.name":
        case "assign.param":
            return node;
        case "assign.value":
            return node.value || null;
        case "convert.value":
            return node.value || null;
        case "convert.unit":
            return node.unit || null;
        case "integral.expression":
        case "sum.expression":
        case "product.expression":
        case "diff.expression":
        case "limit.expression":
            return node.args[0] || null;
        case "integral.upper":
        case "sum.upper":
        case "product.upper":
            return node.args[2] || null;
        case "integral.lower":
        case "sum.lower":
        case "product.lower":
            return node.args[1] || null;
        }
        return null;
    }

    static replace(root, target, replacement) {
        if (!root)
            return replacement;
        if (root === target)
            return replacement;

        const keys = ["left", "right", "arg", "sub", "value", "unit", "lhs"];
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (root[key] === target) {
                root[key] = replacement;
                return root;
            }
        }

        if (root.args) {
            for (let i = 0; i < root.args.length; i++) {
                if (root.args[i] === target) {
                    root.args[i] = replacement;
                    return root;
                }
                if (root.args[i] && typeof root.args[i] === "object")
                    MathEdit.replace(root.args[i], target, replacement);
            }
        }
        if (root.rows) {
            for (let r = 0; r < root.rows.length; r++) {
                for (let c = 0; c < root.rows[r].length; c++) {
                    if (root.rows[r][c] === target) {
                        root.rows[r][c] = replacement;
                        return root;
                    }
                    if (root.rows[r][c] && typeof root.rows[r][c] === "object")
                        MathEdit.replace(root.rows[r][c], target, replacement);
                }
            }
        }
        if (root.left && typeof root.left === "object")
            MathEdit.replace(root.left, target, replacement);
        if (root.right && typeof root.right === "object")
            MathEdit.replace(root.right, target, replacement);
        if (root.arg && typeof root.arg === "object")
            MathEdit.replace(root.arg, target, replacement);
        if (root.sub && typeof root.sub === "object")
            MathEdit.replace(root.sub, target, replacement);
        if (root.value && typeof root.value === "object")
            MathEdit.replace(root.value, target, replacement);
        return root;
    }

    /* The children of a node, in reading order. */
    static children(node) {
        const out = [];
        if (!node || typeof node !== "object")
            return out;
        const keys = ["left", "right", "arg", "sub", "value", "unit"];
        if (node.type === "binary") {
            out.push(node.left, node.right);
        } else {
            for (let i = 0; i < keys.length; i++)
                if (node[keys[i]] && typeof node[keys[i]] === "object")
                    out.push(node[keys[i]]);
        }
        if (node.args)
            for (let i = 0; i < node.args.length; i++)
                out.push(node.args[i]);
        if (node.rows)
            for (let r = 0; r < node.rows.length; r++)
                for (let c = 0; c < node.rows[r].length; c++)
                    out.push(node.rows[r][c]);
        return out.filter((child) => child && typeof child === "object");
    }

    /* A parsed template with every `hole` symbol turned into an empty slot. */
    static fillHoles(node, hole) {
        if (!node || typeof node !== "object")
            return node;
        if (node.type === "sym" && node.name === hole)
            return MathEdit.empty();
        const keys = ["left", "right", "arg", "sub", "value", "unit"];
        for (let i = 0; i < keys.length; i++)
            if (node[keys[i]] && typeof node[keys[i]] === "object")
                node[keys[i]] = MathEdit.fillHoles(node[keys[i]], hole);
        if (node.args)
            for (let i = 0; i < node.args.length; i++)
                node.args[i] = MathEdit.fillHoles(node.args[i], hole);
        if (node.rows)
            for (let r = 0; r < node.rows.length; r++)
                for (let c = 0; c < node.rows[r].length; c++)
                    node.rows[r][c] = MathEdit.fillHoles(node.rows[r][c], hole);
        return node;
    }

    static firstEmpty(node) {
        if (!node)
            return null;
        if (node.type === "empty")
            return node;
        const children = MathEdit.children(node);
        for (let i = 0; i < children.length; i++) {
            const found = MathEdit.firstEmpty(children[i]);
            if (found)
                return found;
        }
        return null;
    }

    /* Put a template (linear source, `hole` for each slot) at `target` in
     * `root`.  An empty target is filled.  Otherwise the target goes into the
     * template's first slot -- `x` selected and `sin(■)` chosen is `sin(x)` --
     * or, for a template with no slot (a unit, a constant), is multiplied by
     * it: `3` and `kg` is `3 kg`.  Answers `{ root, inserted, cursor }`,
     * `cursor` the first slot left empty or the last leaf. */
    static placeTemplate(root, target, template, hole) {
        const parsed = MathEdit.fillHoles(MathAst.parse(template), hole);
        let inserted = parsed;
        if (target && target.type !== "empty") {
            const slot = MathEdit.firstEmpty(parsed);
            if (slot) {
                MathEdit.replace(parsed, slot, target);
            } else {
                inserted = { type: "binary", op: "*", left: target,
                             right: parsed, implicit: true };
            }
        }
        const next = !root || root === target || !target
                   ? inserted : MathEdit.replace(root, target, inserted);
        let cursor = MathEdit.firstEmpty(inserted);
        if (!cursor) {
            let last = inserted;
            for (;;) {
                const children = MathEdit.children(last);
                if (!children.length)
                    break;
                last = children[children.length - 1];
            }
            cursor = last;
        }
        return { root: next, inserted: inserted, cursor: cursor };
    }

    static contains(node, target) {
        if (!node || !target)
            return false;
        if (node === target)
            return true;
        if (node.args)
            for (let i = 0; i < node.args.length; i++)
                if (MathEdit.contains(node.args[i], target))
                    return true;
        if (node.rows)
            for (let r = 0; r < node.rows.length; r++)
                for (let c = 0; c < node.rows[r].length; c++)
                    if (MathEdit.contains(node.rows[r][c], target))
                        return true;
        const keys = ["left", "right", "arg", "sub", "value", "unit"];
        for (let i = 0; i < keys.length; i++)
            if (MathEdit.contains(node[keys[i]], target))
                return true;
        return false;
    }

    static firstLeaf(node) {
        if (!node)
            return null;
        if (node.type === "leaf" || node.type === "empty" ||
            node.type === "num" || node.type === "sym" ||
            node.type === "unit")
            return node;
        if (node.args)
            for (let i = 0; i < node.args.length; i++) {
                const found = MathEdit.firstLeaf(node.args[i]);
                if (found)
                    return found;
            }
        if (node.rows)
            for (let r = 0; r < node.rows.length; r++)
                for (let c = 0; c < node.rows[r].length; c++) {
                    const found = MathEdit.firstLeaf(node.rows[r][c]);
                    if (found)
                        return found;
                }
        const keys = ["left", "right", "arg", "sub", "value", "unit"];
        for (let i = 0; i < keys.length; i++) {
            const found = MathEdit.firstLeaf(node[keys[i]]);
            if (found)
                return found;
        }
        return null;
    }

    static lastLeaf(node) {
        if (!node)
            return null;
        if (node.type === "leaf" || node.type === "empty" ||
            node.type === "num" || node.type === "sym" ||
            node.type === "unit")
            return node;
        if (node.args)
            for (let i = node.args.length - 1; i >= 0; i--) {
                const found = MathEdit.lastLeaf(node.args[i]);
                if (found)
                    return found;
            }
        if (node.rows)
            for (let r = node.rows.length - 1; r >= 0; r--)
                for (let c = node.rows[r].length - 1; c >= 0; c--) {
                    const found = MathEdit.lastLeaf(node.rows[r][c]);
                    if (found)
                        return found;
                }
        const keys = ["value", "sub", "arg", "right", "left"];
        for (let i = 0; i < keys.length; i++) {
            const found = MathEdit.lastLeaf(node[keys[i]]);
            if (found)
                return found;
        }
        return null;
    }

    static clone(node) {
        if (!node || typeof node !== "object")
            return node;
        const copy = {};
        for (const key in node) {
            if (key === "left" || key === "right" || key === "arg" ||
                key === "sub" || key === "value" || key === "unit")
                copy[key] = MathEdit.clone(node[key]);
            else if (key === "args")
                copy.args = node.args.map((arg) => MathEdit.clone(arg));
            else if (key === "rows")
                copy.rows = node.rows.map((row) => row.map((cell) => MathEdit.clone(cell)));
            else
                copy[key] = node[key];
        }
        return copy;
    }

    static copy(root, source, destination) {
        if (!source || !destination || source === destination)
            return null;
        if (MathEdit.contains(source, destination) ||
            MathEdit.contains(destination, source))
            return null;
        const duplicate = MathEdit.clone(source);
        root = MathEdit.replace(root, destination, duplicate);
        return { root: root, source: duplicate };
    }

    static move(root, source, destination) {
        if (!source || !destination || source === destination)
            return null;
        if (MathEdit.contains(source, destination) ||
            MathEdit.contains(destination, source))
            return null;

        if (destination.type === "empty") {
            root = MathEdit.replace(root, source, MathEdit.empty());
            root = MathEdit.replace(root, destination, source);
        } else {
            root = MathEdit.replace(root, destination, source);
            root = MathEdit.replace(root, source, destination);
        }
        return { root: root, source: source };
    }

    static parentOf(root, target) {
        if (!root || !target || root === target)
            return null;

        const direct = ["left", "right", "arg", "sub", "value", "unit"];
        for (let i = 0; i < direct.length; i++)
            if (root[direct[i]] === target)
                return root;
        if (root.args)
            for (let i = 0; i < root.args.length; i++)
                if (root.args[i] === target)
                    return root;
        if (root.rows)
            for (let r = 0; r < root.rows.length; r++)
                for (let c = 0; c < root.rows[r].length; c++)
                    if (root.rows[r][c] === target)
                        return root;

        if (root.args) {
            for (let i = 0; i < root.args.length; i++) {
                const found = MathEdit.parentOf(root.args[i], target);
                if (found)
                    return found;
            }
        }
        if (root.rows) {
            for (let r = 0; r < root.rows.length; r++)
                for (let c = 0; c < root.rows[r].length; c++) {
                    const found = MathEdit.parentOf(root.rows[r][c], target);
                    if (found)
                        return found;
                }
        }
        const children = ["left", "right", "arg", "sub", "value", "unit"];
        for (let i = 0; i < children.length; i++) {
            const found = MathEdit.parentOf(root[children[i]], target);
            if (found)
                return found;
        }
        return null;
    }

    /* The source of the subexpression a selection of two slots covers, or
     * null when the selection is collapsed, covers the whole formula, or
     * holds an empty slot.  The 2D editor's anchor and cursor are slots
     * `{ node, kind, index }`; the selection is their common tree node. */
    static selectionSource(root, anchor, cursor) {
        if (!root || !anchor || !cursor)
            return null;
        if (anchor.node === cursor.node && anchor.kind === cursor.kind &&
            (anchor.index || 0) === (cursor.index || 0))
            return null;
        const a = MathEdit.target(anchor), b = MathEdit.target(cursor);
        if (!a && !b)
            return null;
        const target = !a ? b : !b ? a : a === b ? a
                                        : (MathEdit.commonAncestor(root, a, b) || b);
        if (!target || target === root)
            return null;
        let source = "";
        try {
            source = MathAst.source(target).trim();
        } catch (error) {
            return null;
        }
        if (!source || source.indexOf("■") >= 0)
            return null;
        return source;
    }

    static commonAncestor(root, a, b) {
        if (!a)
            return b || null;
        if (!b)
            return a || null;
        if (a === b)
            return a;

        const chain = [];
        let node = a;
        while (node) {
            chain.push(node);
            node = MathEdit.parentOf(root, node);
        }

        node = b;
        while (node) {
            if (chain.indexOf(node) >= 0)
                return node;
            node = MathEdit.parentOf(root, node);
        }
        return root;
    }

    static matrixContext(root, target) {
        if (!root || !target)
            return null;
        let node = target;
        while (node) {
            if (node.type === "matrix") {
                let row = -1, column = -1;
                for (let r = 0; r < node.rows.length && row < 0; r++)
                    for (let c = 0; c < node.rows[r].length; c++)
                        if (node.rows[r][c] === target) {
                            row = r;
                            column = c;
                            break;
                        }
                if (row < 0) {
                    row = 0;
                    column = 0;
                }
                return { matrix: node, row: row, column: column };
            }
            node = MathEdit.parentOf(root, node);
        }
        return null;
    }

    static matrixChange(root, context, kind) {
        const matrix = context.matrix;
        if (!matrix || matrix.type !== "matrix")
            return { root: root, cell: context.matrix };

        if (kind === "row+") {
            let columns = 1;
            for (let r = 0; r < matrix.rows.length; r++)
                if (matrix.rows[r].length > columns)
                    columns = matrix.rows[r].length;
            const row = [];
            for (let c = 0; c < columns; c++)
                row.push(MathEdit.empty());
            matrix.rows.push(row);
            return { root: root, cell: row[0] };
        }
        if (kind === "col+") {
            let column = 0;
            for (let r = 0; r < matrix.rows.length; r++) {
                if (matrix.rows[r].length > column)
                    column = matrix.rows[r].length;
            }
            for (let r = 0; r < matrix.rows.length; r++)
                matrix.rows[r].push(MathEdit.empty());
            const at = Math.min(context.row, matrix.rows.length - 1);
            return { root: root, cell: matrix.rows[at][matrix.rows[at].length - 1] };
        }
        if (kind === "row-") {
            if (matrix.rows.length <= 1)
                return { root: root, cell: matrix.rows[0][0] };
            matrix.rows.splice(context.row, 1);
            const at = Math.min(context.row, matrix.rows.length - 1);
            return { root: root, cell: matrix.rows[at][0] };
        }
        if (kind === "col-") {
            let columns = 0;
            for (let r = 0; r < matrix.rows.length; r++)
                if (matrix.rows[r].length > columns)
                    columns = matrix.rows[r].length;
            if (columns <= 1)
                return { root: root, cell: matrix.rows[0][0] };
            for (let r = 0; r < matrix.rows.length; r++)
                matrix.rows[r].splice(context.column, 1);
            const at = Math.min(context.row, matrix.rows.length - 1);
            const col = Math.min(context.column, matrix.rows[at].length - 1);
            return { root: root, cell: matrix.rows[at][col] };
        }
        return { root: root, cell: matrix.rows[0][0] };
    }

    static empty() {
        return { type: "empty" };
    }

    static isDigit(text) {
        return text.length === 1 && text >= "0" && text <= "9";
    }

    static isLetter(text) {
        if (text.length !== 1)
            return false;
        return (text >= "a" && text <= "z") || (text >= "A" && text <= "Z") ||
               text === "π" || text === "∞" || text.charCodeAt(0) > 127;
    }

    static leaf(text) {
        if (text === ".")
            return { type: "num", text: "0." };
        if (MathEdit.isDigit(text))
            return { type: "num", text: text };
        return { type: "sym", name: text };
    }

    /* Typing a character: append to a number or a name, or replace an empty
     * place with a new leaf.  Answers { root, target }. */
    static textOf(node) {
        if (!node)
            return "";
        if (node.type === "num")
            return node.text || "";
        if (node.type === "sym")
            return node.name || "";
        if (node.type === "unit")
            return node.name || "";
        return "";
    }

    static typeAt(root, target, text, index) {
        if (!target) {
            const node = MathEdit.leaf(text);
            return { root: node, target: node, index: text.length };
        }

        const value = MathEdit.textOf(target);
        const length = value.length;
        let at = typeof index === "number" ? index : length;
        if (at < 0) at = 0;
        if (at > length) at = length;

        /* a second `.` after a number or a name makes a range: `1.` then
         * `.` is 1..■, `n.` (n_) then `.` is n..■; in the step of
         * a, ■..■ it goes on to the last value */
        /* the second `.` of `..`, once the range is open, is already there */
        if (text === "." && target.type === "empty") {
            const parent = MathEdit.parentOf(root, target);
            if (parent && parent.type === "range" && parent.args[parent.args.length - 1] === target)
                return { root: root, target: target, index: 0 };
        }
        const decimal = target.type === "num" && value.indexOf(".") >= 0 &&
                        value[length - 1] !== "." && !MathEdit.exponentStart.IsMatch(value);
        if (text === "." && at === length && length > 1 &&
            ((target.type === "num" && value[length - 1] === ".") || decimal ||
             (target.type === "sym" && value[length - 1] === "_"))) {
            /* 0.25 has its point already: its `.` can only start `..` */
            const first = decimal ? { type: "num", text: value }
                        : target.type === "num" ? { type: "num", text: value.slice(0, -1) }
                        : { type: "sym", name: value.slice(0, -1) };
            const parent = MathEdit.parentOf(root, target);
            if (parent && parent.type === "range" && parent.args.length === 3 &&
                parent.args[1] === target) {
                parent.args[1] = first;
                return { root: root, target: parent.args[2], index: 0 };
            }
            const empty = MathEdit.empty();
            root = MathEdit.replace(root, target, { type: "range", args: [first, empty] });
            return { root: root, target: empty, index: 0 };
        }
        if (target.type === "num" && (MathEdit.isDigit(text) || text === ".")) {
            if (text === "." && (value.indexOf(".") >= 0 ||
                                 MathEdit.exponentStart.IsMatch(value)))
                return { root: root, target: target, index: at };
            target.text = value.slice(0, at) + text + value.slice(at);
            return { root: root, target: target, index: at + text.length };
        }
        /* `2e5`: a digit after a number's `e` is its exponent, as the
         * linear source reads it, not a name `e5` */
        const mantissa = MathEdit.mantissaOf(root, target);
        if (mantissa && MathEdit.isDigit(text) && at === value.length) {
            const number = { type: "num",
                             text: mantissa.left.text + value + text };
            root = MathEdit.replace(root, mantissa, number);
            return { root: root, target: number, index: number.text.length };
        }
        /* `_` or `.` at the end of a name starts its literal subscript, as
         * Mathcad's period does: v.0 is v_0, drawn v₀; never the name
         * replaced by a number 0. */
        if (target.type === "sym" && (text === "_" || text === ".") &&
            at === length && length > 0 && value.indexOf("_") < 0 &&
            MathEdit.isLetter(value[0])) {
            target.name = value + "_";
            return { root: root, target: target, index: target.name.length };
        }
        if (target.type === "sym" && (text === "_" || text === "."))
            return { root: root, target: target, index: at };
        if (target.type === "sym" && (MathEdit.isLetter(text) || MathEdit.isDigit(text))) {
            target.name = value.slice(0, at) + text + value.slice(at);
            return { root: root, target: target, index: at + text.length };
        }
        /* A letter after a number is the number times a name -- `3m`, `2 kg`
         * -- the way the source writes it; it never takes the number's
         * place, even when the caret is in its middle (`1 x 23`). */
        if (target.type === "num" && length > 0 && MathEdit.isLetter(text)) {
            const left = value.slice(0, at), right = value.slice(at);
            const name = { type: "sym", name: text };
            let replacement = name;
            if (right)
                replacement = { type: "binary", op: "*", left: name,
                                right: { type: "num", text: right },
                                implicit: true };
            if (left)
                replacement = { type: "binary", op: "*",
                                left: { type: "num", text: left },
                                right: replacement, implicit: true };
            root = MathEdit.replace(root, target, replacement);
            return { root: root, target: name, index: text.length };
        }

        const node = MathEdit.leaf(text);
        root = MathEdit.replace(root, target, node);
        return { root: root, target: node, index: text.length };
    }

    /* The implicit product `2 e` whose `e` is `target`, when it can still
     * become a number in scientific notation (`2e5`, `2.5e-3`), or null. */
    static mantissaOf(root, target) {
        if (!target || target.type !== "sym" ||
            (target.name !== "e" && target.name !== "E"))
            return null;
        const parent = MathEdit.parentOf(root, target);
        if (!parent || parent.type !== "binary" || !parent.implicit ||
            parent.right !== target || !parent.left ||
            parent.left.type !== "num" ||
            !MathEdit.plainNumber.IsMatch(parent.left.text || ""))
            return null;
        return parent;
    }

    /* `-` after `2e`: the number's negative exponent, waiting for its
     * digits (`2e-`); null when the caret is not there. */
    static exponentSign(root, target, at) {
        const mantissa = MathEdit.mantissaOf(root, target);
        if (!mantissa || at !== MathEdit.textOf(target).length)
            return null;
        const number = { type: "num",
                         text: mantissa.left.text + target.name + "-" };
        root = MathEdit.replace(root, mantissa, number);
        return { root: root, target: number, index: number.text.length };
    }

    /* `target` times a new name that starts with `text`, an implicit
     * product (`2 kg`, `(a + b) s`); the caret is in the new name. */
    static implicitProduct(root, target, text) {
        const name = { type: "sym", name: text };
        const product = { type: "binary", op: "*", left: target, right: name,
                          implicit: true };
        root = MathEdit.replace(root, target, product);
        return { root: root, target: name, index: text.length };
    }

    static type(root, target, text) {
        return MathEdit.typeAt(root, target, text,
                               target ? MathEdit.textOf(target).length : 0);
    }

    static isNameChar(text) {
        return text.length === 1 &&
               ((text >= "a" && text <= "z") || (text >= "A" && text <= "Z") ||
                (text >= "0" && text <= "9") || text === "_");
    }

    /* Rename a variable, or the name before a function's parameter list. */
    static nameEdit(root, target, text, backspace) {
        if (!target || target.type !== "assign")
            return root;
        const lhs = target.lhs || "";
        const open = lhs.indexOf("(");
        const head = open >= 0 ? lhs.slice(0, open) : lhs;
        const tail = open >= 0 ? lhs.slice(open) : "";
        let next;

        if (backspace)
            next = head.slice(0, -1);
        else {
            if (!MathEdit.isNameChar(text))
                return root;
            next = head + text;
        }
        target.lhs = next + tail;
        return root;
    }

    static signatureContext(root, target, index) {
        let assign = target;
        while (assign && assign.type !== "assign")
            assign = MathEdit.parentOf(root, assign);
        if (!assign || typeof assign.lhs !== "string")
            return null;

        const lhs = assign.lhs;
        const open = lhs.indexOf("(");
        const close = lhs.lastIndexOf(")");
        if (open < 0 || close < open)
            return null;

        const inside = lhs.slice(open + 1, close).trim();
        const parameters = inside ? inside.split(",").map((p) => p.trim()) : [];
        let at = typeof index === "number" ? index : 0;
        if (at < 0 || at >= parameters.length)
            at = parameters.length ? parameters.length - 1 : 0;
        return { assign: assign, index: at, parameters: parameters };
    }

    static nextParameterName(parameters) {
        const candidates = ["x", "y", "z", "w", "u", "v", "p", "q", "r", "s", "t"];
        for (let i = 0; i < candidates.length; i++)
            if (parameters.indexOf(candidates[i]) < 0)
                return candidates[i];
        let n = 1;
        while (parameters.indexOf("p" + n) >= 0)
            n++;
        return "p" + n;
    }

    static parameterChange(context, kind) {
        if (!context || !context.assign)
            return null;
        const assign = context.assign;
        const lhs = assign.lhs || "";
        const open = lhs.indexOf("(");
        const close = lhs.lastIndexOf(")");
        if (open < 0 || close < open)
            return null;

        const name = lhs.slice(0, open);
        const inside = lhs.slice(open + 1, close).trim();
        const parameters = inside ? inside.split(",").map((p) => p.trim()) : [];

        if (kind === "add") {
            parameters.push(MathEdit.nextParameterName(parameters));
            context.index = parameters.length - 1;
        } else if (kind === "remove") {
            if (!parameters.length)
                return context;
            parameters.splice(context.index, 1);
            context.index = Math.min(context.index, parameters.length - 1);
        } else {
            return context;
        }

        assign.lhs = name + "(" + parameters.join(", ") + ")";
        context.parameters = parameters;
        return context;
    }

    static parameterEdit(assign, index, text, backspace) {
        if (!assign || assign.type !== "assign")
            return assign;
        const lhs = assign.lhs || "";
        const open = lhs.indexOf("(");
        const close = lhs.lastIndexOf(")");
        if (open < 0 || close < open)
            return assign;

        const name = lhs.slice(0, open);
        const inside = lhs.slice(open + 1, close).trim();
        const parameters = inside ? inside.split(",") : [];
        if (index < 0 || index >= parameters.length)
            return assign;

        let parameter = parameters[index].trim();
        if (backspace)
            parameter = parameter.slice(0, -1);
        else {
            if (!MathEdit.isNameChar(text))
                return assign;
            parameter += text;
        }
        parameters[index] = parameter;
        assign.lhs = name + "(" + parameters.join(", ") + ")";
        return assign;
    }

    /* Wrap a node in an operator template and answer the empty slot to edit
     * next.  `kind` is "/", "^", "+", "-", "*", "sqrt" or "root". */
    /* The division sign moves what follows the caret into the denominator;
     * at either end of the leaf it wraps the whole leaf, as typing `/` at the
     * end of a name has always done. */
    static divide(root, target, at) {
        if (target) {
            const text = MathEdit.textOf(target);
            const cut = typeof at === "number" ? at : text.length;
            if ((target.type === "num" || target.type === "sym" ||
                 target.type === "unit") &&
                cut > 0 && cut < text.length) {
                const left = MathEdit.leaf(text.slice(0, cut));
                const right = MathEdit.leaf(text.slice(cut));
                const node = { type: "binary", op: "/", left: left,
                               right: right, implicit: false };
                return { root: MathEdit.replace(root, target, node),
                         target: right, index: 0 };
            }
        }
        const wrapped = MathEdit.wrap(root, target, "/");
        return { root: wrapped.root, target: wrapped.target, index: 0 };
    }

    static wrap(root, target, kind) {
        const empty = MathEdit.empty();
        let node;

        if (kind === "sqrt") {
            node = { type: "call", name: "sqrt", args: [target || empty] };
            return { root: MathEdit.replace(root, target, node), target: target || empty };
        }
        if (kind === "root") {
            node = { type: "call", name: "root", args: [target || empty, empty] };
            return { root: MathEdit.replace(root, target, node), target: empty };
        }
        if (kind === "integral") {
            node = { type: "call", name: "integrate",
                     args: [target || empty, empty, empty, { type: "sym", name: "x" }] };
            return { root: MathEdit.replace(root, target, node),
                     target: target ? empty : node.args[0] };
        }
        if (kind === "sum") {
            node = { type: "call", name: "sum",
                     args: [target || empty, empty, empty, { type: "sym", name: "n" }] };
            return { root: MathEdit.replace(root, target, node),
                     target: target ? empty : node.args[0] };
        }
        if (kind === "matrix") {
            const first = target || empty;
            node = { type: "matrix", rows: [[first, empty], [empty, empty]] };
            return { root: MathEdit.replace(root, target, node),
                     target: target ? node.rows[0][1] : node.rows[0][0] };
        }
        if (kind === "paren") {
            node = { type: "group", value: target || empty };
            return { root: MathEdit.replace(root, target, node),
                     target: target || empty };
        }
        if (kind === "negate") {
            node = { type: "unary", op: "-", arg: target || empty };
            return { root: MathEdit.replace(root, target, node),
                     target: target || empty };
        }
        if (kind === "product") {
            node = { type: "call", name: "product",
                     args: [target || empty, empty, empty,
                            { type: "sym", name: "n" }] };
            return { root: MathEdit.replace(root, target, node),
                     target: target ? empty : node.args[0] };
        }
        if (kind === "diff") {
            node = { type: "call", name: "diff",
                     args: [target || empty, { type: "sym", name: "x" }] };
            return { root: MathEdit.replace(root, target, node),
                     target: target || empty };
        }
        if (kind === "limit") {
            node = { type: "call", name: "limit",
                     args: [target || empty, { type: "sym", name: "x" }, empty] };
            return { root: MathEdit.replace(root, target, node),
                     target: target ? empty : node.args[0] };
        }
        if (kind === "=" || kind === "→") {
            /* `=` is Mathcad's evaluation sign: it wraps the expression and
             * shows the result after it, it does not open a right-hand side.
             * `→` is the symbolic one, the same way. */
            const value = target || empty;
            node = kind === "→" ? { type: "eval", value: value, arrow: true }
                                : { type: "eval", value: value };
            return { root: MathEdit.replace(root, target, node), target: value };
        }

        node = { type: "binary", op: kind, left: target || empty,
                 right: empty, implicit: false };
        return { root: MathEdit.replace(root, target, node), target: empty };
    }

    /* Backspace on a leaf: shorten a multi-character token, otherwise make the
     * place empty.  Answers { root, target }. */
    static backspaceAt(root, target, index) {
        if (!target)
            return { root: root, target: null, index: 0 };

        const value = MathEdit.textOf(target);
        let at = typeof index === "number" ? index : value.length;
        if (at < 0) at = 0;
        if (at > value.length) at = value.length;

        if ((target.type === "num" || target.type === "sym" ||
             target.type === "unit") && at > 0) {
            const next = value.slice(0, at - 1) + value.slice(at);
            if (target.type === "num")
                target.text = next;
            else
                target.name = next;
            return { root: root, target: target, index: at - 1 };
        }

        const empty = MathEdit.empty();
        root = MathEdit.replace(root, target, empty);
        return { root: root, target: empty, index: 0 };
    }

    static backspace(root, target) {
        return MathEdit.backspaceAt(root, target,
                                    target ? MathEdit.textOf(target).length : 0);
    }

    /* A node's address in its tree, as keys and array indices.  Used to put a
     * cursor back after an undo reparses the source; the tree shape is the
     * same because the source came from it. */
    static path(root, target) {
        if (!root || !target)
            return null;
        if (root === target)
            return [];

        const keys = ["left", "right", "arg", "sub", "value", "unit", "lhs"];
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (root[key]) {
                const found = MathEdit.path(root[key], target);
                if (found)
                    return [key].concat(found);
            }
        }
        if (root.args) {
            for (let i = 0; i < root.args.length; i++) {
                const found = MathEdit.path(root.args[i], target);
                if (found)
                    return ["args", i].concat(found);
            }
        }
        if (root.rows) {
            for (let row = 0; row < root.rows.length; row++) {
                for (let column = 0; column < root.rows[row].length; column++) {
                    const found = MathEdit.path(root.rows[row][column], target);
                    if (found)
                        return ["rows", row, column].concat(found);
                }
            }
        }
        return null;
    }

    static nodeAt(root, path) {
        let node = root;
        if (!node || !path)
            return null;
        for (let i = 0; i < path.length; i++) {
            node = node[path[i]];
            if (!node)
                return null;
        }
        return node;
    }

    /* The keypad names its keys KP_1, KP_Add, KP_Left, ...; the editor reads
     * the same names the rest of the keyboard uses.  A name that is not a
     * keypad key is returned unchanged. */
    /* The Roman-to-Greek table of Ctrl+G.  A capital Roman letter gives the
     * capital Greek one; the letters with no lookalike stay as they are. */
    static greekLetter(text) {
        const lower = "abgdezhqiklmnxoprstufcyw";
        const upper = "ABGDEZHQIKLMNXOPRSTUFCYW";
        const greekLower = "αβγδεζηθικλμνξοπρστυφχψω";
        const greekUpper = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ";
        if (typeof text !== "string" || text.length !== 1)
            return "";
        let at = lower.indexOf(text);
        if (at >= 0)
            return greekLower[at];
        at = upper.indexOf(text);
        if (at >= 0)
            return greekUpper[at];
        return "";
    }

    static normalizeKey(key) {
        if (key.indexOf("KP_") !== 0)
            return key;
        const tail = key.slice(3);
        if (tail.length === 1 && tail >= "0" && tail <= "9")
            return tail;
        if (key === "KP_Add")      return "+";
        if (key === "KP_Subtract") return "-";
        if (key === "KP_Multiply") return "*";
        if (key === "KP_Divide")   return "/";
        if (key === "KP_Decimal" || key === "KP_Separator") return ".";
        if (key === "KP_Equal")    return "=";
        if (key === "KP_Enter")    return "Return";
        if (key === "KP_Space")    return "space";
        if (key === "KP_Left")     return "Left";
        if (key === "KP_Right")    return "Right";
        if (key === "KP_Up")       return "Up";
        if (key === "KP_Down")     return "Down";
        if (key === "KP_Tab")      return "Tab";
        if (key === "KP_Home")     return "Home";
        if (key === "KP_End")      return "End";
        if (key === "KP_Prior")    return "Page_Up";
        if (key === "KP_Next")     return "Page_Down";
        if (key === "KP_Insert")   return "Insert";
        if (key === "KP_Delete")   return "Delete";
        return key;
    }
}

MathEdit.plainNumber = new Regex(/^[0-9]+(\.[0-9]*)?$/);
MathEdit.exponentStart = new Regex(/[eE][-+]?[0-9]*$/);
