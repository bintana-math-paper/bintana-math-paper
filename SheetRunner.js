/*
 * SheetRunner -- the state of evaluating a paper and building its scenes:
 * the pass job and its waiters, the plane plots traced in a worker, the 3D
 * scenes queued near the view and deferred for later pages, the warm-up turns
 * that make their sheet bitmaps, and cancelling all of it when the paper
 * goes away.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetRunner {

    constructor(form) {
        this.form = form;
        this.planeJobs = new Map();
        this.planeWindow = new Set();
        this.planePass = -1;
        this.passJob = null;
        this.passAgain = false;
        this.passWaiters = [];
        this.passHere = false;
        this.sceneWork = [];
        this.sceneLater = [];
        this.sceneTimer = null;
        this.warmTimer = null;
        this.stepsTask = null;
    }

    /* A step chain has a server of its own in the worker: a new chain
     * replaces the old one and closing the paper stops it at once. */
    startSteps(task) {
        if (this.stepsTask)
            this.stepsTask.Stop({ KillAfter: 0 });
        this.stepsTask = task;
    }

    finishSteps(task) {
        if (this.stepsTask === task)
            this.stepsTask = null;
    }

    /* Stop every job of the paper that is going away. */
    stopJobs() {
        this.planeJobs.forEach((job) => job.task.Stop({ KillAfter: 0 }));
        this.planeJobs.clear();
        this.planeWindow.clear();
        if (this.passJob) {
            this.passJob.task.Stop({ KillAfter: 0 });
            this.passJob = null;
            Engine.passing = false;
            this.passAgain = false;
            this.passWaiters = [];
        }
        if (this.stepsTask) {
            this.stepsTask.Stop({ KillAfter: 0 });
            this.stepsTask = null;
        }
        this.cancelScenes();
    }

    viewAt(index) {
        const stub = this.form.views.at(index);
        if (!stub || !stub.stub)
            return stub || null;
        const view = this.makeView(stub.data, index);
        if (!view)
            return null;
        view.picked = stub.picked;
        this.form.Regions.Add(view);
        this.form.views.set(index, view);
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
            ["separator", SeparatorRegion],
            ["control", ControlRegion],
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
        view.mathStyles = this.form.file.document.mathStyles;
        view.textStyles = this.form.file.document.textStyles;
        view.picked = false;
        view.Load(data);
        view.onChange = () => this.form.edited();
        view.onEdit = (before, after) => this.form.recordFormulaEdit(view, before, after);
        view.onUndo = () => this.form.undoStep();
        view.onRedo = () => this.form.redoStep();
        view.onPick = (pickedView, active) => this.form.pickRegion(pickedView, active);
        view.onCopyRegion = () => this.form.copyRegion(view);
        view.onDuplicate = () => this.form.duplicateRegion(view);
        view.onRemove = () => this.form.removeRegion(view);
        if (data.type === "math") {
            view.definitionOf = (name) => this.form.definitionOf(name);
            view.onDefinition = (name) => this.form.goToDefinition(name);
        }

        if (view.setEngine)
            view.setEngine(this.form.engine);

        view.Name = "Region" + (index + 1);
        return view;
    }

    rebuild() {
        this.form.findState.hit = null;
        const scrollY = this.form.Scroll.ScrollY;
        if (this.form.file.document) {
            Pdf.refreshToc(this.form.file.document);
            Document.placeFlow(this.form.file.document);
            /* Opening keeps an old paper's anchors as they were saved; every
             * edit drops the anchor of a page that now has content. */
            if (!this.form.loadingDocument)
                Document.prunePageAnchors(this.form.file.document);
            if (typeof TextFlow !== "undefined")
                TextFlow.resolve(this.form.file.document);
        }
        this.clearSheet();

        /* An editor per region is made the first time one is needed
         * (`viewAt`): they are hidden until a region is edited in place, and
         * making a hundred of them was most of the second a paper took to
         * open -- and again after every edit, which ends in a rebuild. */
        for (let i = 0; i < this.form.file.document.regions.length; i++) {
            const data = this.form.file.document.regions[i];
            if (PaperForm.viewTypes.indexOf(data.type) >= 0)
                this.form.views.add({ data: data, picked: false, stale: true, stub: true });
        }

        this.form.Precision.Value = Document.precisionValue(this.form.file.document.precision);
        this.form.updatePageInfo();
        this.form.updatePickButton();
        this.form.pageSelection = -1;
        this.form.updateSelectionInfo();
        this.form.applyPageView();
        /* A rebuild (an editor closing, a settings dialog, formatting) must
         * not take the sheet back to the top. */
        this.form.Scroll.ScrollY = Math.max(0, scrollY);
        this.form.schedulePages();
    }

    /* The in-place editor and the region views go: a rebuild makes them
     * again, and a window with no paper (`showWelcome`) has nothing for them
     * to show.  The text editor's blinking stops with its host, or it would
     * keep a timer on a widget that is gone. */
    clearSheet() {
        if (this.form.session.inlineMath)
            this.form.closeInlineMath(false, false);
        if (this.form.session.edit) {
            const edit = this.form.session.edit;
            if (edit.text && edit.view.stopEditing)
                edit.view.stopEditing();
            this.form.session.edit = null;
            edit.view.onBareEscape = null;
            edit.view.Remove();
            edit.host.Remove();
            if (edit.frame)
                edit.frame.Remove();
            if (edit.ring)
                for (let i = 0; i < edit.ring.length; i++)
                    edit.ring[i].Remove();
        }
        this.form.session.clear();
        this.form.views.clear();
        this.form.Regions.Clear();
    }

    /* A pass is a worker's (`EvalTask`): the window sends the paper, and
     * stays alive while it is evaluated; the answer is applied only if no
     * input changed meanwhile, and another pass is started when one did.
     * Where no worker can evaluate -- a runtime without tasks, a worker that
     * does not start or answer -- the pass is the window's, as before
     * (`recalculateHere`). */
    recalculate() {
        this.form.refreshRedefinitions();
        if (this.form.timer) {
            this.form.timer.Stop();
            this.form.timer = null;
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
        const clean = this.form.history.isClean();
        /* a new pass takes the definitions the scenes would read */
        this.cancelScenes();
        let message;
        try {
            message = Engine.passMessage(this.form.file.document,
                                          this.form.watches || []);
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
        this.form.updateStatus();
    }

    /* What a pass reads: every region's inputs, and the precision.  A move or
     * a resize is not among them. */
    passInputs() {
        return JSON.stringify([this.form.file.document.precision,
                               this.form.file.document.regions.map(Document.regionKey)]);
    }

    /* A worker answered.  Its answer is applied when the inputs it was asked
     * about are still the paper's; otherwise another pass starts and the
     * waiters (`whenCalculated`) wait for that one. */
    passDone(job, answer, why) {
        if (this.passJob !== job)
            return;
        this.passJob = null;
        Engine.passing = false;
        if (this.form.closing)
            return;
        if (!answer || answer.unavailable) {
            Logger.Warning("math-papper: the paper is evaluated in the window" +
                           (why ? ": " + why : ": the worker did not answer"));
            this.passHere = true;
            this.recalculateHere();
            return;
        }
        /* another pass when an input changed, or when one was asked for
         * while this one ran for a reason the regions do not show (a unit
         * of the person's own, Calculate): it was set and never read */
        if (this.passAgain || this.passInputs() !== job.inputs) {
            this.passAgain = false;
            this.recalculate();
            return;
        }
        Engine.forget();
        Engine.applyPass(this.form.file.document, answer);
        PaperWatch.applyResults(this.form, answer.watches || []);
        this.queueScenes(this.form.engine.sceneWork(this.form.file.document));
        this.calculated(job.clean);
    }

    /* The pass on this thread, for where a worker cannot do it. */
    recalculateHere() {
        this.cancelScenes();
        const clean = this.form.history.isClean();
        this.form.engine.evaluateDocument(this.form.file.document);
        PaperWatch.applyResults(this.form,
            this.form.engine.watchValues(this.form.watches || []));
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
        if (type === "math" || type === "solve" || type === "ode")
            view.Present(view.data);
        else if (type === "plot")
            view.Redraw();
    }

    /* What every pass ends with, wherever it ran. */
    calculated(clean) {
        this.form.fitSheetGeometry();
        this.form.history.refresh(clean);

        /* The inputs each region had when its result was made, so a later
         * edit can show that the result is old while the automatic
         * calculation is off. */
        for (let i = 0; i < this.form.file.document.regions.length; i++) {
            const region = this.form.file.document.regions[i];
            region.evaluatedKey = Document.resultKey(region);
        }

        /* The views are the in-place editors, hidden until one is opened:
         * the one open now shows the new result, the others when they open
         * (`presentView`) -- presenting thirty hidden editors was a quarter
         * of a second of every pass. */
        for (let i = 0; i < this.form.views.count; i++) {
            const view = this.form.views.at(i);
            view.stale = true;
            if (this.form.session.edit && this.form.session.edit.view === view)
                this.presentView(view);
        }
        if (this.form.settingsView)
            this.presentView(this.form.settingsView);
        this.form.renderPageView();
        this.form.updateSelectionInfo();
        this.form.updateStatus();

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
        const shown = this.form.sheetShown();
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
        const shown = this.form.sheetShown();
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
        this.form.updateStatus();
        this.runWaiters();
        this.warmSheet();
    }

    nextScene(delay) {
        if (this.sceneTimer || (!this.sceneWork.length && !this.sceneLater.length))
            return;
        this.sceneTimer = Timer.After(delay || 20, () => {
            this.sceneTimer = null;
            if (this.form.closing)
                return;
            if (this.form.scrolling()) {
                this.nextScene(150);
                return;
            }
            if (!this.sceneWork.length && this.resumeScenes())
                return;
            if (!this.sceneWork.length) {
                this.finishScenes();
                return;
            }
            const shown = this.form.sheetShown();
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
            if (job.cancelled || this.form.closing)
                return;
            job.task = null;
            if (why)
                Logger.Warning("math-papper scene worker: " + why);
            if (fallback)
                Engine.buildScene(job.region, job.dependencyKey);
            this.form.PageCanvas.Redraw();
            this.form.updateStatus();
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
        if (this.warmTimer || this.form.closing || !this.form.file.document || !this.form.PageSurface.Visible)
            return;
        if (this.passJob || this.sceneWork.length || this.form.pageState.zoomTimer || this.form.session.resize)
            return;
        this.warmTimer = Timer.After(delay || 20, () => {
            this.warmTimer = null;
            if (this.passJob || this.sceneWork.length || this.form.pageState.zoomTimer ||
                this.form.session.resize || this.form.closing)
                return;
            if (this.form.scrolling()) {
                this.warmSheet(150);
                return;
            }
            /* a scroll brought a deferred scene's page near: build it, and
             * the bitmaps wait for the scene turns to end */
            if (this.resumeScenes())
                return;
            if (this.warmOne()) {
                /* the plot may be in view, drawn as waiting for this */
                this.form.PageCanvas.Redraw();
                this.warmSheet();
            }
        });
    }

    /* The nearest plot with no bitmap at this zoom **on a page the view
     * shows**, and false when there is none left -- a plot further away is
     * made when a scroll brings its page into `sheetShown`, so opening a long
     * paper does not raster the whole of it. */
    warmOne() {
        const shown = this.form.sheetShown();
        const middle = (shown.first + shown.last) / 2;
        const pixels = this.form.sheetZoom() * (Screen.Scale > 0 ? Screen.Scale : 1);
        const plots = [];
        this.form.file.document.regions.forEach((region, i) => {
            const geometry = Document.geometryOf(region);
            if (region.type === "plot3d" && region.scene && geometry &&
                geometry.page >= shown.first && geometry.page <= shown.last &&
                !(this.form.session.edit && this.form.session.edit.index === i))
                plots.push({ region: region, geometry: geometry,
                             distance: Math.abs(geometry.page - middle) });
        });
        plots.sort((a, b) => a.distance - b.distance);
        for (const plot of plots)
            if (Pdf.prepareSheet(plot.region, plot.geometry.width,
                                 this.form.file.document.mathStyles,
                                 this.form.file.document.textStyles, pixels))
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
            if (pass !== Engine.pass || this.form.closing)
                return;
            if (layout)
                Engine.keep(key, layout);
            else
                this.planeWindow.add(text);
            this.form.PageCanvas.Redraw();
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
}
