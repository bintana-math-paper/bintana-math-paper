/*
 * Result format -- the places, the exponential threshold and the trailing
 * zeros of one math region's answer.
 *
 * The sidebar's Properties tab used to hold these three fields beside the
 * mode; the tab is gone and the mode stays on the format bar, which is the
 * quick choice, so the dialog is the one place for the rest.  It edits the
 * region live and the caller records one undo step when it closes.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class ResultFormatForm extends Form {

    static edit(region, onChange, onClosed) {
        const dlg = new ResultFormatForm();
        dlg.region = region;
        dlg.onChange = onChange;
        dlg.onClosed = onClosed;
        dlg.closed = false;
        dlg.syncing = true;
        dlg.Text = Locale.Text("Result format");
        dlg.Modal = true;
        dlg.fill();
        dlg.syncing = false;
        dlg.Show();
        dlg.CmbMode.SetFocus();
        return dlg;
    }

    fill() {
        const format = ResultFormat.of(this.region.format) ||
                       { mode: "general", places: 3, threshold: 3,
                         trailing: false };
        const modes = ["general", "decimal", "scientific", "engineering"];
        this.CmbMode.Index = Math.max(0, modes.indexOf(format.mode));
        this.SpnPlaces.Value = format.places;
        this.SpnThreshold.Value = format.threshold;
        this.ChkTrailing.Active = format.trailing;
    }

    apply() {
        if (this.syncing)
            return;
        const modes = ["general", "decimal", "scientific", "engineering"];
        this.region.format = ResultFormat.of({
            mode: modes[this.CmbMode.Index || 0],
            places: this.SpnPlaces.Value,
            threshold: this.SpnThreshold.Value,
            trailing: this.ChkTrailing.Active === true
        });
        if (this.onChange)
            this.onChange();
    }

    CmbMode_Select()      { this.apply(); }
    SpnPlaces_Change()    { this.apply(); }
    SpnThreshold_Change() { this.apply(); }
    ChkTrailing_Click()   { this.apply(); }

    BtnReset_Click() {
        delete this.region.format;
        this.syncing = true;
        this.fill();
        this.syncing = false;
        if (this.onChange)
            this.onChange();
    }

    BtnClose_Click() { this.Close(); }

    Form_Close() {
        if (!this.closed) {
            this.closed = true;
            if (this.onClosed)
                this.onClosed();
        }
        return false;
    }
}
