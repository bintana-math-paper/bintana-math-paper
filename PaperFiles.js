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
            form.Status.Text = "Opened " + path;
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
        form.newDocument(copy, "");
        form.file.readOnly = false;
        form.file.examplePath = "";
        form.file.dirty = true;
        form.showReadOnlyBar(false);
        form.updateTitle();
        form.updateStatus();
        form.Status.Text = "Editing a copy of the example";
    }

    /* Whether an action may change the paper; a read-only example says why. */
    static canEdit(form) {
        if (!form.file.readOnly)
            return true;
        form.Status.Text = "This example is read-only; use Edit a copy to change it";
        return false;
    }

    /* A paper may hold a region kind this build does not know: it is left
     * out, and this is the difference between losing it and being told. */
    static warnDropped(form, dropped) {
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

    static save(form, path) {
        if (form.file.readOnly && path === form.file.examplePath) {
            form.Status.Text = "This example is read-only; use Edit a copy";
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
            form.Status.Text = "Saved " + path;
            form.rememberRecent(path);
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
                form.Status.Text = "Recovered an unsaved paper";
            }, { Title: "Recover an unsaved paper", Accept: "Recover",
                 Cancel: "Discard" });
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
            form.Status.Text = "Recovered " + Path.Name(path);
            form.updateStatus();
        }, { Title: "Recover autosaved changes", Accept: "Recover",
             Cancel: "Discard" });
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
                form.Status.Text = "Wrote " + kind + " to " + path;
            } catch (error) {
                Message.Error("Could not write the {0} file {1}: {2}", kind, path,
                              error.message);
            }
        });
    }

    static pdf(form, path) {
        form.recalculate();
        form.whenCalculated(() => {
            try {
                const pages = Pdf.write(path, form.file.document, form.engine);
                form.Status.Text = "Wrote " + pages + " page" + (pages === 1 ? "" : "s") +
                                   " to " + path;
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
                form.Status.Text = "Wrote page " + page + " to " + path;
            } catch (error) {
                Message.Error("Could not write the PNG {0}: {1}", path, error.message);
            }
        });
    }

    static openNotation(form) {
        form.newDocument(Document.notation(), "");
        form.Status.Text = "Notation sheet; edit any region to see its linear source";
    }
}
