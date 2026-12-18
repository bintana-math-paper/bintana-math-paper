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

    /* The words the linear editor offers while typing (`Input.Completion`);
     * the 2D canvas has no completion. */
    setCompletion(words) {
        this.completion = Array.isArray(words) ? words : [];
        Input.Completion = this.completion;
    }

    get Formula() { return Input.Text; }
    set Formula(value) { Input.Text = String(value); }

    Load(data) {
        if (this.baseTooltip === undefined)
            this.baseTooltip = MathCanvas.Tooltip || "";
        this.data = data;
        this.pendingDefinition = null;
        this.mode = "text";
        this.ast = null;
        this.cursor = null;
        this.editorBox = null;
        this.editorAt = null;
        this.syncing = false;
        this.trail = new EditTrail();
        this.inlineResult = "";
        this.spaceStart = null;
        this.onToText = null;
        this.anchor = null;
        this.caret = 0;
        this.selectionNode = null;
        this.selectionHold = null;
        this.dragging = false;
        this.resizing = null;
        this.selectionHandles = [];
        this.moving = false;
        this.copying = false;
        this.dragNode = null;
        this.dropSlot = null;
        this.dragAt = null;
        this.editBefore = null;
        this.zoom = this.zoom || 1;
        this.baseHeight = null;
        this.preedit = null;
        /* Compose letters (dead keys, input methods) before they become a
         * formula character; a runtime without an input method leaves the
         * canvas reading printable key names as it always did. */
        try {
            MathCanvas.InputMethod = true;
        } catch (error) {
            /* older runtime: KeyPress carries the letters */
        }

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
        const shown = data ? Pdf.shownResult(data) : "";
        this.inlineResult = data && Pdf.isEvaluation(data)
            ? (shown || "") : "";
        if (data.error) {
            this.inlineResult = "";
            ResultView.Visible = false;
            Output.Visible = true;
            Output.Text = Locale.Text("Error: {0}", data.error);
            this.resizeEditor();
            MathCanvas.Redraw();
            return;
        }
        if (this.inlineResult) {
            ResultView.Visible = false;
            Output.Visible = false;
            this.resizeEditor();
            MathCanvas.Redraw();
            return;
        }
        if (data.definition) {
            ResultView.Visible = false;
            Output.Visible = true;
            Output.Text = "";
            this.resizeEditor();
            MathCanvas.Redraw();
            return;
        }
        if (data.type === "math" && !Pdf.isEvaluation(data)) {
            ResultView.Visible = false;
            Output.Visible = false;
            this.inlineResult = "";
            this.resizeEditor();
            MathCanvas.Redraw();
            return;
        }

        const latex = data.latex || "";
        if (latex) {
            const box = MathLayout.layout(latex, undefined, this.resultStyle());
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
            /* A function definition answers with no text (its value is its
             * source, `Engine.ownDefinition`); the source is what the person
             * wrote, so show that. */
            if (data.name.indexOf("(") >= 0)
                text = "";
            else
                text = data.name + " := " + text;
        }
        Output.Text = text;
        this.resizeEditor();
        MathCanvas.Redraw();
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

    /* Why the linear source cannot be read, or "" when it can (an empty
     * source is an empty formula, not an error). */
    sourceProblem(text) {
        const source = typeof text === "string" ? text.trim() : "";
        if (!source)
            return "";
        try {
            const node = typeof MathLatex !== "undefined" &&
                         MathLatex.looksLike(source)
                       ? MathLatex.parse(source)
                       : MathAst.parse(source);
            return node ? "" : "the formula cannot be read";
        } catch (error) {
            return error && error.message
                 ? String(error.message) : "the formula cannot be read";
        }
    }

    setMode(mode) {
        if (mode === "2d") {
            const ast = this.ast || this.parseSource(Input.Text);
            if (!ast)
                return false;
            this.ast = ast;
            this.mode = "2d";
            this.selectionNode = null;
            this.selectionHold = null;
            this.spaceStart = null;
            this.cursor = this.firstCursor();
            this.anchor = this.cursor;
                Input.Visible = false;
            Preview.Visible = false;
            MathCanvas.Visible = true;
            Btn2D.Text = Locale.Text("Text");
            Btn2D.Tooltip = Locale.Text("Switch to the linear source editor");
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
        this.caret = 0;
        this.selectionNode = null;
        this.selectionHold = null;
        this.spaceStart = null;
        this.resizing = null;
        this.selectionHandles = [];
        this.moving = false;
        this.copying = false;
        this.dragNode = null;
        this.dropSlot = null;
        this.dragAt = null;
        Input.Visible = true;
        MathCanvas.Visible = false;
        Preview.Visible = true;
        Btn2D.Text = Locale.Text("2D");
        Btn2D.Tooltip = Locale.Text("Edit this formula as 2D math");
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
        this.caret = 0;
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
        this.caret = this.caretEnd(this.cursor);
        this.syncFromAst();
        MathCanvas.SetFocus();
    }

    BtnRowAdd_Click() { this.matrixEdit("row+"); }
    BtnColAdd_Click() { this.matrixEdit("col+"); }
    BtnRowDel_Click() { this.matrixEdit("row-"); }
    BtnColDel_Click() { this.matrixEdit("col-"); }

    /* Formula editing lives in MathEditUI.js. */
    copySelection() {
        return MathEditUI.copySelection(this);
    }
    cutSelection() {
        return MathEditUI.cutSelection(this);
    }
    pasteSelection() {
        return MathEditUI.pasteSelection(this);
    }
    snapshotEdit(source) {
        return MathEditUI.snapshotEdit(this, source);
    }
    restoreEdit(snapshot) {
        return MathEditUI.restoreEdit(this, snapshot);
    }
    recordEdit(source) {
        return MathEditUI.recordEdit(this, source);
    }
    updateEditButtons() {
        return MathEditUI.updateEditButtons(this);
    }
    undoEdit() {
        return MathEditUI.undoEdit(this);
    }
    redoEdit() {
        return MathEditUI.redoEdit(this);
    }
    wrapSelected(kind) {
        return MathEditUI.wrapSelected(this, kind);
    }
    insertTemplate(template) {
        return MathEditUI.insertTemplate(this, template);
    }
    paletteAction(insert) {
        return MathEditUI.paletteAction(this, insert);
    }
    palette(kind) {
        return MathEditUI.palette(this, kind);
    }
    define() {
        return MathEditUI.define(this);
    }
    minus() {
        return MathEditUI.minus(this);
    }
    divide() {
        return MathEditUI.divide(this);
    }
    greek() {
        return MathEditUI.greek(this);
    }
    insertPi() {
        return MathEditUI.insertPi(this);
    }
    evaluate(sign) {
        return MathEditUI.evaluate(this, sign);
    }
    typeText(text) {
        return MathEditUI.typeText(this, text);
    }
    addArgument() {
        return MathEditUI.addArgument(this);
    }
    BtnFraction_Click() {
        return MathEditUI.BtnFraction_Click(this);
    }
    BtnPower_Click() {
        return MathEditUI.BtnPower_Click(this);
    }
    BtnRoot_Click() {
        return MathEditUI.BtnRoot_Click(this);
    }
    BtnIntegral_Click() {
        return MathEditUI.BtnIntegral_Click(this);
    }
    BtnSum_Click() {
        return MathEditUI.BtnSum_Click(this);
    }
    BtnMatrix_Click() {
        return MathEditUI.BtnMatrix_Click(this);
    }
    BtnEditUndo_Click() {
        return MathEditUI.BtnEditUndo_Click(this);
    }
    BtnEditRedo_Click() {
        return MathEditUI.BtnEditRedo_Click(this);
    }

    BtnLatex_Click() {
        const source = Input.Text.trim();
        if (!source)
            return;
        try {
            const linear = MathLatex.source(source);
            if (!linear)
                throw new Error("there is nothing to convert");
            Input.Text = linear;
            this.ast = null;
            this.changed();
        } catch (error) {
            Message.Error("Could not read the LaTeX: {0}", error.message);
        }
    }

    BtnMathml_Click() {
        const source = Input.Text.trim();
        if (!source)
            return;
        try {
            const linear = Mathml.source(source);
            if (!linear)
                throw new Error("there is nothing to convert");
            Input.Text = linear;
            this.ast = null;
            this.changed();
        } catch (error) {
            Message.Error("Could not read the MathML: {0}", error.message);
        }
    }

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
        const source = Input.Text;
        const valid = !this.sourceProblem(source);
        /* An unfinished edit stays in the editor: the document keeps the
         * last source that parsed, and closing it is refused with a
         * warning (`SheetEditor.finishSheetEdit`). */
        if (valid && this.data)
            this.data.source = source;

        if (this.mode === "text") {
            this.ast = null;
            this.resizePreview();
            Preview.Redraw();
        } else {
            this.ast = this.parseSource(Input.Text);
            this.cursor = this.firstCursor();
            this.anchor = this.cursor;
            this.caret = this.caretEnd(this.cursor);
            this.updateMatrixTools();
            this.resizeEditor();
            MathCanvas.Redraw();
        }
        if (valid && this.onChange)
            this.onChange();
        /* a dialog's field hears every source, read or not (`MathField`) */
        if (this.onSource)
            this.onSource(source);
    }

    syncFromAst() {
        const source = this.ast ? MathAst.source(this.ast) : "";
        this.selectionNode = null;
        this.selectionHold = null;
        this.spaceStart = null;
        this.syncing = true;
        Input.Text = source;
        this.syncing = false;

        /* A tree with an empty slot (`2 ^ 2 * `) has no readable linear
         * source yet.  Keep it as the editor's draft without writing an
         * invalid source into the paper or its history. */
        if (this.sourceProblem(source)) {
            this.updateMatrixTools();
            this.resizeEditor();
            MathCanvas.Redraw();
            return;
        }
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
        this.selectionNode = null;
        this.selectionHold = null;
        this.spaceStart = null;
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
                this.caret = this.caretEnd(this.cursor);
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
        const box = MathLayout.layout(Input.Text, undefined, this.mathStyle());
        const height = box ? Math.ceil(box.h) + 8 : 28;
        Preview.Height = Math.max(28, Math.min(140, height));
    }

    resizeEditor() {
        const box = this.ast
                  ? MathLayout.layoutTree(this.ast, undefined, this.mathStyle())
                  : null;
        let height = box ? Math.ceil(box.h) + 8 : 28;
        if (this.inlineResult) {
            const result = MathLayout.layout(this.inlineResult, undefined,
                                             this.resultStyle());
            if (result)
                height = Math.max(height, Math.ceil(result.h) + 8);
        }
        this.baseHeight = Math.max(28, Math.min(160, height));
        MathCanvas.Height = Math.round(this.baseHeight * (this.zoom || 1));
    }

    /* ------------------------------------------------------------- cursor */

    /* Formula cursor/selection helpers live in MathEditUI.js. */
    firstCursor() {
        return MathEditUI.firstCursor(this);
    }
    isSingleLeaf() {
        return MathEditUI.isSingleLeaf(this);
    }
    expandSelection() {
        return MathEditUI.expandSelection(this);
    }
    resetSpaceCycle() {
        return MathEditUI.resetSpaceCycle(this);
    }
    caretToEnd() {
        return MathEditUI.caretToEnd(this);
    }
    findCursorSlot(box) {
        return MathEditUI.findCursorSlot(this, box);
    }
    moveCursor(delta, extend) {
        return MathEditUI.moveCursor(this, delta, extend);
    }
    slotIndex(slots, cursor) {
        return MathEditUI.slotIndex(this, slots, cursor);
    }
    selectedSlots(box) {
        return MathEditUI.selectedSlots(this, box);
    }
    selectionFrame(box) {
        return MathEditUI.selectionFrame(this, box);
    }
    selectionTarget() {
        return MathEditUI.selectionTarget(this);
    }
    selectionStyles() {
        return MathEditUI.selectionStyles(this);
    }
    styleOfSelection() {
        return MathEditUI.styleOfSelection(this);
    }
    StyleChanged() {
        return MathEditUI.StyleChanged(this);
    }
    caretEnd(cursor) {
        return MathEditUI.caretEnd(this, cursor);
    }
    caretFromPoint(slot, x) {
        return MathEditUI.caretFromPoint(this, slot, x);
    }
    caretX(p, slot, caret) {
        return MathEditUI.caretX(this, p, slot, caret);
    }
    MathCanvas_Draw(p, width, height) {
        return MathCanvasUI.MathCanvas_Draw(this, p, width, height);
    }
    firstSlot(box) {
        return MathCanvasUI.firstSlot(this, box);
    }
    slotAtPoint(x, y) {
        return MathCanvasUI.slotAtPoint(this, x, y);
    }
    slotNearPoint(x, y) {
        return MathCanvasUI.slotNearPoint(this, x, y);
    }
    handleAt(x, y) {
        return MathCanvasUI.handleAt(this, x, y);
    }
    MathCanvas_MouseDown(x, y, button, ctrl, shift) {
        return MathCanvasUI.MathCanvas_MouseDown(this, x, y, button, ctrl, shift);
    }
    MathCanvas_MouseMove(x, y) {
        return MathCanvasUI.MathCanvas_MouseMove(this, x, y);
    }
    MathCanvas_MouseUp(x, y) {
        return MathCanvasUI.MathCanvas_MouseUp(this, x, y);
    }
    MathCanvas_MouseCancel() {
        return MathCanvasUI.MathCanvas_MouseCancel(this);
    }
    moveNode(source, slot) {
        return MathCanvasUI.moveNode(this, source, slot);
    }
    copyNode(source, slot) {
        return MathCanvasUI.copyNode(this, source, slot);
    }
    MathCanvas_KeyPress(key, ctrl, shift, alt) {
        return MathCanvasUI.MathCanvas_KeyPress(this, key, ctrl, shift, alt);
    }
    MathCanvas_TextInput(text) {
        return MathCanvasUI.MathCanvas_TextInput(this, text);
    }
    MathCanvas_Preedit(text, cursor) {
        return MathCanvasUI.MathCanvas_Preedit(this, text, cursor);
    }
    MathCanvas_LostFocus() {
        if (this.preedit) {
            this.preedit = null;
            MathCanvas.Redraw();
        } else if (this.quietCaret) {
            MathCanvas.Redraw();
        }
    }
    currentWord() {
        const target = this.selectionTarget();
        if (!target || target.type !== "sym" || !this.cursor ||
            this.cursor.kind !== "leaf")
            return null;
        const text = target.name || "";
        const at = Math.max(0, Math.min(text.length, this.caret || 0));
        const before = text.slice(0, at);
        if (!before || !MathEdit.isLetter(before[0]))
            return null;
        return { node: target, text: before };
    }

    /* The place the caret is drawn, in the canvas's own coordinates. */
    caretRect() {
        if (!this.editorBox || !this.editorAt)
            return null;
        const slot = this.findCursorSlot(this.editorBox);
        if (!slot)
            return null;
        return { X: this.editorAt.x + slot.x * this.editorAt.scale,
                 Y: this.editorAt.y + slot.y * this.editorAt.scale,
                 Width: Math.max(1, slot.w * this.editorAt.scale),
                 Height: Math.max(1, slot.h * this.editorAt.scale) };
    }

    /* The words the catalog and the paper offer, filtered by the name being
     * typed; `force` is Ctrl+Space, which also offers after one letter. */
    offerCompletion(force) {
        if (this.mode !== "2d" || !MathCanvas.Visible)
            return;
        if (!this.completion || !this.completion.length)
            return;
        const word = this.currentWord();
        if (!word || (!force && word.text.length < 2)) {
            this.closeCompletion();
            return;
        }
        const matches = MathAssist.completions(this.completion, word.text, force);
        if (!matches.length) {
            this.closeCompletion();
            return;
        }
        if (!this.completeList) {
            this.completeList = new ListBox();
            this.completeList.ActivateOnSingleClick = true;
            this.completeList.Width = 240;
            this.completeList.On("Activate",
                                 (index) => this.applyCompletion(index));
        }
        this.completeItems = matches;
        this.completeAt = 0;
        this.completeMoved = false;
        this.completeList.Items = matches;
        this.completeList.Index = 0;
        const options = { Position: "Bottom", Arrow: false,
                          Autohide: false,
                          Closed: () => { this.completeOpen = false; } };
        const rect = this.caretRect();
        if (rect)
            options.Rect = rect;
        this.completeOpen = true;
        try {
            Popover.Show(this.completeList, MathCanvas, options);
        } catch (error) {
            this.completeOpen = false;
        }
    }

    applyCompletion(index) {
        const item = this.completeItems ? this.completeItems[index] : null;
        const word = this.currentWord();
        if (!item || !word) {
            this.closeCompletion();
            return;
        }
        this.closeCompletion();
        this.recordEdit();
        word.node.name = item;
        this.cursor = { node: word.node, kind: "leaf" };
        this.anchor = this.cursor;
        this.caret = item.length;
        this.syncFromAst();
        MathCanvas.SetFocus();
    }

    closeCompletion() {
        if (!this.completeOpen)
            return;
        this.completeOpen = false;
        if (this.completeList)
            Popover.Close(this.completeList);
    }

    /* The signature of the function whose argument is under the pointer,
     * or the unit a symbol names; "" for anything else. */
    hoverHelpAt(x, y) {
        if (!this.ast || !this.editorBox)
            return "";
        const slot = this.slotAtPoint(x, y);
        if (!slot)
            return "";
        return MathAssist.help(this.ast, slot, this.definitionOf);
    }

    /* ------------------------------------------------------------ drawing */

    mathStyle() {
        return Document.mathStyleFor(this.data, this.mathStyles);
    }

    resultStyle() {
        return Document.resultStyle(this.mathStyles);
    }

    Preview_Draw(p, width, height) {
        if (!Input.Text || !Input.Text.trim())
            return;
        MathLayout.draw(p, 4, 3, Input.Text, width - 8, height - 6,
                        this.mathStyle());
    }

    ResultView_Draw(p, width, height) {
        if (!this.data || !this.data.latex)
            return;
        const style = this.resultStyle();
        if (this.data.error)
            style.color = "#a51d2d";
        else if (this.data.warning || Document.isStale(this.data))
            style.color = "#8a6d00";
        MathLayout.draw(p, 4, 3, this.data.latex, width - 8, height - 6,
                        style);
    }

    Pick_Click() {
        if (this.onPick)
            this.onPick(this, Pick.Active);
    }

    BtnCopyRegion_Click() {
        if (this.onCopyRegion)
            this.onCopyRegion(this);
    }

    BtnDuplicate_Click() {
        if (this.onDuplicate)
            this.onDuplicate(this);
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}
