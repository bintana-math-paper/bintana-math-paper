/*
 * PaperForm -- the Math Papper window.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A paper is a stack of sheets, and its regions are placed on them: each has
 * a page, an x, a y, a width and a height in points.  The window opens on the
 * sheet and draws the same objects at the same coordinates as `Pdf.write`, so
 * the preview and the PDF agree by construction.  A math region is edited
 * where it is, with the live editor over the formula and no panel around it;
 * plots and text blocks are dragged and resized on the sheet.  Data,
 * matrix, solve and ODE regions open their settings in a dialog.
 * Every math region is evaluated in order after a short pause, so a definition
 * above an expression is what the expression sees.
 */
"use strict";

class PaperForm extends Form {

    Form_Open() {
        this.engine    = new Engine();
        this.views     = [];
        this.document  = null;
        this.path      = "";
        this.timer     = null;
        this.dirty     = false;
        this.pageSelection = -1;
        this.sidebarVisible = true;
        this.syncingOutline = false;
        this.syncingFormat = false;
        this.syncingPlot = false;
        this.syncingTextStyle = false;
        this.pageZoom  = 1;
        this.sheetEdit = null;
        this.sheetResize = null;
        this.sheetDrag = null;
        this.sheetInsert = null;
        this.startPage = false;
        this.startNoSidebar = false;
        this.startInline = -1;

        this.undo = new UndoStack();
        this.undo.Limit = 100;
        /* The document as the last undo step left it; see `commit`. */
        this.committed = "";
        this.undo.OnChange = () => this.updateUndo();

        this.captureDirectory = "";
        this.mathmlPath = "";
        for (let i = 0; i < Application.Arguments.length; i++) {
            const argument = String(Application.Arguments[i]);
            if (argument.indexOf("--capture=") === 0)
                this.captureDirectory = argument.slice(10);
            else if (argument.indexOf("--mathml=") === 0)
                this.mathmlPath = argument.slice(9);
            else if (argument === "--page")
                this.startPage = true;
            else if (argument === "--no-sidebar")
                this.startNoSidebar = true;
            else if (argument.indexOf("--inline=") === 0) {
                this.startInline = Number(argument.slice(9));
                this.startPage = true;
            }
        }

        try {
            const given = Application.Arguments[0];
            if (given && File.Exists(given) && this.open(given)) {
                if (this.startPage)
                    Timer.After(300, () => this.startPageView());
                this.scheduleOutput();
                return;
            }
        } catch (error) {
            Logger.Warning("math-papper: " + error.message);
        }

        this.newDocument(Document.example(), "");
        if (this.startPage)
            Timer.After(300, () => this.startPageView());
        this.scheduleOutput();
    }

    startPageView() {
        if (this.startInline >= 0)
            Timer.After(250, () => this.startSheetEdit(this.startInline));
    }

