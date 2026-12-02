/*
 * MathRegion -- one line of source and its result.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The component is a view: the document owns the plain object in `data`, this
 * only edits its `source` and shows what the engine wrote in `result`.
 *
 * A region has two input faces.  `Input` is the linear source and stays the
 * fallback; `MathCanvas` is the first 2D cursor editor, built from the same
 * MathAst/MathLayout tree.  Clicking a token puts a cursor there, typing
 * replaces it, and / ^ + - * wrap the selected term in a template.  Both
 * faces write the same linear source, so the document format does not change.
 */
"use strict";

class MathRegion extends Component {

    get Formula() { return Input.Text; }
    set Formula(value) { Input.Text = String(value); }

    Load(data) {
        this.data = data;
        this.mode = "text";
        this.ast = null;
        this.cursor = null;
        this.editorBox = null;
        this.editorAt = null;
        this.syncing = false;
        this.history = [];
        this.future = [];
        this.anchor = null;
        this.dragging = false;
        this.moving = false;
        this.copying = false;
        this.dragNode = null;
        this.dropSlot = null;
        this.dragAt = null;
        this.editBefore = null;

        this.syncing = true;
        Input.Text = data.source || "";
        this.syncing = false;

        Output.Text = "";
        Output.Visible = true;
        ResultView.Visible = false;

        const parsed = this.parseSource(Input.Text);
        this.setMode(parsed ? "2d" : "text");
    }

    Present(data) {
        if (data.error) {
            ResultView.Visible = false;
            Output.Visible = true;
            Output.Text = "Error: " + data.error;
            return;
        }

        const latex = data.latex || "";
        if (latex) {
            const box = MathLayout.layout(latex);
            if (box && box.ast) {
                ResultView.Height = Math.max(28, Math.min(140, Math.ceil(box.h) + 8));
                ResultView.Visible = true;
                Output.Visible = false;
                ResultView.Redraw();
                return;
            }
        }

        ResultView.Visible = false;
        Output.Visible = true;
        let text = data.result || "";
        if (data.approximate)
            text = "≈ " + text;
        if (data.definition && data.name) {
            /* A function definition answers with Qalculate's escaped body
             * ("\x^2"); the source is what the person wrote, so show that. */
            if (data.name.indexOf("(") >= 0)
                text = "";
            else
                text = data.name + " := " + text;
        }
        Output.Text = text;
    }

    SetFocusHere() {
        if (this.mode === "2d")
            MathCanvas.SetFocus();
        else
            Input.SetFocus();
    }

    /* ------------------------------------------------------------- modes */

    parseSource(text) {
        const source = typeof text === "string" ? text.trim() : "";
        if (!source)
            return { type: "empty" };
        try {
            if (typeof MathLatex !== "undefined" && MathLatex.looksLike(source))
                return MathLatex.parse(source);
            return MathAst.parse(source);
        } catch (error) {
            return null;
        }
    }

    setMode(mode) {
        if (mode === "2d") {
            const ast = this.ast || this.parseSource(Input.Text);
            if (!ast)
                return false;
            this.ast = ast;
            this.mode = "2d";
            this.cursor = this.firstCursor();
            this.anchor = this.cursor;
                Input.Visible = false;
            Preview.Visible = false;
            MathCanvas.Visible = true;
            Btn2D.Text = "Text";
            Btn2D.Tooltip = "Switch to the linear source editor";
            BtnFraction.Visible = true;
            BtnPower.Visible = true;
            BtnRoot.Visible = true;
            BtnIntegral.Visible = true;
            BtnSum.Visible = true;
            BtnMatrix.Visible = true;
            BtnEditUndo.Visible = true;
            BtnEditRedo.Visible = true;
            this.updateEditButtons();
            this.updateMatrixTools();
            this.resizeEditor();
            MathCanvas.Redraw();
            return true;
        }

        this.mode = "text";
        this.ast = null;
        this.cursor = null;
        this.anchor = null;
        this.moving = false;
        this.copying = false;
        this.dragNode = null;
        this.dropSlot = null;
        this.dragAt = null;
        Input.Visible = true;
        MathCanvas.Visible = false;
        Preview.Visible = true;
        Btn2D.Text = "2D";
        Btn2D.Tooltip = "Edit this formula as 2D math";
        BtnFraction.Visible = false;
        BtnPower.Visible = false;
        BtnRoot.Visible = false;
        BtnIntegral.Visible = false;
        BtnSum.Visible = false;
        BtnMatrix.Visible = false;
        BtnEditUndo.Visible = false;
        BtnEditRedo.Visible = false;
        BtnRowAdd.Visible = false;
        BtnColAdd.Visible = false;
        BtnRowDel.Visible = false;
        BtnColDel.Visible = false;
        BtnParamAdd.Visible = false;
        BtnParamDel.Visible = false;
        this.resizePreview();
        Preview.Redraw();
        return true;
    }

