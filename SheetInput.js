/*
 * SheetInput -- the sheet's pointer and keyboard handling: selecting and
 * dragging regions, resize and crop drags, turning a figure, editing in
 * place, committing text and formulas, and the shortcuts of the sheet.
 * Each function takes the window as `form`; the window keeps methods of the
 * same names.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetInput {

    static PageCanvas_MouseDown(form, x, y, button, ctrl, shift) {
        form.findState.hit = null;
        form.PageCanvas.SetFocus();
        if (form.session.edit && !form.finishSheetEdit())
            return;

        /* Remember where the pointer clicked on the sheet: a paste lands
         * there even when the click opened a menu instead of the crosshair. */
        const clicked = form.sheetPoint(x, y);
        if (clicked && (button === 1 || button === 3))
            form.session.pointer = { page: clicked.page, x: clicked.x,
                                     y: clicked.y };

        if (form.session.crop) {
            if (button === 3) {
                form.session.crop = null;
                form.PageCanvas.Redraw();
                return;
            }
            if (button === 1) {
                const crop = form.session.crop;
                const region = form.file.document.regions[crop.index];
                const geometry = region && Document.geometryOf(region);
                const point = geometry ? form.sheetPoint(x, y) : null;
                /* A handle sits on the image border, so the press can land
                 * a pixel or two outside the geometry; accept that margin,
                 * or the cropped-out ones would be impossible to grab. */
                const margin = 12 / form.sheetZoom();
                if (!point || point.page !== geometry.page ||
                    point.x < geometry.x - margin ||
                    point.x > geometry.x + geometry.width + margin ||
                    point.y < geometry.y - margin ||
                    point.y > geometry.y + geometry.height + margin)
                    return;
                const handle = form.cropHandleAt(crop, point.x, point.y);
                if (handle) {
                    crop.drag = handle;
                    crop.start = { x: point.x, y: point.y };
                    crop.origin = { x0: crop.box.x0, y0: crop.box.y0,
                                    x1: crop.box.x1, y1: crop.box.y1 };
                } else {
                    crop.drag = "new";
                    crop.start = { x: point.x, y: point.y };
                    crop.box = { x0: point.x, y0: point.y,
                                 x1: point.x, y1: point.y };
                }
                return;
            }
        }

        if (button === 1 && ctrl) {
            const target = form.linkAtSheetPoint(x, y);
            if (target !== null) {
                form.followLink(target);
                return;
            }
        }

        if (button === 3) {
            form.session.insert = null;
            const hit = form.pageHit(x, y);
            /* the table menu's commands act on the cell clicked */
            const table = hit ? form.file.document.regions[hit.index] : null;
            form.session.tableCell = table && table.type === "table" && clicked
                ? { index: hit.index, cell: SheetGeometry.tableCellAt(form, table, clicked) } : null;
            if (hit && form.selected && form.selected.contains(hit.index)) {
                form.selected.primary = hit.index;
            } else {
                form.pageSelection = hit ? hit.index : -1;
            }
            form.updateSelectionInfo();
            form.renderPageView();
            form.buildPageMenu();
            return;
        }

        if (form.file.readOnly && button !== 3) {
            const hit = form.pageHit(x, y);
            if (hit) {
                form.pageSelection = hit.index;
                form.updateSelectionInfo();
                form.PageCanvas.Redraw();
            }
            form.Status.Text = Locale.Text("This example is read-only; use Edit a copy to change it");
            return;
        }

        const handle = form.sheetHandleAt(x, y);
        if (handle) {
            const region = form.file.document.regions[form.pageSelection];
            const geometry = Document.geometryOf(region);
            form.flushEdits();
            form.session.resize = {
                index: form.pageSelection,
                handle: handle,
                page: geometry.page,
                x: geometry.x,
                y: geometry.y,
                width: geometry.width,
                height: geometry.height,
                startX: x,
                startY: y
            };
            return;
        }

        if (button === 1) {
            const control = PaperControls.at(form, x, y);
            if (control) {
                form.pageSelection = control.index;
                form.updateSelectionInfo();
                PaperControls.press(form, control, x, y);
                form.PageCanvas.Redraw();
                return;
            }
        }

        const hit = form.pageHit(x, y);
        if (shift && hit) {
            form.session.insert = null;
            form.extendGroupSelection(hit.index);
            form.updateSelectionInfo();
            form.PageCanvas.Redraw();
            return;
        }
        if (!hit) {
            form.pageSelection = -1;
            form.session.insert = form.sheetPoint(x, y);
            form.updateSelectionInfo();
            form.PageCanvas.Redraw();
            return;
        }
        form.session.insert = null;
        /* A press on one of several selected regions keeps the set, so the
         * drag moves them together; a group selects all its members; any
         * other press selects one. */
        const members = form.groupIndices(hit.index);
        if (members.length > 1) {
            form.selected.set(members, hit.index);
        } else if (!(form.selected && form.selected.regions.length > 1 &&
                     form.selected.contains(hit.index))) {
            form.pageSelection = hit.index;
        } else {
            form.selected.primary = hit.index;
        }
        form.updateSelectionInfo();
        form.PageCanvas.Redraw();
        /* what was selected, and what is wrong with it: an error or a
         * warning is otherwise only drawn in red or amber */
        const picked = form.file.document.regions[hit.index];
        const problem = form.regionError(picked) || form.regionWarning(picked);
        const separator = picked && picked.type === "separator";
        const pagebreak = picked && picked.type === "pagebreak";
        const settings = picked && picked.type !== "math" &&
                         picked.type !== "text" && picked.type !== "pagebreak" &&
                         !separator;
        const pickedTag = Document.tagValue(picked && picked.tag);
        const pickedRepeat = Document.repeatsOnFollowingPages(picked)
            ? (Document.repeatUntilPageOf(picked) > 0
               ? Locale.Text(" · repeats through page {0}",
                             Document.repeatUntilPageOf(picked))
               : Locale.Text(" · repeats on following pages"))
            : "";
        const suffix = picked && picked.locked === true
            ? Locale.Text(" · protected")
            : problem ? " · " + problem
              : separator ? ""
              : pagebreak ? Locale.Text(" · Delete removes the empty page")
              : settings ? Locale.Text(" · double-click for settings")
              : Locale.Text(" · double-click to edit");
        form.Status.Text = Locale.Text("{0} · page {1}{2}{3}{4}",
                                       form.regionLabel(picked),
                                       hit.geometry.page,
                                       pickedTag ? " · #" + pickedTag : "",
                                       pickedRepeat, suffix);
        if (picked && (picked.locked === true || pagebreak))
            return;

        if (hit.geometry && form.file.document.regions[hit.index].type === "plot") {
            const rect = form.sheetRect(hit.index);
            if (rect && y > rect.y + rect.height - 30) {
                form.openRegionSettings(hit.index);
                return;
            }
            if (rect && x < rect.x + 64) {
                form.openRegionSettings(hit.index);
                return;
            }
        }

        if (ctrl && !shift && hit.geometry &&
            form.file.document.regions[hit.index].type === "plot3d" &&
            form.file.document.regions[hit.index].scene) {
            form.pageSelection = hit.index;
            form.updateSelectionInfo();
            form.plot3dDrag = {
                index: hit.index, startX: x, startY: y,
                rotation: Plot3D.chooseView(
                              form.file.document.regions[hit.index].scene,
                              form.file.document.regions[hit.index]),
                moved: false
            };
            form.PageCanvas.Redraw();
            return;
        }

        form.flushEdits();
        const group = [];
        for (const index of form.selectedIndices()) {
            const region = form.file.document.regions[index];
            const geometry = Document.geometryOf(region);
            if (!geometry || region.type === "pagebreak" ||
                region.locked === true)
                continue;
            group.push({ index: index, x: geometry.x, y: geometry.y,
                         width: geometry.width,
                         least: form.regionLeastWidth(region,
                                                      geometry.width) });
        }
        form.session.drag = {
            index: hit.index,
            group: group,
            startX: x,
            startY: y,
            x: hit.geometry.x,
            y: hit.geometry.y,
            width: hit.geometry.width,
            height: hit.geometry.height,
            page: hit.geometry.page,
            least: form.regionLeastWidth(form.file.document.regions[hit.index],
                                         hit.geometry.width),
            moved: false
        };
    }

    static PageCanvas_DblClick(form, x, y, button, ctrl, shift) {
        /* The second press of the double click started a move of the region
         * under the pointer; the modal editor or settings dialog takes the
         * release, so without this the region would keep following the
         * pointer after the dialog closes. */
        form.session.drag = null;
        form.session.resize = null;
        if (form.snapGuides) {
            form.snapGuides = null;
            form.PageCanvas.Redraw();
        }
        if (form.session.crop) {
            form.applyCrop();
            return;
        }
        if (form.file.readOnly) {
            form.Status.Text = Locale.Text("This example is read-only; use Edit a copy to change it");
            return;
        }
        const hit = form.pageHit(x, y);
        if (!hit) {
            const guide = form.guideAt(x, y);
            if (guide >= 0) {
                form.session.insert = null;
                form.openGuideDialog(guide);
                form.PageCanvas.Redraw();
            }
            return;
        }
        const region = form.file.document.regions[hit.index];
        if (region.locked === true) {
            form.pageSelection = hit.index;
            form.updateSelectionInfo();
            form.PageCanvas.Redraw();
            form.refuseLocked(region);
            return;
        }
        if (region.type === "separator" || region.type === "pagebreak")
            return;
        if (region.type === "math" || region.type === "text" || region.type === "table") {
            form.startSheetEdit(hit.index, false, form.sheetPoint(x, y));
        } else {
            form.pageSelection = hit.index;
            form.updateSelectionInfo();
            form.PageCanvas.Redraw();
            form.openRegionSettings(hit.index);
        }
    }

    /* Entering the sheet is also a move: the pointer is already over a link
     * or an editable region before the first motion arrives. */
    static PageCanvas_MouseEnter(form, x, y) {
        form.updateSheetCursor(x, y);
    }

    static PageCanvas_MouseMove(form, x, y, button, ctrl, shift) {
        if (form.session.control) {
            PaperControls.drag(form, x, y);
            return;
        }
        if (!form.session.crop && !form.session.drag && !form.session.resize)
            form.updateSheetCursor(x, y);
        if (form.session.crop && form.session.crop.drag) {
            const crop = form.session.crop;
            const region = form.file.document.regions[crop.index];
            const geometry = region && Document.geometryOf(region);
            const point = geometry ? form.sheetPoint(x, y) : null;
            if (!point || point.page !== geometry.page)
                return;
            const px = Math.max(geometry.x,
                                Math.min(geometry.x + geometry.width, point.x));
            const py = Math.max(geometry.y,
                                Math.min(geometry.y + geometry.height, point.y));
            const startPoint = crop.start;
            const origin = crop.origin;
            const min = 8;
            /* The crop box is drawn like a resize: its edges meet the
             * guides and the other regions (Ctrl turns that off), and it
             * keeps the proportions it started with unless Shift is held. */
            const snapping = !ctrl;
            const guides = [];
            if (snapping && !crop.snap)
                crop.snap = form.snapContext(crop.index);
            form.snapGuides = null;
            const meet = (side, value) => {
                if (!snapping)
                    return value;
                const snap = Document.snapEdge(side, value, crop.snap);
                if (snap.guide === null)
                    return value;
                guides.push({ axis: side === "left" || side === "right" ? "x" : "y",
                              at: snap.guide });
                return snap.at;
            };
            if (crop.drag === "move") {
                let dx = px - startPoint.x;
                let dy = py - startPoint.y;
                if (shift) {
                    if (Math.abs(dx) >= Math.abs(dy))
                        dy = 0;
                    else
                        dx = 0;
                }
                const width = origin.x1 - origin.x0;
                const height = origin.y1 - origin.y0;
                let x0 = origin.x0 + dx, y0 = origin.y0 + dy;
                if (snapping) {
                    const snap = Document.snapMove(
                        { x: x0, y: y0, width: width, height: height },
                        crop.snap);
                    x0 = snap.x;
                    y0 = snap.y;
                    for (const guide of snap.guides)
                        guides.push(guide);
                }
                x0 = Math.max(geometry.x,
                              Math.min(geometry.x + geometry.width - width, x0));
                y0 = Math.max(geometry.y,
                              Math.min(geometry.y + geometry.height - height, y0));
                crop.box = { x0: x0, y0: y0,
                             x1: x0 + width, y1: y0 + height };
            } else {
                const fresh = crop.drag === "new";
                const from = fresh
                    ? { x0: startPoint.x, y0: startPoint.y,
                        x1: startPoint.x, y1: startPoint.y } : origin;
                const name = fresh
                    ? (py >= startPoint.y ? "s" : "n") +
                      (px >= startPoint.x ? "e" : "w")
                    : crop.drag;
                const hasW = name.indexOf("w") >= 0, hasE = name.indexOf("e") >= 0;
                const hasN = name.indexOf("n") >= 0, hasS = name.indexOf("s") >= 0;
                const least = fresh ? 0 : min;
                const box = { x0: from.x0, y0: from.y0, x1: from.x1, y1: from.y1 };
                const right = geometry.x + geometry.width;
                const bottom = geometry.y + geometry.height;
                if (hasW)
                    box.x0 = Math.max(geometry.x, Math.min(meet("left", px), box.x1 - least));
                if (hasE)
                    box.x1 = Math.min(right, Math.max(meet("right", px), box.x0 + least));
                if (hasN)
                    box.y0 = Math.max(geometry.y, Math.min(meet("top", py), box.y1 - least));
                if (hasS)
                    box.y1 = Math.min(bottom, Math.max(meet("bottom", py), box.y0 + least));
                const ratio = fresh ? geometry.width / geometry.height
                                    : (from.x1 - from.x0) / (from.y1 - from.y0);
                if (!shift && ratio > 0 && ratio < Infinity &&
                    box.x1 - box.x0 + box.y1 - box.y0 > 0) {
                    const vertical = name === "n" || name === "s";
                    const sideways = name === "e" || name === "w";
                    let w = vertical ? (box.y1 - box.y0) * ratio
                          : sideways ? box.x1 - box.x0
                          : Math.max(box.x1 - box.x0, (box.y1 - box.y0) * ratio);
                    const ax = hasW ? from.x1 : from.x0;
                    const ay = hasN ? from.y1 : from.y0;
                    const roomX = hasW ? ax - geometry.x : right - ax;
                    const roomY = hasN ? ay - geometry.y : bottom - ay;
                    w = Math.min(w, roomX, roomY * ratio);
                    w = Math.max(w, least, least * ratio);
                    const h = w / ratio;
                    box.x0 = hasW ? ax - w : ax;
                    box.x1 = hasW ? ax : ax + w;
                    box.y0 = hasN ? ay - h : ay;
                    box.y1 = hasN ? ay : ay + h;
                }
                crop.box = box;
            }
            if (guides.length)
                form.snapGuides = { page: geometry.page, guides: guides };
            form.PageCanvas.Redraw();
            form.Status.Text = Locale.Text(
                "Crop {0} × {1}",
                Math.round(crop.box.x1 - crop.box.x0),
                Math.round(crop.box.y1 - crop.box.y0));
            return;
        }

        if (form.plot3dDrag) {
            const drag = form.plot3dDrag;
            const dx = x - drag.startX, dy = y - drag.startY;
            if (Math.abs(dx) + Math.abs(dy) > 2)
                drag.moved = true;
            if (drag.moved) {
                const region = form.file.document.regions[drag.index];
                if (region && region.scene) {
                    region.view = Document.plot3dView({
                        rotation: [drag.rotation[0] + dy * 0.5,
                                   drag.rotation[1] + dx * 0.5]
                    });
                    region._plot3dTurning = true;
                    form.pageSelection = drag.index;
                    form.PageCanvas.Redraw();
                    const shown = Plot3D.chooseView(region.scene, region);
                    form.Status.Text = Locale.Text(
                        "3D plot {0} · view {1}°, {2}°",
                        drag.index + 1, shown[0], shown[1]);
                }
            }
            return;
        }

        if (form.session.drag) {
            const drag = form.session.drag;
            if (!drag.moved && Math.abs(x - drag.startX) < 4 &&
                Math.abs(y - drag.startY) < 4)
                return;
            const zoom = form.sheetZoom();
            let dx = (x - drag.startX) / zoom;
            let dy = (y - drag.startY) / zoom;
            /* Shift keeps the move on one axis, the one dragged farthest */
            if (shift) {
                if (Math.abs(dx) >= Math.abs(dy))
                    dy = 0;
                else
                    dx = 0;
            }
            const page = form.pageSize();
            let stepX = dx, stepY = dy;
            /* Edges draw to the margins and to the other regions; Ctrl
             * moves freely.  A group snaps by its primary region and every
             * member takes the same step. */
            form.snapGuides = null;
            if (!ctrl) {
                /* Snap by the frame's visible outer edges: its padding and
                 * half border width stick out past the content box. */
                const out = Document.frameOutsets(
                    form.file.document.regions[drag.index]);
                const snap = Document.snapMove(
                    { x: drag.x + dx - out.left,
                      y: drag.y + dy - out.top,
                      width: drag.width + out.left + out.right,
                      height: drag.height + out.top + out.bottom },
                    drag.snap || (drag.snap = form.snapContext(drag.index)));
                stepX = snap.x + out.left - drag.x;
                stepY = snap.y + out.top - drag.y;
                form.snapGuides = { page: drag.page,
                                    guides: snap.guides };
            }
            const items = drag.group && drag.group.length ? drag.group
                        : [{ index: drag.index, x: drag.x, y: drag.y,
                             least: drag.least }];
            for (const item of items) {
                const region = form.file.document.regions[item.index];
                if (!region || region.type === "pagebreak")
                    continue;
                const width = region.width;
                Document.moveRegion(region,
                                    { x: item.x, y: item.y,
                                      width: item.width },
                                    stepX, stepY, page, item.least);
                /* A paragraph given a narrower width re-measures its
                 * height. */
                if (region.type === "text" && region.width !== width)
                    form.fitSheetGeometry();
            }
            drag.moved = true;
            form.renderPageView();
            const primary = form.file.document.regions[drag.index];
            form.Status.Text = items.length > 1
                ? Locale.Text("{0} regions · {1}, {2}", items.length,
                              Math.round(primary.x), Math.round(primary.y))
                : Locale.Text("Region {0} · {1}, {2}", drag.index + 1,
                              Math.round(primary.x), Math.round(primary.y));
            return;
        }
        if (!form.session.resize)
            return;
        const resize = form.session.resize;
        const region = form.file.document.regions[resize.index];
        const zoom = form.sheetZoom();
        const dx = (x - resize.startX) / zoom;
        const dy = (y - resize.startY) / zoom;
        const handle = resize.handle || "se";
        let left = resize.x, top = resize.y;
        let right = resize.x + resize.width;
        let bottom = resize.y + resize.height;
        /* A separator is a rule with air around it, so it can be made much
         * shorter than a plot or a frame; its default height is 30 points. */
        const minHeight = region.type === "separator" ? 8
                        : region.type === "control" ? 32 : 60;
        form.snapGuides = null;
        if (handle.indexOf("w") >= 0)
            left = Math.min(right - 80, resize.x + dx);
        if (handle.indexOf("e") >= 0)
            right = Math.max(left + 80, resize.x + resize.width + dx);
        if (handle.indexOf("n") >= 0)
            top = Math.min(bottom - minHeight, resize.y + dy);
        if (handle.indexOf("s") >= 0)
            bottom = Math.max(top + minHeight, resize.y + resize.height + dy);
        /* A linked text frame before the last has a fixed box the person
         * resizes to choose how many lines it takes, and a fixed-height
         * standalone does too; the last auto-height frame follows its text,
         * so only its width changes. */
        const resizeHeight = region.type === "table" ? false
            : region.type !== "text" || SheetGeometry.fixedTextHeight(form, resize.index);
        /* a table's columns, measured once, are what its width scales */
        if (region.type === "table" && !resize.columns) {
            const layout = Tabular.layout(null, 100000, region, form.file.document.textStyles, 1);
            resize.columns = layout.widths.slice();
            resize.given = Array.isArray(region.columns) ? region.columns.map((c) => ({ ...c })) : [];
        }
        let snappedX = false, snappedY = false;
        if (!ctrl) {
            if (!resize.snap)
                resize.snap = form.snapContext(resize.index);
            const out = Document.frameOutsets(region);
            const guides = [];
            if (handle.indexOf("e") >= 0) {
                const snap = Document.snapEdge("right", right + out.right,
                                               resize.snap);
                if (snap.guide !== null) {
                    right = Math.max(left + 80, snap.at - out.right);
                    snappedX = true;
                    guides.push({ axis: "x", at: snap.guide });
                }
            }
            if (handle.indexOf("w") >= 0) {
                const snap = Document.snapEdge("left", left - out.left,
                                               resize.snap);
                if (snap.guide !== null) {
                    left = Math.min(right - 80, snap.at + out.left);
                    snappedX = true;
                    guides.push({ axis: "x", at: snap.guide });
                }
            }
            if (resizeHeight && handle.indexOf("n") >= 0) {
                const snap = Document.snapEdge("top", top - out.top,
                                               resize.snap);
                if (snap.guide !== null) {
                    top = Math.min(bottom - minHeight, snap.at + out.top);
                    snappedY = true;
                    guides.push({ axis: "y", at: snap.guide });
                }
            }
            if (resizeHeight && handle.indexOf("s") >= 0) {
                const snap = Document.snapEdge("bottom", bottom + out.bottom,
                                               resize.snap);
                if (snap.guide !== null) {
                    bottom = Math.max(top + minHeight, snap.at - out.bottom);
                    snappedY = true;
                    guides.push({ axis: "y", at: snap.guide });
                }
            }
            if (guides.length)
                form.snapGuides = { page: resize.page, guides: guides };
        }
        /* An image, a plot and a 3D plot keep their proportions, and Shift
         * frees them.  The
         * width the pointer chose (the height, for a top or bottom grip, or
         * when only the height met a guide) sets the other side, from the
         * corner or edge opposite the grip; the page and the smallest box
         * bound it. */
        const keeps = !shift && (region.type === "image" ||
            region.type === "plot" || region.type === "plot3d");
        if (keeps && resize.height > 0) {
            const ratio = resize.width / resize.height;
            const pageBox = form.pageSize();
            const vertical = handle === "n" || handle === "s" ||
                             (snappedY && !snappedX);
            let w = vertical ? (bottom - top) * ratio : right - left;
            const roomX = handle.indexOf("w") >= 0 ? right : pageBox.width - left;
            const roomY = handle.indexOf("n") >= 0 ? bottom : pageBox.height - top;
            w = Math.min(w, roomX, roomY * ratio);
            w = Math.max(w, 80, minHeight * ratio);
            const h = w / ratio;
            if (handle.indexOf("w") >= 0)
                left = right - w;
            else
                right = left + w;
            if (handle.indexOf("n") >= 0)
                top = bottom - h;
            else
                bottom = top + h;
        }
        /* A resize keeps the box on its page: the left/top never goes above
         * zero and the right/bottom never past the sheet, whatever snap
         * setting or pointer position pulled the other edge. */
        const pageSize = form.pageSize();
        left = Math.max(0, left);
        right = Math.min(pageSize.width, right);
        if (handle.indexOf("w") >= 0 && right - left < 80)
            left = Math.max(0, right - 80);
        if (handle.indexOf("e") >= 0 && right - left < 80)
            right = Math.min(pageSize.width, left + 80);
        if (resizeHeight) {
            top = Math.max(0, top);
            bottom = Math.min(pageSize.height, bottom);
            if (handle.indexOf("n") >= 0 && bottom - top < minHeight)
                top = Math.max(0, bottom - minHeight);
            if (handle.indexOf("s") >= 0 && bottom - top < minHeight)
                bottom = Math.min(pageSize.height, top + minHeight);
        }
        const nextLeft = Math.round(left), nextRight = Math.round(right);
        const nextTop = Math.round(top), nextBottom = Math.round(bottom);
        region.x = nextLeft;
        region.width = Math.max(1, nextRight - nextLeft);
        if (region.type === "table" && resize.columns) {
            const total = resize.columns.reduce((s, w) => s + w, 0);
            const scale = (region.width - 1) / total;
            region.columns = resize.columns.map((w, c) =>
                ({ ...(resize.given[c] || {}), width: Math.max(12, Math.round(w * scale)) }));
            SheetGeometry.fitTable(form, region);
            region.height = Tabular.height(region, region.width, form.file.document.textStyles);
        }
        if (resizeHeight) {
            region.y = nextTop;
            region.height = Math.max(1, nextBottom - nextTop);
        }
        form.renderPageView();
        form.Status.Text = Locale.Text("Region {0} · {1} × {2}",
                                       resize.index + 1, region.width,
                                       region.height);
    }

    /* The regions edited in place take an I-beam pointer; the rest of the
     * sheet keeps the arrow. */
    static updateSheetCursor(form, x, y) {
        if (!form.file.document)
            return;
        const target = form.linkAtSheetPoint(x, y);
        const hit = form.pageHit(x, y);
        const region = hit ? form.file.document.regions[hit.index] : null;
        const editable = !form.file.readOnly && region &&
                         (region.type === "text" || region.type === "math");
        const control = !form.file.readOnly && region &&
                        region.type === "control" && PaperControls.at(form, x, y);
        const want = target ? "Hand" : control ? "Hand"
                   : editable ? "Text" : "Arrow";
        if (form.PageCanvas.Cursor !== want)
            form.PageCanvas.Cursor = want;
        if (target !== form.hoverTarget) {
            form.hoverTarget = target;
            if (target)
                form.Status.Text = form.linkHint(target);
            else
                form.updateStatus();
        }
    }

    /* What the status bar says while the pointer is over a link. */
    static linkHint(form, target) {
        const text = String(target || "");
        if (text[0] === "#")
            return Locale.Text("Ctrl+click to go to {0}", text);
        return Locale.Text("Ctrl+click to open {0}", text);
    }

    /* A press that never reached its MouseUp (a second finger, a drag that
     * left the widget) must not leave a draft inside a 3D plot. */
    static PageCanvas_MouseCancel(form, x, y) {
        if (form.session.control) {
            PaperControls.cancel(form);
            return;
        }
        if (!form.plot3dDrag)
            return;
        const region = form.file.document.regions[form.plot3dDrag.index];
        if (region)
            region._plot3dTurning = false;
        form.plot3dDrag = null;
        form.PageCanvas.Redraw();
    }

    static PageCanvas_MouseUp(form, x, y, button, ctrl, shift) {
        if (form.session.control) {
            PaperControls.release(form);
            form.PageCanvas.Redraw();
            return;
        }
        if (form.snapGuides) {
            form.snapGuides = null;
            form.PageCanvas.Redraw();
        }
        if (form.session.crop && form.session.crop.drag) {
            form.session.crop.drag = null;
            form.PageCanvas.Redraw();
            form.Status.Text = Locale.Text("Enter crops; Esc cancels");
            return;
        }

        if (form.plot3dDrag) {
            const drag = form.plot3dDrag;
            form.plot3dDrag = null;
            const region = form.file.document.regions[drag.index];
            if (region)
                region._plot3dTurning = false;
            if (!drag.moved) {
                form.openRegionSettings(drag.index);
                return;
            }
            form.file.dirty = true;
            form.commit("Turn a 3D plot");
            form.updateStatus();
            form.PageCanvas.Redraw();
            return;
        }

        if (form.session.drag) {
            const drag = form.session.drag;
            form.session.drag = null;
            if (!drag.moved)
                return;
            form.fitSheetGeometry();
            form.renderPageView();
            form.commit("Move a region");
            form.file.dirty = true;
            form.updateStatus();
            return;
        }
        if (!form.session.resize)
            return;
        const resize = form.session.resize;
        form.session.resize = null;
        const region = form.file.document.regions[resize.index];
        const width = region.width, height = region.height;
        if (width === resize.width && height === resize.height &&
            region.x === resize.x && region.y === resize.y)
            return;
        form.fitSheetGeometry();
        form.renderPageView();
        form.commit("Resize a region");
        form.file.dirty = true;
        form.updateStatus();
    }

    /* The keys a formula can start with, written the way the 2D editor
     * writes them (`15-8/104.5=`). */
    static insertText(form, key) {
        if (key.length === 1)
            return key;
        if (key === "plus")        return "+";
        if (key === "minus")       return "-";
        if (key === "asterisk")    return "*";
        if (key === "slash")       return "/";
        if (key === "asciicircum") return "^";
        if (key === "period")      return ".";
        if (key === "comma")       return ",";
        if (key === "colon")       return ":";
        if (key === "equal")       return "=";
        if (key === "parenleft")   return "(";
        if (key === "parenright")  return ")";
        if (key === "bracketleft") return "[";
        if (key === "bracketright") return "]";
        if (key === "exclam")      return "!";
        if (key === "less")        return "<";
        if (key === "greater")     return ">";
        return "";
    }

    static PageCanvas_KeyPress(form, key, ctrl, shift, alt) {
        if ((key === "Return" || key === "KP_Enter" || key === "Enter") &&
            form.session.crop) {
            form.applyCrop();
            return true;
        }
        if (key === "Escape") {
            if (form.session.crop) {
                form.session.crop = null;
                form.PageCanvas.Redraw();
                return true;
            }
            if (form.session.edit) {
                form.finishSheetEdit();
                return true;
            }
            if (form.session.insert) {
                form.session.insert = null;
                form.PageCanvas.Redraw();
                return true;
            }
            if (form.pageSelection >= 0) {
                form.pageSelection = -1;
                form.PageCanvas.Redraw();
                return true;
            }
        }
        /* With the crop box open the sheet keys belong to it: an arrow or
         * a typing key must not nudge or scribble on the region below. */
        if (form.session.crop)
            return true;
        /* The sheet's own edit keys, with no formula or paragraph open: the
         * editors answer these themselves while they have the focus. */
        if (ctrl && alt) {
            const k = key.length === 1 ? key.toLowerCase() : key;
            const edges = { l: "left", c: "hcenter", r: "right",
                            t: "top", m: "vcenter", b: "bottom" };
            if (edges[k]) {
                form.alignRegions(edges[k]);
                return true;
            }
            if (k === "h") { form.distributeRegions("x"); return true; }
            if (k === "v") { form.distributeRegions("y"); return true; }
        }
        if (ctrl && !alt) {
            if (key === "Page_Up" || key === "Page_Down") {
                form.stepPage(key === "Page_Up" ? -1 : 1);
                return true;
            }
            const k = key.length === 1 ? key.toLowerCase() : key;
            if (k === "z") {
                if (shift)
                    form.redoStep();
                else
                    form.undoStep();
                return true;
            }
            if (k === "y") { form.redoStep(); return true; }
            if (k === "b" && shift) {
                form.openRegionFrameDialog();
                return true;
            }
            if (k === "c") {
                if (shift)
                    form.copyRegionFormat();
                else
                    form.MnuEditCopyRegion_Click();
                return true;
            }
            if (k === "x") { form.MnuEditCut_Click(); return true; }
            if (k === "v") {
                if (shift)
                    form.applyRegionFormat();
                else
                    form.pasteRegion();
                return true;
            }
            if (k === "d") { form.MnuEditDuplicate_Click(); return true; }
            if (k === "g" && !shift) {
                form.groupSelected();
                return true;
            }
            if (k === "u" && shift) {
                form.ungroupSelected();
                return true;
            }
            if (k === "t" && shift) {
                if (form.pageSelection >= 0)
                    form.openTagDialog(form.pageSelection);
                else
                    form.Status.Text = Locale.Text("Select a region to tag");
                return true;
            }
        }
        if ((key === "c" || key === "C") && !ctrl && !alt && !shift &&
            !form.session.crop && form.pageSelection >= 0) {
            const region = form.file.document.regions[form.pageSelection];
            if (region && region.type === "image") {
                form.MnuCtxCrop_Click();
                return true;
            }
        }
        if (form.session.insert && !ctrl && !alt && !form.file.readOnly) {
            if (key === "quotedbl") {
                form.createAtCursor("", true);
                return true;
            }
            const text = form.insertText(key);
            if (text) {
                form.createAtCursor(text, false);
                return true;
            }
        }
        if (form.pageSelection >= 0 && !form.file.readOnly && !form.session.edit &&
            !form.session.insert && ctrl && !alt &&
            (key === "Left" || key === "Right" || key === "Up" || key === "Down" || key === "Home")) {
            const step = shift ? 15 : 5;
            return form.turnSelected(key === "Left" ? step : key === "Right" ? -step : 0,
                                     key === "Up" ? step : key === "Down" ? -step : 0,
                                     key === "Home");
        }
        if (form.pageSelection >= 0 && !form.file.readOnly && !form.session.edit &&
            !form.session.insert &&
            (key === "Left" || key === "Right" || key === "Up" || key === "Down")) {
            const step = shift ? 10 : 1;
            const dx = key === "Left" ? -step : key === "Right" ? step : 0;
            const dy = key === "Up" ? -step : key === "Down" ? step : 0;
            return form.nudgeSelected(dx, dy);
        }
        if (key === "Delete" || key === "BackSpace") {
            if (form.pageSelection >= 0 && !form.file.readOnly) {
                form.deleteSelected();
                return true;
            }
        }
        const zoomKey = MathEdit.normalizeKey(key);
        if (zoomKey === "+" || zoomKey === "=" ||
            key === "plus" || key === "equal") {
            form.setPageZoom(form.pageState.zoom + 0.1);
            return true;
        }
        if (zoomKey === "-" || key === "minus") {
            form.setPageZoom(form.pageState.zoom - 0.1);
            return true;
        }
        if (zoomKey === "0") {
            form.setPageZoom(1);
            return true;
        }
        return false;
    }

    /* A zoom step draws what the sheet already has at the new size (a 3D
     * plot's last bitmap stretched, a formula's last box) and the sheet is
     * drawn sharp at the new zoom once the steps stop, so holding Ctrl++
     * does not paint every 3D plot again at every step. */
}
