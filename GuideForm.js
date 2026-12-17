/*
 * GuideForm -- move or duplicate one page guide from its line on the sheet.
 *
 * A double click on a visible guide opens this dialog.  The action is Move
 * or Duplicate and the mode is Absolute (mm from the left/top edge) or
 * Relative (offset from the guide's current position).  OK returns
 * `{ action, axis, at }` in PDF points; Cancel leaves the document alone.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class GuideForm extends Form {

    static edit(document, index, onAccept) {
        const guides = Document.guidesOf(document);
        const guide = guides[index];
        if (!guide)
            return null;
        const dlg = new GuideForm();
        dlg.document = document;
        dlg.guideIndex = index;
        dlg.onAccept = onAccept;
        dlg.axis = guide.axis;
        dlg.at = guide.at;
        const page = Document.pageOf(document);
        dlg.max = guide.axis === "x" ? page.width : page.height;
        dlg.currentMm = Document.millimetersFromPoints(guide.at);
        dlg.relative = false;
        dlg.Modal = true;
        dlg.Text = Locale.Text("Guide");
        dlg.GuideAction.Index = 0;
        dlg.GuideMode.Index = 0;
        dlg.GuidePosition.Min = -Document.millimetersFromPoints(dlg.max);
        dlg.GuidePosition.Max = Document.millimetersFromPoints(dlg.max);
        dlg.GuidePosition.Value = Math.round(dlg.currentMm * 100) / 100;
        dlg.updateLabels();
        dlg.Show();
        dlg.GuidePosition.SetFocus();
        return dlg;
    }

    formatMillimeters(value) {
        return Math.round(value * 100) / 100;
    }

    updateLabels() {
        const vertical = this.axis === "x";
        const action = (this.GuideAction.Index || 0) === 1 ? "Duplicate" : "Move";
        const relative = (this.GuideMode.Index || 0) === 1;
        const mm = this.formatMillimeters(this.currentMm);
        this.LblGuide.Text = vertical
            ? Locale.Text("Vertical guide at {0} mm", mm)
            : Locale.Text("Horizontal guide at {0} mm", mm);
        this.LblPosition.Text = relative ? Locale.Text("Offset (mm)")
                                         : Locale.Text("Position (mm)");
        if (relative) {
            this.LblHint.Text = action === "Duplicate"
                ? (vertical
                   ? Locale.Text("Duplicate the guide by this offset in mm (positive right, negative left).")
                   : Locale.Text("Duplicate the guide by this offset in mm (positive down, negative up)."))
                : (vertical
                   ? Locale.Text("Move the guide by this offset in mm (positive right, negative left).")
                   : Locale.Text("Move the guide by this offset in mm (positive down, negative up)."));
        } else {
            const legend = vertical ? Locale.Text("left") : Locale.Text("top");
            this.LblHint.Text = action === "Duplicate"
                ? Locale.Text("Duplicate the guide to this position in mm from the page's {0} edge.", legend)
                : Locale.Text("Move the guide to this position in mm from the page's {0} edge.", legend);
        }
    }

    GuideAction_Select() { this.updateLabels(); }

    GuideMode_Select() {
        const relative = (this.GuideMode.Index || 0) === 1;
        if (relative !== this.relative) {
            this.relative = relative;
            this.GuidePosition.Value = relative ? 0
                : this.formatMillimeters(this.currentMm);
        }
        this.updateLabels();
    }

    BtnOk_Click() {
        const mm = Number(this.GuidePosition.Value);
        if (!Document.finite(mm)) {
            this.LblHint.Text = Locale.Text("Write a number in millimetres.");
            return;
        }
        const relative = (this.GuideMode.Index || 0) === 1;
        const action = (this.GuideAction.Index || 0) === 1
                     ? "duplicate" : "move";
        let at = relative
               ? this.at + Document.pointsFromMillimeters(mm)
               : Document.pointsFromMillimeters(mm);
        at = Document.roundPoints(at);
        if (!Document.finite(at) || at < 0 || at > this.max + 0.01) {
            this.LblHint.Text = Locale.Text(
                "The guide must stay inside the page (0 to {0} mm).",
                this.formatMillimeters(Document.millimetersFromPoints(this.max)));
            return;
        }
        at = Math.max(0, Math.min(this.max, at));
        const accept = this.onAccept;
        this.onAccept = null;
        this.Close();
        if (accept)
            accept({ action: action, axis: this.axis, at: at });
    }

    BtnCancel_Click() { this.Close(); }
}