    updateMatrixTools() {
        let inside = false;
        if (this.mode === "2d" && this.ast) {
            const target = MathEdit.target(this.cursor);
            inside = MathEdit.matrixContext(this.ast, target) !== null;
        }
        BtnRowAdd.Visible = inside;
        BtnColAdd.Visible = inside;
        BtnRowDel.Visible = inside;
        BtnColDel.Visible = inside;

        let signature = false;
        if (this.mode === "2d" && this.ast) {
            const target = MathEdit.target(this.cursor);
            signature = MathEdit.signatureContext(this.ast, target,
                                                  this.cursor ? this.cursor.index : 0) !== null;
        }
        BtnParamAdd.Visible = signature;
        BtnParamDel.Visible = signature;
    }

    signatureEdit(kind) {
        const context = MathEdit.signatureContext(this.ast,
                                                  MathEdit.target(this.cursor),
                                                  this.cursor ? this.cursor.index : 0);
        if (!context)
            return;
        this.recordEdit();
        MathEdit.parameterChange(context, kind);
        this.ast = this.ast;
        const index = context.index;
        this.cursor = index >= 0
                    ? { node: context.assign, kind: "assign.param", index: index }
                    : { node: context.assign, kind: "assign.name" };
        this.anchor = this.cursor;
        this.syncFromAst();
        MathCanvas.SetFocus();
    }

    BtnParamAdd_Click() { this.signatureEdit("add"); }
    BtnParamDel_Click() { this.signatureEdit("remove"); }

    matrixEdit(kind) {
        const context = MathEdit.matrixContext(this.ast, MathEdit.target(this.cursor));
        if (!context)
            return;
        this.recordEdit();
        const result = MathEdit.matrixChange(this.ast, context, kind);
        this.ast = result.root;
        this.cursor = { node: result.cell,
                        kind: result.cell && result.cell.type === "empty"
                              ? "empty" : "leaf" };
        this.anchor = this.cursor;
        this.syncFromAst();
        MathCanvas.SetFocus();
    }

    BtnRowAdd_Click() { this.matrixEdit("row+"); }
    BtnColAdd_Click() { this.matrixEdit("col+"); }
    BtnRowDel_Click() { this.matrixEdit("row-"); }
    BtnColDel_Click() { this.matrixEdit("col-"); }

    recordEdit(source) {
        if (source === undefined)
            source = this.ast ? MathAst.source(this.ast) : "";
        this.editBefore = source;
        this.history.push(source);
        if (this.history.length > 100)
            this.history.shift();
        this.future = [];
        this.updateEditButtons();
    }

    updateEditButtons() {
        BtnEditUndo.Enabled = this.history.length > 0;
        BtnEditRedo.Enabled = this.future.length > 0;
    }

    undoEdit() {
        if (!this.history.length)
            return;
        this.editBefore = null;
        const current = this.ast ? MathAst.source(this.ast) : "";
        const source = this.history.pop();
        this.future.push(current);
        this.ast = this.parseSource(source) || { type: "empty" };
        this.cursor = this.firstCursor();
        this.anchor = this.cursor;
        this.syncFromAst();
        this.updateEditButtons();
        MathCanvas.SetFocus();
    }

    redoEdit() {
        if (!this.future.length)
            return;
        this.editBefore = null;
        const current = this.ast ? MathAst.source(this.ast) : "";
        const source = this.future.pop();
        this.history.push(current);
        this.ast = this.parseSource(source) || { type: "empty" };
        this.cursor = this.firstCursor();
        this.anchor = this.cursor;
        this.syncFromAst();
        this.updateEditButtons();
        MathCanvas.SetFocus();
    }

