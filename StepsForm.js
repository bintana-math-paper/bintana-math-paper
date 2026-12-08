/*
 * Math > Show steps, and the formula's context menu: the step engine's answer
 * and the rules that reach it, one line per step.  The engine is the optional
 * `giac` library (FlowCE's step engine, GPL-3); without it the dialog says so.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class StepsForm extends Form {

    static show(region) {
        const dlg = new StepsForm();
        dlg.Modal = true;
        const source = new Regex(/=\s*$/).Replace(
            region && region.source ? region.source : "", "").trim();
        dlg.Expression.Text = source;
        let result;
        if (typeof Giac !== "undefined" && Giac.Available) {
            try {
                result = Giac.Steps(source);
            } catch (error) {
                result = { ok: false, steps: [],
                           answer: String(error.message || error) };
            }
        } else {
            result = { ok: false, steps: [],
                       answer: "Giac is not available: build or install the giac library" };
        }
        dlg.Answer.Text = result.answer ? "Answer: " + result.answer : "";
        dlg.Steps.Text = StepSource.report(result);
        dlg.Show();
        return dlg;
    }

    BtnClose_Click() {
        this.Close();
    }
}
