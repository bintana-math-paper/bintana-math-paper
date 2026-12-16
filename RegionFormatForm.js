/*
 * RegionFormatForm -- borders, background fill, padding and reusable region
 * styles of the selected regions.
 *
 * The dialog edits one region's values (the primary of a multi-selection)
 * and previews them live on the sheet.  Cancel restores what was there; OK
 * applies the frame (and any preset's text style and alignment) to every
 * selected region.  Custom region styles are saved in the document.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class RegionFormatForm extends Form {

    static edit(document, region, count, handlers) {
        const dlg = new RegionFormatForm();
        dlg.document = document;
        dlg.region = region;
        dlg.selectedCount = count || 1;
        dlg.onPreview = handlers && handlers.preview;
        dlg.onAccept = handlers && handlers.accept;
        dlg.onCancel = handlers && handlers.cancel;
        dlg.onStyleChange = handlers && handlers.styleChange;
        dlg.selectedStyleName = "";
        dlg.textStyle = "";
        dlg.align = "";
        dlg.accepted = false;
        dlg.syncing = true;
        dlg.Text = "Borders and shading";
        dlg.Modal = true;
        dlg.fill();
        dlg.syncing = false;
        dlg.On("Close", () => {
            if (!dlg.accepted && dlg.onCancel) {
                const cancel = dlg.onCancel;
                dlg.onCancel = null;
                cancel();
            }
        });
        dlg.Show();
        dlg.TopOn.SetFocus();
        return dlg;
    }

    static sides() {
        return [["top", "Top"], ["bottom", "Bottom"],
                ["left", "Left"], ["right", "Right"]];
    }

    static colorText(value, fallback) {
        const hex = Rich.color(value) || fallback || "#000000";
        const r = Number.parseInt(hex.slice(1, 3), 16);
        const g = Number.parseInt(hex.slice(3, 5), 16);
        const b = Number.parseInt(hex.slice(5, 7), 16);
        return "rgb(" + r + "," + g + "," + b + ")";
    }

    fill() {
        const frame = Document.frameValue(this.region && this.region.frame) || {};
        this.setFrameFields(frame);
        const matched = Document.regionStyleForRegion(this.document,
                                                       this.region);
        this.selectedStyleName = matched;
        if (matched) {
            const spec = Document.regionStyleSpec(this.document, matched) || {};
            this.textStyle = spec.textStyle || "";
            this.align = spec.align || "";
        } else {
            this.textStyle = "";
            this.align = "";
        }
        this.refreshStyles(matched);
        if (matched &&
            Document.builtinRegionStyleNames().indexOf(matched) < 0)
            this.StyleName.Text = matched;
        if (this.selectedCount > 1)
            this.LblHint.Text = "Applies to the " + this.selectedCount +
                                " selected regions.  Check their sides, width, color and padding; the fill sits behind them.";
        this.updateStyleInfo();
        this.updateDeleteButton();
        this.Preview.Redraw();
    }

    setFrameFields(frame) {
        const was = this.syncing;
        this.syncing = true;
        const f = Document.frameValue(frame) || {};
        for (const entry of RegionFormatForm.sides()) {
            const key = entry[0], name = entry[1];
            const line = f[key];
            this[name + "On"].Active = !!line;
            this[name + "Width"].Value = line ? line.width : 1;
            this[name + "Color"].Value =
                RegionFormatForm.colorText(line ? line.color : "#000000");
        }
        this.FillOn.Active = !!f.fill;
        this.FillColor.Value =
            RegionFormatForm.colorText(f.fill || "#fff2cc");
        this.PadValue.Value = f.padding || 0;
        this.syncing = was;
    }

    refreshStyles(selectedName) {
        const was = this.syncing;
        this.syncing = true;
        const names = Document.regionStyleNames(this.document);
        const items = ["(manual)"];
        for (let i = 0; i < names.length; i++)
            items.push(names[i]);
        this.StyleList.Items = items;
        this.styleNames = names;
        let index = selectedName ? names.indexOf(selectedName) + 1 : 0;
        if (index < 0)
            index = 0;
        this.StyleList.Index = index;
        this.syncing = was;
    }

    updateDeleteButton() {
        const name = this.selectedStyleName;
        const custom = !!name &&
            Document.builtinRegionStyleNames().indexOf(name) < 0;
        this.BtnDeleteStyle.Enabled = custom;
    }

    updateStyleInfo() {
        if (this.selectedStyleName) {
            let text = this.selectedStyleName;
            if (this.textStyle) {
                text += " · text: " + Document.textStyleLabel(this.textStyle);
                if (this.align) {
                    const first = this.align.charAt(0).toUpperCase();
                    text += " " + first + this.align.slice(1);
                }
            }
            this.LblStyleInfo.Text = text;
            return;
        }
        this.LblStyleInfo.Text =
            "Manual frame: the text style and alignment stay as they are.";
    }

    frameFromFields() {
        const raw = {};
        if (this.FillOn.Active)
            raw.fill = Rich.color(this.FillColor.Value) || "#fff2cc";
        for (const entry of RegionFormatForm.sides()) {
            const key = entry[0], name = entry[1];
            if (!this[name + "On"].Active)
                continue;
            raw[key] = {
                width: this[name + "Width"].Value,
                color: Rich.color(this[name + "Color"].Value) || "#000000"
            };
        }
        const padding = Number(this.PadValue.Value);
        if (Document.finite(padding) && padding > 0)
            raw.padding = padding;
        return Document.frameValue(raw);
    }

    specFromFields() {
        const frame = this.frameFromFields();
        if (!frame && !this.textStyle && !this.align)
            return null;
        const spec = {};
        if (frame)
            spec.frame = frame;
        if (this.textStyle)
            spec.textStyle = this.textStyle;
        if (this.align)
            spec.align = this.align;
        return spec;
    }

    updatePreview() {
        if (this.syncing)
            return;
        this.Preview.Redraw();
        if (this.onPreview)
            this.onPreview(this.specFromFields());
    }

    TopOn_Click() { this.updatePreview(); }
    BottomOn_Click() { this.updatePreview(); }
    LeftOn_Click() { this.updatePreview(); }
    RightOn_Click() { this.updatePreview(); }
    FillOn_Click() { this.updatePreview(); }
    TopWidth_Change() { this.updatePreview(); }
    BottomWidth_Change() { this.updatePreview(); }
    LeftWidth_Change() { this.updatePreview(); }
    RightWidth_Change() { this.updatePreview(); }
    PadValue_Change() { this.updatePreview(); }
    TopColor_Change() { this.updatePreview(); }
    BottomColor_Change() { this.updatePreview(); }
    LeftColor_Change() { this.updatePreview(); }
    RightColor_Change() { this.updatePreview(); }
    FillColor_Change() { this.updatePreview(); }

    StyleList_Select() {
        if (this.syncing)
            return;
        const index = this.StyleList.Index || 0;
        if (index <= 0) {
            this.selectedStyleName = "";
            this.textStyle = "";
            this.align = "";
            this.updateDeleteButton();
            this.updateStyleInfo();
            this.updatePreview();
            return;
        }
        const name = (this.styleNames || [])[index - 1] || "";
        const spec = Document.regionStyleSpec(this.document, name);
        if (!spec)
            return;
        this.selectedStyleName = name;
        this.textStyle = spec.textStyle || "";
        this.align = spec.align || "";
        this.setFrameFields(spec.frame || {});
        this.StyleName.Text = name;
        this.updateDeleteButton();
        this.updateStyleInfo();
        this.updatePreview();
    }

    BtnSaveStyle_Click() {
        const name = Document.customRegionStyleName(this.StyleName.Text);
        if (!name) {
            this.LblStyleInfo.Text =
                "Write a custom style name; the built-in names are reserved.";
            return;
        }
        const frame = this.frameFromFields();
        const spec = {};
        if (frame)
            spec.frame = frame;
        if (this.region && this.region.type === "text") {
            spec.textStyle = this.textStyle || this.region.style || "body";
            spec.align = this.align || Document.textAlign(this.region.align);
        } else {
            if (this.textStyle)
                spec.textStyle = this.textStyle;
            if (this.align)
                spec.align = this.align;
        }
        const value = Document.regionStyleValue(spec);
        if (!value) {
            this.LblStyleInfo.Text =
                "Set a border, fill or text style before saving.";
            return;
        }
        const styles = Document.regionStylesValue(this.document.regionStyles);
        styles[name] = value;
        this.document.regionStyles = styles;
        this.selectedStyleName = name;
        this.textStyle = value.textStyle || "";
        this.align = value.align || "";
        this.refreshStyles(name);
        this.StyleName.Text = name;
        this.updateDeleteButton();
        this.updateStyleInfo();
        if (this.onStyleChange)
            this.onStyleChange("Save region style");
    }

    BtnDeleteStyle_Click() {
        const name = this.selectedStyleName;
        if (!name ||
            Document.builtinRegionStyleNames().indexOf(name) >= 0)
            return;
        const styles = Document.regionStylesValue(this.document.regionStyles);
        delete styles[name];
        this.document.regionStyles = styles;
        this.selectedStyleName = "";
        this.textStyle = "";
        this.align = "";
        this.refreshStyles("");
        this.StyleList.Index = 0;
        this.updateDeleteButton();
        this.updateStyleInfo();
        this.updatePreview();
        if (this.onStyleChange)
            this.onStyleChange("Delete region style");
    }

    preset(frame) {
        this.selectedStyleName = "";
        this.textStyle = "";
        this.align = "";
        this.StyleList.Index = 0;
        this.setFrameFields(frame);
        this.updateDeleteButton();
        this.updateStyleInfo();
        this.updatePreview();
    }

    PresetBox_Click() {
        this.preset({
            fill: "#fff2cc", padding: 4,
            top: { width: 2, color: "#1c71d8" },
            right: { width: 2, color: "#1c71d8" },
            bottom: { width: 2, color: "#1c71d8" },
            left: { width: 2, color: "#1c71d8" }
        });
    }

    PresetRule_Click() {
        this.preset({ padding: 2,
                      bottom: { width: 3, color: "#1c71d8" } });
    }

    PresetFill_Click() {
        this.preset({ fill: "#fff2cc", padding: 4 });
    }

    PresetClear_Click() {
        this.preset({});
    }

    Preview_Draw(p, width, height) {
        p.Color = "#f6f6f6";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        p.Color = "#d0d0d0";
        p.LineWidth = 1;
        p.Rectangle(0, 0, width, height);
        p.Stroke();

        const frame = this.frameFromFields() || {};
        const outer = { x: 10, y: 8, width: width - 20, height: height - 16 };
        if (frame.fill) {
            p.Color = frame.fill;
            p.Rectangle(outer.x, outer.y, outer.width, outer.height);
            p.Fill();
        }
        const pad = Math.min(frame.padding || 0,
                             Math.min(outer.width / 4, outer.height / 4));
        p.Font = "Cantarell Bold 14";
        p.Color = "#222222";
        p.Text("Title", outer.x + pad + 8, outer.y + pad + 4);
        if (frame.top || frame.bottom || frame.left || frame.right)
            Pdf.drawFrameLines(p, frame, outer.x, outer.y,
                               outer.width, outer.height);
    }

    BtnOk_Click() {
        const accept = this.onAccept;
        const spec = this.specFromFields();
        this.accepted = true;
        this.Close();
        if (accept)
            accept(spec);
    }

    BtnCancel_Click() { this.Close(); }
}
