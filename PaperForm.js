/*
 * PaperForm -- the Math Papper window.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A paper is a document of regions in a vertical scroller.  Adding or removing
 * a region is undoable; the text inside an editor has the editor's own undo.
 * Every math region is evaluated in order after a short pause, so a definition
 * above an expression is what the expression sees.
 */
"use strict";

class PaperForm extends Form {

    Form_Open() {
        this.engine    = new Engine();
        this.views     = [];
        this.pageSeparators = [];
        this.document  = null;
        this.path      = "";
        this.timer     = null;
        this.dirty     = false;

        this.undo = new UndoStack();
        this.undo.Limit = 100;
        this.undo.OnChange = () => this.updateUndo();

        this.captureDirectory = "";
        this.mathmlPath = "";
        for (let i = 0; i < Application.Arguments.length; i++) {
            const argument = String(Application.Arguments[i]);
            if (argument.indexOf("--capture=") === 0)
                this.captureDirectory = argument.slice(10);
            else if (argument.indexOf("--mathml=") === 0)
                this.mathmlPath = argument.slice(9);
        }

        try {
            const given = Application.Arguments[0];
            if (given && File.Exists(given) && this.open(given)) {
                this.scheduleOutput();
                return;
            }
        } catch (error) {
            Logger.Warning("math-papper: " + error.message);
        }

        this.newDocument(Document.example(), "");
        this.scheduleOutput();
    }

    /* Debug output: `--capture=<dir>` saves the window and each region
     * through Widget.Capture(); `--mathml=<file>` writes the MathML HTML.
     * Both wait for layout and then close. */
    scheduleOutput() {
        if (!this.captureDirectory && !this.mathmlPath)
            return;
        Timer.After(1200, () => {
            if (this.captureDirectory) {
                try {
                    File.SaveBytes(
                        Path.Join(this.captureDirectory, "window.png"),
                        this.Capture());
                    for (let i = 0; i < this.views.length; i++) {
                        const view = this.views[i];
                        if (!view.Name)
                            continue;
                        try {
                            File.SaveBytes(
                                Path.Join(this.captureDirectory,
                                          view.Name + ".png"),
                                view.Capture());
                        } catch (error) {
                            Logger.Warning("math-papper capture " +
                                           view.Name + ": " + error.message);
                        }
                    }
                } catch (error) {
                    Logger.Warning("math-papper capture: " + error.message);
                }
            }
            if (this.mathmlPath) {
                try {
                    File.Save(this.mathmlPath,
                              Mathml.document(this.document));
                } catch (error) {
                    Logger.Warning("math-papper MathML: " + error.message);
                }
            }
            this.Close();
        });
    }

    /* ------------------------------------------------------------ document */

    newDocument(document, path) {
        this.document = document;
        this.path = path || "";

        this.rebuild();
        this.recalculate();
        this.dirty = false;

        this.undo.Clear();
        this.undo.MarkClean();
        this.updateUndo();
    }

    rebuild() {
        this.views = [];
        this.pageSeparators = [];
        Regions.Clear();
        const layout = Pdf.pageMap(this.document);

        for (let i = 0; i < this.document.regions.length; i++) {
            const data = this.document.regions[i];
            if (i > 0 && data.type !== "pagebreak")
                this.addPageSeparator(i);
            let view = null;

            if (data.type === "math")
                view = new MathRegion();
            else if (data.type === "text")
                view = new TextRegion();
            else if (data.type === "pagebreak")
                view = new PageBreakRegion();
            else if (data.type === "data")
                view = new DataRegion();
            else if (data.type === "matrix")
                view = new MatrixRegion();
            else if (data.type === "plot")
                view = new PlotRegion();
            else if (data.type === "solve")
                view = new SolveRegion();
            else if (data.type === "ode")
                view = new OdeRegion();
            else
                continue;

            view.data = data;
            view.picked = false;
            view.Load(data);
            view.onChange = () => this.edited();
            view.onEdit = (before, after) => this.recordFormulaEdit(view, before, after);
            view.onUndo = () => {
                if (this.undo.Undo())
                    this.dirty = true;
            };
            view.onRedo = () => {
                if (this.undo.Redo())
                    this.dirty = true;
            };
            view.onPick = (pickedView, active) => this.pickRegion(pickedView, active);
            view.onCopyRegion = () => this.copyRegion(view);
            view.onDuplicate = () => this.duplicateRegion(view);
            view.onRemove = () => this.removeRegion(view);

            if (view.setEngine)
                view.setEngine(this.engine);

            view.Name = "Region" + (this.views.length + 1);
            Regions.Add(view);
            this.views.push(view);
        }

        if (this.document.title !== Title.Text)
            Title.Text = this.document.title;
        Precision.Value = Document.precisionValue(this.document.precision);
        PageMargin.Value = Document.marginValue(this.document.margin);
        this.updatePageSeparators();
        this.updatePickButton();
    }

