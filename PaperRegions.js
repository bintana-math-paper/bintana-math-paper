/*
 * PaperRegions -- adding, copying, pasting, duplicating and removing
 * regions, the table of contents insertion, the page clipboard and picked
 * regions for a page copy.  Each function takes the window as `form`; the
 * window keeps methods of the same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperRegions {

    static addRegion(form, type) {
        if (!form.canEdit()) return;
        form.flushEdits();
        const make = PaperForm.regionDefaults.get(type);
        if (!make)
            return;
        const data = form.newMathData(make());

        form.file.document.regions.push(data);
        /* A page break always opens the page after the last one, whatever
         * insertion crosshair the sheet was showing: it is not content to
         * drop at the pointer. */
        if (data.type !== "pagebreak" && form.session.insert) {
            const page = form.pageSize();
            const margins = form.pageMargins();
            const x = Math.min(form.session.insert.x,
                               page.width - margins.right - 120);
            const width = page.width - x - margins.right;
            data.page = form.session.insert.page;
            data.x = Math.max(0, x);
            data.y = form.session.insert.y;
            data.width = Math.max(120, width);
            data.height = Math.max(30, Pdf.height(data, data.width,
                                                  form.file.document.mathStyles,
                                                  form.file.document.textStyles));
            form.session.insert = null;
        } else {
            form.placeNewRegion(data);
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;

        form.commit("Add a region");

        const index = form.file.document.regions.indexOf(data);
        if (data.type === "pagebreak") {
            /* A page break is not a thing to edit: it starts a new page, and
             * the person continues on it with the insertion crosshair ready.
             * The marker stays on the sheet, selectable and deletable. */
            form.pageSelection = -1;
            form.session.insert = {
                page: data.page,
                x: data.x,
                y: data.y + 12
            };
            form.renderPageView();
            form.revealPoint(data.page, data.y);
            form.updateSelectionInfo();
            form.Status.Text = Locale.Text(
                "Page {0} started · click or type to add a region", data.page);
            form.PageCanvas.SetFocus();
            return;
        }
        form.pageSelection = index;
        form.renderPageView();
        form.revealRegion(index);
        if ((data.type === "math" || data.type === "text" || data.type === "table") && index >= 0)
            Timer.After(0, () => form.startSheetEdit(index));
        else if (data.type === "plot" && index >= 0)
            Timer.After(0, () => form.openRegionSettings(index));
        else if (index >= 0)
            Timer.After(0, () => form.openRegionSettings(index));
    }

    /* Insert > New page: an explicit page after the last one, with the
     * insertion crosshair ready at its top margin.  No hidden region is
     * needed to keep the page: the document's page list owns it. */
    static addNewPage(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        const document = form.file.document;
        const page = Document.addPage(document);
        form.file.dirty = true;
        form.commit("New page");
        form.pageSelection = -1;
        const margins = Document.marginsOf(document);
        const y = Document.contentTop(document);
        form.session.insert = { page: page, x: margins.left, y: y };
        form.renderPageView();
        form.revealPoint(page, y);
        form.updateSelectionInfo();
        form.Status.Text = Locale.Text(
            "Page {0} added · click or type to insert", page);
        form.PageCanvas.SetFocus();
    }

    static insertPage(form, page, where) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        const document = form.file.document;
        const count = Document.pageCount(document);
        const target = Math.max(1, Math.min(count, Math.floor(Number(page)) || 1));
        const after = where === "before" ? target - 1 : target;
        const added = Document.addPage(document, after);
        form.file.dirty = true;
        form.commit(where === "before" ? "Insert page before" : "Insert page after");
        form.pageSelection = -1;
        const margins = Document.marginsOf(document);
        const y = Document.contentTop(document);
        form.session.insert = { page: added, x: margins.left, y: y };
        form.renderPageView();
        form.revealPoint(added, y);
        form.updateSelectionInfo();
        form.Status.Text = Locale.Text(
            "Inserted page {0} · click or type to insert", added);
        form.PageCanvas.SetFocus();
    }

    /* A copy of a page's regions on a new page after it.  Text frames copy
     * the text they show as standalone regions (no link or tag travels to
     * a different page). */
    static duplicatePage(form, page) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        const document = form.file.document;
        const count = Document.pageCount(document);
        const target = Math.max(1, Math.min(count, Math.floor(Number(page)) || 1));
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);
        const source = [];
        for (const region of document.regions) {
            const geometry = Document.geometryOf(region);
            if (geometry && geometry.page === target &&
                region.type !== "pagebreak")
                source.push(region);
        }
        const newPage = Document.addPage(document, target);
        const added = [];
        let groupSeq = 0;
        const groups = new Map();
        for (const original of source) {
            const copy = Document.cloneRegion(original);
            if (!copy)
                continue;
            copy.page = newPage;
            delete copy.tag;
            delete copy.locked;
            delete copy.group;
            if (copy.type === "text") {
                if (original._flow) {
                    copy.source = Rich.serialize(original._flow.model,
                                                 original._flow.rich);
                    copy.rich = original._flow.rich === true;
                }
                delete copy.id;
                delete copy.next;
                delete copy.story;
                delete copy.toc;
            }
            if (original.group && copy.group === undefined) {
                if (!groups.has(original.group))
                    groups.set(original.group,
                               "g" + Date.now().toString(36) + "-" +
                               (++groupSeq));
                copy.group = groups.get(original.group);
            }
            document.regions.push(copy);
            added.push(copy);
        }
        form.file.dirty = true;
        form.commit("Duplicate page");
        form.pageSelection = -1;
        const y = Document.contentTop(document);
        form.renderPageView();
        form.revealPoint(newPage, y);
        form.updateSelectionInfo();
        form.Status.Text = Locale.Text("Duplicated page {0} onto page {1}",
                                       target, newPage);
        form.PageCanvas.SetFocus();
    }

    static movePage(form, page, direction) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        const document = form.file.document;
        const count = Document.pageCount(document);
        const at = Math.floor(Number(page));
        if (!Document.finite(at) || at < 1 || at > count)
            return;
        const to = at + (direction < 0 ? -1 : 1);
        if (to < 1 || to > count) {
            form.Status.Text = to < 1
                ? Locale.Text("The page is already at the start")
                : Locale.Text("The page is already at the end");
            return;
        }
        if (!Document.movePage(document, at, to))
            return;
        form.file.dirty = true;
        form.pageSelection = -1;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit("Move page");
        form.revealPoint(to, Document.contentTop(document));
        form.Status.Text = Locale.Text("Moved page {0} to position {1}",
                                       at, to);
        form.PageCanvas.SetFocus();
    }

    /* Remove an empty page; one with content says which regions to move or
     * delete first. */
    static removePage(form, page) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        const document = form.file.document;
        const count = Document.pageCount(document);
        const at = Math.floor(Number(page));
        if (!Document.finite(at) || at < 1 || at > count)
            return;
        if (count < 2) {
            form.Status.Text = Locale.Text("A paper keeps at least one page");
            return;
        }
        for (const region of document.regions) {
            const geometry = Document.geometryOf(region);
            if (geometry && geometry.page === at &&
                region.type !== "pagebreak") {
                form.Status.Text = Locale.Text(
                    "Page {0} has regions; move or delete them before removing it",
                    at);
                return;
            }
        }
        if (!Document.removePage(document, at))
            return;
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit("Remove page");
        form.Status.Text = Locale.Text("Removed page {0}", at);
    }

    /* Insert a table of contents: an ordinary text region whose source is
     * generated from the paper's title, headings and tags on every rebuild. */
    static insertToc(form) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        const data = { type: "text", source: "", style: "body",
                       align: "left", rich: true, toc: true,
                       tocTitle: "Contents" };
        form.file.document.regions.push(data);
        Pdf.refreshToc(form.file.document);
        if (form.session.insert) {
            const page = form.pageSize();
            const margins = form.pageMargins();
            const x = Math.min(form.session.insert.x,
                               page.width - margins.right - 120);
            const width = page.width - x - margins.right;
            data.page = form.session.insert.page;
            data.x = Math.max(0, x);
            data.y = form.session.insert.y;
            data.width = Math.max(120, width);
            data.height = Math.max(30, Pdf.height(data, data.width, null,
                                                  form.file.document.textStyles));
            form.session.insert = null;
        } else {
            form.placeNewRegion(data);
        }
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Insert a table of contents");
        const index = form.file.document.regions.indexOf(data);
        form.pageSelection = index;
        form.renderPageView();
        form.revealRegion(index);
        form.Status.Text = Locale.Text("Table of contents inserted; it follows the headings and tags");
    }

    static MnuInsertToc_Click(form) { form.insertToc(); }

    /* A text region's copy carries a standalone copy of its whole story:
     * editing the copy never edits the original story. */
    static regionCopy(form, data) {
        if (!data)
            return null;
        if (data.type === "text") {
            if (typeof TextFlow !== "undefined")
                TextFlow.resolve(form.file.document);
            Document.syncStories(form.file.document);
            const copy = Document.cloneRegion(data);
            if (!copy)
                return null;
            const headIndex = typeof TextFlow !== "undefined"
                            ? TextFlow.headIndex(form.file.document,
                                                 form.file.document.regions.indexOf(data))
                            : form.file.document.regions.indexOf(data);
            const head = form.file.document.regions[headIndex] || data;
            copy.source = head.source || "";
            copy.rich = head.rich === true;
            delete copy.id;
            delete copy.next;
            delete copy.story;
            delete copy.toc;
            delete copy.tocTitle;
            delete copy.heightMode;
            return copy;
        }
        return Document.cloneRegion(data);
    }

    static copyRegion(form, view) {
        const data = PaperRegions.regionCopy(form, view.data);
        if (!data)
            return;
        const text = Document.regionPayload(data);
        if (!text)
            return;
        Clipboard.Copy(text);
        form.Status.Text = Locale.Text("Copied a region");
    }

    /* Edit > Cut: copy every unlocked selected region (one region keeps the
     * region payload; several travel as a page payload), then delete them. */
    static cutSelected(form) {
        if (!form.canEdit() || !form.file.document)
            return "";
        const indices = form.selectedIndices();
        if (!indices.length)
            return "";
        form.flushEdits();
        const copies = [];
        let protectedCount = 0;
        for (let i = 0; i < indices.length; i++) {
            const region = form.file.document.regions[indices[i]];
            if (!region)
                continue;
            if (region.locked === true) {
                protectedCount++;
                continue;
            }
            const copy = PaperRegions.regionCopy(form, region);
            if (copy)
                copies.push(copy);
        }
        if (!copies.length) {
            if (protectedCount)
                form.Status.Text = protectedCount === 1
                    ? Locale.Text("This region is protected; unprotect it before cutting")
                    : Locale.Text("These regions are protected; unprotect them before cutting");
            return "";
        }
        const text = copies.length === 1
                   ? Document.regionPayload(copies[0])
                   : Document.pagePayload(copies);
        Clipboard.Copy(text);
        form.deleteSelected();
        form.Status.Text = copies.length === 1
            ? Locale.Text("The region is on the clipboard")
            : Locale.Text("The {0} regions are on the clipboard",
                          copies.length);
        return text;
    }

    /* The selected region as a PNG on the clipboard, at twice its page size:
     * a graph, a text, a formula, a table, a matrix, a solve/ODE block or an
     * image.  A data region is its chart, not the table and summary above it. */
    static copyRegionImage(form, region) {
        if (!region || !form.file.document || region.type === "pagebreak")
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
        form.flushEdits();
        form.recalculate();
        form.whenCalculated(() => {
            try {
                const bitmap = Pdf.regionBitmap(form.file.document, region, width,
                                                height, 2, form.engine);
                Clipboard.CopyImage(bitmap.ToPng());
                form.Status.Text = Locale.Text("Copied the region as an image");
            } catch (error) {
                Message.Error("Could not copy the region: {0}", error.message);
            }
        });
    }

    static pickRegion(form, view, active) {
        view.picked = active === true;
        form.updatePickButton();
        const count = form.pickedCount();
        form.Status.Text = count
            ? Locale.Plural("Picked {0} region", "Picked {0} regions", count)
            : Locale.Text("No regions picked; Copy copies the page");
    }

    static pickedCount(form) {
        let count = 0;
        for (let i = 0; i < form.views.count; i++)
            if (form.views.at(i).picked)
                count++;
        return count;
    }

    static updatePickButton(form) {
        const selected = form.selectedView();
        if (selected) {
            form.BtnCopyPage.Tooltip = Locale.Text("Copy the selected region");
            return;
        }
        const count = form.pickedCount();
        form.BtnCopyPage.Tooltip = count
            ? Locale.Plural("Copy the {0} picked region",
                            "Copy the {0} picked regions", count)
            : Locale.Text("Copy every region to the clipboard");
    }

    static copyPage(form) {
        const regions = [];
        for (let i = 0; i < form.views.count; i++)
            if (form.views.at(i).picked)
                regions.push(form.views.at(i).data);
        if (!regions.length)
            regions.push.apply(regions, form.file.document.regions);
        Clipboard.Copy(Document.pagePayload(regions));
        form.Status.Text = Locale.Plural(
            "Copied {0} region", "Copied {0} regions", regions.length);
    }

    static currentPageNumber(form) {
        if (form.pageSelection >= 0 && form.file.document) {
            const geometry = Document.geometryOf(form.file.document.regions[form.pageSelection]);
            if (geometry)
                return geometry.page;
        }
        return form.file.document ? form.pageAtTop() : 1;
    }

    /* The page at the top of the viewport: what the status and the form.Pages
     * thumbnails mean by "now", whether or not a region is selected. */
    static pageAtTop(form) {
        if (!form.file.document)
            return 1;
        const size = form.sheetSize();
        const stride = size.height * form.sheetZoom() + size.gap;
        const pages = Math.max(1, Pdf.pageCount(form.file.document));
        const y = form.Scroll.ScrollY + 20;
        /* **A page top is a fraction of a pixel away from the scroll's
         * integer position.** `sheetPageY` is fractional and `ScrollY` is
         * read back rounded, so a scroll exactly at a page's top can land
         * 0.04 px above it -- and `floor` then answered the page before.
         * A page whose top is within a pixel of the reference line is the
         * page in view. */
        return Math.max(1, Math.min(pages,
                   Math.floor((y - size.pad + 1) / stride) + 1));
    }

    static pasteRegion(form) {
        if (!form.canEdit()) return;
        const pasteText = () => Clipboard.Paste(
            (text) => form.pasteTextPayload(text));
        try {
            /* An image first: a clipboard with text answers null here, and a
             * clipboard with a picture never calls Paste. */
            Clipboard.PasteImage((bytes) => {
                if (bytes)
                    form.pasteImage(bytes);
                else
                    pasteText();
            });
        } catch (error) {
            pasteText();
        }
    }

    /* The last click on the sheet: the insertion crosshair first (left click
     * on a blank spot), then the point recorded by a right-click menu. */
    static pasteTarget(form) {
        const at = form.session.insert || form.session.pointer;
        return at ? { page: at.page, x: at.x, y: at.y } : null;
    }

    static pastePoint(form) {
        return PaperRegions.pasteTarget(form) || form.dropPoint();
    }

    /* Lay pasted regions out around the clicked point, preserving their
     * relative positions; each stays inside its page. */
    static placePasted(form, regions, at) {
        let minX = Infinity, minY = Infinity, basePage = Infinity;
        for (let i = 0; i < regions.length; i++) {
            const geometry = Document.geometryOf(regions[i]);
            if (!geometry)
                continue;
            minX = Math.min(minX, geometry.x);
            minY = Math.min(minY, geometry.y);
            basePage = Math.min(basePage, geometry.page);
        }
        if (minX === Infinity || basePage === Infinity)
            return false;
        const page = form.pageSize();
        for (let i = 0; i < regions.length; i++) {
            const geometry = Document.geometryOf(regions[i]);
            if (!geometry)
                continue;
            const x = Math.max(0, Math.min(page.width - geometry.width,
                                          at.x + geometry.x - minX));
            const y = Math.max(0, Math.min(page.height - geometry.height,
                                          at.y + geometry.y - minY));
            Document.applyGeometry(regions[i], {
                page: Math.max(1, at.page + geometry.page - basePage),
                x: x, y: y, width: geometry.width, height: geometry.height
            });
        }
        return true;
    }

    static pasteImage(form, bytes) {
        if (!form.canEdit()) return;
        try {
            form.insertImageBytes(bytes, "Pasted image", form.pastePoint(),
                                  "Paste an image", false);
            form.Status.Text = Locale.Text("Pasted an image");
        } catch (error) {
            Message.Error("Could not paste the image: {0}", error.message);
        }
    }

    static looksLikeTable(form, text) {
        const source = String(text === undefined || text === null
                              ? "" : text);
        if (!source.trim())
            return false;
        const table = Data.parse(source.split("\t").join(","));
        return table.headers.length > 1 && table.rows.length > 0;
    }

    static pasteTextPayload(form, text) {
        if (!form.canEdit()) return;
        let regions = Document.pageFromPayload(text);
        if (!regions) {
            const region = Document.regionFromPayload(text);
            regions = region ? [region] : null;
        }
        if (!regions || !regions.length) {
            if (form.looksLikeTable(text)) {
                form.insertDataSource(text.split("\t").join(","),
                                      form.pastePoint(), "Paste a table");
                form.Status.Text = Locale.Text("Pasted a table");
                return;
            }
            form.Status.Text = Locale.Text("The clipboard does not hold a Math Papper region");
            return;
        }

        form.flushEdits();
        /* A click on the sheet is where the copy lands; without one, a
         * region copied from a longer paper keeps its page unless that page
         * does not exist here, and is nudged a little from the original. */
        const at = PaperRegions.pasteTarget(form);
        const pages = Math.max(1, Pdf.pageCount(form.file.document));
        let first = Infinity;
        for (let i = 0; i < regions.length; i++) {
            const geometry = Document.geometryOf(regions[i]);
            if (geometry && geometry.page < first)
                first = geometry.page;
        }
        const shift = !at && first !== Infinity && first > pages
                    ? form.currentPageNumber() - first : 0;
        for (let i = 0; i < regions.length; i++) {
            const page = form.pageSize();
            const geometry = Document.geometryOf(regions[i]);
            if (geometry && shift)
                regions[i].page = geometry.page + shift;
            delete regions[i].locked;
            if (regions[i].type === "text") {
                delete regions[i].id;
                delete regions[i].next;
                delete regions[i].story;
            }
            if (!at)
                Document.nudgeGeometry(regions[i], 12, 12,
                                       page.width, page.height);
            /* A tag names one region: a pasted copy that repeats one already
             * here arrives without it. */
            const tag = Document.tagValue(regions[i].tag);
            if (tag && Document.documentTags(form.file.document).indexOf(tag) >= 0)
                delete regions[i].tag;
            form.file.document.regions.push(regions[i]);
        }
        if (at)
            PaperRegions.placePasted(form, regions, at);
        form.session.insert = null;
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;

        form.commit(regions.length === 1 ? "Paste a region" : "Paste a page");

        form.pageSelection = form.file.document.regions.length - 1;
        form.renderPageView();
        form.Status.Text = regions.length === 1
            ? Locale.Text("Pasted a region")
            : Locale.Plural("Pasted {0} region", "Pasted {0} regions",
                            regions.length);
    }

    static duplicateRegion(form, view) {
        const at = form.file.document.regions.indexOf(view.data);
        if (at < 0)
            return;

        form.flushEdits();
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(form.file.document);
        const copy = Document.cloneRegion(view.data);
        if (!copy)
            return;
        /* A tag names one region, and one table of contents is the paper's;
         * the copy is ordinary prose.  A copy is never protected, and a
         * linked frame copies the whole story as an independent region. */
        delete copy.tag;
        delete copy.toc;
        delete copy.locked;
        if (copy.type === "text") {
            Document.syncStories(form.file.document);
            const headIndex = typeof TextFlow !== "undefined"
                            ? TextFlow.headIndex(form.file.document, at) : at;
            const head = form.file.document.regions[headIndex] || view.data;
            copy.source = head.source || "";
            copy.rich = head.rich === true;
            delete copy.id;
            delete copy.next;
            delete copy.story;
            delete copy.heightMode;
        }
        const page = form.pageSize();
        Document.nudgeGeometry(copy, 12, 12, page.width, page.height);

        form.file.document.regions.splice(at + 1, 0, copy);
        form.file.dirty = true;
        form.rebuild();
        form.fitSheetGeometry();
        form.recalculate();
        form.commit("Duplicate a region");

        form.pageSelection = at + 1;
        form.renderPageView();
        form.updateSelectionInfo();
    }

    static removeRegion(form, view) {
        const at = form.file.document.regions.indexOf(view.data);
        if (at < 0)
            return;
        if (form.refuseLocked(form.file.document.regions[at]))
            return;

        form.flushEdits();
        const removed = form.file.document.regions[at];
        if (removed && removed.type === "text" && removed.style === "title")
            form.file.document.title = "";
        if (typeof TextFlow !== "undefined")
            TextFlow.detach(form.file.document, at);
        form.file.document.regions.splice(at, 1);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;

        form.commit("Remove a region");
    }

    /* --------------------------------------------------------------- files */

    /* Opening, saving, recoveries and exports live in PaperFiles.js. */

    static groupSelected(form) {
        if (!form.canEdit()) return;
        const indices = form.selectedIndices();
        if (indices.length < 2) {
            form.Status.Text = Locale.Text("Select two regions to group");
            return;
        }
        form.flushEdits();
        const id = "g" + Date.now().toString(36) + "-" +
                   ((form.groupSeq = (form.groupSeq || 0) + 1));
        for (const index of indices)
            form.file.document.regions[index].group = id;
        form.file.dirty = true;
        form.rebuild();
        form.recalculate();
        form.selected.set(indices);
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit("Group regions");
        form.Status.Text = Locale.Plural(
            "{0} region grouped", "{0} regions grouped", indices.length);
    }

    static ungroupSelected(form) {
        if (!form.canEdit()) return;
        const indices = form.selectedIndices();
        form.flushEdits();
        let changed = 0;
        for (const index of indices) {
            if (form.file.document.regions[index].group) {
                delete form.file.document.regions[index].group;
                changed++;
            }
        }
        if (!changed) {
            form.Status.Text = Locale.Text("The selection is not grouped");
            return;
        }
        form.file.dirty = true;
        form.rebuild();
        form.recalculate();
        form.selected.set(indices);
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit("Ungroup regions");
        form.Status.Text = Locale.Plural(
            "{0} region ungrouped", "{0} regions ungrouped", changed);
    }

    static stackSelected(form, front) {
        if (!form.canEdit()) return;
        const indices = form.selectedIndices();
        if (!indices.length)
            return;
        form.flushEdits();
        const moved = Document.reorderRegions(form.file.document, indices, front);
        form.file.dirty = true;
        form.rebuild();
        form.recalculate();
        form.selected.set(moved);
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(front ? "Bring to front" : "Send to back");
        form.Status.Text = front
            ? Locale.Plural("{0} region brought to front",
                            "{0} regions brought to front", moved.length)
            : Locale.Plural("{0} region sent to back",
                            "{0} regions sent to back", moved.length);
    }

}
