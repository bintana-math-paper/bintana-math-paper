/*
 * SheetEditor -- editing a formula or a text region in place: starting and
 * finishing the edit, placing the editor and its ring, new regions at the
 * cursor, converting math to text and the table of contents settings.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetEditor {

    static createAtCursor(form, text, textRegion) {
        if (!form.session.insert || !form.file.document)
            return;
        const point = form.session.insert;
        form.session.insert = null;
        const page = form.pageSize();
        const margins = form.pageMargins();
        const x = Math.max(0, Math.min(page.width - margins.right - 120,
                                       point.x));
        const y = Math.max(Document.contentTop(form.file.document),
                           Math.min(page.height - 80, point.y));
        const width = Math.max(120, page.width - x - margins.right);
        const data = textRegion
            ? { type: "text", source: "", style: "body", rich: false }
            : form.newMathData({ type: "math", source: text });
        data.page = point.page;
        data.x = x;
        data.y = y;
        data.width = width;
        data.height = Math.max(30, Pdf.height(data, width,
                                              form.file.document.mathStyles,
                                              form.file.document.textStyles));

        form.flushEdits();
        form.file.document.regions.push(data);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Add a region");
        const index = form.file.document.regions.indexOf(data);
        form.pageSelection = index;
        form.renderPageView();
        Timer.After(0, () => form.startSheetEdit(index, !textRegion));
    }

    /* Space on a lone variable or number is Mathcad's way of turning the
     * math region into text; the source and the geometry stay. */
    static mathToText(form, index) {
        if (!form.file.document)
            return;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "math")
            return;
        form.flushEdits();
        region.type = "text";
        region.style = "body";
        region.rich = false;
        /* The Space that turned the word into text is the first space of
         * the sentence: it stays, and typing goes on after it. */
        region.source = String(region.source || "") + " ";
        delete region.format;
        form.finishSheetEdit();
        form.commit("Turn math into text");
        form.file.dirty = true;
        form.pageSelection = index;
        form.startSheetEdit(index, true);
        form.Status.Text = "The math region is text now";
    }

    static commitSheetEdit(form) {
        if (!form.session.edit)
            return;
        const index = form.session.edit.index;
        const geometry = Document.geometryOf(form.file.document.regions[index]);
        form.finishSheetEdit();
        if (!geometry) {
            form.PageCanvas.SetFocus();
            return;
        }
        let page = geometry.page;
        const pageSize = form.pageSize();
        let y = geometry.y + geometry.height + 8;
        if (y > pageSize.height - 80) {
            page++;
            y = Document.contentTop(form.file.document);
        }
        form.session.insert = { page: page, x: geometry.x, y: y };
        form.pageSelection = -1;
        form.renderPageView();
        form.PageCanvas.SetFocus();
        const sy = form.sheetPageY(page) + y;
        if (sy < form.Scroll.ScrollY || sy > form.Scroll.ScrollY + 560)
            form.Scroll.ScrollY = Math.max(0, sy - 80);
        form.Status.Text = "Ready for the next region · page " + page;
    }

    /* The table of contents' own heading.  The entries are not edited here:
     * they are the title and the headings of the paper. */
    static openTocSettings(form, index) {
        if (!form.canEdit() || !form.file.document)
            return;
        const region = form.file.document.regions[index];
        if (!region || region.toc !== true)
            return;
        if (form.refuseLocked(region))
            return;
        form.flushEdits();
        TocForm.edit(region.tocTitle, (title) => {
            region.tocTitle = title;
            form.file.dirty = true;
            Pdf.refreshToc(form.file.document);
            form.rebuild();
            form.pageSelection = index;
            form.updateSelectionInfo();
            form.renderPageView();
            form.commit("Table of contents");
            form.Status.Text = "Table of contents updated";
        });
    }

    /* Regenerate a table of contents from the paper as it is now. */
    static updateToc(form, index) {
        if (!form.canEdit() || !form.file.document)
            return;
        form.flushEdits();
        Pdf.refreshToc(form.file.document);
        form.rebuild();
        form.recalculate();
        form.pageSelection = index;
        form.updateSelectionInfo();
        form.renderPageView();
        form.revealRegion(index);
        form.commit("Update the table of contents");
        form.Status.Text = "Table of contents updated";
    }

    /* Edit a math region on its own sheet, with no panel: the live editor is
     * the formula, and the palette above the sheet acts on it. */
    static startSheetEdit(form, index, atEnd, point) {
        if (!form.canEdit()) return;
        if (!form.file.document)
            return;
        if (form.session.inlineMath)
            form.closeInlineMath(false, false);
        const target = form.file.document.regions[index];
        if (form.refuseLocked(target))
            return;
        if (target && target.type === "text" && target.toc === true) {
            form.openTocSettings(index);
            return;
        }
        if (form.session.edit)
            form.finishSheetEdit();
        const region = form.file.document.regions[index];
        const view = form.viewAt(index);
        const geometry = Document.geometryOf(region);
        if (!region || !view || !geometry)
            return;
        if (view.setCompletion)
            view.setCompletion(Catalog.completionWords(form.engine.defined));
        if (view.stale)
            form.presentView(view);
        const text = region.type === "text";
        if (!text && region.type !== "math")
            return;
        if (!text && !view.parseSource(region.source))
            return;

        /* Text and formula editors draw at the sheet's zoom, so what is
         * edited is what prints; the MathCanvas below scales its own draw. */
        form.pageSelection = index;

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
            view.zoom = form.sheetZoom();
            /* The view was loaded when the sheet was built; an undo, a style
             * or a paste may have changed the region since. */
            view.textStyles = form.file.document.textStyles;
            view.mathStyles = form.file.document.mathStyles;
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
        form.PageSurface.Add(host);

        /* The page does not draw a region it is editing, so the selection
         * box would vanish.  Four thin bars redraw the same box the page
         * draws -- the region's selectable rectangle, not the editor's --
         * in green rather than the selection's blue, and above the editor
         * so a formula's full-width editor cannot hide it. */
        const ring = [];
        for (let edge = 0; edge < 4; edge++) {
            const bar = new DrawingArea();
            bar.Focusable = false;
            bar.On("Draw", (p) => form.drawEditRing(p, bar));
            form.PageSurface.Add(bar);
            ring.push(bar);
        }

        form.session.edit = { index: index, host: host, view: view, text: text,
                           ring: ring, box: null };
        form.updateSelectionInfo();
        view.onBareEscape = () => form.finishSheetEdit();
        if (!text) {
            view.onCommit = () => form.commitSheetEdit();
            view.onToText = () => form.mathToText(index);
        } else {
            view.onTextEdit = (before, after) => form.recordTextEdit(view, before, after);
            view.onResize = () => form.placeSheetEditor();
            view.onFollowLink = (target) => form.followLink(target);
            view.onLink = () => form.openLinkDialog();
            view.onMath = () => form.openInlineMathDialog();
            view.onInlineClose = () => {
                if (!form.closeInlineMath(true, false))
                    form.closeInlineMath(false, false);
            };
            view.onTag = () => form.openTagDialog(index);
            view.onHoverLink = (target) => {
                if (target)
                    form.Status.Text = form.linkHint(target);
                else
                    form.updateStatus();
            };
        }
        form.applyPageView();
        /* The scroller no longer follows the focus (`FollowFocus` is off), so
         * editing in place leaves the sheet where it is: no reveal, which
         * would take it to the top of the region's page. */
        view.SetFocusHere();
        if (atEnd && view.caretToEnd)
            view.caretToEnd();
        else if (text && point && point.page === geometry.page)
            view.caretAtPoint(point.x - geometry.x, point.y - geometry.y);
        form.Status.Text = "Editing " + (text ? "text" : "math") +
                           " region " + (index + 1) +
                           " on the sheet · Esc or click away when done";
    }

    static placeSheetEditor(form) {
        if (!form.session.edit)
            return;
        const geometry = Document.geometryOf(
            form.file.document.regions[form.session.edit.index]);
        if (!geometry)
            return;
        const zoom = form.sheetZoom();
        const size = form.sheetSize();
        const x0 = form.sheetX0();
        const y0 = size.pad + (geometry.page - 1) *
                             (size.height * zoom + size.gap);
        const edit = form.session.edit;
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
            edit.view.zoom = form.pageState.zoom || 1;
            if (edit.view.baseHeight)
                edit.view.MathCanvas.Height =
                    Math.round(edit.view.baseHeight * (form.pageState.zoom || 1));
            edit.host.X = Math.round(x0 + geometry.x * zoom - 4);
            edit.host.Y = Math.round(y0 + geometry.y * zoom - 1);
            edit.host.Width = Math.round(geometry.width * zoom + 8);
            edit.host.Height = Math.round(Math.max(30, geometry.height) *
                                          zoom + 6);
        }
        form.placeEditRing();
    }

    /* The box the page draws around a selected region, in the editing
     * colour: the same `sheetRect` the selection uses, so a formula is
     * boxed by its ink and a paragraph by its column. */
    static placeEditRing(form) {
        const edit = form.session.edit;
        if (!edit || !edit.ring)
            return;
        const rect = form.sheetRect(edit.index);
        if (!rect)
            return;
        /* A paragraph grows as it is typed, before the sheet re-measures it:
         * the box follows the editor, which is taller than the region's old
         * height. */
        if (edit.text)
            rect.height = Math.max(rect.height, edit.host.Height - 2);
        const box = form.selectionBox(rect);
        edit.box = box;
        const bands = form.selectionBands(box);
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
    static drawEditRing(form, p, bar) {
        const edit = form.session.edit;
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
    static placeNewRegion(form, region) {
        const pageSize = form.pageSize();
        const margins = form.pageMargins();
        const width = pageSize.width - margins.left - margins.right;
        if (region.type === "pagebreak") {
            /* A page break is a blank page after the last one; the flow's
             * separators and the old format still read it. */
            let page = 1;
            for (let i = 0; i < form.file.document.regions.length; i++) {
                const other = Document.geometryOf(form.file.document.regions[i]);
                if (other && other.page >= page)
                    page = other.page;
            }
            region.page = page + 1;
            region.x = margins.left;
            region.y = Document.contentTop(form.file.document);
            region.width = width;
            region.height = 0;
            return region;
        }
        const height = Math.max(30, Pdf.height(region, width,
                                               form.file.document.mathStyles,
                                               form.file.document.textStyles));
        let page = 1, y = Document.contentTop(form.file.document), found = false;
        for (let i = 0; i < form.file.document.regions.length; i++) {
            const other = form.file.document.regions[i];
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
            y = Document.contentTop(form.file.document);
        if (y + height > pageSize.height - 36) {
            page++;
            y = Document.contentTop(form.file.document);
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
    static fitSheetGeometry(form) {
        if (!form.file.document)
            return;
        for (let i = 0; i < form.file.document.regions.length; i++) {
            const region = form.file.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry)
                continue;
            const fits = region.type === "math" || region.type === "text" ||
                         region.type === "table";
            if (fits || region.type === "matrix" || region.type === "solve") {
                const height = Pdf.height(region, geometry.width,
                                          form.file.document.mathStyles,
                                          form.file.document.textStyles);
                if (height > 0 && (fits ? height !== geometry.height
                                        : height > geometry.height))
                    region.height = height;
            }
        }
    }

    static finishSheetEdit(form) {
        if (!form.session.edit)
            return;
        if (form.session.inlineMath &&
            !form.closeInlineMath(true, false))
            form.closeInlineMath(false, false);
        const edit = form.session.edit;
        if (edit.text && edit.view.stopEditing)
            edit.view.stopEditing();
        form.session.edit = null;
        edit.view.onBareEscape = null;
        edit.view.Remove();
        edit.host.Remove();
        if (edit.ring)
            for (let i = 0; i < edit.ring.length; i++)
                edit.ring[i].Remove();
        form.rebuild();
        form.recalculate();
        /* The region that was edited stays selected, so the sheet shows the
         * selection box again once the green editing box is gone. */
        form.pageSelection = edit.index;
        form.updateSelectionInfo();
        form.PageCanvas.Redraw();
        form.commit(edit.view.data && edit.view.data.type === "text"
                    ? "Edit text" : "Edit a region");
        form.Status.Text = "Region " + (edit.index + 1) + " back on the sheet";
        form.PageCanvas.SetFocus();
    }
}