    addPageSeparator(index) {
        const label = new Label();
        label.Text = "";
        label.Style = "dim-label";
        label.HAlign = "Fill";
        label.Margin = 4;
        label.Visible = false;
        Regions.Add(label);
        this.pageSeparators.push({ label: label, index: index });
    }

    updatePageSeparators() {
        if (!this.document || !this.pageSeparators)
            return;
        const layout = Pdf.pageMap(this.document);
        for (let i = 0; i < this.pageSeparators.length; i++) {
            const separator = this.pageSeparators[i];
            const entry = layout.map[separator.index];
            const visible = entry && entry.startsPage && entry.page > 1;
            separator.label.Text = visible ? "Page " + entry.page : "";
            separator.label.Visible = visible;
        }
    }

    recalculate() {
        if (this.timer) {
            this.timer.Stop();
            this.timer = null;
        }

        this.engine.evaluateDocument(this.document);

        for (let i = 0; i < this.views.length; i++) {
            const view = this.views[i];
            if (view.data.type === "math" || view.data.type === "solve" ||
                view.data.type === "ode" || view.data.type === "data" ||
                view.data.type === "matrix")
                view.Present(view.data);
            else if (view.data.type === "plot")
                view.Redraw();
        }
        this.updatePageSeparators();
        this.updateStatus();
    }

    edited() {
        this.dirty = true;
        if (this.timer)
            this.timer.Stop();
        this.timer = Timer.After(250, () => {
            this.timer = null;
            this.recalculate();
        });
    }

    snapshot() {
        return this.document.toJSON();
    }

    restore(text) {
        this.document = Document.parse(text);
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.updateUndo();
    }

    /* ------------------------------------------------------------- regions */

    addRegion(type) {
        const before = this.snapshot();
        let data = null;

        if (type === "math")
            data = { type: "math", source: "1+1" };
        else if (type === "text")
            data = { type: "text", source: "Text" };
        else if (type === "pagebreak")
            data = { type: "pagebreak" };
        else if (type === "data")
            data = { type: "data", source: "x, y\n1, 2\n2, 4\n3, 5",
                     xcolumn: "", ycolumn: "", chart: "scatter",
                     degree: 1, bins: 0, model: "polynomial",
                     palette: "default", band: "none" };
        else if (type === "matrix")
            data = { type: "matrix", source: "1, 2\n3, 4",
                     operation: "determinant", right: "" };
        else if (type === "plot")
            data = { type: "plot", expression: "sin(x)", xmin: 0,
                     xmax: 6.283185307, labels: "" };
        else if (type === "solve")
            data = { type: "solve", equations: "x + y = 3\nx - y = 1",
                     variables: "x, y", guess: "", bounds: "", weights: "",
                     mode: "find", constraints: "" };
        else if (type === "ode")
            data = { type: "ode", expression: "-y", x0: "0", y0: "1",
                     x1: "2", steps: "40", tolerance: "", event: "",
                     stiff: false, order: 1, dy0: "", dae: false };
        else
            return;

        this.document.regions.push(data);
        this.rebuild();
        this.recalculate();
        this.dirty = true;

        const after = this.snapshot();
        this.undo.Add("Add a region",
                      () => this.restore(after),
                      () => this.restore(before));
        this.updateUndo();

        const last = this.views[this.views.length - 1];
        if (last)
            Timer.After(0, () => last.SetFocusHere());
    }

    copyRegion(view) {
        const text = Document.regionPayload(view.data);
        if (!text)
            return;
        Clipboard.Copy(text);
        this.Status.Text = "Copied a region";
    }

    pickRegion(view, active) {
        view.picked = active === true;
        this.updatePickButton();
        const count = this.pickedCount();
        this.Status.Text = count
                         ? count + " region" + (count === 1 ? "" : "s") + " picked"
                         : "No regions picked; Copy copies the page";
    }

    pickedCount() {
        let count = 0;
        for (let i = 0; i < this.views.length; i++)
            if (this.views[i].picked)
                count++;
        return count;
    }

    updatePickButton() {
        const count = this.pickedCount();
        BtnCopyPage.Text = count ? "Copy " + count : "Copy";
        BtnCopyPage.Tooltip = count
            ? "Copy the " + count + " picked region" + (count === 1 ? "" : "s")
            : "Copy every region to the clipboard";
    }