    wrapSelected(kind) {
        if (this.mode !== "2d" && !this.setMode("2d"))
            return;
        const target = this.selectionTarget();
        this.recordEdit();
        const result = MathEdit.wrap(this.ast, target, kind);
        this.ast = result.root;
        this.cursor = { node: result.target,
                        kind: result.target && result.target.type === "empty"
                              ? "empty" : "leaf" };
        this.anchor = this.cursor;
        this.syncFromAst();
        MathCanvas.SetFocus();
    }

    BtnFraction_Click() { this.wrapSelected("/"); }
    BtnPower_Click()    { this.wrapSelected("^"); }
    BtnRoot_Click()     { this.wrapSelected("sqrt"); }
    BtnIntegral_Click() { this.wrapSelected("integral"); }
    BtnSum_Click()      { this.wrapSelected("sum"); }
    BtnMatrix_Click()   { this.wrapSelected("matrix"); }
    BtnEditUndo_Click() { this.undoEdit(); }
    BtnEditRedo_Click() { this.redoEdit(); }

    Btn2D_Click() {
        if (this.mode === "2d") {
            this.setMode("text");
            Input.SetFocus();
            return;
        }
        if (!this.setMode("2d"))
            Logger.Warning("math-papper: this formula is not 2D-editable; use the text source");
        else
            MathCanvas.SetFocus();
    }

    /* ------------------------------------------------------------- input */

    Input_Change() {
        if (this.syncing)
            return;
        if (this.data)
            this.data.source = Input.Text;

        if (this.mode === "text") {
            this.ast = null;
            this.resizePreview();
            Preview.Redraw();
        } else {
            this.ast = this.parseSource(Input.Text);
            this.cursor = this.firstCursor();
            this.anchor = this.cursor;
            this.updateMatrixTools();
            this.resizeEditor();
            MathCanvas.Redraw();
        }
        if (this.onChange)
            this.onChange();
    }

    syncFromAst() {
        const source = this.ast ? MathAst.source(this.ast) : "";
        this.syncing = true;
        Input.Text = source;
        this.syncing = false;

        if (this.data)
            this.data.source = source;
        this.updateMatrixTools();
        this.resizeEditor();
        MathCanvas.Redraw();
        if (this.editBefore !== null) {
            const before = this.editBefore;
            this.editBefore = null;
            if (before !== source && this.onEdit)
                this.onEdit(before, source);
        }
        if (this.onChange)
            this.onChange();
    }

    applySource(source) {
        this.syncing = true;
        Input.Text = source;
        this.syncing = false;
        this.editBefore = null;
        if (this.data)
            this.data.source = source;

        if (this.mode === "2d") {
            const ast = this.parseSource(source);
            if (ast) {
                this.ast = ast;
                this.cursor = this.firstCursor();
                this.anchor = this.cursor;
                this.updateMatrixTools();
                this.resizeEditor();
                MathCanvas.Redraw();
            } else {
                this.setMode("text");
            }
        } else {
            this.ast = null;
            this.resizePreview();
            Preview.Redraw();
        }
    }

    resizePreview() {
        const box = MathLayout.layout(Input.Text);
        const height = box ? Math.ceil(box.h) + 8 : 28;
        Preview.Height = Math.max(28, Math.min(140, height));
    }

    resizeEditor() {
        const box = this.ast ? MathLayout.layoutTree(this.ast) : null;
        const height = box ? Math.ceil(box.h) + 8 : 28;
        MathCanvas.Height = Math.max(28, Math.min(160, height));
    }

    /* ------------------------------------------------------------- cursor */

