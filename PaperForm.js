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

/* The two things the window can be, as pages of `Pages` -- a `Switcher` with
 * no strip, so one of them is on screen and there is nothing to click between
 * them.  A window with no paper shows `PAGE_WELCOME`, the ways in; a paper
 * shows `PAGE_WORK`, the sheet and its tools. */
const PAGE_WELCOME = 0;
const PAGE_WORK    = 1;

class PaperForm extends Form {

    /* The selected regions live in the Selection model (`this.selected`),
     * which validates them against the document and knows groups. */
    get pageSelection() { return this.selected ? this.selected.primary : -1; }
    set pageSelection(value) {
        if (!this.selected)
            this.selected = new RegionSelection();
        this.selected.select(value);
    }
    get selection() { return this.selected ? this.selected.regions : []; }
    set selection(value) {
        if (!this.selected)
            this.selected = new RegionSelection();
        this.selected.regions = value || [];
    }
    selectedIndices() {
        return this.selected ? this.selected.indices(this.file.document) : [];
    }
    extendSelection(index) {
        if (!this.selected)
            this.selected = new RegionSelection();
        this.selected.extend(index, this.file.document);
    }
    groupIndices(index) {
        return this.selected ? this.selected.groupIndices(index, this.file.document) : [];
    }
    extendGroupSelection(index) {
        if (!this.selected)
            this.selected = new RegionSelection();
        this.selected.extendGroup(index, this.file.document);
    }
    groupSelected() { return PaperRegions.groupSelected(this); }
    ungroupSelected() { return PaperRegions.ungroupSelected(this); }
    stackSelected(front) { return PaperRegions.stackSelected(this, front); }


    Form_Open() {
        PaperForm.buildRegistry();
        this.engine    = new Engine();
        this.views     = new SheetViews();
        this.file      = new DocumentState();
        this.timer     = null;
        this.recoveryTimer = null;
        this.selected  = new RegionSelection();
        this.pageSelection = -1;
        this.sidebarVisible = true;
        this.sidebarWidth = 270;
        this.syncingFormat = false;
        this.syncingPlot = false;
        this.syncingTextStyle = false;
        this.formatClipboard = null;
        this.findState = new FindState();
        this.untitledName = "untitled-" + Date.now().toString(36) +
                            ".mpaper.autosave";
        this.pageState = new SheetPages();
        this.runner = new SheetRunner(this);
        this.session = new SheetSession();

        this.history = new History(
            () => this.file.document ? this.file.document.toJSON() : "",
            (text) => this.restoreDocument(text),
            () => this.updateUndo());

        this.loadPreferences();
        Workspace.Position = this.sidebarWidth;
        this.buildPalette();
        this.buildWatch();
        this.buildFramePanel();
        this.buildMenus();
        Status.On("MouseDown", () => {
            if (this.problemsCount)
                this.showProblems();
        });
        /* **A `Split` has no event for its divider moving** (the handle takes
         * the drag, and the control's own `MouseUp` never sees it), so the
         * palette's column count is kept in step by looking at the width.  A
         * fifth of a second is the same beat the window already uses for its
         * own timers, and it costs one comparison. */
        this.paletteAt = Math.round(this.sidebarWidth);
        this.paletteTimer = Timer.Every(200, () => this.watchPalette());
        /* the sheet has the keyboard from the start: left to GTK, the first
         * entry took it, and the digits field kept its text selected */
        PageCanvas.SetFocus();
        SideTabs.On("Switch", (index) => {
            if (index === 1)
                this.refreshPages();
            else if (index === 2)
                this.updateFramePanel();
            else if (index === 3)
                this.updateWatch();
        });

        this.file.readOnly = false;
        this.file.examplePath = "";
        this.templateFiles = [];
        this.launch = LaunchOptions.parse(Application.Arguments);

        /* A copy of the unsaved changes every half minute, beside the paper;
         * a clean save or close removes it (`autosave`). */
        this.recoveryTimer = Timer.Every(30000, () => this.autosave());
        /* A test may hand files as if they were dropped on the sheet. */
        if (this.launch.dropArgs.length)
            Timer.After(800, () => {
                if (this.file.document)
                    this.dropFiles(this.launch.dropArgs, this.dropPoint());
            });

        /* The empty-start check is about the window with nothing named, so it
         * neither opens a path nor reopens the last paper. */
        if (this.launch.checkWelcomeFlag) {
            this.showWelcome();
            Timer.After(150, () => this.checkWelcome());
            return;
        }

        try {
            let given = Application.Arguments[0];
            if ((!given || !File.Exists(given)) && this.launch.checkPath &&
                File.Exists(this.launch.checkPath))
                given = this.launch.checkPath;
            if (given && File.Exists(given) && this.open(given)) {
                if (this.launch.checkPagesFlag) {
                    Timer.After(600, () => this.whenCalculated(
                        () => this.checkPages()));
                    return;
                }
                if (this.launch.checkSplitFlag) {
                    Timer.After(600, () => this.whenCalculated(
                        () => this.checkSplit()));
                    return;
                }
                if (this.launch.startPage)
                    Timer.After(300, () => this.startPageView());
                this.scheduleOutput();
                return;
            }
        } catch (error) {
            Logger.Warning("math-papper: " + error.message);
        }

        /* With no paper named, the last one when the preference says so. */
        if (this.prefs.reopen && !this.launch.captureDirectory && !this.launch.mathmlPath &&
            !this.launch.pdfPath && !this.launch.checkFlag) {
            let last = "";
            try {
                last = Settings.Get("lastFile", "");
            } catch (error) {
                last = "";
            }
            if (typeof last === "string" && last && File.Exists(last) && this.open(last)) {
                this.scheduleOutput();
                return;
            }
        }
        this.showWelcome();
        Timer.After(150, () => this.offerUntitledRecovery());
        if (this.launch.startPage)
            Timer.After(300, () => this.startPageView());
        this.scheduleOutput();
    }

    /*
     * **A window with no paper is the welcome page**, not the workspace with
     * nothing in it: a toolbar whose every button needs a document, a sheet
     * of no regions and a status line that has to say "No paper".  What it
     * shows instead is what it can do -- start a paper, open one, go back to
     * a recent one, or look at the example (`PAGE_WELCOME`).  The sheet is
     * the other page (`PAGE_WORK`), and opening or starting a paper brings it
     * up (`newDocument`).
     *
     * The menu bar is on the window and not on the page, so the commands that
     * need a paper are greyed here (`documentCommands`) rather than left to
     * crash.  Nothing returns to this page when a paper is open; Close paper
     * is the way back.
     */
    showWelcome() {
        this.clearSheet();
        /* A pass, a plane trace or a 3D scene still running belongs to the
         * paper that is going away; closing to the welcome page is not a
         * pause, and its answer must not land on the next paper. */
        if (this.timer) {
            this.timer.Stop();
            this.timer = null;
        }
        if (this.runner)
            this.runner.stopJobs();
        else
            this.cancelScenes();
        this.file.clear();
        this.views.clear();
        if (this.history) {
            this.history.clear();
            this.updateUndo();
        }
        this.pageSelection = -1;
        Pages.Current = PAGE_WELCOME;
        this.documentCommands(false);
        this.updateTitle();
        Status.Text = Locale.Text("No paper open");
        this.showRecent();
        Timer.After(0, () => {
            if (this.recentFiles && this.recentFiles.length)
                BtnWelcomeOpen.SetFocus();
            else
                BtnWelcomeNew.SetFocus();
        });
    }

    /* The workspace, which is where the window goes as soon as there is a
     * paper to show. */
    showWork() {
        Pages.Current = PAGE_WORK;
        this.documentCommands(true);
    }

    /* The commands that need an open paper.  One list, because the menu bar
     * is on the window and a command left enabled on the welcome page would
     * reach a document that is not there.  Undo and Redo follow the history
     * instead (`updateUndo`), and New, Open, the recents, Templates, Examples
     * and Preferences are always available. */
    documentCommands(on) {
        for (const name of [
            "MnuFileSave", "MnuFileSaveAs", "MnuFileProperties",
            "MnuFileImport", "MnuFilePdf", "MnuFilePrint",
            "MnuLatex", "MnuMathml", "MnuPng",
            "MnuSelectionPng", "MnuSelectionPdf", "MnuSnapshots", "MnuFileClose",
            "MnuEditCut", "MnuEditCopyRegion", "MnuEditCopyImage",
            "MnuEditPaste", "MnuEditDuplicate", "MnuEditDelete",
            "MnuEditCopy", "MnuEditFind", "MnuEditFindNext",
            "MnuViewGrid", "MnuViewMargins", "MnuViewGuidesShow",
            "MnuViewBaseline",
            "MnuViewGuideSettings", "MnuViewGuideX", "MnuViewGuideY",
            "MnuViewGuideClear",
            "MnuViewSnapMargins", "MnuViewSnapObjects",
            "MnuViewSnapGrid", "MnuViewSnapGuides", "MnuViewZoomIn",
            "MnuViewZoomOut", "MnuViewZoomReset",
            "MnuViewZoomWidth", "MnuViewPage", "MnuViewProblems",
            "MnuViewZoom",
            "MnuInsertMath", "MnuInsertText", "MnuInsertPlot",
            "MnuInsertPlot3d", "MnuInsertTable",
            "MnuInsertImage",
            "MnuInsertMatrixFormula", "MnuInsertSolve",
            "MnuInsertOde", "MnuInsertFunction", "MnuInsertUnit",
            "MnuInsertGreek", "MnuInsertPage", "MnuInsertControl",
            "MnuFormatResult", "MnuFormatPlot", "MnuFormatCrop",
            "MnuFormatEquation", "MnuFormatText", "MnuFormatFrame",
            "MnuFormatCopyFormat", "MnuFormatPasteFormat",
            "MnuFormatMath",
            "MnuFormatBold", "MnuFormatItalic", "MnuFormatList",
            "MnuFormatAlignLeft", "MnuFormatAlignCenter",
            "MnuFormatAlignRight", "MnuFormatAlignJustify",
            "MnuFormatRegionsLeft", "MnuFormatRegionsCenter",
            "MnuFormatRegionsRight", "MnuFormatRegionsTop",
            "MnuFormatRegionsMiddle", "MnuFormatRegionsBottom",
            "MnuFormatDistributeH", "MnuFormatDistributeV",
            "MnuFormatSeparate",
            "MnuFormatGroup", "MnuFormatUngroup", "MnuFormatFront",
            "MnuFormatBack",
            "MnuMathCalculate", "MnuMathAuto", "MnuMathSteps",
            "MnuMathPrecision", "MnuMathFactor", "MnuMathExpand",
            "MnuMathSimplify"]) {
            const item = this[name];
            if (item)
                item.Enabled = on;
            else
                Logger.Warning("math-papper: no menu item " + name);
        }
        PaperSpelling.syncSpellMenu(this);
        this.updateSelectionCommands();
    }

    /* The selection export commands follow the selection, not only the
     * paper: enabled with at least one region selected. */
    updateSelectionCommands() {
        const has = !!(this.file && this.file.document &&
                       this.selectedIndices().length > 0);
        if (this.MnuSelectionPng)
            this.MnuSelectionPng.Enabled = has;
        if (this.MnuSelectionPdf)
            this.MnuSelectionPdf.Enabled = has;
    }

    /* Close paper, and the window goes back to offering the ways in: the
     * paper's own widgets go with it, so nothing keeps editing a document
     * that is no longer open. */
    closePaper() {
        this.showWelcome();
    }

    startPageView() {
        if (!this.file.document)
            return;
        if (this.launch.startInline >= 0)
            Timer.After(250, () => this.startSheetEdit(this.launch.startInline));
    }

