/*
 * RegionFormatForm -- borders and background fill of the selected regions.
 *
 * A region's frame is four independent sides, each with a width and a
 * colour, and an optional background fill.  The dialog edits one region's
 * values (the primary of a multi-selection) and answers the frame to apply
 * to every region selected on the sheet.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class RegionFormatForm extends Form {

    static edit(region, count, onAccept) {
        const dlg = new RegionFormatForm();
        dlg.region = region;
        dlg.selectedCount = count || 1;
        dlg.onAccept = onAccept;
        dlg.syncing = true;
        dlg.Text = "Borders and shading";
        dlg.Modal = true;
        dlg.fill();
        dlg.syncing = false;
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
        for (const entry of RegionFormatForm.sides()) {
            const key = entry[0], name = entry[1];
            const line = frame[key];
            this[name + "On"].Active = !!line;
            this[name + "Width"].Value = line ? line.width : 1;
            this[name + "Color"].Value =
                RegionFormatForm.colorText(line ? line.color : "#000000");
        }
        this.FillOn.Active = !!frame.fill;
        this.FillColor.Value =
            RegionFormatForm.colorText(frame.fill || "#fff2cc");
        if (this.selectedCount > 1)
            this.LblHint.Text = "Applies to the " + this.selectedCount +
                                " selected regions.  Check their sides, width and color; the fill sits behind them.";
        this.Preview.Redraw();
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
        return Document.frameValue(raw);
    }

    updatePreview() {
        if (!this.syncing)
            this.Preview.Redraw();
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
    TopColor_Change() { this.updatePreview(); }
    BottomColor_Change() { this.updatePreview(); }
    LeftColor_Change() { this.updatePreview(); }
    RightColor_Change() { this.updatePreview(); }
    FillColor_Change() { this.updatePreview(); }

    Preview_Draw(p, width, height) {
        p.Color = "#f6f6f6";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        p.Color = "#d0d0d0";
        p.LineWidth = 1;
        p.Rectangle(0, 0, width, height);
        p.Stroke();

        const box = { x: 12, y: 10, width: width - 24, height: height - 20 };
        const frame = this.frameFromFields() || {};
        if (frame.fill) {
            p.Color = frame.fill;
            p.Rectangle(box.x, box.y, box.width, box.height);
            p.Fill();
        }
        p.Font = "Cantarell Bold 14";
        p.Color = "#222222";
        p.Text("Title", box.x + 8, box.y + 6);
        if (frame.top || frame.bottom || frame.left || frame.right)
            Pdf.drawFrameLines(p, frame, box.x, box.y, box.width, box.height);
    }

    BtnOk_Click() {
        const accept = this.onAccept;
        const frame = this.frameFromFields();
        this.Close();
        if (accept)
            accept(frame);
    }

    BtnCancel_Click() { this.Close(); }
}