    /* Debug output: `--capture=<dir>` saves the window through
     * Widget.Capture(); `--mathml=<file>` writes the MathML HTML.  Both wait
     * for layout and then close. */
    scheduleOutput() {
        if (!this.captureDirectory && !this.mathmlPath)
            return;
        Timer.After(1200, () => {
            if (this.captureDirectory) {
                try {
                    File.SaveBytes(
                        Path.Join(this.captureDirectory, "window.png"),
                        this.Capture());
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
        /* An old flow paper is placed after it has been evaluated: the
         * results are what make the regions tall enough. */
        if (Document.needsFlow(document)) {
            this.engine.evaluateDocument(document);
            Document.placeFlow(document);
        }
        Document.ensureTitleRegion(document);

        this.rebuild();
        this.recalculate();
        this.dirty = false;

        this.undo.Clear();
        this.undo.MarkClean();
        this.committed = this.snapshot();
        this.updateUndo();
        if (this.startNoSidebar)
            this.setSidebar(false);
        Timer.After(200, () => {
            if (!this.sheetEdit)
                PageCanvas.SetFocus();
        });
    }

    rebuild() {
        if (this.document)
            Document.placeFlow(this.document);
        if (this.sheetEdit) {
            this.sheetEdit.view.Remove();
            this.sheetEdit.host.Remove();
            this.sheetEdit = null;
        }
        this.sheetResize = null;
        this.sheetDrag = null;
        this.sheetInsert = null;
        this.views = [];
        Regions.Clear();
        const layout = Pdf.pageMap(this.document);

        for (let i = 0; i < this.document.regions.length; i++) {
            const data = this.document.regions[i];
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
            view.mathStyles = this.document.mathStyles;
            view.textStyles = this.document.textStyles;
            view.picked = false;
            view.Load(data);
            view.onChange = () => this.edited();
            view.onEdit = (before, after) => this.recordFormulaEdit(view, before, after);
            view.onUndo = () => this.undoStep();
            view.onRedo = () => this.redoStep();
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

        Precision.Value = Document.precisionValue(this.document.precision);
        this.updatePageInfo();
        this.updatePickButton();
        this.pageSelection = -1;
        this.applyPageView();
        this.refreshOutline();
    }

    recalculate() {
        if (this.timer) {
            this.timer.Stop();
            this.timer = null;
        }

        /* A formula and a paragraph take their height from the evaluation;
         * when nothing was pending, that derived change is not an edit and
         * must not become an undo step of its own. */
        const clean = this.snapshot() === this.committed;
        this.engine.evaluateDocument(this.document);
        this.fitSheetGeometry();
        if (clean)
            this.committed = this.snapshot();

        for (let i = 0; i < this.views.length; i++) {
            const view = this.views[i];
            if (view.data.type === "math" || view.data.type === "solve" ||
                view.data.type === "ode" || view.data.type === "data" ||
                view.data.type === "matrix")
                view.Present(view.data);
            else if (view.data.type === "plot")
                view.Redraw();
        }
        this.renderPageView();
        this.updateSelectionInfo();
        this.updateStatus();
    }

    edited() {
        if (this.document) {
            const title = Document.titleRegion(this.document);
            if (title && this.document.title !== title.source)
                this.document.title = title.source || "";
        }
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
        this.committed = this.snapshot();
        this.dirty = true;
        this.updateUndo();
    }

    /* One undo step, from the document as the last step left it
     * (`committed`) to the document as it is.  The step's "before" is never
     * a fresh snapshot: a change that recorded no step of its own -- a
     * settings dialog, a sidebar field, text typed in place -- is folded into
     * the next step instead of being dropped by a later Undo/Redo that
     * restores a snapshot taken without it. */
    commit(text) {
        const after = this.snapshot();
        if (after === this.committed)
            return false;
        const before = this.committed;
        this.committed = after;
        this.undo.Add(text, () => this.restore(after),
                            () => this.restore(before));
        this.updateUndo();
        return true;
    }

    /* Whatever changed since the last step becomes a step of its own, so the
     * action about to be recorded or undone starts from the document as it
     * is.  Called before every step and before Undo/Redo. */
    flushEdits() {
        if (this.document)
            this.commit("Edit the paper");
    }

    undoStep() {
        this.flushEdits();
        if (this.undo.Undo())
            this.dirty = true;
    }

    redoStep() {
        this.flushEdits();
        if (this.undo.Redo())
            this.dirty = true;
    }

    /* ------------------------------------------------------------- regions */

    addRegion(type) {
        this.flushEdits();
        let data = null;

        if (type === "math")
            data = { type: "math", source: "" };
        else if (type === "text")
            data = { type: "text", source: "" };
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
        if (this.sheetInsert) {
            const page = this.pageSize();
            const margins = this.pageMargins();
            const x = Math.min(this.sheetInsert.x,
                               page.width - margins.right - 120);
            const width = page.width - x - margins.right;
            data.page = this.sheetInsert.page;
            data.x = Math.max(0, x);
            data.y = this.sheetInsert.y;
            data.width = Math.max(120, width);
            data.height = Math.max(30, Pdf.height(data, data.width,
                                                  this.document.mathStyles,
                                                  this.document.textStyles));
            this.sheetInsert = null;
        } else {
            this.placeNewRegion(data);
        }
        this.rebuild();
        this.recalculate();
        this.dirty = true;

        this.commit("Add a region");

        const index = this.document.regions.indexOf(data);
        this.pageSelection = index;
        this.renderPageView();
        this.revealRegion(index);
        if ((data.type === "math" || data.type === "text") && index >= 0)
            Timer.After(0, () => this.startSheetEdit(index));
        else if (data.type === "plot" && index >= 0)
            Timer.After(0, () => this.openRegionSettings(index));
        else if (index >= 0)
            Timer.After(0, () => this.openRegionSettings(index));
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

            this.flushEdits();
            for (let i = 0; i < regions.length; i++) {
                const page = this.pageSize();
                Document.nudgeGeometry(regions[i], 12, 12,
                                       page.width, page.height);
                this.document.regions.push(regions[i]);
            }
            this.rebuild();
            this.recalculate();
            this.dirty = true;

            this.commit(regions.length === 1 ? "Paste a region" : "Paste a page");

            this.pageSelection = this.document.regions.length - 1;
            this.renderPageView();
            this.Status.Text = regions.length === 1
                             ? "Pasted a region" : "Pasted " + regions.length + " regions";
        });
    }

    duplicateRegion(view) {
        const at = this.document.regions.indexOf(view.data);
        if (at < 0)
            return;

        this.flushEdits();
        const copy = Document.cloneRegion(view.data);
        if (!copy)
            return;
        const page = this.pageSize();
        Document.nudgeGeometry(copy, 12, 12, page.width, page.height);

        this.document.regions.splice(at + 1, 0, copy);
        this.rebuild();
        this.recalculate();
        this.dirty = true;

        this.commit("Duplicate a region");

        this.pageSelection = at + 1;
        this.renderPageView();
    }

    removeRegion(view) {
        const at = this.document.regions.indexOf(view.data);
        if (at < 0)
            return;

        this.flushEdits();
        const removed = this.document.regions[at];
        if (removed && removed.type === "text" && removed.style === "title")
            this.document.title = "";
        this.document.regions.splice(at, 1);
        this.rebuild();
        this.recalculate();
        this.dirty = true;

        this.commit("Remove a region");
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
            this.flushEdits();
            this.recalculate();
            const title = Document.titleRegion(this.document);
            this.document.title = title ? (title.source || "") : "";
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

    openNotation() {
        this.newDocument(Document.notation(), "");
        this.Status.Text = "Notation sheet; edit any region to see its linear source";
    }

    /* A 2D edit is one Undo entry of the sheet.  The action records the
     * region index, not the view object, so a later region add/remove can
     * rebuild the views and the action still lands on the document. */
    recordFormulaEdit(view, before, after) {
        if (before === after)
            return;
        const region = view.data;
        const index = this.document.regions.indexOf(region);
        if (index < 0)
            return;
        /* Anything else that changed since the last step is its own step,
         * measured with this formula still at `before`. */
        region.source = before;
        this.flushEdits();
        region.source = after;
        this.undo.Add("Edit a formula",
                      () => this.applyRegionSource(index, after),
                      () => this.applyRegionSource(index, before));
        this.committed = this.snapshot();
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
        this.committed = this.snapshot();
        this.dirty = true;
        this.updateUndo();
    }

    /* Text typed in place is one Undo entry per burst of typing (the view
     * groups it).  Like a formula edit, it records the region index and the
     * text's state, so Undo puts the text back into the open editor. */
    recordTextEdit(view, before, after) {
        const region = view.data;
        const index = this.document.regions.indexOf(region);
        if (index < 0)
            return;
        /* The height follows the text; measured for each side, so the
         * step before this one is not a height change nobody made. */
        region.source = before.source;
        region.rich = before.rich;
        this.fitSheetGeometry();
        this.flushEdits();
        region.source = after.source;
        region.rich = after.rich;
        this.fitSheetGeometry();
        this.undo.Add("Edit text",
                      () => this.applyTextState(index, after),
                      () => this.applyTextState(index, before));
        this.committed = this.snapshot();
        this.updateUndo();
    }

    applyTextState(index, state) {
        const region = this.document.regions[index];
        if (!region || region.type !== "text")
            return;
        region.source = state.source;
        region.rich = state.rich;
        if (this.sheetEdit && this.sheetEdit.index === index &&
            this.sheetEdit.view.data === region)
            this.sheetEdit.view.applyState(state);
        this.recalculate();
        this.committed = this.snapshot();
        this.dirty = true;
        this.updateUndo();
    }

    /* --------------------------------------------------------------- sheet */

    applyPageView() {
        if (!this.document)
            return;
        this.ZoomLabel.Text = Math.round((this.pageZoom || 1) * 100) + "%";
        Regions.Visible = false;
        PageSurface.Visible = true;
        this.updatePalette();
        this.showMathGroup();
        this.renderPageView();
        if (!this.sheetEdit)
            Timer.After(0, () => {
                if (!this.sheetEdit)
                    PageCanvas.SetFocus();
            });
    }

    /* A paper is a stack of sheets of the document's page size; the document
     * says which sheet each region is on. */
    sheetPages() {
        let pages = 1;
        for (let i = 0; i < this.document.regions.length; i++) {
            const geometry = Document.geometryOf(this.document.regions[i]);
            if (geometry && geometry.page > pages)
                pages = geometry.page;
        }
        return pages;
    }

    pageSize() {
        return Document.pageOf(this.document);
    }

    pageMargins() {
        return Document.marginsOf(this.document);
    }

    updatePageInfo() {
        if (!this.document)
            return;
        const page = this.pageSize();
        const margins = this.pageMargins();
        const names = { a4: "A4", letter: "Letter", legal: "Legal",
                        a5: "A5", a3: "A3", custom: "Custom" };
        PageInfo.Text = (names[page.size] || "Custom") + " · " +
                        Math.round(Document.millimetersFromPoints(page.width)) +
                        " × " +
                        Math.round(Document.millimetersFromPoints(page.height)) +
                        " mm · margins " +
                        Document.millimetersFromPoints(margins.left) + "/" +
                        Document.millimetersFromPoints(margins.top) + "/" +
                        Document.millimetersFromPoints(margins.right) + "/" +
                        Document.millimetersFromPoints(margins.bottom) + " mm";
        this.MnuViewGrid.Value = Document.gridOf(this.document).show;
    }

    /* Screen pixels per page point: the page is in points and is shown at
     * its physical size on a 96 dpi screen at 100 %, so a face looks the
     * size it prints. */
    sheetZoom() {
        return (this.pageZoom || 1) * Document.CanvasUnits;
    }

    sheetSize() {
        const page = this.pageSize();
        return { width: page.width, height: page.height, gap: 24, pad: 24 };
    }

    sheetX0() {
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        return Math.max(size.pad,
                        (PageCanvas.Width - size.width * zoom) / 2);
    }

    sheetPageY(page) {
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        return size.pad + (page - 1) * (size.height * zoom + size.gap);
    }

    /* A formula is as wide as its ink, not as wide as the page: its
     * selectable rectangle follows the source and result. */
    regionContentWidth(region) {
        if (region.type !== "math")
            return null;
        try {
            let width = 0;
            const style = Document.mathStyleFor(region,
                                                this.document.mathStyles);
            const resultStyle = Document.resultStyle(this.document.mathStyles);
            const source = Pdf.mathBox(region.source || "", style);
            if (source)
                width = source.w;
            const result = Pdf.result(region);
            if (result) {
                const box = Pdf.mathBox(region.latex || result, resultStyle);
                if (box)
                    width = Math.max(width, 12 + box.w);
            }
            return width + 8;
        } catch (error) {
            return null;
        }
    }

    regionRect(index) {
        const region = this.document.regions[index];
        const geometry = Document.geometryOf(region);
        if (!geometry)
            return null;
        let width = geometry.width;
        const content = this.regionContentWidth(region);
        if (content && content < width)
            width = Math.max(60, content);
        return { page: geometry.page, x: geometry.x, y: geometry.y,
                 width: width, height: geometry.height };
    }

    /* The screen rectangle of one placed region. */
    sheetRect(index) {
        const rect = this.regionRect(index);
        if (!rect)
            return null;
        const zoom = this.sheetZoom();
        return {
            x: this.sheetX0() + rect.x * zoom,
            y: this.sheetPageY(rect.page) + rect.y * zoom,
            width: rect.width * zoom,
            height: rect.height * zoom
        };
    }

    renderPageView() {
        if (!this.document)
            return;
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        const pages = this.sheetPages();
        const width = Math.round(size.width * zoom) + 2 * size.pad;
        const height = Math.round(pages * (size.height * zoom + size.gap) +
                                  2 * size.pad);
        PageSurface.Width = width;
        PageSurface.Height = height;
        PageCanvas.X = 0;
        PageCanvas.Y = 0;
        PageCanvas.Width = width;
        PageCanvas.Height = height;
        if (this.sheetEdit)
            this.placeSheetEditor();
        PageCanvas.Redraw();
    }

    PageCanvas_Draw(p, width, height) {
        if (!this.document)
            return;
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        const pageW = size.width, pageH = size.height;
        const gap = size.gap, pad = size.pad;
        const pages = this.sheetPages();
        const x0 = Math.max(pad, (width - pageW * zoom) / 2);

        p.Color = "#e8e8e8";
        p.Rectangle(0, 0, width, height);
        p.Fill();

        for (let page = 1; page <= pages; page++) {
            const y0 = pad + (page - 1) * (pageH * zoom + gap);
            p.Push();
            p.Translate(x0, y0);
            p.Scale(zoom);
            p.Color = "#ffffff";
            p.Rectangle(0, 0, pageW, pageH);
            p.Fill();
            p.Color = "#c0c0c0";
            p.LineWidth = 1;
            p.Rectangle(0, 0, pageW, pageH);
            p.Stroke();
            Pdf.drawChrome(p, this.document, page, pages);

            for (let i = 0; i < this.document.regions.length; i++) {
                const region = this.document.regions[i];
                const geometry = Document.geometryOf(region);
                if (!geometry || region.type === "pagebreak" ||
                    geometry.page !== page)
                    continue;
                if (this.sheetEdit && this.sheetEdit.index === i)
                    continue;
                Pdf.draw(p, region, geometry.y, geometry.width, this.engine,
                         geometry.x, this.document.mathStyles,
                         this.document.textStyles);
            }

            p.Pop();
        }

        const selected = this.pageSelection >= 0 &&
                         this.document.regions[this.pageSelection].type !==
                         "pagebreak"
                       ? this.sheetRect(this.pageSelection) : null;
        if (selected && !(this.sheetEdit &&
                          this.sheetEdit.index === this.pageSelection)) {
            p.Color = "#3584e4";
            p.LineWidth = 1.5;
            p.Rectangle(selected.x - 2, selected.y - 2,
                        selected.width + 4, selected.height + 4);
            p.Stroke();
            const region = this.document.regions[this.pageSelection];
            if (this.sheetResizable(region)) {
                p.Color = "#ffffff";
                p.Rectangle(selected.x + selected.width - 4,
                            selected.y + selected.height - 4, 9, 9);
                p.Fill();
                p.Color = "#3584e4";
                p.LineWidth = 1.5;
                p.Rectangle(selected.x + selected.width - 4,
                            selected.y + selected.height - 4, 9, 9);
                p.Stroke();
            }
        }

        if (this.sheetInsert && !this.sheetEdit) {
            const point = this.sheetInsert;
            const cx = this.sheetX0() + point.x * zoom;
            const cy = this.sheetPageY(point.page) + point.y * zoom;
            p.Color = "#3584e4";
            p.LineWidth = 1.2;
            p.MoveTo(cx - 7, cy);
            p.LineTo(cx + 7, cy);
            p.MoveTo(cx, cy - 7);
            p.LineTo(cx, cy + 7);
            p.Stroke();
        }

        p.Font = "Cantarell 8";
        p.Color = "#666666";
        const label = Math.round((this.pageZoom || 1) * 100) + "%";
        p.Text(label, width - p.TextWidth(label) - 8, 14);
    }

    pageHit(x, y) {
        if (!this.document)
            return null;
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        const pageW = size.width, pageH = size.height;
        const gap = size.gap, pad = size.pad;
        const pages = this.sheetPages();
        const x0 = Math.max(pad, (PageCanvas.Width - pageW * zoom) / 2);
        const page = Math.floor((y - pad) / (pageH * zoom + gap)) + 1;
        if (page < 1 || page > pages)
            return null;
        const y0 = pad + (page - 1) * (pageH * zoom + gap);
        const lx = (x - x0) / zoom, ly = (y - y0) / zoom;
        for (let i = this.document.regions.length - 1; i >= 0; i--) {
            const region = this.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak" ||
                geometry.page !== page)
                continue;
            const rect = this.regionRect(i);
            if (lx >= rect.x && lx <= rect.x + rect.width &&
                ly >= rect.y && ly <= rect.y + rect.height)
                return { index: i, geometry: geometry };
        }
        return null;
    }

    updatePalette() {
        const edit = this.sheetEdit !== null && this.sheetEdit.text !== true;
        const buttons = [PaletteFraction, PalettePower, PaletteRoot,
                         PalettePlus, PaletteMinus, PaletteMultiply,
                         PaletteDivide, PaletteParen, PaletteUndo,
                         PaletteRedo, PaletteDefine, PaletteEvaluate,
                         PaletteIntegral, PaletteSum, PaletteProduct,
                         PaletteDiff, PaletteLimit, PaletteMatrix,
                         PaletteAlpha, PaletteBeta, PaletteGamma,
                         PaletteTheta, PaletteLambda, PalettePi];
        for (let i = 0; i < buttons.length; i++)
            buttons[i].Enabled = edit;
        PalettePlot.Enabled = true;
    }

    showMathGroup() {
        const groups = [
            ["PaletteFraction", "PalettePower", "PaletteRoot", "PalettePlus",
             "PaletteMinus", "PaletteMultiply", "PaletteDivide", "PaletteParen",
             "PaletteUndo", "PaletteRedo"],
            ["PaletteDefine", "PaletteEvaluate"],
            ["PaletteIntegral", "PaletteSum", "PaletteProduct", "PaletteDiff",
             "PaletteLimit"],
            ["PaletteMatrix"],
            ["PalettePlot"],
            ["PaletteAlpha", "PaletteBeta", "PaletteGamma", "PaletteTheta",
             "PaletteLambda", "PalettePi"]
        ];
        const all = [PaletteFraction, PalettePower, PaletteRoot, PalettePlus,
                     PaletteMinus, PaletteMultiply, PaletteDivide, PaletteParen,
                     PaletteUndo, PaletteRedo, PaletteDefine, PaletteEvaluate,
                     PaletteIntegral, PaletteSum, PaletteProduct, PaletteDiff,
                     PaletteLimit, PaletteMatrix, PalettePlot, PaletteAlpha,
                     PaletteBeta, PaletteGamma, PaletteTheta, PaletteLambda,
                     PalettePi];
        const shown = groups[MathGroup.Index || 0] || groups[0];
        for (let i = 0; i < all.length; i++)
            all[i].Visible = shown.indexOf(all[i].Name) >= 0;
        this.updatePalette();
    }

    MathGroup_Select() { this.showMathGroup(); }

    paletteKind(kind) {
        if (!this.sheetEdit)
            return;
        const view = this.sheetEdit.view;
        if (view && view.palette)
            view.palette(kind);
        if (view && view.MathCanvas)
            view.MathCanvas.SetFocus();
    }

    PalettePlus_Click()     { this.paletteKind("+"); }
    PaletteMinus_Click()    { this.paletteKind("-"); }
    PaletteMultiply_Click() { this.paletteKind("*"); }
    PaletteDivide_Click()   { this.paletteKind("/"); }
    PaletteParen_Click()    { this.paletteKind("paren"); }
    PaletteDefine_Click()   { this.paletteKind("define"); }
    PaletteEvaluate_Click() { this.paletteKind("evaluate"); }
    PaletteProduct_Click()  { this.paletteKind("product"); }
    PaletteDiff_Click()     { this.paletteKind("diff"); }
    PaletteLimit_Click()    { this.paletteKind("limit"); }
    PaletteAlpha_Click()    { this.paletteKind("α"); }
    PaletteBeta_Click()     { this.paletteKind("β"); }
    PaletteGamma_Click()    { this.paletteKind("γ"); }
    PaletteTheta_Click()    { this.paletteKind("θ"); }
    PaletteLambda_Click()   { this.paletteKind("λ"); }
    PalettePi_Click()       { this.paletteKind("π"); }
    PalettePlot_Click()     { this.addRegion("plot"); }

    sheetPoint(x, y) {
        if (!this.document)
            return null;
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        const pages = this.sheetPages();
        const x0 = Math.max(size.pad,
                            (PageCanvas.Width - size.width * zoom) / 2);
        const page = Math.floor((y - size.pad) /
                                (size.height * zoom + size.gap)) + 1;
        if (page < 1 || page > pages)
            return null;
        const y0 = size.pad + (page - 1) * (size.height * zoom + size.gap);
        const px = (x - x0) / zoom, py = (y - y0) / zoom;
        if (px < 0 || px > size.width || py < 0 || py > size.height)
            return null;
        return { page: page, x: px, y: py };
    }

    deleteSelected() {
        const index = this.pageSelection;
        if (index < 0 || index >= this.document.regions.length)
            return;
        this.flushEdits();
        const removed = this.document.regions[index];
        if (removed && removed.type === "text" && removed.style === "title")
            this.document.title = "";
        this.document.regions.splice(index, 1);
        this.pageSelection = -1;
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit("Remove a region");
        this.Status.Text = "Removed a region";
    }

    sheetResizable(region) {
        /* Only the two whose drawing follows their rectangle; the block
         * types keep their own chart size until they get a settings card. */
        return region && (region.type === "plot" || region.type === "text");
    }

    sheetHandle(x, y) {
        if (this.pageSelection < 0)
            return false;
        const region = this.document.regions[this.pageSelection];
        if (!this.sheetResizable(region))
            return false;
        const rect = this.sheetRect(this.pageSelection);
        if (!rect)
            return false;
        return Math.abs(x - (rect.x + rect.width - 1)) <= 8 &&
               Math.abs(y - (rect.y + rect.height - 1)) <= 8;
    }

    PageCanvas_MouseDown(x, y, button, ctrl, shift) {
        PageCanvas.SetFocus();
        if (this.sheetEdit)
            this.finishSheetEdit();

        if (button === 3) {
            const hit = this.pageHit(x, y);
            this.pageSelection = hit ? hit.index : -1;
            this.updateSelectionInfo();
            this.renderPageView();
            this.buildPageMenu();
            return;
        }

        if (this.sheetHandle(x, y)) {
            const region = this.document.regions[this.pageSelection];
            const geometry = Document.geometryOf(region);
            this.flushEdits();
            this.sheetResize = {
                index: this.pageSelection,
                width: geometry.width,
                height: geometry.height,
                startX: x,
                startY: y
            };
            return;
        }

        const hit = this.pageHit(x, y);
        if (!hit) {
            this.pageSelection = -1;
            this.sheetInsert = this.sheetPoint(x, y);
            this.updateSelectionInfo();
            PageCanvas.Redraw();
            return;
        }
        this.sheetInsert = null;
        this.pageSelection = hit.index;
        this.updateSelectionInfo();
        PageCanvas.Redraw();
        this.Status.Text = "Region " + (hit.index + 1) + " · page " +
                           hit.geometry.page +
                           (ctrl ? " · opening settings"
                                 : hit.geometry ? " · double-click to edit" : "");

        /* A plot is edited by its axis placeholders: the x name at the
         * bottom, the y expression at the left. */
        if (hit.geometry && this.document.regions[hit.index].type === "plot") {
            const rect = this.sheetRect(hit.index);
            if (rect && y > rect.y + rect.height - 30) {
                this.openRegionSettings(hit.index);
                return;
            }
            if (rect && x < rect.x + 64) {
                this.openRegionSettings(hit.index);
                return;
            }
        }

        if (ctrl) {
            this.openRegionSettings(hit.index);
            return;
        }
        this.flushEdits();
        this.sheetDrag = {
            index: hit.index,
            startX: x,
            startY: y,
            x: hit.geometry.x,
            y: hit.geometry.y,
            moved: false
        };
    }

    PageCanvas_DblClick(x, y, button, ctrl, shift) {
        const hit = this.pageHit(x, y);
        if (!hit)
            return;
        const region = this.document.regions[hit.index];
        if (region.type === "math" || region.type === "text") {
            this.startSheetEdit(hit.index, false, this.sheetPoint(x, y));
        } else {
            this.pageSelection = hit.index;
            this.updateSelectionInfo();
            PageCanvas.Redraw();
            this.openRegionSettings(hit.index);
        }
    }

    PageCanvas_MouseMove(x, y, button, ctrl, shift) {
        if (this.sheetDrag) {
            const drag = this.sheetDrag;
            if (!drag.moved && Math.abs(x - drag.startX) < 4 &&
                Math.abs(y - drag.startY) < 4)
                return;
            const region = this.document.regions[drag.index];
            const geometry = Document.geometryOf(region);
            const zoom = this.sheetZoom();
            const dx = (x - drag.startX) / zoom;
            const dy = (y - drag.startY) / zoom;
            const page = this.pageSize();
            region.x = Math.max(0, Math.min(page.width - geometry.width,
                                             drag.x + dx));
            region.y = Math.max(0, Math.min(page.height - geometry.height,
                                             drag.y + dy));
            drag.moved = true;
            this.renderPageView();
            this.Status.Text = "Region " + (drag.index + 1) + " · " +
                               Math.round(region.x) + ", " +
                               Math.round(region.y);
            return;
        }
        if (!this.sheetResize)
            return;
        const resize = this.sheetResize;
        const region = this.document.regions[resize.index];
        const zoom = this.sheetZoom();
        const dx = (x - resize.startX) / zoom;
        const dy = (y - resize.startY) / zoom;
        region.width = Math.max(80, Math.round(resize.width + dx));
        if (region.type !== "text")
            region.height = Math.max(60, Math.round(resize.height + dy));
        this.renderPageView();
        this.Status.Text = "Region " + (resize.index + 1) + " · " +
                           Math.round(region.width) + " × " +
                           Math.round(region.height);
    }

    PageCanvas_MouseUp(x, y, button, ctrl, shift) {
        if (this.sheetDrag) {
            const drag = this.sheetDrag;
            this.sheetDrag = null;
            if (!drag.moved)
                return;
            this.commit("Move a region");
            this.dirty = true;
            this.updateStatus();
            return;
        }
        if (!this.sheetResize)
            return;
        const resize = this.sheetResize;
        this.sheetResize = null;
        const region = this.document.regions[resize.index];
        const width = region.width, height = region.height;
        if (width === resize.width && height === resize.height)
            return;
        this.fitSheetGeometry();
        this.renderPageView();
        this.commit("Resize a region");
        this.dirty = true;
        this.updateStatus();
    }

    /* The keys a formula can start with, written the way the 2D editor
     * writes them (`15-8/104.5=`). */
    insertText(key) {
        if (key.length === 1)
            return key;
        if (key === "plus")        return "+";
        if (key === "minus")       return "-";
        if (key === "asterisk")    return "*";
        if (key === "slash")       return "/";
        if (key === "asciicircum") return "^";
        if (key === "period")      return ".";
        if (key === "comma")       return ",";
        if (key === "colon")       return ":";
        if (key === "equal")       return "=";
        if (key === "parenleft")   return "(";
        if (key === "parenright")  return ")";
        if (key === "bracketleft") return "[";
        if (key === "bracketright") return "]";
        if (key === "exclam")      return "!";
        if (key === "less")        return "<";
        if (key === "greater")     return ">";
        return "";
    }

    PageCanvas_KeyPress(key, ctrl, shift, alt) {
        if (key === "Escape") {
            if (this.sheetEdit) {
                this.finishSheetEdit();
                return true;
            }
            if (this.sheetInsert) {
                this.sheetInsert = null;
                PageCanvas.Redraw();
                return true;
            }
            if (this.pageSelection >= 0) {
                this.pageSelection = -1;
                PageCanvas.Redraw();
                return true;
            }
        }
        if (this.sheetInsert && !ctrl && !alt) {
            if (key === "quotedbl") {
                this.createAtCursor("", true);
                return true;
            }
            const text = this.insertText(key);
            if (text) {
                this.createAtCursor(text, false);
                return true;
            }
        }
        if (key === "Delete" || key === "BackSpace") {
            if (this.pageSelection >= 0) {
                this.deleteSelected();
                return true;
            }
        }
        if (key === "+" || key === "=") {
            this.setPageZoom(this.pageZoom + 0.1);
            return true;
        }
        if (key === "-") {
            this.setPageZoom(this.pageZoom - 0.1);
            return true;
        }
        if (key === "0") {
            this.setPageZoom(1);
            return true;
        }
        return false;
    }

    setPageZoom(value) {
        this.pageZoom = Math.max(0.5, Math.min(2, Math.round(value * 10) / 10));
        ZoomLabel.Text = Math.round(this.pageZoom * 100) + "%";
        this.renderPageView();
    }

    BtnZoomIn_Click()  { this.setPageZoom(this.pageZoom + 0.1); }
    BtnZoomOut_Click() { this.setPageZoom(this.pageZoom - 0.1); }
    BtnZoomReset_Click() { this.setPageZoom(1); }

    BtnSidebar_Click() { this.setSidebar(!this.sidebarVisible); }

    setSidebar(on) {
        this.sidebarVisible = on !== false;
        SidebarScroller.Visible = this.sidebarVisible;
        Workspace.Position = this.sidebarVisible ? 250 : 0;
        BtnSidebar.Tooltip = this.sidebarVisible ? "Hide the sidebar"
                                                 : "Show the sidebar";
    }

    /* A key typed on blank paper starts a region at the crosshair, the way
     * Mathcad does; the rest of the formula goes to the editor. */
    createAtCursor(text, textRegion) {
        if (!this.sheetInsert || !this.document)
            return;
        const point = this.sheetInsert;
        this.sheetInsert = null;
        const page = this.pageSize();
        const margins = this.pageMargins();
        const x = Math.max(0, Math.min(page.width - margins.right - 120,
                                       point.x));
        const y = Math.max(Document.contentTop(this.document),
                           Math.min(page.height - 80, point.y));
        const width = Math.max(120, page.width - x - margins.right);
        const data = textRegion
            ? { type: "text", source: "", style: "body", rich: false }
            : { type: "math", source: text };
        data.page = point.page;
        data.x = x;
        data.y = y;
        data.width = width;
        data.height = Math.max(30, Pdf.height(data, width,
                                              this.document.mathStyles,
                                              this.document.textStyles));

        this.flushEdits();
        this.document.regions.push(data);
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit("Add a region");
        const index = this.document.regions.indexOf(data);
        this.pageSelection = index;
        this.renderPageView();
        Timer.After(0, () => this.startSheetEdit(index, !textRegion));
    }

    /* Space on a lone variable or number is Mathcad's way of turning the
     * math region into text; the source and the geometry stay. */
    mathToText(index) {
        if (!this.document)
            return;
        const region = this.document.regions[index];
        if (!region || region.type !== "math")
            return;
        this.flushEdits();
        region.type = "text";
        region.style = "body";
        region.rich = false;
        /* The Space that turned the word into text is the first space of
         * the sentence: it stays, and typing goes on after it. */
        region.source = String(region.source || "") + " ";
        delete region.format;
        this.finishSheetEdit();
        this.commit("Turn math into text");
        this.dirty = true;
        this.pageSelection = index;
        this.startSheetEdit(index, true);
        this.Status.Text = "The math region is text now";
    }

    commitSheetEdit() {
        if (!this.sheetEdit)
            return;
        const index = this.sheetEdit.index;
        const geometry = Document.geometryOf(this.document.regions[index]);
        this.finishSheetEdit();
        if (!geometry) {
            PageCanvas.SetFocus();
            return;
        }
        let page = geometry.page;
        const pageSize = this.pageSize();
        let y = geometry.y + geometry.height + 8;
        if (y > pageSize.height - 80) {
            page++;
            y = Document.contentTop(this.document);
        }
        this.sheetInsert = { page: page, x: geometry.x, y: y };
        this.pageSelection = -1;
        this.renderPageView();
        PageCanvas.SetFocus();
        const sy = this.sheetPageY(page) + y;
        if (sy < Scroll.ScrollY || sy > Scroll.ScrollY + 560)
            Scroll.ScrollY = Math.max(0, sy - 80);
        this.Status.Text = "Ready for the next region · page " + page;
    }

    /* Edit a math region on its own sheet, with no panel: the live editor is
     * the formula, and the palette above the sheet acts on it. */
    startSheetEdit(index, atEnd, point) {
        if (!this.document)
            return;
        if (this.sheetEdit)
            this.finishSheetEdit();
        const region = this.document.regions[index];
        const view = this.views[index];
        const geometry = Document.geometryOf(region);
        if (!region || !view || !geometry)
            return;
        const text = region.type === "text";
        if (!text && region.type !== "math")
            return;
        if (!text && !view.parseSource(region.source))
            return;

        /* The formula editor draws at its own size while the sheet zooms;
         * editing it at 100% is what keeps the caret on the glyph.  Text is
         * drawn by the page's own code at the sheet's scale, at any zoom. */
        if (!text)
            this.pageZoom = 1;
        this.pageSelection = index;

        view.Remove();
        view.Style = "";
        view.Margin = 0;
        view.Spacing = 0;
        view.Border = "";
        view.Background = "#ffffff";
        view.HAlign = "Fill";
        view.HExpand = true;
        view.Header.Visible = false;
        if (text) {
            /* The form asks for 84 pixels; on the sheet `placeSheetEditor`
             * makes the canvas exactly the region, as tall as its text. */
            view.TextCanvas.VExpand = true;
            view.zoom = this.sheetZoom();
            /* The view was loaded when the sheet was built; an undo, a style
             * or a paste may have changed the region since. */
            view.textStyles = this.document.textStyles;
            view.Load(region);
        } else {
            /* Keep the result line under the formula: it is part of the
             * object's height, and hiding it leaves a silent gap. */
            view.setMode("2d");
            view.MathCanvas.Visible = true;
        }

        const host = new Panel();
        host.Name = "SheetEditor";
        host.Arrangement = "Vertical";
        host.Spacing = 0;
        host.Margin = 0;
        host.Border = "";
        host.Background = "#ffffff";
        host.Add(view);
        PageSurface.Add(host);

        this.sheetEdit = { index: index, host: host, view: view, text: text };
        this.updateSelectionInfo();
        view.onBareEscape = () => this.finishSheetEdit();
        if (!text) {
            view.onCommit = () => this.commitSheetEdit();
            view.onToText = () => this.mathToText(index);
        } else {
            view.onTextEdit = (before, after) => this.recordTextEdit(view, before, after);
            view.onResize = () => this.placeSheetEditor();
        }
        this.renderPageView();
        this.revealRegion(index);
        this.applyPageView();
        view.SetFocusHere();
        if (atEnd && view.caretToEnd)
            view.caretToEnd();
        else if (text && point && point.page === geometry.page)
            view.caretAtPoint(point.x - geometry.x, point.y - geometry.y);
        this.Status.Text = "Editing " + (text ? "text" : "math") +
                           " region " + (index + 1) +
                           " on the sheet · Esc or click away when done";
    }

    placeSheetEditor() {
        if (!this.sheetEdit)
            return;
        const geometry = Document.geometryOf(
            this.document.regions[this.sheetEdit.index]);
        if (!geometry)
            return;
        const zoom = this.sheetZoom();
        const size = this.sheetSize();
        const x0 = Math.max(size.pad,
                            (PageCanvas.Width - size.width * zoom) / 2);
        const y0 = size.pad + (geometry.page - 1) *
                             (size.height * zoom + size.gap);
        const edit = this.sheetEdit;
        if (edit.text) {
            /* The canvas is the region itself: it draws the paragraph with the
             * page's code at the sheet's scale, so it sits exactly where the
             * region prints, as tall as its text, and three pixels wider so
             * a caret at the right edge shows. */
            const tall = Math.max(geometry.height, edit.view.contentHeight(), 12);
            const width = Math.round(geometry.width * zoom) + 3;
            const height = Math.round(tall * zoom) + 2;
            edit.view.zoom = zoom;
            edit.view.TextCanvas.Height = height;
            edit.host.X = Math.round(x0 + geometry.x * zoom);
            edit.host.Y = Math.round(y0 + geometry.y * zoom);
            edit.host.Width = width;
            edit.host.Height = height;
            edit.view.TextCanvas.Redraw();
        } else {
            edit.host.X = Math.round(x0 + geometry.x * zoom - 4);
            edit.host.Y = Math.round(y0 + geometry.y * zoom - 1);
            edit.host.Width = Math.round(geometry.width * zoom + 8);
            edit.host.Height = Math.round(Math.max(30, geometry.height) *
                                          zoom + 6);
        }
    }

    /* A region added from the toolbar starts under the last one on the
     * sheet. */
    placeNewRegion(region) {
        const pageSize = this.pageSize();
        const margins = this.pageMargins();
        const width = pageSize.width - margins.left - margins.right;
        if (region.type === "pagebreak") {
            /* A page break is a blank page after the last one; the flow's
             * separators and the old format still read it. */
            let page = 1;
            for (let i = 0; i < this.document.regions.length; i++) {
                const other = Document.geometryOf(this.document.regions[i]);
                if (other && other.page >= page)
                    page = other.page;
            }
            region.page = page + 1;
            region.x = margins.left;
            region.y = Document.contentTop(this.document);
            region.width = width;
            region.height = 0;
            return region;
        }
        const height = Math.max(30, Pdf.height(region, width,
                                               this.document.mathStyles,
                                               this.document.textStyles));
        let page = 1, y = Document.contentTop(this.document), found = false;
        for (let i = 0; i < this.document.regions.length; i++) {
            const other = this.document.regions[i];
            if (other === region)
                continue;
            const geometry = Document.geometryOf(other);
            if (!geometry)
                continue;
            page = geometry.page;
            y = geometry.y + geometry.height + 8;
            found = true;
        }
        if (!found)
            y = Document.contentTop(this.document);
        if (y + height > pageSize.height - 36) {
            page++;
            y = Document.contentTop(this.document);
        }
        region.page = page;
        region.x = margins.left;
        region.y = y;
        region.width = width;
        region.height = height;
        return region;
    }

    /* A formula and a paragraph grow with their content; a plot or a data
     * block keeps the size the person gave it. */
    fitSheetGeometry() {
        if (!this.document)
            return;
        for (let i = 0; i < this.document.regions.length; i++) {
            const region = this.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            if (region.type === "math" || region.type === "text") {
                const height = Pdf.height(region, geometry.width,
                                          this.document.mathStyles,
                                          this.document.textStyles);
                if (height > 0 && height !== geometry.height)
                    region.height = height;
            }
        }
    }

    finishSheetEdit() {
        if (!this.sheetEdit)
            return;
        const edit = this.sheetEdit;
        if (edit.text && edit.view.stopEditing)
            edit.view.stopEditing();
        this.sheetEdit = null;
        edit.view.onBareEscape = null;
        edit.view.Remove();
        edit.host.Remove();
        this.rebuild();
        this.recalculate();
        this.commit(edit.view.data && edit.view.data.type === "text"
                    ? "Edit text" : "Edit a region");
        this.Status.Text = "Region " + (edit.index + 1) + " back on the sheet";
    }

    PaletteFraction_Click() { this.paletteMath("BtnFraction_Click"); }
    PalettePower_Click()    { this.paletteMath("BtnPower_Click"); }
    PaletteRoot_Click()     { this.paletteMath("BtnRoot_Click"); }
    PaletteIntegral_Click() { this.paletteMath("BtnIntegral_Click"); }
    PaletteSum_Click()      { this.paletteMath("BtnSum_Click"); }
    PaletteMatrix_Click()   { this.paletteMath("BtnMatrix_Click"); }
    PaletteUndo_Click()     { this.paletteMath("BtnEditUndo_Click"); }
    PaletteRedo_Click()     { this.paletteMath("BtnEditRedo_Click"); }

    paletteMath(method) {
        if (!this.sheetEdit)
            return;
        const view = this.sheetEdit.view;
        if (typeof view[method] !== "function")
            return;
        view[method]();
        view.MathCanvas.SetFocus();
    }

    regionLabel(region) {
        if (!region)
            return "Region";
        if (region.type === "math")    return "Math";
        if (region.type === "text")    return "Text";
        if (region.type === "plot")    return "Plot";
        if (region.type === "data")    return "Data";
        if (region.type === "matrix")  return "Matrix";
        if (region.type === "solve")   return "Solve";
        if (region.type === "ode")     return "ODE";
        if (region.type === "pagebreak") return "Page break";
        return "Region";
    }

    refreshOutline() {
        if (!this.document)
            return;
        this.syncingOutline = true;
        Outline.Clear();
        for (let i = 0; i < this.document.regions.length; i++) {
            const region = this.document.regions[i];
            const geometry = Document.geometryOf(region);
            let text = (i + 1) + ". " + this.regionLabel(region);
            const source = region.source || region.expression ||
                           region.equations || "";
            if (source)
                text += "  " + (source.length > 24
                              ? source.slice(0, 24) + "…" : source);
            if (geometry)
                text += "  · p" + geometry.page;
            Outline.Add(text, String(i));
        }
        this.syncingOutline = false;
        this.updateSelectionInfo();
    }

    updateSelectionInfo() {
        if (!this.document)
            return;
        const index = this.pageSelection;
        if (index < 0 || index >= this.document.regions.length) {
            PropType.Text = "Nothing selected";
            PropPage.Text = "";
            PropSize.Text = "";
            PropPos.Text = "";
            BtnRegionSettings.Enabled = false;
            TextStyleRow.Visible = false;
            TextAlignRow.Visible = false;
            RegionTextStyle.Enabled = false;
            RegionTextAlign.Enabled = false;
            this.updateFormatControls(null);
            this.updatePlotControls(null);
            return;
        }
        const region = this.document.regions[index];
        const geometry = Document.geometryOf(region);
        PropType.Text = this.regionLabel(region);
        PropPage.Text = geometry ? "Page " + geometry.page : "";
        PropSize.Text = geometry
            ? Math.round(geometry.width) + " × " +
              Math.round(geometry.height) + " pt" : "";
        PropPos.Text = geometry
            ? "x " + Math.round(geometry.x) + ", y " +
              Math.round(geometry.y) : "";
        BtnRegionSettings.Enabled = true;
        const text = region.type === "text";
        TextStyleRow.Visible = text;
        TextAlignRow.Visible = text;
        RegionTextStyle.Enabled = text;
        RegionTextAlign.Enabled = text;
        if (text) {
            const names = Document.textStyleNames(this.document.textStyles);
            this.syncingTextStyle = true;
            RegionTextStyle.Items = names;
            RegionTextStyle.Index = Math.max(0, names.indexOf(region.style));
            RegionTextAlign.Index = ["left", "center", "right"]
                                    .indexOf(Document.textAlign(region.align));
            if (RegionTextAlign.Index < 0)
                RegionTextAlign.Index = 0;
            this.syncingTextStyle = false;
        }
        this.updateFormatControls(region);
        this.updatePlotControls(region);
        if (!this.syncingOutline) {
            this.syncingOutline = true;
            if (index < Outline.Count) {
                Outline.Select(index);
                Outline.Reveal(index);
            }
            this.syncingOutline = false;
        }
    }

    updateFormatControls(region) {
        const math = region && region.type === "math";
        ResultMode.Enabled = math;
        ResultPlaces.Enabled = math;
        ResultThreshold.Enabled = math;
        ResultTrailing.Enabled = math;
        ResultReset.Enabled = math;
        this.syncingFormat = true;
        const modes = ["general", "decimal", "scientific", "engineering"];
        const format = math ? ResultFormat.of(region.format) : null;
        ResultMode.Index = format ? Math.max(0, modes.indexOf(format.mode)) : 0;
        ResultPlaces.Value = format ? format.places : 3;
        ResultThreshold.Value = format ? format.threshold : 3;
        ResultTrailing.Active = format ? format.trailing : false;
        this.syncingFormat = false;
    }

    updatePlotControls(region) {
        const plot = region && region.type === "plot";
        PlotXName.Enabled = plot;
        PlotExpression.Enabled = plot;
        PlotXMin.Enabled = plot;
        PlotXMax.Enabled = plot;
        PlotLabel.Enabled = plot;
        PlotStyle.Enabled = plot;
        PlotWidth.Enabled = plot;
        PlotColor.Enabled = plot;
        PlotLegend.Enabled = plot;
        this.syncingPlot = true;
        if (!plot) {
            PlotXName.Text = "x";
            PlotExpression.Text = "";
            PlotXMin.Text = "0";
            PlotXMax.Text = "6.283185307";
            PlotLabel.Text = "";
            PlotStyle.Index = 0;
            PlotWidth.Value = 2;
            PlotColor.Index = 0;
            PlotLegend.Index = 4;
        } else {
            PlotXName.Text = region.xname || "x";
            PlotExpression.Text = region.expression || "";
            PlotXMin.Text = String(region.xmin);
            PlotXMax.Text = String(region.xmax);
            PlotLabel.Text = region.labels || "";
            PlotStyle.Index = ["solid", "dashed", "dotted"]
                .indexOf(region.style || "solid");
            PlotWidth.Value = region.lineWidth || 2;
            const color = ["#3584e4", "#e5a50a", "#2ec27e",
                           "#c64600", "#813d9c", "#1a1a1a"]
                .indexOf(region.color);
            PlotColor.Index = color >= 0 ? color : 0;
            PlotLegend.Index = ["top-left", "top-right", "bottom-left",
                                "bottom-right", "none"]
                .indexOf(region.legend || "none");
        }
        this.syncingPlot = false;
    }

    applyPlot() {
        if (this.syncingPlot || !this.document)
            return;
        const index = this.pageSelection;
        if (index < 0 || index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region.type !== "plot")
            return;
        const xmin = Number(PlotXMin.Text);
        const xmax = Number(PlotXMax.Text);
        if (!Document.finite(xmin) || !Document.finite(xmax) || !(xmin < xmax)) {
            this.Status.Text = "The plot range must be two numbers with min < max";
            return;
        }
        region.xname = PlotXName.Text.trim() || "x";
        region.expression = PlotExpression.Text;
        region.xmin = xmin;
        region.xmax = xmax;
        region.labels = PlotLabel.Text;
        region.style = ["solid", "dashed", "dotted"][PlotStyle.Index || 0];
        region.lineWidth = PlotWidth.Value;
        region.color = ["#3584e4", "#e5a50a", "#2ec27e",
                        "#c64600", "#813d9c", "#1a1a1a"][PlotColor.Index || 0];
        region.legend = ["top-left", "top-right", "bottom-left",
                         "bottom-right", "none"][PlotLegend.Index || 0];
        this.dirty = true;
        this.refreshRegion(region);
        this.renderPageView();
        this.updateStatus();
    }

    PlotXName_Change()      { this.applyPlot(); }
    PlotExpression_Change() { this.applyPlot(); }
    PlotXMin_Change()       { this.applyPlot(); }
    PlotXMax_Change()       { this.applyPlot(); }
    PlotLabel_Change()      { this.applyPlot(); }
    PlotStyle_Select()      { this.applyPlot(); }
    PlotWidth_Change()      { this.applyPlot(); }
    PlotColor_Select()      { this.applyPlot(); }
    PlotLegend_Select()     { this.applyPlot(); }

    showPlotCard(index, focus) {
        this.pageSelection = index;
        this.updateSelectionInfo();
        this.setSidebar(true);
        Timer.After(0, () => {
            if (focus === "y")
                PlotExpression.SetFocus();
            else
                PlotXName.SetFocus();
            SidebarScroller.ScrollY = SidebarScroller.ScrollMaxY;
        });
        this.Status.Text = "Plot settings for region " + (index + 1);
    }

    /* Format > Equation: the Math Styles of Chapter 4.  A name or number
     * under the editing lines takes the style chosen in the dialog; with
     * nothing selected the dialog edits the document's own styles. */
    MnuFormatEquation_Click() {
        if (!this.document)
            return;
        let region = null, names = [], numbers = [];
        let style = "Variables";
        if (this.sheetEdit && !this.sheetEdit.text) {
            const view = this.sheetEdit.view;
            region = view.data;
            const selected = view.selectionStyles();
            names = selected.names;
            numbers = selected.numbers;
            style = view.styleOfSelection();
        } else {
            const index = this.pageSelection;
            if (index >= 0 && index < this.document.regions.length &&
                this.document.regions[index].type === "math")
                region = this.document.regions[index];
        }
        this.flushEdits();
        let closed = false;
        EquationForm.edit(this.document,
                          { region: region, names: names, numbers: numbers,
                            style: style },
                          () => {
                              this.dirty = true;
                              for (let i = 0; i < this.views.length; i++) {
                                  const view = this.views[i];
                                  if (view.data && view.data.type === "math" &&
                                      view.StyleChanged)
                                      view.StyleChanged();
                              }
                              this.renderPageView();
                          },
                          () => {
                              if (closed)
                                  return;
                              closed = true;
                              this.commit("Format equations");
                          });
        this.Status.Text = region
                         ? "Equation format for the selection"
                         : "Equation format for the whole paper";
    }

    MnuFormatBold_Click()   { this.textFormat("bold"); }
    MnuFormatItalic_Click() { this.textFormat("italic"); }
    MnuFormatList_Click()   { this.textFormat("list"); }

    /* Bold, italic or a list item: on the selection of the text being
     * edited, or on the whole of a selected text region. */
    textFormat(kind) {
        if (!this.document)
            return;
        if (this.sheetEdit && this.sheetEdit.text) {
            this.sheetEdit.view.formatAction(kind);
            this.sheetEdit.view.SetFocusHere();
            return;
        }
        const region = this.document.regions[this.pageSelection];
        if (!region || region.type !== "text") {
            this.Status.Text = "Select a text region, or edit one, to format it";
            return;
        }
        this.flushEdits();
        const edit = new TextEdit(region.source || "", region.rich === true);
        edit.selectAll();
        TextRegion.applyFormat(edit, kind);
        region.source = edit.source;
        region.rich = edit.rich;
        this.recalculate();
        this.commit(kind === "bold" ? "Bold" : kind === "italic" ? "Italic"
                                                                 : "List item");
        this.dirty = true;
    }

    MnuFormatText_Click() {
        if (!this.document)
            return;
        this.flushEdits();
        TextStyleForm.edit(this.document, () => {
            if (this.snapshot() === this.committed)
                return;
            this.dirty = true;
            this.rebuild();
            this.recalculate();
            this.renderPageView();
            this.commit("Text styles");
            this.Status.Text = "Text styles changed";
        });
    }

    MnuFormatPlot_Click() {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length ||
            this.document.regions[index].type !== "plot") {
            this.Status.Text = "Select a plot to format it";
            return;
        }
        this.openRegionSettings(index);
    }

    applyResultFormat() {
        if (this.syncingFormat || !this.document)
            return;
        const index = this.pageSelection;
        if (index < 0 || index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region.type !== "math")
            return;
        const modes = ["general", "decimal", "scientific", "engineering"];
        region.format = ResultFormat.of({
            mode: modes[ResultMode.Index || 0],
            places: ResultPlaces.Value,
            threshold: ResultThreshold.Value,
            trailing: ResultTrailing.Active === true
        });
        this.dirty = true;
        this.refreshRegion(region);
        this.renderPageView();
        this.updateStatus();
    }

    refreshRegion(region) {
        for (let i = 0; i < this.views.length; i++) {
            const view = this.views[i];
            if (view.data !== region)
                continue;
            if (region.type === "plot" && view.Load) {
                view.Load(region);
                if (view.Redraw)
                    view.Redraw();
            } else if (view.Present) {
                view.Present(region);
            }
            return;
        }
    }

    RegionTextAlign_Select() {
        if (this.syncingTextStyle || !this.document)
            return;
        const index = this.pageSelection;
        if (index < 0 || index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region.type !== "text")
            return;
        region.align = ["left", "center", "right"][RegionTextAlign.Index || 0] ||
                       "left";
        const view = this.views[index];
        if (view && view.Load)
            view.Load(region);
        this.dirty = true;
        this.renderPageView();
        this.commit("Align text");
        this.updateStatus();
    }

    RegionTextStyle_Select() {
        if (this.syncingTextStyle || !this.document)
            return;
        const index = this.pageSelection;
        if (index < 0 || index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region.type !== "text")
            return;
        const names = Document.textStyleNames(this.document.textStyles);
        region.style = names[RegionTextStyle.Index || 0] || "body";
        const view = this.views[index];
        if (view && view.Load)
            view.Load(region);
        this.dirty = true;
        this.renderPageView();
        this.commit("Text style");
        this.updateStatus();
    }

    ResultMode_Select()      { this.applyResultFormat(); }
    ResultPlaces_Change()    { this.applyResultFormat(); }
    ResultThreshold_Change() { this.applyResultFormat(); }
    ResultTrailing_Click()   { this.applyResultFormat(); }

    ResultReset_Click() {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region.type !== "math")
            return;
        delete region.format;
        this.dirty = true;
        this.updateFormatControls(region);
        this.refreshRegion(region);
        this.commit("Reset the result format");
        this.renderPageView();
        this.updateStatus();
    }

    MnuFormatResult_Click() {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length ||
            this.document.regions[index].type !== "math") {
            this.Status.Text = "Select a math region to format its result";
            return;
        }
        this.setSidebar(true);
        Timer.After(0, () => {
            ResultMode.SetFocus();
            SidebarScroller.ScrollY = SidebarScroller.ScrollMaxY;
        });
        this.Status.Text = "Result format for region " + (index + 1);
    }

