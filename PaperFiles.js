/*
 * PaperFiles -- opening, closing, recoveries and saving a paper, and its
 * exports to LaTeX, MathML, PDF and PNG.  Each function takes the window as
 * `form`; the window keeps methods of the same names for its menus and
 * event handlers.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperFiles {

    static open(form, path) {
        try {
            const document = Document.parse(File.Load(path));
            form.newDocument(document, path);
            form.setReadOnly(form.exampleFiles &&
                             form.exampleFiles.indexOf(path) >= 0, path);
            form.Status.Text = Locale.Text("Opened {0}", path);
            /* a unit it carries that is not the person's of that symbol:
             * the paper's is the one it reads */
            const conflicts = Engine.unitConflicts(document);
            if (conflicts.length)
                form.Status.Text = Locale.Text("Opened {0} · it brings its own {1}, not yours",
                                               path, conflicts.join(", "));
            form.rememberRecent(path);
            if (document.dropped && document.dropped.length)
                form.warnDropped(document.dropped);
            Timer.After(150, () => form.offerRecovery());
            return true;
        } catch (error) {
            Message.Error("Could not open {0}: {1}", path, error.message);
            return false;
        }
    }

    /* An example opens read-only; Edit makes an untitled copy that can be
     * changed and saved without touching the shipped file. */
    static setReadOnly(form, on, path) {
        form.file.readOnly = on === true;
        form.file.examplePath = form.file.readOnly ? (path || "") : "";
        form.showReadOnlyBar(form.file.readOnly);
        form.updateTitle();
        form.updateStatus();
    }

    /* The bar between the toolbars and the paper, shown while a shipped
     * example is open: the whole paper is read-only, not one button's worth,
     * so the reason is written out where it is seen (see `canEdit`). */
    static showReadOnlyBar(form, on) {
        if (form.ReadOnlyBar)
            form.ReadOnlyBar.Visible = on === true;
    }

    static BtnEditExample_Click(form) { form.editExampleCopy(); }

    static editExampleCopy(form) {
        if (!form.file.readOnly || !form.file.document)
            return;
        const copy = Document.parse(form.file.document.toJSON());
        /* the copy has no folder yet: a table's file is found from the
         * example's, so Reload still reads it */
        for (const region of copy.regions)
            if (region.type === "table" && region.origin)
                region.origin.path = PaperMenus.originFile(form, region.origin);
        form.newDocument(copy, "");
        form.file.readOnly = false;
        form.file.examplePath = "";
        form.file.dirty = true;
        form.showReadOnlyBar(false);
        form.updateTitle();
        form.updateStatus();
        form.Status.Text = Locale.Text("Editing a copy of the example");
    }

    /* Whether an action may change the paper; a read-only example says why. */
    static canEdit(form) {
        if (!form.file.readOnly)
            return true;
        form.Status.Text = Locale.Text("This example is read-only; use Edit a copy to change it");
        return false;
    }

    /* A paper may hold a region kind this build does not know: it is left
     * out, and this is the difference between losing it and being told. */
    static warnDropped(form, dropped) {
        const parts = [];
        for (let i = 0; i < dropped.length; i++) {
            const item = dropped[i];
            parts.push(Locale.Text("region {0}{1}", item.index + 1,
                                   item.type ? " (" + item.type + ")" : ""));
        }
        const left = parts.join(", ");
        Message.Warning(dropped.length === 1
            ? Locale.Text("1 region could not be read and was left out: {0}. The file is unchanged until you save this paper.", left)
            : Locale.Text("{0} regions could not be read and were left out: {1}. The file is unchanged until you save this paper.", dropped.length, left));
    }

    static save(form, path) {
        if (form.file.readOnly && path === form.file.examplePath) {
            form.Status.Text = Locale.Text("This example is read-only; use Edit a copy");
            return;
        }
        const problem = SheetEditor.editingProblem(form);
        if (problem) {
            SheetEditor.warnInvalidFormula(form, problem);
            return false;
        }
        try {
            const wasUntitled = !form.file.path;
            form.flushEdits();
            form.recalculate();
            const title = Document.titleRegion(form.file.document);
            form.file.document.title = title ? (title.source || "") : "";
            /* the person's own units it uses, carried in it when asked; a
             * paper that carries some keeps them otherwise */
            if (form.prefs && form.prefs.carryUnits) {
                const carried = Engine.carriedUnits(form.file.document);
                const kept = Document.unitsValue(form.file.document.units)
                    .filter((u) => !carried.some((c) => c.symbol === u.symbol));
                form.file.document.units = kept.concat(carried);
            }
            /* a table's file is found again from the paper's new folder */
            for (const region of form.file.document.regions)
                if (region.type === "table" && region.origin) {
                    const file = PaperMenus.originFile(form, region.origin);
                    const folder = Path.Parent(path);
                    region.origin.path = Path.Within(file, folder) ? Path.Relative(file, folder) : file;
                }
            File.Save(path, form.file.document.toJSON());
            form.file.path = path;
            if (form.file.readOnly) {
                form.file.readOnly = false;
                form.file.examplePath = "";
                form.showReadOnlyBar(false);
            }
            form.file.dirty = false;
            form.updateTitle();
            Recovery.clear(path);
            if (wasUntitled)
                Recovery.clearUntitled(form.untitledName);
            form.history.markClean();
            form.updateUndo();
            form.Status.Text = Locale.Text("Saved {0}", path);
            form.rememberRecent(path);
            if (typeof PaperSnapshots !== "undefined")
                PaperSnapshots.autoExport(form);
        } catch (error) {
            Message.Error("Could not save {0}: {1}", path, error.message);
        }
    }

    /* The timer's turn: the unsaved document beside the paper, or in the
     * cache when the paper has never been saved.  A write that fails is
     * retried on the next turn, and the next save or close removes it. */
    static autosave(form) {
        if (form.closing || !form.file.document || !form.file.dirty || form.file.readOnly)
            return;
        if (SheetEditor.editingProblem(form))
            return;
        if (form.file.path)
            Recovery.write(form.file.document, form.file.path);
        else
            Recovery.writeUntitled(form.file.document, form.untitledName);
    }

    /* Forget the copy of the paper that is about to be replaced or closed. */
    static forgetRecovery(form) {
        if (form.file.path)
            Recovery.clear(form.file.path);
        else
            Recovery.clearUntitled(form.untitledName);
    }

    /* A copy in the cache means the last run ended with an unsaved paper:
     * read it, remove it, and ask. */
    static offerUntitledRecovery(form) {
        if (form.launch.captureDirectory || form.launch.mathmlPath || form.launch.pdfPath ||
            form.launch.checkFlag)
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
                if (form.closing)
                    return;
                form.newDocument(document, "");
                form.file.dirty = true;
                Recovery.writeUntitled(form.file.document, form.untitledName);
                form.updateTitle();
                form.Status.Text = Locale.Text("Recovered an unsaved paper");
            }, { Title: Locale.Text("Recover an unsaved paper"),
                 Accept: Locale.Text("Recover"),
                 Cancel: Locale.Text("Discard") });
            return;
        }
    }

    /* A copy that is there when a paper opens means the last run did not
     * save: read it, remove it, and ask.  A cancel keeps the paper as it is;
     * the copy is gone either way, because the question was asked. */
    static offerRecovery(form) {
        if (form.closing || form.file.readOnly || form.launch.captureDirectory ||
            form.launch.mathmlPath || form.launch.pdfPath || form.launch.checkFlag || !form.file.path ||
            !Recovery.exists(form.file.path))
            return;
        const path = form.file.path;
        const document = Recovery.read(path);
        Recovery.clear(path);
        if (!document)
            return;
        Confirm.Ask(Locale.Text("There is an autosaved copy of {0} with changes that were not saved. Recover them?",
                                Path.Name(path)),
                    () => {
            if (form.closing)
                return;
            form.newDocument(document, path);
            form.file.dirty = true;
            Recovery.write(form.file.document, path);
            form.Status.Text = Locale.Text("Recovered {0}", Path.Name(path));
            form.updateStatus();
        }, { Title: Locale.Text("Recover autosaved changes"),
             Accept: Locale.Text("Recover"),
             Cancel: Locale.Text("Discard") });
    }

    /* File > Export as LaTeX and as MathML: the paper with its results, so
     * once the pass and its scenes are done. */
    static latex(form, path) {
        form.exportText(path, "LaTeX", () => Latex.document(form.file.document));
    }

    static mathml(form, path) {
        form.exportText(path, "MathML", () => Mathml.document(form.file.document));
    }

    static exportText(form, path, kind, write) {
        form.recalculate();
        form.whenCalculated(() => {
            try {
                File.Save(path, write());
                form.Status.Text = Locale.Text("Wrote {0} to {1}", kind, path);
            } catch (error) {
                Message.Error("Could not write the {0} file {1}: {2}", kind, path,
                              error.message);
            }
        });
    }

    /* A separate core process writes the PDF: cairo's PDF surface and the
     * 3D plots' vector paths take seconds on a large paper and would freeze
     * the window if they ran here.  The paper travels as the document JSON
     * and the helper evaluates it afresh, so the file is the same and the
     * window stays alive.  A build without the sibling core, or a failure to
     * start one, falls back to the window's own thread. */
    static pdfWorker() {
        const helper = Path.Join(Application.CacheDirectory, "pdf-export");
        try {
            Directory.Make(helper);
            File.Save(Path.Join(helper, "project.btp"), JSON.stringify({
                id: "io.github.getbintana.MathPapper.Export",
                name: "mathpapper-export",
                main: "Main",
                uses: ["mathpaper", "giacflow?"],
                version: "0.1",
                sources: ["Main.js"]
            }, null, 2));
            File.Save(Path.Join(helper, "Main.js"),
                "function Main() {\n" +
                "    try {\n" +
                "        const args = Application.Arguments;\n" +
                "        const document = Document.parse(File.Load(args[0]));\n" +
                "        const engine = new Engine();\n" +
                "        engine.evaluateDocument(document);\n" +
                "        const pages = Pdf.write(args[1], document, engine);\n" +
                "        Console.WriteLine(\"ok \" + pages);\n" +
                "    } catch (error) {\n" +
                "        Console.WriteLine(\"error \" + error.message);\n" +
                "        Application.Quit(1);\n" +
                "    }\n" +
                "}\n");
        } catch (error) {
            return null;
        }
        const exe = String(Application.Executable || "");
        if (!exe)
            return null;
        const name = Path.Name(exe), dir = Path.Parent(exe);
        const candidates = [];
        if (name.indexOf("gui") < 0)
            candidates.push(exe);
        if (name.toLowerCase().endsWith(".exe")) {
            candidates.push(Path.Join(dir, "bintana.exe"));
        } else {
            candidates.push(Path.Join(dir, "bintana"));
            candidates.push(Path.Join(dir, "bintana.exe"));
        }
        let core = "";
        for (let i = 0; i < candidates.length; i++)
            if (File.Exists(candidates[i])) {
                core = candidates[i];
                break;
            }
        if (!core)
            return null;
        const separator = Environment.Platform === "windows" ? ";" : ":";
        const paths = [];
        const add = (path) => {
            if (path && paths.indexOf(path) < 0)
                paths.push(path);
        };
        add(Path.Join(Application.Directory, "lib"));
        for (const library of ["mathpaper", "giacflow"]) {
            try {
                const found = Runtime.LibraryPath(library, Application.Directory);
                if (found)
                    add(Path.Parent(found));
            } catch (error) {
                /* a library the project does not use */
            }
        }
        const existing = Environment.Get("BINTANA_LIB_PATH");
        if (existing)
            for (const piece of existing.split(separator))
                add(piece);
        return { core: core, helper: helper,
                 environment: { BINTANA_LIB_PATH: paths.join(separator) } };
    }

    static pdf(form, path) {
        form.flushEdits();
        form.recalculate();
        form.whenCalculated(() => {
            const worker = typeof Exec !== "undefined" &&
                           typeof Exec.Run === "function"
                         ? PaperFiles.pdfWorker() : null;
            if (worker) {
                const input = Path.Join(Application.CacheDirectory,
                    "pdf-export-" + Date.now().toString(36) + "-" +
                    String((PaperFiles.exportSeq = (PaperFiles.exportSeq || 0) + 1)) +
                    ".mpaper");
                try {
                    File.Save(input, form.file.document.toJSON());
                    form.Status.Text = Locale.Text("Exporting the PDF to {0}…",
                                                   path);
                    let output = "";
                    const job = Exec.Run(
                        [worker.core, worker.helper, input, path],
                        { Environment: worker.environment, Timeout: 300000 },
                        (line) => { output = String(line || ""); },
                        (code) => {
                            try { File.Delete(input); } catch (error) { /* gone */ }
                            const at = (form.exportJobs || []).indexOf(job);
                            if (at >= 0)
                                form.exportJobs.splice(at, 1);
                            if (code === 0) {
                                const match = new Regex(/^ok ([0-9]+)$/).Match(output.trim());
                                const pages = match ? Number(match.Group(1)) : 0;
                                form.Status.Text = pages > 0
                                    ? Locale.Plural(
                                          "Wrote {0} page to {1}",
                                          "Wrote {0} pages to {1}",
                                          pages, path)
                                    : Locale.Text("Wrote the PDF to {0}", path);
                            } else {
                                const match = new Regex(/^error\s+(.*)$/).Match(output.trim());
                                Message.Error("Could not write the PDF {0}: {1}", path,
                                               match ? match.Group(1)
                                                     : (output || Locale.Text("the exporter failed")));
                            }
                        });
                    if (job)
                        (form.exportJobs = form.exportJobs || []).push(job);
                    return;
                } catch (error) {
                    try { File.Delete(input); } catch (ignored) { /* gone */ }
                    Logger.Warning("math-papper PDF export: " + error.message);
                }
            }
            try {
                const pages = Pdf.write(path, form.file.document, form.engine);
                form.Status.Text = Locale.Plural(
                    "Wrote {0} page to {1}", "Wrote {0} pages to {1}",
                    pages, path);
            } catch (error) {
                Message.Error("Could not write the PDF {0}: {1}", path, error.message);
            }
        });
    }

    /* One page as a PNG at 2x (144 dpi): the page the PDF draws, no file in
     * between except the one asked for. */
    static png(form, path, page) {
        form.recalculate();
        form.whenCalculated(() => {
            try {
                const bitmap = Pdf.pageBitmap(form.file.document, page, 2, form.engine);
                bitmap.Save(path);
                form.Status.Text = Locale.Text("Wrote page {0} to {1}",
                                               page, path);
            } catch (error) {
                Message.Error("Could not write the PNG {0}: {1}", path, error.message);
            }
        });
    }

    /* File > Export > Selection as PNG/PDF, and the context menu's copies:
     * the selected regions of each page, cropped to their boxes with the
     * frames' padding and a little white.  One selected page writes the path
     * asked for; a selection on several pages writes `name-pN` beside it. */
    static selection(form, path, kind) {
        if (!form.file.document)
            return;
        form.flushEdits();
        const indices = form.selectedIndices();
        if (!indices.length) {
            form.Status.Text = Locale.Text("Select a region to export");
            return;
        }
        form.recalculate();
        form.whenCalculated(() => {
            try {
                const document = form.file.document;
                const groups = Pdf.selectionPages(document, indices,
                                                  document.mathStyles,
                                                  document.textStyles);
                if (!groups.length)
                    throw new Error(Locale.Text("Select a region to export"));
                const extension = kind === "pdf" ? ".pdf" : ".png";
                const folder = Path.Parent(path);
                const stem = Path.Stem(Path.Name(path));
                const written = [];
                for (const group of groups) {
                    const out = groups.length === 1 ? path
                        : Path.Join(folder, stem + "-p" + group.page + extension);
                    if (kind === "pdf")
                        Pdf.writeSelectionPdf(out, document, group, form.engine,
                                              document.mathStyles, document.textStyles);
                    else {
                        const bitmap = Pdf.selectionBitmap(document, group, 2,
                                                           form.engine,
                                                           document.mathStyles,
                                                           document.textStyles);
                        bitmap.Save(out);
                    }
                    written.push(Path.Name(out));
                }
                form.Status.Text = groups.length === 1
                    ? Locale.Text("Wrote the selection to {0}", path)
                    : Locale.Text("Wrote {0} selection pages: {1}", groups.length,
                                  written.join(", "));
            } catch (error) {
                Message.Error("Could not export the selection: {0}", error.message);
            }
        });
    }

    static selectionPng(form, path) { PaperFiles.selection(form, path, "png"); }
    static selectionPdf(form, path) { PaperFiles.selection(form, path, "pdf"); }

    static openNotation(form) {
        form.newDocument(Document.notation(), "");
        form.Status.Text = Locale.Text("Notation sheet; edit any region to see its linear source");
    }
}
