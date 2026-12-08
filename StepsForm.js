/*
 * Math > Show steps, and the formula's context menu: the step engine's answer
 * and the rules that reach it, each formula typeset with MathLayout.  The
 * engine is the optional `giac` library (FlowCE's step engine, GPL-3); without
 * it the dialog says so.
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
        dlg.items = dlg.build(result);
        dlg.StepsView.Height = Math.max(80, dlg.measure(dlg.items) + 8);
        dlg.Show();
        dlg.StepsView.Redraw();
        return dlg;
    }

    /* One row per step: its number and rule, then its math as the paper's
     * source when StepSource reads it, else the engine's text. */
    build(result) {
        const items = [];
        const steps = result && result.steps ? result.steps : [];
        if (!steps.length) {
            items.push({ title: "", number: 0, depth: 0, text: "No steps for this one." });
            return items;
        }
        for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            const source = StepSource.source(step.math);
            items.push({
                title: step.title || "",
                number: i + 1,
                depth: step.depth || 0,
                source: source,
                text: source === null ? step.math : ""
            });
        }
        return items;
    }

    /* The height the drawing needs at the fixed metrics; Draw measures again
     * with the painter and the difference is the +8 of padding. */
    measure(items) {
        let height = 0;
        for (const item of items) {
            if (item.title)
                height += 16;
            if (item.source) {
                const box = MathLayout.layout(item.source);
                height += (box ? box.h : 18) + 6;
            } else if (item.text) {
                height += 18;
            }
        }
        return height;
    }

    StepsView_Draw(p, width, height) {
        let y = 4;
        const left = (depth) => 6 + depth * 20;
        for (const item of this.items || []) {
            if (item.title) {
                p.Font = "Sans 9";
                p.Text(item.number + ". " + item.title, left(item.depth), y);
                y += 16;
            }
            if (item.source) {
                const box = MathLayout.layout(item.source,
                                              MathLayout.painterMeasure(p));
                if (box) {
                    MathLayout.drawBox(p, box, left(item.depth), y,
                                       width - left(item.depth) - 6, box.h);
                    y += box.h + 6;
                }
            } else if (item.text) {
                p.Font = "Sans 9";
                p.Text(item.text, left(item.depth), y);
                y += 18;
            }
        }
    }

    BtnClose_Click() {
        this.Close();
    }
}