    revealRegion(index) {
        if (!this.document)
            return;
        const geometry = Document.geometryOf(this.document.regions[index]);
        if (!geometry)
            return;
        Scroll.ScrollY = Math.max(0, this.sheetPageY(geometry.page) - 40);
    }

    Outline_Select() {
        if (this.syncingOutline || !this.document)
            return;
        const key = Outline.Key;
        const index = Number(key);
        if (!Document.finite(index) || index < 0 ||
            index >= this.document.regions.length)
            return;
        this.pageSelection = index;
        this.updateSelectionInfo();
        this.renderPageView();
        this.revealRegion(index);
    }

    Outline_Activate() {
        if (!this.document)
            return;
        const index = Number(Outline.Key);
        if (!Document.finite(index) || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region.type === "math" || region.type === "text")
            this.startSheetEdit(index);
        else
            this.openRegionSettings(index);
    }

    BtnRegionSettings_Click() {
        if (this.pageSelection >= 0)
            this.openRegionSettings(this.pageSelection);
    }

    MnuFileNew_Click()  { this.BtnNew_Click(); }
    MnuFileOpen_Click() { this.BtnOpen_Click(); }
    MnuFileSave_Click() { this.BtnSave_Click(); }
    MnuFileProperties_Click() { this.openDocumentProperties(); }
    BtnDocProperties_Click() { this.openDocumentProperties(); }