    firstCursor() {
        const box = this.ast ? MathLayout.layoutTree(this.ast) : null;
        if (!box)
            return this.ast ? { node: this.ast, kind: "empty" } : null;
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.kind === "leaf" || slot.kind === "empty")
                return { node: slot.node, kind: slot.kind, index: slot.index };
        }
        return box.slots.length ? { node: box.slots[0].node,
                                     kind: box.slots[0].kind,
                                     index: box.slots[0].index } : null;
    }

    findCursorSlot(box) {
        if (!this.cursor || !box)
            return null;
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.node === this.cursor.node && slot.kind === this.cursor.kind &&
                slot.index === this.cursor.index)
                return slot;
        }
        return null;
    }

    moveCursor(delta, extend) {
        if (!this.editorBox)
            return;
        const slots = [];
        for (let i = 0; i < this.editorBox.slots.length; i++) {
            const slot = this.editorBox.slots[i];
            if (slot.kind === "leaf" || slot.kind === "empty")
                slots.push(slot);
        }
        if (!slots.length)
            return;
        slots.sort((a, b) => (a.y - b.y) || (a.x - b.x));
        let at = -1;
        for (let i = 0; i < slots.length; i++) {
            if (this.cursor && slots[i].node === this.cursor.node &&
                slots[i].kind === this.cursor.kind) {
                at = i;
                break;
            }
        }
        if (at < 0)
            at = 0;
        at += delta;
        if (at < 0)
            at = 0;
        if (at >= slots.length)
            at = slots.length - 1;
        this.cursor = { node: slots[at].node, kind: slots[at].kind,
                        index: slots[at].index };
        if (!extend)
            this.anchor = this.cursor;
        this.updateMatrixTools();
        MathCanvas.Redraw();
    }

    /* ---------------------------------------------------------- selection */

    slotIndex(slots, cursor) {
        if (!cursor)
            return -1;
        for (let i = 0; i < slots.length; i++)
            if (slots[i].node === cursor.node && slots[i].kind === cursor.kind &&
                slots[i].index === cursor.index)
                return i;
        return -1;
    }

    selectedSlots(box) {
        if (!box)
            return [];
        const slots = [];
        for (let i = 0; i < box.slots.length; i++) {
            const slot = box.slots[i];
            if (slot.kind === "leaf" || slot.kind === "empty")
                slots.push(slot);
        }
        slots.sort((a, b) => (a.y - b.y) || (a.x - b.x));

        const focus = this.slotIndex(slots, this.cursor);
        if (focus < 0)
            return [];
        const anchor = this.slotIndex(slots, this.anchor);
        if (anchor < 0)
            return [slots[focus]];

        const from = Math.min(anchor, focus);
        const to = Math.max(anchor, focus);
        return slots.slice(from, to + 1);
    }

    selectionTarget() {
        const a = MathEdit.target(this.anchor || this.cursor);
        const b = MathEdit.target(this.cursor);
        if (!a)
            return b || null;
        if (!b)
            return a;
        if (a === b)
            return a;
        return MathEdit.commonAncestor(this.ast, a, b) || b;
    }

    /* ------------------------------------------------------------ editor */

    MathCanvas_Draw(p, width, height) {
        if (!this.ast)
            return;
        const box = MathLayout.layoutTree(this.ast, MathLayout.painterMeasure(p));
        this.editorBox = box;
        this.editorAt = MathLayout.drawBox(p, box, 4, 3, width - 8, height - 6);
        if (!this.editorAt)
            return;

        const focus = this.findCursorSlot(box) || this.firstSlot(box);
        if (!focus)
            return;

        const at = this.editorAt;
        const selected = this.selectedSlots(box);

        p.Push();
        p.Color = "rgba(53,132,228,0.12)";
        for (let i = 0; i < selected.length; i++) {
            const slot = selected[i];
            p.Rectangle(at.x + slot.x * at.scale,
                        at.y + slot.y * at.scale,
                        Math.max(2, slot.w * at.scale),
                        Math.max(12, slot.h * at.scale));
            p.Fill();
        }

        const x = at.x + focus.x * at.scale;
        const y = at.y + focus.y * at.scale;
        const w = Math.max(2, focus.w * at.scale);
        const h = Math.max(12, focus.h * at.scale);
        p.Color = "#3574e2";
        p.LineWidth = 1.5;
        const cx = focus.kind === "leaf" ? x + w - 0.5 : x + 0.5;
        p.MoveTo(cx, y + 1);
        p.LineTo(cx, y + h - 1);
        p.Stroke();

        if (this.moving && this.dropSlot) {
            const drop = this.dropSlot;
            p.Color = this.copying ? "#2ec27e" : "#e5a50a";
            p.LineWidth = 2;
            p.Rectangle(at.x + drop.x * at.scale,
                        at.y + drop.y * at.scale,
                        Math.max(4, drop.w * at.scale),
                        Math.max(12, drop.h * at.scale));
            p.Stroke();
        }

        if (this.moving && this.dragNode && this.dragAt) {
            const ghost = MathLayout.layoutTree(this.dragNode,
                                                MathLayout.painterMeasure(p));
            if (ghost) {
                const gx = this.dragAt.x + 12;
                const gy = this.dragAt.y - ghost.h / 2;
                const color = this.copying ? "46,194,126" : "53,132,228";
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

    firstSlot(box) {
        if (!box)
            return null;
        for (let i = 0; i < box.slots.length; i++)
            if (box.slots[i].kind === "leaf" || box.slots[i].kind === "empty")
                return box.slots[i];
        return box.slots.length ? box.slots[0] : null;
    }

    slotAtPoint(x, y) {
        if (!this.editorBox || !this.editorAt)
            return null;
        const sx = (x - this.editorAt.x) / this.editorAt.scale;
        const sy = (y - this.editorAt.y) / this.editorAt.scale;
        return MathLayout.slotInBox(this.editorBox, sx, sy);
    }

    slotNearPoint(x, y) {
        if (!this.editorBox || !this.editorAt)
            return null;
        const sx = (x - this.editorAt.x) / this.editorAt.scale;
        const sy = (y - this.editorAt.y) / this.editorAt.scale;
        return MathLayout.slotNearest(this.editorBox, sx, sy);
    }

    MathCanvas_MouseDown(x, y, button, ctrl, shift) {
        const slot = this.slotAtPoint(x, y);
        if (!slot)
            return;
        this.cursor = { node: slot.node, kind: slot.kind, index: slot.index };
        if (!shift || !this.anchor)
            this.anchor = this.cursor;
        this.updateMatrixTools();
        MathCanvas.SetFocus();

        if (ctrl) {
            const source = this.selectionTarget();
            if (source) {
                this.moving = true;
                this.copying = shift === true;
                this.dragNode = source;
                this.dropSlot = null;
                this.dragAt = { x: x, y: y };
                this.dragging = false;
            }
        } else {
            this.dragging = true;
        }
        MathCanvas.Redraw();
    }

    MathCanvas_MouseMove(x, y) {
        if (this.moving) {
            this.dragAt = { x: x, y: y };
            this.dropSlot = this.slotAtPoint(x, y) || this.slotNearPoint(x, y);
            MathCanvas.Redraw();
            return;
        }
        if (!this.dragging)
            return;
        const slot = this.slotAtPoint(x, y);
        if (!slot)
            return;
        if (this.cursor && this.cursor.node === slot.node &&
            this.cursor.kind === slot.kind && this.cursor.index === slot.index)
            return;
        this.cursor = { node: slot.node, kind: slot.kind, index: slot.index };
        this.updateMatrixTools();
        MathCanvas.Redraw();
    }

    MathCanvas_MouseUp(x, y) {
        if (this.moving) {
            const source = this.dragNode;
            const slot = this.dropSlot || this.slotAtPoint(x, y) ||
                         this.slotNearPoint(x, y);
            const copying = this.copying;
            this.moving = false;
            this.copying = false;
            this.dragNode = null;
            this.dropSlot = null;
            this.dragAt = null;
            if (source && slot) {
                if (copying)
                    this.copyNode(source, slot);
                else
                    this.moveNode(source, slot);
            }
            MathCanvas.SetFocus();
            MathCanvas.Redraw();
            return;
        }
        this.dragging = false;
    }

    moveNode(source, slot) {
        const destination = MathEdit.target(slot);
        const before = this.ast ? MathAst.source(this.ast) : "";
        const result = MathEdit.move(this.ast, source, destination);
        if (!result)
            return;
        this.recordEdit(before);
        this.ast = result.root;
        const leaf = MathEdit.firstLeaf(result.source);
        this.cursor = leaf ? { node: leaf,
                               kind: leaf.type === "empty" ? "empty" : "leaf" }
                           : null;
        this.anchor = this.cursor;
        this.syncFromAst();
    }

    copyNode(source, slot) {
        const destination = MathEdit.target(slot);
        const before = this.ast ? MathAst.source(this.ast) : "";
        const result = MathEdit.copy(this.ast, source, destination);
        if (!result)
            return;
        this.recordEdit(before);
        this.ast = result.root;
        const leaf = MathEdit.firstLeaf(result.source);
        this.cursor = leaf ? { node: leaf,
                               kind: leaf.type === "empty" ? "empty" : "leaf" }
                           : null;
        this.anchor = this.cursor;
        this.syncFromAst();
    }

    MathCanvas_KeyPress(key, ctrl, shift, alt) {
        if (this.mode !== "2d")
            return false;

        if (ctrl && (key === "z" || key === "Z")) {
            if (shift) {
                if (this.onRedo)
                    this.onRedo();
                else
                    this.redoEdit();
            } else {
                if (this.onUndo)
                    this.onUndo();
                else
                    this.undoEdit();
            }
            return true;
        }
        if (ctrl && (key === "y" || key === "Y")) {
            if (this.onRedo)
                this.onRedo();
            else
                this.redoEdit();
            return true;
        }

        if (key === "Escape") {
            this.setMode("text");
            Input.SetFocus();
            return true;
        }
        if (key === "Shift_L" || key === "Shift_R") {
            this.extend = true;
            return false;
        }
        if (key === "Left" || key === "Right" || key === "Up" || key === "Down" ||
            key === "Tab" || key === "ISO_Left_Tab") {
            const extend = this.extend;
                this.moveCursor(key === "Left" || key === "Up" || key === "ISO_Left_Tab" ? -1 : 1,
                            extend);
            return true;
        }
        if ((key === "BackSpace" || key === "Delete") && this.cursor &&
            (this.cursor.kind === "assign.lhs" ||
             this.cursor.kind === "assign.name" ||
             this.cursor.kind === "assign.param")) {
            this.recordEdit();
            const assign = MathEdit.target(this.cursor);
            if (this.cursor.kind === "assign.param")
                MathEdit.parameterEdit(assign, this.cursor.index || 0, "", true);
            else
                MathEdit.nameEdit(this.ast, assign, "", true);
            this.syncFromAst();
            return true;
        }
        if (key === "BackSpace" || key === "Delete") {
            const target = this.selectionTarget();
            this.recordEdit();
            const result = MathEdit.backspace(this.ast, target);
            this.ast = result.root;
            this.cursor = result.target ? { node: result.target, kind: "leaf" } : null;
            this.anchor = this.cursor;
            this.syncFromAst();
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
        else if (key === "space") text = " ";

        if (text.length !== 1 || text === " ")
            return false;

        if (this.cursor &&
            (this.cursor.kind === "assign.lhs" ||
             this.cursor.kind === "assign.name" ||
             this.cursor.kind === "assign.param")) {
            if (text === "+" || text === "-" || text === "*" || text === "/" ||
                text === "^" || text === "=")
                return false;
            this.recordEdit();
            const assign = MathEdit.target(this.cursor);
            if (this.cursor.kind === "assign.param")
                MathEdit.parameterEdit(assign, this.cursor.index || 0, text, false);
            else
                MathEdit.nameEdit(this.ast, assign, text, false);
            this.syncFromAst();
            return true;
        }

        if (text === "+" || text === "-" || text === "*" || text === "/" ||
            text === "^" || text === "=") {
            const target = this.selectionTarget();
            this.recordEdit();
            const result = MathEdit.wrap(this.ast, target, text);
            this.ast = result.root;
            this.cursor = { node: result.target,
                            kind: result.target && result.target.type === "empty" ? "empty" : "leaf" };
            this.anchor = this.cursor;
            this.syncFromAst();
            return true;
        }

        const target = this.selectionTarget();
        this.recordEdit();
        const result = MathEdit.type(this.ast, target, text);
        this.ast = result.root;
        this.cursor = { node: result.target, kind: "leaf" };
        this.anchor = this.cursor;
        this.syncFromAst();
        return true;
    }

    /* ------------------------------------------------------------ drawing */

    Preview_Draw(p, width, height) {
        if (!Input.Text || !Input.Text.trim())
            return;
        MathLayout.draw(p, 4, 3, Input.Text, width - 8, height - 6);
    }

    ResultView_Draw(p, width, height) {
        if (!this.data || !this.data.latex)
            return;
        MathLayout.draw(p, 4, 3, this.data.latex, width - 8, height - 6);
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}
