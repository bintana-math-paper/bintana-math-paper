/*
 * SheetGeometry -- the sheet's page layout, zoom and scroll geometry,
 * region rectangles and hit testing, handles, crops and nudging.  Each
 * function takes the window as `form`; the window keeps methods of the same
 * names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetGeometry {

    static sheetPages(form) {
        return Document.pageCount(form.file.document);
    }

    static pageSize(form) {
        return Document.pageOf(form.file.document);
    }

    static pageMargins(form) {
        return Document.marginsOf(form.file.document);
    }

    static updatePageInfo(form) {
        if (!form.file.document)
            return;
        const document = form.file.document;
        form.MnuViewGrid.Value = Document.gridOf(document).show;
        form.MnuViewMargins.Value = Document.marginGuidesOf(document);
        if (form.MnuViewGuidesShow)
            form.MnuViewGuidesShow.Value =
                Document.guidesVisibleOf(document);
        if (form.MnuViewBaseline)
            form.MnuViewBaseline.Value =
                Document.baselineGridOf(document).show;
        const snap = Document.snapOf(document);
        if (form.MnuViewSnapMargins)
            form.MnuViewSnapMargins.Value = snap.margins;
        if (form.MnuViewSnapObjects)
            form.MnuViewSnapObjects.Value = snap.objects;
        if (form.MnuViewSnapGrid)
            form.MnuViewSnapGrid.Value = snap.grid;
        if (form.MnuViewSnapGuides)
            form.MnuViewSnapGuides.Value = snap.guides;
    }

    /* Screen pixels per page point: the page is in points and is shown at
     * its physical size on a 96 dpi screen at 100 %, so a face looks the
     * size it prints. */
    static sheetZoom(form) {
        return (form.pageState.zoom || 1) * Document.CanvasUnits;
    }

    static sheetSize(form) {
        const page = form.pageSize();
        return { width: page.width, height: page.height, gap: 24, pad: 24 };
    }

    /* What the sheet's canvas was really given.  `Width` is the minimum the
     * Scroller is handed (the sheet's own); the fixed surface is centred in
     * the view at that width, and the drawing and every hit test work in the
     * canvas's own coordinates.  `Bounds()` answers the allocation once it
     * has been laid out. */
    static canvasWidth(form) {
        const bounds = form.PageCanvas.Bounds();
        return bounds && bounds.Width > 0 ? bounds.Width : form.PageCanvas.Width;
    }

    static sheetX0(form) {
        const size = form.sheetSize();
        const zoom = form.sheetZoom();
        return Math.max(size.pad,
                        (form.canvasWidth() - size.width * zoom) / 2);
    }

    static sheetPageY(form, page) {
        const size = form.sheetSize();
        const zoom = form.sheetZoom();
        return size.pad + (page - 1) * (size.height * zoom + size.gap);
    }

    /* A formula is as wide and as tall as its ink, not as wide as the page:
     * its selectable rectangle follows the source and the result, drawn
     * beside the `=` or, for an error, under it.  The page's own drawing
     * records the box it drew with (`region.inkBox`, in page points, from
     * Pdf.mathInk), so the box, the drawing and the hit area are one shape;
     * before the first paint, Pdf.mathInkSize estimates it.  Three points of
     * air, and no more: a formula is boxed as it is set. */
    /* A table's width is the width it is drawn: its columns, narrowed to
     * the room to the right margin when they do not fit.  Kept in the
     * region, so a move, a snap and the status all see the table. */
    static fitTable(form, region) {
        const geometry = Document.geometryOf(region);
        if (!geometry || region.type !== "table")
            return;
        const page = form.pageSize(), margins = form.pageMargins();
        const room = Math.max(60, page.width - margins.right - geometry.x,
                              Math.min(geometry.width, page.width - geometry.x));
        try {
            region.width = Math.max(24, Tabular.width(region, room, form.file.document.textStyles));
        } catch (error) {
            /* a width it cannot measure stays as it was */
        }
    }

    /* The cell of a table under a point of its page, `{ row, column }`. */
    static tableCellAt(form, region, point) {
        const geometry = Document.geometryOf(region);
        if (!geometry || !point || point.page !== geometry.page)
            return null;
        const layout = Tabular.layout(null, geometry.width, region, form.file.document.textStyles, 1);
        return Tabular.cellAt(layout, point.x - geometry.x, point.y - geometry.y);
    }

    static regionContent(form, region) {
        /* a table is as wide as its columns, not the room it was given */
        if (region.type === "table") {
            const geometry = Document.geometryOf(region);
            if (!geometry)
                return null;
            try {
                return { width: Math.min(geometry.width,
                                         Tabular.width(region, geometry.width, form.file.document.textStyles)),
                         height: geometry.height };
            } catch (error) {
                return null;
            }
        }
        if (region.type !== "math")
            return null;
        try {
            const size = region.inkBox || Pdf.mathInkSize(
                Pdf.mathInk(region, form.file.document.mathStyles));
            if (!(size.width > 0))
                return null;
            return { width: size.width + 3, height: size.height + 3 };
        } catch (error) {
            return null;
        }
    }

    /* What a region being moved or resized is drawn to: the page, its
     * margins and first line, the other regions on the page as they are
     * shown, the squared paper when it is on, and six screen pixels of
     * reach at the present zoom. */
    /* A region's shown rectangle including how far its frame reaches past
     * the content box: the edge the sheet draws and snapping aims at. */
    static outerRect(form, index) {
        const rect = SheetGeometry.regionRect(form, index);
        if (!rect)
            return null;
        const out = Document.frameOutsets(form.file.document.regions[index]);
        return { page: rect.page, x: rect.x - out.left, y: rect.y - out.top,
                 width: rect.width + out.left + out.right,
                 height: rect.height + out.top + out.bottom };
    }

    static snapContext(form, index) {
        const region = form.file.document.regions[index];
        const page = Document.geometryOf(region).page;
        const others = [];
        for (let i = 0; i < form.file.document.regions.length; i++) {
            if (i === index || form.file.document.regions[i].type === "pagebreak")
                continue;
            const rect = SheetGeometry.outerRect(form, i);
            if (!rect)
                continue;
            if (rect.page === page)
                others.push(rect);
            else if (Document.repeatsOnPage(form.file.document.regions[i],
                                             page))
                others.push({ ...rect, page: page });
        }
        const grid = Document.gridOf(form.file.document);
        const baseline = Document.baselineGridOf(form.file.document);
        return {
            page: form.pageSize(),
            margins: form.pageMargins(),
            threshold: 6 / form.sheetZoom(),
            gap: 8,
            grid: grid.show ? Document.pointsFromMillimeters(grid.size) : 0,
            baseline: baseline.show ? baseline.step : 0,
            guides: Document.guidesVisibleOf(form.file.document)
                  ? Document.guidesOf(form.file.document) : [],
            snap: Document.snapOf(form.file.document),
            others: others
        };
    }

    /* The arrows move the selected region a point at a time, ten with
     * Shift; a run of presses is one undo step. */
    static nudgeSelected(form, dx, dy) {
        const indices = form.selectedIndices();
        if (!indices.length)
            return false;
        const page = form.pageSize();
        if (!form.nudging) {
            form.flushEdits();
            form.nudging = true;
        }
        let moved = 0;
        for (const index of indices) {
            const region = form.file.document.regions[index];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak" ||
                region.locked === true)
                continue;
            Document.moveRegion(region, geometry, dx, dy, page,
                                form.regionLeastWidth(region,
                                                      geometry.width));
            moved++;
        }
        if (!moved)
            return false;
        form.file.dirty = true;
        form.renderPageView();
        form.updateSelectionInfo();
        const primary = form.file.document.regions[form.pageSelection];
        form.Status.Text = moved > 1
            ? Locale.Text("{0} regions · {1}, {2}", moved,
                          Math.round(primary.x * 10) / 10,
                          Math.round(primary.y * 10) / 10)
            : Locale.Text("Region {0} · {1}, {2}", form.pageSelection + 1,
                          Math.round(primary.x * 10) / 10,
                          Math.round(primary.y * 10) / 10);
        if (form.nudgeTimer)
            form.nudgeTimer.Stop();
        form.nudgeTimer = Timer.After(700, () => {
            form.nudgeTimer = null;
            form.nudging = false;
            form.commit("Move a region");
        });
        return true;
    }

    /* Ctrl+arrows turn a selected 3D plot as dragging its preview does
     * (Left/Right about z, Up/Down its elevation), 5° at a time, 15° with
     * Shift; Ctrl+Home goes back to the automatic view.  While the keys
     * repeat the figure is drawn as a draft, straight to the sheet; a run
     * of presses is one undo step. */
    static turnSelected(form, drz, drx, automatic) {
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "plot3d" || !region.scene)
            return false;
        if (form.refuseLocked(region))
            return false;
        if (!form.turning) {
            form.flushEdits();
            form.turning = true;
        }
        if (automatic) {
            delete region.view;
        } else {
            const rotation = Plot3D.chooseView(region.scene, region);
            region.view = Document.plot3dView({ rotation: [rotation[0] + drx, rotation[1] + drz] });
        }
        region._plot3dTurning = !automatic;
        form.file.dirty = true;
        form.PageCanvas.Redraw();
        const shown = Plot3D.chooseView(region.scene, region);
        form.Status.Text = Locale.Text(
            "3D plot {0} · {1}", index + 1,
            region.view ? Locale.Text("view {0}°, {1}°", shown[0], shown[1])
                        : Locale.Text("automatic view"));
        if (form.turnTimer)
            form.turnTimer.Stop();
        form.turnTimer = Timer.After(automatic ? 1 : 500, () => {
            form.turnTimer = null;
            form.turning = false;
            region._plot3dTurning = false;
            form.PageCanvas.Redraw();
            form.commit("Turn a 3D plot");
        });
        return true;
    }

    /* The width a region cannot do without while it is moved: a formula's
     * drawn width, a paragraph's longest line; a plot or a table all of it. */
    static regionLeastWidth(form, region, width) {
        if (region.type === "math") {
            const content = form.regionContent(region);
            return content ? Math.min(width, Math.max(60, content.width)) : width;
        }
        if (region.type === "text") {
            try {
                return Math.min(width, Math.max(40,
                    Pdf.textNaturalWidth(region, form.file.document.textStyles,
                                         form.file.document.mathStyles) + 2));
            } catch (error) {
                return width;
            }
        }
        return width;
    }

    static regionRect(form, index) {
        const region = form.file.document.regions[index];
        const geometry = Document.geometryOf(region);
        if (!geometry)
            return null;
        let width = geometry.width;
        let height = geometry.height;
        const content = form.regionContent(region);
        if (content) {
            width = Math.max(60, content.width);
            height = Math.max(12, content.height);
        }
        return { page: geometry.page, x: geometry.x, y: geometry.y,
                 width: width, height: height };
    }

    /* The screen rectangle of one placed region. */
    static sheetRect(form, index) {
        const rect = form.regionRect(index);
        if (!rect)
            return null;
        const zoom = form.sheetZoom();
        return {
            x: form.sheetX0() + rect.x * zoom,
            y: form.sheetPageY(rect.page) + rect.y * zoom,
            width: rect.width * zoom,
            height: rect.height * zoom
        };
    }

    /* The screen rectangle a selected region is marked with: `sheetRect`
     * plus how far its frame reaches (padding and half its lines), the
     * edge snapping aims at.  The editing ring keeps the content box. */
    static shownRect(form, index) {
        const rect = SheetGeometry.sheetRect(form, index);
        if (!rect)
            return null;
        const out = Document.frameOutsets(form.file.document.regions[index]);
        const zoom = form.sheetZoom();
        return { x: rect.x - out.left * zoom, y: rect.y - out.top * zoom,
                 width: rect.width + (out.left + out.right) * zoom,
                 height: rect.height + (out.top + out.bottom) * zoom };
    }

    /* The box a selected region is drawn with -- two pixels out from its
     * rectangle, a 1.5px stroke -- and the four bands that fill the same
     * edge.  The page strokes the box under the region's editor; the editing
     * ring is above the editor, where the painter cannot draw, so it fills
     * those bands instead of stroking.  Both use this one definition. */
    static selectionBox(form, rect) {
        return { x: rect.x - 2, y: rect.y - 2,
                 width: rect.width + 4, height: rect.height + 4,
                 lineWidth: 1.5 };
    }

    static selectionBands(form, box) {
        const half = box.lineWidth / 2;
        const t = Math.ceil(box.lineWidth) + 1;
        const left = Math.floor(box.x - half);
        const top = Math.floor(box.y - half);
        const right = Math.ceil(box.x + box.width + half);
        const bottom = Math.ceil(box.y + box.height + half);
        return [
            { x: left, y: top, width: right - left, height: t },
            { x: left, y: bottom - t, width: right - left, height: t },
            { x: left, y: top + t, width: t, height: bottom - top - 2 * t },
            { x: right - t, y: top + t,
              width: t, height: bottom - top - 2 * t }
        ];
    }

    /* The custom guide under a sheet point, or -1: the nearest visible line
     * within six screen pixels of the pointer. */
    static guideAt(form, x, y) {
        if (!form || !form.file.document ||
            !Document.guidesVisibleOf(form.file.document))
            return -1;
        const point = SheetGeometry.sheetPoint(form, x, y);
        if (!point)
            return -1;
        const guides = Document.guidesOf(form.file.document);
        const tolerance = 6 / form.sheetZoom();
        let found = -1;
        let best = Infinity;
        for (let i = 0; i < guides.length; i++) {
            const guide = guides[i];
            const distance = guide.axis === "x"
                ? Math.abs(point.x - guide.at)
                : Math.abs(point.y - guide.at);
            if (distance <= tolerance && distance < best) {
                best = distance;
                found = i;
            }
        }
        return found;
    }

    static sheetPoint(form, x, y) {
        if (!form.file.document)
            return null;
        const size = form.sheetSize();
        const zoom = form.sheetZoom();
        const pages = form.sheetPages();
        const x0 = form.sheetX0();
        const page = Math.floor((y - size.pad) /
                                (size.height * zoom + size.gap)) + 1;
        if (page < 1 || page > pages)
            return null;
        const y0 = size.pad + (page - 1) * (size.height * zoom + size.gap);
        const px = (x - x0) / zoom, py = (y - y0) / zoom;
        if (px < 0 || px > size.width || py < 0 || py > size.height)
            return null;
        return { page: page, x: px, y: py };
    }

    static deleteSelected(form) {
        if (!form.canEdit()) return;
        const indices = form.selectedIndices();
        if (!indices.length)
            return;
        form.flushEdits();
        let removed = 0, protectedCount = 0;
        for (let k = indices.length - 1; k >= 0; k--) {
            const index = indices[k];
            const region = form.file.document.regions[index];
            if (!region)
                continue;
            if (region.locked === true) {
                protectedCount++;
                continue;
            }
            if (region.type === "text" && region.style === "title")
                form.file.document.title = "";
            if (typeof TextFlow !== "undefined")
                TextFlow.detach(form.file.document, index);
            form.file.document.regions.splice(index, 1);
            removed++;
        }
        if (!removed) {
            if (protectedCount)
                form.Status.Text = protectedCount === 1
                    ? Locale.Text("This region is protected; unprotect it before deleting")
                    : Locale.Text("These regions are protected; unprotect them before deleting");
            return;
        }
        if (protectedCount)
            form.Status.Text = Locale.Plural(
                "{0} protected region left",
                "{0} protected regions left", protectedCount);
        form.pageSelection = -1;
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit(removed === 1 ? "Remove a region" : "Remove regions");
        if (!protectedCount)
            form.Status.Text = removed === 1
                ? Locale.Text("Removed a region")
                : Locale.Text("Removed {0} regions", removed);
    }

    static sheetResizable(form, region) {
        /* Only the two whose drawing follows their rectangle; the block
         * types keep their own chart size until they get a settings card. */
        return region && region.locked !== true &&
               (region.type === "plot" || region.type === "text" ||
                region.type === "image" || region.type === "plot3d" ||
                region.type === "separator" || region.type === "control" ||
                region.type === "table");
    }

    /* Whether a text frame keeps a height the person resizes: a fixed-height
     * frame or one before the last of a linked story.  The last auto-height
     * frame (and standalone prose) only follows its wrapped text instead. */
    static fixedTextHeight(form, index) {
        const region = form.file.document.regions[index];
        if (!region || region.type !== "text")
            return false;
        return region.heightMode === "fixed" ||
               !!(region._flow && !region._flow.last) ||
               (typeof TextFlow !== "undefined" &&
                TextFlow.nextIndex(form.file.document, index) >= 0);
    }

    /* The resize grips of the selected region, in sheet pixels.  All
     * resizable regions get the eight around their box; auto-height text
     * leaves out the top and bottom middle grips, since its height follows
     * the wrapped text.  Corners come first so a small region still answers
     * its corner rather than the nearby edge midpoint. */
    static sheetHandlePoints(form, index) {
        const region = form.file.document.regions[index];
        if (!region || !SheetGeometry.sheetResizable(form, region))
            return [];
        const rect = SheetGeometry.shownRect(form, index);
        if (!rect)
            return [];
        const midX = rect.x + rect.width / 2;
        const midY = rect.y + rect.height / 2;
        const handles = [
            { name: "nw", x: rect.x, y: rect.y },
            { name: "ne", x: rect.x + rect.width, y: rect.y },
            { name: "se", x: rect.x + rect.width,
                          y: rect.y + rect.height },
            { name: "sw", x: rect.x, y: rect.y + rect.height },
            { name: "n",  x: midX,   y: rect.y },
            { name: "e",  x: rect.x + rect.width, y: midY },
            { name: "s",  x: midX,   y: rect.y + rect.height },
            { name: "w",  x: rect.x, y: midY }
        ];
        /* a table's height is its rows': its width alone changes */
        if (region.type === "table" || (region.type === "text" &&
            !SheetGeometry.fixedTextHeight(form, index)))
            return handles.filter((handle) =>
                handle.name !== "n" && handle.name !== "s");
        return handles;
    }

    static sheetHandleAt(form, x, y) {
        if (form.pageSelection < 0)
            return null;
        const handles = SheetGeometry.sheetHandlePoints(form,
                                                        form.pageSelection);
        const tolerance = 8;
        for (let i = 0; i < handles.length; i++)
            if (Math.abs(x - handles[i].x) <= tolerance &&
                Math.abs(y - handles[i].y) <= tolerance)
                return handles[i].name;
        return null;
    }

    static sheetHandle(form, x, y) {
        return form.sheetHandleAt(x, y) !== null;
    }

    static cropHandleAt(form, crop, x, y) {
        const box = crop.box;
        const tolerance = 8 / form.sheetZoom();
        const midX = (box.x0 + box.x1) / 2;
        const midY = (box.y0 + box.y1) / 2;
        const handles = [
            { name: "nw", x: box.x0, y: box.y0 },
            { name: "n",  x: midX,  y: box.y0 },
            { name: "ne", x: box.x1, y: box.y0 },
            { name: "e",  x: box.x1, y: midY },
            { name: "se", x: box.x1, y: box.y1 },
            { name: "s",  x: midX,  y: box.y1 },
            { name: "sw", x: box.x0, y: box.y1 },
            { name: "w",  x: box.x0, y: midY }
        ];
        for (let i = 0; i < handles.length; i++)
            if (Math.abs(x - handles[i].x) <= tolerance &&
                Math.abs(y - handles[i].y) <= tolerance)
                return handles[i].name;
        if (x > box.x0 + tolerance && x < box.x1 - tolerance &&
            y > box.y0 + tolerance && y < box.y1 - tolerance)
            return "move";
        return null;
    }

    static applyCrop(form) {
        if (!form.canEdit()) return;
        const crop = form.session.crop;
        if (!crop)
            return;
        const region = form.file.document.regions[crop.index];
        const geometry = region && Document.geometryOf(region);
        if (!geometry) {
            form.session.crop = null;
            form.PageCanvas.Redraw();
            return;
        }
        const box = crop.box;
        const left = Math.max(geometry.x, Math.min(box.x0, box.x1));
        const top = Math.max(geometry.y, Math.min(box.y0, box.y1));
        const right = Math.min(geometry.x + geometry.width,
                               Math.max(box.x0, box.x1));
        const bottom = Math.min(geometry.y + geometry.height,
                                Math.max(box.y0, box.y1));
        form.session.crop = null;
        if (right - left < 4 || bottom - top < 4) {
            form.PageCanvas.Redraw();
            form.updateStatus();
            return;
        }
        const current = Raster.crop(region);
        const x0 = (left - geometry.x) / geometry.width;
        const x1 = (right - geometry.x) / geometry.width;
        const y0 = (top - geometry.y) / geometry.height;
        const y1 = (bottom - geometry.y) / geometry.height;
        const next = {
            x: Math.floor(current.x + x0 * current.width),
            y: Math.floor(current.y + y0 * current.height),
            width: Math.max(1, Math.floor((x1 - x0) * current.width)),
            height: Math.max(1, Math.floor((y1 - y0) * current.height))
        };
        /* The box is the result: the picture keeps its place and scale and
         * the pixels outside the box are cut out of the file.  Keeping the
         * old width while the aspect changed the height would make a side
         * drag jump the image to a different size than the box drawn. */
        Raster.cutOut(region, next);
        const nextLeft = Math.round(left), nextRight = Math.round(right);
        const nextTop = Math.round(top), nextBottom = Math.round(bottom);
        region.x = nextLeft;
        region.y = nextTop;
        region.width = Math.max(20, nextRight - nextLeft);
        region.height = Math.max(20, nextBottom - nextTop);
        form.recalculate();
        form.file.dirty = true;
        form.commit("Crop image");
        form.Status.Text = Locale.Text("Image cropped");
        form.PageCanvas.Redraw();
    }
}