    openDocumentProperties() {
        if (!this.document)
            return;
        this.flushEdits();
        DocumentForm.edit(this.document, () => {
            if (this.snapshot() === this.committed) {
                this.renderPageView();
                return;
            }
            this.dirty = true;
            this.rebuild();
            this.recalculate();
            this.renderPageView();
            this.commit("Document properties");
            this.Status.Text = "Document properties changed";
        });
    }
    MnuFileSaveAs_Click() { this.saveAs(); }
    MnuFilePdf_Click()  { this.BtnPdf_Click(); }

    saveAs() {
        const name = this.path ? Path.Name(this.path) : "paper.mpaper";
        Dialog.SaveFile("Save the calculation paper",
                        { Name: name,
                          Filters: [["Math Papper", "*.mpaper"],
                                    ["All files", "*"]] },
                        (path) => this.save(path));
    }

    MnuFilePrint_Click() {
        if (!this.document)
            return;
        this.recalculate();
        try {
            Printer.Send(PrintArea, null, (info) => {
                const pages = info && info.To ? " to " + info.To : "";
                this.Status.Text = "Printing" + pages;
            });
            this.Status.Text = "Printing the calculation paper";
        } catch (error) {
            Message.Error("Could not print: {0}", error.message);
        }
    }

    PrintArea_Paginate(width, height) {
        return this.document ? Pdf.pageCount(this.document) : 1;
    }