    copyPage() {
        const regions = [];
        for (let i = 0; i < this.views.length; i++)
            if (this.views[i].picked)
                regions.push(this.views[i].data);
        if (!regions.length)
            regions.push.apply(regions, this.document.regions);
        Clipboard.Copy(Document.pagePayload(regions));
        this.Status.Text = "Copied " + regions.length + " region" +
                           (regions.length === 1 ? "" : "s");
    }

    pasteRegion() {
        Clipboard.Paste((text) => {
            let regions = Document.pageFromPayload(text);
            if (!regions) {
                const region = Document.regionFromPayload(text);
                regions = region ? [region] : null;
            }
            if (!regions || !regions.length) {
                this.Status.Text = "The clipboard does not hold a Math Papper region";
                return;
            }

            const before = this.snapshot();
            for (let i = 0; i < regions.length; i++)
                this.document.regions.push(regions[i]);
            this.rebuild();
            this.recalculate();
            this.dirty = true;

            const after = this.snapshot();
            this.undo.Add(regions.length === 1 ? "Paste a region" : "Paste a page",
                          () => this.restore(after),
                          () => this.restore(before));
            this.updateUndo();

            const last = this.views[this.views.length - 1];
            if (last)
                Timer.After(0, () => last.SetFocusHere());
            this.Status.Text = regions.length === 1
                             ? "Pasted a region" : "Pasted " + regions.length + " regions";
        });
    }

    duplicateRegion(view) {
        const at = this.document.regions.indexOf(view.data);
        if (at < 0)
            return;

        const before = this.snapshot();
        const copy = Document.cloneRegion(view.data);
        if (!copy)
            return;

        this.document.regions.splice(at + 1, 0, copy);
        this.rebuild();
        this.recalculate();
        this.dirty = true;

        const after = this.snapshot();
        this.undo.Add("Duplicate a region",
                      () => this.restore(after),
                      () => this.restore(before));
        this.updateUndo();

        const duplicate = this.views[at + 1];
        if (duplicate)
            Timer.After(0, () => duplicate.SetFocusHere());
    }

    removeRegion(view) {
        const at = this.document.regions.indexOf(view.data);
        if (at < 0)
            return;

        const before = this.snapshot();
        this.document.regions.splice(at, 1);
        this.rebuild();
        this.recalculate();
        this.dirty = true;

        const after = this.snapshot();
        this.undo.Add("Remove a region",
                      () => this.restore(after),
                      () => this.restore(before));
        this.updateUndo();
    }

    /* --------------------------------------------------------------- files */

    open(path) {
        try {
            const document = Document.parse(File.Load(path));
            this.newDocument(document, path);
            this.Status.Text = "Opened " + path;
            return true;
        } catch (error) {
            Message.Error("Could not open {0}: {1}", path, error.message);
            return false;
        }
    }

    save(path) {
        try {
            this.recalculate();
            File.Save(path, this.document.toJSON());
            this.path = path;
            this.dirty = false;
            this.undo.MarkClean();
            this.updateUndo();
            this.Status.Text = "Saved " + path;
        } catch (error) {
            Message.Error("Could not save {0}: {1}", path, error.message);
        }
    }

    pdf(path) {
        try {
            this.recalculate();
            const pages = Pdf.write(path, this.document, this.engine);
            this.Status.Text = "Wrote " + pages + " page" + (pages === 1 ? "" : "s") +
                               " to " + path;
        } catch (error) {
            Message.Error("Could not write the PDF {0}: {1}", path, error.message);
        }
    }

    BtnNotation_Click() {
        this.newDocument(Document.notation(), "");
        this.Status.Text = "Notation sheet; edit any region to see its linear source";
    }

    /* A 2D edit is one Undo entry of the sheet.  The action records the
     * region index, not the view object, so a later region add/remove can
     * rebuild the views and the action still lands on the document. */
    recordFormulaEdit(view, before, after) {
        if (before === after)
            return;
        const index = this.document.regions.indexOf(view.data);
        if (index < 0)
            return;
        this.undo.Add("Edit a formula",
                      () => this.applyRegionSource(index, after),
                      () => this.applyRegionSource(index, before));
        this.updateUndo();
    }