    /* Debug output: `--capture=<dir>` saves the window through
     * Widget.Capture(); `--mathml=<file>` writes the MathML HTML.  Both wait
     * for layout and then close. */
    scheduleOutput() {
        if (!this.launch.captureDirectory && !this.launch.mathmlPath && !this.launch.pdfPath &&
            !this.launch.checkFlag)
            return;
        /* the results, and then a frame: the sheet changes size when they
         * are applied, and a control is captured once GTK has laid it out */
        Timer.After(1200, () => this.whenCalculated(() => Timer.After(100, () => {
            if (this.launch.checkFlag) {
                if (!this.file.document) {
                    Console.WriteLine("ok: no paper to check");
                    Application.Quit(0);
                    return;
                }
                const problems = [], warnings = [];
                const dropped = this.file.document.dropped || [];
                if (dropped.length)
                    problems.push(dropped.length +
                                  " region(s) were dropped on open");
                const links = this.linkProblems();
                for (let i = 0; i < this.file.document.regions.length; i++) {
                    const region = this.file.document.regions[i];
                    const error = this.regionError(region);
                    if (error)
                        problems.push("Region " + (i + 1) + " (" +
                                      this.regionLabel(region) +
                                      "): " + error);
                    else {
                        const warning = this.regionWarning(region, i, links);
                        if (warning)
                            warnings.push("Warning: Region " + (i + 1) + " (" +
                                          this.regionLabel(region) + "): " + warning);
                    }
                }
                for (const warning of warnings)
                    Console.WriteLine(warning);
                for (const problem of problems)
                    Console.WriteLine(problem);
                if (!problems.length)
                    Console.WriteLine("ok: " +
                                      (this.file.path || "the paper"));
                Application.Quit(problems.length ? 1 : 0);
                return;
            }
            if (this.launch.captureDirectory) {
                try {
                    File.SaveBytes(
                        Path.Join(this.launch.captureDirectory, "window.png"),
                        this.Capture());
                } catch (error) {
                    Logger.Warning("math-papper capture: " + error.message);
                }
            }
            if (this.launch.mathmlPath) {
                try {
                    if (this.file.document)
                        File.Save(this.launch.mathmlPath,
                                  Mathml.document(this.file.document));
                } catch (error) {
                    Logger.Warning("math-papper MathML: " + error.message);
                }
            }
            if (this.launch.pdfPath && !this.writePdfFromFlags()) {
                Application.Quit(this.pdfFailure);
                return;
            }
            this.Close();
        })));
    }

    /* `--pdf=<file>`: the paper written without the window, with the
     * watermark flags laid over its own (Document.watermarkFlags), for a copy
     * with somebody's name on it.  The paper is not changed or saved.  A
     * failure is a line on the console and a status for the shell: 2 for a
     * flag that is not understood, 1 for the paper or the file. */
    writePdfFromFlags() {
        const flags = Document.watermarkFlags(this.launch.watermarkArgs);
        if (flags.errors.length) {
            for (const error of flags.errors)
                Console.WriteLine("error: " + error);
            this.pdfFailure = 2;
            return false;
        }
        if (!this.file.document) {
            Console.WriteLine("error: no paper to write");
            this.pdfFailure = 1;
            return false;
        }
        const own = this.file.document.watermark;
        try {
            if (flags.values)
                this.file.document.watermark =
                    Document.watermarkWith(this.file.document, flags.values);
            Pdf.write(this.launch.pdfPath, this.file.document, this.engine);
        } catch (error) {
            Console.WriteLine("error: " + this.launch.pdfPath + ": " + error.message);
            this.pdfFailure = 1;
            return false;
        } finally {
            this.file.document.watermark = own;
        }
        return true;
    }

    /* ------------------------------------------------------------ document */

    newDocument(document, path) {
        this.file.document = document;
        this.file.path = path || "";
        this.file.readOnly = false;
        this.file.examplePath = "";
        PaperWatch.reset(this);
        this.showWork();
        this.showReadOnlyBar(false);
        /* An old flow paper is placed after it has been evaluated: the
         * results are what make the regions tall enough. */
        if (Document.needsFlow(document)) {
            this.engine.evaluateDocument(document);
            Document.placeFlow(document);
        }
        Document.ensureTitleRegion(document);

        this.loadingDocument = true;
        try {
            this.rebuild();
        } finally {
            this.loadingDocument = false;
        }
        Scroll.ScrollY = 0;
        this.recalculate();
        /* measured before the history starts, so the first step is not a
         * width or a height nobody changed */
        this.fitSheetGeometry();
        this.file.dirty = false;
        this.updateTitle();

        this.history.reset();
        this.updateUndo();
        if (this.launch.startNoSidebar || (this.prefs && !this.prefs.sidebar))
            this.setSidebar(false);
        Timer.After(200, () => {
            if (!this.session.edit)
                PageCanvas.SetFocus();
        });
    }

    /* The window title names the paper that is open and says when it has
     * changes that are not saved.  The sheet's own title is a text region;
     * this one is the window manager's. */
    updateTitle() {
        if (!this.file.document) {
            this.Text = Locale.Text("Math Papper");
            return;
        }
        const name = this.file.path ? Path.Name(this.file.path)
                               : (this.file.document.title
                                  || Locale.Text("Untitled"));
        this.Text = name +
                    (this.file.readOnly ? Locale.Text(" (read-only)") : "") +
                    (this.file.dirty ? " •" : "") + " — Math Papper";
    }

    /* The region's editor, made now if this is the first time it is asked
     * for, loaded with the region and its last results. */
    /* Evaluation and scenes live in SheetRunner.js (`this.runner`). */
    static buildRegistry() {
        return SheetRunner.buildRegistry();
    }
    viewAt(index) {
        return this.runner.viewAt(index);
    }
    makeView(data, index) {
        return this.runner.makeView(data, index);
    }
    rebuild() {
        return this.runner.rebuild();
    }
    clearSheet() {
        return this.runner.clearSheet();
    }
    recalculate() {
        return this.runner.recalculate();
    }
    passInputs() {
        return this.runner.passInputs();
    }
    passDone(job, answer, why) {
        return this.runner.passDone(job, answer, why);
    }
    recalculateHere() {
        return this.runner.recalculateHere();
    }
    whenCalculated(fn) {
        return this.runner.whenCalculated(fn);
    }
    presentView(view) {
        return this.runner.presentView(view);
    }
    calculated(clean) {
        return this.runner.calculated(clean);
    }
    runWaiters() {
        return this.runner.runWaiters();
    }
    queueScenes(work) {
        return this.runner.queueScenes(work);
    }
    resumeScenes() {
        return this.runner.resumeScenes();
    }
    forceScenes() {
        return this.runner.forceScenes();
    }
    finishScenes() {
        return this.runner.finishScenes();
    }
    nextScene(delay) {
        return this.runner.nextScene(delay);
    }
    startScene(job) {
        return this.runner.startScene(job);
    }
    warmSheet(delay) {
        return this.runner.warmSheet(delay);
    }
    warmOne() {
        return this.runner.warmOne();
    }
    cancelScenes() {
        return this.runner.cancelScenes();
    }

    edited() {
        if (this.file.readOnly)
            return;
        this.findState.hit = null;
        if (this.file.document) {
            const title = Document.titleRegion(this.file.document);
            if (title && this.file.document.title !== title.source)
                this.file.document.title = title.source || "";
            Pdf.refreshToc(this.file.document);
        }
        this.file.dirty = true;
        this.updateTitle();
        this.schedulePages();
        if (this.timer)
            this.timer.Stop();
        /* With automatic calculation off the sheet still re-measures and
         * redraws (a paragraph grows as it is typed); only the evaluation
         * waits for F9. */
        const delay = this.prefs ? this.prefs.delay : 250;
        this.timer = Timer.After(delay, () => {
            this.timer = null;
            if (this.autoCalc !== false)
                this.recalculate();
            else
                this.relayout();
        });
    }

    relayout() {
        this.fitSheetGeometry();
        this.renderPageView();
        this.updateSelectionInfo();
        this.updateStatus();
    }

    snapshot() {
        return this.file.document ? this.file.document.toJSON() : "";
    }

    restoreDocument(text) {
        this.file.document = Document.parse(text);
        PaperWatch.reset(this);
        this.rebuild();
        this.recalculate();
        this.file.dirty = true;
    }

    restore(text) {
        this.history.restore(text);
    }

    commit(text) {
        if (!this.history.commit(text, this.file.readOnly))
            return false;
        this.updateUndo();
        this.schedulePages();
        return true;
    }

    /* Whatever changed since the last step becomes a step of its own, so the
     * action about to be recorded or undone starts from the document as it
     * is.  Called before every step and before Undo/Redo. */
    flushEdits() {
        if (this.file.document && this.history)
            this.history.flush("Edit the paper");
    }

    undoStep() {
        this.flushEdits();
        if (this.history.undoStep())
            this.file.dirty = true;
    }

    redoStep() {
        this.flushEdits();
        if (this.history.redoStep())
            this.file.dirty = true;
    }

    /* ------------------------------------------------------------- regions */

    /* Region operations live in PaperRegions.js. */
    addRegion(type) {
        return PaperRegions.addRegion(this, type);
    }
    addNewPage() {
        return PaperRegions.addNewPage(this);
    }
    removePage(page) {
        return PaperRegions.removePage(this, page);
    }
    insertPage(page, where) {
        return PaperRegions.insertPage(this, page, where);
    }
    duplicatePage(page) {
        return PaperRegions.duplicatePage(this, page);
    }
    movePage(page, direction) {
        return PaperRegions.movePage(this, page, direction);
    }
    insertToc() {
        return PaperRegions.insertToc(this);
    }
    MnuInsertToc_Click() {
        return PaperRegions.MnuInsertToc_Click(this);
    }
    copyRegion(view) {
        return PaperRegions.copyRegion(this, view);
    }
    copyRegionImage(region) {
        return PaperRegions.copyRegionImage(this, region);
    }
    pickRegion(view, active) {
        return PaperRegions.pickRegion(this, view, active);
    }
    pickedCount() {
        return PaperRegions.pickedCount(this);
    }
    updatePickButton() {
        return PaperRegions.updatePickButton(this);
    }
    copyPage() {
        return PaperRegions.copyPage(this);
    }
    currentPageNumber() {
        return PaperRegions.currentPageNumber(this);
    }
    pageAtTop() {
        return PaperRegions.pageAtTop(this);
    }
    pasteRegion() {
        return PaperRegions.pasteRegion(this);
    }
    pastePoint() {
        return PaperRegions.pastePoint(this);
    }
    pasteImage(bytes) {
        return PaperRegions.pasteImage(this, bytes);
    }
    looksLikeTable(text) {
        return PaperRegions.looksLikeTable(this, text);
    }
    pasteTextPayload(text) {
        return PaperRegions.pasteTextPayload(this, text);
    }
    duplicateRegion(view) {
        return PaperRegions.duplicateRegion(this, view);
    }

    removeRegion(view) {
        return PaperRegions.removeRegion(this, view);
    }
    open(path) {
        return PaperFiles.open(this, path);
    }
    setReadOnly(on, path) {
        return PaperFiles.setReadOnly(this, on, path);
    }
    showReadOnlyBar(on) {
        return PaperFiles.showReadOnlyBar(this, on);
    }
    BtnEditExample_Click() {
        return PaperFiles.BtnEditExample_Click(this);
    }
    editExampleCopy() {
        return PaperFiles.editExampleCopy(this);
    }
    canEdit() {
        return PaperFiles.canEdit(this);
    }
    warnDropped(dropped) {
        return PaperFiles.warnDropped(this, dropped);
    }
    save(path) {
        return PaperFiles.save(this, path);
    }
    autosave() {
        return PaperFiles.autosave(this);
    }
    forgetRecovery() {
        return PaperFiles.forgetRecovery(this);
    }
    offerUntitledRecovery() {
        return PaperFiles.offerUntitledRecovery(this);
    }
    offerRecovery() {
        return PaperFiles.offerRecovery(this);
    }
    latex(path) {
        return PaperFiles.latex(this, path);
    }
    mathml(path) {
        return PaperFiles.mathml(this, path);
    }
    exportText(path, kind, write) {
        return PaperFiles.exportText(this, path, kind, write);
    }
    pdf(path) {
        return PaperFiles.pdf(this, path);
    }
    png(path, page) {
        return PaperFiles.png(this, path, page);
    }
    openNotation() {
        return PaperFiles.openNotation(this);
    }

    /* A 2D edit is one Undo entry of the sheet.  The action records the
     * region index, not the view object, so a later region add/remove can
     * rebuild the views and the action still lands on the document. */
    recordFormulaEdit(view, before, after) {
        if (before === after)
            return;
        const region = view.data;
        const index = this.file.document.regions.indexOf(region);
        if (index < 0)
            return;
        /* Anything else that changed since the last step is its own step,
         * measured with this formula still at `before`. */
        region.source = before;
        this.flushEdits();
        region.source = after;
        this.history.record("Edit a formula",
                            () => this.applyRegionSource(index, after),
                            () => this.applyRegionSource(index, before));
        this.updateUndo();
    }

    applyRegionSource(index, source) {
        const region = this.file.document.regions[index];
        if (!region || region.type !== "math")
            return;
        let at = this.views.find((v) => v.data === region);
        if (at < 0) {
            this.rebuild();
            at = this.views.find((v) => v.data === region);
        }
        const view = at >= 0 ? this.viewAt(at) : null;
        if (!view)
            return;
        view.applySource(source);
        this.recalculate();
        this.history.sync();
        this.file.dirty = true;
        this.updateUndo();
    }

    /* Text typed in place is one Undo entry per burst of typing (the view
     * groups it).  Like a formula edit, it records the region index and the
     * text's state, so Undo puts the text back into the open editor. */
    recordTextEdit(view, before, after) {
        const region = view.data;
        const index = this.file.document.regions.indexOf(region);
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
        this.history.record("Edit text",
                            () => this.applyTextState(index, after),
                            () => this.applyTextState(index, before));
        this.updateUndo();
    }