    PrintArea_DrawPage(p, page, width, height) {
        if (this.document)
            Pdf.drawPage(p, this.document, page, width, height, this.engine);
    }
    MnuFileQuit_Click() { this.Close(); }

    MnuEditUndo_Click() { this.BtnUndo_Click(); }
    MnuEditRedo_Click() { this.BtnRedo_Click(); }
    MnuEditCopy_Click() { this.copyPage(); }
    MnuEditPaste_Click() { this.pasteRegion(); }
    MnuEditDelete_Click() { this.deleteSelected(); }

    MnuViewZoomIn_Click() { this.setPageZoom(this.pageZoom + 0.1); }
    MnuViewZoomOut_Click() { this.setPageZoom(this.pageZoom - 0.1); }
    MnuViewZoomReset_Click() { this.setPageZoom(1); }

    MnuViewGrid_Click(on) {
        if (!this.document)
            return;
        this.flushEdits();
        const grid = Document.gridOf(this.document);
        grid.show = on === undefined ? !grid.show : on === true;
        this.document.grid = grid;
        this.dirty = true;
        this.renderPageView();
        this.updatePageInfo();
        this.commit(grid.show ? "Show squared paper" : "Hide squared paper");
        this.Status.Text = grid.show ? "Squared paper is on"
                                     : "Squared paper is off";
    }
    MnuViewSidebar_Click() { this.setSidebar(!this.sidebarVisible); }

