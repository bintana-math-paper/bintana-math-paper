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

    static show(region, actions, styles) {
        const dlg = new StepsForm();
        dlg.Modal = true;
        dlg.actions = actions || null;
        dlg.styles = styles || null;
        const source = new Regex(/=\s*$/).Replace(
            region && region.source ? region.source : "", "").trim();
        dlg.expression = source;
        const quantity = typeof Engine !== "undefined" && region && region.result
                       ? Engine.resultQuantity(region.result) : "";
        const expanded = StepSource.expanded(source);
        const engine = StepSource.engine(expanded);
        let result;
        if (engine === null) {
            result = { ok: false, steps: [], answer: "" };
        } else if (typeof Giac !== "undefined" && Giac.Available) {
            try {
                result = Giac.Steps(engine);
            } catch (error) {
                result = { ok: false, steps: [],
                           answer: String(error.message || error) };
            }
        } else {
            result = { ok: false, steps: [],
                       answer: "Giac is not available: build or install the giac library" };
        }
        /* The chain-level check: a chain that does not start, does not reach
         * its answer, or denies a real root is not shown. */
        let problem = null;
        if (!quantity && engine !== null && !StepsForm.broken(result) &&
            typeof Giac !== "undefined" && Giac.Available) {
            const problems = StepSource.verify(engine, result,
                (expression) => Giac.Eval(expression));
            if (problems.length)
                problem = problems[0];
        }
        dlg.result = result;
        if (quantity) {
            dlg.note = "The step engine has no units: this formula's steps are not shown.";
            dlg.items = [{ title: "", number: 0, depth: 0,
                           text: "No steps for this one." }];
        } else if (engine === null) {
            dlg.note = "The paper solves this one: the step engine has no derivation for it.";
            dlg.items = [{ title: "", number: 0, depth: 0,
                           text: "No steps for this one." }];
        } else if (problem) {
            dlg.note = StepsForm.problemText(problem);
            dlg.items = [{ title: "", number: 0, depth: 0,
                           text: "No steps for this one." }];
        } else if (StepsForm.broken(result)) {
            dlg.note = "The engine could not explain this one.";
            dlg.items = [{ title: "", number: 0, depth: 0,
                           text: "No steps for this one." }];
        } else {
            dlg.answer = result.answer || "";
            dlg.items = dlg.build(result);
        }
        dlg.StepsView.Height = Math.max(80, dlg.measure(dlg.items) + 8);
        dlg.BtnInsert.Visible = !quantity && !problem && !StepsForm.broken(result) &&
            result.steps && result.steps.length > 0 &&
            actions && actions.insert;
        dlg.Center();
        dlg.Show();
        dlg.ExpressionView.Redraw();
        dlg.AnswerView.Redraw();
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
        let number = 0;
        for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            const clauses = StepSource.clauses(step.math);
            if (step.title)
                number++;
            items.push({
                title: step.title || "",
                number: step.title ? number : 0,
                depth: step.depth || 0,
                sources: clauses,
                text: clauses === null ? step.math : ""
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
            if (item.sources) {
                for (const source of item.sources) {
                    const box = MathLayout.layout(source, null, this.styles);
                    height += (box ? box.h : 18) + 6;
                }
            } else if (item.text) {
                height += 18;
            }
        }
        return height;
    }

    /* The engine can answer a step with a GiAC error or a comment the paper
     * must not show as a rule (a derivative of a function nobody defined);
     * that is a refusal, not a derivation. */
    static broken(result) {
        const bad = (text) => {
            const s = String(text || "");
            return s.indexOf("Error:") >= 0 || s.indexOf("Bad Argument") >= 0 ||
                   s.indexOf("Expression used like a function") >= 0 ||
                   s.indexOf("undef") >= 0 ||
                   s.indexOf("//") >= 0 || s.indexOf("#") >= 0;
        };
        if (!result || bad(result.answer))
            return true;
        for (const step of result.steps || [])
            if (bad(step.math))
                return true;
        return false;
    }

    /* Why a chain the engine wrote is not shown: it does not start from the
     * operation asked, its last line does not reach the answer, or it denies a
     * real solution the answer has. */
    static problemText(problem) {
        if (!problem)
            return "The chain was not shown.";
        if (problem.kind === "wrong-start")
            return "The steps do not begin from this operation: they are not shown.";
        if (problem.kind === "claim-vs-answer")
            return "The steps say there is no real solution, but the answer has one: they are not shown.";
        return "The last step does not reach the answer: the steps are not shown.";
    }

    /* The paper's math style with one color, to say "this is the formula, not
     * a step" without losing the fonts. */
    static withColor(style, color) {
        const copy = {};
        for (const key in style || {})
            copy[key] = style[key];
        copy.color = color;
        return copy;
    }

    /* The formula as the paper writes it, in a quieter color, and the answer
     * typeset beside its label; a refusal is a sentence. */
    ExpressionView_Draw(p, width, height) {
        if (!this.expression)
            return;
        const box = MathLayout.layout(this.expression, null,
                                      StepsForm.withColor(this.styles, "#666666"));
        if (box)
            MathLayout.drawBox(p, box, 2,
                Math.max(2, (height - Math.min(box.h, height - 4)) / 2),
                width - 4, height - 4);
        else {
            p.Font = "Sans 9";
            p.Text(this.expression, 2, height / 2 + 3);
        }
    }

    AnswerView_Draw(p, width, height) {
        if (this.note) {
            p.Font = "Sans 9";
            p.Text(this.note, 2, height - 12);
            return;
        }
        if (!this.answer)
            return;
        p.Font = "Sans 9";
        p.Text("Answer:", 2, height / 2 + 3);
        const source = StepSource.source(this.answer);
        const box = MathLayout.layout(source !== null ? source : this.answer,
                                      null, this.styles);
        if (box)
            MathLayout.drawBox(p, box, 56,
                Math.max(2, (height - Math.min(box.h, height - 4)) / 2),
                width - 58, height - 4);
        else
            p.Text(this.answer, 56, height / 2 + 3);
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
            if (item.sources) {
                for (const source of item.sources) {
                    const box = MathLayout.layout(source,
                                                  MathLayout.painterMeasure(p),
                                                  this.styles);
                    if (!box)
                        continue;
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

    BtnInsert_Click() {
        if (this.actions && this.actions.insert)
            this.actions.insert(this.result);
        this.Close();
    }

    BtnClose_Click() {
        this.Close();
    }
}
