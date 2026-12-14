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

    /* The selected regions: `pageSelection` is the primary and `selection`
     * the set.  A plain assignment selects one, so every older path keeps
     * meaning what it did; Shift+click extends the set. */
    get pageSelection() { return this._pageSelection; }
    set pageSelection(value) {
        this._pageSelection = value;
        this.selection = value >= 0 ? [value] : [];
    }

    /* The selected indices, valid and without repeats; the primary alone
     * when the set was never filled. */
    selectedIndices() {
        const out = [];
        if (!this.document)
            return out;
        const list = this.selection || [];
        for (const index of list)
            if (index >= 0 && index < this.document.regions.length &&
                out.indexOf(index) < 0)
                out.push(index);
        if (!out.length && this.pageSelection >= 0 &&
            this.pageSelection < this.document.regions.length)
            out.push(this.pageSelection);
        return out;
    }

    /* Shift+click: add the region, or take it out when it was selected. */
    extendSelection(index) {
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const list = (this.selection || []).slice();
        const at = list.indexOf(index);
        if (at >= 0) {
            list.splice(at, 1);
            if (this._pageSelection === index)
                this._pageSelection = list.length ? list[list.length - 1] : -1;
        } else {
            list.push(index);
            this._pageSelection = index;
        }
        this.selection = list;
    }

    /* The regions that move and select with this one: its group, or just
     * itself. */
    groupIndices(index) {
        const out = [];
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return out;
        const id = this.document.regions[index].group;
        if (!id)
            return [index];
        for (let i = 0; i < this.document.regions.length; i++)
            if (this.document.regions[i].group === id)
                out.push(i);
        return out;
    }

    /* Shift+click on a member adds or takes out the whole group. */
    extendGroupSelection(index) {
        const members = this.groupIndices(index);
        let all = members.length > 0;
        for (const i of members)
            if (!this.selection || this.selection.indexOf(i) < 0)
                all = false;
        if (all) {
            for (const i of members)
                this.extendSelection(i);
        } else {
            for (const i of members)
                if (!this.selection || this.selection.indexOf(i) < 0)
                    this.extendSelection(i);
        }
    }

    /* Format > Group: one name for the selected regions, so a click on any
     * of them selects them all. */
    groupSelected() {
        if (!this.canEdit()) return;
        const indices = this.selectedIndices();
        if (indices.length < 2) {
            this.Status.Text = "Select two regions to group";
            return;
        }
        this.flushEdits();
        const id = "g" + Date.now().toString(36) + "-" +
                   ((this.groupSeq = (this.groupSeq || 0) + 1));
        for (const index of indices)
            this.document.regions[index].group = id;
        this.dirty = true;
        this.rebuild();
        this.recalculate();
        this.selection = indices.slice();
        this._pageSelection = indices[indices.length - 1];
        this.renderPageView();
        this.updateSelectionInfo();
        this.commit("Group regions");
        this.Status.Text = indices.length + " regions grouped";
    }

    ungroupSelected() {
        if (!this.canEdit()) return;
        const indices = this.selectedIndices();
        this.flushEdits();
        let changed = 0;
        for (const index of indices) {
            if (this.document.regions[index].group) {
                delete this.document.regions[index].group;
                changed++;
            }
        }
        if (!changed) {
            this.Status.Text = "The selection is not grouped";
            return;
        }
        this.dirty = true;
        this.rebuild();
        this.recalculate();
        this.selection = indices.slice();
        this._pageSelection = indices[indices.length - 1];
        this.renderPageView();
        this.updateSelectionInfo();
        this.commit("Ungroup regions");
        this.Status.Text = changed + " regions ungrouped";
    }

    /* Format > Bring to front / Send to back: the document order is the
     * stacking order, so the chosen regions move to its end or its start. */
    stackSelected(front) {
        if (!this.canEdit()) return;
        const indices = this.selectedIndices();
        if (!indices.length)
            return;
        this.flushEdits();
        const moved = Document.reorderRegions(this.document, indices, front);
        this.dirty = true;
        this.rebuild();
        this.recalculate();
        this.selection = moved;
        this._pageSelection = moved.length ? moved[moved.length - 1] : -1;
        this.renderPageView();
        this.updateSelectionInfo();
        this.commit(front ? "Bring to front" : "Send to back");
        this.Status.Text = moved.length + " region" +
                           (moved.length === 1 ? "" : "s") +
                           (front ? " brought to front" : " sent to back");
    }

    Form_Open() {
        PaperForm.buildRegistry();
        this.engine    = new Engine();
        this.views     = [];
        this.document  = null;
        this.path      = "";
        this.timer     = null;
        this.recoveryTimer = null;
        this.dirty     = false;
        this.pageSelection = -1;
        this.sidebarVisible = true;
        this.sidebarWidth = 270;
        this.syncingFormat = false;
        this.syncingPlot = false;
        this.syncingTextStyle = false;
        this.findCase = false;
        this.findWord = false;
        this.findAt = -1;
        this.findKey = "";
        this.findHit = null;
        this.untitledName = "untitled-" + Date.now().toString(36) +
                            ".mpaper.autosave";
        this.pageZoom  = 1;
        this.zoomTimer = null;
        this.sheetDrawn = null;
        /* Plane plots being traced in a worker, by layout key, and the keys
         * a worker sent back to the window, for the pass in `planePass`. */
        this.planeJobs = new Map();
        this.planeWindow = new Set();
        this.planePass = -1;
        /* The pass a worker is evaluating, whether another was asked for
         * meanwhile, what waits for its results, and whether this machine
         * evaluates in the window instead (see `recalculate`). */
        this.passJob = null;
        this.passAgain = false;
        this.passWaiters = [];
        this.passHere = false;
        /* The 3D scenes still to build after the last pass: the ones near the
         * view (`sceneWork`) and the ones no page shows yet (`sceneLater`),
         * one at a time (`nextScene`), and the timer that builds the next. */
        this.sceneWork = [];
        this.sceneLater = [];
        this.sceneTimer = null;
        /* The turn that makes the next 3D plot's sheet bitmap ahead of its
         * first draw (`warmSheet`). */
        this.warmTimer = null;
        this.sheetEdit = null;
        this.sheetResize = null;
        this.sheetDrag = null;
        this.sheetInsert = null;
        this.sheetCrop = null;
        this.pagesDirty = true;
        this.pagesTimer = null;
        this.pageThumbs = [];
        this.pagesAt = 0;
        this.pagesCount = 0;
        this.startPage = false;
        this.startNoSidebar = false;
        this.startInline = -1;

        this.undo = new UndoStack();
        this.undo.Limit = 100;
        /* The document as the last undo step left it; see `commit`. */
        this.committed = "";
        /* The state the last undo step left: one object shared with the step
         * beside it, so an undo entry holds one snapshot and not two. */
        this.currentState = null;
        this.undo.OnChange = () => this.updateUndo();

        this.loadPreferences();
        Workspace.Position = this.sidebarWidth;
        this.buildPalette();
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
        });

        this.captureDirectory = "";
        this.mathmlPath = "";
        this.pdfPath = "";
        this.checkFlag = false;
        this.checkWelcomeFlag = false;
        this.checkPagesFlag = false;
        this.checkSplitFlag = false;
        this.readOnly = false;
        this.examplePath = "";
        this.templateFiles = [];
        this.checkPath = "";
        this.dropArgs = [];
        this.watermarkArgs = [];
        this.invokeArgs = [];
        this.savePath = "";
        for (let i = 0; i < Application.Arguments.length; i++) {
            const argument = String(Application.Arguments[i]);
            if (argument.indexOf("--watermark") === 0)
                this.watermarkArgs.push(argument);
            else if (argument.indexOf("--capture=") === 0)
                this.captureDirectory = argument.slice(10);
            else if (argument.indexOf("--mathml=") === 0)
                this.mathmlPath = argument.slice(9);
            else if (argument.indexOf("--pdf=") === 0)
                this.pdfPath = argument.slice(6);
            else if (argument.indexOf("--invoke=") === 0)
                this.invokeArgs.push(argument.slice(9));
            else if (argument.indexOf("--save=") === 0)
                this.savePath = argument.slice(7);
            else if (argument === "--check")
                this.checkFlag = true;
            else if (argument === "--check-welcome")
                this.checkWelcomeFlag = true;
            else if (argument === "--check-pages")
                this.checkPagesFlag = true;
            else if (argument === "--check-split")
                this.checkSplitFlag = true;
            else if (argument.indexOf("--check=") === 0) {
                this.checkFlag = true;
                this.checkPath = argument.slice(8);
            }
            else if (argument.indexOf("--drop=") === 0)
                this.dropArgs.push(argument.slice(7));
            else if (argument === "--page")
                this.startPage = true;
            else if (argument === "--no-sidebar")
                this.startNoSidebar = true;
            else if (argument.indexOf("--inline=") === 0) {
                this.startInline = Number(argument.slice(9));
                this.startPage = true;
            }
        }

        /* A copy of the unsaved changes every half minute, beside the paper;
         * a clean save or close removes it (`autosave`). */
        this.recoveryTimer = Timer.Every(30000, () => this.autosave());
        /* A test may hand files as if they were dropped on the sheet. */
        if (this.dropArgs.length)
            Timer.After(800, () => {
                if (this.document)
                    this.dropFiles(this.dropArgs, this.dropPoint());
            });

        /* The empty-start check is about the window with nothing named, so it
         * neither opens a path nor reopens the last paper. */
        if (this.checkWelcomeFlag) {
            this.showWelcome();
            Timer.After(150, () => this.checkWelcome());
            return;
        }

        try {
            let given = Application.Arguments[0];
            if ((!given || !File.Exists(given)) && this.checkPath &&
                File.Exists(this.checkPath))
                given = this.checkPath;
            if (given && File.Exists(given) && this.open(given)) {
                if (this.checkPagesFlag) {
                    Timer.After(600, () => this.whenCalculated(
                        () => this.checkPages()));
                    return;
                }
                if (this.checkSplitFlag) {
                    Timer.After(600, () => this.whenCalculated(
                        () => this.checkSplit()));
                    return;
                }
                if (this.startPage)
                    Timer.After(300, () => this.startPageView());
                if (this.invokeArgs.length || this.savePath) {
                    Timer.After(600, () => this.whenCalculated(
                        () => this.runInvokes()));
                    return;
                }
                this.scheduleOutput();
                return;
            }
        } catch (error) {
            Logger.Warning("math-papper: " + error.message);
        }

        /* With no paper named, the last one when the preference says so. */
        if (this.prefs.reopen && !this.captureDirectory && !this.mathmlPath &&
            !this.pdfPath && !this.checkFlag) {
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
        if (this.startPage)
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
        if (this.planeJobs) {
            this.planeJobs.forEach((job) => job.task.Stop({ KillAfter: 0 }));
            this.planeJobs.clear();
            if (this.planeWindow)
                this.planeWindow.clear();
        }
        if (this.passJob) {
            this.passJob.task.Stop({ KillAfter: 0 });
            this.passJob = null;
            Engine.passing = false;
            this.passAgain = false;
            this.passWaiters = [];
        }
        this.cancelScenes();
        this.document = null;
        this.path = "";
        this.readOnly = false;
        this.examplePath = "";
        this.dirty = false;
        this.views = [];
        if (this.undo) {
            this.undo.Clear();
            this.undo.MarkClean();
            this.updateUndo();
        }
        this.committed = "";
        this.currentState = null;
        this.pageSelection = -1;
        Pages.Current = PAGE_WELCOME;
        this.documentCommands(false);
        this.updateTitle();
        Status.Text = "No paper open";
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
            "MnuLatex", "MnuMathml", "MnuPng", "MnuFileClose",
            "MnuEditCut", "MnuEditCopyRegion", "MnuEditCopyImage",
            "MnuEditPaste", "MnuEditDuplicate", "MnuEditDelete",
            "MnuEditCopy", "MnuEditFind", "MnuEditFindNext",
            "MnuViewGrid", "MnuViewMargins", "MnuViewZoomIn",
            "MnuViewZoomOut", "MnuViewZoomReset",
            "MnuViewZoomWidth", "MnuViewPage", "MnuViewProblems",
            "MnuViewZoom",
            "MnuInsertMath", "MnuInsertText", "MnuInsertPlot",
            "MnuInsertPlot3d", "MnuInsertData", "MnuInsertTable",
            "MnuInsertImage", "MnuInsertMatrix",
            "MnuInsertMatrixFormula", "MnuInsertSolve",
            "MnuInsertOde", "MnuInsertFunction", "MnuInsertUnit",
            "MnuInsertGreek", "MnuInsertPage",
            "MnuFormatResult", "MnuFormatPlot", "MnuFormatCrop",
            "MnuFormatEquation", "MnuFormatText", "MnuFormatBold",
            "MnuFormatItalic", "MnuFormatList",
            "MnuFormatAlignLeft", "MnuFormatAlignCenter",
            "MnuFormatAlignRight",
            "MnuFormatRegionsLeft", "MnuFormatRegionsTop",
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
    }

    /* Close paper, and the window goes back to offering the ways in: the
     * paper's own widgets go with it, so nothing keeps editing a document
     * that is no longer open. */
    closePaper() {
        this.showWelcome();
    }

    startPageView() {
        if (!this.document)
            return;
        if (this.startInline >= 0)
            Timer.After(250, () => this.startSheetEdit(this.startInline));
    }

    /* Invoke one command by name without clicking its pixels: `select:<n>`
     * selects region n, `Name` calls `Name_Click`, and any other zero-
     * argument method of the form is called by its name.  A test passes
     * `--invoke=select:0,MnuMathFactor_Click`; `--save=<file>` writes the
     * paper after the commands and closes. */
    invokeCommand(name) {
        const command = String(name === undefined || name === null
                               ? "" : name).trim();
        if (!command)
            return false;
        if (command.indexOf("select:") === 0) {
            const index = Number(command.slice(7));
            if (!this.document || !Number.isInteger(index) || index < -1 ||
                index >= this.document.regions.length)
                return false;
            this.pageSelection = index;
            this.renderPageView();
            this.updateSelectionInfo();
            return true;
        }
        const handler = this[command + "_Click"];
        if (typeof handler === "function") {
            handler.call(this);
            return true;
        }
        const method = this[command];
        if (typeof method === "function" && command !== "invokeCommand" &&
            command !== "runInvokes") {
            method.call(this);
            return true;
        }
        return false;
    }

    runInvokes() {
        let ok = true;
        for (const argument of this.invokeArgs) {
            for (const name of String(argument).split(",")) {
                if (this.invokeCommand(name))
                    continue;
                Console.WriteLine("error: no command " + String(name).trim());
                ok = false;
            }
        }
        if (this.savePath && this.document) {
            try {
                this.flushEdits();
                this.recalculate();
                const title = Document.titleRegion(this.document);
                this.document.title = title ? (title.source || "") : "";
                File.Save(this.savePath, this.document.toJSON());
            } catch (error) {
                Console.WriteLine("error: " + this.savePath + ": " + error.message);
                ok = false;
            }
        }
        this.dirty = false;
        this.closeAgreed = true;
        Application.Quit(ok ? 0 : 1);
    }

    /* Debug output: `--capture=<dir>` saves the window through
     * Widget.Capture(); `--mathml=<file>` writes the MathML HTML.  Both wait
     * for layout and then close. */
    scheduleOutput() {
        if (!this.captureDirectory && !this.mathmlPath && !this.pdfPath &&
            !this.checkFlag)
            return;
        /* the results, and then a frame: the sheet changes size when they
         * are applied, and a control is captured once GTK has laid it out */
        Timer.After(1200, () => this.whenCalculated(() => Timer.After(100, () => {
            if (this.checkFlag) {
                if (!this.document) {
                    Console.WriteLine("ok: no paper to check");
                    Application.Quit(0);
                    return;
                }
                const problems = [];
                const dropped = this.document.dropped || [];
                if (dropped.length)
                    problems.push(dropped.length +
                                  " region(s) were dropped on open");
                for (let i = 0; i < this.document.regions.length; i++) {
                    const error = this.regionError(this.document.regions[i]);
                    if (error)
                        problems.push("Region " + (i + 1) + " (" +
                                      this.regionLabel(this.document.regions[i]) +
                                      "): " + error);
                }
                for (const problem of problems)
                    Console.WriteLine(problem);
                if (!problems.length)
                    Console.WriteLine("ok: " +
                                      (this.path || "the paper"));
                Application.Quit(problems.length ? 1 : 0);
                return;
            }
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
                    if (this.document)
                        File.Save(this.mathmlPath,
                                  Mathml.document(this.document));
                } catch (error) {
                    Logger.Warning("math-papper MathML: " + error.message);
                }
            }
            if (this.pdfPath && !this.writePdfFromFlags()) {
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
        const flags = Document.watermarkFlags(this.watermarkArgs);
        if (flags.errors.length) {
            for (const error of flags.errors)
                Console.WriteLine("error: " + error);
            this.pdfFailure = 2;
            return false;
        }
        if (!this.document) {
            Console.WriteLine("error: no paper to write");
            this.pdfFailure = 1;
            return false;
        }
        const own = this.document.watermark;
        try {
            if (flags.values)
                this.document.watermark =
                    Document.watermarkWith(this.document, flags.values);
            Pdf.write(this.pdfPath, this.document, this.engine);
        } catch (error) {
            Console.WriteLine("error: " + this.pdfPath + ": " + error.message);
            this.pdfFailure = 1;
            return false;
        } finally {
            this.document.watermark = own;
        }
        return true;
    }

    /* ------------------------------------------------------------ document */

    newDocument(document, path) {
        this.document = document;
        this.path = path || "";
        this.readOnly = false;
        this.examplePath = "";
        this.showWork();
        this.showReadOnlyBar(false);
        /* An old flow paper is placed after it has been evaluated: the
         * results are what make the regions tall enough. */
        if (Document.needsFlow(document)) {
            this.engine.evaluateDocument(document);
            Document.placeFlow(document);
        }
        Document.ensureTitleRegion(document);

        this.rebuild();
        Scroll.ScrollY = 0;
        this.recalculate();
        this.dirty = false;
        this.updateTitle();

        this.undo.Clear();
        this.undo.MarkClean();
        this.committed = this.snapshot();
        this.currentState = { text: this.committed };
        this.updateUndo();
        if (this.startNoSidebar || (this.prefs && !this.prefs.sidebar))
            this.setSidebar(false);
        Timer.After(200, () => {
            if (!this.sheetEdit)
                PageCanvas.SetFocus();
        });
    }

    /* The window title names the paper that is open and says when it has
     * changes that are not saved.  The sheet's own title is a text region;
     * this one is the window manager's. */
    updateTitle() {
        if (!this.document) {
            this.Text = "Math Papper";
            return;
        }
        const name = this.path ? Path.Name(this.path)
                               : (this.document.title || "Untitled");
        this.Text = name + (this.readOnly ? " (read-only)" : "") +
                    (this.dirty ? " •" : "") + " — Math Papper";
    }

    /* The region's editor, made now if this is the first time it is asked
     * for, loaded with the region and its last results. */
    viewAt(index) {
        const stub = this.views[index];
        if (!stub || !stub.stub)
            return stub || null;
        const view = this.makeView(stub.data, index);
        if (!view)
            return null;
        view.picked = stub.picked;
        Regions.Add(view);
        this.views[index] = view;
        this.presentView(view);
        return view;
    }

    /* The app classes are declared after this file in `project.btp`, so the
     * registry is built when the window opens, not when this file loads. */
    static buildRegistry() {
        PaperForm.viewClasses = new Map([
            ["math", MathRegion],
            ["text", TextRegion],
            ["pagebreak", PageBreakRegion],
            ["data", DataRegion],
            ["matrix", MatrixRegion],
            ["plot", PlotRegion],
            ["plot3d", Plot3DRegion],
            ["solve", SolveRegion],
            ["ode", OdeRegion],
            ["table", TableRegion],
            ["image", ImageRegion]
        ]);
        PaperForm.viewTypes = [];
        PaperForm.viewClasses.forEach((View, type) =>
            PaperForm.viewTypes.push(type));
    }

    makeView(data, index) {
        const View = PaperForm.viewClasses.get(data.type);
        if (!View)
            return null;
        const view = new View();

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
        if (data.type === "math") {
            view.definitionOf = (name) => this.definitionOf(name);
            view.onDefinition = (name) => this.goToDefinition(name);
        }

        if (view.setEngine)
            view.setEngine(this.engine);

        view.Name = "Region" + (index + 1);
        return view;
    }

    rebuild() {
        this.findHit = null;
        const scrollY = Scroll.ScrollY;
        if (this.document) {
            Pdf.refreshToc(this.document);
            Document.placeFlow(this.document);
        }
        this.clearSheet();

        /* An editor per region is made the first time one is needed
         * (`viewAt`): they are hidden until a region is edited in place, and
         * making a hundred of them was most of the second a paper took to
         * open -- and again after every edit, which ends in a rebuild. */
        for (let i = 0; i < this.document.regions.length; i++) {
            const data = this.document.regions[i];
            if (PaperForm.viewTypes.indexOf(data.type) >= 0)
                this.views.push({ data: data, picked: false, stale: true, stub: true });
        }

        Precision.Value = Document.precisionValue(this.document.precision);
        this.updatePageInfo();
        this.updatePickButton();
        this.pageSelection = -1;
        this.updateSelectionInfo();
        this.applyPageView();
        /* A rebuild (an editor closing, a settings dialog, formatting) must
         * not take the sheet back to the top. */
        Scroll.ScrollY = Math.max(0, scrollY);
        this.schedulePages();
    }

    /* The in-place editor and the region views go: a rebuild makes them
     * again, and a window with no paper (`showWelcome`) has nothing for them
     * to show.  The text editor's blinking stops with its host, or it would
     * keep a timer on a widget that is gone. */
    clearSheet() {
        if (this.sheetEdit) {
            const edit = this.sheetEdit;
            if (edit.text && edit.view.stopEditing)
                edit.view.stopEditing();
            this.sheetEdit = null;
            edit.view.onBareEscape = null;
            edit.view.Remove();
            edit.host.Remove();
            if (edit.ring)
                for (let i = 0; i < edit.ring.length; i++)
                    edit.ring[i].Remove();
        }
        this.sheetResize = null;
        this.sheetDrag = null;
        this.sheetInsert = null;
        this.sheetCrop = null;
        this.views = [];
        Regions.Clear();
    }

    /* A pass is a worker's (`EvalTask`): the window sends the paper, and
     * stays alive while it is evaluated; the answer is applied only if no
     * input changed meanwhile, and another pass is started when one did.
     * Where no worker can evaluate -- a runtime without tasks, a worker that
     * does not start or answer -- the pass is the window's, as before
     * (`recalculateHere`). */
    recalculate() {
        this.refreshRedefinitions();
        if (this.timer) {
            this.timer.Stop();
            this.timer = null;
        }
        if (this.passJob) {
            this.passAgain = true;
            return;
        }
        /* EvalTask imports giacflow (a task has only the libraries its file
         * imports), so without the library it cannot load */
        if (this.passHere || typeof EvalTask === "undefined" ||
            typeof GiacFlow === "undefined") {
            this.recalculateHere();
            return;
        }

        /* A formula and a paragraph take their height from the evaluation;
         * when nothing was pending, that derived change is not an edit and
         * must not become an undo step of its own. */
        const clean = this.snapshot() === this.committed;
        /* a new pass takes the definitions the scenes would read */
        this.cancelScenes();
        let message;
        try {
            message = Engine.passMessage(this.document);
        } catch (error) {
            this.recalculateHere();
            return;
        }
        const task = new EvalTask();
        const job = { task: task, inputs: this.passInputs(), clean: clean };
        task.Done = (answer) => this.passDone(job, answer, "");
        task.Error = (why) => this.passDone(job, null, why);
        try {
            task.Start(message);
        } catch (error) {
            Logger.Warning("math-papper: the paper is evaluated in the window: " +
                           Engine.message(error));
            this.passHere = true;
            this.recalculateHere();
            return;
        }
        this.passJob = job;
        this.passAgain = false;
        Engine.passing = true;
        this.updateStatus();
    }

    /* What a pass reads: every region's inputs, and the precision.  A move or
     * a resize is not among them. */
    passInputs() {
        return JSON.stringify([this.document.precision,
                               this.document.regions.map(Document.regionKey)]);
    }

    /* A worker answered.  Its answer is applied when the inputs it was asked
     * about are still the paper's; otherwise another pass starts and the
     * waiters (`whenCalculated`) wait for that one. */
    passDone(job, answer, why) {
        if (this.passJob !== job)
            return;
        this.passJob = null;
        Engine.passing = false;
        if (this.closing)
            return;
        if (!answer || answer.unavailable) {
            Logger.Warning("math-papper: the paper is evaluated in the window" +
                           (why ? ": " + why : ": the worker did not answer"));
            this.passHere = true;
            this.recalculateHere();
            return;
        }
        if (this.passInputs() !== job.inputs) {
            this.recalculate();
            return;
        }
        Engine.forget();
        Engine.applyPass(this.document, answer);
        this.queueScenes(this.engine.sceneWork(this.document));
        this.calculated(job.clean);
    }

    /* The pass on this thread, for where a worker cannot do it. */
    recalculateHere() {
        this.cancelScenes();
        const clean = this.snapshot() === this.committed;
        this.engine.evaluateDocument(this.document);
        this.calculated(clean);
    }

    /* `fn` once the paper's results are its inputs': now, or when the pass
     * under way, or the one pending, is applied.  Printing and the PDF read
     * results, and so do the debug captures. */
    whenCalculated(fn) {
        if (!this.passJob && !this.sceneWork.length && !this.sceneLater.length) {
            fn();
            return;
        }
        this.passWaiters = (this.passWaiters || []).concat([fn]);
        /* No pass to wait for: the deferred scenes are exactly what a print,
         * an export or a capture needs, so build them now. */
        if (!this.passJob)
            this.forceScenes();
    }

    /* A region's editor shows its region's results. */
    presentView(view) {
        if (view.stub)
            return;
        view.stale = false;
        const type = view.data.type;
        if (type === "math" || type === "solve" || type === "ode" ||
            type === "data" || type === "matrix")
            view.Present(view.data);
        else if (type === "plot")
            view.Redraw();
    }

    /* What every pass ends with, wherever it ran. */
    calculated(clean) {
        this.fitSheetGeometry();
        if (clean) {
            this.committed = this.snapshot();
            if (this.currentState)
                this.currentState.text = this.committed;
        }

        /* The inputs each region had when its result was made, so a later
         * edit can show that the result is old while the automatic
         * calculation is off. */
        for (let i = 0; i < this.document.regions.length; i++) {
            const region = this.document.regions[i];
            region.evaluatedKey = Document.resultKey(region);
        }

        /* The views are the in-place editors, hidden until one is opened:
         * the one open now shows the new result, the others when they open
         * (`presentView`) -- presenting thirty hidden editors was a quarter
         * of a second of every pass. */
        for (let i = 0; i < this.views.length; i++) {
            const view = this.views[i];
            view.stale = true;
            if (this.sheetEdit && this.sheetEdit.view === view)
                this.presentView(view);
        }
        if (this.settingsView)
            this.presentView(this.settingsView);
        this.renderPageView();
        this.updateSelectionInfo();
        this.updateStatus();

        if (!this.sceneWork.length)
            this.finishScenes();
    }

    runWaiters() {
        const waiters = this.passWaiters || [];
        this.passWaiters = [];
        for (const fn of waiters)
            fn();
    }

    /* A 3D scene takes from a few tenths of a second to one, and a paper may
     * have several: they are built one per turn of the main loop, those near
     * the view first, with the sheet drawn between two, so the window answers
     * between them.  A plot waiting for its scene says so (`scenePending`).
     * The gap is a frame and not 0 ms: a timer is at the main loop's default
     * priority and GTK paints below it, so a chain of 0 ms timers would hold
     * the sheet unpainted until the last scene.
     *
     * Only the scenes on the pages the view shows (and one view above and
     * below, `sheetShown`) are queued now; the rest wait in `sceneLater` for
     * a scroll that brings their page near, or for a print, an export or a
     * capture, which need every scene. */
    queueScenes(work) {
        const shown = this.sheetShown();
        this.sceneWork = [];
        this.sceneLater = [];
        for (const job of work) {
            const geometry = Document.geometryOf(job.region);
            if (geometry && geometry.page >= shown.first && geometry.page <= shown.last)
                this.sceneWork.push(job);
            else
                this.sceneLater.push(job);
            job.region.scenePending = true;
        }
        this.nextScene();
    }

    /* The deferred jobs whose page the view shows move to `sceneWork`; true
     * when any did and the next turn was started. */
    resumeScenes() {
        if (!this.sceneLater.length)
            return false;
        const shown = this.sheetShown();
        const later = [];
        let moved = false;
        for (const job of this.sceneLater) {
            const geometry = Document.geometryOf(job.region);
            if (geometry && geometry.page >= shown.first && geometry.page <= shown.last) {
                this.sceneWork.push(job);
                moved = true;
            } else {
                later.push(job);
            }
        }
        this.sceneLater = later;
        if (moved)
            this.nextScene();
        return moved;
    }

    /* Printing, exporting and a capture need every scene, including the ones
     * no page of the view shows. */
    forceScenes() {
        if (!this.sceneLater.length)
            return false;
        this.sceneWork = this.sceneWork.concat(this.sceneLater);
        this.sceneLater = [];
        this.nextScene();
        return true;
    }

    /* The last active scene was built: a waiter (`whenCalculated`) needs the
     * deferred ones too, so they are built now; otherwise the visible
     * bitmaps are made and the deferred scenes keep waiting for a scroll. */
    finishScenes() {
        if (this.passWaiters.length && this.sceneLater.length) {
            this.forceScenes();
            return;
        }
        this.updateStatus();
        this.runWaiters();
        this.warmSheet();
    }

    nextScene(delay) {
        if (this.sceneTimer || (!this.sceneWork.length && !this.sceneLater.length))
            return;
        this.sceneTimer = Timer.After(delay || 20, () => {
            this.sceneTimer = null;
            if (this.closing)
                return;
            if (this.scrolling()) {
                this.nextScene(150);
                return;
            }
            if (!this.sceneWork.length && this.resumeScenes())
                return;
            if (!this.sceneWork.length) {
                this.finishScenes();
                return;
            }
            const shown = this.sheetShown();
            let at = this.sceneWork.findIndex((job) => {
                const geometry = Document.geometryOf(job.region);
                return geometry && geometry.page >= shown.first &&
                       geometry.page <= shown.last;
            });
            if (at < 0)
                at = 0;
            const job = this.sceneWork.splice(at, 1)[0];
            job.region.scenePending = false;
            this.startScene(job);
        });
    }

    /* One scene, in a worker: `SceneTask` builds it with the paper's
     * functions, and answers `Scene3D.toData`; the window compiles it
     * again.  A worker that does not answer, or a failed answer, builds
     * that one here as before. */
    startScene(job) {
        const task = new SceneTask();
        job.task = task;
        job.cancelled = false;
        job.done = false;
        Engine.sceneTasks++;
        const finish = (fallback, why) => {
            if (job.done)
                return;
            job.done = true;
            Engine.sceneTasks--;
            if (job.cancelled || this.closing)
                return;
            job.task = null;
            if (why)
                Logger.Warning("math-papper scene worker: " + why);
            if (fallback)
                Engine.buildScene(job.region, job.dependencyKey);
            PageCanvas.Redraw();
            this.updateStatus();
            if (this.sceneWork.length || this.sceneLater.length) {
                this.nextScene();
                return;
            }
            this.finishScenes();
        };
        task.Done = (answer) => {
            if (answer && !answer.unavailable) {
                try {
                    const scene = Scene3D.fromData(answer.scene);
                    job.region.scene = scene;
                    job.region.error = answer.error || "";
                    job.region.cache = Engine.makeCache(job.region, "plot3d",
                                                        job.dependencyKey);
                    finish(false, "");
                    return;
                } catch (error) {
                    finish(true, "the scene did not come back: " + Engine.message(error));
                    return;
                }
            }
            finish(true, "the scene worker is unavailable");
        };
        task.Error = (why) => finish(true, why);
        /* SceneTask imports giacflow (a task has only the libraries its file
         * imports): without the library the scene is the window's */
        if (typeof GiacFlow === "undefined") {
            finish(true, "");
            return;
        }
        try {
            task.Start(Engine.sceneRequest(job.region));
        } catch (error) {
            finish(true, Engine.message(error));
        }
    }

    /* Scrolling to a 3D plot drew its bitmap then: a few tenths of a second
     * each, a second on the debug runtime, in the middle of the scroll.  Once
     * the pass and its scenes are done and the sheet is idle, the bitmaps of
     * the plots on the pages the view shows -- and one view above and below --
     * are made one per turn; a plot further away waits for the scroll that
     * brings its page near, which starts these turns again.  A draw then
     * finds its bitmap.  A pass, a zoom or a resize under way waits for its
     * end, which starts the turns again. */
    warmSheet(delay) {
        if (this.warmTimer || this.closing || !this.document || !PageSurface.Visible)
            return;
        if (this.passJob || this.sceneWork.length || this.zoomTimer || this.sheetResize)
            return;
        this.warmTimer = Timer.After(delay || 20, () => {
            this.warmTimer = null;
            if (this.passJob || this.sceneWork.length || this.zoomTimer ||
                this.sheetResize || this.closing)
                return;
            if (this.scrolling()) {
                this.warmSheet(150);
                return;
            }
            /* a scroll brought a deferred scene's page near: build it, and
             * the bitmaps wait for the scene turns to end */
            if (this.resumeScenes())
                return;
            if (this.warmOne()) {
                /* the plot may be in view, drawn as waiting for this */
                PageCanvas.Redraw();
                this.warmSheet();
            }
        });
    }

    /* The nearest plot with no bitmap at this zoom **on a page the view
     * shows**, and false when there is none left -- a plot further away is
     * made when a scroll brings its page into `sheetShown`, so opening a long
     * paper does not raster the whole of it. */
    warmOne() {
        const shown = this.sheetShown();
        const middle = (shown.first + shown.last) / 2;
        const pixels = this.sheetZoom() * (Screen.Scale > 0 ? Screen.Scale : 1);
        const plots = [];
        this.document.regions.forEach((region, i) => {
            const geometry = Document.geometryOf(region);
            if (region.type === "plot3d" && region.scene && geometry &&
                geometry.page >= shown.first && geometry.page <= shown.last &&
                !(this.sheetEdit && this.sheetEdit.index === i))
                plots.push({ region: region, geometry: geometry,
                             distance: Math.abs(geometry.page - middle) });
        });
        plots.sort((a, b) => a.distance - b.distance);
        for (const plot of plots)
            if (Pdf.prepareSheet(plot.region, plot.geometry.width,
                                 this.document.mathStyles,
                                 this.document.textStyles, pixels))
                return true;
        return false;
    }

    /* A new pass is about to reset the calculator: the scenes not built yet
     * are left for the pass after it, which finds them uncached. */
    cancelScenes() {
        if (this.sceneTimer) {
            this.sceneTimer.Stop();
            this.sceneTimer = null;
        }
        if (this.warmTimer) {
            this.warmTimer.Stop();
            this.warmTimer = null;
        }
        for (const job of this.sceneWork) {
            job.region.scenePending = false;
            job.cancelled = true;
            if (job.task) {
                job.task.Stop({ KillAfter: 0 });
                job.task = null;
            }
        }
        for (const job of this.sceneLater) {
            job.region.scenePending = false;
            job.cancelled = true;
            if (job.task) {
                job.task.Stop({ KillAfter: 0 });
                job.task = null;
            }
        }
        this.sceneWork = [];
        this.sceneLater = [];
    }

    edited() {
        if (this.readOnly)
            return;
        this.findHit = null;
        if (this.document) {
            const title = Document.titleRegion(this.document);
            if (title && this.document.title !== title.source)
                this.document.title = title.source || "";
            Pdf.refreshToc(this.document);
        }
        this.dirty = true;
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
        return this.document.toJSON();
    }

    restore(text) {
        this.document = Document.parse(text);
        this.rebuild();
        this.recalculate();
        this.committed = this.snapshot();
        if (this.currentState)
            this.currentState.text = this.committed;
        this.dirty = true;
        this.updateUndo();
    }

    /* One undo step, from the document as the last step left it
     * (`committed`) to the document as it is.  The step's "before" is never
     * a fresh snapshot: a change that recorded no step of its own -- a
     * settings dialog, a sidebar field, text typed in place -- is folded into
     * the next step instead of being dropped by a later Undo/Redo that
     * restores a snapshot taken without it.  Each state is one object shared
     * with the step beside it, so a step holds one snapshot and not two. */
    commit(text) {
        if (this.readOnly)
            return false;
        const after = this.snapshot();
        if (after === this.committed)
            return false;
        const before = this.currentState || { text: this.committed };
        const next = { text: after };
        this.committed = after;
        this.currentState = next;
        /* Add's first callback is the redo, the second the undo. */
        this.undo.Add(text, () => {
            this.currentState = next;
            this.restore(next.text);
        }, () => {
            this.currentState = before;
            this.restore(before.text);
        });
        this.updateUndo();
        this.schedulePages();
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
        if (!this.canEdit()) return;
        this.flushEdits();
        const make = PaperForm.regionDefaults.get(type);
        if (!make)
            return;
        const data = make();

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

    /* Insert a table of contents: an ordinary text region whose source is
     * generated from the paper's title, headings and tags on every rebuild. */
    insertToc() {
        if (!this.canEdit() || !this.document)
            return;
        this.flushEdits();
        const data = { type: "text", source: "", style: "body",
                       align: "left", rich: true, toc: true,
                       tocTitle: "Contents" };
        this.document.regions.push(data);
        Pdf.refreshToc(this.document);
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
            data.height = Math.max(30, Pdf.height(data, data.width, null,
                                                  this.document.textStyles));
            this.sheetInsert = null;
        } else {
            this.placeNewRegion(data);
        }
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit("Insert a table of contents");
        const index = this.document.regions.indexOf(data);
        this.pageSelection = index;
        this.renderPageView();
        this.revealRegion(index);
        this.Status.Text = "Table of contents inserted; it follows the headings and tags";
    }

    MnuInsertToc_Click() { this.insertToc(); }

    copyRegion(view) {
        const text = Document.regionPayload(view.data);
        if (!text)
            return;
        Clipboard.Copy(text);
        this.Status.Text = "Copied a region";
    }

    /* The selected region as a PNG on the clipboard, at twice its page size:
     * a graph, a text, a formula, a table, a matrix, a solve/ODE block or an
     * image.  A data region is its chart, not the table and summary above it. */
    copyRegionImage(region) {
        if (!region || !this.document || region.type === "pagebreak")
            return;
        const geometry = Document.geometryOf(region);
        let width = geometry ? geometry.width : 480;
        let height = geometry ? geometry.height : 300;
        if (region.type === "data")
            height = 280;
        else if (region.type === "ode")
            height = 260;
        else if (!(height > 0))
            height = 300;
        this.flushEdits();
        this.recalculate();
        this.whenCalculated(() => {
            try {
                const bitmap = Pdf.regionBitmap(this.document, region, width,
                                                height, 2, this.engine);
                Clipboard.CopyImage(bitmap.ToPng());
                this.Status.Text = "Copied the region as an image";
            } catch (error) {
                Message.Error("Could not copy the region: {0}", error.message);
            }
        });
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
        const selected = this.selectedView();
        if (selected) {
            BtnCopyPage.Tooltip = "Copy the selected region";
            return;
        }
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

    currentPageNumber() {
        if (this.pageSelection >= 0 && this.document) {
            const geometry = Document.geometryOf(this.document.regions[this.pageSelection]);
            if (geometry)
                return geometry.page;
        }
        return this.document ? this.pageAtTop() : 1;
    }

    /* The page at the top of the viewport: what the status and the Pages
     * thumbnails mean by "now", whether or not a region is selected. */
    pageAtTop() {
        if (!this.document)
            return 1;
        const size = this.sheetSize();
        const stride = size.height * this.sheetZoom() + size.gap;
        const pages = Math.max(1, Pdf.pageCount(this.document));
        const y = Scroll.ScrollY + 20;
        /* **A page top is a fraction of a pixel away from the scroll's
         * integer position.** `sheetPageY` is fractional and `ScrollY` is
         * read back rounded, so a scroll exactly at a page's top can land
         * 0.04 px above it -- and `floor` then answered the page before.
         * A page whose top is within a pixel of the reference line is the
         * page in view. */
        return Math.max(1, Math.min(pages,
                   Math.floor((y - size.pad + 1) / stride) + 1));
    }

    pasteRegion() {
        if (!this.canEdit()) return;
        const pasteText = () => Clipboard.Paste(
            (text) => this.pasteTextPayload(text));
        try {
            /* An image first: a clipboard with text answers null here, and a
             * clipboard with a picture never calls Paste. */
            Clipboard.PasteImage((bytes) => {
                if (bytes)
                    this.pasteImage(bytes);
                else
                    pasteText();
            });
        } catch (error) {
            pasteText();
        }
    }

    pastePoint() {
        if (this.sheetInsert)
            return { page: this.sheetInsert.page,
                     x: this.sheetInsert.x, y: this.sheetInsert.y };
        return this.dropPoint();
    }

    pasteImage(bytes) {
        if (!this.canEdit()) return;
        try {
            this.insertImageBytes(bytes, "Pasted image", this.pastePoint(),
                                  "Paste an image", false);
            this.Status.Text = "Pasted an image";
        } catch (error) {
            Message.Error("Could not paste the image: {0}", error.message);
        }
    }

    looksLikeTable(text) {
        const source = String(text === undefined || text === null
                              ? "" : text);
        if (!source.trim())
            return false;
        const table = Data.parse(source.split("\t").join(","));
        return table.headers.length > 1 && table.rows.length > 0;
    }

    pasteTextPayload(text) {
        if (!this.canEdit()) return;
        let regions = Document.pageFromPayload(text);
        if (!regions) {
            const region = Document.regionFromPayload(text);
            regions = region ? [region] : null;
        }
        if (!regions || !regions.length) {
            if (this.looksLikeTable(text)) {
                this.insertDataSource(text.split("\t").join(","),
                                      this.pastePoint(), "Paste a table");
                this.Status.Text = "Pasted a table";
                return;
            }
            this.Status.Text = "The clipboard does not hold a Math Papper region";
            return;
        }

        this.flushEdits();
        /* A region copied from a longer paper keeps its page, which may
         * not exist here: bring the whole payload to the page on screen
         * instead of leaving blank sheets between it and the view. */
        const pages = Math.max(1, Pdf.pageCount(this.document));
        let first = Infinity;
        for (let i = 0; i < regions.length; i++) {
            const geometry = Document.geometryOf(regions[i]);
            if (geometry && geometry.page < first)
                first = geometry.page;
        }
        const shift = first !== Infinity && first > pages
                    ? this.currentPageNumber() - first : 0;
        for (let i = 0; i < regions.length; i++) {
            const page = this.pageSize();
            const geometry = Document.geometryOf(regions[i]);
            if (geometry && shift)
                regions[i].page = geometry.page + shift;
            Document.nudgeGeometry(regions[i], 12, 12,
                                   page.width, page.height);
            /* A tag names one region: a pasted copy that repeats one already
             * here arrives without it. */
            const tag = Document.tagValue(regions[i].tag);
            if (tag && Document.documentTags(this.document).indexOf(tag) >= 0)
                delete regions[i].tag;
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
    }

    duplicateRegion(view) {
        const at = this.document.regions.indexOf(view.data);
        if (at < 0)
            return;

        this.flushEdits();
        const copy = Document.cloneRegion(view.data);
        if (!copy)
            return;
        /* A tag names one region, and one table of contents is the paper's;
         * the copy is ordinary prose. */
        delete copy.tag;
        delete copy.toc;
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
            this.setReadOnly(this.exampleFiles &&
                             this.exampleFiles.indexOf(path) >= 0, path);
            this.Status.Text = "Opened " + path;
            this.rememberRecent(path);
            if (document.dropped && document.dropped.length)
                this.warnDropped(document.dropped);
            Timer.After(150, () => this.offerRecovery());
            return true;
        } catch (error) {
            Message.Error("Could not open {0}: {1}", path, error.message);
            return false;
        }
    }

    /* An example opens read-only; Edit makes an untitled copy that can be
     * changed and saved without touching the shipped file. */
    setReadOnly(on, path) {
        this.readOnly = on === true;
        this.examplePath = this.readOnly ? (path || "") : "";
        this.showReadOnlyBar(this.readOnly);
        this.updateTitle();
        this.updateStatus();
    }

    /* The bar between the toolbars and the paper, shown while a shipped
     * example is open: the whole paper is read-only, not one button's worth,
     * so the reason is written out where it is seen (see `canEdit`). */
    showReadOnlyBar(on) {
        if (this.ReadOnlyBar)
            this.ReadOnlyBar.Visible = on === true;
    }

    BtnEditExample_Click() { this.editExampleCopy(); }

    editExampleCopy() {
        if (!this.readOnly || !this.document)
            return;
        const copy = Document.parse(this.document.toJSON());
        this.newDocument(copy, "");
        this.readOnly = false;
        this.examplePath = "";
        this.dirty = true;
        this.showReadOnlyBar(false);
        this.updateTitle();
        this.updateStatus();
        this.Status.Text = "Editing a copy of the example";
    }

    /* Whether an action may change the paper; a read-only example says why. */
    canEdit() {
        if (!this.readOnly)
            return true;
        this.Status.Text = "This example is read-only; use Edit a copy to change it";
        return false;
    }

    /* A paper may hold a region kind this build does not know: it is left
     * out, and this is the difference between losing it and being told. */
    warnDropped(dropped) {
        const parts = [];
        for (let i = 0; i < dropped.length; i++) {
            const item = dropped[i];
            parts.push("region " + (item.index + 1) +
                       (item.type ? " (" + item.type + ")" : ""));
        }
        Message.Warning("{0} region{1} could not be read and {2} left out: {3}. " +
                        "The file is unchanged until you save this paper.",
                        dropped.length, dropped.length === 1 ? "" : "s",
                        dropped.length === 1 ? "was" : "were",
                        parts.join(", "));
    }

    save(path) {
        if (this.readOnly && path === this.examplePath) {
            this.Status.Text = "This example is read-only; use Edit a copy";
            return;
        }
        try {
            const wasUntitled = !this.path;
            this.flushEdits();
            this.recalculate();
            const title = Document.titleRegion(this.document);
            this.document.title = title ? (title.source || "") : "";
            File.Save(path, this.document.toJSON());
            this.path = path;
            if (this.readOnly) {
                this.readOnly = false;
                this.examplePath = "";
                this.showReadOnlyBar(false);
            }
            this.dirty = false;
            this.updateTitle();
            Recovery.clear(path);
            if (wasUntitled)
                Recovery.clearUntitled(this.untitledName);
            this.undo.MarkClean();
            this.updateUndo();
            this.Status.Text = "Saved " + path;
            this.rememberRecent(path);
        } catch (error) {
            Message.Error("Could not save {0}: {1}", path, error.message);
        }
    }

    /* The timer's turn: the unsaved document beside the paper, or in the
     * cache when the paper has never been saved.  A write that fails is
     * retried on the next turn, and the next save or close removes it. */
    autosave() {
        if (this.closing || !this.document || !this.dirty || this.readOnly)
            return;
        if (this.path)
            Recovery.write(this.document, this.path);
        else
            Recovery.writeUntitled(this.document, this.untitledName);
    }

    /* Forget the copy of the paper that is about to be replaced or closed. */
    forgetRecovery() {
        if (this.path)
            Recovery.clear(this.path);
        else
            Recovery.clearUntitled(this.untitledName);
    }

    /* A copy in the cache means the last run ended with an unsaved paper:
     * read it, remove it, and ask. */
    offerUntitledRecovery() {
        if (this.captureDirectory || this.mathmlPath || this.pdfPath ||
            this.checkFlag)
            return;
        const files = Recovery.untitledFiles();
        if (!files.length)
            return;
        files.sort((a, b) => {
            const left = File.Info(a), right = File.Info(b);
            const at = left ? new Date(left.Modified).getTime() : 0;
            const bt = right ? new Date(right.Modified).getTime() : 0;
            return bt - at;
        });
        for (let i = 0; i < files.length; i++) {
            const name = Path.Name(files[i]);
            const document = Recovery.readUntitled(name);
            Recovery.clearUntitled(name);
            if (!document)
                continue;
            Confirm.Ask(Locale.Text("There is an autosaved copy of a paper that was never saved. Recover it?"),
                        () => {
                if (this.closing)
                    return;
                this.newDocument(document, "");
                this.dirty = true;
                Recovery.writeUntitled(this.document, this.untitledName);
                this.updateTitle();
                this.Status.Text = "Recovered an unsaved paper";
            }, { Title: "Recover an unsaved paper", Accept: "Recover",
                 Cancel: "Discard" });
            return;
        }
    }

    /* A copy that is there when a paper opens means the last run did not
     * save: read it, remove it, and ask.  A cancel keeps the paper as it is;
     * the copy is gone either way, because the question was asked. */
    offerRecovery() {
        if (this.closing || this.readOnly || this.captureDirectory ||
            this.mathmlPath || this.pdfPath || this.checkFlag || !this.path ||
            !Recovery.exists(this.path))
            return;
        const path = this.path;
        const document = Recovery.read(path);
        Recovery.clear(path);
        if (!document)
            return;
        Confirm.Ask(Locale.Text("There is an autosaved copy of {0} with changes that were not saved. Recover them?",
                                Path.Name(path)),
                    () => {
            if (this.closing)
                return;
            this.newDocument(document, path);
            this.dirty = true;
            Recovery.write(this.document, path);
            this.Status.Text = "Recovered " + Path.Name(path);
            this.updateStatus();
        }, { Title: "Recover autosaved changes", Accept: "Recover",
             Cancel: "Discard" });
    }

    /* File > Export as LaTeX and as MathML: the paper with its results, so
     * once the pass and its scenes are done. */
    latex(path) {
        this.exportText(path, "LaTeX", () => Latex.document(this.document));
    }

    mathml(path) {
        this.exportText(path, "MathML", () => Mathml.document(this.document));
    }

    exportText(path, kind, write) {
        this.recalculate();
        this.whenCalculated(() => {
            try {
                File.Save(path, write());
                this.Status.Text = "Wrote " + kind + " to " + path;
            } catch (error) {
                Message.Error("Could not write the {0} file {1}: {2}", kind, path,
                              error.message);
            }
        });
    }

    pdf(path) {
        this.recalculate();
        this.whenCalculated(() => {
            try {
                const pages = Pdf.write(path, this.document, this.engine);
                this.Status.Text = "Wrote " + pages + " page" + (pages === 1 ? "" : "s") +
                                   " to " + path;
            } catch (error) {
                Message.Error("Could not write the PDF {0}: {1}", path, error.message);
            }
        });
    }

    /* One page as a PNG at 2x (144 dpi): the page the PDF draws, no file in
     * between except the one asked for. */
    png(path, page) {
        this.recalculate();
        this.whenCalculated(() => {
            try {
                const bitmap = Pdf.pageBitmap(this.document, page, 2, this.engine);
                bitmap.Save(path);
                this.Status.Text = "Wrote page " + page + " to " + path;
            } catch (error) {
                Message.Error("Could not write the PNG {0}: {1}", path, error.message);
            }
        });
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
        let at = this.views.findIndex((v) => v.data === region);
        if (at < 0) {
            this.rebuild();
            at = this.views.findIndex((v) => v.data === region);
        }
        const view = at >= 0 ? this.viewAt(at) : null;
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

    /* The sheet's view follows the window's width, and a narrow window may
     * clamp the divider: both the page and the palette are remeasured. */
    Form_Resize() {
        if (this.document)
            this.renderPageView();
        this.fitPalette();
    }

    /* --------------------------------------------------------------- sheet */

    applyPageView() {
        if (!this.document)
            return;
        BtnZoomMenu.Text = Math.round((this.pageZoom || 1) * 100) + "%";
        Regions.Visible = false;
        PageSurface.Visible = true;
        this.updatePalette();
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
        this.MnuViewMargins.Value = Document.marginGuidesOf(this.document);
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

    /* What the sheet's canvas was really given.  `Width` is the minimum the
     * Scroller is handed (the sheet's own); the fixed surface is centred in
     * the view at that width, and the drawing and every hit test work in the
     * canvas's own coordinates.  `Bounds()` answers the allocation once it
     * has been laid out. */
    canvasWidth() {
        const bounds = PageCanvas.Bounds();
        return bounds && bounds.Width > 0 ? bounds.Width : PageCanvas.Width;
    }

    sheetX0() {
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        return Math.max(size.pad,
                        (this.canvasWidth() - size.width * zoom) / 2);
    }

    sheetPageY(page) {
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        return size.pad + (page - 1) * (size.height * zoom + size.gap);
    }

    /* A formula is as wide and as tall as its ink, not as wide as the page:
     * its selectable rectangle follows the source and the result, drawn
     * beside the `=` or, for an error, under it.  The page's own drawing
     * records the box it drew with (`region.inkBox`, in page points, from
     * Pdf.mathInk), so the box, the drawing and the hit area are one shape;
     * before the first paint, Pdf.mathInkSize estimates it.  Three points of
     * air, and no more: a formula is boxed as it is set. */
    regionContent(region) {
        if (region.type !== "math")
            return null;
        try {
            const size = region.inkBox || Pdf.mathInkSize(
                Pdf.mathInk(region, this.document.mathStyles));
            if (!(size.width > 0))
                return null;
            return { width: size.width + 3, height: size.height + 3 };
        } catch (error) {
            return null;
        }
    }

    /* What a region being moved or resized is drawn to: the page, its
     * margins and first line, the other regions on the page as they are
     * shown, the squared paper when it is on, and six screen pixels of
     * reach at the present zoom. */
    snapContext(index) {
        const region = this.document.regions[index];
        const page = Document.geometryOf(region).page;
        const others = [];
        for (let i = 0; i < this.document.regions.length; i++) {
            if (i === index || this.document.regions[i].type === "pagebreak")
                continue;
            const rect = this.regionRect(i);
            if (rect && rect.page === page)
                others.push(rect);
        }
        const grid = Document.gridOf(this.document);
        return {
            page: this.pageSize(),
            margins: this.pageMargins(),
            contentTop: Document.contentTop(this.document),
            threshold: 6 / this.sheetZoom(),
            gap: 8,
            grid: grid.show ? Document.pointsFromMillimeters(grid.size) : 0,
            others: others
        };
    }

    /* The arrows move the selected region a point at a time, ten with
     * Shift; a run of presses is one undo step. */
    nudgeSelected(dx, dy) {
        const indices = this.selectedIndices();
        if (!indices.length)
            return false;
        const page = this.pageSize();
        if (!this.nudging) {
            this.flushEdits();
            this.nudging = true;
        }
        let moved = 0;
        for (const index of indices) {
            const region = this.document.regions[index];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak")
                continue;
            Document.moveRegion(region, geometry, dx, dy, page,
                                this.regionLeastWidth(region,
                                                      geometry.width));
            moved++;
        }
        if (!moved)
            return false;
        this.dirty = true;
        this.renderPageView();
        this.updateSelectionInfo();
        const primary = this.document.regions[this.pageSelection];
        this.Status.Text = (moved > 1 ? moved + " regions"
                                      : "Region " + (this.pageSelection + 1)) +
                           " · " +
                           Math.round(primary.x * 10) / 10 + ", " +
                           Math.round(primary.y * 10) / 10;
        if (this.nudgeTimer)
            this.nudgeTimer.Stop();
        this.nudgeTimer = Timer.After(700, () => {
            this.nudgeTimer = null;
            this.nudging = false;
            this.commit("Move a region");
        });
        return true;
    }

    /* Ctrl+arrows turn a selected 3D plot as dragging its preview does
     * (Left/Right about z, Up/Down its elevation), 5° at a time, 15° with
     * Shift; Ctrl+Home goes back to the automatic view.  While the keys
     * repeat the figure is drawn as a draft, straight to the sheet; a run
     * of presses is one undo step. */
    turnSelected(drz, drx, automatic) {
        const index = this.pageSelection;
        const region = this.document.regions[index];
        if (!region || region.type !== "plot3d" || !region.scene)
            return false;
        if (!this.turning) {
            this.flushEdits();
            this.turning = true;
        }
        if (automatic) {
            delete region.view;
        } else {
            const rotation = Plot3D.chooseView(region.scene, region);
            region.view = Document.plot3dView({ rotation: [rotation[0] + drx, rotation[1] + drz] });
        }
        region._plot3dTurning = !automatic;
        this.dirty = true;
        PageCanvas.Redraw();
        const shown = Plot3D.chooseView(region.scene, region);
        this.Status.Text = "3D plot " + (index + 1) + " · " +
                           (region.view ? "view " + shown[0] + "°, " + shown[1] + "°"
                                        : "automatic view");
        if (this.turnTimer)
            this.turnTimer.Stop();
        this.turnTimer = Timer.After(automatic ? 1 : 500, () => {
            this.turnTimer = null;
            this.turning = false;
            region._plot3dTurning = false;
            PageCanvas.Redraw();
            this.commit("Turn a 3D plot");
        });
        return true;
    }

    /* The width a region cannot do without while it is moved: a formula's
     * drawn width, a paragraph's longest line; a plot or a table all of it. */
    regionLeastWidth(region, width) {
        if (region.type === "math") {
            const content = this.regionContent(region);
            return content ? Math.min(width, Math.max(60, content.width)) : width;
        }
        if (region.type === "text") {
            try {
                return Math.min(width, Math.max(40,
                    Pdf.textNaturalWidth(region, this.document.textStyles) + 2));
            } catch (error) {
                return width;
            }
        }
        return width;
    }

    regionRect(index) {
        const region = this.document.regions[index];
        const geometry = Document.geometryOf(region);
        if (!geometry)
            return null;
        let width = geometry.width;
        let height = geometry.height;
        const content = this.regionContent(region);
        if (content) {
            width = Math.max(60, content.width);
            height = Math.max(12, content.height);
        }
        return { page: geometry.page, x: geometry.x, y: geometry.y,
                 width: width, height: height };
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

    /* The box a selected region is drawn with -- two pixels out from its
     * rectangle, a 1.5px stroke -- and the four bands that fill the same
     * edge.  The page strokes the box under the region's editor; the editing
     * ring is above the editor, where the painter cannot draw, so it fills
     * those bands instead of stroking.  Both use this one definition. */
    selectionBox(rect) {
        return { x: rect.x - 2, y: rect.y - 2,
                 width: rect.width + 4, height: rect.height + 4,
                 lineWidth: 1.5 };
    }

    selectionBands(box) {
        const half = box.lineWidth / 2;
        const t = Math.ceil(box.lineWidth) + 1;
        const left = Math.floor(box.x - half);
        const top = Math.floor(box.y - half);
        const right = Math.ceil(box.x + box.width + half);
        const bottom = Math.ceil(box.y + box.height + half);
        return [
            { x: left, y: top, width: right - left, height: t },
            { x: left, y: bottom - t, width: right - left, height: t },
            { x: left, y: top + t, width: t, height: bottom - top - 2 * t },
            { x: right - t, y: top + t,
              width: t, height: bottom - top - 2 * t }
        ];
    }

    renderPageView() {
        if (!this.document)
            return;
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        const pages = this.sheetPages();
        /* **As wide as the sheet, not as the view.** The Scroller hands its
         * child its minimum width, and the fixed surface is centred in the
         * view at that width, so the sheet's own width still centres the page
         * and lets the divider move. A minimum as wide as the view left the
         * Split nothing to give and froze the sidebar. */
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
        /* Every sheet is a white page, but only those near the view carry
         * their regions; scrolling to the next draws it (`Scroll_Scroll`). */
        const shown = this.sheetShown(pages);
        this.sheetDrawn = shown;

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
            if (Document.marginGuidesOf(this.document))
                this.drawMarginGuides(p, zoom);

            if (page < shown.first || page > shown.last) {
                p.Pop();
                continue;
            }

            /* A 3D plot paints a bitmap of itself at this resolution. */
            Pdf.sheetPixels = zoom * (Screen.Scale > 0 ? Screen.Scale : 1);
            Pdf.sheetQuick = !!this.sheetResize || !!this.zoomTimer;
            Pdf.sheetWait = this.scrolling();
            Plane.defer = (key, request) => this.planeDefer(key, request);
            try {
                for (let i = 0; i < this.document.regions.length; i++) {
                    const region = this.document.regions[i];
                    const geometry = Document.geometryOf(region);
                    if (!geometry || region.type === "pagebreak" ||
                        geometry.page !== page)
                        continue;
                    if (this.sheetEdit && this.sheetEdit.index === i)
                        continue;
                    if (this.findHit && this.findHit.index === i &&
                        region.type === "text") {
                        const layout = Pdf.textLayout(region, geometry.width,
                                                      this.document.textStyles);
                        const boxes = Pdf.textSelection(layout, this.findHit.start,
                                                        this.findHit.end);
                        p.Color = "rgba(255, 214, 0, 0.40)";
                        for (let b = 0; b < boxes.length; b++) {
                            p.Rectangle(geometry.x + boxes[b].x,
                                        geometry.y + boxes[b].y,
                                        Math.max(1, boxes[b].width),
                                        boxes[b].height);
                            p.Fill();
                        }
                    }
                    Pdf.draw(p, region, geometry.y, geometry.width, this.engine,
                             geometry.x, this.document.mathStyles,
                             this.document.textStyles);
                }
            } finally {
                Pdf.sheetPixels = 0;
                Pdf.sheetQuick = false;
                Pdf.sheetWait = false;
                Plane.defer = null;
            }

            if (this.sheetCrop && this.sheetCrop.page === page) {
                const box = this.sheetCrop.box;
                const left = Math.min(box.x0, box.x1);
                const top = Math.min(box.y0, box.y1);
                const right = Math.max(box.x0, box.x1);
                const bottom = Math.max(box.y0, box.y1);
                if (right - left > 1 && bottom - top > 1) {
                    p.Color = "#e01b24";
                    p.LineWidth = 1 / zoom;
                    p.LineDash = [4 / zoom, 3 / zoom];
                    p.Rectangle(left, top, right - left, bottom - top);
                    p.Stroke();
                    p.LineDash = [];
                    const size = 7 / zoom;
                    const midX = (left + right) / 2;
                    const midY = (top + bottom) / 2;
                    const handles = [
                        [left, top], [midX, top], [right, top],
                        [right, midY], [right, bottom], [midX, bottom],
                        [left, bottom], [left, midY]
                    ];
                    for (let h = 0; h < handles.length; h++) {
                        const hx = handles[h][0] - size / 2;
                        const hy = handles[h][1] - size / 2;
                        p.Color = "#ffffff";
                        p.Rectangle(hx, hy, size, size);
                        p.Fill();
                        p.Color = "#e01b24";
                        p.Rectangle(hx, hy, size, size);
                        p.Stroke();
                    }
                }
            }

            /* The lines a moved region's edges met, across the page. */
            if (this.snapGuides && this.snapGuides.page === page) {
                p.Color = "rgba(224,27,36,0.85)";
                p.LineWidth = 1 / zoom;
                p.LineDash = [4 / zoom, 3 / zoom];
                for (const guide of this.snapGuides.guides) {
                    if (guide.axis === "x") {
                        p.MoveTo(guide.at, 0);
                        p.LineTo(guide.at, pageH);
                    } else {
                        p.MoveTo(0, guide.at);
                        p.LineTo(pageW, guide.at);
                    }
                }
                p.Stroke();
                p.LineDash = [];
            }

            p.Pop();
        }

        const selectedIndices = this.selectedIndices();
        for (const index of selectedIndices) {
            const region = this.document.regions[index];
            if (!region || region.type === "pagebreak")
                continue;
            if (this.sheetEdit && this.sheetEdit.index === index)
                continue;
            const rect = this.sheetRect(index);
            if (!rect)
                continue;
            const box = this.selectionBox(rect);
            p.Color = "#3584e4";
            p.LineWidth = box.lineWidth;
            p.Rectangle(box.x, box.y, box.width, box.height);
            p.Stroke();
            if (index !== this.pageSelection || !this.sheetResizable(region))
                continue;
            const midX = rect.x + rect.width / 2;
            const midY = rect.y + rect.height / 2;
            const grips = region.type === "image"
                ? [[rect.x, rect.y], [midX, rect.y],
                   [rect.x + rect.width, rect.y],
                   [rect.x + rect.width, midY],
                   [rect.x + rect.width, rect.y + rect.height],
                   [midX, rect.y + rect.height],
                   [rect.x, rect.y + rect.height],
                   [rect.x, midY]]
                : [[rect.x + rect.width, rect.y + rect.height]];
            for (let g = 0; g < grips.length; g++) {
                const gx = grips[g][0] - 4, gy = grips[g][1] - 4;
                p.Color = "#ffffff";
                p.Rectangle(gx, gy, 9, 9);
                p.Fill();
                p.Color = "#3584e4";
                p.LineWidth = 1.5;
                p.Rectangle(gx, gy, 9, 9);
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

    /* The sheets the view shows, and one view's height of them above and
     * below, so a page scrolled into is already drawn.  All of them before
     * the scroller has a height. */
    sheetShown(pages) {
        if (pages === undefined)
            pages = this.sheetPages();
        const view = Scroll.Height;
        if (!(view > 0))
            return { first: 1, last: pages };
        const size = this.sheetSize();
        const stride = size.height * this.sheetZoom() + size.gap;
        const top = Scroll.ScrollY - view, bottom = Scroll.ScrollY + 2 * view;
        const at = (y) => Math.max(1, Math.min(pages,
                                   Math.floor((y - size.pad) / stride) + 1));
        return { first: at(top), last: at(bottom) };
    }

    /* A plane plot the pass has not traced goes to a worker (`PlaneTask`)
     * and the sheet is drawn again when it answers.  An answer for an older
     * pass is dropped; one the worker could not give, a failed start or an
     * error leave the plot to the window, as the PDF always does. */
    planeDefer(key, request) {
        /* while a worker evaluates, the definitions are its: the request
         * waits for the answer, which draws the sheet again */
        if (Engine.passing)
            return true;
        if (this.planePass !== Engine.pass) {
            this.planePass = Engine.pass;
            this.planeWindow.clear();
        }
        const text = JSON.stringify(key);
        if (this.planeWindow.has(text))
            return false;
        const running = this.planeJobs.get(text);
        if (running && running.pass === Engine.pass)
            return true;
        /* a trace for an earlier pass is of no use: typing would pile them up */
        if (running)
            running.task.Stop({ KillAfter: 0 });
        const pass = Engine.pass;
        const task = new PlaneTask();
        const job = { task: task, pass: pass };
        const finish = (layout) => {
            if (this.planeJobs.get(text) === job)
                this.planeJobs.delete(text);
            if (pass !== Engine.pass || this.closing)
                return;
            if (layout)
                Engine.keep(key, layout);
            else
                this.planeWindow.add(text);
            PageCanvas.Redraw();
        };
        task.Done = (answer) => finish(answer && answer.layout ? answer.layout : null);
        task.Error = (message) => {
            /* a stop of ours -- a newer pass, or the window closing -- is no
             * failure to report */
            if (!task.Cancelled)
                Logger.Warning("math-papper plane worker: " + message);
            finish(null);
        };
        try {
            task.Start(request());
        } catch (error) {
            Logger.Warning("math-papper plane worker: " + Engine.message(error));
            this.planeWindow.add(text);
            return false;
        }
        this.planeJobs.set(text, job);
        return true;
    }

    /* Whether the sheet was scrolled in the last 300 ms: the scenes and the
     * bitmaps made between two events wait while it is, since each holds the
     * window for its length and a scroll is felt at every step.  A plot
     * scrolled to meanwhile says *calculating…* until the scroll stops. */
    scrolling() {
        return !!this.scrollWatch && this.scrollWatch.Elapsed < 300;
    }

    /* A page that comes near the view and was left blank is drawn now. */
    Scroll_Scroll(x, y) {
        if (!this.scrollWatch)
            this.scrollWatch = new Stopwatch();
        this.scrollWatch.Reset().Start();
        /* The status names the page in view, and the Pages thumbnails mark
         * it; a scroll that crosses a page boundary updates both. */
        if (this.document && this.pageAtTop() !== this.pagesAt)
            this.updateStatus();
        /* what this scroll left waiting is made once it stops */
        this.warmSheet(350);
        if (!this.document || !PageSurface.Visible || !this.sheetDrawn)
            return;
        const shown = this.sheetShown();
        if (shown.first < this.sheetDrawn.first ||
            shown.last > this.sheetDrawn.last)
            PageCanvas.Redraw();
    }

    /* The margins as a dashed frame, on the sheet only: the PDF and the
     * printer draw the page through `Pdf.drawChrome`, which knows nothing
     * of it. */
    drawMarginGuides(p, zoom) {
        const page = this.pageSize();
        const margins = this.pageMargins();
        p.Color = "rgba(53,132,228,0.55)";
        p.LineWidth = 1 / zoom;
        p.LineDash = [3 / zoom, 3 / zoom];
        p.Rectangle(margins.left, margins.top,
                    page.width - margins.left - margins.right,
                    page.height - margins.top - margins.bottom);
        p.Stroke();
        p.LineDash = [];
    }

    pageHit(x, y) {
        if (!this.document)
            return null;
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        const pageW = size.width, pageH = size.height;
        const gap = size.gap, pad = size.pad;
        const pages = this.sheetPages();
        const x0 = this.sheetX0();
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
            /* a formula is a line of ink: a few points of reach around it,
             * so the click does not have to land on a glyph */
            const reach = region.type === "math" ? 4 : 0;
            if (lx >= rect.x - reach && lx <= rect.x + rect.width + reach &&
                ly >= rect.y - reach && ly <= rect.y + rect.height + reach)
                return { index: i, geometry: geometry };
        }
        return null;
    }

    /* The palette is built from `Catalog.palette`: a folding section per
     * group, a wrapping flow of buttons in each. */
    buildPalette() {
        this.paletteFlows = [];
        const search = new TextBox();
        search.Placeholder = "Filter the palette";
        search.Tooltip = "Show the buttons whose label or description matches";
        search.On("Change", () => this.filterPalette(search.Text));
        PaletteHost.Add(search);
        this.paletteSearch = search;
        const groups = Catalog.palette;
        const open = ["Calculator", "Evaluation", "Calculus", "Greek"];
        for (let g = 0; g < groups.length; g++) {
            const section = new Expander();
            section.Text = groups[g].name;
            section.Style = "heading";
            section.Expanded = open.indexOf(groups[g].name) >= 0;
            /* **A Flow, and the tab's one Scroller is around the whole
             * palette.** A Flow does not scroll itself (the runtime's
             * `build_flow` is the flow box, nothing else); in an Expander's
             * Fixed slot it is given the width it asks for, so it is told the
             * sidebar's own (`fitPalette`). */
            const flow = new Flow();
            flow.Style = "body";
            flow.ColumnSpacing = 2;
            flow.RowSpacing = 2;
            flow.Width = this.paletteWidth();
            const entry = { flow: flow, section: section, items: [] };
            this.paletteFlows.push(entry);
            section.On("Toggle", () => this.fitPalette());
            for (let k = 0; k < groups[g].buttons.length; k++) {
                const spec = groups[g].buttons[k];
                const button = new Button();
                button.Text = spec.label;
                button.Tooltip = spec.tip;
                button.Focusable = false;
                button.Style = "flat";
                button.HAlign = "Start";
                button.Height = 28;
                button.Width = 48;
                button.On("Click", () => this.paletteInsert(spec.insert));
                flow.Add(button);
                entry.items.push({ button: button, spec: spec });
            }
            section.Add(flow);
            PaletteHost.Add(section);
        }
        this.fitPalette();
    }

    /* **The search shows the buttons whose label, tooltip or insert text
     * matches**, and opens the group that has one; clearing it puts the
     * groups and their folds back. */
    filterPalette(text) {
        if (!this.paletteFlows)
            return;
        const query = String(text || "").trim().toLowerCase();
        for (const entry of this.paletteFlows) {
            let shown = 0;
            for (const item of entry.items) {
                const hay = (item.spec.label + " " + item.spec.tip + " " +
                             item.spec.insert).toLowerCase();
                const match = !query || hay.indexOf(query) >= 0;
                if (item.button.Visible !== match)
                    item.button.Visible = match;
                if (match)
                    shown++;
            }
            const visible = shown > 0;
            if (entry.section.Visible !== visible)
                entry.section.Visible = visible;
            if (query) {
                if (entry.wasExpanded === undefined)
                    entry.wasExpanded = entry.section.Expanded;
                if (visible && !entry.section.Expanded)
                    entry.section.Expanded = true;
            } else if (entry.wasExpanded !== undefined) {
                entry.section.Expanded = entry.wasExpanded;
                entry.wasExpanded = undefined;
            }
        }
        this.fitPalette();
        Timer.After(0, () => this.measurePalette());
    }

    /* How wide a palette flow is: the sidebar less its scrollbar and the
     * expander's own margin. */
    paletteWidth() {
        return Math.max(80, Math.round(this.sidebarWidth) - 26);
    }

    /* The Expanders hold Fixed slots, so a flow is told the width of the
     * sidebar when it changes (`watchPalette`); its height is measured after
     * it is laid out (`measurePalette`).  One Scroller for the whole tab,
     * never one per group. */
    fitPalette(width) {
        if (!this.paletteFlows)
            return;
        const content = width === undefined
                      ? this.paletteWidth()
                      : Math.max(80, Math.round(width) - 26);
        for (const entry of this.paletteFlows)
            if (entry.flow.Width !== content)
                entry.flow.Width = content;
    }

    /* **The Expander's slot is a Fixed, so it does not ask a Flow for its
     * height-for-width.**  The Flow is laid out at the width it was given,
     * and the height it settled on is then the room the section asks for --
     * reading it afterwards is the only measurement that knows how many rows
     * the wrapping made. */
    measurePalette() {
        if (!this.paletteFlows)
            return;
        for (const entry of this.paletteFlows) {
            let total = 0;
            if (entry.section.Expanded) {
                const height = entry.flow.Bounds().Height;
                if (!(height > 0))
                    continue;
                total = height + 24;
            }
            if (entry.section.Height !== total)
                entry.section.Height = total;
        }
    }

    /* The divider moved: the flows take the width the sidebar has now. */
    watchPalette() {
        const width = Math.round(Workspace.Position);
        if (!this.sidebarVisible || width <= 0)
            return;
        if (width !== this.paletteAt) {
            this.paletteAt = width;
            this.fitPalette(width);
        }
        this.measurePalette();
    }

    /* A palette button, an Insert dialog's choice or a menu's Greek letter.
     * With a formula open it goes into the formula; with prose open a letter
     * or a symbol goes into the prose; otherwise a new math region starts at
     * the crosshair (or under the last region) with it, as Mathcad does. */
    paletteInsert(insert) {
        if (!this.canEdit()) return;
        if (!this.document || !insert)
            return;
        if (insert === "@plot") {
            this.addRegion("plot");
            return;
        }
        if (insert === "@function") {
            this.insertFunction();
            return;
        }
        if (insert === "@unit") {
            this.insertUnit();
            return;
        }
        if (insert === "@matrix") {
            this.insertMatrix();
            return;
        }
        if (this.sheetEdit) {
            const view = this.sheetEdit.view;
            if (view.paletteAction && view.paletteAction(insert))
                return;
            if (this.sheetEdit.text) {
                this.Status.Text = "That goes in a formula, not in prose";
                return;
            }
        }
        if (!this.sheetEdit)
            this.newMathWith(Catalog.templateOf(insert));
    }

    /* A new math region holding `template`, at the crosshair when there is
     * one, else under the last region, opened in the editor. */
    newMathWith(template) {
        if (!template)
            return;
        let index;
        if (this.sheetInsert) {
            const point = this.sheetInsert;
            this.sheetInsert = null;
            const page = this.pageSize();
            const margins = this.pageMargins();
            const x = Math.max(0, Math.min(page.width - margins.right - 120, point.x));
            const y = Math.max(Document.contentTop(this.document),
                               Math.min(page.height - 80, point.y));
            const data = { type: "math", source: "", page: point.page, x: x, y: y,
                           width: Math.max(120, page.width - x - margins.right),
                           height: 30 };
            this.flushEdits();
            this.document.regions.push(data);
            index = this.document.regions.length - 1;
        } else {
            this.flushEdits();
            const data = this.placeNewRegion({ type: "math", source: "" });
            this.document.regions.push(data);
            index = this.document.regions.length - 1;
        }
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit("Add a region");
        this.pageSelection = index;
        this.startSheetEdit(index);
        if (this.sheetEdit && this.sheetEdit.view.insertTemplate)
            this.sheetEdit.view.insertTemplate(template);
    }

    /* The format bar follows the selection: text style, bold, italic,
     * underline, strike, lists, colour and alignment for prose; the result
     * format for a formula. */
    updatePalette() {
        if (!this.document)
            return;
        const index = this.sheetEdit ? this.sheetEdit.index : this.pageSelection;
        const region = index >= 0 && index < this.document.regions.length
                     ? this.document.regions[index] : null;
        const text = !!region && region.type === "text";
        const math = !!region && region.type === "math";
        this.syncingFormatBar = true;
        FmtStyle.Enabled = text;
        for (const button of [FmtBold, FmtItalic, FmtUnderline, FmtStrike,
                              FmtSuperscript, FmtSubscript,
                              FmtList, FmtNumbers, FmtColor, FmtHighlight,
                              FmtLink, FmtAlignLeft, FmtAlignCenter,
                              FmtAlignRight])
            button.Enabled = text;
        if (text) {
            const names = Document.textStyleNames(this.document.textStyles);
            FmtStyle.Items = Document.textStyleLabels(names);
            const at = names.indexOf(region.style || "body");
            FmtStyle.Index = at >= 0 ? at : names.indexOf("body");
            let edit = null;
            if (this.sheetEdit && this.sheetEdit.text && this.sheetEdit.view)
                edit = this.sheetEdit.view.edit;
            if (!edit)
                edit = new TextEdit(region.source || "", region.rich === true);
            if (!this.sheetEdit || !this.sheetEdit.text) {
                edit.selectAll();
            }
            FmtColor.Value = edit.activeColor("color");
            FmtHighlight.Value = edit.activeColor("bg");
        } else {
            FmtColor.Value = "";
            FmtHighlight.Value = "";
        }
        this.formatColor = Rich.color(FmtColor.Value);
        this.formatHighlight = Rich.color(FmtHighlight.Value);
        FmtResult.Enabled = math;
        if (math) {
            const modes = ["general", "decimal", "scientific", "engineering"];
            const format = region.format ? ResultFormat.of(region.format) : null;
            FmtResult.Index = format ? Math.max(0, modes.indexOf(format.mode)) : 0;
        }
        this.syncingFormatBar = false;
    }

    FmtStyle_Select() {
        if (this.syncingFormatBar || !this.document)
            return;
        const index = this.sheetEdit ? this.sheetEdit.index : this.pageSelection;
        const region = this.document.regions[index];
        if (!region || region.type !== "text")
            return;
        const names = Document.textStyleNames(this.document.textStyles);
        const style = names[FmtStyle.Index || 0] || "body";
        if (this.sheetEdit && this.sheetEdit.text) {
            this.flushEdits();
            region.style = style;
            this.sheetEdit.view.styleName = style;
            this.sheetEdit.view.applyStyle();
            Pdf.refreshToc(this.document);
            this.recalculate();
            this.commit("Text style");
            this.sheetEdit.view.SetFocusHere();
            return;
        }
        region.style = style;
        const view = this.views[index];
        if (view && view.Load)
            view.Load(region);
        Pdf.refreshToc(this.document);
        this.dirty = true;
        this.renderPageView();
        this.commit("Text style");
        this.updateStatus();
    }

    FmtBold_Click()      { this.textFormat("bold"); }
    FmtItalic_Click()    { this.textFormat("italic"); }
    FmtUnderline_Click() { this.textFormat("underline"); }
    FmtStrike_Click()    { this.textFormat("strike"); }
    FmtSuperscript_Click() { this.textFormat("superscript"); }
    FmtSubscript_Click()   { this.textFormat("subscript"); }
    FmtList_Click()      { this.textFormat("list"); }
    FmtNumbers_Click()   { this.textFormat("numbers"); }
    FmtAlignLeft_Click()   { this.alignFromBar("left"); }
    FmtAlignCenter_Click() { this.alignFromBar("center"); }
    FmtAlignRight_Click()  { this.alignFromBar("right"); }

    FmtLink_Click() { this.openLinkDialog(); }

    FmtColor_Change() {
        const value = Rich.color(FmtColor.Value);
        if (this.syncingFormatBar || value === this.formatColor ||
            !this.canEdit() || !this.document)
            return;
        this.formatColor = value;
        this.textColor("color", value);
    }

    FmtHighlight_Change() {
        const value = Rich.color(FmtHighlight.Value);
        if (this.syncingFormatBar || value === this.formatHighlight ||
            !this.canEdit() || !this.document)
            return;
        this.formatHighlight = value;
        this.textColor("bg", value);
    }

    alignFromBar(align) {
        if (this.sheetEdit && this.sheetEdit.text) {
            const index = this.sheetEdit.index;
            const region = this.document.regions[index];
            this.flushEdits();
            region.align = align;
            this.sheetEdit.view.align = align;
            this.sheetEdit.view.applyAlign();
            this.recalculate();
            this.commit("Align text");
            this.sheetEdit.view.SetFocusHere();
            return;
        }
        this.setTextAlign(align);
    }

    FmtResult_Select() {
        if (this.syncingFormatBar || !this.document)
            return;
        const index = this.pageSelection;
        const region = this.document.regions[index];
        if (!region || region.type !== "math")
            return;
        this.flushEdits();
        const modes = ["general", "decimal", "scientific", "engineering"];
        const current = ResultFormat.of(region.format) ||
                        { mode: "general", places: 3, threshold: 3,
                          trailing: false };
        current.mode = modes[FmtResult.Index || 0];
        region.format = ResultFormat.of(current);
        this.resultFormatChanged(region);
        this.commit("Result format");
    }

    sheetPoint(x, y) {
        if (!this.document)
            return null;
        const size = this.sheetSize();
        const zoom = this.sheetZoom();
        const pages = this.sheetPages();
        const x0 = this.sheetX0();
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
        if (!this.canEdit()) return;
        const indices = this.selectedIndices();
        if (!indices.length)
            return;
        this.flushEdits();
        let removed = 0;
        for (let k = indices.length - 1; k >= 0; k--) {
            const index = indices[k];
            const region = this.document.regions[index];
            if (!region)
                continue;
            if (region.type === "text" && region.style === "title")
                this.document.title = "";
            this.document.regions.splice(index, 1);
            removed++;
        }
        this.pageSelection = -1;
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit(removed === 1 ? "Remove a region" : "Remove regions");
        this.Status.Text = removed === 1 ? "Removed a region"
                                         : "Removed " + removed + " regions";
    }

    sheetResizable(region) {
        /* Only the two whose drawing follows their rectangle; the block
         * types keep their own chart size until they get a settings card. */
        return region && (region.type === "plot" || region.type === "text" ||
                          region.type === "image" || region.type === "plot3d");
    }

    /* The resize grips of the selected region: an image gets the eight
     * that let either side or corner move; the rest keep the bottom-right
     * one until they have a meaning for a free top and left edge. */
    sheetHandleAt(x, y) {
        if (this.pageSelection < 0)
            return null;
        const region = this.document.regions[this.pageSelection];
        if (!this.sheetResizable(region))
            return null;
        const rect = this.sheetRect(this.pageSelection);
        if (!rect)
            return null;
        const tolerance = 8;
        if (region.type !== "image") {
            return Math.abs(x - (rect.x + rect.width - 1)) <= tolerance &&
                   Math.abs(y - (rect.y + rect.height - 1)) <= tolerance
                   ? "se" : null;
        }
        const midX = rect.x + rect.width / 2;
        const midY = rect.y + rect.height / 2;
        const handles = [
            { name: "nw", x: rect.x, y: rect.y },
            { name: "n",  x: midX,   y: rect.y },
            { name: "ne", x: rect.x + rect.width, y: rect.y },
            { name: "e",  x: rect.x + rect.width, y: midY },
            { name: "se", x: rect.x + rect.width,
                          y: rect.y + rect.height },
            { name: "s",  x: midX,   y: rect.y + rect.height },
            { name: "sw", x: rect.x, y: rect.y + rect.height },
            { name: "w",  x: rect.x, y: midY }
        ];
        for (let i = 0; i < handles.length; i++)
            if (Math.abs(x - handles[i].x) <= tolerance &&
                Math.abs(y - handles[i].y) <= tolerance)
                return handles[i].name;
        return null;
    }

    sheetHandle(x, y) {
        return this.sheetHandleAt(x, y) !== null;
    }

    cropHandleAt(crop, x, y) {
        const box = crop.box;
        const tolerance = 8 / this.sheetZoom();
        const midX = (box.x0 + box.x1) / 2;
        const midY = (box.y0 + box.y1) / 2;
        const handles = [
            { name: "nw", x: box.x0, y: box.y0 },
            { name: "n",  x: midX,  y: box.y0 },
            { name: "ne", x: box.x1, y: box.y0 },
            { name: "e",  x: box.x1, y: midY },
            { name: "se", x: box.x1, y: box.y1 },
            { name: "s",  x: midX,  y: box.y1 },
            { name: "sw", x: box.x0, y: box.y1 },
            { name: "w",  x: box.x0, y: midY }
        ];
        for (let i = 0; i < handles.length; i++)
            if (Math.abs(x - handles[i].x) <= tolerance &&
                Math.abs(y - handles[i].y) <= tolerance)
                return handles[i].name;
        if (x > box.x0 + tolerance && x < box.x1 - tolerance &&
            y > box.y0 + tolerance && y < box.y1 - tolerance)
            return "move";
        return null;
    }

    applyCrop() {
        if (!this.canEdit()) return;
        const crop = this.sheetCrop;
        if (!crop)
            return;
        const region = this.document.regions[crop.index];
        const geometry = region && Document.geometryOf(region);
        if (!geometry) {
            this.sheetCrop = null;
            PageCanvas.Redraw();
            return;
        }
        const box = crop.box;
        const left = Math.max(geometry.x, Math.min(box.x0, box.x1));
        const top = Math.max(geometry.y, Math.min(box.y0, box.y1));
        const right = Math.min(geometry.x + geometry.width,
                               Math.max(box.x0, box.x1));
        const bottom = Math.min(geometry.y + geometry.height,
                                Math.max(box.y0, box.y1));
        this.sheetCrop = null;
        if (right - left < 4 || bottom - top < 4) {
            PageCanvas.Redraw();
            this.updateStatus();
            return;
        }
        const current = Raster.crop(region);
        const x0 = (left - geometry.x) / geometry.width;
        const x1 = (right - geometry.x) / geometry.width;
        const y0 = (top - geometry.y) / geometry.height;
        const y1 = (bottom - geometry.y) / geometry.height;
        const next = {
            x: Math.floor(current.x + x0 * current.width),
            y: Math.floor(current.y + y0 * current.height),
            width: Math.max(1, Math.floor((x1 - x0) * current.width)),
            height: Math.max(1, Math.floor((y1 - y0) * current.height))
        };
        region.crop = next;
        /* The box is the result: the picture keeps its place and scale and
         * only the pixels outside the box go away.  Keeping the old width
         * while the aspect changed the height would make a side drag jump
         * the image to a different size than the box the person drew. */
        const nextLeft = Math.round(left), nextRight = Math.round(right);
        const nextTop = Math.round(top), nextBottom = Math.round(bottom);
        region.x = nextLeft;
        region.y = nextTop;
        region.width = Math.max(20, nextRight - nextLeft);
        region.height = Math.max(20, nextBottom - nextTop);
        this.recalculate();
        this.dirty = true;
        this.commit("Crop image");
        this.Status.Text = "Image cropped";
        PageCanvas.Redraw();
    }

    PageCanvas_MouseDown(x, y, button, ctrl, shift) {
        this.findHit = null;
        PageCanvas.SetFocus();
        if (this.sheetEdit)
            this.finishSheetEdit();

        if (this.sheetCrop) {
            if (button === 3) {
                this.sheetCrop = null;
                PageCanvas.Redraw();
                return;
            }
            if (button === 1) {
                const crop = this.sheetCrop;
                const region = this.document.regions[crop.index];
                const geometry = region && Document.geometryOf(region);
                const point = geometry ? this.sheetPoint(x, y) : null;
                /* A handle sits on the image border, so the press can land
                 * a pixel or two outside the geometry; accept that margin,
                 * or the cropped-out ones would be impossible to grab. */
                const margin = 12 / this.sheetZoom();
                if (!point || point.page !== geometry.page ||
                    point.x < geometry.x - margin ||
                    point.x > geometry.x + geometry.width + margin ||
                    point.y < geometry.y - margin ||
                    point.y > geometry.y + geometry.height + margin)
                    return;
                const handle = this.cropHandleAt(crop, point.x, point.y);
                if (handle) {
                    crop.drag = handle;
                    crop.start = { x: point.x, y: point.y };
                    crop.origin = { x0: crop.box.x0, y0: crop.box.y0,
                                    x1: crop.box.x1, y1: crop.box.y1 };
                } else {
                    crop.drag = "new";
                    crop.start = { x: point.x, y: point.y };
                    crop.box = { x0: point.x, y0: point.y,
                                 x1: point.x, y1: point.y };
                }
                return;
            }
        }

        if (button === 1 && ctrl) {
            const target = this.linkAtSheetPoint(x, y);
            if (target !== null) {
                this.followLink(target);
                return;
            }
        }

        if (button === 3) {
            const hit = this.pageHit(x, y);
            this.pageSelection = hit ? hit.index : -1;
            this.updateSelectionInfo();
            this.renderPageView();
            this.buildPageMenu();
            return;
        }

        if (this.readOnly && button !== 3) {
            const hit = this.pageHit(x, y);
            if (hit) {
                this.pageSelection = hit.index;
                this.updateSelectionInfo();
                PageCanvas.Redraw();
            }
            this.Status.Text = "This example is read-only; use Edit a copy to change it";
            return;
        }

        const handle = this.sheetHandleAt(x, y);
        if (handle) {
            const region = this.document.regions[this.pageSelection];
            const geometry = Document.geometryOf(region);
            this.flushEdits();
            this.sheetResize = {
                index: this.pageSelection,
                handle: handle,
                page: geometry.page,
                x: geometry.x,
                y: geometry.y,
                width: geometry.width,
                height: geometry.height,
                startX: x,
                startY: y
            };
            return;
        }

        const hit = this.pageHit(x, y);
        if (shift && hit) {
            this.sheetInsert = null;
            this.extendGroupSelection(hit.index);
            this.updateSelectionInfo();
            PageCanvas.Redraw();
            return;
        }
        if (!hit) {
            this.pageSelection = -1;
            this.sheetInsert = this.sheetPoint(x, y);
            this.updateSelectionInfo();
            PageCanvas.Redraw();
            return;
        }
        this.sheetInsert = null;
        /* A press on one of several selected regions keeps the set, so the
         * drag moves them together; a group selects all its members; any
         * other press selects one. */
        const members = this.groupIndices(hit.index);
        if (members.length > 1) {
            this.selection = members;
            this._pageSelection = hit.index;
        } else if (!(this.selection && this.selection.length > 1 &&
                     this.selection.indexOf(hit.index) >= 0)) {
            this.pageSelection = hit.index;
        } else {
            this._pageSelection = hit.index;
        }
        this.updateSelectionInfo();
        PageCanvas.Redraw();
        /* what was selected, and what is wrong with it: an error or a
         * warning is otherwise only drawn in red or amber */
        const picked = this.document.regions[hit.index];
        const problem = this.regionError(picked) || this.regionWarning(picked);
        const settings = picked && picked.type !== "math" &&
                         picked.type !== "text" && picked.type !== "pagebreak";
        const pickedTag = Document.tagValue(picked && picked.tag);
        this.Status.Text = this.regionLabel(picked) + " · page " +
                           hit.geometry.page +
                           (pickedTag ? " · #" + pickedTag : "") +
                           (ctrl ? " · opening settings"
                                 : problem ? " · " + problem
                                 : " · double-click to edit" +
                                   (settings ? ", Ctrl+click for settings"
                                             : ""));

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

        if (ctrl && !shift && hit.geometry &&
            this.document.regions[hit.index].type === "plot3d" &&
            this.document.regions[hit.index].scene) {
            this.pageSelection = hit.index;
            this.updateSelectionInfo();
            this.plot3dDrag = {
                index: hit.index, startX: x, startY: y,
                rotation: Plot3D.chooseView(
                              this.document.regions[hit.index].scene,
                              this.document.regions[hit.index]),
                moved: false
            };
            PageCanvas.Redraw();
            return;
        }

        if (ctrl) {
            this.openRegionSettings(hit.index);
            return;
        }
        this.flushEdits();
        const group = [];
        for (const index of this.selectedIndices()) {
            const region = this.document.regions[index];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak")
                continue;
            group.push({ index: index, x: geometry.x, y: geometry.y,
                         width: geometry.width,
                         least: this.regionLeastWidth(region,
                                                      geometry.width) });
        }
        this.sheetDrag = {
            index: hit.index,
            group: group,
            startX: x,
            startY: y,
            x: hit.geometry.x,
            y: hit.geometry.y,
            width: hit.geometry.width,
            height: hit.geometry.height,
            page: hit.geometry.page,
            least: this.regionLeastWidth(this.document.regions[hit.index],
                                         hit.geometry.width),
            moved: false
        };
    }

    PageCanvas_DblClick(x, y, button, ctrl, shift) {
        /* The second press of the double click started a move of the region
         * under the pointer; the modal editor or settings dialog takes the
         * release, so without this the region would keep following the
         * pointer after the dialog closes. */
        this.sheetDrag = null;
        this.sheetResize = null;
        if (this.snapGuides) {
            this.snapGuides = null;
            PageCanvas.Redraw();
        }
        if (this.sheetCrop) {
            this.applyCrop();
            return;
        }
        if (this.readOnly) {
            this.Status.Text = "This example is read-only; use Edit a copy to change it";
            return;
        }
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

    /* Entering the sheet is also a move: the pointer is already over a link
     * or an editable region before the first motion arrives. */
    PageCanvas_MouseEnter(x, y) {
        this.updateSheetCursor(x, y);
    }

    PageCanvas_MouseMove(x, y, button, ctrl, shift) {
        if (!this.sheetCrop && !this.sheetDrag && !this.sheetResize)
            this.updateSheetCursor(x, y);
        if (this.sheetCrop && this.sheetCrop.drag) {
            const crop = this.sheetCrop;
            const region = this.document.regions[crop.index];
            const geometry = region && Document.geometryOf(region);
            const point = geometry ? this.sheetPoint(x, y) : null;
            if (!point || point.page !== geometry.page)
                return;
            const px = Math.max(geometry.x,
                                Math.min(geometry.x + geometry.width, point.x));
            const py = Math.max(geometry.y,
                                Math.min(geometry.y + geometry.height, point.y));
            const startPoint = crop.start;
            const origin = crop.origin;
            const min = 8;
            if (crop.drag === "new") {
                crop.box = { x0: Math.min(startPoint.x, px),
                             y0: Math.min(startPoint.y, py),
                             x1: Math.max(startPoint.x, px),
                             y1: Math.max(startPoint.y, py) };
            } else if (crop.drag === "move") {
                const dx = px - startPoint.x;
                const dy = py - startPoint.y;
                const width = origin.x1 - origin.x0;
                const height = origin.y1 - origin.y0;
                const x0 = Math.max(geometry.x,
                                    Math.min(geometry.x + geometry.width - width,
                                             origin.x0 + dx));
                const y0 = Math.max(geometry.y,
                                    Math.min(geometry.y + geometry.height - height,
                                             origin.y0 + dy));
                crop.box = { x0: x0, y0: y0,
                             x1: x0 + width, y1: y0 + height };
            } else {
                const box = { x0: origin.x0, y0: origin.y0,
                              x1: origin.x1, y1: origin.y1 };
                if (crop.drag.indexOf("w") >= 0)
                    box.x0 = Math.max(geometry.x, Math.min(px, box.x1 - min));
                if (crop.drag.indexOf("e") >= 0)
                    box.x1 = Math.min(geometry.x + geometry.width,
                                      Math.max(px, box.x0 + min));
                if (crop.drag.indexOf("n") >= 0)
                    box.y0 = Math.max(geometry.y, Math.min(py, box.y1 - min));
                if (crop.drag.indexOf("s") >= 0)
                    box.y1 = Math.min(geometry.y + geometry.height,
                                      Math.max(py, box.y0 + min));
                crop.box = box;
            }
            PageCanvas.Redraw();
            this.Status.Text = "Crop " +
                Math.round(crop.box.x1 - crop.box.x0) + " × " +
                Math.round(crop.box.y1 - crop.box.y0);
            return;
        }

        if (this.plot3dDrag) {
            const drag = this.plot3dDrag;
            const dx = x - drag.startX, dy = y - drag.startY;
            if (Math.abs(dx) + Math.abs(dy) > 2)
                drag.moved = true;
            if (drag.moved) {
                const region = this.document.regions[drag.index];
                if (region && region.scene) {
                    region.view = Document.plot3dView({
                        rotation: [drag.rotation[0] + dy * 0.5,
                                   drag.rotation[1] + dx * 0.5]
                    });
                    region._plot3dTurning = true;
                    this.pageSelection = drag.index;
                    PageCanvas.Redraw();
                    const shown = Plot3D.chooseView(region.scene, region);
                    this.Status.Text = "3D plot " + (drag.index + 1) +
                                       " · view " + shown[0] + "°, " +
                                       shown[1] + "°";
                }
            }
            return;
        }

        if (this.sheetDrag) {
            const drag = this.sheetDrag;
            if (!drag.moved && Math.abs(x - drag.startX) < 4 &&
                Math.abs(y - drag.startY) < 4)
                return;
            const zoom = this.sheetZoom();
            const dx = (x - drag.startX) / zoom;
            const dy = (y - drag.startY) / zoom;
            const page = this.pageSize();
            let stepX = dx, stepY = dy;
            /* Edges draw to the margins and to the other regions; Shift
             * moves freely.  A group snaps by its primary region and every
             * member takes the same step. */
            this.snapGuides = null;
            if (!shift) {
                const snap = Document.snapMove(
                    { x: drag.x + dx, y: drag.y + dy,
                      width: drag.width, height: drag.height },
                    drag.snap || (drag.snap = this.snapContext(drag.index)));
                stepX = snap.x - drag.x;
                stepY = snap.y - drag.y;
                this.snapGuides = { page: drag.page,
                                    guides: snap.guides };
            }
            const items = drag.group && drag.group.length ? drag.group
                        : [{ index: drag.index, x: drag.x, y: drag.y,
                             least: drag.least }];
            for (const item of items) {
                const region = this.document.regions[item.index];
                if (!region || region.type === "pagebreak")
                    continue;
                const width = region.width;
                Document.moveRegion(region,
                                    { x: item.x, y: item.y,
                                      width: item.width },
                                    stepX, stepY, page, item.least);
                /* A paragraph given a narrower width re-measures its
                 * height. */
                if (region.type === "text" && region.width !== width)
                    this.fitSheetGeometry();
            }
            drag.moved = true;
            this.renderPageView();
            const primary = this.document.regions[drag.index];
            this.Status.Text = (items.length > 1 ? items.length + " regions"
                                                 : "Region " + (drag.index + 1)) +
                               " · " + Math.round(primary.x) + ", " +
                               Math.round(primary.y);
            return;
        }
        if (!this.sheetResize)
            return;
        const resize = this.sheetResize;
        const region = this.document.regions[resize.index];
        const zoom = this.sheetZoom();
        const dx = (x - resize.startX) / zoom;
        const dy = (y - resize.startY) / zoom;
        const handle = resize.handle || "se";
        let left = resize.x, top = resize.y;
        let right = resize.x + resize.width;
        let bottom = resize.y + resize.height;
        this.snapGuides = null;
        if (handle.indexOf("w") >= 0)
            left = Math.min(right - 80, resize.x + dx);
        if (handle.indexOf("e") >= 0)
            right = Math.max(left + 80, resize.x + resize.width + dx);
        if (handle.indexOf("n") >= 0)
            top = Math.min(bottom - 60, resize.y + dy);
        if (handle.indexOf("s") >= 0)
            bottom = Math.max(top + 60, resize.y + resize.height + dy);
        if (!shift && handle.indexOf("e") >= 0) {
            if (!resize.snap)
                resize.snap = this.snapContext(resize.index);
            const snap = Document.snapRight(right, resize.snap);
            if (snap.guide !== null) {
                right = Math.max(left + 80, snap.right);
                this.snapGuides = { page: resize.page,
                                    guides: [{ axis: "x", at: snap.guide }] };
            }
        }
        const nextLeft = Math.round(left), nextRight = Math.round(right);
        const nextTop = Math.round(top), nextBottom = Math.round(bottom);
        region.x = nextLeft;
        region.width = Math.max(1, nextRight - nextLeft);
        if (region.type !== "text") {
            region.y = nextTop;
            region.height = Math.max(1, nextBottom - nextTop);
        }
        this.renderPageView();
        this.Status.Text = "Region " + (resize.index + 1) + " · " +
                           region.width + " × " + region.height;
    }

    /* The regions edited in place take an I-beam pointer; the rest of the
     * sheet keeps the arrow. */
    updateSheetCursor(x, y) {
        if (!this.document)
            return;
        const target = this.linkAtSheetPoint(x, y);
        const hit = this.pageHit(x, y);
        const region = hit ? this.document.regions[hit.index] : null;
        const editable = !this.readOnly && region &&
                         (region.type === "text" || region.type === "math");
        const want = target ? "Hand" : editable ? "Text" : "Arrow";
        if (PageCanvas.Cursor !== want)
            PageCanvas.Cursor = want;
        if (target !== this.hoverTarget) {
            this.hoverTarget = target;
            if (target)
                this.Status.Text = this.linkHint(target);
            else
                this.updateStatus();
        }
    }

    /* What the status bar says while the pointer is over a link. */
    linkHint(target) {
        const text = String(target || "");
        if (text[0] === "#")
            return "Ctrl+click to go to " + text;
        return "Ctrl+click to open " + text;
    }

    /* A press that never reached its MouseUp (a second finger, a drag that
     * left the widget) must not leave a draft inside a 3D plot. */
    PageCanvas_MouseCancel(x, y) {
        if (!this.plot3dDrag)
            return;
        const region = this.document.regions[this.plot3dDrag.index];
        if (region)
            region._plot3dTurning = false;
        this.plot3dDrag = null;
        PageCanvas.Redraw();
    }

    PageCanvas_MouseUp(x, y, button, ctrl, shift) {
        if (this.snapGuides) {
            this.snapGuides = null;
            PageCanvas.Redraw();
        }
        if (this.sheetCrop && this.sheetCrop.drag) {
            this.sheetCrop.drag = null;
            PageCanvas.Redraw();
            this.Status.Text = "Enter crops; Esc cancels";
            return;
        }

        if (this.plot3dDrag) {
            const drag = this.plot3dDrag;
            this.plot3dDrag = null;
            const region = this.document.regions[drag.index];
            if (region)
                region._plot3dTurning = false;
            if (!drag.moved) {
                this.openRegionSettings(drag.index);
                return;
            }
            this.dirty = true;
            this.commit("Turn a 3D plot");
            this.updateStatus();
            PageCanvas.Redraw();
            return;
        }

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
        if (width === resize.width && height === resize.height &&
            region.x === resize.x && region.y === resize.y)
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
        if ((key === "Return" || key === "KP_Enter" || key === "Enter") &&
            this.sheetCrop) {
            this.applyCrop();
            return true;
        }
        if (key === "Escape") {
            if (this.sheetCrop) {
                this.sheetCrop = null;
                PageCanvas.Redraw();
                return true;
            }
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
        /* With the crop box open the sheet keys belong to it: an arrow or
         * a typing key must not nudge or scribble on the region below. */
        if (this.sheetCrop)
            return true;
        /* The sheet's own edit keys, with no formula or paragraph open: the
         * editors answer these themselves while they have the focus. */
        if (ctrl && !alt) {
            if (key === "Page_Up" || key === "Page_Down") {
                this.stepPage(key === "Page_Up" ? -1 : 1);
                return true;
            }
            const k = key.length === 1 ? key.toLowerCase() : key;
            if (k === "z") {
                if (shift)
                    this.redoStep();
                else
                    this.undoStep();
                return true;
            }
            if (k === "y") { this.redoStep(); return true; }
            if (k === "c") { this.MnuEditCopyRegion_Click(); return true; }
            if (k === "x") { this.MnuEditCut_Click(); return true; }
            if (k === "v") { this.pasteRegion(); return true; }
            if (k === "d") { this.MnuEditDuplicate_Click(); return true; }
            if (k === "g" && !shift) {
                this.groupSelected();
                return true;
            }
            if (k === "u" && shift) {
                this.ungroupSelected();
                return true;
            }
            if (k === "t" && shift) {
                if (this.pageSelection >= 0)
                    this.openTagDialog(this.pageSelection);
                else
                    this.Status.Text = "Select a region to tag";
                return true;
            }
        }
        if ((key === "c" || key === "C") && !ctrl && !alt && !shift &&
            !this.sheetCrop && this.pageSelection >= 0) {
            const region = this.document.regions[this.pageSelection];
            if (region && region.type === "image") {
                this.MnuCtxCrop_Click();
                return true;
            }
        }
        if (this.sheetInsert && !ctrl && !alt && !this.readOnly) {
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
        if (this.pageSelection >= 0 && !this.readOnly && !this.sheetEdit &&
            !this.sheetInsert && ctrl && !alt &&
            (key === "Left" || key === "Right" || key === "Up" || key === "Down" || key === "Home")) {
            const step = shift ? 15 : 5;
            return this.turnSelected(key === "Left" ? step : key === "Right" ? -step : 0,
                                     key === "Up" ? step : key === "Down" ? -step : 0,
                                     key === "Home");
        }
        if (this.pageSelection >= 0 && !this.readOnly && !this.sheetEdit &&
            !this.sheetInsert &&
            (key === "Left" || key === "Right" || key === "Up" || key === "Down")) {
            const step = shift ? 10 : 1;
            const dx = key === "Left" ? -step : key === "Right" ? step : 0;
            const dy = key === "Up" ? -step : key === "Down" ? step : 0;
            return this.nudgeSelected(dx, dy);
        }
        if (key === "Delete" || key === "BackSpace") {
            if (this.pageSelection >= 0 && !this.readOnly) {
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

    /* A zoom step draws what the sheet already has at the new size (a 3D
     * plot's last bitmap stretched, a formula's last box) and the sheet is
     * drawn sharp at the new zoom once the steps stop, so holding Ctrl++
     * does not paint every 3D plot again at every step. */
    setPageZoom(value) {
        this.pageZoom = Math.max(0.5, Math.min(3, Math.round(value * 100) / 100));
        BtnZoomMenu.Text = Math.round(this.pageZoom * 100) + "%";
        this.syncZoomMenu();
        if (this.zoomTimer)
            this.zoomTimer.Stop();
        this.zoomTimer = Timer.After(250, () => {
            this.zoomTimer = null;
            PageCanvas.Redraw();
            this.warmSheet();
        });
        this.renderPageView();
    }

    BtnZoomIn_Click()  { this.setPageZoom(this.pageZoom + 0.1); }
    BtnZoomOut_Click() { this.setPageZoom(this.pageZoom - 0.1); }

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
        BtnSidebar.Tooltip = visible ? "Hide the sidebar"
                                     : "Show the sidebar";
        if (visible && SideTabs.Current === 1)
            this.refreshPages();
        this.fitPalette();
    }

    /* What the divider was left at: `Split.Position` reads back where the
     * person dragged it, and the choice is remembered with the rest. */
    rememberSidebarWidth() {
        /* The person's window, not a `--check`, a capture or a test's
         * `--no-sidebar`: those have no choice to remember. */
        if (!this.sidebarVisible || this.captureDirectory || this.mathmlPath ||
            this.pdfPath || this.checkFlag || this.checkWelcomeFlag ||
            this.checkPagesFlag || this.checkSplitFlag)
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

    /* The table of contents' own heading.  The entries are not edited here:
     * they are the title and the headings of the paper. */
    openTocSettings(index) {
        if (!this.canEdit() || !this.document)
            return;
        const region = this.document.regions[index];
        if (!region || region.toc !== true)
            return;
        this.flushEdits();
        TocForm.edit(region.tocTitle, (title) => {
            region.tocTitle = title;
            this.dirty = true;
            Pdf.refreshToc(this.document);
            this.rebuild();
            this.pageSelection = index;
            this.updateSelectionInfo();
            this.renderPageView();
            this.commit("Table of contents");
            this.Status.Text = "Table of contents updated";
        });
    }

    /* Regenerate a table of contents from the paper as it is now. */
    updateToc(index) {
        if (!this.canEdit() || !this.document)
            return;
        this.flushEdits();
        Pdf.refreshToc(this.document);
        this.rebuild();
        this.recalculate();
        this.pageSelection = index;
        this.updateSelectionInfo();
        this.renderPageView();
        this.revealRegion(index);
        this.commit("Update the table of contents");
        this.Status.Text = "Table of contents updated";
    }

    /* Edit a math region on its own sheet, with no panel: the live editor is
     * the formula, and the palette above the sheet acts on it. */
    startSheetEdit(index, atEnd, point) {
        if (!this.canEdit()) return;
        if (!this.document)
            return;
        const target = this.document.regions[index];
        if (target && target.type === "text" && target.toc === true) {
            this.openTocSettings(index);
            return;
        }
        if (this.sheetEdit)
            this.finishSheetEdit();
        const region = this.document.regions[index];
        const view = this.viewAt(index);
        const geometry = Document.geometryOf(region);
        if (!region || !view || !geometry)
            return;
        if (view.setCompletion)
            view.setCompletion(Catalog.completionWords(this.engine.defined));
        if (view.stale)
            this.presentView(view);
        const text = region.type === "text";
        if (!text && region.type !== "math")
            return;
        if (!text && !view.parseSource(region.source))
            return;

        /* Text and formula editors draw at the sheet's zoom, so what is
         * edited is what prints; the MathCanvas below scales its own draw. */
        this.pageSelection = index;

        view.Remove();
        view.Style = "";
        view.Margin = 0;
        view.Spacing = 0;
        view.Border = "";
        view.Background = "#ffffff";
        view.Cursor = "Text";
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

        /* The page does not draw a region it is editing, so the selection
         * box would vanish.  Four thin bars redraw the same box the page
         * draws -- the region's selectable rectangle, not the editor's --
         * in green rather than the selection's blue, and above the editor
         * so a formula's full-width editor cannot hide it. */
        const ring = [];
        for (let edge = 0; edge < 4; edge++) {
            const bar = new DrawingArea();
            bar.Focusable = false;
            bar.On("Draw", (p) => this.drawEditRing(p, bar));
            PageSurface.Add(bar);
            ring.push(bar);
        }

        this.sheetEdit = { index: index, host: host, view: view, text: text,
                           ring: ring, box: null };
        this.updateSelectionInfo();
        view.onBareEscape = () => this.finishSheetEdit();
        if (!text) {
            view.onCommit = () => this.commitSheetEdit();
            view.onToText = () => this.mathToText(index);
        } else {
            view.onTextEdit = (before, after) => this.recordTextEdit(view, before, after);
            view.onResize = () => this.placeSheetEditor();
            view.onFollowLink = (target) => this.followLink(target);
            view.onLink = () => this.openLinkDialog();
            view.onTag = () => this.openTagDialog(index);
            view.onHoverLink = (target) => {
                if (target)
                    this.Status.Text = this.linkHint(target);
                else
                    this.updateStatus();
            };
        }
        this.applyPageView();
        /* The scroller no longer follows the focus (`FollowFocus` is off), so
         * editing in place leaves the sheet where it is: no reveal, which
         * would take it to the top of the region's page. */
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
        const x0 = this.sheetX0();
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
            edit.view.zoom = this.pageZoom || 1;
            if (edit.view.baseHeight)
                edit.view.MathCanvas.Height =
                    Math.round(edit.view.baseHeight * (this.pageZoom || 1));
            edit.host.X = Math.round(x0 + geometry.x * zoom - 4);
            edit.host.Y = Math.round(y0 + geometry.y * zoom - 1);
            edit.host.Width = Math.round(geometry.width * zoom + 8);
            edit.host.Height = Math.round(Math.max(30, geometry.height) *
                                          zoom + 6);
        }
        this.placeEditRing();
    }

    /* The box the page draws around a selected region, in the editing
     * colour: the same `sheetRect` the selection uses, so a formula is
     * boxed by its ink and a paragraph by its column. */
    placeEditRing() {
        const edit = this.sheetEdit;
        if (!edit || !edit.ring)
            return;
        const rect = this.sheetRect(edit.index);
        if (!rect)
            return;
        /* A paragraph grows as it is typed, before the sheet re-measures it:
         * the box follows the editor, which is taller than the region's old
         * height. */
        if (edit.text)
            rect.height = Math.max(rect.height, edit.host.Height - 2);
        const box = this.selectionBox(rect);
        edit.box = box;
        const bands = this.selectionBands(box);
        const bars = edit.ring;
        for (let i = 0; i < bars.length; i++) {
            bars[i].X = bands[i].x;
            bars[i].Y = bands[i].y;
            bars[i].Width = bands[i].width;
            bars[i].Height = bands[i].height;
            bars[i].Redraw();
        }
    }

    /* The green box, with the same rectangle and the same 1.5px stroke the
     * page draws in blue.  Each thin drawing paints the whole box and GTK
     * clips it to its strip, so the line is a real stroke -- antialias and
     * all -- rather than a filled two-pixel bar. */
    drawEditRing(p, bar) {
        const edit = this.sheetEdit;
        if (!edit || !edit.box)
            return;
        p.Push();
        p.Translate(-bar.X, -bar.Y);
        p.Color = PaperForm.editingColour;
        p.LineWidth = edit.box.lineWidth;
        p.Rectangle(edit.box.x, edit.box.y, edit.box.width, edit.box.height);
        p.Stroke();
        p.Pop();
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

    /* A formula and a paragraph grow with their content; a matrix or a
     * solve block grows to its set formulas but keeps a taller size the
     * person gave it; a plot or a data block keeps its size. */
    fitSheetGeometry() {
        if (!this.document)
            return;
        for (let i = 0; i < this.document.regions.length; i++) {
            const region = this.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            const fits = region.type === "math" || region.type === "text" ||
                         region.type === "table";
            if (fits || region.type === "matrix" || region.type === "solve") {
                const height = Pdf.height(region, geometry.width,
                                          this.document.mathStyles,
                                          this.document.textStyles);
                if (height > 0 && (fits ? height !== geometry.height
                                        : height > geometry.height))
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
        if (edit.ring)
            for (let i = 0; i < edit.ring.length; i++)
                edit.ring[i].Remove();
        this.rebuild();
        this.recalculate();
        /* The region that was edited stays selected, so the sheet shows the
         * selection box again once the green editing box is gone. */
        this.pageSelection = edit.index;
        this.updateSelectionInfo();
        PageCanvas.Redraw();
        this.commit(edit.view.data && edit.view.data.type === "text"
                    ? "Edit text" : "Edit a region");
        this.Status.Text = "Region " + (edit.index + 1) + " back on the sheet";
        PageCanvas.SetFocus();
    }

    regionLabel(region) {
        if (!region)
            return "Region";
        if (region.type === "text" && region.toc === true)
            return "Table of contents";
        return PaperForm.regionLabels.get(region.type) || "Region";
    }

    /* A name the paper defines twice: the later definition is the one that
     * replaces the first, as Mathcad flags a redefinition. */
    refreshRedefinitions() {
        this.redefinitions = new Map();
        if (!this.document)
            return;
        for (const item of Engine.redefinitions(this.document)) {
            this.redefinitions.set(item.region,
                item.name + " is already defined in region " +
                (item.first.index + 1) + "; this definition replaces it");
        }
    }

    /* The last definition of a name, and what it is worth: the hover of a
     * formula and Ctrl+click on a name both ask here. */
    definitionRegion(name) {
        if (!this.document || !name)
            return null;
        const key = Engine.baseName(name);
        let found = null;
        for (let i = 0; i < this.document.regions.length; i++) {
            const region = this.document.regions[i];
            if (region.type !== "math")
                continue;
            let definition = null;
            try {
                definition = Engine.definition(String(region.source || ""));
            } catch (error) {
                continue;
            }
            if (definition && Engine.baseName(definition.name) === key)
                found = { region: region, index: i, definition: definition };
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
        return found.definition.name + (fn ? " := " : " = ") + value +
               " · region " + (found.index + 1);
    }

    goToDefinition(name) {
        const found = this.definitionRegion(name);
        if (!found)
            return;
        if (this.sheetEdit)
            this.finishSheetEdit();
        this.pageSelection = found.index;
        this.updateSelectionInfo();
        this.renderPageView();
        this.revealRegion(found.index);
        this.Status.Text = name + " is defined in region " + (found.index + 1);
    }

    updateSelectionInfo() {
        if (!this.document)
            return;
        this.updatePickButton();
        this.updatePalette();
        this.updateStatus();
    }

    /* The link under a point of the sheet, for Ctrl+click: the text region
     * there, laid out as the page lays it out, and the link whose range holds
     * the offset under the point. */
    linkAtSheetPoint(x, y) {
        if (!this.document)
            return null;
        const hit = this.pageHit(x, y);
        if (!hit)
            return null;
        const region = this.document.regions[hit.index];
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
                                      this.document.textStyles, model);
        const offset = Pdf.textIndexAt(layout, point.x - geometry.x,
                                       point.y - geometry.y);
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
        if (!this.document)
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
                    this.Status.Text = "Page " + Math.floor(page);
                    return true;
                }
            }
            const tag = Document.tagValue(text.slice(1));
            const tagged = Document.taggedRegions(this.document, tag);
            if (tagged.length) {
                if (this.sheetEdit)
                    this.finishSheetEdit();
                this.pageSelection = tagged[0];
                this.updateSelectionInfo();
                this.renderPageView();
                this.revealRegion(tagged[0]);
                this.Status.Text = "Region " + (tagged[0] + 1) + " · #" + tag;
                return true;
            }
            const anchors = Pdf.outlineOf(this.document).anchors;
            const name = text.slice(1);
            if (Dictionary.Has(anchors, name)) {
                const anchor = anchors[name];
                if (this.sheetEdit)
                    this.finishSheetEdit();
                this.pageSelection = -1;
                for (let i = 0; i < this.document.regions.length; i++) {
                    const geometry = Document.geometryOf(this.document.regions[i]);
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
                this.Status.Text = anchor.label + " · " + text;
                return true;
            }
            this.Status.Text = "There is no region tagged " + text + ".";
            return false;
        }
        if (Pdf.externalLink(text)) {
            Desktop.OpenUri(text);
            this.Status.Text = "Opening " + text;
            return true;
        }
        this.Status.Text = "Not a web address: " + text;
        return false;
    }

    /* Format > Equation: the Math Styles of Chapter 4.  A name or number
     * under the editing lines takes the style chosen in the dialog; with
     * nothing selected the dialog edits the document's own styles. */
    MnuFormatEquation_Click() {
        if (!this.canEdit()) return;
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

    MnuFormatBold_Click()      { this.textFormat("bold"); }
    MnuFormatItalic_Click()    { this.textFormat("italic"); }
    MnuFormatUnderline_Click() { this.textFormat("underline"); }
    MnuFormatStrike_Click()    { this.textFormat("strike"); }
    MnuFormatSuperscript_Click() { this.textFormat("superscript"); }
    MnuFormatSubscript_Click()   { this.textFormat("subscript"); }
    MnuFormatList_Click()      { this.textFormat("list"); }
    MnuFormatNumbers_Click()   { this.textFormat("numbers"); }

    textFormatLabel(kind) {
        return kind === "bold" ? "Bold"
             : kind === "italic" ? "Italic"
             : kind === "underline" ? "Underline"
             : kind === "strike" ? "Strikethrough"
             : kind === "superscript" ? "Superscript"
             : kind === "subscript" ? "Subscript"
             : kind === "numbers" ? "Numbered list" : "Bullet list";
    }

    /* Bold, italic, underline, strike or a list: on the selection of the text
     * being edited, or on the whole of a selected text region. */
    textFormat(kind) {
        if (!this.canEdit()) return;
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
        this.commit(this.textFormatLabel(kind));
        this.dirty = true;
    }

    /* A text colour or a highlight: on the selection of the text being
     * edited, or on the whole of a selected text region. */
    textColor(kind, value) {
        if (!this.canEdit() || !this.document)
            return;
        if (this.sheetEdit && this.sheetEdit.text) {
            this.sheetEdit.view.colorAction(kind, value);
            this.colorBar(kind, value);
            this.sheetEdit.view.SetFocusHere();
            return;
        }
        const region = this.document.regions[this.pageSelection];
        if (!region || region.type !== "text") {
            this.Status.Text = "Select a text region, or edit one to colour it";
            return;
        }
        this.flushEdits();
        const edit = new TextEdit(region.source || "", region.rich === true);
        edit.selectAll();
        edit.setColor(kind, value);
        region.source = edit.source;
        region.rich = true;
        this.recalculate();
        this.commit(kind === "bg" ? "Highlight" : "Text color");
        this.dirty = true;
        this.colorBar(kind, value);
    }

    /* The selected words of the text being edited become a link: a web or
     * mail address, a #tag of this paper or a page.  The dialog offers the
     * paper's tags so a name does not have to be remembered. */
    openLinkDialog() {
        if (!this.canEdit() || !this.document)
            return;
        if (!(this.sheetEdit && this.sheetEdit.text)) {
            this.Status.Text = "Edit a paragraph and select the words to link";
            return;
        }
        const view = this.sheetEdit.view;
        const edit = view.edit;
        if (!edit.hasSelection) {
            this.Status.Text = "Select the words to link";
            return;
        }
        const tags = Document.documentTags(this.document, -1);
        const anchors = Pdf.outlineOf(this.document).anchors;
        const known = Dictionary.Keys(anchors).sort();
        LinkForm.edit(edit.selectedText, edit.linkAtSelection(), tags, known,
                      (target) => {
            if (!view.applyLink(target)) {
                this.Status.Text = "Select the words to link";
                return;
            }
            view.SetFocusHere();
            this.dirty = true;
            this.Status.Text = target ? "Linked the selection to " + target
                                      : "Removed the link";
        });
    }

    /* Edit or remove the selected region's tag, the name its `#tag` links
     * use. */
    openTagDialog(index) {
        if (!this.canEdit() || !this.document)
            return;
        const region = this.document.regions[index];
        if (!region)
            return;
        if (!Document.geometryOf(region)) {
            this.Status.Text = "A page break has no region to tag; link to a page";
            return;
        }
        this.flushEdits();
        const current = Document.tagValue(region.tag);
        const used = Document.documentTags(this.document, index);
        TagForm.edit(current, used, (tag) => {
            if (tag)
                region.tag = tag;
            else
                delete region.tag;
            this.dirty = true;
            this.rebuild();
            this.pageSelection = index;
            this.updateSelectionInfo();
            this.renderPageView();
            this.commit(tag ? "Tag a region" : "Remove a region's tag");
            this.Status.Text = tag
                ? this.regionLabel(region) + " is tagged #" + tag
                : "The tag was removed";
        });
    }

    /* The format bar's swatch follows a colour chosen from the menu or a
     * dialog; setting it here is not another change. */
    colorBar(kind, value) {
        this.syncingFormatBar = true;
        if (kind === "bg") {
            this.formatHighlight = Rich.color(value);
            FmtHighlight.Value = value;
        } else {
            this.formatColor = Rich.color(value);
            FmtColor.Value = value;
        }
        this.syncingFormatBar = false;
    }

    colorAtSelection(kind) {
        const region = this.document &&
                       this.document.regions[this.pageSelection];
        if (!region || region.type !== "text")
            return "";
        const edit = new TextEdit(region.source || "", region.rich === true);
        edit.selectAll();
        return edit.activeColor(kind);
    }

    MnuFormatColor_Click() {
        if (!this.canEdit() || !this.document)
            return;
        const current = this.sheetEdit && this.sheetEdit.text
                      ? this.sheetEdit.view.edit.activeColor("color")
                      : this.colorAtSelection("color");
        Dialog.Color("Text color", { Current: current }, (value) => {
            this.textColor("color", value);
        });
    }

    MnuFormatHighlight_Click() {
        if (!this.canEdit() || !this.document)
            return;
        const current = this.sheetEdit && this.sheetEdit.text
                      ? this.sheetEdit.view.edit.activeColor("bg")
                      : this.colorAtSelection("bg");
        Dialog.Color("Highlight", { Current: current }, (value) => {
            this.textColor("bg", value);
        });
    }

    MnuFormatNoColor_Click()      { this.textColor("color", ""); }
    MnuFormatNoHighlight_Click()  { this.textColor("bg", ""); }
    MnuFormatLink_Click()         { this.openLinkDialog(); }
    MnuFormatUnlink_Click() {
        if (this.sheetEdit && this.sheetEdit.text) {
            if (this.sheetEdit.view.applyLink(""))
                this.Status.Text = "Removed the link";
            else
                this.Status.Text = "Select the linked words";
            return;
        }
        this.Status.Text = "Edit a paragraph and select the linked words";
    }
    MnuFormatTag_Click() {
        if (this.pageSelection >= 0)
            this.openTagDialog(this.pageSelection);
        else
            this.Status.Text = "Select a region to tag";
    }

    MnuFormatText_Click() {
        if (!this.canEdit()) return;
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

    MnuFormatResult_Click() {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length ||
            this.document.regions[index].type !== "math") {
            this.Status.Text = "Select a math region to format its result";
            return;
        }
        const region = this.document.regions[index];
        this.flushEdits();
        ResultFormatForm.edit(region,
            () => this.resultFormatChanged(region),
            () => this.commit("Result format"));
        this.Status.Text = "Result format for region " + (index + 1);
    }

    /* The dialog edits `region.format` itself; a change asks the pass for a
     * new spelling and the unit is asked unprefixed. */
    resultFormatChanged(region) {
        if (!this.canEdit())
            return;
        region.cache = null;
        this.dirty = true;
        this.recalculate();
        this.refreshRegion(region);
        this.renderPageView();
        this.updatePalette();
        this.updateStatus();
    }

    /* Bring a page point near the top of the view; `y` is in page points. */
    revealPoint(page, y) {
        const zoom = this.sheetZoom();
        const at = this.sheetPageY(page) + (y || 0) * zoom;
        Scroll.ScrollY = Math.max(0, at - 80);
    }

    revealRegion(index) {
        if (!this.document)
            return;
        const geometry = Document.geometryOf(this.document.regions[index]);
        if (!geometry)
            return;
        this.revealPoint(geometry.page, geometry.y);
    }

    MnuFileNew_Click()  { this.BtnNew_Click(); }
    MnuFileOpen_Click() { this.BtnOpen_Click(); }
    MnuFileSave_Click() { this.BtnSave_Click(); }
    MnuFileProperties_Click() { this.openDocumentProperties(); }
    BtnDocProperties_Click() { this.openDocumentProperties(); }

    openDocumentProperties() {
        if (!this.canEdit()) return;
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
        this.whenCalculated(() => {
            try {
                Printer.Send(PrintArea, null, (info) => {
                    const pages = info && info.To ? " to " + info.To : "";
                    this.Status.Text = "Printing" + pages;
                });
                this.Status.Text = "Printing the calculation paper";
            } catch (error) {
                Message.Error("Could not print: {0}", error.message);
            }
        });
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

    MnuViewMargins_Click(on) {
        if (!this.document)
            return;
        this.flushEdits();
        const show = on === undefined ? !Document.marginGuidesOf(this.document)
                                      : on === true;
        this.document.marginGuides = show;
        this.dirty = true;
        this.renderPageView();
        this.updatePageInfo();
        this.commit(show ? "Show the margins" : "Hide the margins");
        this.Status.Text = show ? "The margins are shown (they do not print)"
                                : "The margins are hidden";
    }

    MnuInsertMath_Click()   { this.addRegion("math"); }
    MnuInsertText_Click()   { this.addRegion("text"); }
    MnuInsertPlot_Click()   { this.addRegion("plot"); }
    MnuInsertPlot3d_Click() { this.addRegion("plot3d"); }
    MnuInsertData_Click()   { this.addRegion("data"); }
    MnuInsertTable_Click() {
        this.addRegion("table");
        const at = this.document.regions.length - 1;
        Timer.After(0, () => this.openRegionSettings(at));
    }
    MnuInsertImage_Click() {
        Dialog.OpenFile("Insert an image",
                        { Filters: [["Images",
                                     "*.png *.jpg *.jpeg *.webp *.bmp *.tif *.tiff"],
                                    ["Every file", "*"]] },
                        (path) => this.insertImage(path));
    }
    /* ------------------------------------------------------ drag and drop */

    /* A file dropped on the sheet: a paper opens, a table or a picture is
     * placed where it fell.  `--drop=<path>` hands the same paths for a
     * test. */
    PageCanvas_FileDrop(paths, x, y) {
        this.dropFiles(paths, this.sheetPoint(x, y));
    }

    dropPoint() {
        const margins = this.pageMargins();
        return { page: this.currentPageNumber(),
                 x: margins.left,
                 y: Document.contentTop(this.document) };
    }

    dropFiles(paths, point) {
        if (!this.canEdit()) return;
        if (!this.document || !Array.isArray(paths) || !paths.length)
            return;
        for (let i = 0; i < paths.length; i++) {
            const path = paths[i];
            const ext = Path.Extension(path).toLowerCase();
            if (ext === "mpaper") {
                if (paths.length > 1)
                    this.Status.Text = "A paper replaces the sheet; only " +
                                       Path.Name(path) + " is opened";
                this.whenSaved(() => this.open(path));
                return;
            }
            if (["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff"]
                    .indexOf(ext) >= 0) {
                this.insertImage(path, point);
                continue;
            }
            if (["csv", "tsv", "txt"].indexOf(ext) >= 0) {
                this.insertDataFile(path, point);
                continue;
            }
            if (ext === "xlsx") {
                this.importXlsx(path, point);
                continue;
            }
            Message.Warning("This file is not a paper, a table, " +
                            "a spreadsheet or an image: {0}",
                            Path.Name(path));
        }
    }

    /* An `.xlsx` becomes the CSV source of a data region: the first row is
     * the header, every row padded to the sheet's width.  A workbook with
     * several sheets asks which one. */
    importXlsx(path, point) {
        if (!this.canEdit())
            return;
        try {
            if (typeof Xlsx === "undefined" || !Xlsx.Available)
                throw new Error("this build of Bintana has no libxml2, " +
                                "which reading a workbook needs");
            const names = Xlsx.Sheets(path);
            if (!names.length) {
                this.Status.Text = "The workbook has no sheets";
                return;
            }
            if (names.length === 1)
                this.readXlsxSheet(path, 0, point);
            else
                this.chooseXlsxSheet(path, names, point);
        } catch (error) {
            Message.Error("Could not read {0}: {1}", Path.Name(path),
                          error.message);
        }
    }

    readXlsxSheet(path, which, point) {
        if (!this.canEdit())
            return;
        try {
            const sheet = Xlsx.ReadSheet(path, which, {
                MaxRows: 5000, MaxColumns: 100, FillMerges: true
            });
            const text = Data.sheetCsv(sheet);
            if (!text) {
                this.Status.Text = "The sheet is empty";
                return;
            }
            this.insertDataSource(text, point, "Import a spreadsheet");
            this.Status.Text = "Imported " + sheet.Name + " · " +
                               sheet.Rows.length + " rows" +
                               (sheet.Truncated ? " (the first 5000)" : "");
        } catch (error) {
            Message.Error("Could not read the sheet: {0}", error.message);
        }
    }

    chooseXlsxSheet(path, names, point) {
        const dlg = new Form();
        dlg.Text = "Import a spreadsheet";
        dlg.Modal = true;
        dlg.Width = 440;
        dlg.Height = 200;
        const panel = new Panel();
        panel.X = 0;
        panel.Y = 0;
        panel.Width = 440;
        panel.Height = 200;
        panel.Arrangement = "Vertical";
        panel.Spacing = 8;
        panel.Margin = 12;
        panel.HAlign = "Fill";
        const label = new Label();
        label.Text = "Sheet from " + Path.Name(path);
        label.Wrap = true;
        label.HAlign = "Fill";
        panel.Add(label);
        const combo = new ComboBox();
        combo.Items = names;
        combo.Index = 0;
        combo.HExpand = true;
        panel.Add(combo);
        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.Spacing = 8;
        row.HAlign = "End";
        const cancel = new Button();
        cancel.Text = "Cancel";
        cancel.Width = 100;
        cancel.Height = 32;
        cancel.Cancel = true;
        cancel.On("Click", () => dlg.Close());
        row.Add(cancel);
        const ok = new Button();
        ok.Text = "Import";
        ok.Width = 100;
        ok.Height = 32;
        ok.On("Click", () => {
            const index = combo.Index;
            dlg.Close();
            this.readXlsxSheet(path, index, point);
        });
        row.Add(ok);
        panel.Add(row);
        dlg.Add(panel);
        dlg.Show();
    }

    insertDataFile(path, point) {
        if (!this.canEdit()) return;
        try {
            let text = File.Load(path);
            if (Path.Extension(path).toLowerCase() === "tsv")
                text = text.split("\t").join(",");
            this.insertDataSource(text, point, "Drop a data file");
            this.Status.Text = "Dropped " + Path.Name(path);
        } catch (error) {
            Message.Error("Could not insert {0}: {1}", path, error.message);
        }
    }

    insertDataSource(text, point, label) {
        const page = this.pageSize();
        const margins = this.pageMargins();
        const width = page.width - margins.left - margins.right;
        const height = 280;
        const table = Data.parse(text);
        const data = {
            type: "data", source: text, xcolumn: "", ycolumn: "",
            chart: "scatter", degree: 1, bins: 0,
            model: "polynomial", palette: "default", band: "none"
        };
        if (table.headers.length >= 2) {
            data.xcolumn = table.headers[0];
            data.ycolumn = table.headers[1];
        } else if (table.headers.length) {
            data.xcolumn = table.headers[0];
        }
        if (point) {
            data.page = point.page;
            data.x = Math.max(0, Math.min(page.width - width, point.x));
            data.y = Math.max(0, Math.min(page.height - height, point.y));
            data.width = width;
            data.height = height;
        }
        this.document.regions.push(data);
        if (!point)
            this.placeNewRegion(data);
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit(label);
        const at = this.document.regions.indexOf(data);
        this.pageSelection = at;
        this.renderPageView();
        this.revealRegion(at);
    }

    insertImage(path, point) {
        if (!this.canEdit()) return;
        try {
            const bytes = File.LoadBytes(path);
            this.insertImageBytes(bytes, Path.Name(path), point,
                                  point ? "Drop an image" : "Insert image",
                                  !point);
        } catch (error) {
            Message.Error("Could not insert {0}: {1}", path, error.message);
        }
    }

    insertImageBytes(bytes, alt, point, label, settings) {
        const bitmap = Bitmap.FromBytes(bytes);
        if (!bitmap || !(bitmap.Width > 0) || !(bitmap.Height > 0))
            throw new Error("there is no image");
        const page = this.pageSize();
        const margins = this.pageMargins();
        const content = page.width - margins.left - margins.right;
        const width = Math.min(bitmap.Width, content);
        const height = width * bitmap.Height / bitmap.Width;
        const data = {
            type: "image",
            data: bytes.ToBase64(),
            pixelWidth: bitmap.Width,
            pixelHeight: bitmap.Height,
            crop: { x: 0, y: 0, width: bitmap.Width, height: bitmap.Height },
            alt: alt || "Image"
        };
        if (point) {
            data.page = point.page;
            data.x = Math.max(0, Math.min(page.width - width,
                                          point.x - width / 2));
            data.y = Math.max(0, Math.min(page.height - height, point.y));
            data.width = width;
            data.height = height;
        }
        this.document.regions.push(data);
        if (!point) {
            this.placeNewRegion(data);
            data.width = width;
            data.height = height;
        }
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit(label);
        const at = this.document.regions.indexOf(data);
        this.pageSelection = at;
        this.renderPageView();
        this.revealRegion(at);
        if (settings)
            Timer.After(0, () => this.openRegionSettings(at));
    }
    MnuInsertMatrix_Click() { this.addRegion("matrix"); }
    MnuInsertMatrixFormula_Click() { this.insertMatrix(); }
    MnuInsertSolve_Click()  { this.addRegion("solve"); }
    MnuInsertOde_Click()    { this.addRegion("ode"); }
    MnuInsertPage_Click()   { this.addRegion("pagebreak"); }

    /* ------------------------------------------------------- preferences */

    loadPreferences() {
        const get = (key, fallback) => {
            try {
                return Settings.Get(key, fallback);
            } catch (error) {
                return fallback;
            }
        };
        this.prefs = {
            auto: get("autoCalculate", true) !== false,
            delay: Math.max(50, Math.min(5000, Number(get("calculateDelay", 250)) || 250)),
            sidebar: get("showSidebar", true) !== false,
            reopen: get("reopenLast", false) === true,
            recent: Math.max(0, Math.min(20, Number(get("recentCount", 8)) || 0)),
            precision: Document.precisionValue(get("defaultPrecision", 10))
        };
        this.recentFiles = [];
        const recent = get("recentFiles", []);
        if (Array.isArray(recent))
            for (let i = 0; i < recent.length; i++)
                if (typeof recent[i] === "string" && recent[i])
                    this.recentFiles.push(recent[i]);
        this.autoCalc = this.prefs.auto;
        const width = Number(get("sidebarWidth", 270));
        this.sidebarWidth = Math.max(160, Math.min(600,
            Number.isFinite(width) ? width : 270));
    }

    savePreference(key, value) {
        try {
            Settings.Set(key, value);
        } catch (error) {
            Logger.Warning("math-papper: could not keep a setting: " + error.message);
        }
    }

    /* Menu items built from data: recent files, zoom presets, Greek
     * letters, and the check items' starting ticks. */
    buildMenus() {
        this.zoomPresets = [0.5, 0.75, 1, 1.25, 1.5, 2];
        this.MnuViewZoom.Items = this.zoomPresets.map((z) => Math.round(z * 100) + "%");
        this.greekLetters = "αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩ".split("");
        this.MnuInsertGreek.Items = this.greekLetters;
        this.MnuViewToolbar.Value = true;
        this.MnuViewFormatBar.Value = true;
        this.MnuViewSidebar.Value = true;
        this.MnuViewStatus.Value = true;
        this.MnuMathAuto.Value = this.autoCalc;
        AutoCalc.Active = this.autoCalc;
        this.showRecent();
        this.buildTemplates();
        this.buildExamples();
        this.syncZoomMenu();
    }

    /* One decision for the menu's Open recent and the welcome page's list:
     * the same papers, in the same order, with the folder beside a name that
     * two papers can share.  **With nothing to go back to, the door to
     * suggest is the other one** -- a first run's blue button is New, while
     * after one paper it is Open. */
    showRecent() {
        const items = this.recentFiles.slice(0, this.prefs.recent);
        const labels = items.map((path) =>
            Path.Name(path) + "  —  " + Path.Parent(path));
        this.MnuFileRecent.Items = labels;
        this.MnuFileRecent.Enabled = items.length > 0;

        const empty = items.length === 0;
        WelcomeRecent.Items = empty ? [Locale.Text("(none yet)")] : labels;
        LblWelcomeRecent.Visible = !empty;
        WelcomeRecent.Visible    = !empty;
        WelcomeRecent.Enabled    = !empty;
        BtnWelcomeOpen.Style = empty ? "" : "suggested-action";
        BtnWelcomeNew.Style  = empty ? "suggested-action" : "";
    }

    /* The papers that show what the program does, from the project's
     * examples folder; a build without them has an empty, disabled menu. */
    buildExamples() {
        this.exampleFiles = [];
        const dir = Path.Join(Application.Directory, "examples");
        let names = [];
        try {
            names = Directory.List(dir, "*.mpaper");
        } catch (error) {
            names = [];
        }
        names.sort();
        for (let i = 0; i < names.length; i++) {
            const name = Path.Name(names[i]);
            if (Path.Extension(name).toLowerCase() !== "mpaper")
                continue;
            this.exampleFiles.push(Path.Join(dir, name));
        }
        this.MnuFileExamples.Items = this.exampleFiles.map((path) =>
            Path.Stem(Path.Name(path)).split("-").join(" "));
        this.MnuFileExamples.Enabled = this.exampleFiles.length > 0;
    }

    rememberRecent(path) {
        if (!path || !this.prefs || this.prefs.recent <= 0)
            return;
        const list = [path];
        for (let i = 0; i < this.recentFiles.length; i++)
            if (this.recentFiles[i] !== path)
                list.push(this.recentFiles[i]);
        this.recentFiles = list.slice(0, 20);
        this.savePreference("recentFiles", this.recentFiles);
        this.savePreference("lastFile", path);
        this.showRecent();
    }

    MnuFileRecent_Click(index) { this.openRecent(index); }

    /* A row of the welcome page's list is the menu's entry of the same
     * index, so it opens the same paper.  The selection is dropped
     * afterwards: choosing the paper that is already chosen is not a change,
     * and GTK rightly does not report one -- so the same row twice would do
     * nothing the second time. */
    WelcomeRecent_Select() {
        const index = WelcomeRecent.Index;
        WelcomeRecent.Index = -1;
        if (index >= 0)
            this.openRecent(index);
    }

    openRecent(index) {
        const path = this.recentFiles[index];
        if (!path)
            return;
        if (!File.Exists(path)) {
            Message.Warning("{0} is not there any more", path);
            this.recentFiles.splice(index, 1);
            this.savePreference("recentFiles", this.recentFiles);
            this.showRecent();
            return;
        }
        this.whenSaved(() => this.open(path));
    }

    buildTemplates() {
        this.templateFiles = [];
        const dir = Path.Join(Application.Directory, "templates");
        let names = [];
        try {
            names = Directory.List(dir, "*.mpaper");
        } catch (error) {
            names = [];
        }
        names.sort();
        for (let i = 0; i < names.length; i++) {
            const name = Path.Name(names[i]);
            if (Path.Extension(name).toLowerCase() !== "mpaper")
                continue;
            this.templateFiles.push(Path.Join(dir, name));
        }
        this.MnuFileTemplates.Items = this.templateFiles.map((path) =>
            Path.Stem(Path.Name(path)).split("-").join(" "));
        this.MnuFileTemplates.Enabled = this.templateFiles.length > 0;
    }

    /* A template opens as an untitled paper: the file is a starting point,
     * not the document. */
    MnuFileTemplates_Click(index) {
        const path = this.templateFiles ? this.templateFiles[index] : null;
        if (!path)
            return;
        this.whenSaved(() => {
            try {
                const document = Document.parse(File.Load(path));
                this.newDocument(document, "");
                this.dirty = true;
                this.updateTitle();
                this.updateStatus();
                this.Status.Text = "New paper from " +
                                   Path.Stem(Path.Name(path)).split("-").join(" ");
            } catch (error) {
                Message.Error("Could not open the template {0}: {1}",
                              Path.Name(path), error.message);
            }
        });
    }

    MnuFileExamples_Click(index) {
        const path = this.exampleFiles ? this.exampleFiles[index] : null;
        if (path)
            this.whenSaved(() => this.open(path));
    }

    syncZoomMenu() {
        if (!this.zoomPresets)
            return;
        const at = this.zoomPresets.indexOf(this.pageZoom || 1);
        this.MnuViewZoom.Value = at;
    }

    /* --------------------------------------------------- unsaved changes */

    /* Run `then` once the paper may be replaced: at once when it has no
     * unsaved changes; otherwise after Save, Discard or Cancel. */
    whenSaved(then) {
        if (!this.dirty || !this.document) {
            then();
            return;
        }
        const name = this.path ? Path.Name(this.path) : "This paper";
        const dlg = new Form();
        dlg.Text = "Unsaved changes";
        dlg.Modal = true;
        dlg.Resizable = false;
        dlg.Width = 470;
        dlg.Height = 170;

        const panel = new Panel();
        panel.Arrangement = "Vertical";
        panel.Spacing = 16;
        panel.Margin = 16;
        panel.HAlign = "Fill";
        panel.VAlign = "Center";

        const message = new Label();
        message.Text = Locale.Text("{0} has changes that are not saved. What should be done with them?",
                                   name);
        message.Wrap = true;
        message.HAlign = "Start";
        panel.Add(message);

        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.Spacing = 8;
        row.HAlign = "End";

        const discard = new Button();
        discard.Text = "Discard without saving";
        discard.On("Click", () => {
            dlg.Close();
            Timer.After(0, () => {
                this.dirty = false;
                this.forgetRecovery();
                then();
            });
        });
        const cancel = new Button();
        cancel.Text = "Cancel";
        cancel.Cancel = true;
        cancel.On("Click", () => dlg.Close());
        const save = new Button();
        save.Text = "Save";
        save.Default = true;
        save.Style = "suggested-action";
        save.On("Click", () => {
            dlg.Close();
            /* The dialog has to be gone before the main window is closed or
             * the file chooser is opened over it. */
            Timer.After(0, () => this.saveThen(then));
        });
        row.Add(discard);
        row.Add(cancel);
        row.Add(save);
        panel.Add(row);
        dlg.Add(panel);
        dlg.Show();
        /* Enter saves, Escape cancels, and the safe choice starts focused. */
        Timer.After(0, () => save.SetFocus());
    }

    /* Save, asking for a path when the paper has none, and run `then` only
     * when the file was written. */
    saveThen(then) {
        if (!this.canEdit())
            return;
        if (this.path) {
            this.save(this.path);
            if (then && !this.dirty)
                then();
            return;
        }
        Dialog.SaveFile("Save the calculation paper",
                        { Name: "paper.mpaper",
                          Filters: [["Math Papper", "*.mpaper"],
                                    ["All files", "*"]] },
                        (path) => {
            this.save(path);
            if (then && !this.dirty)
                then();
        });
    }


    /* ---------------------------------------------------------- File menu */

    MnuFileClose_Click() {
        this.whenSaved(() => this.closePaper());
    }

    /* ---------------------------------------------------------- Edit menu */

    selectedView() {
        const index = this.pageSelection;
        return index >= 0 && index < this.views.length ? this.views[index] : null;
    }

    MnuEditCut_Click() {
        if (!this.canEdit()) return;
        const view = this.selectedView();
        if (!view)
            return;
        this.copyRegion(view);
        this.deleteSelected();
        this.Status.Text = "The region is on the clipboard";
    }

    MnuEditCopyRegion_Click() {
        const view = this.selectedView();
        if (view)
            this.copyRegion(view);
    }

    MnuEditCopyImage_Click() {
        const index = this.pageSelection;
        const region = index >= 0 && this.document
                     ? this.document.regions[index] : null;
        if (!region || region.type === "pagebreak") {
            this.Status.Text = "Select a region first";
            return;
        }
        this.copyRegionImage(region);
    }

    MnuEditDuplicate_Click() {
        if (!this.canEdit()) return;
        const view = this.selectedView();
        if (view)
            this.duplicateRegion(view);
    }

    MnuEditPreferences_Click() {
        PreferencesForm.edit(this.prefs, (prefs) => {
            this.prefs = prefs;
            this.savePreference("autoCalculate", prefs.auto);
            this.savePreference("calculateDelay", prefs.delay);
            this.savePreference("showSidebar", prefs.sidebar);
            this.savePreference("reopenLast", prefs.reopen);
            this.savePreference("recentCount", prefs.recent);
            this.savePreference("defaultPrecision", prefs.precision);
            this.setAutoCalc(prefs.auto);
            this.showRecent();
            this.Status.Text = "Preferences saved";
        });
    }

    /* --------------------------------------------------------------- Find */

    MnuEditFind_Click() { this.openFind(); }
    BtnFind_Click()     { this.openFind(); }
    MnuEditFindNext_Click() { this.findNext(1); }

    openFind() {
        if (!this.findPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 4;
            panel.Margin = 6;

            const findRow = new Panel();
            findRow.Arrangement = "Horizontal";
            findRow.Spacing = 4;
            const box = new TextBox();
            box.Width = 220;
            box.Placeholder = "Find in formulas and text";
            box.On("Activate", () => this.findNext(1));
            box.On("Change", () => this.findNext(0));
            const previous = new Button();
            previous.Icon = "go-up-symbolic";
            previous.Tooltip = "Previous match";
            previous.On("Click", () => this.findNext(-1));
            const next = new Button();
            next.Icon = "go-down-symbolic";
            next.Tooltip = "Next match (F3)";
            next.On("Click", () => this.findNext(1));
            const count = new Label();
            count.Width = 70;
            count.Style = "dim-label";
            findRow.Add(box);
            findRow.Add(previous);
            findRow.Add(next);
            findRow.Add(count);

            const replaceRow = new Panel();
            replaceRow.Arrangement = "Horizontal";
            replaceRow.Spacing = 4;
            const replacement = new TextBox();
            replacement.Width = 220;
            replacement.Placeholder = "Replace with";
            replacement.On("Activate", () => this.replaceCurrent());
            const replace = new Button();
            replace.Text = "Replace";
            replace.Tooltip = "Replace the match in the selected region";
            replace.On("Click", () => this.replaceCurrent());
            const all = new Button();
            all.Text = "All";
            all.Tooltip = "Replace every match in the paper";
            all.On("Click", () => this.replaceAll());
            replaceRow.Add(replacement);
            replaceRow.Add(replace);
            replaceRow.Add(all);

            const optionRow = new Panel();
            optionRow.Arrangement = "Horizontal";
            optionRow.Spacing = 12;
            const matchCase = new CheckButton();
            matchCase.Text = "Match case";
            matchCase.On("Click", () => {
                this.findCase = matchCase.Active === true;
                this.findNext(0);
            });
            const wholeWord = new CheckButton();
            wholeWord.Text = "Whole word";
            wholeWord.On("Click", () => {
                this.findWord = wholeWord.Active === true;
                this.findNext(0);
            });
            optionRow.Add(matchCase);
            optionRow.Add(wholeWord);

            panel.Add(findRow);
            panel.Add(replaceRow);
            panel.Add(optionRow);
            this.findPanel = panel;
            this.findBox = box;
            this.findCount = count;
            this.replaceBox = replacement;
            this.findCaseBox = matchCase;
            this.findWordBox = wholeWord;
        }
        Popover.Show(this.findPanel, BtnFind, { Position: "Bottom" });
        Timer.After(0, () => {
            this.findBox.SetFocus();
            this.findBox.SelectAll();
        });
    }

    /* The occurrences the paper holds, in reading order.  A text region
     * gives its plain words and the offsets the sheet can highlight; a
     * formula, solve, ODE or plot gives its fields, without an offset. */
    findOptions() {
        return { matchCase: this.findCase === true,
                 wholeWord: this.findWord === true };
    }

    findMatches(query) {
        const q = String(query || "").trim();
        const out = [];
        if (!q || !this.document)
            return out;
        const options = this.findOptions();
        for (let i = 0; i < this.document.regions.length; i++) {
            const region = this.document.regions[i];
            if (region.type === "text") {
                const plain = region.rich
                            ? Rich.plain(region.source || "")
                            : (region.source || "");
                const found = Document.findOccurrences(plain, q, options);
                for (let k = 0; k < found.length; k++)
                    out.push({ index: i, start: found[k].index,
                               end: found[k].index + found[k].length,
                               highlight: true });
                continue;
            }
            const fields = [region.source, region.equations, region.expression,
                            region.label, region.result];
            for (let f = 0; f < fields.length; f++) {
                if (typeof fields[f] !== "string")
                    continue;
                const found = Document.findOccurrences(fields[f], q, options);
                for (let k = 0; k < found.length; k++)
                    out.push({ index: i, start: -1, end: -1,
                               highlight: false });
            }
        }
        return out;
    }

    /* `direction` 1 goes to the next occurrence after the one on screen, -1
     * to the one before, 0 stays on the first one from the selection on. */
    findNext(direction) {
        const query = this.findBox ? this.findBox.Text : "";
        const matches = this.findMatches(query);
        const key = String(query || "") + "\u0000" +
                    (this.findCase ? "1" : "0") + (this.findWord ? "1" : "0");
        if (key !== this.findKey) {
            this.findKey = key;
            this.findAt = -1;
        }
        if (this.findCount)
            this.findCount.Text = query ? (matches.length ? "" : "No match") : "";
        if (!matches.length) {
            this.findHit = null;
            this.findAt = -1;
            if (this.document)
                PageCanvas.Redraw();
            return;
        }
        let at = this.findAt;
        if (direction === 0 || at < 0 || at >= matches.length) {
            at = 0;
            for (let i = 0; i < matches.length; i++)
                if (matches[i].index >= this.pageSelection) {
                    at = i;
                    break;
                }
        } else {
            at = (at + direction + matches.length) % matches.length;
        }
        this.findAt = at;
        const hit = matches[at];
        if (this.sheetEdit)
            this.finishSheetEdit();
        this.pageSelection = hit.index;
        this.findHit = hit.highlight
                     ? { index: hit.index, start: hit.start, end: hit.end }
                     : null;
        this.updateSelectionInfo();
        this.renderPageView();
        this.revealRegion(hit.index);
        if (this.findCount)
            this.findCount.Text = (at + 1) + " of " + matches.length;
        this.Status.Text = "Region " + (hit.index + 1) + " · " + (at + 1) +
                           " of " + matches.length + " for “" + query + "”";
    }

    /* Replace in the selected region, or the next match when that one holds
     * none; the paper is rebuilt and the change is one undo step. */
    replaceCurrent() {
        if (!this.canEdit()) return;
        if (!this.findBox || !this.replaceBox || !this.document)
            return;
        const query = this.findBox.Text, replacement = this.replaceBox.Text;
        const at = this.pageSelection;
        const region = at >= 0 ? this.document.regions[at] : null;
        if (!region) {
            this.findNext(1);
            return;
        }
        if (this.sheetEdit)
            this.finishSheetEdit();
        this.flushEdits();
        const count = Document.replaceIn(region, query, replacement,
                                         this.findOptions());
        if (!count) {
            this.Status.Text = "No “" + query + "” in region " + (at + 1);
            this.findNext(1);
            return;
        }
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit("Replace");
        this.Status.Text = "Replaced " + count + " in region " + (at + 1);
        this.findNext(0);
    }

    /* Replace every match in the paper, in one undo step. */
    replaceAll() {
        if (!this.canEdit()) return;
        if (!this.findBox || !this.replaceBox || !this.document)
            return;
        if (this.sheetEdit)
            this.finishSheetEdit();
        this.flushEdits();
        const count = Document.replaceText(this.document, this.findBox.Text,
                                           this.replaceBox.Text, undefined,
                                           this.findOptions());
        if (!count) {
            this.Status.Text = "No “" + this.findBox.Text + "” to replace";
            return;
        }
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit("Replace all");
        this.Status.Text = "Replaced " + count + " match" + (count === 1 ? "" : "es");
        this.findNext(0);
    }

    /* ---------------------------------------------------------- View menu */

    MnuViewToolbar_Click(on)   { Toolbar.Visible = on !== false; }
    MnuViewFormatBar_Click(on) { FormatBar.Visible = on !== false; }
    MnuViewStatus_Click(on)    { Status.Visible = on !== false; }
    MnuViewSidebar_Click(on) {
        this.setSidebar(on === undefined ? !this.sidebarVisible : on !== false);
    }
    MnuViewPalette_Click()    { this.showSideTab(0); }

    showSideTab(index) {
        this.setSidebar(true);
        SideTabs.Current = index;
        if (index === 3)
            this.refreshPages();
    }

    MnuViewPages_Click() { this.showSideTab(1); }

    pagesVisible() {
        return this.sidebarVisible && SideTabs.Current === 1;
    }

    /* A thumbnail per page, drawn at a quarter size; the current page has a
     * blue border.  The tab builds them when it is shown, not on every
     * keystroke. */
    refreshPages() {
        if (!this.document || !this.PagesHost)
            return;
        if (this.passJob || Engine.passing) {
            this.schedulePages();
            return;
        }
        this.pagesDirty = false;
        this.pagesTimer = null;
        const host = this.PagesHost;
        host.Clear();
        this.pageThumbs = [];
        const page = Document.pageOf(this.document);
        const pages = Math.max(1, Pdf.pageCount(this.document));
        const scale = 0.25;
        const width = Math.max(80, Math.round(page.width * scale));
        const height = Math.max(60, Math.round(page.height * scale));
        for (let n = 1; n <= pages; n++) {
            let bitmap = null;
            try {
                bitmap = Pdf.pageBitmap(this.document, n, scale, this.engine);
            } catch (error) {
                bitmap = null;
            }
            const row = new Panel();
            row.Arrangement = "Vertical";
            row.Spacing = 2;
            row.HAlign = "Center";
            const area = new DrawingArea();
            area.Width = width;
            area.Height = height;
            area.Tooltip = "Page " + n;
            const at = n;
            area.On("Draw", (p) => {
                p.Color = "#ffffff";
                p.Rectangle(0, 0, width, height);
                p.Fill();
                if (bitmap)
                    p.Image(bitmap, 0, 0, width, height);
                /* Every page has a hairline edge, or a white thumbnail on the
                 * sidebar's own background is a page nobody can see the shape
                 * of; the page in view takes the blue one. */
                p.Color = "#b6b6b6";
                p.LineWidth = 1;
                p.Rectangle(1, 1, width - 2, height - 2);
                p.Stroke();
                if (this.currentPageNumber() === at) {
                    p.Color = "#3584e4";
                    p.LineWidth = 2;
                    p.Rectangle(1, 1, width - 2, height - 2);
                    p.Stroke();
                }
            });
            area.On("MouseDown", (x, y, button) => {
                if (button === 1)
                    this.goToPage(at);
            });
            row.Add(area);
            const label = new Label();
            label.Text = "Page " + n;
            label.HAlign = "Center";
            label.Style = "dim-label";
            row.Add(label);
            host.Add(row);
            this.pageThumbs.push(area);
        }
        this.pagesAt = this.pageAtTop();
        this.pagesCount = pages;
    }

    /* The current page's border: only the page that lost it and the one that
     * took it are drawn again. */
    markPages(previous) {
        if (!this.pageThumbs)
            return;
        const was = this.pageThumbs[(previous || 0) - 1];
        const now = this.pageThumbs[this.pagesAt - 1];
        if (was)
            was.Redraw();
        if (now && now !== was)
            now.Redraw();
    }

    /* Coalesce the rebuilds a burst of edits would ask for. */
    schedulePages() {
        this.pagesDirty = true;
        if (!this.pagesVisible() || this.pagesTimer)
            return;
        this.pagesTimer = Timer.After(400, () => {
            this.pagesTimer = null;
            if (!this.pagesVisible() || !this.pagesDirty)
                return;
            if (this.passJob || this.sceneWork.length) {
                this.schedulePages();
                return;
            }
            this.refreshPages();
        });
    }

    MnuViewZoom_Click(index) {
        const zoom = this.zoomPresets[index];
        if (zoom)
            this.setPageZoom(zoom);
    }

    MnuViewZoomWidth_Click() {
        const size = this.sheetSize();
        const room = Math.max(200, Scroll.Width - 2 * size.pad - 24);
        this.setPageZoom(room / (size.width * Document.CanvasUnits));
    }

    MnuViewPage_Click() {
        if (!this.document)
            return;
        const pages = Math.max(1, Pdf.pageCount(this.document));
        AskText.Prompt("Page (1–" + pages + ")", (text) => {
            const page = Math.floor(Number(text));
            if (page >= 1 && page <= pages)
                this.goToPage(page);
            else
                this.Status.Text = "There is no page " + text;
        }, { Title: "Go to page", Initial: String(this.currentPageNumber()) });
    }

    goToPage(page) {
        if (!this.document)
            return;
        const pages = Math.max(1, Pdf.pageCount(this.document));
        const at = Math.max(1, Math.min(pages, Math.floor(Number(page) || 1)));
        this.pageSelection = -1;
        this.updateSelectionInfo();
        Scroll.ScrollY = Math.max(0, this.sheetPageY(at) - 20);
        this.updateStatus();
        PageCanvas.SetFocus();
    }

    stepPage(direction) {
        if (!this.document)
            return;
        const pages = Math.max(1, Pdf.pageCount(this.document));
        const at = Math.max(1, Math.min(pages,
                                        this.currentPageNumber() + direction));
        this.goToPage(at);
    }

    MnuViewProblems_Click() { this.showProblems(); }

    /* Problems: Previous and Next walk the list without closing it. */
    stepProblem(step) {
        const problems = this.problems || [];
        if (!problems.length)
            return;
        if (this.problemAt < 0)
            this.problemAt = step > 0 ? 0 : problems.length - 1;
        else
            this.problemAt = (this.problemAt + step + problems.length) %
                             problems.length;
        this.jumpToProblem(problems[this.problemAt]);
    }

    jumpToProblem(problem) {
        if (!problem || !this.document)
            return;
        this.pageSelection = problem.index;
        this.updateSelectionInfo();
        this.renderPageView();
        this.revealRegion(problem.index);
        this.Status.Text = problem.error;
    }

    showProblems() {
        if (!this.document)
            return;
        if (!this.problemsPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 4;
            panel.Margin = 6;
            panel.Width = 420;
            const title = new Label();
            title.Text = "Problems";
            title.Style = "heading";
            title.HAlign = "Start";
            panel.Add(title);
            const list = new Panel();
            list.Arrangement = "Vertical";
            list.Spacing = 2;
            list.HAlign = "Fill";
            list.HExpand = true;
            list.Width = 400;
            const scroller = new Scroller();
            scroller.Scrollbars = "Vertical";
            scroller.HExpand = true;
            scroller.Width = 400;
            scroller.Height = 300;
            scroller.Add(list);
            panel.Add(scroller);
            this.problemsScroller = scroller;
            const nav = new Panel();
            nav.Arrangement = "Horizontal";
            nav.Spacing = 6;
            nav.HAlign = "End";
            const previous = new Button();
            previous.Text = "Previous";
            previous.Width = 110;
            previous.Height = 32;
            previous.On("Click", () => this.stepProblem(-1));
            nav.Add(previous);
            const next = new Button();
            next.Text = "Next";
            next.Width = 110;
            next.Height = 32;
            next.On("Click", () => this.stepProblem(1));
            nav.Add(next);
            panel.Add(nav);
            this.problemsPanel = panel;
            this.problemsList = list;
        }
        const list = this.problemsList;
        list.Clear();
        const problems = [];
        for (let i = 0; i < this.document.regions.length; i++) {
            const error = this.regionError(this.document.regions[i]);
            const warning = this.regionWarning(this.document.regions[i]);
            if (error)
                problems.push({ index: i, error: error });
            else if (warning)
                problems.push({ index: i, error: "Warning: " + warning });
        }
        if (!problems.length) {
            const none = new Label();
            none.Text = "No errors";
            none.HAlign = "Start";
            list.Add(none);
        }
        for (let p = 0; p < problems.length; p++) {
            const problem = problems[p];
            const region = this.document.regions[problem.index];
            const button = new Button();
            button.Text = "Region " + (problem.index + 1) + " · " +
                          this.regionLabel(region) + " — " + problem.error;
            button.Tooltip = problem.error;
            button.Style = "flat";
            button.HAlign = "Fill";
            button.Ellipsize = "End";
            button.Width = 396;
            button.On("Click", () => this.jumpToProblem(problem));
            list.Add(button);
        }
        /* A popover tall enough for its list and no taller: one problem
         * should not leave 300 points of blank paper under it. */
        this.problemsScroller.Height =
            Math.min(300, Math.max(56, problems.length * 34 + 8));
        this.problems = problems;
        this.problemAt = -1;
        Popover.Show(this.problemsPanel,
                     Status.Visible ? Status : PageCanvas,
                     { Position: "Top" });
    }

    BtnZoomMenu_Click() {
        if (!this.zoomPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 2;
            panel.Margin = 6;
            const presets = this.zoomPresets.concat(["width"]);
            for (let i = 0; i < presets.length; i++) {
                const zoom = presets[i];
                const button = new Button();
                button.Text = zoom === "width" ? "Fit the page width"
                                               : Math.round(zoom * 100) + "%";
                button.Style = "flat";
                button.On("Click", () => {
                    Popover.Close(panel);
                    if (zoom === "width")
                        this.MnuViewZoomWidth_Click();
                    else
                        this.setPageZoom(zoom);
                });
                panel.Add(button);
            }
            this.zoomPanel = panel;
        }
        Popover.Show(this.zoomPanel, BtnZoomMenu, { Position: "Bottom" });
    }

    /* -------------------------------------------------------- Insert menu */

    MnuInsertFunction_Click() { this.insertFunction(); }
    MnuInsertUnit_Click()     { this.insertUnit(); }
    BtnFunction_Click()       { this.insertFunction(); }
    BtnUnit_Click()           { this.insertUnit(); }
    MnuInsertGreek_Click(index) { this.paletteInsert(this.greekLetters[index]); }
    MnuHelpFunctions_Click()  { this.insertFunction(); }

    /* Insert > Function: the dialog answers a template, which goes where a
     * palette button's would. */
    insertFunction() {
        if (!this.canEdit()) return;
        const back = this.sheetEdit ? this.sheetEdit.index : -1;
        InsertFunctionForm.choose((fn) => {
            if (back >= 0 && (!this.sheetEdit || this.sheetEdit.index !== back))
                this.startSheetEdit(back, true);
            this.paletteInsert(fn.template);
        });
    }

    insertUnit() {
        if (!this.canEdit()) return;
        const back = this.sheetEdit ? this.sheetEdit.index : -1;
        InsertUnitForm.choose(this.engine, (unit) => {
            if (back >= 0 && (!this.sheetEdit || this.sheetEdit.index !== back))
                this.startSheetEdit(back, true);
            this.paletteInsert(unit.symbol);
        });
    }

    /* Insert > Matrix: rows and columns in a popover, then a matrix of empty
     * slots -- in the open formula, or as a new one. */
    insertMatrix() {
        if (!this.matrixPanel) {
            const panel = new Panel();
            panel.Arrangement = "Vertical";
            panel.Spacing = 6;
            panel.Margin = 10;
            const caption = new Label();
            caption.Text = "Matrix size";
            caption.Style = "heading";
            const row = new Panel();
            row.Arrangement = "Horizontal";
            row.Spacing = 6;
            const rows = new SpinBox();
            rows.Min = 1;
            rows.Max = 12;
            rows.Decimals = 0;
            rows.Value = 2;
            const times = new Label();
            times.Text = "×";
            const columns = new SpinBox();
            columns.Min = 1;
            columns.Max = 12;
            columns.Decimals = 0;
            columns.Value = 2;
            row.Add(rows);
            row.Add(times);
            row.Add(columns);
            const insert = new Button();
            insert.Text = "Insert";
            insert.Style = "suggested-action";
            insert.On("Click", () => {
                Popover.Close(panel);
                this.paletteInsert(Catalog.matrixTemplate(rows.Value, columns.Value));
            });
            panel.Add(caption);
            panel.Add(row);
            panel.Add(insert);
            this.matrixPanel = panel;
        }
        /* Beside the palette that asked for it, or under Insert function
         * when the sidebar is away. */
        if (this.sidebarVisible)
            Popover.Show(this.matrixPanel, SideTabs, { Position: "Right" });
        else
            Popover.Show(this.matrixPanel, BtnFunction, { Position: "Bottom" });
    }

    /* --------------------------------------------------------- Format menu */

    MnuFormatAlignLeft_Click()   { this.alignFromBar("left"); }
    MnuFormatAlignCenter_Click() { this.alignFromBar("center"); }
    MnuFormatAlignRight_Click()  { this.alignFromBar("right"); }

    /* Align regions: every region on the selection's page that overlaps it
     * vertically (left edges) or horizontally (top edges) takes its edge. */
    alignRegions(edge) {
        if (!this.canEdit()) return;
        const index = this.pageSelection;
        const anchor = index >= 0 ? Document.geometryOf(this.document.regions[index]) : null;
        if (!anchor) {
            this.Status.Text = "Select the region the others line up with";
            return;
        }
        this.flushEdits();
        const indices = this.selectedIndices();
        let moved = 0;
        if (indices.length > 1) {
            /* The primary is the edge; the rest of the selection follows. */
            moved = Document.alignSelected(this.document, indices, index, edge);
        } else {
            /* One region selected: the regions around it line up with it. */
            for (let i = 0; i < this.document.regions.length; i++) {
                if (i === index)
                    continue;
                const region = this.document.regions[i];
                const geometry = Document.geometryOf(region);
                if (!geometry || geometry.page !== anchor.page)
                    continue;
                if (edge === "left") {
                    const below = geometry.y >= anchor.y + anchor.height ||
                                  geometry.y + geometry.height <= anchor.y;
                    if (below && Math.abs(geometry.x - anchor.x) < 60 &&
                        geometry.x !== anchor.x) {
                        region.x = anchor.x;
                        moved++;
                    }
                } else {
                    const beside = Math.abs(geometry.y - anchor.y) < 30;
                    if (beside && geometry.y !== anchor.y) {
                        region.y = anchor.y;
                        moved++;
                    }
                }
            }
        }
        this.dirty = true;
        this.renderPageView();
        this.commit(edge === "left" ? "Align left edges" : "Align top edges");
        this.Status.Text = moved + " region" + (moved === 1 ? "" : "s") + " aligned";
    }

    /* Distribute: the first and last selected stay, the gaps between the
     * others become equal. */
    distributeRegions(axis) {
        if (!this.canEdit()) return;
        const indices = this.selectedIndices();
        if (indices.length < 3) {
            this.Status.Text = "Select three regions to distribute";
            return;
        }
        this.flushEdits();
        const moved = Document.distributeSelected(this.document, indices, axis);
        this.dirty = true;
        this.renderPageView();
        this.updateSelectionInfo();
        this.commit(axis === "x" ? "Distribute horizontally"
                                 : "Distribute vertically");
        this.Status.Text = moved + " region" + (moved === 1 ? "" : "s") +
                           " distributed";
    }

    MnuFormatCrop_Click() { this.MnuCtxCrop_Click(); }
    MnuFormatRegionsLeft_Click() { this.alignRegions("left"); }
    MnuFormatRegionsTop_Click()  { this.alignRegions("top"); }
    MnuFormatDistributeH_Click() { this.distributeRegions("x"); }
    MnuFormatDistributeV_Click() { this.distributeRegions("y"); }
    MnuFormatGroup_Click()       { this.groupSelected(); }
    MnuFormatUngroup_Click()     { this.ungroupSelected(); }
    MnuFormatFront_Click()       { this.stackSelected(true); }
    MnuFormatBack_Click()        { this.stackSelected(false); }

    /* Separate regions: on each page, a region that overlaps one above it
     * moves down until it clears it, keeping 6 points between them. */
    MnuFormatSeparate_Click() {
        if (!this.canEdit()) return;
        if (!this.document)
            return;
        this.flushEdits();
        const moved = Document.separateRegions(this.document, 6);
        this.dirty = true;
        this.renderPageView();
        this.commit("Separate regions");
        this.Status.Text = moved ? moved + " region" + (moved === 1 ? "" : "s") + " moved"
                                 : "No region overlaps another";
    }

    /* ----------------------------------------------------------- Math menu */

    MnuMathCalculate_Click() { this.recalculate(); this.Status.Text = "Calculated"; }
    MnuMathAuto_Click(on)    { this.setAutoCalc(on !== false); }
    AutoCalc_Click()         { this.setAutoCalc(AutoCalc.Active === true); }

    setAutoCalc(on) {
        if (this.autoCalc === on && AutoCalc.Active === on && this.MnuMathAuto.Value === on)
            return;
        this.autoCalc = on;
        this.MnuMathAuto.Value = on;
        if (AutoCalc.Active !== on)
            AutoCalc.Active = on;
        if (on)
            this.recalculate();
        this.Status.Text = on ? "Automatic calculation is on"
                              : "Automatic calculation is off · F9 calculates";
    }

    MnuMathPrecision_Click() {
        FormatBar.Visible = true;
        this.MnuViewFormatBar.Value = true;
        Precision.SetFocus();
    }

    /* Math > Show steps: the same dialog the formula's context menu opens. */
    MnuMathSteps_Click() { this.MnuCtxSteps_Click(); }

    /* Math > Simplify, Expand and Factor: the selected formula wrapped in
     * the operation, keeping an equation's right side or a definition's
     * name.  With no formula selected it starts one with the call. */
    symbolicRegion(operation, label) {
        if (!this.document)
            return;
        const index = this.pageSelection;
        const region = index >= 0 ? this.document.regions[index] : null;
        if (!region || region.type !== "math" ||
            !String(region.source || "").trim()) {
            this.addRegion("math");
            const at = this.document.regions.length - 1;
            if (at >= 0)
                this.setMathSource(at, operation + "()", label);
            return;
        }
        const source = Engine.symbolicSource(region.source, operation);
        if (!source) {
            this.Status.Text = "Select an expression to " + operation;
            return;
        }
        this.setMathSource(index, source, label);
    }

    MnuMathFactor_Click() { this.symbolicRegion("factor", "Factor"); }
    MnuMathExpand_Click() { this.symbolicRegion("expand", "Expand"); }
    MnuMathSimplify_Click() { this.symbolicRegion("simplify", "Simplify"); }

    /* ------------------------------------------------------------ Help menu */

    MnuHelpShortcuts_Click() { ShortcutsForm.show(); }

    MnuHelpNotation_Click() { this.openNotation(); }
    MnuHelpAbout_Click() {
        AboutBox.Show({
            Name: "Math Papper",
            Summary: Locale.Text("A calculation paper: text, live math with units, " +
                                   "plots, solve blocks and ODEs."),
            Copyright: "GPL-2.0-or-later",
            Website: "https://github.com/bintana-math-paper/bintana-math-paper",
            Icon: "accessories-calculator"
        });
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
            if (region.type === "text" && region.toc === true) {
                items.push({ name: "MnuCtxToc",
                             text: "Table of contents…" });
                items.push({ name: "MnuCtxTocUpdate",
                             text: "Update table of contents" });
            } else if (region.type === "math" || region.type === "text")
                items.push({ name: "MnuCtxEdit", text: "Edit in place" });
            else if (region.type === "plot")
                items.push({ name: "MnuCtxPlot", text: "Plot settings…" });
            else
                items.push({ name: "MnuCtxSettings", text: "Settings…" });
            const tag = Document.tagValue(region.tag);
            items.push({ name: "MnuCtxTag",
                         text: tag ? "Tag… (#" + tag + ")" : "Tag…" });
            if (region.type === "math")
                items.push({ name: "MnuCtxResult",
                             text: "Result format…" });
            if (region.type === "math")
                items.push({ name: "MnuCtxDisplay",
                             text: region.evaluate === false
                                 ? "Evaluate again" : "Display only" });
            if (region.type === "math") {
                items.push({ name: "MnuCtxSource", text: "Linear source…" });
                items.push({ name: "MnuCtxFromLatex", text: "From LaTeX…" });
                items.push({ name: "MnuCtxFromMathml", text: "From MathML…" });
                if (typeof GiacFlow !== "undefined" && GiacFlow.Available)
                    items.push({ name: "MnuCtxSteps", text: "Show steps" });
                if (Engine.resultUnit(region.result) &&
                    Engine.resultQuantity(region.result))
                    items.push({ name: "MnuCtxConvert", text: "Convert to…" });
                const view = this.views[index];
                items.push({ name: "MnuCtxPick",
                             text: view && view.picked
                                 ? "Do not pick for copy"
                                 : "Pick for copy" });
                const tools = this.mathTools(region);
                if (tools.matrix) {
                    items.push({ name: "MnuCtxMatrixTools", text: "Matrix",
                                 children: [
                        { name: "MnuCtxRowAdd", text: "Add a row" },
                        { name: "MnuCtxRowDel", text: "Remove the last row" },
                        { name: "MnuCtxColAdd", text: "Add a column" },
                        { name: "MnuCtxColDel", text: "Remove the last column" }
                    ] });
                }
                if (tools.function) {
                    items.push({ name: "MnuCtxFunctionTools", text: "Function",
                                 children: [
                        { name: "MnuCtxArgAdd", text: "Add a parameter" },
                        { name: "MnuCtxArgDel", text: "Remove the last parameter" }
                    ] });
                }
            }
            items.push({ name: "MnuCtxFacts", text: "What is this?" });
            if (region.result || region.latex)
                items.push({ name: "MnuCtxCopyResult", text: "Copy result" });
            if (Latex.result(region) && Latex.result(region) !== region.result)
                items.push({ name: "MnuCtxCopyLatex",
                             text: "Copy result as LaTeX" });
            if (region.type === "text") {
                items.push({ name: "MnuCtxTextStyles",
                             text: "Text styles…" });
                items.push({ name: "MnuCtxFormat", text: "Format", children: [
                    { name: "MnuCtxBold", text: "Bold" },
                    { name: "MnuCtxItalic", text: "Italic" },
                    { name: "MnuCtxUnderline", text: "Underline" },
                    { name: "MnuCtxStrike", text: "Strikethrough" },
                    { name: "MnuCtxSuperscript", text: "Superscript" },
                    { name: "MnuCtxSubscript", text: "Subscript" },
                    { name: "MnuCtxBullets", text: "Bullet list" },
                    { name: "MnuCtxNumbers", text: "Numbered list" },
                    { name: "MnuCtxColor", text: "Text color…" },
                    { name: "MnuCtxHighlight", text: "Highlight…" },
                    { name: "MnuCtxNoColor", text: "Remove text color" },
                    { name: "MnuCtxNoHighlight", text: "Remove highlight" }
                ] });
                items.push({ name: "MnuCtxAlign", text: "Align", children: [
                    { name: "MnuCtxAlignLeft", text: "Left" },
                    { name: "MnuCtxAlignCenter", text: "Center" },
                    { name: "MnuCtxAlignRight", text: "Right" }
                ] });
            }
            items.push({ separator: true });
            if (region.type === "image")
                items.push({ name: "MnuCtxCrop", text: "Crop…" });
            items.push({ name: "MnuCtxCopy", text: "Copy this region" });
            items.push({ name: "MnuCtxDuplicate", text: "Duplicate" });
            if (Document.geometryOf(region))
                items.push({ name: "MnuCtxPage", text: "Move to page…" });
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
    MnuCtxCrop_Click() {
        if (!this.canEdit()) return;
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        const geometry = region && Document.geometryOf(region);
        if (!geometry || region.type !== "image") {
            this.Status.Text = "Select an image to crop";
            return;
        }
        this.sheetDrag = null;
        this.sheetResize = null;
        this.sheetCrop = {
            index: index, page: geometry.page, drag: null,
            box: { x0: geometry.x, y0: geometry.y,
                   x1: geometry.x + geometry.width,
                   y1: geometry.y + geometry.height }
        };
        this.Status.Text = "Drag a crop edge or corner; Enter crops; Esc cancels";
        PageCanvas.Redraw();
    }
    MnuCtxDisplay_Click() {
        if (!this.canEdit()) return;
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (!region || region.type !== "math")
            return;
        this.flushEdits();
        if (region.evaluate === false)
            delete region.evaluate;
        else
            region.evaluate = false;
        this.recalculate();
        this.dirty = true;
        this.commit(region.evaluate === false ? "Display only"
                                              : "Evaluate again");
        this.updateSelectionInfo();
        this.updateStatus();
    }
    MnuCtxSource_Click() {
        const index = this.pageSelection;
        const region = this.selectedRegion();
        if (!region || region.type !== "math")
            return;
        AskText.Prompt("Linear source", (text) => {
            this.setMathSource(index, text, "Edit the linear source");
        }, { Title: "Linear source", Initial: region.source || "" });
    }
    MnuCtxFromLatex_Click() {
        const index = this.pageSelection;
        const region = this.selectedRegion();
        if (!region || region.type !== "math")
            return;
        AskText.Prompt("Paste LaTeX", (text) => {
            try {
                const linear = MathLatex.source(text);
                if (!linear)
                    throw new Error("there is nothing to convert");
                this.setMathSource(index, linear, "Read a formula from LaTeX");
            } catch (error) {
                Message.Error("Could not read the LaTeX: {0}", error.message);
            }
        }, { Title: "From LaTeX" });
    }
    MnuCtxFromMathml_Click() {
        const index = this.pageSelection;
        const region = this.selectedRegion();
        if (!region || region.type !== "math")
            return;
        AskText.Prompt("Paste MathML", (text) => {
            try {
                const linear = Mathml.source(text);
                if (!linear)
                    throw new Error("there is nothing to convert");
                this.setMathSource(index, linear, "Read a formula from MathML");
            } catch (error) {
                Message.Error("Could not read the MathML: {0}", error.message);
            }
        }, { Title: "From MathML" });
    }
    MnuCtxFacts_Click() {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (region) {
            /* A read-only example shows the facts and the steps; its next
             * moves would write to the paper, so there are none. */
            const actions = this.readOnly ? null : {
                derivative: (expr) => this.addMathFrom(
                    "diff(" + expr + ", x) =", "Derivative", region),
                integral: (expr) => this.addMathFrom(
                    "integrate(" + expr + ", x) =", "Integral", region),
                plot: (expr) => this.addPlotFrom(expr, region),
                insert: (result) => this.addSteps(region, result)
            };
            FactsForm.show(region, actions, this.document.mathStyles,
                           this.definedNames());
        }
    }

    /* The chain runs in a Task: an integral can hold GiAC for longer than a
     * window should be frozen, and the plugin's worker half is safe.  A
     * refusal (units, parameters, a missing engine) opens the dialog at once;
     * only the call itself waits for the worker. */
    MnuCtxSteps_Click() {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return;
        const region = this.document.regions[index];
        if (!region || region.type !== "math")
            return;

        const actions = this.readOnly ? null : {
            insert: (result) => this.addSteps(region, result)
        };
        const styles = this.document.mathStyles;
        const defined = this.definedNames();
        let state = null;
        try {
            state = StepsForm.prepare(region, defined);
        } catch (error) {
            state = null;
        }
        if (!state || state.refusal || state.engine === null) {
            StepsForm.show(region, actions, styles, defined);
            return;
        }

        const task = new StepsTask();
        const show = (computed) => {
            if (this.closing)
                return;
            this.Status.Text = "";
            StepsForm.show(region, actions, styles, defined, computed);
        };
        task.Done = (answer) => {
            if (answer && answer.unavailable)
                show({ state: state,
                       error: "The engine is not available in the worker." });
            else if (answer && answer.error)
                show({ state: state, error: answer.error });
            else
                show({ state: state, result: answer.result,
                       problems: answer.problems });
        };
        task.Error = (why) => show({ state: state, error: why });
        this.Status.Text = "Calculating the steps…";
        try {
            task.Start({ engine: state.engine, timeout: 20000, server: GiacFlow.Server });
        } catch (error) {
            this.Status.Text = "";
            StepsForm.show(region, actions, styles, defined);
        }
    }

    /* A facts card's next move: a math or a plot region with the source it
     * names, under the formula the card describes when the page has room
     * (as the steps go), and at the end of the paper otherwise.  The
     * paper's definitions stay in the document; the engine evaluates the
     * new region like any other. */
    addMathFrom(source, what, region) {
        if (!this.canEdit())
            return;
        const data = { type: "math", source: source };
        if (region) {
            const index = this.document.regions.indexOf(region);
            if (index >= 0 && this.placeStepsUnder(region, index, [data], what))
                return;
        }
        this.placeNewRegion(data);
        this.document.regions.push(data);
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit(what);
        const index = this.document.regions.indexOf(data);
        this.pageSelection = index;
        this.renderPageView();
        this.revealRegion(index);
    }

    addPlotFrom(expression, region) {
        if (!this.canEdit())
            return;
        const data = PaperForm.regionDefaults.get("plot")();
        data.expression = expression;
        data.xmin = -10;
        data.xmax = 10;
        if (region) {
            const index = this.document.regions.indexOf(region);
            if (index >= 0 && this.placeStepsUnder(region, index, [data],
                                                     "Plot from the facts"))
                return;
        }
        this.placeNewRegion(data);
        this.document.regions.push(data);
        this.rebuild();
        this.recalculate();
        this.dirty = true;
        this.commit("Plot from the facts");
        const index = this.document.regions.indexOf(data);
        this.pageSelection = index;
        this.renderPageView();
        this.revealRegion(index);
    }

    /* The names the paper defines, so a step engine is not told that a
     * definition is a parameter (a := 2 makes `a` no assumption at all).
     * The definition's right side is not written out here; a definition that
     * depends on a real parameter still reaches the engine as that name. */
    definedNames() {
        const names = new Set();
        if (!this.document)
            return names;
        for (const region of this.document.regions) {
            if (region.type !== "math" || !region.source)
                continue;
            let definition = null;
            try {
                definition = Engine.definition(region.source);
            } catch (error) {
                definition = null;
            }
            if (!definition)
                continue;
            const name = definition.name;
            const open = name.indexOf("(");
            names.add(open > 0 ? name.slice(0, open).trim() : name);
        }
        return names;
    }

    /* A derivation on the sheet: each rule's name as a text region and its
     * math as a math region, placed under the formula it explains when the
     * block and what follows still fit on that page; otherwise at the end of
     * the paper, as before.  The steps are paper objects from then on --
     * saved, moved and edited like any other. */
    addSteps(region, result) {
        if (!this.canEdit())
            return;
        if (!result || !result.steps || !this.document)
            return;
        const index = this.document.regions.indexOf(region);
        if (index < 0)
            return;
        const specs = [];
        for (const step of result.steps) {
            if (step.title)
                specs.push({ type: "text", source: step.title, style: "body",
                             align: "left" });
            const clauses = StepSource.clauses(step.math);
            if (clauses !== null) {
                for (const source of clauses)
                    specs.push({ type: "math", source: source });
            } else if (step.math) {
                specs.push({ type: "text", source: step.math, style: "body",
                             align: "left" });
            }
        }
        if (!specs.length)
            return;
        if (!this.placeStepsUnder(region, index, specs))
            this.addStepsAtEnd(specs);
    }

    /* The steps under `region` when the page has room for them and for what
     * follows; false when it has not, and the caller puts them at the end.
     * A block that would push a region past the bottom margin is not forced:
     * moving content across a page here would reflow the person's layout. */
    placeStepsUnder(region, index, specs, what) {
        const base = Document.geometryOf(region);
        if (!base)
            return false;
        const page = this.pageSize();
        const margins = this.pageMargins();
        const bottom = page.height - margins.bottom;
        const x = base.x;
        const width = Math.max(80, base.width ||
                                   (page.width - x - margins.right));
        const gap = 6;
        const top = base.y + base.height + 8;
        let y = top;
        for (const spec of specs) {
            let height = 0;
            try {
                height = Pdf.height(spec, width, this.document.mathStyles,
                                    this.document.textStyles);
            } catch (error) {
                height = 0;
            }
            /* A clause that asks for its value shows the result on the same
             * line, which is taller than the source alone: the paper has
             * not evaluated it yet when this is measured. */
            const source = String(spec.source || "");
            if (spec.type === "math" &&
                new Regex(/=\s*$/).IsMatch(source) &&
                !new Regex(/(:=|>=|<=|!=)\s*$/).IsMatch(source))
                height += 12;
            spec.height = Math.max(spec.type === "text" ? 16 : 30, height || 0);
            spec.page = base.page;
            spec.x = x;
            spec.width = width;
            spec.y = y;
            y += spec.height + gap;
        }
        const height = y - gap - top;
        if (top + height > bottom)
            return false;
        /* The block starts 8 points under the formula; what follows keeps its
         * own gap after that whole footprint. */
        const footprint = height + 8;

        /* What is under the formula on this page must still fit after it. */
        for (let i = 0; i < this.document.regions.length; i++) {
            const other = this.document.regions[i];
            if (i <= index)
                continue;
            const geometry = Document.geometryOf(other);
            if (!geometry || geometry.page !== base.page ||
                geometry.y < base.y + base.height - 1)
                continue;
            if (geometry.y + footprint + geometry.height > bottom)
                return false;
        }

        for (let i = 0; i < specs.length; i++)
            this.document.regions.splice(index + 1 + i, 0, specs[i]);
        for (let i = 0; i < this.document.regions.length; i++) {
            const other = this.document.regions[i];
            if (other === region || specs.indexOf(other) >= 0)
                continue;
            const geometry = Document.geometryOf(other);
            if (geometry && geometry.page === base.page &&
                geometry.y >= base.y + base.height - 1)
                other.y += footprint;
        }

        /* The insertion is the step, before the pass can record its own
         * snapshot and leave nothing for Undo to take away. */
        this.dirty = true;
        this.commit(what || "Steps in the paper");
        this.rebuild();
        this.recalculate();
        const lastIndex = this.document.regions.indexOf(specs[specs.length - 1]);
        this.pageSelection = lastIndex;
        this.renderPageView();
        this.revealRegion(lastIndex);
        return true;
    }

    /* A region with no geometry of its own (an old file being read): the
     * steps go at the end of the paper, where every other new region goes. */
    addStepsAtEnd(specs) {
        const added = [];
        for (const spec of specs) {
            this.placeNewRegion(spec);
            this.document.regions.push(spec);
            added.push(spec);
        }
        this.dirty = true;
        this.commit("Steps in the paper");
        this.rebuild();
        this.recalculate();
        const last = this.document.regions.indexOf(added[added.length - 1]);
        this.pageSelection = last;
        this.renderPageView();
        this.revealRegion(last);
    }

    /* Convert to: the region's value with `to <unit>`, over the units of
     * the quantity its result already has.  `resultUnit` first: a result
     * that is an expression ending in a variable is not the unit that
     * variable's letter also names. */
    MnuCtxConvert_Click() {
        const index = this.pageSelection;
        const region = this.selectedRegion();
        if (!region || region.type !== "math")
            return;
        const unit = Engine.resultUnit(region.result);
        const quantity = unit ? Engine.resultQuantity(region.result) : "";
        if (!quantity) {
            this.Status.Text = "The result has no unit to convert";
            return;
        }
        InsertUnitForm.choose(this.engine, (unit) => {
            const source = Engine.convertSource(region.source, unit.symbol);
            if (source)
                this.setMathSource(index, source, "Convert to " + unit.symbol);
        }, { title: "Convert to unit", quantity: quantity });
    }

    MnuCtxPick_Click() {
        const index = this.pageSelection;
        if (index < 0)
            return;
        const view = this.viewAt(index);
        if (view)
            this.pickRegion(view, !view.picked);
    }
    MnuCtxRowAdd_Click() { this.matrixTool("row+", "Add a matrix row"); }
    MnuCtxRowDel_Click() { this.matrixTool("row-", "Remove a matrix row"); }
    MnuCtxColAdd_Click() { this.matrixTool("col+", "Add a matrix column"); }
    MnuCtxColDel_Click() { this.matrixTool("col-", "Remove a matrix column"); }
    MnuCtxArgAdd_Click() { this.parameterTool("add", "Add a parameter"); }
    MnuCtxArgDel_Click() { this.parameterTool("remove", "Remove a parameter"); }

    /* What a formula's context menu can do to it without its cursor: a
     * matrix anywhere in the tree, and a function signature. */
    mathTools(region) {
        let ast = null;
        try {
            ast = MathAst.parse(region.source || "");
        } catch (error) {
            return { matrix: false, function: false };
        }
        if (!ast)
            return { matrix: false, function: false };
        return {
            matrix: PaperForm.firstMatrix(ast) !== null,
            function: ast.type === "assign" &&
                      MathEdit.signatureContext(ast, ast) !== null
        };
    }

    static firstMatrix(node) {
        if (!node || typeof node !== "object")
            return null;
        if (node.type === "matrix")
            return node;
        const children = MathEdit.children(node);
        for (let i = 0; i < children.length; i++) {
            const found = PaperForm.firstMatrix(children[i]);
            if (found)
                return found;
        }
        return null;
    }

    matrixTool(kind, label) {
        if (!this.canEdit()) return;
        const index = this.pageSelection;
        const region = this.selectedRegion();
        if (!region || region.type !== "math")
            return;
        let ast = null;
        try {
            ast = MathAst.parse(region.source || "");
        } catch (error) {
            return;
        }
        const matrix = PaperForm.firstMatrix(ast);
        if (!matrix)
            return;
        const context = MathEdit.matrixContext(ast, matrix);
        if (!context)
            return;
        let columns = 0;
        for (let r = 0; r < matrix.rows.length; r++)
            columns = Math.max(columns, matrix.rows[r].length);
        context.row = Math.max(0, matrix.rows.length - 1);
        context.column = Math.max(0, columns - 1);
        const answer = MathEdit.matrixChange(ast, context, kind);
        this.setMathSource(index, MathAst.source(answer.root), label);
    }

    parameterTool(kind, label) {
        if (!this.canEdit()) return;
        const index = this.pageSelection;
        const region = this.selectedRegion();
        if (!region || region.type !== "math")
            return;
        let ast = null;
        try {
            ast = MathAst.parse(region.source || "");
        } catch (error) {
            return;
        }
        if (!ast || ast.type !== "assign")
            return;
        const context = MathEdit.signatureContext(ast, ast);
        if (!context)
            return;
        context.index = kind === "remove"
                      ? Math.max(0, context.parameters.length - 1) : 0;
        MathEdit.parameterChange(context, kind);
        this.setMathSource(index, MathAst.source(ast), label);
    }
    MnuCtxCopyResult_Click() {
        const region = this.selectedRegion();
        const text = region ? (region.result || region.latex || "") : "";
        if (!text) {
            this.Status.Text = "This region has no result";
            return;
        }
        Clipboard.Copy(text);
        this.Status.Text = "Copied the result";
    }
    MnuCtxCopyLatex_Click() {
        const region = this.selectedRegion();
        const latex = Latex.result(region);
        if (!latex)
            return;
        Clipboard.Copy(latex);
        this.Status.Text = "Copied the result as LaTeX";
    }
    MnuCtxPage_Click() {
        const index = this.pageSelection;
        const region = this.selectedRegion();
        const geometry = region ? Document.geometryOf(region) : null;
        if (!geometry) {
            this.Status.Text = "Select a region with a place on the page";
            return;
        }
        const pages = Math.max(1, Pdf.pageCount(this.document));
        AskText.Prompt("Move the region to a page (1–" + pages + ")",
                       (text) => {
            const page = Math.floor(Number(text));
            if (!(page >= 1 && page <= pages)) {
                this.Status.Text = "There is no page " + text;
                return;
            }
            this.moveRegionToPage(index, page);
        }, { Title: "Move to page", Initial: String(geometry.page) });
    }

    selectedRegion() {
        const index = this.pageSelection;
        if (!this.document || index < 0 ||
            index >= this.document.regions.length)
            return null;
        return this.document.regions[index];
    }

    setMathSource(index, source, label) {
        if (!this.canEdit()) return;
        const region = this.document && this.document.regions[index];
        const text = String(source === undefined || source === null ? ""
                                                                    : source).trim();
        if (!region || region.type !== "math" || !text ||
            text === region.source)
            return;
        this.flushEdits();
        region.source = text;
        this.dirty = true;
        this.rebuild();
        this.recalculate();
        this.pageSelection = index;
        this.renderPageView();
        this.updateSelectionInfo();
        this.commit(label);
        this.Status.Text = label;
    }

    moveRegionToPage(index, page) {
        if (!this.canEdit()) return;
        const region = this.document && this.document.regions[index];
        const geometry = region ? Document.geometryOf(region) : null;
        if (!geometry || geometry.page === page)
            return;
        this.flushEdits();
        const size = this.pageSize();
        region.page = page;
        region.x = Math.max(0, Math.min(size.width - Math.max(1, region.width),
                                        region.x));
        region.y = Math.max(0, Math.min(size.height - geometry.height,
                                        region.y));
        this.dirty = true;
        this.rebuild();
        this.pageSelection = index;
        this.renderPageView();
        this.updateSelectionInfo();
        this.commit("Move a region to another page");
        this.revealRegion(index);
        this.Status.Text = "Region " + (index + 1) + " on page " + page;
    }

    MnuCtxTag_Click() {
        if (this.pageSelection >= 0)
            this.openTagDialog(this.pageSelection);
    }
    MnuCtxToc_Click() {
        if (this.pageSelection >= 0)
            this.openTocSettings(this.pageSelection);
    }
    MnuCtxTocUpdate_Click() {
        if (this.pageSelection >= 0)
            this.updateToc(this.pageSelection);
    }
    MnuCtxTextStyles_Click() { this.MnuFormatText_Click(); }
    MnuCtxBold_Click()       { this.MnuFormatBold_Click(); }
    MnuCtxItalic_Click()     { this.MnuFormatItalic_Click(); }
    MnuCtxUnderline_Click()  { this.MnuFormatUnderline_Click(); }
    MnuCtxStrike_Click()     { this.MnuFormatStrike_Click(); }
    MnuCtxSuperscript_Click() { this.MnuFormatSuperscript_Click(); }
    MnuCtxSubscript_Click()  { this.MnuFormatSubscript_Click(); }
    MnuCtxBullets_Click()    { this.MnuFormatList_Click(); }
    MnuCtxNumbers_Click()    { this.MnuFormatNumbers_Click(); }
    MnuCtxColor_Click()      { this.MnuFormatColor_Click(); }
    MnuCtxHighlight_Click()  { this.MnuFormatHighlight_Click(); }
    MnuCtxNoColor_Click()    { this.MnuFormatNoColor_Click(); }
    MnuCtxNoHighlight_Click() { this.MnuFormatNoHighlight_Click(); }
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
        if (!this.canEdit()) return;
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
        if (!this.canEdit()) return;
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
        if (region.type === "image") {
            this.flushEdits();
            ImageForm.edit(region, () => {
                this.recalculate();
                this.dirty = true;
                this.commit("Image settings");
                this.updateSelectionInfo();
                this.updateStatus();
            });
            return;
        }
        if (region.type === "plot3d") {
            this.flushEdits();
            Plot3DForm.edit(region, () => {
                this.recalculate();
                this.dirty = true;
                this.commit("3D plot settings");
                this.updateSelectionInfo();
                this.updateStatus();
            });
            return;
        }
        if (region.type === "table") {
            this.flushEdits();
            TableForm.edit(region, this.document.textStyles, () => {
                this.recalculate();
                this.dirty = true;
                this.commit("Table settings");
                this.updateSelectionInfo();
                this.updateStatus();
            });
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
        if (view.setCompletion)
            view.setCompletion(Catalog.completionWords(this.engine.defined));
        /* Cancel puts the region back as it was; the dialog edits it live,
         * so a copy is the only record of the inputs. */
        const before = Document.cloneRegion(region);
        const wasDirty = this.dirty;
        let cancelled = false;
        view.data = region;
        view.mathStyles = this.document.mathStyles;
        view.textStyles = this.document.textStyles;
        view.Load(region);
        view.onChange = () => this.edited();
        if (view.setEngine)
            view.setEngine(this.engine);
        /* the region's own header -- Pick, copy, duplicate and remove -- is
         * the sheet's; in its settings a × beside Cancel and Close would
         * read as one of them */
        view.Header.Visible = false;
        /* the dialog shows the last result, and the next pass's: it is
         * presented after every pass while it is open (`calculated`) */
        this.settingsView = view;
        this.presentView(view);

        const dlg = new Form();
        dlg.Text = this.regionLabel(region) + " settings";
        dlg.Modal = true;
        /* a plot and an ODE have a preview to see: the larger dialog */
        const wide = region.type === "plot" || region.type === "ode" ||
                     region.type === "data";
        const dlgWidth = wide ? 700 : 660;
        const dlgHeight = wide ? 760 : 620;
        dlg.Width = dlgWidth;
        dlg.Height = dlgHeight;

        const host = new Panel();
        host.X = 0;
        host.Y = 0;
        host.Width = dlgWidth;
        host.Height = dlgHeight;
        host.Arrangement = "Vertical";
        host.Spacing = 6;
        host.Margin = 8;
        host.HAlign = "Fill";
        host.VExpand = true;

        const scroller = new Scroller();
        scroller.Scrollbars = "Vertical";
        scroller.HExpand = true;
        scroller.VExpand = true;
        view.Width = dlgWidth - 28;
        view.HExpand = true;
        scroller.Add(view);
        host.Add(scroller);

        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.HAlign = "End";
        row.Spacing = 6;
        const cancel = new Button();
        cancel.Text = "Cancel";
        cancel.Cancel = true;
        cancel.Width = 110;
        cancel.Height = 34;
        cancel.On("Click", () => {
            cancelled = true;
            dlg.Close();
        });
        row.Add(cancel);
        const close = new Button();
        close.Text = "OK";
        close.Default = true;
        close.Width = 110;
        close.Height = 34;
        close.On("Click", () => dlg.Close());
        row.Add(close);
        host.Add(row);

        dlg.Add(host);
        dlg.On("Close", () => {
            this.settingsView = null;
            if (cancelled && before)
                this.document.regions[index] = before;
            this.dirty = cancelled ? wasDirty : true;
            this.rebuild();
            this.recalculate();
            this.renderPageView();
            this.pageSelection = index;
            this.updateSelectionInfo();
            PageCanvas.Redraw();
            if (!cancelled)
                this.commit(this.regionLabel(this.document.regions[index]) +
                            " settings");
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

    /* The error a region shows, including the matrix and data regions,
     * whose summaries are made outside the evaluation pass.  The answer is
     * kept on the region for its inputs, so a status update does not compute
     * a matrix again on every keystroke. */
    regionWarning(region) {
        const warning = region && region.warning ? region.warning : "";
        const redefinition = region && this.redefinitions
                           ? this.redefinitions.get(region) : "";
        if (warning && redefinition)
            return warning + " · " + redefinition;
        return redefinition || warning;
    }

    regionError(region) {
        if (!region)
            return "";
        if (region.error)
            return region.error;
        if (region.type !== "matrix" && region.type !== "data")
            return "";
        const key = Document.resultKey(region);
        if (region.errorKey === key)
            return region.errorText || "";
        let error = "";
        try {
            if (region.type === "matrix")
                error = LinearAlgebra.errorOf(region.source || "",
                                              region.operation || "determinant",
                                              region.right || "");
            else
                Data.summary(region.source || "", region.xcolumn || "",
                             region.ycolumn || "", region.degree, region.model);
        } catch (failure) {
            error = Engine.message(failure);
        }
        region.errorKey = key;
        region.errorText = error;
        return error;
    }

    updateStatus() {
        this.updateTitle();
        if (!this.document) {
            this.problemsCount = 0;
            Status.Tooltip = "";
            Status.Text = "No paper";
            return;
        }

        let errors = 0, warnings = 0;
        for (let i = 0; i < this.document.regions.length; i++) {
            if (this.regionError(this.document.regions[i]))
                errors++;
            else if (this.regionWarning(this.document.regions[i]))
                warnings++;
        }

        this.problemsCount = errors + warnings;
        Status.Tooltip = this.problemsCount ? "Click to see the problems" : "";
        const page = this.currentPageNumber();
        const pages = Math.max(1, Pdf.pageCount(this.document));
        const top = this.pageAtTop();
        if (this.pagesAt !== top) {
            const previous = this.pagesAt;
            this.pagesAt = top;
            this.markPages(previous);
        }
        if (this.pagesCount !== pages)
            this.schedulePages();
        let text = "Page " + page + " of " + pages + " · " +
                   this.document.regions.length + " region" +
                   (this.document.regions.length === 1 ? "" : "s");
        const selected = this.pageSelection;
        if (selected >= 0 && selected < this.document.regions.length) {
            const region = this.document.regions[selected];
            const geometry = Document.geometryOf(region);
            text += " · " + this.regionLabel(region);
            const selectedTag = Document.tagValue(region.tag);
            if (selectedTag)
                text += " · #" + selectedTag;
            if (geometry)
                text += " · p" + geometry.page + " · " +
                        Math.round(geometry.width) + " × " +
                        Math.round(geometry.height) + " at " +
                        Math.round(geometry.x) + ", " +
                        Math.round(geometry.y);
        }
        let stale = 0;
        for (let i = 0; i < this.document.regions.length; i++) {
            const region = this.document.regions[i];
            if ((region.type === "math" || region.type === "solve" ||
                 region.type === "ode" || region.type === "plot3d") &&
                Document.isStale(region))
                stale++;
        }
        if (errors)
            text += " · " + errors + " error" + (errors === 1 ? "" : "s");
        if (warnings)
            text += " · " + warnings + " warning" +
                    (warnings === 1 ? "" : "s");
        if (stale && !this.passJob && !this.sceneWork.length)
            text += " · " + stale + " result" + (stale === 1 ? "" : "s") +
                    (stale === 1 ? " needs" : " need") + " Calculate";
        if (this.passJob || this.sceneWork.length)
            text += " · calculating…";
        if (this.readOnly)
            text += " · read-only example";
        if (this.dirty)
            text += " · modified";
        Status.Text = text;
    }

    /* ------------------------------------------------------------- handlers */

    Precision_Change() {
        if (!this.canEdit()) return;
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

    /* The welcome page's doors are the commands the toolbar and the menu
     * already carry: the page exists because a window with no paper has
     * nowhere else to put them, not because they are different commands. */
    BtnWelcomeNew_Click()     { this.BtnNew_Click(); }
    BtnWelcomeOpen_Click()    { this.BtnOpen_Click(); }
    BtnWelcomeExample_Click() {
        this.whenSaved(() => {
            this.newDocument(Document.example(), "");
            this.Status.Text = "The example paper";
        });
    }

    BtnNew_Click() {
        this.whenSaved(() => {
            const blank = new Document("");
            blank.precision = this.prefs.precision;
            this.newDocument(blank, "");
            this.Status.Text = "A new paper";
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
        Dialog.OpenFile("Import a spreadsheet",
                        { Filters: [["Excel workbook", "*.xlsx"],
                                    ["All files", "*"]] },
                        (path) => this.importXlsx(path));
    }

    BtnSave_Click() {
        this.saveThen();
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

    MnuPng_Click() {
        if (!this.document)
            return;
        let page = 1;
        if (this.pageSelection >= 0) {
            const geometry = Document.geometryOf(this.document.regions[this.pageSelection]);
            if (geometry)
                page = geometry.page;
        } else {
            page = this.sheetShown().first;
        }
        const name = (this.path ? Path.Stem(this.path) : "paper") + "-" + page + ".png";
        Dialog.SaveFile("Export the page as PNG",
                        { Name: name, Filters: [["PNG images", "*.png"]] },
                        (path) => this.png(path, page));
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

    /* One line per assertion, for the `--check-*` runs: the value is the
     * assertion and there is no golden. */
    checkValue(prefix, what, got, want) {
        const same = got === want;
        Console.WriteLine(prefix + " " + what + ": " + got +
                          (same ? " ok" : " (want " + want + ") FAILED"));
        return same;
    }

    /* `--check-welcome`, without a person: the page a start with no paper
     * lands on, the commands a paper owns greyed, and the ways in working.
     * The values are the assertion, as in `--check`; there is no golden. */
    checkWelcome() {
        let ok = true;
        const eq = (what, got, want) => this.checkValue("welcome", what, got, want);
        try {
            /* A bare stack, not a notebook: there is nothing to click between
             * a paper and no paper, and a strip over an empty workspace would
             * be a tab strip with nothing in it. */
            ok = eq("the pages are a bare stack", Pages.Strip, "None") && ok;
            ok = eq("with two of them", Pages.Count, 2) && ok;

            /* A start with nothing named leaves nothing open, which is the
             * one thing the page exists to say. */
            ok = eq("no paper is loaded", this.document, null) && ok;
            ok = eq("and the page is the welcome one", Pages.Current,
                    PAGE_WELCOME) && ok;

            /* The menu bar is on the window, so the commands that need a
             * paper have to be greyed here or they would be a crash rather
             * than a grey line; New and Open stay. */
            ok = eq("Save is greyed", this.MnuFileSave.Enabled, false) && ok;
            ok = eq("Save as", this.MnuFileSaveAs.Enabled, false) && ok;
            ok = eq("Export PNG", this.MnuPng.Enabled, false) && ok;
            ok = eq("Close paper", this.MnuFileClose.Enabled, false) && ok;
            ok = eq("Insert Math", this.MnuInsertMath.Enabled, false) && ok;
            ok = eq("Format Group", this.MnuFormatGroup.Enabled, false) && ok;
            ok = eq("Calculate", this.MnuMathCalculate.Enabled, false) && ok;
            ok = eq("Find", this.MnuEditFind.Enabled, false) && ok;
            ok = eq("while New", this.MnuFileNew.Enabled, true) && ok;
            ok = eq("and Open", this.MnuFileOpen.Enabled, true) && ok;
            ok = eq("and Preferences", this.MnuEditPreferences.Enabled,
                    true) && ok;

            /* The list, empty and not: one place decides whether there is
             * anything to open, so the menu and the page cannot disagree. */
            this.recentFiles = [];
            this.showRecent();
            ok = eq("an empty list says so", WelcomeRecent.Items[0],
                    Locale.Text("(none yet)")) && ok;
            ok = eq("the menu is out of reach", this.MnuFileRecent.Enabled,
                    false) && ok;
            ok = eq("and so is the page's", WelcomeRecent.Enabled, false) && ok;
            ok = eq("with no heading over it", LblWelcomeRecent.Visible,
                    false) && ok;
            ok = eq("and no empty box", WelcomeRecent.Visible, false) && ok;
            ok = eq("New is the door suggested", BtnWelcomeNew.Style,
                    "suggested-action") && ok;
            ok = eq("and Open is not", BtnWelcomeOpen.Style, "") && ok;

            /* Two papers, so the folder beside the name is what tells them
             * apart -- two papers called `paper.mpaper` are two papers. */
            const one = Path.Join(Application.Directory, "examples", "plane.mpaper");
            const two = Path.Join(Application.Directory, "examples", "odes.mpaper");
            this.recentFiles = [one, two];
            this.showRecent();
            ok = eq("both are listed", WelcomeRecent.Count, 2) && ok;
            ok = eq("with the folder beside the name", WelcomeRecent.Items[0],
                    Path.Name(one) + "  —  " + Path.Parent(one)) && ok;
            ok = eq("and the heading is there", LblWelcomeRecent.Visible,
                    true) && ok;
            ok = eq("and the list is there", WelcomeRecent.Visible,
                    true) && ok;
            ok = eq("and the list can be chosen from", WelcomeRecent.Enabled,
                    true) && ok;
            ok = eq("and the menu agrees", this.MnuFileRecent.Enabled,
                    true) && ok;
            ok = eq("Open is the door suggested", BtnWelcomeOpen.Style,
                    "suggested-action") && ok;
            ok = eq("and New is not", BtnWelcomeNew.Style, "") && ok;

            /* A door opens the workspace and gives it back its commands. */
            this.BtnWelcomeExample_Click();
            ok = eq("the example brings the workspace up", Pages.Current,
                    PAGE_WORK) && ok;
            ok = eq("with a paper in it", this.document !== null, true) && ok;
            ok = eq("and Save back", this.MnuFileSave.Enabled, true) && ok;

            /* Close paper is the way back, and the window is empty again. */
            this.closePaper();
            ok = eq("Close paper returns to the welcome page", Pages.Current,
                    PAGE_WELCOME) && ok;
            ok = eq("with nothing open again", this.document, null) && ok;
            ok = eq("and the commands greyed again",
                    this.MnuFileSave.Enabled, false) && ok;

            /* New is the other door, and it opens a blank paper. */
            this.BtnWelcomeNew_Click();
            ok = eq("New brings the workspace up", Pages.Current,
                    PAGE_WORK) && ok;
            ok = eq("with a blank paper", this.document !== null, true) && ok;
            ok = eq("and nothing to save yet", this.dirty, false) && ok;
        } catch (error) {
            Console.WriteLine("welcome FAILED: " + error.message);
            ok = false;
        }
        Application.Quit(ok ? 0 : 1);
    }

    /* `--check-pages`, without a person: a thumbnail per page, and the page
     * a thumbnail opens is the one marked -- including a scroll that lands
     * exactly on a fractional page top, where the integers of `ScrollY` used
     * to answer the page before.  Needs a paper of more than one page. */
    checkPages() {
        let ok = true;
        const eq = (what, got, want) => this.checkValue("pages", what, got, want);
        try {
            ok = eq("there is a paper", this.document !== null, true) && ok;
            if (!this.document) {
                Application.Quit(1);
                return;
            }
            const pages = Math.max(1, Pdf.pageCount(this.document));
            ok = eq("with more than one page", pages > 1, true) && ok;

            /* Showing the Pages tab draws one thumbnail per page. */
            this.showSideTab(1);
            ok = eq("a thumbnail per page", this.pageThumbs.length, pages) && ok;

            const at = Math.min(3, pages);
            this.goToPage(at);
            ok = eq("the sheet shows the page asked for",
                    this.currentPageNumber(), at) && ok;
            ok = eq("and its thumbnail is the marked one",
                    this.pagesAt, at) && ok;

            /* The regression: a page top is fractional and `ScrollY` reads
             * back rounded, so a scroll exactly at the top of page N used to
             * answer N - 1. */
            const size = this.sheetSize();
            const stride = size.height * this.sheetZoom() + size.gap;
            Scroll.ScrollY = size.pad + (at - 1) * stride - 20;
            ok = eq("a scroll exactly at a page top is that page",
                    this.pageAtTop(), at) && ok;

            this.goToPage(1);
            ok = eq("and back to the first page",
                    this.currentPageNumber(), 1) && ok;
            ok = eq("marking the first page", this.pagesAt, 1) && ok;
        } catch (error) {
            Console.WriteLine("pages FAILED: " + error.message);
            ok = false;
        }
        Application.Quit(ok ? 0 : 1);
    }

    /* `--check-split`, without a person: the divider moves, the sidebar
     * takes the width, the sheet begins after it, and the sheet's canvas is
     * its own width -- the minimum the Scroller is handed, not the view, or
     * the split would have nothing to give.  Needs a paper, so there is a
     * sheet with a width. */
    checkSplit() {
        let ok = true;
        const eq = (what, got, want) => this.checkValue("split", what, got, want);
        const size = this.sheetSize();
        const content = Math.round(size.width * this.sheetZoom()) + 2 * size.pad;
        try {
            Workspace.Position = 380;
            Timer.After(200, () => {
                try {
                    ok = eq("the divider moved", Math.round(SideTabs.Bounds().Width),
                            380) && ok;
                    ok = eq("the sheet begins after it", Math.round(Scroll.Bounds().X),
                            381) && ok;
                    ok = eq("the canvas is the sheet's own width",
                            this.canvasWidth(), content) && ok;
                    /* Below the 270 the form used to pin it to. */
                    Workspace.Position = 220;
                    Timer.After(200, () => {
                        try {
                            ok = eq("and it can go narrower",
                                    Math.round(SideTabs.Bounds().Width), 220) && ok;
                        } catch (error) {
                            Console.WriteLine("split FAILED: " + error.message);
                            ok = false;
                        }
                        Application.Quit(ok ? 0 : 1);
                    });
                } catch (error) {
                    Console.WriteLine("split FAILED: " + error.message);
                    Application.Quit(1);
                }
            });
        } catch (error) {
            Console.WriteLine("split FAILED: " + error.message);
            Application.Quit(1);
        }
    }

    /* Returning true keeps the window open: a paper with unsaved changes
     * asks first.  The debug flags close without asking. */
    Form_Close() {
        if (this.dirty && !this.closeAgreed && !this.captureDirectory &&
            !this.mathmlPath && !this.pdfPath && !this.checkFlag &&
            !this.invokeArgs.length && !this.savePath) {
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
        if (this.zoomTimer)
            this.zoomTimer.Stop();
        this.closing = true;
        this.forgetRecovery();
        this.planeJobs.forEach((job) => job.task.Stop({ KillAfter: 0 }));
        if (this.passJob)
            this.passJob.task.Stop({ KillAfter: 0 });
        this.cancelScenes();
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
    ["plot3d", "3D plot"], ["data", "Data"], ["matrix", "Matrix"],
    ["table", "Table"], ["image", "Image"], ["solve", "Solve"],
    ["ode", "ODE"], ["pagebreak", "Page break"]
]);
PaperForm.regionDefaults = new Map([
    ["math", () => ({ type: "math", source: "" })],
    ["text", () => ({ type: "text", source: "" })],
    ["pagebreak", () => ({ type: "pagebreak" })],
    ["data", () => ({ type: "data", source: "x, y\n1, 2\n2, 4\n3, 5",
                      xcolumn: "", ycolumn: "", chart: "scatter",
                      degree: 1, bins: 0, model: "polynomial",
                      palette: "default", band: "none" })],
    ["matrix", () => ({ type: "matrix", source: "1, 2\n3, 4",
                        operation: "determinant", right: "" })],
    ["table", () => ({ type: "table",
                       rows: [["Columna 1", "Columna 2"], ["", ""]],
                       header: true, align: "left", border: true,
                       style: "body" })],
    ["plot", () => ({ type: "plot", expression: "sin(x)", xmin: 0,
                      xmax: 6.283185307, labels: "" })],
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