    MnuInsertMath_Click()   { this.addRegion("math"); }
    MnuInsertText_Click()   { this.addRegion("text"); }
    MnuInsertPlot_Click()   { this.addRegion("plot"); }
    MnuInsertData_Click()   { this.addRegion("data"); }
    MnuInsertMatrix_Click() { this.addRegion("matrix"); }
    MnuInsertSolve_Click()  { this.addRegion("solve"); }
    MnuInsertOde_Click()    { this.addRegion("ode"); }
    MnuInsertPage_Click()   { this.addRegion("pagebreak"); }

    MnuHelpNotation_Click() { this.openNotation(); }
    MnuHelpAbout_Click() {
        const version = (typeof Qalculate !== "undefined" && Qalculate.Available)
                      ? Qalculate.Version : "not available";
        Message.Info("Math Papper\nA calculation paper.\n" +
                     "GPL-2.0-or-later.\nQalculate " + version);
    }

    buildPageMenu() {
        const index = this.pageSelection;
        const region = index >= 0 && index < this.document.regions.length
                     ? this.document.regions[index] : null;
        const items = [];
        if (!region) {
            items.push({ name: "MnuCtxPaste", text: "Paste a region" });
            items.push({ separator: true });
            items.push({ name: "MnuCtxDoc",
                         text: "Document properties…" });
        } else {
            if (region.type === "math" || region.type === "text")
                items.push({ name: "MnuCtxEdit", text: "Edit in place" });
            else if (region.type === "plot")
                items.push({ name: "MnuCtxPlot", text: "Plot settings…" });
            else
                items.push({ name: "MnuCtxSettings", text: "Settings…" });
            if (region.type === "math")
                items.push({ name: "MnuCtxResult",
                             text: "Result format…" });
            if (region.type === "text") {
                items.push({ name: "MnuCtxTextStyles",
                             text: "Text styles…" });
                items.push({ name: "MnuCtxAlign", text: "Align", children: [
                    { name: "MnuCtxAlignLeft", text: "Left" },
                    { name: "MnuCtxAlignCenter", text: "Center" },
                    { name: "MnuCtxAlignRight", text: "Right" }
                ] });
            }
            items.push({ separator: true });
            items.push({ name: "MnuCtxCopy", text: "Copy this region" });
            items.push({ name: "MnuCtxDuplicate", text: "Duplicate" });
            items.push({ name: "MnuCtxDelete", text: "Delete" });
        }
        PageCanvas.Menu = items;
    }

