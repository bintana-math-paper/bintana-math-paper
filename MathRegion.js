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
        this.history = [];
        this.future = [];
        this.inlineResult = "";
        this.spaceStart = null;
        this.onToText = null;
        this.anchor = null;
        this.caret = 0;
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
            Output.Text = "Error: " + data.error;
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
        this.caret = 0;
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

    copySelection() {
        const target = this.selectionTarget();
        if (!target)
            return;
        Clipboard.Copy(MathAst.source(target));
    }

    cutSelection() {
        const target = this.selectionTarget();
        if (!target)
            return;
        Clipboard.Copy(MathAst.source(target));
        this.recordEdit();
        const empty = MathEdit.empty();
        this.ast = MathEdit.replace(this.ast, target, empty);
        this.cursor = { node: empty, kind: "empty" };
        this.anchor = this.cursor;
        this.caret = 0;
        this.syncFromAst();
    }

    pasteSelection() {
        if (this.cursor && this.cursor.kind &&
            this.cursor.kind.indexOf("assign.") === 0)
            return;
        Clipboard.Paste((text) => {
            if (!text)
                return;
            const node = this.parseSource(text);
            if (!node)
                return;
            const target = this.selectionTarget();
            this.recordEdit();
            this.ast = target ? MathEdit.replace(this.ast, target, node) : node;
            const leaf = MathEdit.firstLeaf(node);
            this.cursor = leaf ? { node: leaf,
                                   kind: leaf.type === "empty" ? "empty" : "leaf" }
                               : null;
            this.anchor = this.cursor;
            this.caret = this.caretEnd(this.cursor);
            this.syncFromAst();
            MathCanvas.SetFocus();
        });
    }

    snapshotEdit(source) {
        const text = source === undefined
                   ? (this.ast ? MathAst.source(this.ast) : "")
                   : source;
        const snapshot = { source: text, cursor: null, anchor: null,
                           caret: this.caret };
        if (this.cursor) {
            const path = MathEdit.path(this.ast, this.cursor.node);
            if (path)
                snapshot.cursor = { path: path, kind: this.cursor.kind,
                                    index: this.cursor.index };
        }
        if (this.anchor) {
            const path = MathEdit.path(this.ast, this.anchor.node);
            if (path)
                snapshot.anchor = { path: path, kind: this.anchor.kind,
                                    index: this.anchor.index };
        }
        return snapshot;
    }

    restoreEdit(snapshot) {
        this.ast = this.parseSource(snapshot.source) || { type: "empty" };
        this.cursor = null;
        if (snapshot.cursor) {
            const node = MathEdit.nodeAt(this.ast, snapshot.cursor.path);
            if (node)
                this.cursor = { node: node, kind: snapshot.cursor.kind,
                                index: snapshot.cursor.index };
        }
        if (!this.cursor) {
            this.cursor = this.firstCursor();
            this.caret = 0;
        } else {
            this.caret = snapshot.caret || 0;
            if (this.cursor.kind === "leaf") {
                const text = MathEdit.textOf(this.cursor.node) || "";
                this.caret = Math.min(this.caret, text.length);
            }
        }
        this.anchor = this.cursor;
        if (snapshot.anchor) {
            const node = MathEdit.nodeAt(this.ast, snapshot.anchor.path);
            if (node)
                this.anchor = { node: node, kind: snapshot.anchor.kind,
                                index: snapshot.anchor.index };
        }
        this.syncFromAst();
        this.updateEditButtons();
        MathCanvas.SetFocus();
    }

    recordEdit(source) {
        const snapshot = this.snapshotEdit(source);
        this.editBefore = snapshot.source;
        this.history.push(snapshot);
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
        const snapshot = this.history.pop();
        this.future.push(this.snapshotEdit());
        this.restoreEdit(snapshot);
    }

    redoEdit() {
        if (!this.future.length)
            return;
        this.editBefore = null;
        const snapshot = this.future.pop();
        this.history.push(this.snapshotEdit());
        this.restoreEdit(snapshot);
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
        this.caret = this.caretEnd(this.cursor);
        this.syncFromAst();
        MathCanvas.SetFocus();
    }

    /* A template from the palette or an Insert dialog (`Catalog`): linear
     * source with `■` for each slot, placed at the selection by
     * `MathEdit.placeTemplate`, with the caret in its first empty slot. */
    insertTemplate(template) {
        if (this.mode !== "2d" && !this.setMode("2d"))
            return false;
        if (!this.ast)
            this.ast = MathEdit.empty();
        let placed;
        try {
            placed = MathEdit.placeTemplate(this.ast, this.selectionTarget(),
                                            template, Catalog.Hole);
        } catch (error) {
            return false;
        }
        this.recordEdit();
        this.ast = placed.root;
        const cursor = placed.cursor;
        this.cursor = { node: cursor,
                        kind: cursor.type === "empty" ? "empty" : "leaf" };
        this.anchor = this.cursor;
        this.caret = this.caretEnd(this.cursor);
        this.syncFromAst();
        MathCanvas.SetFocus();
        return true;
    }

    /* One palette button: an editing action (`@fraction`, `@sum`…) or a
     * template.  Answers false for what the window has to do itself
     * (`@plot`, `@function`, `@unit`, `@matrix`). */
    paletteAction(insert) {
        const actions = {
            "@fraction": () => this.wrapSelected("/"),
            "@power": () => this.wrapSelected("^"),
            "@sqrt": () => this.wrapSelected("sqrt"),
            "@integral": () => this.wrapSelected("integral"),
            "@sum": () => this.wrapSelected("sum"),
            "@product": () => this.palette("product"),
            "@diff": () => this.palette("diff"),
            "@limit": () => this.palette("limit"),
            "@paren": () => this.palette("paren"),
            "@+": () => this.palette("+"),
            "@-": () => this.palette("-"),
            "@*": () => this.palette("*"),
            "@/": () => this.palette("/"),
            "@define": () => this.palette("define"),
            "@evaluate": () => this.palette("evaluate"),
            "@symbolic": () => this.palette("symbolic"),
            "@undo": () => this.undoEdit(),
            "@redo": () => this.redoEdit()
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
            this.palette(insert);
            return true;
        }
        return this.insertTemplate(insert);
    }

    /* Every button of the sidebar's math toolbars lands here. */
    palette(kind) {
        if (!kind)
            return;
        if (kind === "-") {
            this.minus();
            return;
        }
        if (kind === "/") {
            this.divide();
            return;
        }
        if (kind === "define") {
            this.define();
            return;
        }
        if (kind === "evaluate") {
            this.evaluate();
            return;
        }
        if (kind === "symbolic") {
            this.evaluate("→");
            return;
        }
        if (kind.length === 1 && kind.charCodeAt(0) > 127) {
            this.typeText(kind);
            return;
        }
        this.wrapSelected(kind);
    }

    define() {
        if (!this.ast || (this.ast.type !== "sym" &&
                          this.ast.type !== "call"))
            return;
        this.recordEdit();
        const assign = { type: "assign", lhs: MathAst.source(this.ast),
                         value: MathEdit.empty() };
        this.ast = assign;
        this.cursor = { node: assign, kind: "assign.value" };
        this.anchor = this.cursor;
        this.caret = 0;
        this.syncFromAst();
            MathCanvas.SetFocus();
    }

    minus() {
        const target = this.selectionTarget();
        if (!target)
            return;
        const left = this.caret === 0 &&
            (this.cursor.kind === "leaf" || this.cursor.kind === "empty" ||
             this.cursor.kind === "assign.value");
        this.recordEdit();
        const result = MathEdit.wrap(this.ast, target, left ? "negate" : "-");
        this.ast = result.root;
        this.cursor = { node: result.target,
                        kind: result.target &&
                              result.target.type === "empty" ? "empty" : "leaf" };
        this.anchor = this.cursor;
        this.caret = left ? 0 : this.caretEnd(this.cursor);
        this.syncFromAst();
    }

    divide() {
        const target = this.selectionTarget();
        if (!target)
            return;
        this.recordEdit();
        const result = MathEdit.divide(this.ast, target, this.caret);
        this.ast = result.root;
        this.cursor = { node: result.target,
                        kind: result.target &&
                              result.target.type === "empty" ? "empty" : "leaf" };
        this.anchor = this.cursor;
        this.caret = 0;
        this.syncFromAst();
    }

    /* Ctrl+G turns the Roman letter at the caret into its Greek equivalent,
     * the way the Greek toolbar's keyboard shortcut does. */
    greek() {
        const target = this.selectionTarget();
        if (!target || (target.type !== "sym" && target.type !== "unit"))
            return false;
        const text = MathEdit.textOf(target);
        let at = this.caret;
        if (at > 0)
            at--;
        if (at < 0 || at >= text.length)
            return false;
        const greek = MathEdit.greekLetter(text[at]);
        if (!greek)
            return false;
        this.recordEdit();
        const copy = target.type === "sym"
                   ? { type: "sym", name: text.slice(0, at) + greek +
                                              text.slice(at + 1) }
                   : { type: "unit", name: text.slice(0, at) + greek +
                                               text.slice(at + 1) };
        this.ast = MathEdit.replace(this.ast, target, copy);
        this.cursor = { node: copy, kind: "leaf" };
        this.anchor = this.cursor;
        this.caret = at + 1;
        this.syncFromAst();
        return true;
    }

    insertPi() {
        const target = this.selectionTarget();
        if (!target)
            return false;
        const at = this.cursor && this.cursor.kind === "leaf" ? this.caret : 0;
        this.recordEdit();
        const result = MathEdit.typeAt(this.ast, target, "π", at);
        this.ast = result.root;
        this.cursor = { node: result.target, kind: "leaf" };
        this.anchor = this.cursor;
        this.caret = result.index || 0;
        this.syncFromAst();
        return true;
    }

    /* `=` evaluates the formula; `→` (Ctrl+.) works it out symbolically.
     * On a formula that already ends in the other sign, the sign changes. */
    evaluate(sign) {
        const kind = sign === "→" ? "→" : "=";
        if (this.ast && this.ast.type === "eval") {
            if (!!this.ast.arrow === (kind === "→"))
                return;
            this.recordEdit();
            this.ast.arrow = kind === "→";
            if (!this.ast.arrow)
                delete this.ast.arrow;
            this.syncFromAst();
            MathCanvas.SetFocus();
            return;
        }
        const multi = this.anchor && this.cursor &&
            (this.anchor.node !== this.cursor.node ||
             this.anchor.kind !== this.cursor.kind);
        const target = multi ? this.selectionTarget() : this.ast;
        if (!target)
            return;
        this.recordEdit();
        const result = MathEdit.wrap(this.ast, target, kind);
        this.ast = result.root;
        this.cursor = { node: result.target, kind: "leaf" };
        this.anchor = this.cursor;
        this.caret = this.caretEnd(this.cursor);
        this.syncFromAst();
        MathCanvas.SetFocus();
    }

    typeText(text) {
        if (!this.ast || !text)
            return;
        const target = this.selectionTarget();
        if (!target)
            return;
        const at = this.cursor && this.cursor.kind === "leaf" ? this.caret : 0;
        this.recordEdit();
        const result = MathEdit.typeAt(this.ast, target, text, at);
        this.ast = result.root;
        this.cursor = { node: result.target, kind: "leaf" };
        this.anchor = this.cursor;
        this.caret = result.index || 0;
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
            this.caret = this.caretEnd(this.cursor);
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

    firstCursor() {
        const box = this.ast
                  ? MathLayout.layoutTree(this.ast, undefined, this.mathStyle())
                  : null;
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

    isSingleLeaf() {
        return this.ast && (this.ast.type === "num" ||
                            this.ast.type === "sym" ||
                            this.ast.type === "unit");
    }

    /* Space takes the selection out one expression at a time -- term, its
     * denominator or argument, the whole expression -- and one more brings
     * the editing lines back to where the cycle began. */
    expandSelection() {
        if (!this.ast)
            return;
        const firstCycle = !this.spaceStart;
        if (firstCycle)
            this.spaceStart = { anchor: this.anchor, cursor: this.cursor,
                                caret: this.caret };
        if (!this.anchor || !this.cursor) {
            const last = MathEdit.lastLeaf(this.ast);
            if (last) {
                this.cursor = { node: last,
                                kind: last.type === "empty" ? "empty" : "leaf" };
                this.anchor = this.cursor;
            }
        }
        let target = this.selectionTarget() || this.cursor ||
                     { node: this.ast, kind: "leaf" };
        let node = target.node || this.ast;
        if (node === this.ast) {
            if (!firstCycle) {
                this.resetSpaceCycle();
                return;
            }
            const last = MathEdit.lastLeaf(this.ast);
            if (!last) {
                this.resetSpaceCycle();
                return;
            }
            node = last;
            this.cursor = { node: last,
                            kind: last.type === "empty" ? "empty" : "leaf" };
            this.anchor = this.cursor;
        }
        if (this.anchor && this.cursor &&
            (this.anchor.node !== this.cursor.node ||
             this.anchor.kind !== this.cursor.kind))
            node = MathEdit.commonAncestor(this.ast, this.anchor.node,
                                           this.cursor.node) || node;
        const parent = MathEdit.parentOf(this.ast, node);
        if (!parent) {
            this.resetSpaceCycle();
            return;
        }
        const first = MathEdit.firstLeaf(parent);
        const last = MathEdit.lastLeaf(parent);
        if (!first || !last) {
            this.resetSpaceCycle();
            return;
        }
        this.anchor = { node: first,
                        kind: first.type === "empty" ? "empty" : "leaf" };
        this.cursor = { node: last,
                        kind: last.type === "empty" ? "empty" : "leaf" };
        this.caret = MathEdit.textOf(last).length;
        this.updateMatrixTools();
        MathCanvas.Redraw();
    }

    resetSpaceCycle() {
        const start = this.spaceStart;
        this.spaceStart = null;
        if (!start)
            return;
        this.anchor = start.anchor;
        this.cursor = start.cursor;
        this.caret = start.caret || 0;
        this.updateMatrixTools();
        MathCanvas.Redraw();
    }

    /* The caret after a character just typed into a new region. */
    caretToEnd() {
        const box = this.ast
                  ? MathLayout.layoutTree(this.ast, undefined, this.mathStyle())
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
        this.cursor = { node: last.node, kind: last.kind,
                        index: last.index };
        this.anchor = this.cursor;
        this.caret = MathEdit.textOf(last.node).length;
        MathCanvas.Redraw();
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
        this.caret = this.caretEnd(this.cursor);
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

    /* The names and numbers the editing lines cover, for the Equation
     * format dialog.  A caret with no selection covers its own leaf. */
    selectionStyles() {
        const names = [], numbers = [];
        const target = this.selectionTarget() || this.ast;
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

    styleOfSelection() {
        const selected = this.selectionStyles();
        if (selected.names.length) {
            const styles = this.data && this.data.nameStyles;
            return styles && styles[selected.names[0]]
                 ? styles[selected.names[0]] : "Variables";
        }
        if (selected.numbers.length) {
            const styles = this.data && this.data.numberStyles;
            return styles && styles[selected.numbers[0]]
                 ? styles[selected.numbers[0]] : "Constants";
        }
        return "Variables";
    }

    StyleChanged() {
        this.resizeEditor();
        this.resizePreview();
        this.Preview.Redraw();
        this.MathCanvas.Redraw();
        this.ResultView.Redraw();
    }

    /* ------------------------------------------------------------ editor */

    caretEnd(cursor) {
        return cursor && cursor.kind === "leaf"
             ? MathEdit.textOf(cursor.node).length : 0;
    }

    caretFromPoint(slot, x) {
        if (!slot || slot.kind !== "leaf")
            return 0;
        const length = MathEdit.textOf(slot.node).length;
        if (!length || slot.w <= 0)
            return length;
        const origin = this.editorAt;
        /* At 100% the canvas and the layout share their pixels; at another
         * zoom the click has to be brought into the layout's coordinates. */
        const sx = origin && (this.zoom || 1) !== 1
                 ? (x - origin.x) / origin.scale : x;
        const ratio = (sx - slot.x) / slot.w;
        let at = Math.round(ratio * length);
        if (at < 0) at = 0;
        if (at > length) at = length;
        return at;
    }

    caretX(p, slot, caret) {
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

    MathCanvas_Draw(p, width, height) {
        if (!this.ast)
            return;
        const zoom = this.zoom || 1;
        const viewWidth = width / zoom, viewHeight = height / zoom;
        const box = MathLayout.layoutTree(this.ast,
                                          MathLayout.painterMeasure(p),
                                          this.mathStyle());
        this.editorBox = box;

        p.Push();
        p.Scale(zoom);
        const at = MathLayout.drawBox(p, box, 4, 3,
                                      viewWidth - 8, viewHeight - 6);
        this.editorAt = at ? { scale: at.scale * zoom,
                               x: at.x * zoom, y: at.y * zoom } : null;
        if (!at) {
            p.Pop();
            return;
        }

        if (this.inlineResult) {
            const result = MathLayout.layout(this.inlineResult, undefined,
                                             this.resultStyle());
            if (result) {
                const rx = at.x + box.w * at.scale + 10;
                const ry = at.y + (box.axis - result.axis) * at.scale;
                const resultStyle = this.resultStyle();
                if (this.data && this.data.error)
                    resultStyle.color = "#a51d2d";
                else if (this.data &&
                         (this.data.warning || Document.isStale(this.data)))
                    resultStyle.color = "#8a6d00";
                MathLayout.draw(p, rx, ry, this.inlineResult,
                                Math.max(40, viewWidth - rx - 4),
                                result.h + 4, resultStyle);
            }
        }

        const focus = this.findCursorSlot(box) || this.firstSlot(box);
        if (!focus) {
            p.Pop();
            return;
        }

        const selected = this.selectedSlots(box);

        p.Color = "rgba(53,132,228,0.12)";
        for (let i = 0; i < selected.length; i++) {
            const slot = selected[i];
            p.Rectangle(at.x + slot.x * at.scale,
                        at.y + slot.y * at.scale,
                        Math.max(2, slot.w * at.scale),
                        Math.max(12, slot.h * at.scale));
            p.Fill();
        }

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
        } else {
            const y = at.y + focus.y * at.scale;
            const h = Math.max(12, focus.h * at.scale);
            const caret = focus.kind === "leaf"
                        ? Math.min(this.caret, MathEdit.textOf(focus.node).length)
                        : 0;
            const cx = at.x + this.caretX(p, focus, caret) * at.scale;
            p.Color = "#3574e2";
            p.LineWidth = 1.5;
            p.MoveTo(cx, y + 1);
            p.LineTo(cx, y + h - 1);
            p.Stroke();
        }

        this.selectionHandles = [];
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
            this.selectionHandles = handles.map((handle) =>
                ({ kind: handle.kind,
                   x: handle.x * zoom, y: handle.y * zoom }));
        }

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
                                                MathLayout.painterMeasure(p),
                                                this.mathStyle());
            if (ghost) {
                const gx = (this.dragAt.x + 12) / zoom;
                const gy = this.dragAt.y / zoom - ghost.h / 2;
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
        const exact = MathLayout.slotInBox(this.editorBox, sx, sy);
        if (exact && MathEdit.target(exact))
            return exact;
        return this.slotNearPoint(x, y);
    }

    slotNearPoint(x, y) {
        if (!this.editorBox || !this.editorAt)
            return null;
        const sx = (x - this.editorAt.x) / this.editorAt.scale;
        const sy = (y - this.editorAt.y) / this.editorAt.scale;
        let best = null;
        let bestDistance = 0;
        for (let i = 0; i < this.editorBox.slots.length; i++) {
            const slot = this.editorBox.slots[i];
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

    handleAt(x, y) {
        for (let i = 0; i < this.selectionHandles.length; i++) {
            const handle = this.selectionHandles[i];
            if (Math.abs(x - handle.x) <= 7 && Math.abs(y - handle.y) <= 7)
                return handle.kind;
        }
        return null;
    }

    MathCanvas_MouseDown(x, y, button, ctrl, shift) {
        const handle = this.handleAt(x, y);
        if (handle) {
            this.resizing = handle;
            this.dragging = false;
            MathCanvas.SetFocus();
            return;
        }
        const slot = this.slotAtPoint(x, y);
        if (!slot)
            return;
        this.cursor = { node: slot.node, kind: slot.kind, index: slot.index };
        this.caret = this.caretFromPoint(slot, x);
        if (!shift || !this.anchor)
            this.anchor = this.cursor;
        this.updateMatrixTools();
        MathCanvas.SetFocus();

        /* **Ctrl+click a defined name goes to its definition; Ctrl+drag
         * still moves it.**  The press waits: a movement starts the drag, a
         * release without one asks the paper. */
        if (ctrl && !shift && this.onDefinition) {
            const source = this.selectionTarget();
            const name = source && (source.type === "sym" || source.type === "call")
                       ? source.name : "";

            if (name && this.definitionOf && this.definitionOf(name)) {
                this.pendingDefinition = { name: name, source: source,
                                           x: x, y: y };
                MathCanvas.Redraw();
                return;
            }
        }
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
        if (this.pendingDefinition) {
            const pending = this.pendingDefinition;
            if (Math.abs(x - pending.x) + Math.abs(y - pending.y) > 3) {
                this.pendingDefinition = null;
                this.moving = true;
                this.copying = false;
                this.dragNode = pending.source;
                this.dropSlot = null;
                this.dragAt = { x: x, y: y };
                this.dragging = false;
            }
        }
        if (!this.resizing && !this.moving && !this.dragging) {
            const help = this.hoverHelpAt(x, y);
            const want = help || this.baseTooltip || "";
            if (MathCanvas.Tooltip !== want)
                MathCanvas.Tooltip = want;
        }
        if (this.resizing) {
            const slot = this.slotAtPoint(x, y);
            if (!slot)
                return;
            const cursor = { node: slot.node, kind: slot.kind, index: slot.index };
            if (this.resizing === "start")
                this.anchor = cursor;
            else
                this.cursor = cursor;
            this.caret = this.caretFromPoint(slot, x);
            this.updateMatrixTools();
            MathCanvas.Redraw();
            return;
        }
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
        this.caret = this.caretFromPoint(slot, x);
        this.updateMatrixTools();
        MathCanvas.Redraw();
    }

    MathCanvas_MouseUp(x, y) {
        if (this.pendingDefinition) {
            const name = this.pendingDefinition.name;
            this.pendingDefinition = null;
            if (this.onDefinition)
                this.onDefinition(name);
            MathCanvas.SetFocus();
            MathCanvas.Redraw();
            return;
        }
        if (this.resizing) {
            this.resizing = null;
            MathCanvas.Redraw();
            return;
        }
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

    MathCanvas_MouseCancel() {
        this.pendingDefinition = null;
        this.pan = null;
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
        this.caret = this.caretEnd(this.cursor);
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
        const keypad = key.indexOf("KP_") === 0;
        key = MathEdit.normalizeKey(key);
        /* a selection Space made: a name typed now multiplies it */
        const spaced = !!this.spaceStart;
        if (key !== "space")
            this.spaceStart = null;

        /* A completion list keeps the keyboard: arrows walk it, Return or
         * Tab takes the word, Escape only closes it. */
        if (this.completeOpen) {
            if (key === "Escape") {
                this.closeCompletion();
                return true;
            }
            if (key === "Up" || key === "Down") {
                const count = this.completeItems ? this.completeItems.length : 0;
                if (count) {
                    this.completeAt = (this.completeAt +
                                       (key === "Down" ? 1 : count - 1)) % count;
                    this.completeMoved = true;
                    this.completeList.Index = this.completeAt;
                }
                return true;
            }
            /* Return on a word that is complete already (`kg`, which `kgf`
             * extends) keeps it and goes on as Return does; Tab, or an
             * arrow first, takes the offer */
            const word = key === "Return" && !this.completeMoved ? this.currentWord() : null;
            const whole = word && this.completion.indexOf(word.text) >= 0;
            if (!whole && (key === "Return" || key === "Tab" ||
                           key === "ISO_Left_Tab")) {
                this.applyCompletion(this.completeAt);
                return true;
            }
            this.closeCompletion();
        }
        if (ctrl && key === "space") {
            this.offerCompletion(true);
            return true;
        }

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

        if (ctrl && (key === "c" || key === "C")) {
            this.copySelection();
            return true;
        }
        if (ctrl && (key === "x" || key === "X")) {
            this.cutSelection();
            return true;
        }
        if (ctrl && (key === "v" || key === "V")) {
            this.pasteSelection();
            return true;
        }
        if (ctrl && !shift && (key === "g" || key === "G")) {
            this.greek();
            return true;
        }
        if (ctrl && shift && (key === "p" || key === "P")) {
            this.insertPi();
            return true;
        }
        /* Ctrl+. is Mathcad's symbolic evaluation, `→` */
        if (ctrl && !shift && key === "period") {
            this.evaluate("→");
            return true;
        }

        /* Leave the form's shortcuts alone: Ctrl+S, Ctrl+O and the rest are
         * not text typed into the formula.  A keypad key sometimes arrives
         * with a synthetic Alt from the keymap; it is still a digit. */
        if (ctrl || (alt && !keypad))
            return false;

        if (key === "Escape") {
            if (this.onBareEscape) {
                this.onBareEscape();
                return true;
            }
            this.setMode("text");
            Input.SetFocus();
            return true;
        }
        if (key === "Return") {
            if (this.onCommit) {
                this.onCommit();
                return true;
            }
            return false;
        }
        if (key === "space" && this.ast) {
            /* a lone name and a space is prose; a lone number and a space
             * is waiting for its unit (`2 kg`) */
            if (this.isSingleLeaf() && this.ast.type !== "num" &&
                this.onToText) {
                this.onToText();
                return true;
            }
            this.expandSelection();
            return true;
        }
        if (key === "Insert") {
            if (this.cursor && this.cursor.kind === "leaf") {
                const length = MathEdit.textOf(this.cursor.node).length;
                this.caret = this.caret === 0 ? length : 0;
                MathCanvas.Redraw();
                return true;
            }
        }
        if (key === "backslash") {
            this.wrapSelected("sqrt");
            return true;
        }
        if ((key === "Left" || key === "Right") && this.cursor &&
            this.cursor.kind === "leaf") {
            const length = MathEdit.textOf(this.cursor.node).length;
            if (key === "Left" && this.caret > 0) {
                this.caret--;
                MathCanvas.Redraw();
                return true;
            }
            if (key === "Right" && this.caret < length) {
                this.caret++;
                MathCanvas.Redraw();
                return true;
            }
        }
        if (key === "Left" || key === "Right" || key === "Up" || key === "Down" ||
            key === "Tab" || key === "ISO_Left_Tab") {
            this.moveCursor(key === "Left" || key === "Up" || key === "ISO_Left_Tab" ? -1 : 1,
                            shift === true);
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
            if (!target)
                return true;

            const targetText = MathEdit.textOf(target);
            const atEnd = this.caret >= targetText.length;

            /* A group's parentheses go as a pair: Backspace at the first
             * character, Delete at the last, takes both away and leaves the
             * expression. */
            let group = null, node = target;
            while (node && node !== this.ast) {
                const parent = MathEdit.parentOf(this.ast, node);
                if (parent && parent.type === "group") {
                    group = parent;
                    break;
                }
                node = parent;
            }
            if (group &&
                ((key === "BackSpace" && this.caret === 0 &&
                  MathEdit.firstLeaf(group.value) === target) ||
                 (key === "Delete" && atEnd &&
                  MathEdit.lastLeaf(group.value) === target))) {
                this.recordEdit();
                this.ast = MathEdit.replace(this.ast, group, group.value);
                this.cursor = this.firstCursor();
                this.anchor = this.cursor;
                this.caret = 0;
                this.syncFromAst();
                return true;
            }

            /* Just after an operator (or just before it) Backspace/Delete
             * puts the editing line on the sign, so typing replaces it; a
             * second Backspace deletes it.  A conversion's `to` is such a
             * sign; its empty target has no text to put the line before. */
            if (this.cursor &&
                (this.cursor.kind === "leaf" || this.cursor.kind === "empty") &&
                target.type !== "empty") {
                let node = target;
                let parent = MathEdit.parentOf(this.ast, node);
                while (parent) {
                    if (parent.type === "binary" &&
                        ((key === "BackSpace" && this.caret === 0 &&
                          parent.right &&
                          MathEdit.firstLeaf(parent.right) === target) ||
                         (key === "Delete" && atEnd &&
                          parent.left &&
                          MathEdit.lastLeaf(parent.left) === target))) {
                        this.cursor = { node: parent,
                                        kind: parent.op === "/"
                                              ? "fraction.op" : "binary.op" };
                        this.anchor = this.cursor;
                        this.caret = 0;
                        this.updateMatrixTools();
                        MathCanvas.Redraw();
                        return true;
                    }
                    if (parent.type === "convert" &&
                        ((key === "BackSpace" && this.caret === 0 &&
                          parent.unit &&
                          MathEdit.firstLeaf(parent.unit) === target) ||
                         (key === "Delete" && atEnd &&
                          parent.value &&
                          MathEdit.lastLeaf(parent.value) === target))) {
                        this.cursor = { node: parent, kind: "convert.op" };
                        this.anchor = this.cursor;
                        this.caret = 0;
                        this.updateMatrixTools();
                        MathCanvas.Redraw();
                        return true;
                    }
                    if (parent === this.ast)
                        break;
                    node = parent;
                    parent = MathEdit.parentOf(this.ast, node);
                }
            }

            /* An operator the cursor sits on: take the operator away and
             * keep the side the caret came from. */
            if (this.cursor &&
                (this.cursor.kind === "binary.op" ||
                 this.cursor.kind === "fraction.op" ||
                 this.cursor.kind === "eval.op" ||
                 this.cursor.kind === "convert.op")) {
                const node = this.cursor.node;
                if (node && node.type === "eval") {
                    this.recordEdit();
                    this.ast = MathEdit.replace(this.ast, node, node.value);
                    this.cursor = this.firstCursor();
                    this.anchor = this.cursor;
                    this.caret = 0;
                    this.syncFromAst();
                    return true;
                }
                if (node && node.type === "convert") {
                    this.recordEdit();
                    this.ast = MathEdit.replace(this.ast, node,
                                                node.value || MathEdit.empty());
                    this.cursor = this.firstCursor();
                    this.anchor = this.cursor;
                    this.caret = 0;
                    this.syncFromAst();
                    return true;
                }
                if (node && node.type === "binary") {
                    const keep = key === "BackSpace" ? node.left : node.right;
                    this.recordEdit();
                    this.ast = MathEdit.replace(this.ast, node,
                                                keep || MathEdit.empty());
                    this.cursor = this.firstCursor();
                    this.anchor = this.cursor;
                    this.caret = 0;
                    this.syncFromAst();
                    return true;
                }
            }

            /* Backspace in the empty side of a binary removes the sign and
             * leaves the other side: this is how `1 + 2 =` loses its `=`.  A
             * conversion with no target yet loses its `to` the same way. */
            if (target.type === "empty") {
                const parent = MathEdit.parentOf(this.ast, target);
                if (parent && parent.type === "binary" &&
                    ((key === "BackSpace" && parent.right === target) ||
                     (key === "Delete" && parent.left === target))) {
                    const keep = parent.right === target ? parent.left
                                                          : parent.right;
                    this.recordEdit();
                    this.ast = MathEdit.replace(this.ast, parent,
                                                keep || MathEdit.empty());
                    this.cursor = this.firstCursor();
                    this.anchor = this.cursor;
                    this.caret = 0;
                    this.syncFromAst();
                    return true;
                }
                if (parent && parent.type === "convert" &&
                    ((key === "BackSpace" && parent.unit === target) ||
                     (key === "Delete" && parent.value === target))) {
                    const keep = parent.unit === target ? parent.value
                                                        : parent.unit;
                    this.recordEdit();
                    this.ast = MathEdit.replace(this.ast, parent,
                                                keep || MathEdit.empty());
                    this.cursor = this.firstCursor();
                    this.anchor = this.cursor;
                    this.caret = 0;
                    this.syncFromAst();
                    return true;
                }
            }

            this.recordEdit();
            const result = MathEdit.backspaceAt(this.ast, target, this.caret);
            this.ast = result.root;
            this.cursor = result.target ? { node: result.target, kind: "leaf" } : null;
            this.anchor = this.cursor;
            this.caret = result.index || 0;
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
        else if (key === "colon") text = ":";
        else if (key === "parenleft") text = "(";
        else if (key === "parenright") text = ")";
        else if (key === "bracketleft") text = "[";
        else if (key === "bracketright") text = "]";
        else if (key === "comma") text = ",";
        else if (key === "semicolon") text = ";";
        else if (key === "apostrophe") text = "'";
        else if (key === "underscore") text = "_";
        else if (key === "space") text = " ";

        if (text.length !== 1 || text === " ")
            return false;

        /* The cursor on a conversion's `to`: what it asks for is the unit, so
         * typing fills the target instead of replacing the conversion with
         * the letter. */
        if (this.cursor && this.cursor.kind === "convert.op" &&
            text !== "=") {
            const node = this.cursor.node;
            const unit = node && node.type === "convert" ? node.unit : null;
            if (unit) {
                this.cursor = { node: unit,
                                kind: unit.type === "empty" ? "empty" : "leaf" };
                this.anchor = this.cursor;
                this.caret = MathEdit.textOf(unit).length;
            }
        }

        /* `:` after a name starts a definition. */
        if (text === ":") {
            this.define();
            return true;
        }

        /* `d(` starts a call: the name becomes the function and the cursor
         * moves into its first argument.  `)` only closes it; the tree keeps
         * the call and the next key can define or evaluate it. */
        if (text === "(") {
            if (this.ast && this.ast.type === "sym" &&
                this.selectionTarget() === this.ast) {
                this.recordEdit();
                const call = { type: "call", name: this.ast.name,
                               args: [MathEdit.empty()] };
                this.ast = call;
                this.cursor = { node: call, kind: "call.argument", index: 0 };
                this.anchor = this.cursor;
                this.caret = 0;
                this.syncFromAst();
                return true;
            }
            const target = this.selectionTarget();
            this.recordEdit();
            const result = MathEdit.wrap(this.ast, target, "paren");
            this.ast = result.root;
            this.cursor = { node: result.target,
                            kind: result.target &&
                                  result.target.type === "empty"
                                  ? "empty" : "leaf" };
            this.anchor = this.cursor;
            this.caret = target ? this.caretEnd(this.cursor) : 0;
            this.syncFromAst();
            return true;
        }
        if (text === ")") {
            if (this.ast && (this.ast.type === "call" ||
                             this.ast.type === "group"))
                return true;
        }
        if (text === "'") {
            this.wrapSelected("paren");
            return true;
        }

        /* `=` evaluates the whole formula, unless the cursor is on a sign
         * and the person is changing it to a relation. */
        if (text === "=" &&
            !(this.cursor && (this.cursor.kind === "binary.op" ||
                              this.cursor.kind === "fraction.op" ||
                              this.cursor.kind === "eval.op"))) {
            this.evaluate();
            return true;
        }

        /* With the cursor on an operator, another operator is a correction,
         * not a template: a fraction becomes a product and the other way
         * round, without dismantling what is on either side. */
        if (this.cursor &&
            (this.cursor.kind === "binary.op" ||
             this.cursor.kind === "fraction.op" ||
             this.cursor.kind === "eval.op") &&
            (text === "+" || text === "-" || text === "*" || text === "/" ||
             text === "^" || text === "=")) {
            const node = this.cursor.node;
            if (node && node.type === "binary") {
                this.recordEdit();
                node.op = text;
                const kind = text === "/" ? "fraction.op" : "binary.op";
                this.cursor = { node: node, kind: kind };
                this.anchor = this.cursor;
                this.caret = 0;
                this.syncFromAst();
                return true;
            }
            if (node && node.type === "eval") {
                if (text === "=") {
                    /* `=` on a `→` turns it into an evaluation */
                    if (node.arrow) {
                        this.recordEdit();
                        delete node.arrow;
                        this.syncFromAst();
                    }
                    return true;
                }
                this.recordEdit();
                const next = { type: "binary", op: text, left: node.value,
                               right: MathEdit.empty(), implicit: false };
                this.ast = MathEdit.replace(this.ast, node, next);
                this.cursor = { node: next.right, kind: "empty" };
                this.anchor = this.cursor;
                this.caret = 0;
                this.syncFromAst();
                return true;
            }
        }

        /* `2e-3` is a number, as the linear source reads it */
        if (text === "-" && this.cursor && this.cursor.kind === "leaf") {
            const target = this.selectionTarget();
            const sign = MathEdit.exponentSign(this.ast, target, this.caret);
            if (sign) {
                this.recordEdit();
                this.ast = sign.root;
                this.cursor = { node: sign.target, kind: "leaf" };
                this.anchor = this.cursor;
                this.caret = sign.index;
                this.syncFromAst();
                return true;
            }
        }
        if (text === "-") {
            this.minus();
            return true;
        }
        if (text === "/") {
            this.divide();
            return true;
        }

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
            if (!target)
                return true;
            this.recordEdit();
            const result = MathEdit.wrap(this.ast, target, text);
            this.ast = result.root;
            this.cursor = { node: result.target,
                            kind: result.target && result.target.type === "empty" ? "empty" : "leaf" };
            this.anchor = this.cursor;
            this.caret = this.caretEnd(this.cursor);
            this.syncFromAst();
            return true;
        }

        const target = this.selectionTarget();
        if (!target)
            return true;
        const at = this.cursor && this.cursor.kind === "leaf" ? this.caret : 0;
        this.recordEdit();
        /* Space took the selection out to an expression; a letter now is
         * what multiplies it (`v*2 [Space] s` is v·2 s), not its
         * replacement: Space never deletes what it selected. */
        const product = spaced && MathEdit.isLetter(text) &&
                        target.type !== "empty" && target.type !== "assign" &&
                        target.type !== "eval" && target.type !== "convert";
        const result = product
                     ? MathEdit.implicitProduct(this.ast, target, text)
                     : MathEdit.typeAt(this.ast, target, text, at);
        this.ast = result.root;
        this.cursor = { node: result.target, kind: "leaf" };
        this.anchor = this.cursor;
        this.caret = result.index || 0;
        this.syncFromAst();
        if (MathEdit.isLetter(text))
            Timer.After(0, () => this.offerCompletion(false));
        return true;
    }

    /* --------------------------------------------------------- completion */

    /* The name being typed: the leaf the cursor is in, up to the caret. */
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
        const prefix = word.text.toLowerCase();
        const matches = [];
        for (let i = 0; i < this.completion.length; i++) {
            const item = this.completion[i];
            if (item.toLowerCase().indexOf(prefix) === 0 &&
                item !== word.text) {
                matches.push(item);
                if (matches.length >= 8)
                    break;
            }
        }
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
        let node = MathEdit.target(slot);
        if (!node)
            return "";
        /* A name the paper defines answers with its value and region, and a
         * unit or constant with Catalog's help. */
        if (node.type === "sym" && this.definitionOf) {
            const defined = this.definitionOf(node.name);
            if (defined)
                return defined;
        }
        if (node.type === "call") {
            const defined = this.definitionOf && this.definitionOf(node.name);
            return defined || Catalog.help(node.name);
        }
        let parent = MathEdit.parentOf(this.ast, node);
        while (parent) {
            if (parent.type === "call") {
                const defined = this.definitionOf && this.definitionOf(parent.name);
                return defined || Catalog.help(parent.name);
            }
            if (parent === this.ast)
                break;
            node = parent;
            parent = MathEdit.parentOf(this.ast, node);
        }
        if (slot.kind === "leaf" && slot.node && slot.node.type === "sym") {
            const defined = this.definitionOf && this.definitionOf(slot.node.name);
            if (defined)
                return defined;
            return Catalog.help(slot.node.name);
        }
        return "";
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