    applyTextState(index, state) {
        const region = this.file.document.regions[index];
        if (!region || region.type !== "text")
            return;
        region.source = state.source;
        region.rich = state.rich;
        if (this.session.edit && this.session.edit.index === index &&
            this.session.edit.view.data === region)
            this.session.edit.view.applyState(state);
        this.recalculate();
        this.history.sync();
        this.file.dirty = true;
        this.updateUndo();
    }

    /* The sheet's view follows the window's width, and a narrow window may
     * clamp the divider: both the page and the palette are remeasured. */
    Form_Resize() {
        if (this.file.document)
            this.renderPageView();
        this.fitPalette();
    }

    /* --------------------------------------------------------------- sheet */

    applyPageView() {
        if (!this.file.document)
            return;
        BtnZoomMenu.Text = Math.round((this.pageState.zoom || 1) * 100) + "%";
        Regions.Visible = false;
        PageSurface.Visible = true;
        this.updatePalette();
        this.renderPageView();
        if (!this.session.edit)
            Timer.After(0, () => {
                if (!this.session.edit)
                    PageCanvas.SetFocus();
            });
    }

    /* A paper is a stack of sheets of the document's page size; the document
     * says which sheet each region is on. */
    /* Sheet geometry lives in SheetGeometry.js. */
    sheetPages() {
        return SheetGeometry.sheetPages(this);
    }
    pageSize() {
        return SheetGeometry.pageSize(this);
    }
    pageMargins() {
        return SheetGeometry.pageMargins(this);
    }
    updatePageInfo() {
        return SheetGeometry.updatePageInfo(this);
    }
    sheetZoom() {
        return SheetGeometry.sheetZoom(this);
    }
    sheetSize() {
        return SheetGeometry.sheetSize(this);
    }
    canvasWidth() {
        return SheetGeometry.canvasWidth(this);
    }
    sheetX0() {
        return SheetGeometry.sheetX0(this);
    }
    sheetPageY(page) {
        return SheetGeometry.sheetPageY(this, page);
    }
    regionContent(region) {
        return SheetGeometry.regionContent(this, region);
    }
    snapContext(index) {
        return SheetGeometry.snapContext(this, index);
    }
    nudgeSelected(dx, dy) {
        return SheetGeometry.nudgeSelected(this, dx, dy);
    }
    turnSelected(drz, drx, automatic) {
        return SheetGeometry.turnSelected(this, drz, drx, automatic);
    }
    regionLeastWidth(region, width) {
        return SheetGeometry.regionLeastWidth(this, region, width);
    }
    regionRect(index) {
        return SheetGeometry.regionRect(this, index);
    }
    sheetRect(index) {
        return SheetGeometry.sheetRect(this, index);
    }
    selectionBox(rect) {
        return SheetGeometry.selectionBox(this, rect);
    }
    selectionBands(box) {
        return SheetGeometry.selectionBands(this, box);
    }

    /* Drawing and scrolling the sheet live in SheetView.js. */
    renderPageView() {
        return SheetView.renderPageView(this);
    }
    PageCanvas_Draw(p, width, height) {
        return SheetView.PageCanvas_Draw(this, p, width, height);
    }
    sheetShown(pages) {
        return SheetView.sheetShown(this, pages);
    }
    planeDefer(key, request) {
        return this.runner.planeDefer(key, request);
    }
    scrolling() {
        return SheetView.scrolling(this);
    }
    Scroll_Scroll(x, y) {
        return SheetView.Scroll_Scroll(this, x, y);
    }
    drawMarginGuides(p, zoom) {
        return SheetView.drawMarginGuides(this, p, zoom);
    }
    pageHit(x, y) {
        return SheetView.pageHit(this, x, y);
    }
    guideAt(x, y) {
        return SheetGeometry.guideAt(this, x, y);
    }
    openGuideDialog(index) {
        return PaperMenus.openGuideDialog(this, index);
    }
    /* The math palette lives in PaperPalette.js. */
    buildPalette() {
        return PaperPalette.buildPalette(this);
    }
    buildWatch() {
        return PaperWatch.build(this);
    }
    updateWatch() {
        return PaperWatch.update(this);
    }
    filterPalette(text) {
        return PaperPalette.filterPalette(this, text);
    }
    paletteWidth() {
        return PaperPalette.paletteWidth(this);
    }
    fitPalette(width) {
        return PaperPalette.fitPalette(this, width);
    }
    measurePalette() {
        return PaperPalette.measurePalette(this);
    }
    watchPalette() {
        return PaperPalette.watchPalette(this);
    }
    paletteInsert(insert) {
        return PaperPalette.paletteInsert(this, insert);
    }
    newMathWith(template) {
        return PaperPalette.newMathWith(this, template);
    }
    updatePalette() {
        return PaperPalette.updatePalette(this);
    }
    buildFramePanel() {
        return PaperProperties.build(this);
    }
    updateFramePanel() {
        return PaperProperties.update(this);
    }
    applyFrameField(field) {
        return PaperProperties.applyField(this, field);
    }
    applyFramePage() {
        return PaperProperties.applyPage(this);
    }
    applyFrameInset(side) {
        return PaperProperties.applyInset(this, side);
    }
    applyFrameAutoHeight() {
        return PaperProperties.applyAutoHeight(this);
    }
    applyFrameValign() {
        return PaperProperties.applyValign(this);
    }
    applyFrameRepeat() {
        return PaperProperties.applyRepeat(this);
    }
    applyFrameRepeatUntil() {
        return PaperProperties.applyRepeatUntil(this);
    }

    /* The format bar lives in PaperFormat.js. */
    FmtStyle_Select() {
        return PaperFormat.FmtStyle_Select(this);
    }
    FmtBold_Click() {
        return PaperFormat.FmtBold_Click(this);
    }
    FmtItalic_Click() {
        return PaperFormat.FmtItalic_Click(this);
    }
    FmtUnderline_Click() {
        return PaperFormat.FmtUnderline_Click(this);
    }
    FmtStrike_Click() {
        return PaperFormat.FmtStrike_Click(this);
    }
    FmtSuperscript_Click() {
        return PaperFormat.FmtSuperscript_Click(this);
    }
    FmtSubscript_Click() {
        return PaperFormat.FmtSubscript_Click(this);
    }
    FmtList_Click() {
        return PaperFormat.FmtList_Click(this);
    }
    FmtNumbers_Click() {
        return PaperFormat.FmtNumbers_Click(this);
    }
    FmtMath_Click() {
        return PaperFormat.FmtMath_Click(this);
    }
    FmtAlignLeft_Click() {
        return PaperFormat.FmtAlignLeft_Click(this);
    }
    FmtAlignCenter_Click() {
        return PaperFormat.FmtAlignCenter_Click(this);
    }
    FmtAlignRight_Click() {
        return PaperFormat.FmtAlignRight_Click(this);
    }
    FmtAlignJustify_Click() {
        return PaperFormat.FmtAlignJustify_Click(this);
    }
    FmtRegionStyle_Select() {
        return PaperFormat.FmtRegionStyle_Select(this);
    }
    FmtRegionLeft_Click() {
        return PaperFormat.FmtRegionLeft_Click(this);
    }
    FmtRegionCenter_Click() {
        return PaperFormat.FmtRegionCenter_Click(this);
    }
    FmtRegionRight_Click() {
        return PaperFormat.FmtRegionRight_Click(this);
    }
    FmtRegionTop_Click() {
        return PaperFormat.FmtRegionTop_Click(this);
    }
    FmtRegionMiddle_Click() {
        return PaperFormat.FmtRegionMiddle_Click(this);
    }
    FmtRegionBottom_Click() {
        return PaperFormat.FmtRegionBottom_Click(this);
    }
    FmtRegionDistributeH_Click() {
        return PaperFormat.FmtRegionDistributeH_Click(this);
    }
    FmtRegionDistributeV_Click() {
        return PaperFormat.FmtRegionDistributeV_Click(this);
    }
    FmtLink_Click() {
        return PaperFormat.FmtLink_Click(this);
    }
    FmtColor_Change() {
        return PaperFormat.FmtColor_Change(this);
    }
    FmtHighlight_Change() {
        return PaperFormat.FmtHighlight_Change(this);
    }
    alignFromBar(align) {
        return PaperFormat.alignFromBar(this, align);
    }
    FmtResult_Select() {
        return PaperFormat.FmtResult_Select(this);
    }
    sheetPoint(x, y) {
        return SheetGeometry.sheetPoint(this, x, y);
    }
    deleteSelected() {
        return SheetGeometry.deleteSelected(this);
    }
    sheetResizable(region) {
        return SheetGeometry.sheetResizable(this, region);
    }
    sheetHandleAt(x, y) {
        return SheetGeometry.sheetHandleAt(this, x, y);
    }
    sheetHandle(x, y) {
        return SheetGeometry.sheetHandle(this, x, y);
    }
    cropHandleAt(crop, x, y) {
        return SheetGeometry.cropHandleAt(this, crop, x, y);
    }
    applyCrop() {
        return SheetGeometry.applyCrop(this);
    }

    /* The sheet input handlers live in SheetInput.js. */
    PageCanvas_MouseDown(x, y, button, ctrl, shift) {
        return SheetInput.PageCanvas_MouseDown(this, x, y, button, ctrl, shift);
    }
    PageCanvas_DblClick(x, y, button, ctrl, shift) {
        return SheetInput.PageCanvas_DblClick(this, x, y, button, ctrl, shift);
    }
    PageCanvas_MouseEnter(x, y) {
        return SheetInput.PageCanvas_MouseEnter(this, x, y);
    }
    PageCanvas_MouseMove(x, y, button, ctrl, shift) {
        return SheetInput.PageCanvas_MouseMove(this, x, y, button, ctrl, shift);
    }
    updateSheetCursor(x, y) {
        return SheetInput.updateSheetCursor(this, x, y);
    }
    linkHint(target) {
        return SheetInput.linkHint(this, target);
    }
    PageCanvas_MouseCancel(x, y) {
        return SheetInput.PageCanvas_MouseCancel(this, x, y);
    }
    PageCanvas_MouseUp(x, y, button, ctrl, shift) {
        return SheetInput.PageCanvas_MouseUp(this, x, y, button, ctrl, shift);
    }
    insertText(key) {
        return SheetInput.insertText(this, key);
    }
    PageCanvas_KeyPress(key, ctrl, shift, alt) {
        return SheetInput.PageCanvas_KeyPress(this, key, ctrl, shift, alt);
    }
    setPageZoom(value) {
        this.pageState.zoom = Math.max(0.5, Math.min(3, Math.round(value * 100) / 100));
        BtnZoomMenu.Text = Math.round(this.pageState.zoom * 100) + "%";
        this.syncZoomMenu();
        if (this.pageState.zoomTimer)
            this.pageState.zoomTimer.Stop();
        this.pageState.zoomTimer = Timer.After(250, () => {
            this.pageState.zoomTimer = null;
            PageCanvas.Redraw();
            this.warmSheet();
        });
        this.renderPageView();
    }

    BtnZoomIn_Click()  { this.setPageZoom(this.pageState.zoom + 0.1); }
    BtnZoomOut_Click() { this.setPageZoom(this.pageState.zoom - 0.1); }

    BtnSidebar_Click() { this.setSidebar(!this.sidebarVisible); }

    setSidebar(on) {
        const visible = on !== false;
        const was = this.sidebarVisible;
        /* **The divider's width is the person's**, not a constant: hiding the
         * sidebar keeps the width it was dragged to, and showing it again
         * puts it back.  Switching tabs while it is open (`showSideTab`)
         * leaves the position alone. */
        if (was && !visible)
            this.rememberSidebarWidth();
        this.sidebarVisible = visible;
        SideTabs.Visible = visible;
        if (visible && !was)
            Workspace.Position = this.sidebarWidth;
        else if (!visible)
            Workspace.Position = 0;
        this.MnuViewSidebar.Value = visible;
        BtnSidebar.Tooltip = visible ? Locale.Text("Hide the sidebar")
                                     : Locale.Text("Show the sidebar");
        if (visible && SideTabs.Current === 1)
            this.refreshPages();
        if (visible && SideTabs.Current === 2)
            this.updateFramePanel();
        if (visible && SideTabs.Current === 3)
            this.updateWatch();
        this.fitPalette();
    }

    /* What the divider was left at: `Split.Position` reads back where the
     * person dragged it, and the choice is remembered with the rest. */
    rememberSidebarWidth() {
        /* The person's window, not a `--check`, a capture or a test's
         * `--no-sidebar`: those have no choice to remember. */
        if (!this.sidebarVisible || this.launch.captureDirectory || this.launch.mathmlPath ||
            this.launch.pdfPath || this.launch.checkFlag || this.launch.checkWelcomeFlag ||
            this.launch.checkPagesFlag || this.launch.checkSplitFlag)
            return;
        const width = Math.round(Workspace.Position);
        if (width > 0 && width !== this.sidebarWidth) {
            this.sidebarWidth = width;
            this.savePreference("sidebarWidth", width);
        }
        this.fitPalette(width);
    }

