/*
 * PaperForm -- the Math Papper window.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A paper is a document of regions in a vertical scroller, plus a page view
 * that draws the same `Pdf.pageMap`/`Pdf.draw` output as the printed PDF.  A
 * page click selects a region; Ctrl+click returns to the flow with its editor
 * focused.  Adding or removing a region is undoable; the text inside an editor
 * has the editor's own undo.  Every math region is evaluated in order after a
 * short pause, so a definition above an expression is what the expression sees.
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
        this.pageView  = false;
        this.pageSelection = -1;
        this.pageZoom  = 1;
        this.pageEditing = -1;
        this.inline    = null;
        this.startPage = false;
        this.startInline = -1;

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
            else if (argument === "--page")
                this.startPage = true;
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
        this.setPageView(true);
        if (this.startInline >= 0)
            Timer.After(250, () => this.startInlineEdit(this.startInline));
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
        if (this.inline) {
            this.inline.view.Remove();
            this.inline.host.Remove();
            this.inline = null;
        }
        this.pageEditing = -1;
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
        this.pageSelection = -1;
        this.applyPageView();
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
        this.renderPageView();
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

    /* ---------------------------------------------------------- page view */

    BtnView_Click() { this.setPageView(!this.pageView); }

    setPageView(on) {
        if (!on && this.inline)
            this.finishInlineEdit();
        this.pageView = on === true;
        BtnView.Text = this.pageView ? "Flow" : "Page";
        BtnView.Tooltip = this.pageView
            ? "Back to the editing flow"
            : "Preview the printed pages; double-click a region to edit it in place";
        this.applyPageView();
    }

    applyPageView() {
        if (!this.document)
            return;
        Regions.Visible = !this.pageView;
        PageSurface.Visible = this.pageView;
        if (this.pageView)
            this.renderPageView();
        else
            this.updatePageSeparators();
    }

    pageLayout() {
        return Pdf.pageMap(this.document, this.inline
            ? { inlineIndex: this.inline.index,
                inlineHeight: this.inline.height }
            : null);
    }

    renderPageView() {
        if (!this.pageView || !this.document)
            return;
        const layout = this.pageLayout();
        const zoom = this.pageZoom || 1;
        const gap = 24, pad = 24;
        const width = Math.round(layout.width * zoom) + 2 * pad;
        const height = Math.round(layout.pages * (layout.height * zoom + gap) +
                                  2 * pad);
        PageSurface.Width = width;
        PageSurface.Height = height;
        PageCanvas.X = 0;
        PageCanvas.Y = 0;
        PageCanvas.Width = width;
        PageCanvas.Height = height;
        if (this.inline)
            this.placeInline(this.inline, layout);
        PageCanvas.Redraw();
    }

    PageCanvas_Draw(p, width, height) {
        if (!this.document)
            return;
        const layout = this.pageLayout();
        const zoom = this.pageZoom || 1;
        const pageW = layout.width, pageH = layout.height;
        const margin = layout.margin;
        const gap = 24, pad = 24;
        const x0 = Math.max(pad, (width - pageW * zoom) / 2);

        p.Color = "#e8e8e8";
        p.Rectangle(0, 0, width, height);
        p.Fill();

        for (let page = 1; page <= layout.pages; page++) {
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

            p.Font = "Cantarell Bold 16";
            p.Color = "#161616";
            p.Text(this.document.title || "Math Papper", margin, 30);

            p.Font = "Cantarell 8";
            p.Color = "#666666";
            const brand = "Math Papper";
            p.Text(brand, pageW - margin - p.TextWidth(brand), 30);

            p.LineWidth = 1;
            p.Color = "#bbbbbb";
            p.MoveTo(margin, 44);
            p.LineTo(pageW - margin, 44);
            p.Stroke();

            for (let i = 0; i < layout.map.length; i++) {
                const entry = layout.map[i];
                if (entry.page !== page || entry.pagebreak)
                    continue;
                if (this.inline && this.inline.index === i) {
                    /* The live editor covers it; leave a clean sheet. */
                    p.Color = "#ffffff";
                    p.Rectangle(margin - 2, entry.y - 2,
                                pageW - 2 * margin + 4, entry.height + 4);
                    p.Fill();
                    continue;
                }
                Pdf.draw(p, this.document.regions[i], entry.y,
                         pageW - 2 * margin, this.engine, margin);
            }

            p.Font = "Cantarell 8";
            p.Color = "#666666";
            const footer = "Page " + page + " of " + layout.pages;
            p.Text(footer, pageW / 2 - p.TextWidth(footer) / 2, pageH - 20);
            p.Pop();
        }

        const selected = this.pageSelection >= 0
                       ? layout.map[this.pageSelection] : null;
        if (selected && !selected.pagebreak &&
            !(this.inline && this.inline.index === this.pageSelection)) {
            const y0 = pad + (selected.page - 1) * (pageH * zoom + gap);
            p.Color = "#3584e4";
            p.LineWidth = 2;
            p.Rectangle(x0 + margin * zoom - 4,
                        y0 + selected.y * zoom - 4,
                        (pageW - 2 * margin) * zoom + 8,
                        selected.height * zoom + 8);
            p.Stroke();
        }

        p.Font = "Cantarell 8";
        p.Color = "#666666";
        const label = Math.round(zoom * 100) + "%";
        p.Text(label, width - p.TextWidth(label) - 8, 14);
    }

    pageHit(x, y) {
        if (!this.document)
            return null;
        const layout = this.pageLayout();
        const zoom = this.pageZoom || 1;
        const pageW = layout.width, pageH = layout.height;
        const gap = 24, pad = 24;
        const x0 = Math.max(pad, (PageCanvas.Width - pageW * zoom) / 2);
        const page = Math.floor((y - pad) / (pageH * zoom + gap)) + 1;
        if (page < 1 || page > layout.pages)
            return null;
        const y0 = pad + (page - 1) * (pageH * zoom + gap);
        const localX = (x - x0) / zoom, localY = (y - y0) / zoom;
        if (localX < layout.margin || localX > pageW - layout.margin)
            return null;
        for (let i = 0; i < layout.map.length; i++) {
            const entry = layout.map[i];
            if (entry.page !== page || entry.pagebreak)
                continue;
            if (localY >= entry.y && localY <= entry.y + entry.height)
                return { index: i, entry: entry };
        }
        return null;
    }

    PageCanvas_MouseDown(x, y, button, ctrl, shift) {
        if (!this.pageView || this.inline)
            return;
        PageCanvas.SetFocus();
        const hit = this.pageHit(x, y);
        if (!hit) {
            this.pageSelection = -1;
            PageCanvas.Redraw();
            return;
        }
        this.pageSelection = hit.index;
        PageCanvas.Redraw();
        this.Status.Text = "Region " + (hit.index + 1) + " · page " +
                           hit.entry.page +
                           (ctrl ? " · editing in the flow"
                                 : " · double-click to edit in place");
        if (ctrl)
            this.editPageRegion(hit.index);
    }

    PageCanvas_DblClick(x, y, button, ctrl, shift) {
        if (!this.pageView)
            return;
        const hit = this.pageHit(x, y);
        if (hit)
            this.startInlineEdit(hit.index);
    }

    PageCanvas_KeyPress(key, ctrl, shift, alt) {
        if (key === "Escape" && this.inline) {
            this.finishInlineEdit();
            return true;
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
        this.renderPageView();
    }

    /* Start editing a region on the sheet.  The live view leaves the flow,
     * goes into a host over the page and is put back by `rebuild` when the
     * edit is done, so the page and the flow never disagree about the
     * document. */
    startInlineEdit(index) {
        if (!this.pageView || !this.document)
            return;
        if (this.inline)
            this.finishInlineEdit();
        const layout = this.pageLayout();
        const entry = layout.map[index];
        const view = this.views[index];
        if (!entry || entry.pagebreak || !view)
            return;

        this.pageSelection = index;
        this.pageEditing = index;

        const host = new Panel();
        host.Name = "InlineHost";
        host.Arrangement = "Vertical";
        host.Spacing = 4;
        host.Margin = 6;
        host.Background = "#ffffff";
        host.Border = "1 solid #3584e4";

        const header = new Panel();
        header.Name = "InlineHeader";
        header.Arrangement = "Horizontal";
        header.Spacing = 4;
        host.Add(header);

        const label = new Label();
        label.Text = "Editing region " + (index + 1) + " on the page";
        label.Style = "dim-label";
        label.HExpand = true;
        label.HAlign = "Fill";
        header.Add(label);

        const done = new Button();
        done.Name = "BtnInlineDone";
        done.Text = "Done";
        done.Tooltip = "Put the region back in the flow";
        done.Focusable = false;
        header.Add(done);

        /* The editor keeps its own natural width, which is wider than a
         * sheet; the scroller is what lets it sit on the page without the
         * page growing to the editor's minimum. */
        const scroller = new Scroller();
        scroller.Name = "InlineScroller";
        scroller.Scrollbars = "Both";
        scroller.HExpand = true;
        scroller.VExpand = true;
        host.Add(scroller);

        view.Remove();
        view.HAlign = "Fill";
        view.HExpand = true;
        scroller.Add(view);

        PageSurface.Add(host);
        this.inline = { index: index, entry: entry, host: host, view: view,
                        height: Math.max(260, Math.round(entry.height) + 160) };
        this.renderPageView();
        view.SetFocusHere();
        this.Status.Text = "Editing region " + (index + 1) + " in place · " +
                           "press Esc or Done";
    }

    placeInline(inline, layout) {
        const zoom = this.pageZoom || 1;
        const gap = 24, pad = 24;
        const x0 = Math.max(pad, (PageCanvas.Width - layout.width * zoom) / 2);
        const y0 = pad + (inline.entry.page - 1) *
                         (layout.height * zoom + gap);
        inline.host.X = Math.round(x0 + layout.margin * zoom) - 4;
        inline.host.Y = Math.round(y0 + inline.entry.y * zoom);
        inline.host.Width = Math.round((layout.width - 2 * layout.margin) *
                                       zoom) + 8;
        inline.host.Height = Math.round(inline.height * zoom);
    }

    BtnInlineDone_Click() { this.finishInlineEdit(); }

    finishInlineEdit() {
        if (!this.inline)
            return;
        const inline = this.inline;
        this.inline = null;
        this.pageEditing = -1;
        inline.view.Remove();
        inline.host.Remove();
        this.rebuild();
        this.Status.Text = "Region " + (inline.index + 1) +
                           " back in the flow";
    }

    editPageRegion(index) {
        if (this.inline)
            this.finishInlineEdit();
        this.setPageView(false);
        const region = this.document.regions[index];
        for (let i = 0; i < this.views.length; i++) {
            if (this.views[i].data === region) {
                this.views[i].SetFocusHere();
                break;
            }
        }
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
            this.renderPageView();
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
        this.renderPageView();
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
