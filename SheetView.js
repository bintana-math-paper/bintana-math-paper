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
        if (!form.document)
            return;
        const size = form.sheetSize();
        const zoom = form.sheetZoom();
        const pages = form.sheetPages();
        /* **As wide as the sheet, not as the view.** The Scroller hands its
         * child its minimum width, and the fixed surface is centred in the
         * view at that width, so the sheet's own width still centres the page
         * and lets the divider move. A minimum as wide as the view left the
         * Split nothing to give and froze the sidebar. */
        const width = Math.round(size.width * zoom) + 2 * size.pad;
        const height = Math.round(pages * (size.height * zoom + size.gap) +
                                  2 * size.pad);
        form.PageSurface.Width = width;
        form.PageSurface.Height = height;
        form.PageCanvas.X = 0;
        form.PageCanvas.Y = 0;
        form.PageCanvas.Width = width;
        form.PageCanvas.Height = height;
        if (form.sheetEdit)
            form.placeSheetEditor();
        form.PageCanvas.Redraw();
    }

    static PageCanvas_Draw(form, p, width, height) {
        if (!form.document)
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
        form.sheetDrawn = shown;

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
            Pdf.drawChrome(p, form.document, page, pages);
            if (Document.marginGuidesOf(form.document))
                form.drawMarginGuides(p, zoom);

            if (page < shown.first || page > shown.last) {
                p.Pop();
                continue;
            }

            /* A 3D plot paints a bitmap of itself at this resolution. */
            Pdf.sheetPixels = zoom * (Screen.Scale > 0 ? Screen.Scale : 1);
            Pdf.sheetQuick = !!form.sheetResize || !!form.zoomTimer;
            Pdf.sheetWait = form.scrolling();
            Plane.defer = (key, request) => form.planeDefer(key, request);
            try {
                for (let i = 0; i < form.document.regions.length; i++) {
                    const region = form.document.regions[i];
                    const geometry = Document.geometryOf(region);
                    if (!geometry || region.type === "pagebreak" ||
                        geometry.page !== page)
                        continue;
                    if (form.sheetEdit && form.sheetEdit.index === i)
                        continue;
                    if (form.findHit && form.findHit.index === i &&
                        region.type === "text") {
                        const layout = Pdf.textLayout(region, geometry.width,
                                                      form.document.textStyles);
                        const boxes = Pdf.textSelection(layout, form.findHit.start,
                                                        form.findHit.end);
                        p.Color = "rgba(255, 214, 0, 0.40)";
                        for (let b = 0; b < boxes.length; b++) {
                            p.Rectangle(geometry.x + boxes[b].x,
                                        geometry.y + boxes[b].y,
                                        Math.max(1, boxes[b].width),
                                        boxes[b].height);
                            p.Fill();
                        }
                    }
                    Pdf.draw(p, region, geometry.y, geometry.width, form.engine,
                             geometry.x, form.document.mathStyles,
                             form.document.textStyles);
                }
            } finally {
                Pdf.sheetPixels = 0;
                Pdf.sheetQuick = false;
                Pdf.sheetWait = false;
                Plane.defer = null;
            }

            if (form.sheetCrop && form.sheetCrop.page === page) {
                const box = form.sheetCrop.box;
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

            p.Pop();
        }

        const selectedIndices = form.selectedIndices();
        for (const index of selectedIndices) {
            const region = form.document.regions[index];
            if (!region || region.type === "pagebreak")
                continue;
            if (form.sheetEdit && form.sheetEdit.index === index)
                continue;
            const rect = form.sheetRect(index);
            if (!rect)
                continue;
            const box = form.selectionBox(rect);
            p.Color = "#3584e4";
            p.LineWidth = box.lineWidth;
            p.Rectangle(box.x, box.y, box.width, box.height);
            p.Stroke();
            if (index !== form.pageSelection || !form.sheetResizable(region))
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

        if (form.sheetInsert && !form.sheetEdit) {
            const point = form.sheetInsert;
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

        p.Font = "Cantarell 8";
        p.Color = "#666666";
        const label = Math.round((form.pageZoom || 1) * 100) + "%";
        p.Text(label, width - p.TextWidth(label) - 8, 14);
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

    /* A plane plot the pass has not traced goes to a worker (`PlaneTask`)
     * and the sheet is drawn again when it answers.  An answer for an older
     * pass is dropped; one the worker could not give, a failed start or an
     * error leave the plot to the window, as the PDF always does. */
    static planeDefer(form, key, request) {
        /* while a worker evaluates, the definitions are its: the request
         * waits for the answer, which draws the sheet again */
        if (Engine.passing)
            return true;
        if (form.planePass !== Engine.pass) {
            form.planePass = Engine.pass;
            form.planeWindow.clear();
        }
        const text = JSON.stringify(key);
        if (form.planeWindow.has(text))
            return false;
        const running = form.planeJobs.get(text);
        if (running && running.pass === Engine.pass)
            return true;
        /* a trace for an earlier pass is of no use: typing would pile them up */
        if (running)
            running.task.Stop({ KillAfter: 0 });
        const pass = Engine.pass;
        const task = new PlaneTask();
        const job = { task: task, pass: pass };
        const finish = (layout) => {
            if (form.planeJobs.get(text) === job)
                form.planeJobs.delete(text);
            if (pass !== Engine.pass || form.closing)
                return;
            if (layout)
                Engine.keep(key, layout);
            else
                form.planeWindow.add(text);
            form.PageCanvas.Redraw();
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
            form.planeWindow.add(text);
            return false;
        }
        form.planeJobs.set(text, job);
        return true;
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
        if (form.document && form.pageAtTop() !== form.pagesAt)
            form.updateStatus();
        /* what this scroll left waiting is made once it stops */
        form.warmSheet(350);
        if (!form.document || !form.PageSurface.Visible || !form.sheetDrawn)
            return;
        const shown = form.sheetShown();
        if (shown.first < form.sheetDrawn.first ||
            shown.last > form.sheetDrawn.last)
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
        if (!form.document)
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
        for (let i = form.document.regions.length - 1; i >= 0; i--) {
            const region = form.document.regions[i];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak" ||
                geometry.page !== page)
                continue;
            const rect = form.regionRect(i);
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
}