    /* A key typed on blank paper starts a region at the crosshair, the way
     * Mathcad does; the rest of the formula goes to the editor. */
    /* The in-place editor lives in SheetEditor.js. */
    createAtCursor(text, textRegion) {
        return SheetEditor.createAtCursor(this, text, textRegion);
    }
    mathToText(index) {
        return SheetEditor.mathToText(this, index);
    }
    commitSheetEdit() {
        return SheetEditor.commitSheetEdit(this);
    }
    openTocSettings(index) {
        return SheetEditor.openTocSettings(this, index);
    }
    updateToc(index) {
        return SheetEditor.updateToc(this, index);
    }
    startSheetEdit(index, atEnd, point, caretOffset) {
        return SheetEditor.startSheetEdit(this, index, atEnd, point,
                                          caretOffset);
    }
    placeSheetEditor() {
        return SheetEditor.placeSheetEditor(this);
    }
    placeEditRing() {
        return SheetEditor.placeEditRing(this);
    }
    drawEditFrame(p, area) {
        return SheetEditor.drawEditFrame(this, p, area);
    }

    drawEditRing(p, bar) {
        return SheetEditor.drawEditRing(this, p, bar);
    }
    placeNewRegion(region) {
        return SheetEditor.placeNewRegion(this, region);
    }
    fitSheetGeometry() {
        return SheetEditor.fitSheetGeometry(this);
    }
    finishSheetEdit(quiet) {
        return SheetEditor.finishSheetEdit(this, quiet);
    }

    regionLabel(region) {
        if (!region)
            return Locale.Text("Region");
        if (region.type === "text" && region.toc === true)
            return Locale.Text("Table of contents");
        return Locale.Text(PaperForm.regionLabels.get(region.type) || "Region");
    }

    /* A name the paper defines twice: the later definition is the one that
     * replaces the first, as Mathcad flags a redefinition. */
    refreshRedefinitions() {
        this.redefinitions = new Map();
        if (!this.file.document)
            return;
        for (const item of Engine.redefinitions(this.file.document)) {
            this.redefinitions.set(item.region,
                Locale.Text("{0} is already defined in region {1}; this definition replaces it",
                            item.name, item.first.index + 1));
        }
    }

    /* The last definition of a name, and what it is worth: the hover of a
     * formula and Ctrl+click on a name both ask here. */
    definitionRegion(name) {
        if (!this.file.document || !name)
            return null;
        const key = Engine.baseName(name);
        let found = null;
        /* a table's columns are defined where the table is */
        for (const definer of Engine.definers(this.file.document)) {
            let definition = null;
            try {
                definition = Engine.definition(String(definer.source || ""));
            } catch (error) {
                continue;
            }
            const region = definer.owner || definer;
            if (definition && Engine.baseName(definition.name) === key)
                found = { region: region, index: this.file.document.regions.indexOf(region),
                          definition: definition };
        }
        return found;
    }

    definitionOf(name) {
        const found = this.definitionRegion(name);
        if (!found)
            return "";
        const fn = found.definition.name.indexOf("(") > 0;
        const value = found.region.error
                    ? "⚠ " + found.region.error
                    : fn ? found.definition.rhs
                    : (found.region.result || found.definition.rhs);
        return Locale.Text("{0} · region {1}",
                           found.definition.name + (fn ? " := " : " = ") +
                           value, found.index + 1);
    }

    goToDefinition(name) {
        const found = this.definitionRegion(name);
        if (!found)
            return;
        if (this.session.edit && !this.finishSheetEdit())
            return;
        this.pageSelection = found.index;
        this.updateSelectionInfo();
        this.renderPageView();
        this.revealRegion(found.index);
        this.Status.Text = Locale.Text("{0} is defined in region {1}",
                                       name, found.index + 1);
    }

    updateSelectionInfo() {
        if (!this.file.document)
            return;
        this.updatePickButton();
        this.updatePalette();
        this.updateFramePanel();
        this.updateSelectionCommands();
        this.updateStatus();
    }

    /* The link under a point of the sheet, for Ctrl+click: the text region
     * there, laid out as the page lays it out, and the link whose range holds
     * the offset under the point. */
    linkAtSheetPoint(x, y) {
        if (!this.file.document)
            return null;
        const hit = this.pageHit(x, y);
        if (!hit)
            return null;
        const region = this.file.document.regions[hit.index];
        if (!region || region.type !== "text")
            return null;
        const geometry = Document.geometryOf(region);
        const point = geometry ? this.sheetPoint(x, y) : null;
        if (!geometry || !point || point.page !== geometry.page)
            return null;
        const model = Rich.parse(region.source || "", region.rich === true);
        if (!model.links || !model.links.length)
            return null;
        const layout = Pdf.textLayout(region, geometry.width,
                                      this.file.document.textStyles, model,
                                      null, this.file.document.mathStyles);
        const zoom = this.sheetZoom();
        const offset = PdfText.textScreenIndexAt(
            layout, (point.x - geometry.x) * zoom,
            (point.y - geometry.y) * zoom, zoom);
        for (let i = 0; i < model.links.length; i++) {
            const link = model.links[i];
            if (link.start <= offset && offset < link.end)
                return link.target;
        }
        return null;
    }

