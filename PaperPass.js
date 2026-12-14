/*
 * PaperPass -- rebuilding the sheet's views, the background evaluation of
 * the paper, applying its answer, restoring a cached result, building and
 * queuing 3D scenes, waiting for a calculation and cancelling the work.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperPass {

    static viewAt(form, index) {
        const stub = form.views[index];
        if (!stub || !stub.stub)
            return stub || null;
        const view = form.makeView(stub.data, index);
        if (!view)
            return null;
        view.picked = stub.picked;
        form.Regions.Add(view);
        form.views[index] = view;
        form.presentView(view);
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

    static makeView(form, data, index) {
        const View = PaperForm.viewClasses.get(data.type);
        if (!View)
            return null;
        const view = new View();

        view.data = data;
        view.mathStyles = form.document.mathStyles;
        view.textStyles = form.document.textStyles;
        view.picked = false;
        view.Load(data);
        view.onChange = () => form.edited();
        view.onEdit = (before, after) => form.recordFormulaEdit(view, before, after);
        view.onUndo = () => form.undoStep();
        view.onRedo = () => form.redoStep();
        view.onPick = (pickedView, active) => form.pickRegion(pickedView, active);
        view.onCopyRegion = () => form.copyRegion(view);
        view.onDuplicate = () => form.duplicateRegion(view);
        view.onRemove = () => form.removeRegion(view);
        if (data.type === "math") {
            view.definitionOf = (name) => form.definitionOf(name);
            view.onDefinition = (name) => form.goToDefinition(name);
        }

        if (view.setEngine)
            view.setEngine(form.engine);

        view.Name = "Region" + (index + 1);
        return view;
    }

    static rebuild(form) {
        form.findHit = null;
        const scrollY = form.Scroll.ScrollY;
        if (form.document) {
            Pdf.refreshToc(form.document);
            Document.placeFlow(form.document);
        }
        form.clearSheet();

        /* An editor per region is made the first time one is needed
         * (`viewAt`): they are hidden until a region is edited in place, and
         * making a hundred of them was most of the second a paper took to
         * open -- and again after every edit, which ends in a rebuild. */
        for (let i = 0; i < form.document.regions.length; i++) {
            const data = form.document.regions[i];
            if (PaperForm.viewTypes.indexOf(data.type) >= 0)
                form.views.push({ data: data, picked: false, stale: true, stub: true });
        }

        form.Precision.Value = Document.precisionValue(form.document.precision);
        form.updatePageInfo();
        form.updatePickButton();
        form.pageSelection = -1;
        form.updateSelectionInfo();
        form.applyPageView();
        /* A rebuild (an editor closing, a settings dialog, formatting) must
         * not take the sheet back to the top. */
        form.Scroll.ScrollY = Math.max(0, scrollY);
        form.schedulePages();
    }

    /* The in-place editor and the region views go: a rebuild makes them
     * again, and a window with no paper (`showWelcome`) has nothing for them
     * to show.  The text editor's blinking stops with its host, or it would
     * keep a timer on a widget that is gone. */
    static clearSheet(form) {
        if (form.sheetEdit) {
            const edit = form.sheetEdit;
            if (edit.text && edit.view.stopEditing)
                edit.view.stopEditing();
            form.sheetEdit = null;
            edit.view.onBareEscape = null;
            edit.view.Remove();
            edit.host.Remove();
            if (edit.ring)
                for (let i = 0; i < edit.ring.length; i++)
                    edit.ring[i].Remove();
        }
        form.sheetResize = null;
        form.sheetDrag = null;
        form.sheetInsert = null;
        form.sheetCrop = null;
        form.views = [];
        form.Regions.Clear();
    }

    /* A pass is a worker's (`EvalTask`): the window sends the paper, and
     * stays alive while it is evaluated; the answer is applied only if no
     * input changed meanwhile, and another pass is started when one did.
     * Where no worker can evaluate -- a runtime without tasks, a worker that
     * does not start or answer -- the pass is the window's, as before
     * (`recalculateHere`). */
    static recalculate(form) {
        form.refreshRedefinitions();
        if (form.timer) {
            form.timer.Stop();
            form.timer = null;
        }
        if (form.passJob) {
            form.passAgain = true;
            return;
        }
        /* EvalTask imports giacflow (a task has only the libraries its file
         * imports), so without the library it cannot load */
        if (form.passHere || typeof EvalTask === "undefined" ||
            typeof GiacFlow === "undefined") {
            form.recalculateHere();
            return;
        }

        /* A formula and a paragraph take their height from the evaluation;
         * when nothing was pending, that derived change is not an edit and
         * must not become an undo step of its own. */
        const clean = form.snapshot() === form.committed;
        /* a new pass takes the definitions the scenes would read */
        form.cancelScenes();
        let message;
        try {
            message = Engine.passMessage(form.document);
        } catch (error) {
            form.recalculateHere();
            return;
        }
        const task = new EvalTask();
        const job = { task: task, inputs: form.passInputs(), clean: clean };
        task.Done = (answer) => form.passDone(job, answer, "");
        task.Error = (why) => form.passDone(job, null, why);
        try {
            task.Start(message);
        } catch (error) {
            Logger.Warning("math-papper: the paper is evaluated in the window: " +
                           Engine.message(error));
            form.passHere = true;
            form.recalculateHere();
            return;
        }
        form.passJob = job;
        form.passAgain = false;
        Engine.passing = true;
        form.updateStatus();
    }

    /* What a pass reads: every region's inputs, and the precision.  A move or
     * a resize is not among them. */
    static passInputs(form) {
        return JSON.stringify([form.document.precision,
                               form.document.regions.map(Document.regionKey)]);
    }

    /* A worker answered.  Its answer is applied when the inputs it was asked
     * about are still the paper's; otherwise another pass starts and the
     * waiters (`whenCalculated`) wait for that one. */
    static passDone(form, job, answer, why) {
        if (form.passJob !== job)
            return;
        form.passJob = null;
        Engine.passing = false;
        if (form.closing)
            return;
        if (!answer || answer.unavailable) {
            Logger.Warning("math-papper: the paper is evaluated in the window" +
                           (why ? ": " + why : ": the worker did not answer"));
            form.passHere = true;
            form.recalculateHere();
            return;
        }
        if (form.passInputs() !== job.inputs) {
            form.recalculate();
            return;
        }
        Engine.forget();
        Engine.applyPass(form.document, answer);
        form.queueScenes(form.engine.sceneWork(form.document));
        form.calculated(job.clean);
    }

    /* The pass on this thread, for where a worker cannot do it. */
    static recalculateHere(form) {
        form.cancelScenes();
        const clean = form.snapshot() === form.committed;
        form.engine.evaluateDocument(form.document);
        form.calculated(clean);
    }

    /* `fn` once the paper's results are its inputs': now, or when the pass
     * under way, or the one pending, is applied.  Printing and the PDF read
     * results, and so do the debug captures. */
    static whenCalculated(form, fn) {
        if (!form.passJob && !form.sceneWork.length && !form.sceneLater.length) {
            fn();
            return;
        }
        form.passWaiters = (form.passWaiters || []).concat([fn]);
        /* No pass to wait for: the deferred scenes are exactly what a print,
         * an export or a capture needs, so build them now. */
        if (!form.passJob)
            form.forceScenes();
    }

    /* A region's editor shows its region's results. */
    static presentView(form, view) {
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
    static calculated(form, clean) {
        form.fitSheetGeometry();
        if (clean) {
            form.committed = form.snapshot();
            if (form.currentState)
                form.currentState.text = form.committed;
        }

        /* The inputs each region had when its result was made, so a later
         * edit can show that the result is old while the automatic
         * calculation is off. */
        for (let i = 0; i < form.document.regions.length; i++) {
            const region = form.document.regions[i];
            region.evaluatedKey = Document.resultKey(region);
        }

        /* The views are the in-place editors, hidden until one is opened:
         * the one open now shows the new result, the others when they open
         * (`presentView`) -- presenting thirty hidden editors was a quarter
         * of a second of every pass. */
        for (let i = 0; i < form.views.length; i++) {
            const view = form.views[i];
            view.stale = true;
            if (form.sheetEdit && form.sheetEdit.view === view)
                form.presentView(view);
        }
        if (form.settingsView)
            form.presentView(form.settingsView);
        form.renderPageView();
        form.updateSelectionInfo();
        form.updateStatus();

        if (!form.sceneWork.length)
            form.finishScenes();
    }

    static runWaiters(form) {
        const waiters = form.passWaiters || [];
        form.passWaiters = [];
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
    static queueScenes(form, work) {
        const shown = form.sheetShown();
        form.sceneWork = [];
        form.sceneLater = [];
        for (const job of work) {
            const geometry = Document.geometryOf(job.region);
            if (geometry && geometry.page >= shown.first && geometry.page <= shown.last)
                form.sceneWork.push(job);
            else
                form.sceneLater.push(job);
            job.region.scenePending = true;
        }
        form.nextScene();
    }

    /* The deferred jobs whose page the view shows move to `sceneWork`; true
     * when any did and the next turn was started. */
    static resumeScenes(form) {
        if (!form.sceneLater.length)
            return false;
        const shown = form.sheetShown();
        const later = [];
        let moved = false;
        for (const job of form.sceneLater) {
            const geometry = Document.geometryOf(job.region);
            if (geometry && geometry.page >= shown.first && geometry.page <= shown.last) {
                form.sceneWork.push(job);
                moved = true;
            } else {
                later.push(job);
            }
        }
        form.sceneLater = later;
        if (moved)
            form.nextScene();
        return moved;
    }

    /* Printing, exporting and a capture need every scene, including the ones
     * no page of the view shows. */
    static forceScenes(form) {
        if (!form.sceneLater.length)
            return false;
        form.sceneWork = form.sceneWork.concat(form.sceneLater);
        form.sceneLater = [];
        form.nextScene();
        return true;
    }

    /* The last active scene was built: a waiter (`whenCalculated`) needs the
     * deferred ones too, so they are built now; otherwise the visible
     * bitmaps are made and the deferred scenes keep waiting for a scroll. */
    static finishScenes(form) {
        if (form.passWaiters.length && form.sceneLater.length) {
            form.forceScenes();
            return;
        }
        form.updateStatus();
        form.runWaiters();
        form.warmSheet();
    }

    static nextScene(form, delay) {
        if (form.sceneTimer || (!form.sceneWork.length && !form.sceneLater.length))
            return;
        form.sceneTimer = Timer.After(delay || 20, () => {
            form.sceneTimer = null;
            if (form.closing)
                return;
            if (form.scrolling()) {
                form.nextScene(150);
                return;
            }
            if (!form.sceneWork.length && form.resumeScenes())
                return;
            if (!form.sceneWork.length) {
                form.finishScenes();
                return;
            }
            const shown = form.sheetShown();
            let at = form.sceneWork.findIndex((job) => {
                const geometry = Document.geometryOf(job.region);
                return geometry && geometry.page >= shown.first &&
                       geometry.page <= shown.last;
            });
            if (at < 0)
                at = 0;
            const job = form.sceneWork.splice(at, 1)[0];
            job.region.scenePending = false;
            form.startScene(job);
        });
    }

    /* One scene, in a worker: `SceneTask` builds it with the paper's
     * functions, and answers `Scene3D.toData`; the window compiles it
     * again.  A worker that does not answer, or a failed answer, builds
     * that one here as before. */
    static startScene(form, job) {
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
            if (job.cancelled || form.closing)
                return;
            job.task = null;
            if (why)
                Logger.Warning("math-papper scene worker: " + why);
            if (fallback)
                Engine.buildScene(job.region, job.dependencyKey);
            form.PageCanvas.Redraw();
            form.updateStatus();
            if (form.sceneWork.length || form.sceneLater.length) {
                form.nextScene();
                return;
            }
            form.finishScenes();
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
    static warmSheet(form, delay) {
        if (form.warmTimer || form.closing || !form.document || !form.PageSurface.Visible)
            return;
        if (form.passJob || form.sceneWork.length || form.zoomTimer || form.sheetResize)
            return;
        form.warmTimer = Timer.After(delay || 20, () => {
            form.warmTimer = null;
            if (form.passJob || form.sceneWork.length || form.zoomTimer ||
                form.sheetResize || form.closing)
                return;
            if (form.scrolling()) {
                form.warmSheet(150);
                return;
            }
            /* a scroll brought a deferred scene's page near: build it, and
             * the bitmaps wait for the scene turns to end */
            if (form.resumeScenes())
                return;
            if (form.warmOne()) {
                /* the plot may be in view, drawn as waiting for this */
                form.PageCanvas.Redraw();
                form.warmSheet();
            }
        });
    }

    /* The nearest plot with no bitmap at this zoom **on a page the view
     * shows**, and false when there is none left -- a plot further away is
     * made when a scroll brings its page into `sheetShown`, so opening a long
     * paper does not raster the whole of it. */
    static warmOne(form) {
        const shown = form.sheetShown();
        const middle = (shown.first + shown.last) / 2;
        const pixels = form.sheetZoom() * (Screen.Scale > 0 ? Screen.Scale : 1);
        const plots = [];
        form.document.regions.forEach((region, i) => {
            const geometry = Document.geometryOf(region);
            if (region.type === "plot3d" && region.scene && geometry &&
                geometry.page >= shown.first && geometry.page <= shown.last &&
                !(form.sheetEdit && form.sheetEdit.index === i))
                plots.push({ region: region, geometry: geometry,
                             distance: Math.abs(geometry.page - middle) });
        });
        plots.sort((a, b) => a.distance - b.distance);
        for (const plot of plots)
            if (Pdf.prepareSheet(plot.region, plot.geometry.width,
                                 form.document.mathStyles,
                                 form.document.textStyles, pixels))
                return true;
        return false;
    }

    /* A new pass is about to reset the calculator: the scenes not built yet
     * are left for the pass after it, which finds them uncached. */
    static cancelScenes(form) {
        if (form.sceneTimer) {
            form.sceneTimer.Stop();
            form.sceneTimer = null;
        }
        if (form.warmTimer) {
            form.warmTimer.Stop();
            form.warmTimer = null;
        }
        for (const job of form.sceneWork) {
            job.region.scenePending = false;
            job.cancelled = true;
            if (job.task) {
                job.task.Stop({ KillAfter: 0 });
                job.task = null;
            }
        }
        for (const job of form.sceneLater) {
            job.region.scenePending = false;
            job.cancelled = true;
            if (job.task) {
                job.task.Stop({ KillAfter: 0 });
                job.task = null;
            }
        }
        form.sceneWork = [];
        form.sceneLater = [];
    }
}
