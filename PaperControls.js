/*
 * PaperControls -- the window's controls on the sheet: the Insert > Control
 * dialog, the control settings, and the slider / stepper / check gestures.
 * A control's value lives in its target definition's linear source; the
 * unserialized fields the pass computes are `SheetControl.sync`'s.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperControls {

    /* The scalar numeric definition a math region writes, or null. */
    static scalarFor(region) {
        if (!region || region.type !== "math" || region.locked === true)
            return null;
        let definition = null;
        try {
            definition = Engine.definition(String(region.source || ""));
        } catch (error) {
            return null;
        }
        if (!definition || definition.unit || definition.names ||
            !Engine.identifier(definition.name) ||
            Engine.parameters(definition.name).length)
            return null;
        try {
            const quantity = Engine.parseQuantity(definition.rhs, region.source);
            return { name: definition.name, definition: definition,
                     quantity: quantity };
        } catch (error) {
            return null;
        }
    }

    /* Insert > Control… / a math definition's context menu. */
    static open(form, preferredName) {
        if (!form.canEdit() || !form.file.document)
            return;
        const targets = SheetControl.targets(form.file.document);
        if (!targets.length) {
            form.Status.Text = Locale.Text(
                "Define a number with a name first, such as x := 2");
            return;
        }
        let selected = null;
        if (preferredName)
            selected = targets.find((one) => one.name === preferredName) || null;
        if (!selected) {
            const index = form.pageSelection;
            const region = index >= 0
                         ? form.file.document.regions[index] : null;
            const scalar = PaperControls.scalarFor(region);
            if (scalar)
                selected = targets.find((one) => one.name === scalar.name) ||
                           null;
        }
        if (!selected)
            selected = targets[0];
        form.flushEdits();
        ControlForm.edit(form.file.document, { name: selected.name }, (spec) => {
            if (spec)
                PaperControls.add(form, spec);
        });
    }

    static add(form, spec) {
        if (!form.canEdit() || !form.file.document || !spec)
            return false;
        const document = form.file.document;
        const found = SheetControl.target(document, spec.name);
        if (!found)
            return false;
        form.flushEdits();
        const page = form.pageSize();
        const margins = form.pageMargins();
        const width = Math.max(120, Math.min(240, page.width -
                                                    margins.left -
                                                    margins.right));
        const height = 48;
        const geometry = Document.geometryOf(found.region);
        let pageNumber = geometry ? geometry.page : 1;
        let x = geometry ? geometry.x : margins.left;
        let y = geometry ? geometry.y + geometry.height + 8
                         : Document.contentTop(document);
        if (!geometry || y + height > page.height - margins.bottom) {
            if (geometry)
                pageNumber++;
            y = Document.contentTop(document);
            x = margins.left;
        }
        x = Math.max(0, Math.min(x, page.width - margins.right - width));
        const data = SheetControl.normalize({
            type: "control", name: spec.name, kind: spec.kind,
            min: spec.min, max: spec.max, step: spec.step
        });
        data.page = pageNumber;
        data.x = x;
        data.y = y;
        data.width = width;
        data.height = height;
        SheetControl.sync(document, data);
        document.regions.push(data);
        form.rebuild();
        form.recalculate();
        form.file.dirty = true;
        form.commit("Insert a control");
        const index = document.regions.indexOf(data);
        form.pageSelection = index;
        form.renderPageView();
        form.revealRegion(index);
        form.updateSelectionInfo();
        form.Status.Text = Locale.Text("Inserted a control for {0}", spec.name);
        return true;
    }

    static settings(form, index) {
        if (!form.canEdit() || !form.file.document)
            return;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "control" || region.locked === true)
            return;
        form.flushEdits();
        ControlForm.edit(form.file.document, region, (spec) => {
            if (!spec)
                return;
            const before = JSON.stringify(Document.regionData(region));
            region.name = spec.name;
            region.kind = spec.kind;
            region.min = spec.min;
            region.max = spec.max;
            region.step = spec.step;
            SheetControl.sync(form.file.document, region);
            if (JSON.stringify(Document.regionData(region)) === before) {
                form.updateSelectionInfo();
                form.updateStatus();
                return;
            }
            form.file.dirty = true;
            form.commit("Control settings");
            form.recalculate();
            form.updateSelectionInfo();
            form.updateStatus();
        });
    }

    /* The interactive control part under a canvas point, or null. */
    static at(form, x, y) {
        if (!form.file.document)
            return null;
        const hit = form.pageHit(x, y);
        if (!hit)
            return null;
        const region = form.file.document.regions[hit.index];
        if (!region || region.type !== "control" || region.locked === true)
            return null;
        const point = form.sheetPoint(x, y);
        const geometry = hit.geometry;
        if (!point || point.page !== geometry.page)
            return null;
        const part = SheetControl.hit(region, geometry.width, geometry.height,
                                 point.x - geometry.x, point.y - geometry.y);
        return part ? { index: hit.index, part: part, geometry: geometry } : null;
    }

    static preview(form, index, value) {
        const document = form.file.document;
        const region = document.regions[index];
        if (!region || region.type !== "control")
            return false;
        if (!SheetControl.writeValue(document, region, value))
            return false;
        if (form.session.control)
            form.session.control.changed = true;
        form.file.dirty = true;
        form.PageCanvas.Redraw();
        form.Status.Text = SheetControl.label(region);
        return true;
    }

    /* A press on a stepper button or check box commits in one step; a press
     * on the slider track starts a drag. */
    static press(form, hit, x, y) {
        const document = form.file.document;
        const region = document.regions[hit.index];
        if (!region || region.type !== "control" ||
            region.locked === true)
            return false;
        const geometry = Document.geometryOf(region);
        const point = form.sheetPoint(x, y);
        if (!geometry || !point || point.page !== geometry.page)
            return false;
        const localX = point.x - geometry.x;
        if (hit.part === "track") {
            const target = SheetControl.target(document, region.name);
            form.flushEdits();
            form.session.control = {
                index: hit.index, part: "track",
                originalSource: target ? target.region.source : "",
                originalDirty: form.file.dirty,
                changed: false
            };
            PaperControls.preview(form, hit.index,
                SheetControl.trackValue(region, geometry.width, geometry.height,
                                   localX));
            return true;
        }
        let value = null;
        if (hit.part === "minus" || hit.part === "plus")
            value = SheetControl.stepValue(region, hit.part === "minus" ? -1 : 1);
        else if (hit.part === "check")
            value = SheetControl.toggleValue(region);
        if (value === null)
            return false;
        form.flushEdits();
        if (!SheetControl.writeValue(document, region, value)) {
            form.updateSelectionInfo();
            return false;
        }
        form.file.dirty = true;
        form.commit(hit.part === "check" ? "Toggle a control" : "Change a control");
        form.recalculate();
        form.updateSelectionInfo();
        form.Status.Text = SheetControl.label(region);
        return true;
    }

    static drag(form, x, y) {
        const drag = form.session.control;
        if (!drag)
            return;
        const document = form.file.document;
        const region = document.regions[drag.index];
        const geometry = region && Document.geometryOf(region);
        const point = geometry ? form.sheetPoint(x, y) : null;
        if (!region || !geometry || !point || point.page !== geometry.page)
            return;
        const localX = Math.max(0, Math.min(geometry.width,
                                             point.x - geometry.x));
        PaperControls.preview(form, drag.index,
            SheetControl.trackValue(region, geometry.width, geometry.height,
                               localX));
    }

    static release(form) {
        const drag = form.session.control;
        if (!drag)
            return false;
        form.session.control = null;
        if (!drag.changed) {
            form.updateStatus();
            return false;
        }
        const document = form.file.document;
        const region = document.regions[drag.index];
        form.file.dirty = true;
        form.commit("Adjust a control");
        form.recalculate();
        form.updateSelectionInfo();
        if (region)
            form.Status.Text = SheetControl.label(region);
        return true;
    }

    static cancel(form) {
        const drag = form.session.control;
        if (!drag)
            return;
        form.session.control = null;
        const document = form.file.document;
        const region = document.regions[drag.index];
        if (!region || !drag.changed)
            return;
        const found = SheetControl.target(document, region.name);
        if (found && drag.originalSource)
            found.region.source = drag.originalSource;
        SheetControl.sync(document, region);
        form.file.dirty = drag.originalDirty === true;
        form.PageCanvas.Redraw();
        form.updateStatus();
    }
}
