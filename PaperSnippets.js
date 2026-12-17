/*
 * PaperSnippets -- saving the selected regions as a reusable snippet,
 * browsing them from Insert > Snippet and placing one on the sheet.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperSnippets {

    static load() {
        try {
            return Snippets.normalizeList(Settings.Get("snippets", []));
        } catch (error) {
            Logger.Warning("math-papper: could not read snippets: " + error.message);
            return [];
        }
    }

    static save(list) {
        try {
            Settings.Set("snippets", Snippets.normalizeList(list));
            return true;
        } catch (error) {
            Message.Error("Could not save the snippets: {0}", error.message);
            return false;
        }
    }

    static defaultTitle(form) {
        const index = form.pageSelection;
        const region = index >= 0 && form.file.document
                     ? form.file.document.regions[index] : null;
        if (region && region.type === "text") {
            const first = String(region.source || "").trim().split("\n")[0].trim();
            if (first)
                return first.slice(0, 80);
        }
        return Locale.Text("Snippet {0}", PaperSnippets.load().length + 1);
    }

    static saveSelection(form) {
        if (!form.canEdit() || !form.file.document) return;
        const indices = form.selectedIndices();
        if (!indices.length) {
            form.Status.Text = Locale.Text("Select one or more regions to save as a snippet");
            return;
        }
        form.flushEdits();
        const selected = indices.map((index) => form.file.document.regions[index])
                                .filter((region) => !!region);
        if (!selected.length)
            return;
        SnippetSaveForm.edit(PaperSnippets.defaultTitle(form), "",
            (title, description) => {
                const snippet = Snippets.fromSelection(form.file.document,
                                                       indices, title, description);
                if (!snippet)
                    return;
                const list = PaperSnippets.load();
                const same = list.findIndex((item) => item.title === snippet.title);
                if (same >= 0)
                    list[same] = snippet;
                else
                    list.push(snippet);
                if (!PaperSnippets.save(list))
                    return;
                form.Status.Text = Locale.Plural(
                    "Saved snippet {1} · {0} region",
                    "Saved snippet {1} · {0} regions",
                    snippet.regions.length, snippet.title);
            });
    }

    static openManager(form) {
        if (!form.file.document) return;
        SnippetForm.choose(PaperSnippets.load(),
            (snippet) => PaperSnippets.insert(form, snippet),
            (list) => PaperSnippets.save(list));
    }

    static insert(form, snippet) {
        if (!form.canEdit() || !form.file.document || !snippet)
            return;
        form.flushEdits();
        const page = form.pageSize();
        const margins = form.pageMargins();
        const contentTop = Document.contentTop(form.file.document);
        const maxX = page.width - margins.right;
        const maxY = page.height - margins.bottom;
        const point = form.session.insert;
        form.session.insert = null;
        const made = [];
        let anchorPage = point ? point.page : 1;
        let anchorX = margins.left, anchorY = contentTop;
        if (point) {
            anchorX = Math.max(0, Math.min(maxX - 60, point.x));
            anchorY = Math.max(0, Math.min(maxY - 24, point.y));
        } else {
            const extent = Snippets.extent(snippet);
            const first = snippet.regions[0];
            const start = Document.cloneRegion(first);
            delete start.page; delete start.x; delete start.y;
            delete start.width; delete start.height;
            form.placeNewRegion(start);
            anchorPage = start.page;
            anchorX = start.x;
            anchorY = start.y;
            if (anchorY + extent.height > maxY) {
                anchorPage++;
                anchorY = contentTop;
            }
            start.page = anchorPage;
            start.x = anchorX;
            start.y = anchorY;
            start.width = Math.min(Math.max(20, Number(first.width) || 300),
                                   maxX - anchorX);
            start.height = Math.max(12, Number(first.height) || 24);
            made.push(start);
        }
        const list = snapshotRegions(form, snippet, made, point,
                                     anchorPage, anchorX, anchorY,
                                     maxX, maxY);
        for (let i = 0; i < list.length; i++) {
            delete list[i].tag;
            delete list[i].group;
            delete list[i].locked;
            form.file.document.regions.push(list[i]);
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Insert a snippet");
        const at = form.file.document.regions.length - list.length;
        form.pageSelection = at;
        form.renderPageView();
        form.revealRegion(at);
        form.Status.Text = Locale.Plural(
            "Inserted snippet {1} · {0} region",
            "Inserted snippet {1} · {0} regions", list.length, snippet.title);
    }
}

/* The snippet's regions on the sheet: its first region is already anchored
 * by the caller (either at the crosshair or placed by `placeNewRegion`),
 * the rest take their relative offsets from the anchor. */
function snapshotRegions(form, snippet, made, point, page, anchorX, anchorY,
                         maxX, maxY) {
    if (point) {
        const out = [];
        for (let i = 0; i < snippet.regions.length; i++)
            out.push(placeSnippetRegion(form, snippet.regions[i], i, page,
                                        anchorX, anchorY, maxX, maxY));
        return out;
    }
    const out = made.slice();
    for (let i = 1; i < snippet.regions.length; i++)
        out.push(placeSnippetRegion(form, snippet.regions[i], i, page,
                                    anchorX, anchorY, maxX, maxY));
    return out;
}

function placeSnippetRegion(form, raw, index, page, anchorX, anchorY, maxX, maxY) {
    const data = Document.cloneRegion(raw);
    delete data.tag;
    delete data.group;
    delete data.locked;
    const offsetX = Number(raw.x) || 0;
    const offsetY = Number(raw.y) || 0;
    const width = Math.max(20, Number(raw.width) || 300);
    const height = Math.max(12, Number(raw.height) || 24);
    const x = Math.max(0, Math.min(maxX - 20, anchorX + offsetX));
    const y = Math.max(0, Math.min(maxY - 12, anchorY + offsetY));
    data.page = page;
    data.x = x;
    data.y = y;
    data.width = Math.min(width, Math.max(20, maxX - x));
    data.height = height;
    return data;
}