    /* A link's target: a web or mail address opens outside, `#tag` goes to
     * the tagged region (or a heading or the title), and `#page:3` to a
     * page.  The same targets the PDF annotation carries. */
    followLink(target) {
        if (!this.file.document)
            return false;
        const text = String(target === undefined || target === null
                            ? "" : target).trim();
        if (!text)
            return false;
        if (text[0] === "#") {
            if (text.slice(0, 6) === "#page:") {
                const page = Number(text.slice(6));
                if (page >= 1) {
                    this.goToPage(page);
                    this.Status.Text = Locale.Text("Page {0}", Math.floor(page));
                    return true;
                }
            }
            const tag = Document.tagValue(text.slice(1));
            const tagged = Document.taggedRegions(this.file.document, tag);
            if (tagged.length) {
                if (this.session.edit && !this.finishSheetEdit())
                    return true;
                this.pageSelection = tagged[0];
                this.updateSelectionInfo();
                this.renderPageView();
                this.revealRegion(tagged[0]);
                this.Status.Text = Locale.Text("Region {0} · #{1}",
                                               tagged[0] + 1, tag);
                return true;
            }
            const anchors = Pdf.outlineOf(this.file.document).anchors;
            const name = text.slice(1);
            if (Dictionary.Has(anchors, name)) {
                const anchor = anchors[name];
                if (this.session.edit && !this.finishSheetEdit())
                    return true;
                this.pageSelection = -1;
                for (let i = 0; i < this.file.document.regions.length; i++) {
                    const geometry = Document.geometryOf(this.file.document.regions[i]);
                    if (geometry && geometry.page === anchor.page &&
                        Math.abs(geometry.x - anchor.x) < 0.01 &&
                        Math.abs(geometry.y - anchor.y) < 0.01) {
                        this.pageSelection = i;
                        break;
                    }
                }
                this.updateSelectionInfo();
                this.renderPageView();
                this.revealPoint(anchor.page, anchor.y);
                this.Status.Text = Locale.Text("{0} · {1}",
                                               anchor.label, text);
                return true;
            }
            this.Status.Text = Locale.Text("There is no region tagged {0}.", text);
            return false;
        }
        const paper = Document.paperLink(text);
        if (paper)
            return this.followPaperLink(paper);
        if (!new Regex(/^[A-Za-z][A-Za-z0-9+.-]*:/).IsMatch(text) &&
            new Regex(/\.mpaper(?:#.*)?$/i).IsMatch(text)) {
            this.Status.Text = Locale.Text("Not a paper link: {0}", text);
            return false;
        }
        if (Pdf.externalLink(text)) {
            Desktop.OpenUri(text);
            this.Status.Text = Locale.Text("Opening {0}", text);
            return true;
        }
        this.Status.Text = Locale.Text("Not a web address: {0}", text);
        return false;
    }

    /* A link to another paper is relative to the open paper's folder.  The
     * target opens read-only when it is a shipped example, and a fragment
     * (`#page:2`, a tag or a heading slug) lands on the same place an
     * internal link would. */
    followPaperLink(link) {
        if (!this.file.path) {
            this.Status.Text = Locale.Text("Save this paper first to follow a link to another paper");
            return false;
        }
        const path = Path.Join(Path.Parent(this.file.path), link.path);
        if (!File.Exists(path)) {
            this.Status.Text = Locale.Text("There is no paper {0} beside this one.",
                                           link.path);
            return false;
        }
        const land = () => {
            if (this.file.path !== path || !this.file.document)
                return;
            if (link.page >= 1) {
                this.goToPage(link.page);
                this.Status.Text = Locale.Text("{0} · page {1}",
                                               Path.Name(path), link.page);
                return;
            }
            if (!link.fragment) {
                this.goToPage(1);
                this.Status.Text = Locale.Text("Opened {0}", Path.Name(path));
                return;
            }
            const name = link.fragment.slice(1);
            const tag = Document.tagValue(name);
            const tagged = Document.taggedRegions(this.file.document, tag);
            if (tagged.length) {
                this.pageSelection = tagged[0];
                this.updateSelectionInfo();
                this.renderPageView();
                this.revealRegion(tagged[0]);
                this.Status.Text = Locale.Text("Region {0} · #{1}",
                                               tagged[0] + 1, tag);
                return;
            }
            const anchors = Pdf.outlineOf(this.file.document).anchors;
            if (Dictionary.Has(anchors, name)) {
                const anchor = anchors[name];
                this.pageSelection = -1;
                for (let i = 0; i < this.file.document.regions.length; i++) {
                    const geometry = Document.geometryOf(this.file.document.regions[i]);
                    if (geometry && geometry.page === anchor.page &&
                        Math.abs(geometry.x - anchor.x) < 0.01 &&
                        Math.abs(geometry.y - anchor.y) < 0.01) {
                        this.pageSelection = i;
                        break;
                    }
                }
                this.updateSelectionInfo();
                this.renderPageView();
                this.revealPoint(anchor.page, anchor.y);
                this.Status.Text = Locale.Text("{0} · {1}", anchor.label, link.fragment);
                return;
            }
            this.Status.Text = Locale.Text("{0} has no region tagged {1}.",
                                           Path.Name(path), link.fragment);
        };
        this.whenSaved(() => {
            if (!this.open(path))
                return;
            /* the sheet's canvas takes the target's page count before a
             * fragment scrolls it; the pass that follows redraws the page
             * view and would put the scroll back at the top, so land again
             * once the target is calculated */
            this.renderPageView();
            land();
            this.whenCalculated(() => {
                if (this.file.path !== path)
                    return;
                this.renderPageView();
                land();
            });
        });
        return true;
    }

    /* Format > Equation: the Math Styles of Chapter 4.  A name or number
     * under the editing lines takes the style chosen in the dialog; with
     * nothing selected the dialog edits the document's own styles. */
    /* The Format menu lives in PaperFormat.js. */
    MnuFormatEquation_Click() {
        return PaperFormat.MnuFormatEquation_Click(this);
    }
    MnuFormatBold_Click() {
        return PaperFormat.MnuFormatBold_Click(this);
    }
    MnuFormatItalic_Click() {
        return PaperFormat.MnuFormatItalic_Click(this);
    }
    MnuFormatUnderline_Click() {
        return PaperFormat.MnuFormatUnderline_Click(this);
    }
    MnuFormatStrike_Click() {
        return PaperFormat.MnuFormatStrike_Click(this);
    }
    MnuFormatSuperscript_Click() {
        return PaperFormat.MnuFormatSuperscript_Click(this);
    }
    MnuFormatSubscript_Click() {
        return PaperFormat.MnuFormatSubscript_Click(this);
    }
    MnuFormatList_Click() {
        return PaperFormat.MnuFormatList_Click(this);
    }
    MnuFormatNumbers_Click() {
        return PaperFormat.MnuFormatNumbers_Click(this);
    }
    textFormatLabel(kind) {
        return PaperFormat.textFormatLabel(this, kind);
    }
    textFormat(kind) {
        return PaperFormat.textFormat(this, kind);
    }
    textColor(kind, value) {
        return PaperFormat.textColor(this, kind, value);
    }
    openLinkDialog() {
        return PaperFormat.openLinkDialog(this);
    }
    openInlineMathDialog() {
        return PaperFormat.openInlineMathDialog(this);
    }
    closeInlineMath(accept, refocus) {
        return PaperFormat.closeInlineMath(this, accept, refocus);
    }
    openTagDialog(index) {
        return PaperFormat.openTagDialog(this, index);
    }
    MnuFormatMath_Click() {
        return PaperFormat.MnuFormatMath_Click(this);
    }
    colorBar(kind, value) {
        return PaperFormat.colorBar(this, kind, value);
    }
    colorAtSelection(kind) {
        return PaperFormat.colorAtSelection(this, kind);
    }
    MnuFormatColor_Click() {
        return PaperFormat.MnuFormatColor_Click(this);
    }
    MnuFormatHighlight_Click() {
        return PaperFormat.MnuFormatHighlight_Click(this);
    }
    MnuFormatNoColor_Click() {
        return PaperFormat.MnuFormatNoColor_Click(this);
    }
    MnuFormatNoHighlight_Click() {
        return PaperFormat.MnuFormatNoHighlight_Click(this);
    }
    MnuFormatLink_Click() {
        return PaperFormat.MnuFormatLink_Click(this);
    }
    MnuFormatUnlink_Click() {
        return PaperFormat.MnuFormatUnlink_Click(this);
    }
    MnuFormatTag_Click() {
        return PaperFormat.MnuFormatTag_Click(this);
    }
    MnuFormatText_Click() {
        return PaperFormat.MnuFormatText_Click(this);
    }
    MnuSpellCheck_Click(on) {
        return PaperSpelling.MnuSpellCheck_Click(this, on);
    }
    MnuSpellLanguage_Click(index) {
        return PaperSpelling.MnuSpellLanguage_Click(this, index);
    }
    MnuSpellReview_Click() {
        return PaperSpelling.MnuSpellReview_Click(this);
    }
    MnuFormatFrame_Click() {
        return PaperFormat.MnuFormatFrame_Click(this);
    }
    MnuFormatCopyFormat_Click() {
        return PaperFormat.copyRegionFormat(this);
    }
    MnuFormatPasteFormat_Click() {
        return PaperFormat.applyRegionFormat(this);
    }
    copyRegionFormat() {
        return PaperFormat.copyRegionFormat(this);
    }
    applyRegionFormat() {
        return PaperFormat.applyRegionFormat(this);
    }
    MnuFormatPlot_Click() {
        return PaperFormat.MnuFormatPlot_Click(this);
    }
    refreshRegion(region) {
        return PaperFormat.refreshRegion(this, region);
    }
    MnuFormatResult_Click() {
        return PaperFormat.MnuFormatResult_Click(this);
    }
    resultFormatChanged(region) {
        return PaperFormat.resultFormatChanged(this, region);
    }
    revealPoint(page, y) {
        const zoom = this.sheetZoom();
        const at = this.sheetPageY(page) + (y || 0) * zoom;
        Scroll.ScrollY = Math.max(0, at - 80);
    }

    revealRegion(index) {
        if (!this.file.document)
            return;
        const geometry = Document.geometryOf(this.file.document.regions[index]);
        if (!geometry)
            return;
        this.revealPoint(geometry.page, geometry.y);
    }

    /* The menu bar and its commands live in PaperMenus.js. */
    MnuFileNew_Click() {
        return PaperMenus.MnuFileNew_Click(this);
    }
    MnuFileOpen_Click() {
        return PaperMenus.MnuFileOpen_Click(this);
    }
    MnuFileSave_Click() {
        return PaperMenus.MnuFileSave_Click(this);
    }
    MnuFileProperties_Click() {
        return PaperMenus.MnuFileProperties_Click(this);
    }
    BtnDocProperties_Click() {
        return PaperMenus.BtnDocProperties_Click(this);
    }
    openDocumentProperties() {
        return PaperMenus.openDocumentProperties(this);
    }
    MnuFileSaveAs_Click() {
        return PaperMenus.MnuFileSaveAs_Click(this);
    }
    MnuFilePdf_Click() {
        return PaperMenus.MnuFilePdf_Click(this);
    }
    saveAs() {
        return PaperMenus.saveAs(this);
    }
    MnuFilePrint_Click() {
        return PaperMenus.MnuFilePrint_Click(this);
    }
    PrintArea_Paginate(width, height) {
        return PaperMenus.PrintArea_Paginate(this, width, height);
    }
    PrintArea_DrawPage(p, page, width, height) {
        return PaperMenus.PrintArea_DrawPage(this, p, page, width, height);
    }
    MnuFileQuit_Click() {
        return PaperMenus.MnuFileQuit_Click(this);
    }
    MnuEditUndo_Click() {
        return PaperMenus.MnuEditUndo_Click(this);
    }
    MnuEditRedo_Click() {
        return PaperMenus.MnuEditRedo_Click(this);
    }
    MnuEditCopy_Click() {
        return PaperMenus.MnuEditCopy_Click(this);
    }
    MnuEditPaste_Click() {
        return PaperMenus.MnuEditPaste_Click(this);
    }
    MnuEditDelete_Click() {
        return PaperMenus.MnuEditDelete_Click(this);
    }
    MnuViewZoomIn_Click() {
        return PaperMenus.MnuViewZoomIn_Click(this);
    }
    MnuViewZoomOut_Click() {
        return PaperMenus.MnuViewZoomOut_Click(this);
    }
    MnuViewZoomReset_Click() {
        return PaperMenus.MnuViewZoomReset_Click(this);
    }
    MnuViewGrid_Click(on) {
        return PaperMenus.MnuViewGrid_Click(this, on);
    }
    MnuViewMargins_Click(on) {
        return PaperMenus.MnuViewMargins_Click(this, on);
    }
    MnuViewGuidesShow_Click(on) {
        return PaperMenus.MnuViewGuidesShow_Click(this, on);
    }
    MnuViewBaseline_Click(on) {
        return PaperMenus.MnuViewBaseline_Click(this, on);
    }
    MnuViewGuideSettings_Click() {
        return PaperMenus.MnuViewGuideSettings_Click(this);
    }
    MnuViewGuideX_Click() {
        return PaperMenus.MnuViewGuideX_Click(this);
    }
    MnuViewGuideY_Click() {
        return PaperMenus.MnuViewGuideY_Click(this);
    }
    MnuViewGuideClear_Click() {
        return PaperMenus.MnuViewGuideClear_Click(this);
    }
    MnuViewSnapMargins_Click(on) {
        return PaperMenus.MnuViewSnapMargins_Click(this, on);
    }
    MnuViewSnapObjects_Click(on) {
        return PaperMenus.MnuViewSnapObjects_Click(this, on);
    }
    MnuViewSnapGrid_Click(on) {
        return PaperMenus.MnuViewSnapGrid_Click(this, on);
    }
    MnuViewSnapGuides_Click(on) {
        return PaperMenus.MnuViewSnapGuides_Click(this, on);
    }
    MnuInsertMath_Click() {
        return PaperMenus.MnuInsertMath_Click(this);
    }
    MnuInsertText_Click() {
        return PaperMenus.MnuInsertText_Click(this);
    }
    MnuInsertPlot_Click() {
        return PaperMenus.MnuInsertPlot_Click(this);
    }
    MnuInsertPlot3d_Click() {
        return PaperMenus.MnuInsertPlot3d_Click(this);
    }
    MnuInsertTable_Click() {
        return PaperMenus.MnuInsertTable_Click(this);
    }
    MnuInsertImage_Click() {
        return PaperMenus.MnuInsertImage_Click(this);
    }
    PageCanvas_FileDrop(paths, x, y) {
        return PaperMenus.PageCanvas_FileDrop(this, paths, x, y);
    }
    dropPoint() {
        return PaperMenus.dropPoint(this);
    }
    dropFiles(paths, point) {
        return PaperMenus.dropFiles(this, paths, point);
    }
    importFile(path, point) {
        return PaperMenus.importFile(this, path, point);
    }
    importText(text, point) {
        return PaperMenus.importText(this, text, point);
    }
    insertImage(path, point) {
        return PaperMenus.insertImage(this, path, point);
    }
    insertImageBytes(bytes, alt, point, label, settings) {
        return PaperMenus.insertImageBytes(this, bytes, alt, point, label, settings);
    }
    MnuInsertMatrixFormula_Click() {
        return PaperMenus.MnuInsertMatrixFormula_Click(this);
    }
    MnuInsertSolve_Click() {
        return PaperMenus.MnuInsertSolve_Click(this);
    }
    MnuInsertOde_Click() {
        return PaperMenus.MnuInsertOde_Click(this);
    }
    MnuInsertPage_Click() {
        return PaperMenus.MnuInsertPage_Click(this);
    }
    MnuInsertSeparator_Click() {
        return PaperMenus.MnuInsertSeparator_Click(this);
    }
    MnuInsertControl_Click() {
        return PaperMenus.MnuInsertControl_Click(this);
    }
    MnuInsertSnippet_Click() {
        return PaperMenus.MnuInsertSnippet_Click(this);
    }
    MnuRegionSaveSnippet_Click() {
        return PaperMenus.MnuRegionSaveSnippet_Click(this);
    }
    regionLocked(region) {
        return !!(region && region.locked === true);
    }
    newMathData(data) {
        if (data && data.type === "math" && !data.format && this.prefs &&
            this.prefs.resultFormat)
            data.format = ResultFormat.of(this.prefs.resultFormat);
        return data;
    }
    refuseLocked(region) {
        if (!this.regionLocked(region))
            return false;
        this.Status.Text = Locale.Text("This region is protected; right-click it and choose Unprotect region");
        return true;
    }
    loadPreferences() {
        return PaperMenus.loadPreferences(this);
    }
    savePreference(key, value) {
        return PaperMenus.savePreference(this, key, value);
    }
    buildMenus() {
        return PaperMenus.buildMenus(this);
    }
    showRecent() {
        return PaperMenus.showRecent(this);
    }
    buildExamples() {
        return PaperMenus.buildExamples(this);
    }
    rememberRecent(path) {
        return PaperMenus.rememberRecent(this, path);
    }
    MnuFileRecent_Click(index) {
        return PaperMenus.MnuFileRecent_Click(this, index);
    }
    WelcomeRecent_Select() {
        return PaperMenus.WelcomeRecent_Select(this);
    }
    openRecent(index) {
        return PaperMenus.openRecent(this, index);
    }
    buildTemplates() {
        return PaperMenus.buildTemplates(this);
    }
    MnuFileTemplates_Click(index) {
        return PaperMenus.MnuFileTemplates_Click(this, index);
    }
    MnuFileExamples_Click(index) {
        return PaperMenus.MnuFileExamples_Click(this, index);
    }
    syncZoomMenu() {
        return PaperMenus.syncZoomMenu(this);
    }
    whenSaved(then) {
        return PaperMenus.whenSaved(this, then);
    }
    saveThen(then) {
        return PaperMenus.saveThen(this, then);
    }
    MnuFileClose_Click() {
        return PaperMenus.MnuFileClose_Click(this);
    }
    selectedView() {
        return PaperMenus.selectedView(this);
    }
    MnuEditCut_Click() {
        return PaperMenus.MnuEditCut_Click(this);
    }
    MnuEditCopyRegion_Click() {
        return PaperMenus.MnuEditCopyRegion_Click(this);
    }
    MnuEditCopyImage_Click() {
        return PaperMenus.MnuEditCopyImage_Click(this);
    }
    MnuEditDuplicate_Click() {
        return PaperMenus.MnuEditDuplicate_Click(this);
    }
    MnuEditPreferences_Click() {
        return PaperMenus.MnuEditPreferences_Click(this);
    }
    MnuEditFind_Click() {
        return PaperMenus.MnuEditFind_Click(this);
    }
    BtnFind_Click() {
        return PaperMenus.BtnFind_Click(this);
    }
    MnuEditFindNext_Click() {
        return PaperMenus.MnuEditFindNext_Click(this);
    }
    openFind() {
        return PaperMenus.openFind(this);
    }
    findOptions() {
        return PaperMenus.findOptions(this);
    }
    findMatches(query) {
        return PaperMenus.findMatches(this, query);
    }
    findNext(direction) {
        return PaperMenus.findNext(this, direction);
    }
    replaceCurrent() {
        return PaperMenus.replaceCurrent(this);
    }
    replaceAll() {
        return PaperMenus.replaceAll(this);
    }
    MnuViewToolbar_Click(on) {
        return PaperMenus.MnuViewToolbar_Click(this, on);
    }
    MnuViewFormatBar_Click(on) {
        return PaperMenus.MnuViewFormatBar_Click(this, on);
    }
    MnuViewStatus_Click(on) {
        return PaperMenus.MnuViewStatus_Click(this, on);
    }
    MnuViewSidebar_Click(on) {
        return PaperMenus.MnuViewSidebar_Click(this, on);
    }
    MnuViewPalette_Click() {
        return PaperMenus.MnuViewPalette_Click(this);
    }
    showSideTab(index) {
        return PaperMenus.showSideTab(this, index);
    }
    MnuViewPages_Click() {
        return PaperMenus.MnuViewPages_Click(this);
    }
    MnuViewFrame_Click() {
        return PaperMenus.MnuViewFrame_Click(this);
    }
    MnuViewWatch_Click() {
        return PaperMenus.MnuViewWatch_Click(this);
    }
    pagesVisible() {
        return PaperMenus.pagesVisible(this);
    }
    refreshPages() {
        return PaperMenus.refreshPages(this);
    }
    markPages(previous) {
        return PaperMenus.markPages(this, previous);
    }
    schedulePages() {
        return PaperMenus.schedulePages(this);
    }
    MnuViewZoom_Click(index) {
        return PaperMenus.MnuViewZoom_Click(this, index);
    }
    MnuViewZoomWidth_Click() {
        return PaperMenus.MnuViewZoomWidth_Click(this);
    }
    MnuViewPage_Click() {
        return PaperMenus.MnuViewPage_Click(this);
    }
    goToPage(page) {
        return PaperMenus.goToPage(this, page);
    }
    stepPage(direction) {
        return PaperMenus.stepPage(this, direction);
    }
    MnuViewProblems_Click() {
        return PaperMenus.MnuViewProblems_Click(this);
    }
    stepProblem(step) {
        return PaperMenus.stepProblem(this, step);
    }
    jumpToProblem(problem) {
        return PaperMenus.jumpToProblem(this, problem);
    }
    showProblems() {
        return PaperMenus.showProblems(this);
    }
    BtnZoomMenu_Click() {
        return PaperMenus.BtnZoomMenu_Click(this);
    }
    MnuInsertFunction_Click() {
        return PaperMenus.MnuInsertFunction_Click(this);
    }
    MnuInsertUnit_Click() {
        return PaperMenus.MnuInsertUnit_Click(this);
    }
    MnuInsertGreek_Click(index) {
        return PaperMenus.MnuInsertGreek_Click(this, index);
    }
    insertFunction() {
        return PaperMenus.insertFunction(this);
    }
    insertUnit() {
        return PaperMenus.insertUnit(this);
    }
    insertMatrix() {
        return PaperMenus.insertMatrix(this);
    }
    MnuFormatAlignLeft_Click() {
        return PaperMenus.MnuFormatAlignLeft_Click(this);
    }
    MnuFormatAlignCenter_Click() {
        return PaperMenus.MnuFormatAlignCenter_Click(this);
    }
    MnuFormatAlignRight_Click() {
        return PaperMenus.MnuFormatAlignRight_Click(this);
    }
    MnuFormatAlignJustify_Click() {
        return PaperMenus.MnuFormatAlignJustify_Click(this);
    }
    alignRegions(edge) {
        return PaperMenus.alignRegions(this, edge);
    }
    distributeRegions(axis) {
        return PaperMenus.distributeRegions(this, axis);
    }
    MnuFormatCrop_Click() {
        return PaperMenus.MnuFormatCrop_Click(this);
    }
    MnuFormatRegionsLeft_Click() {
        return PaperMenus.MnuFormatRegionsLeft_Click(this);
    }
    MnuFormatRegionsCenter_Click() {
        return PaperMenus.MnuFormatRegionsCenter_Click(this);
    }
    MnuFormatRegionsRight_Click() {
        return PaperMenus.MnuFormatRegionsRight_Click(this);
    }
    MnuFormatRegionsTop_Click() {
        return PaperMenus.MnuFormatRegionsTop_Click(this);
    }
    MnuFormatRegionsMiddle_Click() {
        return PaperMenus.MnuFormatRegionsMiddle_Click(this);
    }
    MnuFormatRegionsBottom_Click() {
        return PaperMenus.MnuFormatRegionsBottom_Click(this);
    }
    MnuFormatDistributeH_Click() {
        return PaperMenus.MnuFormatDistributeH_Click(this);
    }
    MnuFormatDistributeV_Click() {
        return PaperMenus.MnuFormatDistributeV_Click(this);
    }
    MnuFormatGroup_Click() {
        return PaperMenus.MnuFormatGroup_Click(this);
    }
    MnuFormatUngroup_Click() {
        return PaperMenus.MnuFormatUngroup_Click(this);
    }
    MnuFormatFront_Click() {
        return PaperMenus.MnuFormatFront_Click(this);
    }
    MnuFormatBack_Click() {
        return PaperMenus.MnuFormatBack_Click(this);
    }
    MnuFormatSeparate_Click() {
        return PaperMenus.MnuFormatSeparate_Click(this);
    }
    MnuMathCalculate_Click() {
        return PaperMenus.MnuMathCalculate_Click(this);
    }
    MnuMathAuto_Click(on) {
        return PaperMenus.MnuMathAuto_Click(this, on);
    }
    AutoCalc_Click() {
        return PaperMenus.AutoCalc_Click(this);
    }
    setAutoCalc(on) {
        return PaperMenus.setAutoCalc(this, on);
    }
    MnuMathPrecision_Click() {
        return PaperMenus.MnuMathPrecision_Click(this);
    }
    MnuMathSteps_Click() {
        return PaperMenus.MnuMathSteps_Click(this);
    }
    symbolicRegion(operation, label) {
        return PaperMenus.symbolicRegion(this, operation, label);
    }
    MnuMathFactor_Click() {
        return PaperMenus.MnuMathFactor_Click(this);
    }
    MnuMathExpand_Click() {
        return PaperMenus.MnuMathExpand_Click(this);
    }
    MnuMathSimplify_Click() {
        return PaperMenus.MnuMathSimplify_Click(this);
    }
    MnuHelpShortcuts_Click() {
        return PaperMenus.MnuHelpShortcuts_Click(this);
    }
    MnuHelpNotation_Click() {
        return PaperMenus.MnuHelpNotation_Click(this);
    }
    MnuHelpAbout_Click() {
        return PaperMenus.MnuHelpAbout_Click(this);
    }

    /* The context menu is built dynamically in PaperContext.buildPageMenu,
     * and its item names are spelled there as strings:
        "MnuCtxAgent", "MnuCtxAlignCenter", "MnuCtxAlignJustify", "MnuCtxAlignLeft", "MnuCtxAlignRight", "MnuCtxArgAdd",
        "MnuCtxArgDel", "MnuCtxBold", "MnuCtxBullets", "MnuCtxColAdd", "MnuCtxColDel",
        "MnuCtxColor", "MnuCtxConvert", "MnuCtxCopy", "MnuCtxCopyLatex", "MnuCtxCopyResult",
        "MnuCtxCrop", "MnuCtxDelete", "MnuCtxDisplay", "MnuCtxDoc", "MnuCtxDuplicate",
        "MnuCtxEdit", "MnuCtxExportSelectionPdf", "MnuCtxExportSelectionPng",
        "MnuCtxFacts", "MnuCtxFromLatex", "MnuCtxFromMathml",
        "MnuCtxHighlight", "MnuCtxIntegralX", "MnuCtxIntegralY", "MnuCtxItalic",
        "MnuCtxNoColor", "MnuCtxNoHighlight",
        "MnuCtxNumbers", "MnuCtxPage", "MnuCtxPaste", "MnuCtxPick", "MnuCtxPlot",
        "MnuCtxRegions", "MnuCtxRegionsBottom", "MnuCtxRegionsCenter",
        "MnuCtxRegionsLeft", "MnuCtxRegionsMiddle", "MnuCtxRegionsRight",
        "MnuCtxRegionsTop", "MnuCtxDistributeH", "MnuCtxDistributeV",
        "MnuCtxFrame", "MnuCtxCopyFormat", "MnuCtxApplyFormat",
        "MnuCtxRegionStyles", "MnuCtxRegionStyle1", "MnuCtxRegionStyle2",
        "MnuCtxRegionStyle3", "MnuCtxRegionStyle4", "MnuCtxRegionStyle5",
        "MnuCtxRegionStyle6", "MnuCtxRegionStyle7", "MnuCtxRegionStyle8",
        "MnuCtxRegionStyle9", "MnuCtxRegionStyle10", "MnuCtxRegionStyle11",
        "MnuCtxRegionStyle12",
        "MnuCtxResult", "MnuCtxRowAdd", "MnuCtxRowDel", "MnuCtxSettings", "MnuCtxSource",
        "MnuCtxProtect", "MnuCtxRepeat", "MnuCtxUnprotect", "MnuCtxSaveSnippet",
        "MnuCtxSteps", "MnuCtxStrike", "MnuCtxSubscript", "MnuCtxSuperscript", "MnuCtxTag",
        "MnuCtxTextStyles", "MnuCtxToc", "MnuCtxTocUpdate", "MnuCtxUnderline",
        "MnuCtxTextSeparate", "MnuCtxTextUnlink", "MnuCtxTextJoin", "MnuCtxWatch",
        "MnuCtxControl",
     * and the table's, in PaperContext.openTableMenu:
        "MnuTblRowAbove", "MnuTblRowBelow", "MnuTblColumnLeft", "MnuTblColumnRight",
        "MnuTblRemoveRows", "MnuTblRemoveColumns", "MnuTblMove", "MnuTblRowsUp",
        "MnuTblRowsDown", "MnuTblColumnsLeft", "MnuTblColumnsRight", "MnuTblBold",
        "MnuTblItalic", "MnuTblAlign", "MnuTblAlignLeft", "MnuTblAlignCenter",
        "MnuTblAlignRight", "MnuTblAlignColumn", "MnuTblColor", "MnuTblBackground",
        "MnuTblPlain", "MnuTblCut", "MnuTblCopy", "MnuTblPaste", "MnuTblSettings",
        "MnuTblExportCsv", "MnuTblExportXlsx", "MnuTblEdit", "MnuTblContinue", "MnuTblPlot", "MnuTblPlot3D", "MnuTblReload",
     */
    /* The context menu and region settings live in PaperContext.js. */
    buildPageMenu() {
        return PaperContext.buildPageMenu(this);
    }

    /* A table edited on the sheet: its own menu (`PaperContext.openTableMenu`). */
    openTableMenu(x, y) {
        return PaperContext.openTableMenu(this, x, y);
    }
    MnuTblRowAbove_Click()     { PaperContext.tableCommand(this, (v) => v.insertRowAbove()); }
    MnuTblRowBelow_Click()     { PaperContext.tableCommand(this, (v) => v.insertRowBelow()); }
    MnuTblColumnLeft_Click()   { PaperContext.tableCommand(this, (v) => v.insertColumnLeft()); }
    MnuTblColumnRight_Click()  { PaperContext.tableCommand(this, (v) => v.insertColumnRight()); }
    MnuTblRemoveRows_Click()   { PaperContext.tableCommand(this, (v) => v.removeRows()); }
    MnuTblRemoveColumns_Click() { PaperContext.tableCommand(this, (v) => v.removeColumns()); }
    MnuTblRowsUp_Click()       { PaperContext.tableCommand(this, (v) => v.moveRows(-1)); }
    MnuTblRowsDown_Click()     { PaperContext.tableCommand(this, (v) => v.moveRows(1)); }
    MnuTblColumnsLeft_Click()  { PaperContext.tableCommand(this, (v) => v.moveColumns(-1)); }
    MnuTblColumnsRight_Click() { PaperContext.tableCommand(this, (v) => v.moveColumns(1)); }
    MnuTblBold_Click()         { PaperContext.tableCommand(this, (v) => v.look("bold")); }
    MnuTblItalic_Click()       { PaperContext.tableCommand(this, (v) => v.look("italic")); }
    MnuTblAlignLeft_Click()    { PaperContext.tableCommand(this, (v) => v.look("align", "left")); }
    MnuTblAlignCenter_Click()  { PaperContext.tableCommand(this, (v) => v.look("align", "center")); }
    MnuTblAlignRight_Click()   { PaperContext.tableCommand(this, (v) => v.look("align", "right")); }
    MnuTblAlignColumn_Click()  { PaperContext.tableCommand(this, (v) => v.look("align", "")); }
    MnuTblColor_Click()        { PaperContext.tableColor(this, "color", Locale.Text("Text color")); }
    MnuTblBackground_Click()   { PaperContext.tableColor(this, "background", Locale.Text("Background")); }
    MnuTblPlain_Click()        { PaperContext.tableCommand(this, (v) => v.plain()); }
    MnuTblCut_Click()          { PaperContext.tableCommand(this, (v) => v.cut()); }
    MnuTblCopy_Click()         { PaperContext.tableCommand(this, (v) => v.copy()); }
    MnuTblPaste_Click()        { PaperContext.tableCommand(this, (v) => v.paste()); }
    MnuTblEdit_Click()         { PaperContext.tableView(this, false); }
    MnuTblPlot_Click()         { PaperContext.plotTable(this, false); }
    MnuTblContinue_Click()     { PaperContext.continueTable(this); }
    MnuTblPlot3D_Click()       { PaperContext.plotTable(this, true); }
    MnuTblReload_Click() {
        const edit = this.session.edit;
        const index = edit && edit.table ? edit.index : this.pageSelection;
        if (edit && !this.finishSheetEdit())
            return;
        PaperMenus.reloadTable(this, index);
    }
    MnuTblExportCsv_Click()    { PaperContext.exportTable(this, "csv"); }
    MnuTblExportXlsx_Click()   { PaperContext.exportTable(this, "xlsx"); }
    MnuTblSettings_Click() {
        const edit = this.session.edit;
        if (!edit || !edit.table) {
            if (this.pageSelection >= 0)
                this.openRegionSettings(this.pageSelection);
            return;
        }
        const index = edit.index;
        if (this.finishSheetEdit())
            this.openRegionSettings(index);
    }
    MnuCtxPaste_Click() {
        return PaperContext.MnuCtxPaste_Click(this);
    }
    MnuCtxDoc_Click() {
        return PaperContext.MnuCtxDoc_Click(this);
    }
    MnuCtxEdit_Click() {
        return PaperContext.MnuCtxEdit_Click(this);
    }
    MnuCtxSettings_Click() {
        return PaperContext.MnuCtxSettings_Click(this);
    }
    MnuCtxPlot_Click() {
        return PaperContext.MnuCtxPlot_Click(this);
    }
    MnuCtxIntegralY_Click() {
        return PaperContext.MnuCtxIntegralY_Click(this);
    }
    MnuCtxIntegralX_Click() {
        return PaperContext.MnuCtxIntegralX_Click(this);
    }
    MnuCtxResult_Click() {
        return PaperContext.MnuCtxResult_Click(this);
    }
    MnuCtxCrop_Click() {
        return PaperContext.MnuCtxCrop_Click(this);
    }
    MnuCtxDisplay_Click() {
        return PaperContext.MnuCtxDisplay_Click(this);
    }
    MnuCtxSource_Click() {
        return PaperContext.MnuCtxSource_Click(this);
    }
    MnuCtxFromLatex_Click() {
        return PaperContext.MnuCtxFromLatex_Click(this);
    }
    MnuCtxFromMathml_Click() {
        return PaperContext.MnuCtxFromMathml_Click(this);
    }
    MnuCtxFacts_Click() {
        return PaperContext.MnuCtxFacts_Click(this);
    }
    MnuCtxSteps_Click() {
        return PaperContext.MnuCtxSteps_Click(this);
    }
    MnuCtxWatch_Click() {
        return PaperContext.MnuCtxWatch_Click(this);
    }
    MnuCtxControl_Click() {
        return PaperContext.MnuCtxControl_Click(this);
    }
    addMathFrom(source, what, region) {
        return PaperContext.addMathFrom(this, source, what, region);
    }
    addPlotFrom(expression, region) {
        return PaperContext.addPlotFrom(this, expression, region);
    }
    definedNames() {
        return PaperContext.definedNames(this);
    }
    addSteps(region, result, formulaCard) {
        return PaperContext.addSteps(this, region, result, formulaCard);
    }
    placeStepsUnder(region, index, specs, what) {
        return PaperContext.placeStepsUnder(this, region, index, specs, what);
    }
    addStepsAtEnd(specs) {
        return PaperContext.addStepsAtEnd(this, specs);
    }
    MnuCtxConvert_Click() {
        return PaperContext.MnuCtxConvert_Click(this);
    }
    MnuCtxPick_Click() {
        return PaperContext.MnuCtxPick_Click(this);
    }
    MnuCtxRowAdd_Click() {
        return PaperContext.MnuCtxRowAdd_Click(this);
    }
    MnuCtxRowDel_Click() {
        return PaperContext.MnuCtxRowDel_Click(this);
    }
    MnuCtxColAdd_Click() {
        return PaperContext.MnuCtxColAdd_Click(this);
    }
    MnuCtxColDel_Click() {
        return PaperContext.MnuCtxColDel_Click(this);
    }
    MnuCtxArgAdd_Click() {
        return PaperContext.MnuCtxArgAdd_Click(this);
    }
    MnuCtxArgDel_Click() {
        return PaperContext.MnuCtxArgDel_Click(this);
    }
    mathTools(region) {
        return PaperContext.mathTools(this, region);
    }
    matrixTool(kind, label) {
        return PaperContext.matrixTool(this, kind, label);
    }
    parameterTool(kind, label) {
        return PaperContext.parameterTool(this, kind, label);
    }
    MnuCtxCopyResult_Click() {
        return PaperContext.MnuCtxCopyResult_Click(this);
    }
    MnuCtxCopyLatex_Click() {
        return PaperContext.MnuCtxCopyLatex_Click(this);
    }
    MnuCtxAgent_Click() {
        return PaperContext.MnuCtxAgent_Click(this);
    }
    MnuCtxPage_Click() {
        return PaperContext.MnuCtxPage_Click(this);
    }
    selectedRegion() {
        return PaperContext.selectedRegion(this);
    }
    setMathSource(index, source, label) {
        return PaperContext.setMathSource(this, index, source, label);
    }
    moveRegionToPage(index, page) {
        return PaperContext.moveRegionToPage(this, index, page);
    }
    MnuCtxTag_Click() {
        return PaperContext.MnuCtxTag_Click(this);
    }
    MnuCtxToc_Click() {
        return PaperContext.MnuCtxToc_Click(this);
    }
    MnuCtxTocUpdate_Click() {
        return PaperContext.MnuCtxTocUpdate_Click(this);
    }
    MnuCtxTextStyles_Click() {
        return PaperContext.MnuCtxTextStyles_Click(this);
    }
    MnuCtxBold_Click() {
        return PaperContext.MnuCtxBold_Click(this);
    }
    MnuCtxItalic_Click() {
        return PaperContext.MnuCtxItalic_Click(this);
    }
    MnuCtxUnderline_Click() {
        return PaperContext.MnuCtxUnderline_Click(this);
    }
    MnuCtxStrike_Click() {
        return PaperContext.MnuCtxStrike_Click(this);
    }
    MnuCtxSuperscript_Click() {
        return PaperContext.MnuCtxSuperscript_Click(this);
    }
    MnuCtxSubscript_Click() {
        return PaperContext.MnuCtxSubscript_Click(this);
    }
    MnuCtxBullets_Click() {
        return PaperContext.MnuCtxBullets_Click(this);
    }
    MnuCtxNumbers_Click() {
        return PaperContext.MnuCtxNumbers_Click(this);
    }
    MnuCtxColor_Click() {
        return PaperContext.MnuCtxColor_Click(this);
    }
    MnuCtxHighlight_Click() {
        return PaperContext.MnuCtxHighlight_Click(this);
    }
    MnuCtxNoColor_Click() {
        return PaperContext.MnuCtxNoColor_Click(this);
    }
    MnuCtxNoHighlight_Click() {
        return PaperContext.MnuCtxNoHighlight_Click(this);
    }
    MnuCtxAlignLeft_Click() {
        return PaperContext.MnuCtxAlignLeft_Click(this);
    }
    MnuCtxAlignCenter_Click() {
        return PaperContext.MnuCtxAlignCenter_Click(this);
    }
    MnuCtxAlignRight_Click() {
        return PaperContext.MnuCtxAlignRight_Click(this);
    }
    MnuCtxAlignJustify_Click() {
        return PaperContext.MnuCtxAlignJustify_Click(this);
    }
    MnuCtxFrame_Click() {
        return PaperContext.MnuCtxFrame_Click(this);
    }
    MnuCtxCopyFormat_Click() {
        return PaperContext.MnuCtxCopyFormat_Click(this);
    }
    MnuCtxApplyFormat_Click() {
        return PaperContext.MnuCtxApplyFormat_Click(this);
    }
    MnuCtxRegionStyle1_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 1);
    }
    MnuCtxRegionStyle2_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 2);
    }
    MnuCtxRegionStyle3_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 3);
    }
    MnuCtxRegionStyle4_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 4);
    }
    MnuCtxRegionStyle5_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 5);
    }
    MnuCtxRegionStyle6_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 6);
    }
    MnuCtxRegionStyle7_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 7);
    }
    MnuCtxRegionStyle8_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 8);
    }
    MnuCtxRegionStyle9_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 9);
    }
    MnuCtxRegionStyle10_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 10);
    }
    MnuCtxRegionStyle11_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 11);
    }
    MnuCtxRegionStyle12_Click() {
        return PaperContext.MnuCtxRegionStyleSlot_Click(this, 12);
    }
    MnuCtxRegionsLeft_Click() {
        return PaperContext.MnuCtxRegionsLeft_Click(this);
    }
    MnuCtxRegionsCenter_Click() {
        return PaperContext.MnuCtxRegionsCenter_Click(this);
    }
    MnuCtxRegionsRight_Click() {
        return PaperContext.MnuCtxRegionsRight_Click(this);
    }
    MnuCtxRegionsTop_Click() {
        return PaperContext.MnuCtxRegionsTop_Click(this);
    }
    MnuCtxRegionsMiddle_Click() {
        return PaperContext.MnuCtxRegionsMiddle_Click(this);
    }
    MnuCtxRegionsBottom_Click() {
        return PaperContext.MnuCtxRegionsBottom_Click(this);
    }
    MnuCtxDistributeH_Click() {
        return PaperContext.MnuCtxDistributeH_Click(this);
    }
    MnuCtxDistributeV_Click() {
        return PaperContext.MnuCtxDistributeV_Click(this);
    }
    MnuCtxCopy_Click() {
        return PaperContext.MnuCtxCopy_Click(this);
    }
    MnuCtxDuplicate_Click() {
        return PaperContext.MnuCtxDuplicate_Click(this);
    }

    MnuCtxDelete_Click() {
        return PaperContext.MnuCtxDelete_Click(this);
    }
    MnuCtxRepeat_Click() {
        return PaperContext.MnuCtxRepeat_Click(this);
    }
    MnuCtxTextUnlink_Click() {
        return PaperContext.MnuCtxTextUnlink_Click(this);
    }
    MnuCtxTextSeparate_Click() {
        return PaperContext.MnuCtxTextSeparate_Click(this);
    }
    MnuCtxTextJoin_Click() {
        return PaperContext.MnuCtxTextJoin_Click(this);
    }
    MnuCtxProtect_Click() {
        return PaperContext.MnuCtxProtect_Click(this);
    }
    MnuCtxUnprotect_Click() {
        return PaperContext.MnuCtxUnprotect_Click(this);
    }
    MnuCtxExportSelectionPng_Click() {
        return PaperContext.MnuCtxExportSelectionPng_Click(this);
    }
    MnuCtxExportSelectionPdf_Click() {
        return PaperContext.MnuCtxExportSelectionPdf_Click(this);
    }
    MnuCtxSaveSnippet_Click() {
        return PaperContext.MnuCtxSaveSnippet_Click(this);
    }
    setTextAlign(align) {
        return PaperContext.setTextAlign(this, align);
    }
    openRegionSettings(index) {
        return PaperContext.openRegionSettings(this, index);
    }
    openRegionFrameDialog() {
        return PaperContext.openRegionFrameDialog(this);
    }

    updateUndo() {
        if (this.history) {
            BtnUndo.Enabled = this.history.canUndo;
            BtnRedo.Enabled = this.history.canRedo;
        }
    }

    /* The error a region shows, including the matrix and data regions,
     * whose summaries are made outside the evaluation pass.  The answer is
     * kept on the region for its inputs, so a status update does not compute
     * a matrix again on every keystroke. */
    regionWarning(region, index, linkMap) {
        const warning = region && region.warning ? region.warning : "";
        const redefinition = region && this.redefinitions
                           ? this.redefinitions.get(region) : "";
        const overflow = region && region.type === "text" && region._flow &&
                         region._flow.overflow > 0
                       ? "text does not fit this frame" : "";
        const parts = [warning, redefinition, overflow];
        if (region && region.type === "text" && this.file && this.file.document) {
            const at = index === undefined
                     ? this.file.document.regions.indexOf(region) : index;
            const links = linkMap || this.linkProblems();
            const broken = at >= 0 && links ? links.get(at) : "";
            if (broken)
                parts.push(broken);
        }
        const out = [];
        for (const part of parts)
            if (part)
                out.push(part);
        return out.join(" · ");
    }

    /* Cached parsed target papers for link checking: relative links are
     * resolved beside this paper and read only when they carry a page or a
     * fragment. */
    linkProblems() {
        if (!this.file.document)
            return new Map();
        return Document.linkProblems(this.file.document, this.paperLinkOptions());
    }

    paperLinkOptions() {
        const form = this;
        const resolve = (relative) => {
            if (!form.file.path)
                return "";
            return Path.Join(Path.Parent(form.file.path), relative);
        };
        return {
            paperExists(relative) {
                const path = resolve(relative);
                return path ? File.Exists(path) : false;
            },
            paperDocument(relative) {
                const path = resolve(relative);
                if (!path)
                    return null;
                let info = null;
                try {
                    info = File.Info(path);
                } catch (error) {
                    info = null;
                }
                if (!info)
                    return null;
                const cache = form.linkPaperCache ||
                              (form.linkPaperCache = new Map());
                const signature = String(info.Modified || "") + ":" +
                                  String(info.Size || "");
                const hit = cache.get(path);
                if (hit && hit.signature === signature)
                    return hit.document;
                let document = null;
                try {
                    document = Document.parse(File.Load(path));
                } catch (error) {
                    document = null;
                }
                cache.set(path, { signature: signature, document: document });
                return document;
            }
        };
    }

    regionError(region) {
        return region && region.error ? region.error : "";
    }

    updateStatus() {
        this.updateTitle();
        if (!this.file.document) {
            this.problemsCount = 0;
            Status.Tooltip = "";
            Status.Text = Locale.Text("No paper");
            return;
        }

        let errors = 0, warnings = 0;
        const links = this.linkProblems();
        for (let i = 0; i < this.file.document.regions.length; i++) {
            if (this.regionError(this.file.document.regions[i]))
                errors++;
            else if (this.regionWarning(this.file.document.regions[i], i, links))
                warnings++;
        }

        this.problemsCount = errors + warnings;
        Status.Tooltip = this.problemsCount
                       ? Locale.Text("Click to see the problems") : "";
        const page = this.currentPageNumber();
        const pages = Math.max(1, Pdf.pageCount(this.file.document));
        const top = this.pageAtTop();
        if (this.pageState.at !== top) {
            const previous = this.pageState.at;
            this.pageState.at = top;
            this.markPages(previous);
        }
        if (this.pageState.count !== pages)
            this.schedulePages();
        let text = Locale.Text(
            "Page {0} of {1} · {2}", page, pages,
            Locale.Plural("{0} region", "{0} regions",
                          this.file.document.regions.length));
        const selected = this.pageSelection;
        const selectedAll = this.selectedIndices();
        if (selectedAll.length > 1)
            text += Locale.Text(" · {0} regions selected", selectedAll.length);
        if (selected >= 0 && selected < this.file.document.regions.length) {
            const region = this.file.document.regions[selected];
            const geometry = Document.geometryOf(region);
            text += " · " + this.regionLabel(region) +
                    (selectedAll.length > 1 ? Locale.Text(" (primary)") : "");
            const selectedTag = Document.tagValue(region.tag);
            if (selectedTag)
                text += " · #" + selectedTag;
            if (Document.repeatsOnFollowingPages(region)) {
                const until = Document.repeatUntilPageOf(region);
                text += until > 0
                    ? Locale.Text(" · repeats through page {0}", until)
                    : Locale.Text(" · repeats on following pages");
            }
            if (geometry)
                text += Locale.Text(" · p{0} · {1} × {2} at {3}, {4}",
                                    geometry.page,
                                    Math.round(geometry.width),
                                    Math.round(geometry.height),
                                    Math.round(geometry.x),
                                    Math.round(geometry.y));
        }
        let stale = 0;
        for (let i = 0; i < this.file.document.regions.length; i++) {
            const region = this.file.document.regions[i];
            if ((region.type === "math" || region.type === "solve" ||
                 region.type === "ode" || region.type === "plot3d") &&
                Document.isStale(region))
                stale++;
        }
        if (errors)
            text += Locale.Plural(" · {0} error", " · {0} errors", errors);
        if (warnings)
            text += Locale.Plural(" · {0} warning", " · {0} warnings", warnings);
        if (stale && !this.runner.passJob && !this.runner.sceneWork.length)
            text += Locale.Plural(
                " · {0} result needs Calculate",
                " · {0} results need Calculate", stale);
        if (this.runner.passJob || this.runner.sceneWork.length)
            text += Locale.Text(" · calculating…");
        if (this.session && this.session.insert && !this.session.edit &&
            !this.file.readOnly)
            text += Locale.Text(" · click or type to insert");
        if (this.file.readOnly)
            text += Locale.Text(" · read-only example");
        if (this.file.dirty)
            text += Locale.Text(" · modified");
        Status.Text = text;
        PaperWatch.update(this);
    }

    /* ------------------------------------------------------------- handlers */

    Precision_Change() {
        if (!this.canEdit()) return;
        if (!this.file.document)
            return;
        const precision = Document.precisionValue(Precision.Value);
        if (this.file.document.precision === precision)
            return;
        this.flushEdits();
        this.file.document.precision = precision;
        this.file.dirty = true;
        this.recalculate();
        this.commit("Precision");
    }

    /* The welcome page's doors are the commands the toolbar and the menu
     * already carry: the page exists because a window with no paper has
     * nowhere else to put them, not because they are different commands. */
    BtnWelcomeNew_Click()     { this.BtnNew_Click(); }
    BtnWelcomeOpen_Click()    { this.BtnOpen_Click(); }
    BtnWelcomeExample_Click() {
        this.whenSaved(() => {
            const path = Path.Join(Application.Directory, "examples",
                                   "getting-started.mpaper");
            if (File.Exists(path) && this.open(path))
                return;
            this.newDocument(Document.example(), "");
            this.Status.Text = Locale.Text("The example paper");
        });
    }

    BtnNew_Click() {
        this.whenSaved(() => {
            const blank = new Document("");
            blank.precision = this.prefs.precision;
            this.newDocument(blank, "");
            this.Status.Text = Locale.Text("A new paper");
        });
    }

    BtnOpen_Click() {
        this.whenSaved(() =>
            Dialog.OpenFile("Open a calculation paper",
                            { Filters: [["Math Papper", "*.mpaper"],
                                        ["All files", "*"]] },
                            (path) => this.open(path)));
    }

    MnuFileImport_Click() {
        Dialog.OpenFile("Import a table",
                        { Filters: [["Tables and workbooks", "*.csv *.tsv *.txt *.xlsx"],
                                    ["All files", "*"]] },
                        (path) => this.importFile(path));
    }

    BtnSave_Click() {
        this.saveThen();
    }

    BtnPdf_Click() {
        const name = this.file.path ? Path.Stem(this.file.path) + ".pdf" : "paper.pdf";
        Dialog.SaveFile("Export as PDF", { Name: name },
                        (path) => this.pdf(path));
    }

    MnuLatex_Click() {
        const name = this.file.path ? Path.Stem(this.file.path) + ".tex" : "paper.tex";
        Dialog.SaveFile("Export as LaTeX",
                        { Name: name, Filters: [["LaTeX", "*.tex"]] },
                        (path) => this.latex(path));
    }

    MnuMathml_Click() {
        const name = this.file.path ? Path.Stem(this.file.path) + ".html" : "paper.html";
        Dialog.SaveFile("Export as MathML",
                        { Name: name,
                          Filters: [["HTML with MathML", "*.html"]] },
                        (path) => this.mathml(path));
    }

    MnuPng_Click() {
        if (!this.file.document)
            return;
        let page = 1;
        if (this.pageSelection >= 0) {
            const geometry = Document.geometryOf(this.file.document.regions[this.pageSelection]);
            if (geometry)
                page = geometry.page;
        } else {
            page = this.sheetShown().first;
        }
        const name = (this.file.path ? Path.Stem(this.file.path) : "paper") + "-" + page + ".png";
        Dialog.SaveFile("Export the page as PNG",
                        { Name: name, Filters: [["PNG images", "*.png"]] },
                        (path) => this.png(path, page));
    }

    MnuSelectionPng_Click() {
        if (!this.file.document)
            return;
        if (!this.selectedIndices().length) {
            this.Status.Text = Locale.Text("Select a region to export");
            return;
        }
        const name = (this.file.path ? Path.Stem(this.file.path) : "paper") + "-selection.png";
        Dialog.SaveFile("Export the selection as PNG",
                        { Name: name, Filters: [["PNG images", "*.png"]] },
                        (path) => this.exportSelectionPng(path));
    }

    MnuSelectionPdf_Click() {
        if (!this.file.document)
            return;
        if (!this.selectedIndices().length) {
            this.Status.Text = Locale.Text("Select a region to export");
            return;
        }
        const name = (this.file.path ? Path.Stem(this.file.path) : "paper") + "-selection.pdf";
        Dialog.SaveFile("Export the selection as PDF",
                        { Name: name, Filters: [["PDF", "*.pdf"]] },
                        (path) => this.exportSelectionPdf(path));
    }

    exportSelectionPng(path) {
        return PaperFiles.selectionPng(this, path);
    }

    exportSelectionPdf(path) {
        return PaperFiles.selectionPdf(this, path);
    }

    MnuSnapshots_Click() {
        return PaperSnapshots.openDialog(this);
    }

    BtnMath_Click() { this.addRegion("math"); }
    BtnText_Click() { this.addRegion("text"); }
    BtnPageBreak_Click() { this.addNewPage(); }
    BtnTable_Click() { this.addRegion("table"); }
    BtnMatrix_Click() { this.insertMatrix(); }
    BtnPlot_Click() { this.addRegion("plot"); }
    BtnSolve_Click() { this.addRegion("solve"); }
    BtnOde_Click() { this.addRegion("ode"); }
    BtnPasteRegion_Click() { this.pasteRegion(); }
    BtnCopyPage_Click() {
        const view = this.selectedView();
        if (view) {
            this.copyRegion(view);
            return;
        }
        this.copyPage();
    }

    BtnCalculate_Click() { this.recalculate(); }

    BtnUndo_Click() { this.undoStep(); }
    BtnRedo_Click() { this.redoStep(); }

    /* The `--check-*` assertions live in PaperChecks.js. */
    checkValue(prefix, what, got, want) {
        return PaperChecks.checkValue(this, prefix, what, got, want);
    }
    checkWelcome() {
        return PaperChecks.checkWelcome(this);
    }
    checkPages() {
        return PaperChecks.checkPages(this);
    }
    checkSplit() {
        return PaperChecks.checkSplit(this);
    }

    /* Returning true keeps the window open: a paper with unsaved changes
     * asks first.  The debug flags close without asking. */
    Form_Close() {
        if (this.file.dirty && !this.closeAgreed && !this.launch.captureDirectory &&
            !this.launch.mathmlPath && !this.launch.pdfPath && !this.launch.checkFlag) {
            this.whenSaved(() => {
                this.closeAgreed = true;
                this.Close();
            });
            return true;
        }
        this.rememberSidebarWidth();
        if (this.paletteTimer)
            this.paletteTimer.Stop();
        if (this.timer)
            this.timer.Stop();
        if (this.recoveryTimer)
            this.recoveryTimer.Stop();
        if (this.pageState.zoomTimer)
            this.pageState.zoomTimer.Stop();
        this.closing = true;
        this.forgetRecovery();
        if (this.runner)
            this.runner.stopJobs();
        return false;
    }
}

