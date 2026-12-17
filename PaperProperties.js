/*
 * PaperProperties -- the Properties sidebar tab: the selected region's page
 * and numeric frame geometry in millimetres, plus its text story's frame
 * position and continuation actions.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperProperties {

    static spin(min, max, step, decimals, value) {
        const control = new SpinBox();
        control.Min = min;
        control.Max = max;
        control.Step = step;
        control.Decimals = decimals;
        control.Value = value;
        control.HExpand = true;
        control.HAlign = "Fill";
        return control;
    }

    static row(labelText, control, extra) {
        const row = new Panel();
        row.Arrangement = "Horizontal";
        row.Spacing = 4;
        row.HAlign = "Fill";
        const label = new Label();
        label.Text = labelText;
        label.Width = 78;
        label.HAlign = "Start";
        label.VAlign = "Center";
        label.For = control;
        if (!control.AccessibleName)
            control.AccessibleName = labelText;
        row.Add(label);
        row.Add(control);
        if (extra)
            row.Add(extra);
        return row;
    }

    static toMillimeters(points) {
        return Math.round(points * 25.4 / 72 * 100) / 100;
    }

    static build(form) {
        if (!form.FrameHost)
            return;
        form.fpSync = true;
        const host = form.FrameHost;

        const hint = new Label();
        hint.Text = Locale.Text("Select a region to edit its frame.");
        hint.Style = "dim-label";
        hint.Wrap = true;
        hint.HAlign = "Start";
        host.Add(hint);
        form.fpHint = hint;

        form.fpPage = PaperProperties.spin(1, 999, 1, 0, 1);
        form.fpPage.On("Change", () => form.applyFramePage());
        form.fpPageRow = PaperProperties.row("Page", form.fpPage);
        host.Add(form.fpPageRow);

        form.fpRepeat = new CheckButton();
        form.fpRepeat.Text = Locale.Text("Repeat on following pages");
        form.fpRepeat.Tooltip = Locale.Text("Draw this region at the same place on its page and the pages after it");
        form.fpRepeat.On("Click", () => form.applyFrameRepeat());
        host.Add(form.fpRepeat);

        form.fpRepeatUntil = PaperProperties.spin(0, 9999, 1, 0, 0);
        form.fpRepeatUntil.Tooltip = Locale.Text("Last page that shows the repeated region (0 = last page)");
        form.fpRepeatUntil.AccessibleName = Locale.Text("Last page that repeats the region");
        form.fpRepeatUntil.On("Change", () => form.applyFrameRepeatUntil());
        form.fpRepeatUntilRow = PaperProperties.row("Until page", form.fpRepeatUntil);
        host.Add(form.fpRepeatUntilRow);

        const geometry = [
            ["x", "X (mm)", form.fpX = PaperProperties.spin(0, 2000, 1, 2, 0)],
            ["y", "Y (mm)", form.fpY = PaperProperties.spin(0, 2000, 1, 2, 0)],
            ["w", "Width (mm)", form.fpW = PaperProperties.spin(1, 2000, 1, 2, 0)],
            ["h", "Height (mm)", form.fpH = PaperProperties.spin(1, 2000, 1, 2, 0)]
        ];
        form.fpGeometryRows = [];
        for (const [key, label, control] of geometry) {
            control.On("Change", () => form.applyFrameField(key));
            const row = PaperProperties.row(label, control);
            host.Add(row);
            form.fpGeometryRows.push(row);
        }

        form.fpTextRows = [];
        form.fpInset = {};
        const insetSides = [["top", "Inset top", "fpInsetTop"],
                            ["right", "Inset right", "fpInsetRight"],
                            ["bottom", "Inset bottom", "fpInsetBottom"],
                            ["left", "Inset left", "fpInsetLeft"]];
        for (const [side, label, prop] of insetSides) {
            const control = PaperProperties.spin(0, 200, 1, 2, 0);
            control.On("Change", () => form.applyFrameInset(side));
            form[prop] = control;
            form.fpInset[side] = control;
            const row = PaperProperties.row(label, control);
            host.Add(row);
            form.fpTextRows.push(row);
        }
        form.fpAutoHeight = new CheckButton();
        form.fpAutoHeight.Text = Locale.Text("Auto height");
        form.fpAutoHeight.On("Click", () => form.applyFrameAutoHeight());
        form.fpAutoHeightRow = PaperProperties.row("Height", form.fpAutoHeight);
        host.Add(form.fpAutoHeightRow);
        form.fpTextRows.push(form.fpAutoHeightRow);

        form.fpValign = new ComboBox();
        form.fpValign.Items = ["Top", "Middle", "Bottom"];
        form.fpValign.Index = 0;
        form.fpValign.HExpand = true;
        form.fpValign.HAlign = "Fill";
        form.fpValign.On("Select", () => form.applyFrameValign());
        form.fpValignRow = PaperProperties.row("V align", form.fpValign);
        host.Add(form.fpValignRow);
        form.fpTextRows.push(form.fpValignRow);

        form.fpStoryTitle = new Label();
        form.fpStoryTitle.Text = Locale.Text("Story");
        form.fpStoryTitle.Style = "heading";
        form.fpStoryTitle.HAlign = "Start";
        host.Add(form.fpStoryTitle);

        form.fpStory = new Label();
        form.fpStory.Text = "";
        form.fpStory.Style = "dim-label";
        form.fpStory.Wrap = true;
        form.fpStory.HAlign = "Start";
        host.Add(form.fpStory);

        form.fpSeparate = new Button();
        form.fpSeparate.Text = Locale.Text("Separate from previous region");
        form.fpSeparate.Tooltip = Locale.Text("Start a new story with this frame's text");
        form.fpSeparate.On("Click", () => {
            PaperContext.MnuCtxTextSeparate_Click(form);
            PaperProperties.update(form);
        });
        host.Add(form.fpSeparate);

        form.fpUnlink = new Button();
        form.fpUnlink.Text = Locale.Text("Stop continuation");
        form.fpUnlink.Tooltip = Locale.Text("End this story's continuation into the next frame");
        form.fpUnlink.On("Click", () => {
            PaperContext.MnuCtxTextUnlink_Click(form);
            PaperProperties.update(form);
        });
        host.Add(form.fpUnlink);

        form.fpStoryHint = new Label();
        form.fpStoryHint.Text = Locale.Text("Ctrl+Enter in the text editor splits the text into a new frame.");
        form.fpStoryHint.Style = "dim-label";
        form.fpStoryHint.Wrap = true;
        form.fpStoryHint.HAlign = "Start";
        host.Add(form.fpStoryHint);

        form.fpEdit = new Button();
        form.fpEdit.Text = Locale.Text("Edit region…");
        form.fpEdit.On("Click", () => {
            if (form.pageSelection >= 0)
                PaperContext.MnuCtxEdit_Click(form);
        });
        host.Add(form.fpEdit);

        form.fpStoryNodes = [form.fpStoryTitle, form.fpStory,
                             form.fpSeparate, form.fpUnlink,
                             form.fpStoryHint];
        form.fpSync = false;
        PaperProperties.update(form);
    }

    static setField(control, value) {
        if (control.Value !== value)
            control.Value = value;
    }

    static update(form) {
        if (!form || !form.FrameHost || form.fpSync)
            return;
        form.fpSync = true;
        const document = form.file && form.file.document;
        const index = form.pageSelection;
        const region = document && index >= 0
                     ? document.regions[index] : null;
        const geometry = region ? Document.geometryOf(region) : null;
        const pages = document ? Document.pageCount(document) : 1;
        form.fpPage.Max = Math.max(1, pages);

        if (!region || !geometry) {
            form.fpHint.Text = document
                ? Locale.Text("Select a region to edit its frame.")
                : Locale.Text("No paper open.");
            form.fpPage.Enabled = false;
            form.fpRepeat.Visible = false;
            form.fpRepeat.Enabled = false;
            form.fpRepeatUntilRow.Visible = false;
            form.fpRepeatUntil.Enabled = false;
            for (const row of form.fpGeometryRows)
                row.Visible = false;
            for (const row of form.fpTextRows)
                row.Visible = false;
            for (const node of form.fpStoryNodes)
                node.Visible = false;
            form.fpEdit.Visible = false;
            form.fpSync = false;
            return;
        }

        if (typeof Document.syncStories === "function")
            Document.syncStories(document);
        if (typeof TextFlow !== "undefined")
            TextFlow.resolve(document);

        const editable = !form.file.readOnly && region.locked !== true;
        const frameState = region.locked === true
            ? Locale.Text(" · protected")
            : form.file.readOnly ? Locale.Text(" · read-only") : "";
        form.fpHint.Text = Locale.Text("{0}{1} · page {2}",
                                       form.regionLabel(region),
                                       frameState, geometry.page);
        form.fpPage.Enabled = editable;
        PaperProperties.setField(form.fpPage, geometry.page);
        form.fpShownPage = geometry.page;
        form.fpRepeat.Visible = region.type !== "pagebreak";
        form.fpRepeat.Enabled = editable && region.type !== "pagebreak";
        form.fpRepeat.Active = region.repeat === true;
        const repeatUntilVisible = region.type !== "pagebreak" &&
                                   region.repeat === true;
        form.fpRepeatUntilRow.Visible = repeatUntilVisible;
        form.fpRepeatUntil.Enabled = editable && repeatUntilVisible;
        PaperProperties.setField(form.fpRepeatUntil,
                                 Document.repeatUntilPageOf(region));
        const values = {
            x: PaperProperties.toMillimeters(geometry.x),
            y: PaperProperties.toMillimeters(geometry.y),
            w: PaperProperties.toMillimeters(geometry.width),
            h: PaperProperties.toMillimeters(geometry.height)
        };
        form.fpShown = values;
        const keys = ["x", "y", "w", "h"];
        const controls = [form.fpX, form.fpY, form.fpW, form.fpH];
        for (let i = 0; i < keys.length; i++) {
            const row = form.fpGeometryRows[i];
            row.Visible = true;
            PaperProperties.setField(controls[i], values[keys[i]]);
            controls[i].Enabled = editable;
        }
        const text = region.type === "text";
        const chain = typeof TextFlow !== "undefined"
                    ? TextFlow.chain(document, index) : [index];
        const position = Math.max(0, chain.indexOf(index));
        const previous = typeof TextFlow !== "undefined"
                       ? TextFlow.previousIndex(document, index) : -1;
        const next = typeof TextFlow !== "undefined"
                   ? TextFlow.nextIndex(document, index) : -1;
        const nonLast = text && position < chain.length - 1;
        const fixedHeight = text
            ? nonLast || region.heightMode === "fixed"
            : region.type !== "math" && region.type !== "table" &&
              region.type !== "pagebreak";
        form.fpH.Enabled = editable && fixedHeight;
        form.fpH.Tooltip = Locale.Text(fixedHeight ? "Height of the frame"
                                                   : "Height follows the content");

        for (const row of form.fpTextRows)
            row.Visible = text;
        const inset = Document.insetOf(region);
        form.fpShownInset = {
            top: PaperProperties.toMillimeters(inset.top),
            right: PaperProperties.toMillimeters(inset.right),
            bottom: PaperProperties.toMillimeters(inset.bottom),
            left: PaperProperties.toMillimeters(inset.left)
        };
        for (const side of ["top", "right", "bottom", "left"]) {
            const control = form.fpInset[side];
            PaperProperties.setField(control, form.fpShownInset[side]);
            control.Enabled = editable && text;
        }
        const auto = text && !nonLast && region.heightMode !== "fixed";
        form.fpAutoHeight.Active = auto;
        form.fpAutoHeight.Enabled = editable && text && !nonLast;
        form.fpAutoHeight.Tooltip = nonLast
            ? Locale.Text("A frame that continues in another keeps its fixed height")
            : Locale.Text("Let the frame grow with its text");
        const valigns = ["top", "middle", "bottom"];
        const valign = Math.max(0, valigns.indexOf(region.valign || "top"));
        if (form.fpValign.Index !== valign)
            form.fpValign.Index = valign;
        form.fpValign.Enabled = editable && text;

        for (const node of form.fpStoryNodes)
            node.Visible = text;
        form.fpEdit.Visible = true;
        if (!text) {
            form.fpSync = false;
            return;
        }
        const story = Document.storyOf(document, region);
        const source = story ? (story.source || "") : (region.source || "");
        form.fpStory.Text = Locale.Text(
            "Story {0} · frame {1} of {2} · {3} characters",
            region.story || "—", position + 1, chain.length, source.length);
        form.fpSeparate.Visible = previous >= 0 && editable;
        form.fpUnlink.Visible = next >= 0 && editable;
        form.fpSync = false;
    }

    static applyField(form, field) {
        if (form.fpSync || !form.file || form.file.readOnly ||
            !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        const geometry = region ? Document.geometryOf(region) : null;
        if (!region || !geometry || region.locked === true)
            return;
        const controls = { x: form.fpX, y: form.fpY, w: form.fpW, h: form.fpH };
        const control = controls[field];
        if (!control || !control.Enabled)
            return;
        const value = Number(control.Value);
        if (!Document.finite(value))
            return;
        if (form.fpShown && form.fpShown[field] === value)
            return;
        const points = Document.pointsFromMillimeters(value);
        const page = form.pageSize();
        form.flushEdits();
        if (field === "x") {
            region.x = Document.roundPoints(Math.max(0,
                Math.min(page.width - geometry.width, points)));
        } else if (field === "y") {
            region.y = Document.roundPoints(Math.max(0,
                Math.min(page.height - geometry.height, points)));
        } else if (field === "w") {
            region.width = Document.roundPoints(Math.max(1,
                Math.min(points, page.width - geometry.x)));
        } else if (field === "h") {
            region.height = Document.roundPoints(Math.max(1,
                Math.min(points, page.height - geometry.y)));
        }
        PaperProperties.commitFrame(form, "Region properties");
    }

    static commitFrame(form, label) {
        form.file.dirty = true;
        form.fpSync = true;
        form.fitSheetGeometry();
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(label);
        form.fpSync = false;
        PaperProperties.update(form);
    }

    static applyInset(form, side) {
        if (form.fpSync || !form.file || form.file.readOnly ||
            !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "text" || region.locked === true)
            return;
        const control = form.fpInset && form.fpInset[side];
        if (!control || !control.Enabled)
            return;
        const value = Number(control.Value);
        if (!Document.finite(value))
            return;
        if (form.fpShownInset && form.fpShownInset[side] === value)
            return;
        form.flushEdits();
        const inset = Document.insetOf(region);
        inset[side] = Math.max(0, Document.roundPoints(
            Document.pointsFromMillimeters(value)));
        const normalized = Document.insetValue(inset);
        if (normalized)
            region.inset = normalized;
        else
            delete region.inset;
        PaperProperties.commitFrame(form, "Text inset");
    }

    static applyAutoHeight(form) {
        if (form.fpSync || !form.file || form.file.readOnly ||
            !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "text" || region.locked === true)
            return;
        const chain = typeof TextFlow !== "undefined"
                    ? TextFlow.chain(form.file.document, index) : [index];
        if (chain.indexOf(index) < chain.length - 1) {
            PaperProperties.update(form);
            return;
        }
        const auto = form.fpAutoHeight.Active === true;
        if (auto === (region.heightMode !== "fixed")) {
            PaperProperties.update(form);
            return;
        }
        form.flushEdits();
        if (auto)
            delete region.heightMode;
        else
            region.heightMode = "fixed";
        PaperProperties.commitFrame(form,
            auto ? "Auto height" : "Fixed height");
    }

    static applyValign(form) {
        if (form.fpSync || !form.file || form.file.readOnly ||
            !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type !== "text" || region.locked === true)
            return;
        const values = ["top", "middle", "bottom"];
        const value = values[form.fpValign.Index || 0] || "top";
        if (value === (region.valign || "top")) {
            PaperProperties.update(form);
            return;
        }
        form.flushEdits();
        if (value === "top")
            delete region.valign;
        else
            region.valign = value;
        PaperProperties.commitFrame(form, "Text vertical alignment");
    }

    static applyRepeat(form) {
        if (form.fpSync || !form.file || form.file.readOnly ||
            !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type === "pagebreak" || region.locked === true)
            return;
        const repeating = form.fpRepeat.Active === true;
        if (repeating === (region.repeat === true)) {
            PaperProperties.update(form);
            return;
        }
        form.flushEdits();
        if (repeating) {
            region.repeat = true;
            delete region.repeatUntilPage;
        } else {
            delete region.repeat;
            delete region.repeatUntilPage;
        }
        form.file.dirty = true;
        form.fpSync = true;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(repeating ? Locale.Text("Repeat region on following pages")
                              : Locale.Text("Stop repeating the region"));
        form.Status.Text = repeating
            ? Locale.Text("Region {0} repeats on following pages", index + 1)
            : Locale.Text("Region {0} is on its page only", index + 1);
        form.fpSync = false;
        PaperProperties.update(form);
    }

    static applyRepeatUntil(form) {
        if (form.fpSync || !form.file || form.file.readOnly ||
            !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        if (!region || region.type === "pagebreak" || region.locked === true ||
            region.repeat !== true)
            return;
        let value = Document.repeatUntilPageValue(form.fpRepeatUntil.Value);
        const geometry = Document.geometryOf(region);
        if (value > 1 && geometry && value < geometry.page)
            value = geometry.page;
        if (value === Document.repeatUntilPageOf(region)) {
            PaperProperties.update(form);
            return;
        }
        form.flushEdits();
        if (value > 0)
            region.repeatUntilPage = value;
        else
            delete region.repeatUntilPage;
        form.file.dirty = true;
        form.fpSync = true;
        form.renderPageView();
        form.updateSelectionInfo();
        form.commit(value > 0
            ? Locale.Text("Repeat region through page {0}", value)
            : Locale.Text("Repeat region to the last page"));
        form.Status.Text = value > 0
            ? Locale.Text("Region {0} repeats through page {1}",
                          index + 1, value)
            : Locale.Text("Region {0} repeats on following pages", index + 1);
        form.fpSync = false;
        PaperProperties.update(form);
    }

    static applyPage(form) {
        if (form.fpSync || !form.file || form.file.readOnly ||
            !form.file.document)
            return;
        const index = form.pageSelection;
        const region = form.file.document.regions[index];
        const geometry = region ? Document.geometryOf(region) : null;
        if (!region || !geometry || region.locked === true)
            return;
        const pages = Document.pageCount(form.file.document);
        const requested = Math.round(Number(form.fpPage.Value) || geometry.page);
        if (form.fpShownPage === requested)
            return;
        const target = Math.max(1, Math.min(pages, requested));
        if (target === geometry.page) {
            PaperProperties.update(form);
            return;
        }
        form.fpSync = true;
        form.moveRegionToPage(index, target);
        form.fpSync = false;
        PaperProperties.update(form);
    }
}