    MnuCtxPaste_Click() { this.pasteRegion(); }
    MnuCtxDoc_Click() { this.openDocumentProperties(); }
    MnuCtxEdit_Click() {
        if (this.pageSelection >= 0)
            this.openRegionSettings(this.pageSelection);
    }
    MnuCtxSettings_Click() {
        if (this.pageSelection >= 0)
            this.openRegionSettings(this.pageSelection);
    }
    MnuCtxPlot_Click() {
        if (this.pageSelection >= 0)
            this.openRegionSettings(this.pageSelection);
    }
    MnuCtxResult_Click() { this.MnuFormatResult_Click(); }
    MnuCtxTextStyles_Click() { this.MnuFormatText_Click(); }
    MnuCtxAlignLeft_Click() { this.setTextAlign("left"); }
    MnuCtxAlignCenter_Click() { this.setTextAlign("center"); }
    MnuCtxAlignRight_Click() { this.setTextAlign("right"); }
    MnuCtxCopy_Click() {
        if (this.pageSelection >= 0 &&
            this.pageSelection < this.views.length)
            this.copyRegion(this.views[this.pageSelection]);
    }
    MnuCtxDuplicate_Click() {
        if (this.pageSelection >= 0 &&
            this.pageSelection < this.views.length)
            this.duplicateRegion(this.views[this.pageSelection]);
    }
    MnuCtxDelete_Click() { this.deleteSelected(); }