/* One registry of the region kinds the window knows: its editor (built in
 * `buildRegistry`, once every app class is loaded), the label a menu shows,
 * and the shape a new region starts with. */
PaperForm.viewClasses = null;
PaperForm.viewTypes = [];
PaperForm.regionLabels = new Map([
    ["math", "Math"], ["text", "Text"], ["plot", "Plot"],
    ["plot3d", "3D plot"],
    ["table", "Table"], ["image", "Image"], ["solve", "Solve"],
    ["ode", "ODE"], ["pagebreak", "New page"],
    ["separator", "Separator"], ["control", "Control"]
]);
PaperForm.regionDefaults = new Map([
    ["math", () => ({ type: "math", source: "" })],
    ["text", () => ({ type: "text", source: "" })],
    ["pagebreak", () => ({ type: "pagebreak" })],
    ["separator", () => ({ type: "separator" })],
    ["control", () => ({ type: "control", name: "", kind: "slider",
                         min: 0, max: 10, step: 1 })],
    ["table", () => ({ type: "table",
                       rows: [[Locale.Text("Column 1"), Locale.Text("Column 2")],
                              ["", ""]],
                       header: true, align: "left", border: true,
                       style: "body" })],
    ["plot", () => ({ type: "plot", curves: [{ kind: "function", f: "sin(x)" }],
                      xmin: 0, xmax: 6.283185307 })],
    ["plot3d", () => Document.plot3dExample()],
    ["solve", () => ({ type: "solve", equations: "x + y = 3\nx - y = 1",
                       variables: "x, y", guess: "", bounds: "", weights: "",
                       mode: "find", constraints: "" })],
    ["ode", () => ({ type: "ode", expression: "-y", x0: "0", y0: "1",
                     x1: "2", steps: "40", tolerance: "", event: "",
                     stiff: false, order: 1, dy0: "", dae: false })]
]);

/* The selection border is blue; while a region is edited in place the same
 * box is green, so the sheet still says what is selected and that it is the
 * editor that has the focus. */
PaperForm.editingColour = "#2ec27e";
