/*
 * ControlForm -- Insert > Control… and a control's Settings: link a slider,
 * stepper or check to a scalar number definition and set the gesture's
 * range and step.  The definition's source keeps the value.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class ControlForm extends Form {

    static parseNumber(text) {
        let value = String(text === undefined || text === null
                           ? "" : text).trim();
        if (!value)
            return NaN;
        if (value.indexOf(".") < 0)
            value = value.replace(",", ".");
        return Number(value);
    }

    static edit(document, initial, onAccept) {
        const targets = SheetControl.targets(document);
        if (!targets.length)
            return null;
        const dlg = new ControlForm();
        dlg.document = document;
        dlg.onAccept = onAccept;
        dlg.targets = targets;
        dlg.adjusting = true;
        dlg.Target.Items = targets.map((target) =>
            target.name + " = " +
            SheetControl.quantityText(target.quantity.value, target.quantity.unit));
        let at = targets.findIndex((target) =>
            initial && target.name === initial.name);
        if (at < 0)
            at = 0;
        dlg.Target.Index = at;
        const kind = initial ? SheetControl.kindName(initial.kind) : "slider";
        dlg.Kind.Index = kind === "stepper" ? 1 : kind === "check" ? 2 : 0;
        dlg.lastKind = kind;
        let min, max, step;
        const hasRange = initial && initial.min !== undefined &&
                         initial.max !== undefined &&
                         initial.step !== undefined;
        if (hasRange) {
            min = Number(initial.min);
            max = Number(initial.max);
            step = Number(initial.step);
        } else {
            const range = SheetControl.defaultRange(targets[at].quantity.value);
            min = range.min;
            max = range.max;
            step = range.step;
        }
        if (kind === "check") {
            min = 0;
            max = 1;
            step = 1;
        }
        dlg.MinValue.Text = SheetControl.numberText(min);
        dlg.MaxValue.Text = SheetControl.numberText(max);
        dlg.StepValue.Text = SheetControl.numberText(step);
        dlg.Hint.Text = "";
        dlg.adjusting = false;
        dlg.setKindFields();
        dlg.Modal = true;
        dlg.Show();
        Timer.After(60, () => dlg.Target.SetFocus());
        return dlg;
    }

    target() {
        const at = this.Target ? this.Target.Index : -1;
        return this.targets && at >= 0 && at < this.targets.length
             ? this.targets[at] : null;
    }

    kind() {
        const at = this.Kind ? this.Kind.Index : 0;
        return at === 1 ? "stepper" : at === 2 ? "check" : "slider";
    }

    setKindFields() {
        const check = this.kind() === "check";
        if (this.MinValue.Enabled !== !check)
            this.MinValue.Enabled = !check;
        if (this.MaxValue.Enabled !== !check)
            this.MaxValue.Enabled = !check;
        if (this.StepValue.Enabled !== !check)
            this.StepValue.Enabled = !check;
        if (check) {
            this.MinValue.Text = "0";
            this.MaxValue.Text = "1";
            this.StepValue.Text = "1";
        }
    }

    resetRange() {
        const target = this.target();
        if (!target)
            return;
        if (this.kind() === "check") {
            this.MinValue.Text = "0";
            this.MaxValue.Text = "1";
            this.StepValue.Text = "1";
            return;
        }
        const range = SheetControl.defaultRange(target.quantity.value);
        this.MinValue.Text = SheetControl.numberText(range.min);
        this.MaxValue.Text = SheetControl.numberText(range.max);
        this.StepValue.Text = SheetControl.numberText(range.step);
    }

    Target_Select() {
        if (this.adjusting)
            return;
        this.adjusting = true;
        this.resetRange();
        this.adjusting = false;
        this.Hint.Text = "";
    }

    Kind_Select() {
        if (this.adjusting)
            return;
        this.adjusting = true;
        const kind = this.kind();
        if (this.lastKind === "check" && kind !== "check")
            this.resetRange();
        this.lastKind = kind;
        this.setKindFields();
        this.adjusting = false;
        this.Hint.Text = "";
    }

    BtnOk_Click() {
        const target = this.target();
        if (!target) {
            this.Hint.Text = Locale.Text("Choose a definition to control.");
            return;
        }
        const kind = this.kind();
        let min = 0, max = 1, step = 1;
        if (kind !== "check") {
            min = ControlForm.parseNumber(this.MinValue.Text);
            max = ControlForm.parseNumber(this.MaxValue.Text);
            step = ControlForm.parseNumber(this.StepValue.Text);
            if (!SheetControl.finite(min) || !SheetControl.finite(max) ||
                !SheetControl.finite(step) || !(max > min) || !(step > 0) ||
                step > max - min) {
                this.Hint.Text = Locale.Text(
                    "Minimum, Maximum and Step need numbers with Minimum < Maximum and 0 < Step ≤ Maximum − Minimum.");
                return;
            }
        }
        const fresh = SheetControl.target(this.document, target.name);
        if (!fresh) {
            this.Hint.Text = Locale.Text("{0} is not a single number definition",
                                         target.name);
            return;
        }
        const value = fresh.quantity.value;
        if (value < min - 1e-12 || value > max + 1e-12) {
            this.Hint.Text = Locale.Text(
                "The current value {0} must be between Minimum and Maximum.",
                SheetControl.quantityText(value, fresh.quantity.unit));
            return;
        }
        const spec = { name: target.name, kind: kind,
                       min: min, max: max, step: step };
        const accept = this.onAccept;
        this.Close();
        if (accept)
            accept(spec);
    }

    BtnCancel_Click() { this.Close(); }
}