    setTextAlign(align) {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region.type !== "text")
            return;
        region.align = Document.textAlign(align);
        const view = this.views[index];
        if (view && view.Load)
            view.Load(region);
        this.dirty = true;
        this.renderPageView();
        this.commit("Align text");
        this.updateSelectionInfo();
        this.updateStatus();
    }

    openRegionSettings(index) {
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (!region)
            return;
        if (region.type === "math" || region.type === "text") {
            this.startSheetEdit(index);
            return;
        }
        let view = null;
        if (region.type === "data")
            view = new DataRegion();
        else if (region.type === "matrix")
            view = new MatrixRegion();
        else if (region.type === "solve")
            view = new SolveRegion();
        else if (region.type === "ode")
            view = new OdeRegion();
        else if (region.type === "plot")
            view = new PlotRegion();
        if (!view)
            return;

        this.flushEdits();
        view.data = region;
        view.mathStyles = this.document.mathStyles;
        view.textStyles = this.document.textStyles;
        view.Load(region);
        view.onChange = () => this.edited();
        if (view.setEngine)
            view.setEngine(this.engine);

        const dlg = new Form();
        dlg.Text = this.regionLabel(region) + " settings";
        dlg.Modal = true;
        dlg.Width = 660;
        dlg.Height = 620;

        const host = new Panel();
        host.X = 0;
        host.Y = 0;
        host.Width = 660;
        host.Height = 620;
        host.Arrangement = "Vertical";
        host.Spacing = 6;
        host.Margin = 8;
        host.HAlign = "Fill";
        host.VExpand = true;

        const scroller = new Scroller();
        scroller.Scrollbars = "Vertical";
        scroller.HExpand = true;
        scroller.VExpand = true;
        view.Width = 632;
        view.HExpand = true;
        scroller.Add(view);
        host.Add(scroller);

        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.HAlign = "End";
        row.Spacing = 6;
        const close = new Button();
        close.Text = "Close";
        close.Width = 110;
        close.Height = 34;
        close.On("Click", () => dlg.Close());
        row.Add(close);
        host.Add(row);

        dlg.Add(host);
        dlg.On("Close", () => {
            this.dirty = true;
            this.rebuild();
            this.recalculate();
            this.renderPageView();
            this.commit(this.regionLabel(region) + " settings");
        });
        dlg.Show();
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

    Precision_Change() {
        if (!this.document)
            return;
        const precision = Document.precisionValue(Precision.Value);
        if (this.document.precision === precision)
            return;
        this.flushEdits();
        this.document.precision = precision;
        this.dirty = true;
        this.recalculate();
        this.commit("Precision");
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

    BtnUndo_Click() { this.undoStep(); }
    BtnRedo_Click() { this.redoStep(); }

    Form_Close() {
        if (this.timer)
            this.timer.Stop();
    }
}
