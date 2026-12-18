/*
 * MathCanvasUI -- the 2D formula editor's canvas: drawing it, slots and hit
 * testing, handle dragging, moving and copying nodes, and the pointer and
 * keyboard handling.  Each function takes the MathRegion as `view`; the
 * region keeps methods of the same names for its canvas widget.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class MathCanvasUI {

    static MathCanvas_Draw(view, p, width, height) {
        if (!view.ast)
            return;
        const zoom = view.zoom || 1;
        const viewWidth = width / zoom, viewHeight = height / zoom;
        const box = MathLayout.layoutTree(view.ast,
                                          MathLayout.painterMeasure(p),
                                          view.mathStyle());
        view.editorBox = box;

        p.Push();
        p.Scale(zoom);
        const at = MathLayout.drawBox(p, box, 4, 3,
                                      viewWidth - 8, viewHeight - 6);
        view.editorAt = at ? { scale: at.scale * zoom,
                               x: at.x * zoom, y: at.y * zoom } : null;
        if (!at) {
            p.Pop();
            return;
        }

        if (view.inlineResult) {
            const result = MathLayout.layout(view.inlineResult, undefined,
                                             view.resultStyle());
            if (result) {
                const rx = at.x + box.w * at.scale + 10;
                const ry = at.y + (box.axis - result.axis) * at.scale;
                const resultStyle = view.resultStyle();
                if (view.data && view.data.error)
                    resultStyle.color = "#a51d2d";
                else if (view.data &&
                         (view.data.warning || Document.isStale(view.data)))
                    resultStyle.color = "#8a6d00";
                MathLayout.draw(p, rx, ry, view.inlineResult,
                                Math.max(40, viewWidth - rx - 4),
                                result.h + 4, resultStyle);
            }
        }

        const focus = view.findCursorSlot(box) || view.firstSlot(box);
        /* a dialog's several fields: only the one with the focus shows its
         * caret (`MathField`) */
        if (!focus || (view.quietCaret && !view.MathCanvas.Focused)) {
            p.Pop();
            return;
        }

        const selected = view.selectedSlots(box);
        const frame = view.selectionFrame ? view.selectionFrame(box) : null;
        if (frame) {
            p.Color = "rgba(53,132,228,0.10)";
            p.Rectangle(at.x + frame.x * at.scale,
                        at.y + frame.y * at.scale,
                        Math.max(2, frame.w * at.scale),
                        Math.max(12, frame.h * at.scale));
            p.Fill();
        }

        p.Color = "rgba(53,132,228,0.12)";
        for (let i = 0; i < selected.length; i++) {
            const slot = selected[i];
            p.Rectangle(at.x + slot.x * at.scale,
                        at.y + slot.y * at.scale,
                        Math.max(2, slot.w * at.scale),
                        Math.max(12, slot.h * at.scale));
            p.Fill();
        }
        if (frame) {
            p.Color = "#3574e2";
            p.LineWidth = 1.2;
            p.Rectangle(at.x + frame.x * at.scale,
                        at.y + frame.y * at.scale,
                        Math.max(2, frame.w * at.scale),
                        Math.max(12, frame.h * at.scale));
            p.Stroke();
        }

        let caretX = 0, caretY = 0, caretH = 12;
        if (focus.kind === "binary.op" || focus.kind === "fraction.op" ||
            focus.kind === "eval.op") {
            p.Color = "rgba(53,132,228,0.20)";
            p.Rectangle(at.x + focus.x * at.scale,
                        at.y + focus.y * at.scale,
                        Math.max(4, focus.w * at.scale),
                        Math.max(8, focus.h * at.scale));
            p.Fill();
            p.Color = "#3574e2";
            p.LineWidth = 1.2;
            p.Rectangle(at.x + focus.x * at.scale,
                        at.y + focus.y * at.scale,
                        Math.max(4, focus.w * at.scale),
                        Math.max(8, focus.h * at.scale));
            p.Stroke();
            caretX = at.x + focus.x * at.scale;
            caretY = at.y + focus.y * at.scale;
            caretH = Math.max(8, focus.h * at.scale);
        } else {
            const y = at.y + focus.y * at.scale;
            const h = Math.max(12, focus.h * at.scale);
            const caret = focus.kind === "leaf"
                        ? Math.min(view.caret, MathEdit.textOf(focus.node).length)
                        : 0;
            const cx = at.x + view.caretX(p, focus, caret) * at.scale;
            p.Color = "#3574e2";
            p.LineWidth = 1.5;
            p.MoveTo(cx, y + 1);
            p.LineTo(cx, y + h - 1);
            p.Stroke();
            caretX = cx;
            caretY = y;
            caretH = h;
            /* What the input method is still composing is drawn at the
             * caret, underlined, and is not part of the formula yet. */
            const preedit = view.preedit && view.preedit.text
                          ? String(view.preedit.text) : "";
            if (preedit) {
                const style = view.mathStyle();
                const chosen = MathLayout.fontName(style.variables,
                                                   "variables");
                p.Font = chosen ? MathLayout.fontFor(chosen) : "STIX Two Math 11";
                const pw = p.TextWidth(preedit);
                const ph = Math.max(12, p.TextHeight(preedit));
                const px = cx + 4, py = y - 2;
                p.Color = "rgba(53,132,228,0.10)";
                p.Rectangle(px - 1, py - 1, pw + 6, ph + 2);
                p.Fill();
                p.Color = "#1c1c1c";
                p.Text(preedit, px + 2, py);
                p.Color = "#3574e2";
                p.LineWidth = 1;
                p.MoveTo(px, py + ph + 1);
                p.LineTo(px + pw + 4, py + ph + 1);
                p.Stroke();
            }
        }
        if (view.MathCanvas.SetCaret)
            view.MathCanvas.SetCaret(Math.round(caretX * zoom),
                                     Math.round(caretY * zoom), 1,
                                     Math.max(1, Math.round(caretH * zoom)));

        view.selectionHandles = [];
        if (selected.length > 1) {
            const first = selected[0];
            const last = selected[selected.length - 1];
            const handles = [
                { kind: "start",
                  x: at.x + first.x * at.scale,
                  y: at.y + (first.y + first.h / 2) * at.scale },
                { kind: "end",
                  x: at.x + (last.x + last.w) * at.scale,
                  y: at.y + (last.y + last.h / 2) * at.scale }
            ];
            p.Color = "#3574e2";
            for (let i = 0; i < handles.length; i++) {
                const handle = handles[i];
                p.Rectangle(handle.x - 4, handle.y - 4, 8, 8);
                p.Fill();
            }
            /* Hit-tested in the canvas' own pixels, not the layout's. */
            view.selectionHandles = handles.map((handle) =>
                ({ kind: handle.kind,
                   x: handle.x * zoom, y: handle.y * zoom }));
        }

        if (view.moving && view.dropSlot) {
            const drop = view.dropSlot;
            p.Color = view.copying ? "#2ec27e" : "#e5a50a";
            p.LineWidth = 2;
            p.Rectangle(at.x + drop.x * at.scale,
                        at.y + drop.y * at.scale,
                        Math.max(4, drop.w * at.scale),
                        Math.max(12, drop.h * at.scale));
            p.Stroke();
        }

        if (view.moving && view.dragNode && view.dragAt) {
            const ghost = MathLayout.layoutTree(view.dragNode,
                                                MathLayout.painterMeasure(p),
                                                view.mathStyle());
            if (ghost) {
                const gx = (view.dragAt.x + 12) / zoom;
                const gy = view.dragAt.y / zoom - ghost.h / 2;
                const color = view.copying ? "46,194,126" : "53,132,228";
                p.Color = "rgba(" + color + ",0.14)";
                p.Rectangle(gx - 4, gy - 2, ghost.w + 14, ghost.h + 6);
                p.Fill();
                p.Color = "rgba(" + color + ",0.65)";
                p.LineWidth = 1;
                p.Rectangle(gx - 4, gy - 2, ghost.w + 14, ghost.h + 6);
                p.Stroke();
                MathLayout.drawBox(p, ghost, gx, gy,
                                   ghost.w + 8, ghost.h + 4);
            }
        }
        p.Pop();
    }

    static firstSlot(view, box) {
        if (!box)
            return null;
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === "leaf" || box.slots[i].kind === "empty")
                return box.slots[i];
        return box.slots.length ? box.slots[0] : null;
    }

    static slotAtPoint(view, x, y) {
        if (!view.editorBox || !view.editorAt)
            return null;
        const sx = (x - view.editorAt.x) / view.editorAt.scale;
        const sy = (y - view.editorAt.y) / view.editorAt.scale;
        const exact = MathLayout.slotInBox(view.editorBox, sx, sy);
        if (exact && MathEdit.target(exact))
            return exact;
        return view.slotNearPoint(x, y);
    }

    static slotNearPoint(view, x, y) {
        if (!view.editorBox || !view.editorAt)
            return null;
        const sx = (x - view.editorAt.x) / view.editorAt.scale;
        const sy = (y - view.editorAt.y) / view.editorAt.scale;
        let best = null;
        let bestDistance = 0;
        for (let i = 0; i < view.editorBox.slots.length; i++) {
            const slot = view.editorBox.slots[i];
            if (!MathEdit.target(slot))
                continue;
            const cx = slot.x + slot.w / 2;
            const cy = slot.y + slot.h / 2;
            const distance = (cx - sx) * (cx - sx) + (cy - sy) * (cy - sy);
            if (!best || distance < bestDistance) {
                best = slot;
                bestDistance = distance;
            }
        }
        return best;
    }

    static handleAt(view, x, y) {
        for (let i = 0; i < view.selectionHandles.length; i++) {
            const handle = view.selectionHandles[i];
            if (Math.abs(x - handle.x) <= 7 && Math.abs(y - handle.y) <= 7)
                return handle.kind;
        }
        return null;
    }

    static MathCanvas_MouseDown(view, x, y, button, ctrl, shift) {
        const handle = view.handleAt(x, y);
        if (handle) {
            view.resizing = handle;
            view.dragging = false;
            view.MathCanvas.SetFocus();
            return;
        }
        const slot = view.slotAtPoint(x, y);
        if (!slot)
            return;
        view.spaceStart = null;
        view.selectionNode = null;
        view.selectionHold = null;
        view.cursor = { node: slot.node, kind: slot.kind, index: slot.index };
        view.caret = view.caretFromPoint(slot, x);
        if (!shift || !view.anchor)
            view.anchor = view.cursor;
        view.updateMatrixTools();
        view.MathCanvas.SetFocus();

        /* **Ctrl+click a defined name goes to its definition; Ctrl+drag
         * still moves it.**  The press waits: a movement starts the drag, a
         * release without one asks the paper. */
        if (ctrl && !shift && view.onDefinition) {
            const source = view.selectionTarget();
            const name = source && (source.type === "sym" || source.type === "call")
                       ? source.name : "";

            if (name && view.definitionOf && view.definitionOf(name)) {
                view.pendingDefinition = { name: name, source: source,
                                           x: x, y: y };
                view.MathCanvas.Redraw();
                return;
            }
        }
        if (ctrl) {
            const source = view.selectionTarget();
            if (source) {
                view.moving = true;
                view.copying = shift === true;
                view.dragNode = source;
                view.dropSlot = null;
                view.dragAt = { x: x, y: y };
                view.dragging = false;
            }
        } else {
            view.dragging = true;
        }
        view.MathCanvas.Redraw();
    }

    static MathCanvas_MouseMove(view, x, y) {
        if (view.pendingDefinition) {
            const pending = view.pendingDefinition;
            if (Math.abs(x - pending.x) + Math.abs(y - pending.y) > 3) {
                view.pendingDefinition = null;
                view.moving = true;
                view.copying = false;
                view.dragNode = pending.source;
                view.dropSlot = null;
                view.dragAt = { x: x, y: y };
                view.dragging = false;
            }
        }
        if (!view.resizing && !view.moving && !view.dragging) {
            const help = view.hoverHelpAt(x, y);
            const want = help || view.baseTooltip || "";
            if (view.MathCanvas.Tooltip !== want)
                view.MathCanvas.Tooltip = want;
        }
        if (view.resizing) {
            const slot = view.slotAtPoint(x, y);
            if (!slot)
                return;
            const cursor = { node: slot.node, kind: slot.kind, index: slot.index };
            if (view.resizing === "start")
                view.anchor = cursor;
            else
                view.cursor = cursor;
            view.caret = view.caretFromPoint(slot, x);
            view.updateMatrixTools();
            view.MathCanvas.Redraw();
            return;
        }
        if (view.moving) {
            view.dragAt = { x: x, y: y };
            view.dropSlot = view.slotAtPoint(x, y) || view.slotNearPoint(x, y);
            view.MathCanvas.Redraw();
            return;
        }
        if (!view.dragging)
            return;
        const slot = view.slotAtPoint(x, y);
        if (!slot)
            return;
        if (view.cursor && view.cursor.node === slot.node &&
            view.cursor.kind === slot.kind && view.cursor.index === slot.index)
            return;
        view.cursor = { node: slot.node, kind: slot.kind, index: slot.index };
        view.caret = view.caretFromPoint(slot, x);
        view.updateMatrixTools();
        view.MathCanvas.Redraw();
    }

    static MathCanvas_MouseUp(view, x, y) {
        if (view.pendingDefinition) {
            const name = view.pendingDefinition.name;
            view.pendingDefinition = null;
            if (view.onDefinition)
                view.onDefinition(name);
            view.MathCanvas.SetFocus();
            view.MathCanvas.Redraw();
            return;
        }
        if (view.resizing) {
            view.resizing = null;
            view.MathCanvas.Redraw();
            return;
        }
        if (view.moving) {
            const source = view.dragNode;
            const slot = view.dropSlot || view.slotAtPoint(x, y) ||
                         view.slotNearPoint(x, y);
            const copying = view.copying;
            view.moving = false;
            view.copying = false;
            view.dragNode = null;
            view.dropSlot = null;
            view.dragAt = null;
            if (source && slot) {
                if (copying)
                    view.copyNode(source, slot);
                else
                    view.moveNode(source, slot);
            }
            view.MathCanvas.SetFocus();
            view.MathCanvas.Redraw();
            return;
        }
        view.dragging = false;
    }

    static MathCanvas_MouseCancel(view) {
        view.pendingDefinition = null;
        view.pan = null;
    }

    static moveNode(view, source, slot) {
        const destination = MathEdit.target(slot);
        const before = view.ast ? MathAst.source(view.ast) : "";
        const result = MathEdit.move(view.ast, source, destination);
        if (!result)
            return;
        view.recordEdit(before);
        view.ast = result.root;
        const leaf = MathEdit.firstLeaf(result.source);
        view.cursor = leaf ? { node: leaf,
                               kind: leaf.type === "empty" ? "empty" : "leaf" }
                           : null;
        view.anchor = view.cursor;
        view.caret = view.caretEnd(view.cursor);
        view.syncFromAst();
    }

    static copyNode(view, source, slot) {
        const destination = MathEdit.target(slot);
        const before = view.ast ? MathAst.source(view.ast) : "";
        const result = MathEdit.copy(view.ast, source, destination);
        if (!result)
            return;
        view.recordEdit(before);
        view.ast = result.root;
        const leaf = MathEdit.firstLeaf(result.source);
        view.cursor = leaf ? { node: leaf,
                               kind: leaf.type === "empty" ? "empty" : "leaf" }
                           : null;
        view.anchor = view.cursor;
        view.syncFromAst();
    }

    /* An input method's committed text: one character, an accented letter
     * after a dead key, or a composition's answer.  Single characters take
     * the same road as KeyPress (a printable key no longer reaches KeyPress
     * while InputMethod is on), mapping operators back to their key names. */
    static MathCanvas_TextInput(view, text) {
        if (view.mode !== "2d" || !text)
            return false;
        const named = {
            " ": "space", "+": "plus", "-": "minus", "*": "asterisk",
            "/": "slash", "\\": "backslash", "^": "asciicircum",
            ".": "period", "=": "equal", ":": "colon",
            "(": "parenleft", ")": "parenright", "[": "bracketleft",
            "]": "bracketright", ",": "comma", ";": "semicolon",
            "'": "apostrophe", "_": "underscore", "\"": "quotedbl",
            "!": "exclam", "?": "question", "@": "at", "#": "numbersign",
            "$": "dollar", "%": "percent", "&": "ampersand",
            "{": "braceleft", "}": "braceright", "<": "less", ">": "greater",
            "|": "bar", "~": "asciitilde", "`": "grave"
        };
        view.preedit = null;
        for (const character of String(text)) {
            const key = Dictionary.Has(named, character)
                      ? Dictionary.Get(named, character) : character;
            MathCanvasUI.MathCanvas_KeyPress(view, key, false, false, false);
        }
        return true;
    }

    static MathCanvas_Preedit(view, text, cursor) {
        view.preedit = text ? { text: String(text), cursor: cursor } : null;
        view.MathCanvas.Redraw();
    }

    static MathCanvas_KeyPress(view, key, ctrl, shift, alt) {
        if (view.mode !== "2d")
            return false;
        const rawKey = key;
        const keypad = rawKey.indexOf("KP_") === 0;
        key = MathEdit.normalizeKey(rawKey);
        /* a selection Space made: a name typed now multiplies it */
        const spaced = !!view.spaceStart;
        if (key !== "space")
            view.spaceStart = null;

        /* A completion list keeps the keyboard: arrows walk it, Return or
         * Tab takes the word, Escape only closes it. */
        if (view.completeOpen) {
            if (key === "Escape") {
                view.closeCompletion();
                return true;
            }
            if (key === "Up" || key === "Down") {
                const count = view.completeItems ? view.completeItems.length : 0;
                if (count) {
                    view.completeAt = (view.completeAt +
                                       (key === "Down" ? 1 : count - 1)) % count;
                    view.completeMoved = true;
                    view.completeList.Index = view.completeAt;
                }
                return true;
            }
            /* Return on a word that is complete already (`kg`, which `kgf`
             * extends) keeps it and goes on as Return does; Tab, or an
             * arrow first, takes the offer */
            const word = key === "Return" && !view.completeMoved ? view.currentWord() : null;
            const whole = word && view.completion.indexOf(word.text) >= 0;
            if (!whole && (key === "Return" || key === "Tab" ||
                           key === "ISO_Left_Tab")) {
                view.applyCompletion(view.completeAt);
                return true;
            }
            view.closeCompletion();
        }
        if (ctrl && key === "space") {
            view.offerCompletion(true);
            return true;
        }

        if (ctrl && (key === "z" || key === "Z")) {
            if (shift) {
                if (view.onRedo)
                    view.onRedo();
                else
                    view.redoEdit();
            } else {
                if (view.onUndo)
                    view.onUndo();
                else
                    view.undoEdit();
            }
            return true;
        }
        if (ctrl && (key === "y" || key === "Y")) {
            if (view.onRedo)
                view.onRedo();
            else
                view.redoEdit();
            return true;
        }

        if (ctrl && (key === "c" || key === "C")) {
            view.copySelection();
            return true;
        }
        if (ctrl && (key === "x" || key === "X")) {
            view.cutSelection();
            return true;
        }
        if (ctrl && (key === "v" || key === "V")) {
            view.pasteSelection();
            return true;
        }
        if (ctrl && !shift && (key === "g" || key === "G")) {
            view.greek();
            return true;
        }
        if (ctrl && shift && (key === "p" || key === "P")) {
            view.insertPi();
            return true;
        }
        /* Ctrl+. is Mathcad's symbolic evaluation, `→` */
        if (ctrl && !shift && key === "period") {
            view.evaluate("→");
            return true;
        }

        /* Leave the form's shortcuts alone: Ctrl+S, Ctrl+O and the rest are
         * not text typed into the formula.  A keypad key sometimes arrives
         * with a synthetic Alt from the keymap; it is still a digit. */
        if (ctrl || (alt && !keypad))
            return false;

        if (key === "Escape") {
            if (view.onBareEscape) {
                view.onBareEscape();
                return true;
            }
            view.setMode("text");
            view.Input.SetFocus();
            return true;
        }
        if (key === "Return") {
            if (view.onCommit) {
                view.onCommit();
                return true;
            }
            return false;
        }
        if (key === "space" && view.ast) {
            /* a lone name and a space is prose; a lone number and a space
             * is waiting for its unit (`2 kg`) */
            if (view.isSingleLeaf() && view.ast.type !== "num" &&
                view.onToText) {
                view.onToText();
                return true;
            }
            view.expandSelection();
            return true;
        }
        if (key === "Insert") {
            if (view.cursor && view.cursor.kind === "leaf") {
                view.selectionNode = null;
                view.selectionHold = null;
                const length = MathEdit.textOf(view.cursor.node).length;
                view.caret = view.caret === 0 ? length : 0;
                view.MathCanvas.Redraw();
                return true;
            }
        }
        if (key === "backslash") {
            view.wrapSelected("sqrt");
            return true;
        }
        /* Home and End: the formula's first place, caret at its start,
         * and its last, caret at its end; with Shift the selection grows */
        if (key === "Home" || key === "End") {
            view.moveCursor(key === "Home" ? -Infinity : Infinity, shift === true);
            if (key === "Home") {
                view.caret = 0;
                view.MathCanvas.Redraw();
            }
            return true;
        }
        if ((key === "Left" || key === "Right") && view.cursor &&
            view.cursor.kind === "leaf") {
            const length = MathEdit.textOf(view.cursor.node).length;
            if (key === "Left" && view.caret > 0) {
                view.selectionNode = null;
                view.selectionHold = null;
                view.caret--;
                view.MathCanvas.Redraw();
                return true;
            }
            if (key === "Right" && view.caret < length) {
                view.selectionNode = null;
                view.selectionHold = null;
                view.caret++;
                view.MathCanvas.Redraw();
                return true;
            }
        }
        if (key === "Left" || key === "Right" || key === "Up" || key === "Down" ||
            key === "Tab" || key === "ISO_Left_Tab") {
            view.moveCursor(key === "Left" || key === "Up" || key === "ISO_Left_Tab" ? -1 : 1,
                            shift === true);
            return true;
        }
        if ((key === "BackSpace" || key === "Delete") && view.cursor &&
            (view.cursor.kind === "assign.lhs" ||
             view.cursor.kind === "assign.name" ||
             view.cursor.kind === "assign.param")) {
            view.recordEdit();
            const assign = MathEdit.target(view.cursor);
            if (view.cursor.kind === "assign.param")
                MathEdit.parameterEdit(assign, view.cursor.index || 0, "", true);
            else
                MathEdit.nameEdit(view.ast, assign, "", true);
            view.syncFromAst();
            return true;
        }
        if (key === "BackSpace" || key === "Delete") {
            const target = view.selectionTarget();
            if (!target)
                return true;

            const targetText = MathEdit.textOf(target);
            const atEnd = view.caret >= targetText.length;

            /* A group's parentheses go as a pair: Backspace at the first
             * character, Delete at the last, takes both away and leaves the
             * expression. */
            let group = null, node = target;
            while (node && node !== view.ast) {
                const parent = MathEdit.parentOf(view.ast, node);
                if (parent && parent.type === "group") {
                    group = parent;
                    break;
                }
                node = parent;
            }
            if (group &&
                ((key === "BackSpace" && view.caret === 0 &&
                  MathEdit.firstLeaf(group.value) === target) ||
                 (key === "Delete" && atEnd &&
                  MathEdit.lastLeaf(group.value) === target))) {
                view.recordEdit();
                view.ast = MathEdit.replace(view.ast, group, group.value);
                view.cursor = view.firstCursor();
                view.anchor = view.cursor;
                view.caret = 0;
                view.syncFromAst();
                return true;
            }

            /* Just after an operator (or just before it) Backspace/Delete
             * puts the editing line on the sign, so typing replaces it; a
             * second Backspace deletes it.  A conversion's `to` is such a
             * sign; its empty target has no text to put the line before. */
            if (view.cursor &&
                (view.cursor.kind === "leaf" || view.cursor.kind === "empty") &&
                target.type !== "empty") {
                let node = target;
                let parent = MathEdit.parentOf(view.ast, node);
                while (parent) {
                    if (parent.type === "binary" &&
                        ((key === "BackSpace" && view.caret === 0 &&
                          parent.right &&
                          MathEdit.firstLeaf(parent.right) === target) ||
                         (key === "Delete" && atEnd &&
                          parent.left &&
                          MathEdit.lastLeaf(parent.left) === target))) {
                        view.cursor = { node: parent,
                                        kind: parent.op === "/"
                                              ? "fraction.op" : "binary.op" };
                        view.anchor = view.cursor;
                        view.caret = 0;
                        view.updateMatrixTools();
                        view.MathCanvas.Redraw();
                        return true;
                    }
                    if (parent.type === "convert" &&
                        ((key === "BackSpace" && view.caret === 0 &&
                          parent.unit &&
                          MathEdit.firstLeaf(parent.unit) === target) ||
                         (key === "Delete" && atEnd &&
                          parent.value &&
                          MathEdit.lastLeaf(parent.value) === target))) {
                        view.cursor = { node: parent, kind: "convert.op" };
                        view.anchor = view.cursor;
                        view.caret = 0;
                        view.updateMatrixTools();
                        view.MathCanvas.Redraw();
                        return true;
                    }
                    if (parent === view.ast)
                        break;
                    node = parent;
                    parent = MathEdit.parentOf(view.ast, node);
                }
            }

            /* An operator the cursor sits on: take the operator away and
             * keep the side the caret came from. */
            if (view.cursor &&
                (view.cursor.kind === "binary.op" ||
                 view.cursor.kind === "fraction.op" ||
                 view.cursor.kind === "eval.op" ||
                 view.cursor.kind === "convert.op")) {
                const node = view.cursor.node;
                if (node && node.type === "eval") {
                    view.recordEdit();
                    view.ast = MathEdit.replace(view.ast, node, node.value);
                    view.cursor = view.firstCursor();
                    view.anchor = view.cursor;
                    view.caret = 0;
                    view.syncFromAst();
                    return true;
                }
                if (node && node.type === "convert") {
                    view.recordEdit();
                    view.ast = MathEdit.replace(view.ast, node,
                                                node.value || MathEdit.empty());
                    view.cursor = view.firstCursor();
                    view.anchor = view.cursor;
                    view.caret = 0;
                    view.syncFromAst();
                    return true;
                }
                if (node && node.type === "binary") {
                    const keep = key === "BackSpace" ? node.left : node.right;
                    view.recordEdit();
                    view.ast = MathEdit.replace(view.ast, node,
                                                keep || MathEdit.empty());
                    view.cursor = view.firstCursor();
                    view.anchor = view.cursor;
                    view.caret = 0;
                    view.syncFromAst();
                    return true;
                }
            }

            /* Backspace in the empty side of a binary removes the sign and
             * leaves the other side: this is how `1 + 2 =` loses its `=`.  A
             * conversion with no target yet loses its `to` the same way. */
            if (target.type === "empty") {
                const parent = MathEdit.parentOf(view.ast, target);
                if (parent && parent.type === "binary" &&
                    ((key === "BackSpace" && parent.right === target) ||
                     (key === "Delete" && parent.left === target))) {
                    const keep = parent.right === target ? parent.left
                                                          : parent.right;
                    view.recordEdit();
                    view.ast = MathEdit.replace(view.ast, parent,
                                                keep || MathEdit.empty());
                    view.cursor = view.firstCursor();
                    view.anchor = view.cursor;
                    view.caret = 0;
                    view.syncFromAst();
                    return true;
                }
                if (parent && parent.type === "convert" &&
                    ((key === "BackSpace" && parent.unit === target) ||
                     (key === "Delete" && parent.value === target))) {
                    const keep = parent.unit === target ? parent.value
                                                        : parent.unit;
                    view.recordEdit();
                    view.ast = MathEdit.replace(view.ast, parent,
                                                keep || MathEdit.empty());
                    view.cursor = view.firstCursor();
                    view.anchor = view.cursor;
                    view.caret = 0;
                    view.syncFromAst();
                    return true;
                }
            }

            view.recordEdit();
            const result = MathEdit.backspaceAt(view.ast, target, view.caret);
            view.ast = result.root;
            view.cursor = result.target ? { node: result.target, kind: "leaf" } : null;
            view.anchor = view.cursor;
            view.caret = result.index || 0;
            view.syncFromAst();
            return true;
        }

        let text = key;
        if (key === "plus") text = "+";
        else if (key === "minus") text = "-";
        else if (key === "asterisk") text = "*";
        else if (key === "slash") text = "/";
        else if (key === "asciicircum") text = "^";
        else if (key === "period") text = ".";
        else if (key === "equal") text = "=";
        else if (key === "colon") text = ":";
        else if (key === "parenleft") text = "(";
        else if (key === "parenright") text = ")";
        else if (key === "bracketleft") text = "[";
        else if (key === "bracketright") text = "]";
        else if (key === "comma") text = MathSyntax.inputKey(rawKey);
        else if (key === "semicolon") text = MathSyntax.inputKey(rawKey);
        else if (key === "apostrophe") text = "'";
        else if (key === "underscore") text = "_";
        else if (key === "space") text = " ";

        if (text === "")
            return true;
        if (text.length !== 1 || text === " ")
            return false;

        /* The cursor on a conversion's `to`: what it asks for is the unit, so
         * typing fills the target instead of replacing the conversion with
         * the letter. */
        if (view.cursor && view.cursor.kind === "convert.op" &&
            text !== "=") {
            const node = view.cursor.node;
            const unit = node && node.type === "convert" ? node.unit : null;
            if (unit) {
                view.cursor = { node: unit,
                                kind: unit.type === "empty" ? "empty" : "leaf" };
                view.anchor = view.cursor;
                view.caret = MathEdit.textOf(unit).length;
            }
        }

        /* The argument separator adds a place in the enclosing call. */
        if (text === ",") {
            if (view.addArgument && view.addArgument())
                return true;
            return true;
        }

        /* `:` after a name starts a definition. */
        if (text === ":") {
            view.define();
            return true;
        }

        /* `d(` starts a call: the name becomes the function and the cursor
         * moves into its first argument.  `)` only closes it; the tree keeps
         * the call and the next key can define or evaluate it. */
        if (text === "(") {
            if (view.ast && view.ast.type === "sym" &&
                view.selectionTarget() === view.ast) {
                view.recordEdit();
                const call = { type: "call", name: view.ast.name,
                               args: [MathEdit.empty()] };
                view.ast = call;
                view.cursor = { node: call, kind: "call.argument", index: 0 };
                view.anchor = view.cursor;
                view.caret = 0;
                view.syncFromAst();
                return true;
            }
            const target = view.selectionTarget();
            view.recordEdit();
            const result = MathEdit.wrap(view.ast, target, "paren");
            view.ast = result.root;
            view.cursor = { node: result.target,
                            kind: result.target &&
                                  result.target.type === "empty"
                                  ? "empty" : "leaf" };
            view.anchor = view.cursor;
            view.caret = target ? view.caretEnd(view.cursor) : 0;
            view.syncFromAst();
            return true;
        }
        if (text === ")") {
            if (view.ast && (view.ast.type === "call" ||
                             view.ast.type === "group"))
                return true;
        }
        /* `[` after a name, a call or a parenthesis starts its index, v[i],
         * drawn v_i; `,` there adds the column (M[i, j]) and `]` only
         * closes it.  Anywhere else `[` is what it was. */
        if (text === "[") {
            const target = view.selectionTarget();
            if (target && (target.type === "sym" || target.type === "call" ||
                           target.type === "group" || target.type === "index")) {
                view.recordEdit();
                const index = { type: "index", arg: target, args: [MathEdit.empty()] };
                view.ast = MathEdit.replace(view.ast, target, index);
                view.cursor = { node: index, kind: "index.argument", index: 0 };
                view.anchor = view.cursor;
                view.caret = 0;
                view.syncFromAst();
                return true;
            }
        }
        /* `]` closes the index: the whole element is selected, so what is
         * typed next (`:`, `+`, `=`) applies to it, not to its index */
        if (text === "]" && view.cursor) {
            let node = view.selectionTarget();
            while (node && node.type !== "index")
                node = MathEdit.parentOf(view.ast, node);
            if (node) {
                const first = MathEdit.firstLeaf(node), last = MathEdit.lastLeaf(node);
                if (first && last) {
                    view.anchor = { node: first, kind: first.type === "empty" ? "empty" : "leaf" };
                    view.cursor = { node: last, kind: last.type === "empty" ? "empty" : "leaf" };
                    view.caret = MathEdit.textOf(last).length;
                    view.selectionNode = node;
                    view.selectionHold = { anchor: MathEditUI.copySlot(view.anchor),
                                           cursor: MathEditUI.copySlot(view.cursor),
                                           caret: view.caret };
                    view.MathCanvas.Redraw();
                }
                return true;
            }
        }
        if (text === "'") {
            view.wrapSelected("paren");
            return true;
        }

        /* `=` evaluates the whole formula, unless the cursor is on a sign
         * and the person is changing it to a relation. */
        if (text === "=" &&
            !(view.cursor && (view.cursor.kind === "binary.op" ||
                              view.cursor.kind === "fraction.op" ||
                              view.cursor.kind === "eval.op"))) {
            view.evaluate();
            return true;
        }

        /* With the cursor on an operator, another operator is a correction,
         * not a template: a fraction becomes a product and the other way
         * round, without dismantling what is on either side. */
        if (view.cursor &&
            (view.cursor.kind === "binary.op" ||
             view.cursor.kind === "fraction.op" ||
             view.cursor.kind === "eval.op") &&
            (text === "+" || text === "-" || text === "*" || text === "/" ||
             text === "^" || text === "=")) {
            const node = view.cursor.node;
            if (node && node.type === "binary") {
                view.recordEdit();
                node.op = text;
                const kind = text === "/" ? "fraction.op" : "binary.op";
                view.cursor = { node: node, kind: kind };
                view.anchor = view.cursor;
                view.caret = 0;
                view.syncFromAst();
                return true;
            }
            if (node && node.type === "eval") {
                if (text === "=") {
                    /* `=` on a `→` turns it into an evaluation */
                    if (node.arrow) {
                        view.recordEdit();
                        delete node.arrow;
                        view.syncFromAst();
                    }
                    return true;
                }
                view.recordEdit();
                const next = { type: "binary", op: text, left: node.value,
                               right: MathEdit.empty(), implicit: false };
                view.ast = MathEdit.replace(view.ast, node, next);
                view.cursor = { node: next.right, kind: "empty" };
                view.anchor = view.cursor;
                view.caret = 0;
                view.syncFromAst();
                return true;
            }
        }

        /* `2e-3` is a number, as the linear source reads it */
        if (text === "-" && view.cursor && view.cursor.kind === "leaf") {
            const target = view.selectionTarget();
            const sign = MathEdit.exponentSign(view.ast, target, view.caret);
            if (sign) {
                view.recordEdit();
                view.ast = sign.root;
                view.cursor = { node: sign.target, kind: "leaf" };
                view.anchor = view.cursor;
                view.caret = sign.index;
                view.syncFromAst();
                return true;
            }
        }
        if (text === "-") {
            view.minus();
            return true;
        }
        if (text === "/") {
            view.divide();
            return true;
        }

        if (view.cursor &&
            (view.cursor.kind === "assign.lhs" ||
             view.cursor.kind === "assign.name" ||
             view.cursor.kind === "assign.param")) {
            if (text === "+" || text === "-" || text === "*" || text === "/" ||
                text === "^" || text === "=")
                return false;
            view.recordEdit();
            const assign = MathEdit.target(view.cursor);
            if (view.cursor.kind === "assign.param")
                MathEdit.parameterEdit(assign, view.cursor.index || 0, text, false);
            else
                MathEdit.nameEdit(view.ast, assign, text, false);
            view.syncFromAst();
            return true;
        }

        if (text === "+" || text === "-" || text === "*" || text === "/" ||
            text === "^" || text === "=") {
            const target = view.selectionTarget();
            if (!target)
                return true;
            view.recordEdit();
            const result = MathEdit.wrap(view.ast, target, text);
            view.ast = result.root;
            view.cursor = { node: result.target,
                            kind: result.target && result.target.type === "empty" ? "empty" : "leaf" };
            view.anchor = view.cursor;
            view.caret = view.caretEnd(view.cursor);
            view.syncFromAst();
            return true;
        }

        const target = view.selectionTarget();
        if (!target)
            return true;
        const at = view.cursor && view.cursor.kind === "leaf" ? view.caret : 0;
        view.recordEdit();
        /* Space took the selection out to an expression; a letter now is
         * what multiplies it (`v*2 [Space] s` is v·2 s), not its
         * replacement: Space never deletes what it selected. */
        const product = spaced && MathEdit.isLetter(text) &&
                        target.type !== "empty" && target.type !== "assign" &&
                        target.type !== "eval" && target.type !== "convert";
        const result = product
                     ? MathEdit.implicitProduct(view.ast, target, text)
                     : MathEdit.typeAt(view.ast, target, text, at);
        view.ast = result.root;
        view.cursor = { node: result.target, kind: "leaf" };
        view.anchor = view.cursor;
        view.caret = result.index || 0;
        view.syncFromAst();
        if (MathEdit.isLetter(text))
            Timer.After(0, () => view.offerCompletion(false));
        return true;
    }

    /* --------------------------------------------------------- completion */

    /* The name being typed: the leaf the cursor is in, up to the caret. */
}