    applyRegionSource(index, source) {
        const region = this.document.regions[index];
        if (!region || region.type !== "math")
            return;
        let view = null;
        for (let i = 0; i < this.views.length; i++) {
            if (this.views[i].data === region) {
                view = this.views[i];
                break;
            }
        }
        if (!view) {
            this.rebuild();
            for (let i = 0; i < this.views.length; i++)
                if (this.views[i].data === region) {
                    view = this.views[i];
                    break;
                }
        }
        if (!view)
            return;
        view.applySource(source);
        this.recalculate();
        this.dirty = true;
        this.updateUndo();
    }

    /* -------------------------------------------------------------- status */

    updateUndo() {
        if (this.undo) {
            BtnUndo.Enabled = this.undo.CanUndo;
            BtnRedo.Enabled = this.undo.CanRedo;
        }
    }

    updateStatus() {
        let errors = 0;
        for (let i = 0; i < this.document.regions.length; i++) {
            const type = this.document.regions[i].type;
            if ((type === "math" || type === "solve" || type === "ode") &&
                this.document.regions[i].error)
                errors++;
        }

        const version = (typeof Qalculate !== "undefined" && Qalculate.Available)
                      ? Qalculate.Version : "not available";
        let text = this.document.regions.length + " region" +
                   (this.document.regions.length === 1 ? "" : "s") +
                   " · Qalculate " + version;
        if (errors)
            text += " · " + errors + " error" + (errors === 1 ? "" : "s");
        if (this.dirty)
            text += " · modified";
        Status.Text = text;
    }

    /* ------------------------------------------------------------- handlers */

    Title_Change() {
        if (this.document && this.document.title !== Title.Text) {
            this.document.title = Title.Text;
            this.dirty = true;
            this.updateStatus();
        }
    }

    PageMargin_Change() {
        if (!this.document)
            return;
        const margin = Document.marginValue(PageMargin.Value);
        if (this.document.margin === margin)
            return;
        this.document.margin = margin;
        this.dirty = true;
        this.updateStatus();
    }

    Precision_Change() {
        if (!this.document)
            return;
        const precision = Document.precisionValue(Precision.Value);
        if (this.document.precision === precision)
            return;
        this.document.precision = precision;
        this.dirty = true;
        this.recalculate();
    }

    BtnNew_Click() {
        this.newDocument(Document.example(), "");
    }

    BtnOpen_Click() {
        Dialog.OpenFile("Open a calculation paper",
                        { Filters: [["Math Papper", "*.mpaper"],
                                    ["All files", "*"]] },
                        (path) => this.open(path));
    }

    BtnSave_Click() {
        if (this.path)
            this.save(this.path);
        else
            Dialog.SaveFile("Save the calculation paper",
                            { Name: "paper.mpaper",
                              Filters: [["Math Papper", "*.mpaper"],
                                        ["All files", "*"]] },
                            (path) => this.save(path));
    }

    BtnPdf_Click() {
        const name = this.path ? Path.Stem(this.path) + ".pdf" : "paper.pdf";
        Dialog.SaveFile("Export as PDF", { Name: name },
                        (path) => this.pdf(path));
    }

    BtnExport_Click() { BtnExport.PopupMenu(0, 0); }

    MnuLatex_Click() {
        const name = this.path ? Path.Stem(this.path) + ".tex" : "paper.tex";
        Dialog.SaveFile("Export as LaTeX",
                        { Name: name, Filters: [["LaTeX", "*.tex"]] },
                        (path) => this.latex(path));
    }

    MnuMathml_Click() {
        const name = this.path ? Path.Stem(this.path) + ".html" : "paper.html";
        Dialog.SaveFile("Export as MathML",
                        { Name: name,
                          Filters: [["HTML with MathML", "*.html"]] },
                        (path) => this.mathml(path));
    }

    BtnMath_Click() { this.addRegion("math"); }
    BtnText_Click() { this.addRegion("text"); }
    BtnPageBreak_Click() { this.addRegion("pagebreak"); }
    BtnData_Click() { this.addRegion("data"); }
    BtnMatrix_Click() { this.addRegion("matrix"); }
    BtnPlot_Click() { this.addRegion("plot"); }
    BtnSolve_Click() { this.addRegion("solve"); }
    BtnOde_Click() { this.addRegion("ode"); }
    BtnPasteRegion_Click() { this.pasteRegion(); }
    BtnCopyPage_Click() { this.copyPage(); }

    BtnCalculate_Click() { this.recalculate(); }

    BtnUndo_Click() {
        if (this.undo.Undo())
            this.dirty = true;
    }

    BtnRedo_Click() {
        if (this.undo.Redo())
            this.dirty = true;
    }

    Form_Close() {
        if (this.timer)
            this.timer.Stop();
    }
}
