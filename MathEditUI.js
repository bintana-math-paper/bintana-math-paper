/*
 * MathEditUI -- editing a formula's source in the 2D view: wrapping a
 * selection, inserting a template, the palette actions (define, minus,
 * divide, Greek, π, evaluate, text), clipboard edits, the local snapshots
 * and undo, and the cursor/selection/space-cycle helpers.
 * Each function takes the MathRegion as `view`; the region keeps methods of
 * the same names for its widgets.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class MathEditUI {

    static copySelection(view) {
        const target = view.selectionTarget();
        if (!target)
            return;
        Clipboard.Copy(MathAst.source(target));
    }

    static cutSelection(view) {
        const target = view.selectionTarget();
        if (!target)
            return;
        Clipboard.Copy(MathAst.source(target));
        view.recordEdit();
        const empty = MathEdit.empty();
        view.ast = MathEdit.replace(view.ast, target, empty);
        view.cursor = { node: empty, kind: "empty" };
        view.anchor = view.cursor;
        view.caret = 0;
        view.syncFromAst();
    }

    static pasteSelection(view) {
        if (view.cursor && view.cursor.kind &&
            view.cursor.kind.indexOf("assign.") === 0)
            return;
        Clipboard.Paste((text) => {
            if (!text)
                return;
            const node = view.parseSource(text);
            if (!node)
                return;
            const target = view.selectionTarget();
            view.recordEdit();
            view.ast = target ? MathEdit.replace(view.ast, target, node) : node;
            const leaf = MathEdit.firstLeaf(node);
            view.cursor = leaf ? { node: leaf,
                                   kind: leaf.type === "empty" ? "empty" : "leaf" }
                               : null;
            view.anchor = view.cursor;
            view.caret = view.caretEnd(view.cursor);
            view.syncFromAst();
            view.MathCanvas.SetFocus();
        });
    }

    static snapshotEdit(view, source) {
        const text = source === undefined
                   ? (view.ast ? MathAst.source(view.ast) : "")
                   : source;
        const snapshot = { source: text, cursor: null, anchor: null,
                           caret: view.caret };
        if (view.cursor) {
            const path = MathEdit.path(view.ast, view.cursor.node);
            if (path)
                snapshot.cursor = { path: path, kind: view.cursor.kind,
                                    index: view.cursor.index };
        }
        if (view.anchor) {
            const path = MathEdit.path(view.ast, view.anchor.node);
            if (path)
                snapshot.anchor = { path: path, kind: view.anchor.kind,
                                    index: view.anchor.index };
        }
        return snapshot;
    }

    static restoreEdit(view, snapshot) {
        view.ast = view.parseSource(snapshot.source) || { type: "empty" };
        view.cursor = null;
        if (snapshot.cursor) {
            const node = MathEdit.nodeAt(view.ast, snapshot.cursor.path);
            if (node)
                view.cursor = { node: node, kind: snapshot.cursor.kind,
                                index: snapshot.cursor.index };
        }
        if (!view.cursor) {
            view.cursor = view.firstCursor();
            view.caret = 0;
        } else {
            view.caret = snapshot.caret || 0;
            if (view.cursor.kind === "leaf") {
                const text = MathEdit.textOf(view.cursor.node) || "";
                view.caret = Math.min(view.caret, text.length);
            }
        }
        view.anchor = view.cursor;
        if (snapshot.anchor) {
            const node = MathEdit.nodeAt(view.ast, snapshot.anchor.path);
            if (node)
                view.anchor = { node: node, kind: snapshot.anchor.kind,
                                index: snapshot.anchor.index };
        }
        view.syncFromAst();
        view.updateEditButtons();
        view.MathCanvas.SetFocus();
    }

    static recordEdit(view, source) {
        const snapshot = view.snapshotEdit(source);
        /* A snapshot of an invalid draft is not a history state: keep the
         * last valid `editBefore` so filling the missing operand records the
         * whole edit, and undo never lands on unreadable source. */
        if (view.sourceProblem && view.sourceProblem(snapshot.source))
            return;
        view.editBefore = snapshot.source;
        view.trail.record(snapshot);
        view.updateEditButtons();
    }

    static updateEditButtons(view) {
        view.BtnEditUndo.Enabled = view.trail.canUndo;
        view.BtnEditRedo.Enabled = view.trail.canRedo;
    }

    static undoEdit(view) {
        if (!view.trail.canUndo)
            return;
        view.editBefore = null;
        const snapshot = view.trail.undo(view.snapshotEdit());
        if (snapshot)
            view.restoreEdit(snapshot);
    }

    static redoEdit(view) {
        if (!view.trail.canRedo)
            return;
        view.editBefore = null;
        const snapshot = view.trail.redo(view.snapshotEdit());
        if (snapshot)
            view.restoreEdit(snapshot);
    }

    static wrapSelected(view, kind) {
        if (view.mode !== "2d" && !view.setMode("2d"))
            return;
        const target = view.selectionTarget();
        view.recordEdit();
        const result = MathEdit.wrap(view.ast, target, kind);
        view.ast = result.root;
        view.cursor = { node: result.target,
                        kind: result.target && result.target.type === "empty"
                              ? "empty" : "leaf" };
        view.anchor = view.cursor;
        view.caret = view.caretEnd(view.cursor);
        view.syncFromAst();
        view.MathCanvas.SetFocus();
    }

    /* A template from the palette or an Insert dialog (`Catalog`): linear
     * source with `■` for each slot, placed at the selection by
     * `MathEdit.placeTemplate`, with the caret in its first empty slot. */
    static insertTemplate(view, template) {
        if (view.mode !== "2d" && !view.setMode("2d"))
            return false;
        if (!view.ast)
            view.ast = MathEdit.empty();
        let placed;
        try {
            placed = MathEdit.placeTemplate(view.ast, view.selectionTarget(),
                                            template, Catalog.Hole);
        } catch (error) {
            return false;
        }
        view.recordEdit();
        view.ast = placed.root;
        const cursor = placed.cursor;
        view.cursor = { node: cursor,
                        kind: cursor.type === "empty" ? "empty" : "leaf" };
        view.anchor = view.cursor;
        view.caret = view.caretEnd(view.cursor);
        view.syncFromAst();
        view.MathCanvas.SetFocus();
        return true;
    }

    /* One palette button: an editing action (`@fraction`, `@sum`…) or a
     * template.  Answers false for what the window has to do itself
     * (`@plot`, `@function`, `@unit`, `@matrix`). */
    static paletteAction(view, insert) {
        const actions = {
            "@fraction": () => view.wrapSelected("/"),
            "@power": () => view.wrapSelected("^"),
            "@sqrt": () => view.wrapSelected("sqrt"),
            "@integral": () => view.wrapSelected("integral"),
            "@sum": () => view.wrapSelected("sum"),
            "@product": () => view.palette("product"),
            "@diff": () => view.palette("diff"),
            "@limit": () => view.palette("limit"),
            "@paren": () => view.palette("paren"),
            "@+": () => view.palette("+"),
            "@-": () => view.palette("-"),
            "@*": () => view.palette("*"),
            "@/": () => view.palette("/"),
            "@define": () => view.palette("define"),
            "@evaluate": () => view.palette("evaluate"),
            "@symbolic": () => view.palette("symbolic"),
            "@undo": () => view.undoEdit(),
            "@redo": () => view.redoEdit()
        };
        if (Dictionary.Has(actions, insert)) {
            Dictionary.Get(actions, insert)();
            return true;
        }
        if (insert[0] === "@")
            return false;
        /* A Greek letter or a constant typed at the caret, as Ctrl+G does. */
        if (insert.length === 1 && insert.charCodeAt(0) > 127 &&
            insert !== Catalog.Hole && insert !== "°" && insert !== "∞") {
            view.palette(insert);
            return true;
        }
        return view.insertTemplate(insert);
    }

    /* Every button of the sidebar's math toolbars lands here. */
    static palette(view, kind) {
        if (!kind)
            return;
        if (kind === "-") {
            view.minus();
            return;
        }
        if (kind === "/") {
            view.divide();
            return;
        }
        if (kind === "define") {
            view.define();
            return;
        }
        if (kind === "evaluate") {
            view.evaluate();
            return;
        }
        if (kind === "symbolic") {
            view.evaluate("→");
            return;
        }
        if (kind.length === 1 && kind.charCodeAt(0) > 127) {
            view.typeText(kind);
            return;
        }
        view.wrapSelected(kind);
    }

    static define(view) {
        /* a name, a function's signature, an element (y[1] := …) or a unit
         * the paper declares (1 nudo := …) */
        const a = view.ast;
        const unit = a && a.type === "binary" && a.op === "*" && a.implicit &&
                     a.left && a.left.type === "num" && a.left.text === "1" &&
                     a.right && a.right.type === "sym";
        if (!a || (a.type !== "sym" && a.type !== "call" && !unit &&
                   !(a.type === "index" && a.args.length === 1 &&
                     a.arg && a.arg.type === "sym")))
            return;
        view.recordEdit();
        const assign = { type: "assign", lhs: MathAst.source(view.ast),
                         value: MathEdit.empty() };
        view.ast = assign;
        view.cursor = { node: assign, kind: "assign.value" };
        view.anchor = view.cursor;
        view.caret = 0;
        view.syncFromAst();
            view.MathCanvas.SetFocus();
    }

    static minus(view) {
        const target = view.selectionTarget();
        if (!target)
            return;
        const left = view.caret === 0 &&
            (view.cursor.kind === "leaf" || view.cursor.kind === "empty" ||
             view.cursor.kind === "assign.value");
        view.recordEdit();
        const result = MathEdit.wrap(view.ast, target, left ? "negate" : "-");
        view.ast = result.root;
        view.cursor = { node: result.target,
                        kind: result.target &&
                              result.target.type === "empty" ? "empty" : "leaf" };
        view.anchor = view.cursor;
        view.caret = left ? 0 : view.caretEnd(view.cursor);
        view.syncFromAst();
    }

    static divide(view) {
        const target = view.selectionTarget();
        if (!target)
            return;
        view.recordEdit();
        const result = MathEdit.divide(view.ast, target, view.caret);
        view.ast = result.root;
        view.cursor = { node: result.target,
                        kind: result.target &&
                              result.target.type === "empty" ? "empty" : "leaf" };
        view.anchor = view.cursor;
        view.caret = 0;
        view.syncFromAst();
    }

    /* Ctrl+G turns the Roman letter at the caret into its Greek equivalent,
     * the way the Greek toolbar's keyboard shortcut does. */
    static greek(view) {
        const target = view.selectionTarget();
        if (!target || (target.type !== "sym" && target.type !== "unit"))
            return false;
        const text = MathEdit.textOf(target);
        let at = view.caret;
        if (at > 0)
            at--;
        if (at < 0 || at >= text.length)
            return false;
        const greek = MathEdit.greekLetter(text[at]);
        if (!greek)
            return false;
        view.recordEdit();
        const copy = target.type === "sym"
                   ? { type: "sym", name: text.slice(0, at) + greek +
                                              text.slice(at + 1) }
                   : { type: "unit", name: text.slice(0, at) + greek +
                                               text.slice(at + 1) };
        view.ast = MathEdit.replace(view.ast, target, copy);
        view.cursor = { node: copy, kind: "leaf" };
        view.anchor = view.cursor;
        view.caret = at + 1;
        view.syncFromAst();
        return true;
    }

    static insertPi(view) {
        const target = view.selectionTarget();
        if (!target)
            return false;
        const at = view.cursor && view.cursor.kind === "leaf" ? view.caret : 0;
        view.recordEdit();
        const result = MathEdit.typeAt(view.ast, target, "π", at);
        view.ast = result.root;
        view.cursor = { node: result.target, kind: "leaf" };
        view.anchor = view.cursor;
        view.caret = result.index || 0;
        view.syncFromAst();
        return true;
    }

    /* `=` evaluates the formula; `→` (Ctrl+.) works it out symbolically.
     * On a formula that already ends in the other sign, the sign changes. */
    static evaluate(view, sign) {
        const kind = sign === "→" ? "→" : "=";
        if (view.ast && view.ast.type === "eval") {
            if (!!view.ast.arrow === (kind === "→"))
                return;
            view.recordEdit();
            view.ast.arrow = kind === "→";
            if (!view.ast.arrow)
                delete view.ast.arrow;
            view.syncFromAst();
            view.MathCanvas.SetFocus();
            return;
        }
        const multi = view.anchor && view.cursor &&
            (view.anchor.node !== view.cursor.node ||
             view.anchor.kind !== view.cursor.kind);
        const target = multi ? view.selectionTarget() : view.ast;
        if (!target)
            return;
        view.recordEdit();
        const result = MathEdit.wrap(view.ast, target, kind);
        view.ast = result.root;
        view.cursor = { node: result.target, kind: "leaf" };
        view.anchor = view.cursor;
        view.caret = view.caretEnd(view.cursor);
        view.syncFromAst();
        view.MathCanvas.SetFocus();
    }

    /* The argument separator typed inside a call starts another argument
     * after the one under the cursor; an empty place is left for the next
     * character, and the caret moves there. */
    static addArgument(view) {
        if (!view.ast)
            return false;
        const target = view.selectionTarget();
        if (!target)
            return false;
        let node = target, call = null, argIndex = -1;
        while (node) {
            const parent = MathEdit.parentOf(view.ast, node);
            if (!parent)
                break;
            if (parent.type === "call" ||
                (parent.type === "index" && parent.args.length < 2)) {
                for (let i = 0; i < parent.args.length; i++) {
                    if (parent.args[i] === node ||
                        MathEdit.contains(parent.args[i], target)) {
                        call = parent;
                        argIndex = i;
                        break;
                    }
                }
                if (call)
                    break;
            }
            if (parent === view.ast)
                break;
            node = parent;
        }
        if (!call)
            return MathEditUI.rangeStep(view, target);
        view.recordEdit();
        const empty = MathEdit.empty();
        call.args.splice(argIndex + 1, 0, empty);
        view.cursor = { node: call,
                        kind: call.type === "index" ? "index.argument" : "call.argument",
                        index: argIndex + 1 };
        view.anchor = view.cursor;
        view.caret = 0;
        view.syncFromAst();
        view.MathCanvas.SetFocus();
        return true;
    }

    /* `,` outside any call: the formula's first value, then a range whose
     * second value sets the step (`0, 0.25..1`, Mathcad's form); in the
     * first value of a..b it adds the second. */
    static rangeStep(view, target) {
        let holder = null, top = view.ast;
        while (top && (top.type === "assign" || top.type === "eval")) {
            holder = top;
            top = top.value;
        }
        if (!top || !(top === target || MathEdit.contains(top, target)))
            return false;
        view.recordEdit();
        let step;
        if (top.type === "range" && top.args.length === 2 &&
            MathEdit.contains(top.args[0], target)) {
            step = MathEdit.empty();
            top.args.splice(1, 0, step);
        } else if (top.type !== "range") {
            step = MathEdit.empty();
            const range = { type: "range", args: [top, step, MathEdit.empty()] };
            if (holder)
                holder.value = range;
            else
                view.ast = range;
        } else
            return false;
        view.cursor = { node: step, kind: "empty" };
        view.anchor = view.cursor;
        view.caret = 0;
        view.syncFromAst();
        view.MathCanvas.SetFocus();
        return true;
    }

    static typeText(view, text) {
        if (!view.ast || !text)
            return;
        const target = view.selectionTarget();
        if (!target)
            return;
        const at = view.cursor && view.cursor.kind === "leaf" ? view.caret : 0;
        view.recordEdit();
        const result = MathEdit.typeAt(view.ast, target, text, at);
        view.ast = result.root;
        view.cursor = { node: result.target,
                        kind: result.target && result.target.type === "empty" ? "empty" : "leaf" };
        view.anchor = view.cursor;
        view.caret = result.index || 0;
        view.syncFromAst();
        view.MathCanvas.SetFocus();
    }

    static BtnFraction_Click(view) { view.wrapSelected("/"); }
    static BtnPower_Click(view) { view.wrapSelected("^"); }
    static BtnRoot_Click(view) { view.wrapSelected("sqrt"); }
    static BtnIntegral_Click(view) { view.wrapSelected("integral"); }
    static BtnSum_Click(view) { view.wrapSelected("sum"); }
    static BtnMatrix_Click(view) { view.wrapSelected("matrix"); }
    static BtnEditUndo_Click(view) { view.undoEdit(); }
    static BtnEditRedo_Click(view) { view.redoEdit(); }

    static firstCursor(view) {
        const box = view.ast
                  ? MathLayout.layoutTree(view.ast, undefined, view.mathStyle())
                  : null;
        if (!box)
            return view.ast ? { node: view.ast, kind: "empty" } : null;
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.kind === "leaf" || slot.kind === "empty")
                return { node: slot.node, kind: slot.kind, index: slot.index };
        }
        return box.slots.length ? { node: box.slots[0].node,
                                     kind: box.slots[0].kind,
                                     index: box.slots[0].index } : null;
    }

    static isSingleLeaf(view) {
        return view.ast && (view.ast.type === "num" ||
                            view.ast.type === "sym" ||
                            view.ast.type === "unit");
    }

    /* Space takes the selection out one expression at a time -- term, its
     * denominator or argument, the whole expression -- and one more brings
     * the editing lines back to where the cycle began. */
    /* The start of the word before `at`: spaces and punctuation first, then
     * the word.  An inline formula is one word. */
    static sameSlot(a, b) {
        return !!a && !!b && a.node === b.node && a.kind === b.kind &&
               (a.index || 0) === (b.index || 0);
    }

    static copySlot(slot) {
        return slot ? { node: slot.node, kind: slot.kind, index: slot.index }
                    : null;
    }

    /* Space grows the selection by tree ancestors, including an outer call
     * such as `sqrt(…)` whose leaves alone would only name its argument.
     * `selectionNode` holds that outer node while `selectionHold` keeps the
     * leaf range that shows it, so a later click or edit drops it naturally. */
    static expandSelection(view) {
        if (!view.ast)
            return;
        const firstCycle = !view.spaceStart;
        if (firstCycle) {
            view.spaceStart = {
                anchor: MathEditUI.copySlot(view.anchor),
                cursor: MathEditUI.copySlot(view.cursor),
                caret: view.caret || 0,
                selectionNode: view.selectionNode || null,
                selectionHold: view.selectionHold
                    ? { anchor: MathEditUI.copySlot(view.selectionHold.anchor),
                        cursor: MathEditUI.copySlot(view.selectionHold.cursor),
                        caret: view.selectionHold.caret || 0 }
                    : null
            };
        }
        if (!view.anchor || !view.cursor) {
            const last = MathEdit.lastLeaf(view.ast);
            if (last) {
                const slot = { node: last,
                               kind: last.type === "empty" ? "empty" : "leaf" };
                view.cursor = MathEditUI.copySlot(slot);
                view.anchor = MathEditUI.copySlot(slot);
            }
        }
        let node = view.selectionTarget();
        if (!node) {
            const last = MathEdit.lastLeaf(view.ast);
            if (last) {
                const slot = { node: last,
                               kind: last.type === "empty" ? "empty" : "leaf" };
                view.cursor = MathEditUI.copySlot(slot);
                view.anchor = MathEditUI.copySlot(slot);
                node = last;
            }
        }
        if (!node)
            node = view.ast;
        const parent = MathEdit.parentOf(view.ast, node);
        /* An assignment, a trailing `=` and a conversion are envelopes around
         * an expression, not an expression of their own: Space must leave a
         * value selected so a typed unit or operator still applies to it. */
        if (!parent || parent.type === "assign" || parent.type === "eval") {
            view.resetSpaceCycle();
            return;
        }
        const first = MathEdit.firstLeaf(parent);
        const last = MathEdit.lastLeaf(parent);
        if (!first || !last) {
            view.resetSpaceCycle();
            return;
        }
        const anchor = { node: first,
                         kind: first.type === "empty" ? "empty" : "leaf" };
        const cursor = { node: last,
                         kind: last.type === "empty" ? "empty" : "leaf" };
        view.anchor = anchor;
        view.cursor = cursor;
        view.caret = MathEdit.textOf(last).length;
        view.selectionNode = parent;
        view.selectionHold = { anchor: MathEditUI.copySlot(anchor),
                               cursor: MathEditUI.copySlot(cursor),
                               caret: view.caret };
        view.updateMatrixTools();
        view.MathCanvas.Redraw();
    }

    static resetSpaceCycle(view) {
        const start = view.spaceStart;
        view.spaceStart = null;
        view.selectionNode = null;
        view.selectionHold = null;
        if (!start)
            return;
        view.anchor = start.anchor;
        view.cursor = start.cursor;
        view.caret = start.caret || 0;
        if (start.selectionNode &&
            MathEdit.contains(view.ast, start.selectionNode)) {
            view.selectionNode = start.selectionNode;
            view.selectionHold = start.selectionHold;
        }
        view.updateMatrixTools();
        view.MathCanvas.Redraw();
    }

    /* The caret after a character just typed into a new region. */
    static caretToEnd(view) {
        const box = view.ast
                  ? MathLayout.layoutTree(view.ast, undefined, view.mathStyle())
                  : null;
        if (!box)
            return;
        let last = null;
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.kind === "leaf" || slot.kind === "empty")
                last = slot;
        }
        if (!last)
            return;
        view.spaceStart = null;
        view.selectionNode = null;
        view.selectionHold = null;
        view.cursor = { node: last.node, kind: last.kind,
                        index: last.index };
        view.anchor = view.cursor;
        view.caret = MathEdit.textOf(last.node).length;
        view.MathCanvas.Redraw();
    }

    static findCursorSlot(view, box) {
        if (!view.cursor || !box)
            return null;
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.node === view.cursor.node && slot.kind === view.cursor.kind &&
                slot.index === view.cursor.index)
                return slot;
        }
        return null;
    }

    static moveCursor(view, delta, extend) {
        if (!view.editorBox && !view.ast)
            return;
        const collect = () => {
            const out = [];
            for (let i = 0; i < view.editorBox.slots.length; i++) {
                const slot = view.editorBox.slots[i];
                if (slot.kind === "leaf" || slot.kind === "empty")
                    out.push(slot);
            }
            /* row by row: two slots whose middles are within half a height
             * share a row, whatever their own tops (a written cell and an
             * empty one are not the same height), and go left to right */
            out.sort((a, b) => {
                const ma = a.y + (a.h || 0) / 2, mb = b.y + (b.h || 0) / 2;
                if (Math.abs(ma - mb) < Math.min(a.h || 1, b.h || 1) / 2)
                    return a.x - b.x;
                return ma - mb;
            });
            return out;
        };
        const find = (list) => {
            for (let i = 0; i < list.length; i++)
                if (view.cursor && list[i].node === view.cursor.node &&
                    list[i].kind === view.cursor.kind)
                    return i;
            return -1;
        };
        let slots = view.editorBox ? collect() : [];
        let at = find(slots);
        /* typed faster than the canvas redraws: the slots are the last
         * drawing's, without the cell just written; lay it out again */
        if (at < 0 && view.ast) {
            view.editorBox = MathLayout.layoutTree(view.ast, undefined, view.mathStyle());
            slots = view.editorBox ? collect() : [];
            at = find(slots);
        }
        if (!slots.length)
            return;
        if (at < 0)
            at = 0;
        at += delta;
        if (at < 0)
            at = 0;
        if (at >= slots.length)
            at = slots.length - 1;
        view.spaceStart = null;
        view.selectionNode = null;
        view.selectionHold = null;
        view.cursor = { node: slots[at].node, kind: slots[at].kind,
                        index: slots[at].index };
        if (!extend)
            view.anchor = view.cursor;
        view.caret = view.caretEnd(view.cursor);
        view.updateMatrixTools();
        view.MathCanvas.Redraw();
    }

    /* ---------------------------------------------------------- selection */

    static slotIndex(view, slots, cursor) {
        if (!cursor)
            return -1;
        for (let i = 0; i < slots.length; i++)
            if (slots[i].node === cursor.node && slots[i].kind === cursor.kind &&
                slots[i].index === cursor.index)
                return i;
        return -1;
    }

    static selectedSlots(view, box) {
        if (!box)
            return [];
        const slots = [];
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.kind === "leaf" || slot.kind === "empty")
                slots.push(slot);
        }
        slots.sort((a, b) => (a.y - b.y) || (a.x - b.x));

        const focus = view.slotIndex(slots, view.cursor);
        if (focus < 0)
            return [];
        const anchor = view.slotIndex(slots, view.anchor);
        if (anchor < 0)
            return [slots[focus]];

        const from = Math.min(anchor, focus);
        const to = Math.max(anchor, focus);
        return slots.slice(from, to + 1);
    }

    static selectionTarget(view) {
        const hold = view.selectionHold;
        if (view.selectionNode && hold && view.anchor && view.cursor &&
            MathEdit.contains(view.ast, view.selectionNode) &&
            MathEditUI.sameSlot(view.anchor, hold.anchor) &&
            MathEditUI.sameSlot(view.cursor, hold.cursor) &&
            (view.caret || 0) === (hold.caret || 0))
            return view.selectionNode;
        const a = MathEdit.target(view.anchor || view.cursor);
        const b = MathEdit.target(view.cursor);
        if (!a)
            return b || null;
        if (!b)
            return a;
        if (a === b)
            return a;
        return MathEdit.commonAncestor(view.ast, a, b) || b;
    }

    /* The wrapper slot a held selection covers, so the canvas can outline
     * `sqrt(…)`, `(…)` or `|…|` when the whole expression is selected. */
    static selectionFrame(view, box) {
        if (!box || !view.selectionNode || !view.selectionHold)
            return null;
        const target = MathEditUI.selectionTarget(view);
        if (!target || target !== view.selectionNode)
            return null;
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.node === target &&
                (slot.kind === "root.content" ||
                 slot.kind === "paren.content" ||
                 slot.kind === "abs.content"))
                return slot.outer || slot;
        }
        return null;
    }

    /* The names and numbers the editing lines cover, for the Equation
     * format dialog.  A caret with no selection covers its own leaf. */
    static selectionStyles(view) {
        const names = [], numbers = [];
        const target = view.selectionTarget() || view.ast;
        const visit = (node) => {
            if (!node)
                return;
            if (node.type === "sym") {
                if (names.indexOf(node.name) < 0)
                    names.push(node.name);
                return;
            }
            if (node.type === "num") {
                if (numbers.indexOf(node.text) < 0)
                    numbers.push(node.text);
                return;
            }
            if (node.type === "call") {
                if (names.indexOf(node.name) < 0)
                    names.push(node.name);
                for (let i = 0; i < node.args.length; i++)
                    visit(node.args[i]);
                return;
            }
            if (node.type === "assign") {
                const open = node.lhs.indexOf("(");
                const name = open >= 0 ? node.lhs.slice(0, open) : node.lhs;
                if (name && names.indexOf(name) < 0)
                    names.push(name);
                visit(node.value);
                return;
            }
            if (node.type === "binary") {
                visit(node.left);
                visit(node.right);
                return;
            }
            if (node.type === "unary" || node.type === "postfix" ||
                node.type === "eval") {
                visit(node.arg || node.value);
                return;
            }
            if (node.type === "group") {
                visit(node.value);
                return;
            }
            if (node.type === "subscript") {
                visit(node.arg);
                visit(node.sub);
                return;
            }
            if (node.type === "matrix") {
                for (let r = 0; r < node.rows.length; r++)
                    for (let c = 0; c < node.rows[r].length; c++)
                        visit(node.rows[r][c]);
            }
        };
        visit(target);
        return { names: names, numbers: numbers };
    }

    static styleOfSelection(view) {
        const selected = view.selectionStyles();
        if (selected.names.length) {
            const styles = view.data && view.data.nameStyles;
            return styles && styles[selected.names[0]]
                 ? styles[selected.names[0]] : "Variables";
        }
        if (selected.numbers.length) {
            const styles = view.data && view.data.numberStyles;
            return styles && styles[selected.numbers[0]]
                 ? styles[selected.numbers[0]] : "Constants";
        }
        return "Variables";
    }

    static StyleChanged(view) {
        view.resizeEditor();
        view.resizePreview();
        view.Preview.Redraw();
        view.MathCanvas.Redraw();
        view.ResultView.Redraw();
    }

    /* ------------------------------------------------------------ editor */

    static caretEnd(view, cursor) {
        return cursor && cursor.kind === "leaf"
             ? MathEdit.textOf(cursor.node).length : 0;
    }

    static caretFromPoint(view, slot, x) {
        if (!slot || slot.kind !== "leaf")
            return 0;
        const length = MathEdit.textOf(slot.node).length;
        if (!length || slot.w <= 0)
            return length;
        const origin = view.editorAt;
        /* At 100% the canvas and the layout share their pixels; at another
         * zoom the click has to be brought into the layout's coordinates. */
        const sx = origin && (view.zoom || 1) !== 1
                 ? (x - origin.x) / origin.scale : x;
        const ratio = (sx - slot.x) / slot.w;
        let at = Math.round(ratio * length);
        if (at < 0) at = 0;
        if (at > length) at = length;
        return at;
    }

    static caretX(view, p, slot, caret) {
        if (!slot || !slot.text || !slot.font)
            return slot ? slot.x : 0;
        const length = MathEdit.textOf(slot.node).length;
        let at = caret;
        if (at < 0) at = 0;
        if (at > length) at = length;
        if (slot.markup)
            return slot.x + (at >= length ? slot.w : 0);
        p.Font = slot.font;
        return slot.x + p.TextWidth(slot.text.slice(0, at)) *
                        (slot.scale === undefined ? 1 : slot.scale);
    }

    /* The 2D canvas and its input live in MathCanvasUI.js. */
}
