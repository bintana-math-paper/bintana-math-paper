/*
 * SheetView -- drawing the sheet onto its canvas, the page view and hit
 * testing, the scroll position and the margin guides.  Each function takes
 * the window as `form`; the window keeps methods of the same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetView {

    static renderPageView(form) {
        if (!form.file.document)
            return;
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(form.file.document);
        const size = form.sheetSize();
        const zoom = form.sheetZoom();
        const pages = form.sheetPages();
        /* **As wide as the sheet, not as the view.** The sheet's Scroller
         * scrolls both ways, so a page wider than the view gets a horizontal
         * scrollbar instead of asking the window to grow; a page narrower
         * than the view is centred by its fixed surface, and the sheet's own
         * width still lets the sidebar divider move. */
        const width = Math.round(size.width * zoom) + 2 * size.pad;
        const height = Math.round(pages * (size.height * zoom + size.gap) +
                                  2 * size.pad);
        form.PageSurface.Width = width;
        form.PageSurface.Height = height;
        form.PageCanvas.X = 0;
        form.PageCanvas.Y = 0;
        form.PageCanvas.Width = width;
        form.PageCanvas.Height = height;
        if (form.session.edit)
            form.placeSheetEditor();
        form.PageCanvas.Redraw();
    }

    static PageCanvas_Draw(form, p, width, height) {
        if (!form.file.document)
            return;
        const size = form.sheetSize();
        const zoom = form.sheetZoom();
        const pageW = size.width, pageH = size.height;
        const gap = size.gap, pad = size.pad;
        const pages = form.sheetPages();
        const x0 = Math.max(pad, (width - pageW * zoom) / 2);
        /* Every sheet is a white page, but only those near the view carry
         * their regions; scrolling to the next draws it (`Scroll_Scroll`). */
        const shown = form.sheetShown(pages);
        form.pageState.drawn = shown;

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
            Pdf.drawChrome(p, form.file.document, page, pages);
            if (Document.marginGuidesOf(form.file.document))
                form.drawMarginGuides(p, zoom);
            if (Document.baselineGridOf(form.file.document).show)
                SheetView.drawBaselineGrid(p, form.file.document,
                                           pageW, pageH, zoom);

            if (page < shown.first || page > shown.last) {
                p.Pop();
                continue;
            }

            /* A 3D plot paints a bitmap of itself at this resolution. */
            Pdf.sheetPixels = zoom * (Screen.Scale > 0 ? Screen.Scale : 1);
            Pdf.sheetQuick = !!form.session.resize || !!form.pageState.zoomTimer;
            Pdf.sheetWait = form.scrolling();
            Plane.defer = (key, request) => form.planeDefer(key, request);
            try {
                /* The page break is an editing marker, not paper: the PDF
                 * skips it, and the sheet draws a dashed rule with its label
                 * so the blank page below has something to see, select and
                 * delete.  Markers go under the regions in case one sits at
                 * the same height. */
                for (let i = 0; i < form.file.document.regions.length; i++) {
                    const region = form.file.document.regions[i];
                    const geometry = Document.geometryOf(region);
                    if (!geometry || region.type !== "pagebreak" ||
                        geometry.page !== page)
                        continue;
                    SheetView.drawPageBreak(p, geometry, zoom);
                }
                for (let i = 0; i < form.file.document.regions.length; i++) {
                    const region = form.file.document.regions[i];
                    const geometry = Document.geometryOf(region);
                    if (!geometry || region.type === "pagebreak")
                        continue;
                    const repeated = Document.repeatsOnFollowingPages(region);
                    if (repeated ? !Document.repeatsOnPage(region, page)
                                 : geometry.page !== page)
                        continue;
                    if (form.session.edit && form.session.edit.index === i &&
                        geometry.page === page)
                        continue;
                    if (form.findState.hit && form.findState.hit.index === i &&
                        region.type === "text") {
                        const layout = Pdf.textLayout(region, geometry.width,
                                                      form.file.document.textStyles,
                                                      null, null,
                                                      form.file.document.mathStyles);
                        const boxes = PdfText.textScreenSelection(
                            layout, form.findState.hit.start,
                            form.findState.hit.end, zoom);
                        p.Color = "rgba(255, 214, 0, 0.40)";
                        for (let b = 0; b < boxes.length; b++) {
                            p.Rectangle(geometry.x + boxes[b].x / zoom,
                                        geometry.y + boxes[b].y / zoom,
                                        Math.max(1 / zoom,
                                                 boxes[b].width / zoom),
                                        boxes[b].height / zoom);
                            p.Fill();
                        }
                    }
                    const drawn = repeated
                        ? Pdf.repeatedRegion(region, form.file.document,
                                             page, pages)
                        : region;
                    if (!drawn)
                        continue;
                    Pdf.draw(p, drawn, geometry.y, geometry.width, form.engine,
                             geometry.x, form.file.document.mathStyles,
                             form.file.document.textStyles);
                    if (region.type === "text" && region._flow &&
                        region._flow.overflow > 0)
                        SheetView.drawOverset(p, geometry);
                }
            } finally {
                Pdf.sheetPixels = 0;
                Pdf.sheetQuick = false;
                Pdf.sheetWait = false;
                Plane.defer = null;
            }

            /* the crop an open Image settings dialog describes: what goes is
             * dimmed, what stays is outlined */
            if (form.session.cropPreview && form.session.cropPreview.page === page) {
                const preview = form.session.cropPreview;
                const g = preview.geometry, b = preview.box;
                p.Color = "rgba(0,0,0,0.45)";
                p.Rectangle(g.x, g.y, g.width, b.y0 - g.y);
                p.Rectangle(g.x, b.y1, g.width, g.y + g.height - b.y1);
                p.Rectangle(g.x, b.y0, b.x0 - g.x, b.y1 - b.y0);
                p.Rectangle(b.x1, b.y0, g.x + g.width - b.x1, b.y1 - b.y0);
                p.Fill();
                p.Color = "#e01b24";
                p.LineWidth = 1.5 / zoom;
                p.Rectangle(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
                p.Stroke();
            }

            if (form.session.crop && form.session.crop.page === page) {
                const box = form.session.crop.box;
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
            if (form.snapGuides && form.snapGuides.page === page) {
                p.Color = "rgba(224,27,36,0.85)";
                p.LineWidth = 1 / zoom;
                p.LineDash = [4 / zoom, 3 / zoom];
                for (const guide of form.snapGuides.guides) {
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
            SheetView.drawGuides(p, form.file.document, pageW, pageH, zoom);

            p.Pop();
        }

        const selectedIndices = form.selectedIndices();
        for (const index of selectedIndices) {
            const region = form.file.document.regions[index];
            if (!region)
                continue;
            if (form.session.edit && form.session.edit.index === index)
                continue;
            const rect = SheetGeometry.shownRect(form, index);
            if (!rect)
                continue;
            const box = form.selectionBox(rect);
            p.Color = "#3584e4";
            p.LineWidth = box.lineWidth;
            p.Rectangle(box.x, box.y, box.width, box.height);
            p.Stroke();
            if (index !== form.pageSelection || !form.sheetResizable(region))
                continue;
            const grips = SheetGeometry.sheetHandlePoints(form, index);
            for (let g = 0; g < grips.length; g++) {
                const gx = grips[g].x - 4, gy = grips[g].y - 4;
                p.Color = "#ffffff";
                p.Rectangle(gx, gy, 9, 9);
                p.Fill();
                p.Color = "#3584e4";
                p.LineWidth = 1.5;
                p.Rectangle(gx, gy, 9, 9);
                p.Stroke();
            }
        }

        for (const index of SheetView.storyHighlightIndices(form))
            SheetView.drawStoryHighlight(p, form, index);

        if (form.session.insert && !form.session.edit) {
            const point = form.session.insert;
            const cx = form.sheetX0() + point.x * zoom;
            const cy = form.sheetPageY(point.page) + point.y * zoom;
            p.Color = "#3584e4";
            p.LineWidth = 1.2;
            p.MoveTo(cx - 7, cy);
            p.LineTo(cx + 7, cy);
            p.MoveTo(cx, cy - 7);
            p.LineTo(cx, cy + 7);
            p.Stroke();
        }
    }

    /* The other frames of the story being edited or of the selected text
     * frames: all of a chain are highlighted softly, while the frame being
     * edited or selected keeps its own stronger box. */
    static storyHighlightIndices(form) {
        if (!form || !form.file || !form.file.document ||
            typeof TextFlow === "undefined")
            return [];
        const document = form.file.document;
        const edit = form.session ? form.session.edit : null;
        const out = [];
        const exclude = [];
        const addChain = (index) => {
            const chain = TextFlow.chain(document, index);
            if (chain.length < 2)
                return;
            for (const at of chain)
                if (out.indexOf(at) < 0)
                    out.push(at);
        };
        if (edit && edit.text) {
            addChain(edit.index);
            exclude.push(edit.index);
        } else {
            const selected = form.selectedIndices();
            for (const index of selected) {
                const region = document.regions[index];
                if (!region || region.type !== "text")
                    continue;
                addChain(index);
                exclude.push(index);
            }
        }
        return out.filter((index) =>
            exclude.indexOf(index) < 0 &&
            !!Document.geometryOf(document.regions[index]));
    }

    /* A subtle dashed box marks every other frame of a story while one of
     * them is selected or being edited; screen-only, no label. */
    static drawStoryHighlight(p, form, index) {
        const rect = SheetGeometry.shownRect(form, index);
        if (!rect)
            return;
        const box = form.selectionBox(rect);
        p.Push();
        p.Color = "rgba(53,132,228,0.06)";
        p.Rectangle(rect.x, rect.y, rect.width, rect.height);
        p.Fill();
        p.Color = "rgba(53,132,228,0.85)";
        p.LineWidth = 1.5;
        p.LineDash = [5, 4];
        p.Rectangle(box.x, box.y, box.width, box.height);
        p.Stroke();
        p.LineDash = [];
        p.Pop();
    }

    /* The page break's editing marker, in the page's own points: a dashed
     * rule at the top of the new page and a small label above it. */
    static drawPageBreak(p, geometry, zoom) {
        p.Push();
        p.Color = "#8a8a8a";
        p.LineWidth = 1 / zoom;
        p.LineDash = [4 / zoom, 3 / zoom];
        p.MoveTo(geometry.x, geometry.y);
        p.LineTo(geometry.x + geometry.width, geometry.y);
        p.Stroke();
        p.LineDash = [];
        p.Font = Document.pageFont("Cantarell 8");
        p.Color = "#777777";
        p.Text("New page", geometry.x, Math.max(0, geometry.y - 11));
        p.Pop();
    }

    /* A baseline grid: screen lines every `step` points inside the content
     * margins, never printed. */
    static drawBaselineGrid(p, document, pageW, pageH, zoom) {
        const grid = Document.baselineGridOf(document);
        if (!grid.show || !(grid.step > 0))
            return;
        const margins = Document.marginsOf(document);
        const bottom = pageH - margins.bottom;
        p.Push();
        p.Color = "rgba(53,132,228,0.22)";
        p.LineWidth = 1 / zoom;
        p.LineDash = [];
        for (let y = margins.top, n = 0; y <= bottom + 0.01 && n < 500;
             y += grid.step, n++) {
            p.MoveTo(margins.left, y);
            p.LineTo(pageW - margins.right, y);
        }
        p.Stroke();
        p.Pop();
    }

    /* Custom vertical and horizontal page guides, dashed cyan and never
     * printed. */
    static drawGuides(p, document, pageW, pageH, zoom) {
        const guides = Document.guidesOf(document);
        if (!guides.length || !Document.guidesVisibleOf(document))
            return;
        p.Push();
        p.Color = "#1a5fb4";
        p.LineWidth = 1 / zoom;
        p.LineDash = [4 / zoom, 3 / zoom];
        for (const guide of guides) {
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
        p.Pop();
    }

    /* The red plus of a fixed text frame that cannot hold all its story
     * (the screen's indicator; the PDF prints the visible part only). */
    static drawOverset(p, geometry) {
        p.Push();
        p.Color = "#c01c28";
        p.Font = Document.pageFont("Cantarell Bold 12");
        const x = geometry.x + geometry.width - 11;
        const y = geometry.y + Math.max(1, geometry.height) - 15;
        p.Text("+", Math.max(geometry.x, x), Math.max(geometry.y, y));
        p.Pop();
    }

    /* The sheets the view shows, and one view's height of them above and
     * below, so a page scrolled into is already drawn.  All of them before
     * the scroller has a height. */
    static sheetShown(form, pages) {
        if (pages === undefined)
            pages = form.sheetPages();
        const view = form.Scroll.Height;
        if (!(view > 0))
            return { first: 1, last: pages };
        const size = form.sheetSize();
        const stride = size.height * form.sheetZoom() + size.gap;
        const top = form.Scroll.ScrollY - view, bottom = form.Scroll.ScrollY + 2 * view;
        const at = (y) => Math.max(1, Math.min(pages,
                                   Math.floor((y - size.pad) / stride) + 1));
        return { first: at(top), last: at(bottom) };
    }


    /* Whether the sheet was scrolled in the last 300 ms: the scenes and the
     * bitmaps made between two events wait while it is, since each holds the
     * window for its length and a scroll is felt at every step.  A plot
     * scrolled to meanwhile says *calculating…* until the scroll stops. */
    static scrolling(form) {
        return !!form.scrollWatch && form.scrollWatch.Elapsed < 300;
    }

    /* A page that comes near the view and was left blank is drawn now. */
    static Scroll_Scroll(form, x, y) {
        if (!form.scrollWatch)
            form.scrollWatch = new Stopwatch();
        form.scrollWatch.Reset().Start();
        /* The status names the page in view, and the Pages thumbnails mark
         * it; a scroll that crosses a page boundary updates both. */
        if (form.file.document && form.pageAtTop() !== form.pageState.at)
            form.updateStatus();
        /* what this scroll left waiting is made once it stops */
        form.warmSheet(350);
        if (!form.file.document || !form.PageSurface.Visible || !form.pageState.drawn)
            return;
        const shown = form.sheetShown();
        if (shown.first < form.pageState.drawn.first ||
            shown.last > form.pageState.drawn.last)
            form.PageCanvas.Redraw();
    }

    /* The margins as a dashed frame, on the sheet only: the PDF and the
     * printer draw the page through `Pdf.drawChrome`, which knows nothing
     * of it. */
    static drawMarginGuides(form, p, zoom) {
        const page = form.pageSize();
        const margins = form.pageMargins();
        p.Color = "rgba(53,132,228,0.55)";
        p.LineWidth = 1 / zoom;
        p.LineDash = [3 / zoom, 3 / zoom];
        p.Rectangle(margins.left, margins.top,
                    page.width - margins.left - margins.right,
                    page.height - margins.top - margins.bottom);
        p.Stroke();
        p.LineDash = [];
    }

    static pageHit(form, x, y) {
        if (!form.file.document)
            return null;
        const size = form.sheetSize();
        const zoom = form.sheetZoom();
        const pageW = size.width, pageH = size.height;
        const gap = size.gap, pad = size.pad;
        const pages = form.sheetPages();
        const x0 = form.sheetX0();
        const page = Math.floor((y - pad) / (pageH * zoom + gap)) + 1;
        if (page < 1 || page > pages)
            return null;
        const y0 = pad + (page - 1) * (pageH * zoom + gap);
        const lx = (x - x0) / zoom, ly = (y - y0) / zoom;
        for (let i = form.file.document.regions.length - 1; i >= 0; i--) {
            const region = form.file.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak" ||
                geometry.page !== page)
                continue;
            const rect = form.regionRect(i);
            /* a formula is a line of ink: a few points of reach around it,
             * so the click does not have to land on a glyph */
            const reach = region.type === "math" ? 4 : 0;
            /* and the frame is part of the region */
            const out = Document.frameOutsets(region);
            if (lx >= rect.x - reach - out.left &&
                lx <= rect.x + rect.width + reach + out.right &&
                ly >= rect.y - reach - out.top &&
                ly <= rect.y + rect.height + reach + out.bottom)
                return { index: i, geometry: geometry };
        }
        /* The page break is a zero-height rule; its label above the line is
         * part of its target too, and it loses to any real region first. */
        for (let i = form.file.document.regions.length - 1; i >= 0; i--) {
            const region = form.file.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type !== "pagebreak" ||
                geometry.page !== page)
                continue;
            const rect = form.regionRect(i);
            if (lx >= rect.x && lx <= rect.x + rect.width &&
                ly >= rect.y - 14 && ly <= rect.y + 7)
                return { index: i, geometry: geometry };
        }
        return null;
    }

    /* The palette is built from `Catalog.palette`: a folding section per
     * group, a wrapping flow of buttons in each. */
}
