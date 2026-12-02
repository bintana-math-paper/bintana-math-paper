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
        case "fraction.numerator":
            return node.left || null;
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
            return node.args[slot.index] || null;
        case "matrix.cell":
            return node.rows[slot.row] ? node.rows[slot.row][slot.column] : null;
        case "paren.content":
        case "abs.content":
            return node.type === "group" ? node.value : (node.args[0] || null);
        case "assign.value":
            return node.value || null;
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

        const keys = ["left", "right", "arg", "sub", "value", "lhs"];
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

    static parentOf(root, target) {
        if (!root || !target || root === target)
            return null;

        const direct = ["left", "right", "arg", "sub", "value"];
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
        const children = ["left", "right", "arg", "sub", "value"];
        for (let i = 0; i < children.length; i++) {
            const found = MathEdit.parentOf(root[children[i]], target);
            if (found)
                return found;
        }
        return null;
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
    static type(root, target, text) {
        if (!target) {
            const node = MathEdit.leaf(text);
            return { root: node, target: node };
        }

        if (target.type === "num" && (MathEdit.isDigit(text) || text === ".")) {
            if (text === "." && target.text.indexOf(".") >= 0)
                return { root: root, target: target };
            target.text += text;
            return { root: root, target: target };
        }
        if (target.type === "sym" && (MathEdit.isLetter(text) || MathEdit.isDigit(text))) {
            target.name += text;
            return { root: root, target: target };
        }

        const node = MathEdit.leaf(text);
        root = MathEdit.replace(root, target, node);
        return { root: root, target: node };
    }

    /* Wrap a node in an operator template and answer the empty slot to edit
     * next.  `kind` is "/", "^", "+", "-", "*", "sqrt" or "root". */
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

        node = { type: "binary", op: kind, left: target || empty,
                 right: empty, implicit: false };
        return { root: MathEdit.replace(root, target, node), target: empty };
    }

    /* Backspace on a leaf: shorten a multi-character token, otherwise make the
     * place empty.  Answers { root, target }. */
    static backspace(root, target) {
        if (!target)
            return { root: root, target: null };

        if ((target.type === "num" || target.type === "sym") &&
            (target.text || target.name || "").length > 1) {
            if (target.type === "num")
                target.text = target.text.slice(0, -1);
            else
                target.name = target.name.slice(0, -1);
            return { root: root, target: target };
        }

        const empty = MathEdit.empty();
        root = MathEdit.replace(root, target, empty);
        return { root: root, target: empty };
    }
}
