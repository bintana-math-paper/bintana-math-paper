/*
 * PaperSnapshots -- named exports of tagged regions: the list a paper keeps
 * in `snapshots`, the PNG files written beside it, and the automatic export
 * a save asks for when a snapshot has `auto`.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperSnapshots {

    static list(document) {
        return Document.snapshotsOf(document);
    }

    static openDialog(form) {
        if (!form.file.document)
            return null;
        return SnapshotForm.open(form);
    }

    static saveList(form, list) {
        if (!form.file.document)
            return false;
        const next = Document.snapshotsValue(list);
        const before = JSON.stringify(Document.snapshotsOf(form.file.document));
        if (JSON.stringify(next) === before)
            return false;
        form.flushEdits();
        form.file.document.snapshots = next;
        form.file.dirty = true;
        form.commit("Snapshots");
        form.Status.Text = next.length
            ? Locale.Plural("Saved {0} snapshot", "Saved {0} snapshots", next.length)
            : Locale.Text("No snapshots");
        return true;
    }

    /* A snapshot name as a file name part: path separators and the
     * characters no file system accepts become hyphens, and leading or
     * trailing spaces and hyphens go. */
    static filePart(name) {
        let out = "";
        const text = String(name === undefined || name === null ? "" : name).trim();
        for (let i = 0; i < text.length && out.length < 60; i++) {
            const c = text[i];
            const bad = c === "/" || c === "\\" || c === ":" || c === "*" ||
                        c === "?" || c === '"' || c === "<" || c === ">" ||
                        c === "|" || c === "\n" || c === "\r" || c === "\t";
            out += bad ? "-" : c;
        }
        while (out && (out[0] === " " || out[0] === "-"))
            out = out.slice(1);
        while (out && (out[out.length - 1] === " " || out[out.length - 1] === "-"))
            out = out.slice(0, -1);
        return out || "snapshot";
    }

    static tagsOfSelection(form) {
        if (!form.file.document)
            return { tags: [], missing: 0 };
        const indices = form.selectedIndices();
        const tags = [];
        let missing = 0;
        for (const index of indices) {
            const region = form.file.document.regions[index];
            const tag = region ? Document.tagValue(region.tag) : "";
            if (!tag) {
                missing++;
                continue;
            }
            if (tags.indexOf(tag) < 0)
                tags.push(tag);
        }
        return { tags: tags, missing: missing };
    }

    /* Write every target of these snapshots beside `basePath` as
     * `<stem>-<set>-NN.png`, numbered by the target's position in the set
     * (so a missing tag leaves its slot).  Missing tags and targets with no
     * drawable region are reported instead of stopping the other files. */
    static exportAll(form, snapshots, basePath) {
        const files = [], missing = [];
        if (!form.file.document || !basePath)
            return { files: files, missing: missing };
        const document = form.file.document;
        const folder = Path.Parent(basePath);
        const stem = Path.Stem(Path.Name(basePath));
        for (const snapshot of snapshots || []) {
            const namePart = PaperSnapshots.filePart(snapshot.name);
            const targets = Array.isArray(snapshot.targets) ? snapshot.targets : [];
            for (let i = 0; i < targets.length; i++) {
                const tag = targets[i];
                const tagged = Document.taggedRegions(document, tag);
                if (!tagged.length) {
                    missing.push({ snapshot: snapshot.name, tag: tag });
                    continue;
                }
                const group = Pdf.selectionPages(document, [tagged[0]],
                                                  document.mathStyles,
                                                  document.textStyles)[0];
                if (!group) {
                    missing.push({ snapshot: snapshot.name, tag: tag });
                    continue;
                }
                const out = Path.Join(folder, stem + "-" + namePart + "-" +
                                      String(i + 1).padStart(2, "0") + ".png");
                const bitmap = Pdf.selectionBitmap(document, group, 2, form.engine,
                                                   document.mathStyles,
                                                   document.textStyles);
                bitmap.Save(out);
                files.push(out);
            }
        }
        return { files: files, missing: missing };
    }

    /* Export from the dialog or a command, after the current pass: the
     * answer carries `unsaved` when the paper has no path yet. */
    static exportWith(form, snapshots, done) {
        if (!form.file.document)
            return;
        if (!form.file.path) {
            if (done)
                done({ files: [], missing: [], unsaved: true });
            return;
        }
        form.flushEdits();
        form.recalculate();
        const path = form.file.path;
        form.whenCalculated(() => {
            let report;
            try {
                report = PaperSnapshots.exportAll(form, snapshots, path);
            } catch (error) {
                report = { files: [], missing: [], error: error.message };
            }
            if (done)
                done(report);
        });
    }

    /* Called after a save: write the snapshots marked `auto` beside the
     * paper.  A missing tag is reported in the status and never cancels
     * the save or the other files. */
    static autoExport(form) {
        if (!form.file.document || !form.file.path)
            return;
        const list = Document.snapshotsOf(form.file.document)
                         .filter((s) => s.auto === true);
        if (!list.length)
            return;
        const path = form.file.path;
        form.whenCalculated(() => {
            if (!form.file.document || form.file.path !== path)
                return;
            let report;
            try {
                report = PaperSnapshots.exportAll(form, list, path);
            } catch (error) {
                Logger.Warning("math-papper: snapshots: " + error.message);
                return;
            }
            if (report.missing.length) {
                const tags = [];
                for (const item of report.missing)
                    if (tags.indexOf(item.tag) < 0)
                        tags.push(item.tag);
                form.Status.Text = Locale.Text(
                    "Saved {0} · snapshots missing tags {1}",
                    Path.Name(path), tags.join(", "));
            } else if (report.files.length) {
                form.Status.Text = Locale.Text(
                    "Saved {0} · wrote {1} snapshot images",
                    Path.Name(path), report.files.length);
            }
        });
    }
}
