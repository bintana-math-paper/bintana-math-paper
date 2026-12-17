/*
 * GuidesForm -- the compact guide settings: baseline grid visibility and
 * step, and the list of custom page guides with a Remove button each.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class GuidesForm extends Form {

    static edit(document, onAccept) {
        const dlg = new GuidesForm();
        dlg.guides = Document.guidesOf(document);
        dlg.baseline = Document.baselineGridOf(document);
        dlg.onAccept = onAccept;
        dlg.removeButtons = [];
        dlg.Modal = true;
        dlg.fill();
        dlg.Show();
        return dlg;
    }

    fill() {
        this.BaselineOn.Active = this.baseline.show === true;
        this.BaselineStep.Value = this.baseline.step;
        this.fillList();
    }

    fillList() {
        this.ItemList.Clear();
        this.removeButtons = [];
        this.LblEmpty.Visible = this.guides.length === 0;
        for (let i = 0; i < this.guides.length; i++) {
            const guide = this.guides[i];
            const row = new Panel();
            row.Arrangement = "Horizontal";
            row.Spacing = 6;
            row.HAlign = "Fill";
            const label = new Label();
            const mm = Document.millimetersFromPoints(guide.at);
            label.Text = guide.axis === "x"
                ? Locale.Text("Vertical guide at {0} mm", mm)
                : Locale.Text("Horizontal guide at {0} mm", mm);
            label.HExpand = true;
            label.HAlign = "Start";
            label.VAlign = "Center";
            const remove = new Button();
            remove.Text = Locale.Text("Remove");
            remove.Style = "flat";
            remove.Focusable = false;
            remove.Tooltip = Locale.Text("Remove this guide");
            remove.On("Click", () => {
                this.guides.splice(i, 1);
                this.fillList();
            });
            row.Add(label);
            row.Add(remove);
            this.ItemList.Add(row);
            this.removeButtons.push(remove);
        }
    }

    BtnOk_Click() {
        const step = Math.max(4, Math.min(96,
            Math.round((Number(this.BaselineStep.Value) || 12) * 10) / 10));
        const accept = this.onAccept;
        const result = {
            baseline: Document.baselineGridValue(
                { show: this.BaselineOn.Active === true, step: step }),
            guides: Document.guidesValue(this.guides)
        };
        this.Close();
        if (accept)
            accept(result);
    }

    BtnCancel_Click() { this.Close(); }
}
