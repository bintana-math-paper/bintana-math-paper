/*
 * Math > Show steps, and the formula's context menu: the step engine's answer
 * and the rules that reach it, each formula typeset with MathLayout.  The
 * engine is the optional `giacflow` library (FlowCE's step engine, GPL-3); without
 * it the dialog says so.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class StepsForm extends Form {

    /* Everything the dialog needs from the paper, before the engine works:
     * the source, the translated engine text, the unit names to restore, and
     * the refusal (if any) from units, parameters or a missing library. */
    static prepare(region, defined, selected) {
        const chosen = typeof selected === "string" ? selected
                     : (region && region.source ? region.source : "");
        const source = new Regex(/=\s*$/).Replace(chosen, "").trim();
        const selectedFormula = typeof selected === "string" &&
                                selected.trim().length > 0;
        const available = typeof GiacFlow !== "undefined" && GiacFlow.Available;
        const wrapped = StepSource.assumptions(source);
        const formula = wrapped.source;
        const assumptions = wrapped.conditions;
        let expanded = formula;
        let units = { names: [], error: "" };
        let renamed = null;
        let engine = null;
        let worked = false;
        let unitNote = "";
        let refusal = wrapped.error ? wrapped.error : null;
        if (!refusal) {
            expanded = StepSource.expanded(formula);
            units = StepSource.unitNames(expanded, defined);
            if (units.error) {
                refusal = StepsForm.unitText(units.error, units.place);
            } else if (units.names.length) {
                renamed = StepSource.renameUnits(expanded, units.names);
                engine = StepSource.engine(renamed.text);
                unitNote = Locale.Text(
                    "Units ({0}) are taken as nonzero constant factors.",
                    units.names.join(", "));
            } else {
                engine = StepSource.engine(expanded);
                worked = typeof Worked !== "undefined" && Worked.handles(expanded);
            }
        }
        let conditions = [];
        if (!refusal && engine !== null && !worked) {
            let known = defined;
            if (renamed) {
                known = new Set(defined || []);
                renamed.safe.forEach((value) => known.add(value));
            }
            conditions = StepSource.conditions(engine, known);
        }
        const missing = StepSource.missingConditions(conditions, assumptions);
        if (!refusal && engine === null)
            refusal = Locale.Text("The paper solves this one: the step engine has no derivation for it.");
        else if (!refusal && missing.length)
            refusal = Locale.Text(
                "The steps depend on {0}, and the engine does not state the conditions it assumes: they are not shown.",
                missing.join(", "));
        else if (!refusal && !available)
            refusal = Locale.Text("GiacFlow is not available: build or install the giacflow library");
        const assumes = assumptions.map((text) => StepSource.conditionEngine(text));
        return { source: formula, available: available, engine: engine,
                 worked: worked, renamed: renamed, unitNote: unitNote, refusal: refusal,
                 assumptions: assumptions, assumes: assumes,
                 formulaCard: StepSource.formulaCard(formula),
                 selected: selectedFormula };
    }

    /* `computed` is what a Task brought back: { state, result, problems } or
     * { state, error }.  Without it the engine runs here, which is the
     * fallback for a caller that cannot use a Task. */
    static show(region, actions, styles, defined, computed, selected) {
        const dlg = new StepsForm();
        dlg.Modal = true;
        dlg.actions = actions || null;
        dlg.styles = styles || null;
        dlg.defined = defined || null;
        const state = computed && computed.state
                    ? computed.state : StepsForm.prepare(region, defined, selected);
        dlg.expression = state.source;
        dlg.formulaCard = state.formulaCard || null;
        let result = computed && computed.result
                   ? computed.result : { ok: false, steps: [], answer: "" };
        let refusal = state.refusal;
        let problem = null;
        if (!refusal && computed && computed.error) {
            refusal = computed.error;
        } else if (!refusal && computed) {
            if (result.timeout) {
                refusal = Locale.Text("The engine did not finish in time: the steps are not shown.");
            } else if (StepsForm.broken(result)) {
                refusal = Locale.Text("The engine could not explain this one.");
            } else {
                const problems = computed.problems || [];
                if (problems.length) {
                    problem = problems[0];
                } else if (state.renamed) {
                    result.answer = StepSource.restoreUnits(result.answer,
                                                            state.renamed.safe);
                    for (const step of result.steps || [])
                        step.math = StepSource.restoreUnits(step.math,
                                                            state.renamed.safe);
                }
            }
        } else if (!refusal) {
            let problems = [];
            if (state.worked) {
                try {
                    result = Worked.steps(state.source) ||
                             { ok: false, steps: [], answer: "" };
                } catch (error) {
                    result = { ok: false, steps: [],
                               answer: String(error.message || error) };
                }
                if (StepsForm.broken(result))
                    refusal = Locale.Text("The engine could not explain this one.");
            } else {
                const assumes = state.assumes || [];
                try {
                    if (assumes.length)
                        GiacFlow.Begin();
                    try {
                        for (const condition of assumes)
                            GiacFlow.Eval("assume(" + condition + ")");
                        result = GiacFlow.Steps(state.engine);
                        if (result && result.ok && !result.timeout &&
                            result.steps && result.steps.length)
                            problems = GiacFlow.Verify(state.engine, result);
                    } finally {
                        if (assumes.length)
                            GiacFlow.End();
                    }
                } catch (error) {
                    result = { ok: false, steps: [],
                               answer: String(error.message || error) };
                    problems = [];
                }
                if (result.timeout) {
                    refusal = Locale.Text("The engine did not finish in time: the steps are not shown.");
                } else if (StepsForm.broken(result)) {
                    refusal = Locale.Text("The engine could not explain this one.");
                } else {
                    if (problems.length) {
                        problem = problems[0];
                    } else if (state.renamed) {
                        result.answer = StepSource.restoreUnits(result.answer,
                                                                state.renamed.safe);
                        for (const step of result.steps || [])
                            step.math = StepSource.restoreUnits(step.math,
                                                                state.renamed.safe);
                    }
                }
            }
        }
        /* the chain is checked against itself; this checks it reached the
         * paper's own answer, so a translation slip cannot explain another
         * problem.  The paper's values are the window's only while no pass
         * runs.  An
         * answer that rests on a choice the engine did not prove (its
         * warnings) is shown only when the paper's agrees with it. */
        const rests = StepSource.warnings(result.warnings);
        let agreed = null;
        if (!refusal && !problem && !state.selected && !state.renamed && region &&
            region.result && !region.error &&
            !(Engine.passing || Engine.sceneTasks > 0))
            agreed = StepSource.agrees(region.result, result.answer, defined);
        if (!refusal && !problem && agreed === false)
            refusal = Locale.Text(
                "The engine's answer is not the one the paper computed: the steps are not shown.");
        else if (!refusal && !problem && rests.unproved && agreed !== true)
            refusal = rests.unproved;
        dlg.result = result;
        if (refusal) {
            dlg.note = refusal;
            dlg.items = [{ title: "", number: 0, depth: 0,
                           text: Locale.Text("No steps for this one.") }];
            if (state.formulaCard)
                dlg.items.unshift({ title: Locale.Text("Formula card: {0}",
                                                       state.formulaCard.title),
                                    number: 0, depth: 0,
                                    text: state.formulaCard.formula });
        } else if (problem) {
            dlg.note = StepsForm.problemText(problem);
            dlg.items = [{ title: "", number: 0, depth: 0,
                           text: Locale.Text("No steps for this one.") }];
            if (state.formulaCard)
                dlg.items.unshift({ title: Locale.Text("Formula card: {0}",
                                                       state.formulaCard.title),
                                    number: 0, depth: 0,
                                    text: state.formulaCard.formula });
        } else {
            dlg.answer = result.answer || "";
            dlg.items = dlg.build(result);
            const notes = [];
            if (state.selected)
                notes.push(Locale.Text("Steps of the selected subexpression."));
            if (state.assumptions && state.assumptions.length)
                notes.push(Locale.Text("Assuming {0}.",
                                       state.assumptions.join(", ")));
            if (state.unitNote)
                notes.push(state.unitNote);
            for (const note of rests.notes)
                notes.push(note);
            for (let i = notes.length - 1; i >= 0; i--)
                dlg.items.unshift({ title: "", number: 0, depth: 0,
                                    text: notes[i] });
            if (state.formulaCard)
                dlg.items.unshift({ title: Locale.Text("Formula card: {0}",
                                                       state.formulaCard.title),
                                    number: 0, depth: 0,
                                    text: state.formulaCard.formula });
        }
        dlg.StepsView.Height = Math.max(80, dlg.measure(dlg.items) + 8);
        dlg.BtnInsert.Visible = !refusal && !problem &&
            result.steps && result.steps.length > 0 &&
            actions && actions.insert;
        dlg.Center();
        dlg.Show();
        dlg.ExpressionView.Redraw();
        dlg.AnswerView.Redraw();
        dlg.StepsView.Redraw();
        return dlg;
    }

    /* Why a formula with units is not sent to the unitless engine. */
    static unitText(reason, place) {
        if (reason === "limits")
            return Locale.Text(
                "The step engine has no units, and these are in the {0}: the steps are not shown.",
                place || Locale.Text("limits"));
        if (reason === "function")
            return Locale.Text(
                "The step engine has no units, and these are inside {0}: the steps are not shown.",
                place || Locale.Text("a function"));
        if (reason === "exponent")
            return Locale.Text("The step engine has no units, and these are in an exponent: the steps are not shown.");
        if (reason === "solve")
            return Locale.Text("The step engine has no units, and a solve with units is not shown.");
        return Locale.Text("This formula has no operation for the step engine to explain.");
    }

    /* One row per step: its number and rule, then its math as the paper's
     * source when StepSource reads it, else the engine's text. */
    build(result) {
        const items = [];
        const steps = result && result.steps ? result.steps : [];
        if (!steps.length) {
            items.push({ title: "", number: 0, depth: 0,
                         text: Locale.Text("No steps for this one.") });
            return items;
        }
        let number = 0;
        for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            const clauses = StepSource.clauses(step.math);
            if (step.title)
                number++;
            const formula = step.formula ? String(step.formula) : "";
            items.push({
                title: step.title || "",
                number: step.title ? number : 0,
                depth: step.depth || 0,
                formula: formula,
                formulaSource: formula ? StepSource.source(formula) : null,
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
            if (item.formula) {
                if (item.formulaSource) {
                    const box = MathLayout.layout(item.formulaSource, null, this.styles);
                    height += (box ? box.h : 16) + 6;
                } else {
                    height += 16;
                }
            }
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
        if (problem.kind === "wrong-line")
            return "A line in the steps does not hold: they are not shown.";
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
        /* measured by this painter, as the steps are: the estimate set
         * x ² and sin ( x ) apart */
        const box = MathLayout.layout(this.expression,
                                      MathLayout.painterMeasure(p),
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
        p.Text("Answer:", 2, (height - p.TextHeight("Answer:")) / 2);
        const source = StepSource.source(this.answer);
        const box = MathLayout.layout(source !== null ? source : this.answer,
                                      MathLayout.painterMeasure(p), this.styles);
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
            if (item.formula) {
                const x = left(item.depth) + 12;
                if (item.formulaSource) {
                    const box = MathLayout.layout(item.formulaSource,
                                                  MathLayout.painterMeasure(p),
                                                  StepsForm.withColor(this.styles, "#666666"));
                    if (box) {
                        MathLayout.drawBox(p, box, x, y,
                                           width - x - 6, box.h);
                        y += box.h + 6;
                    }
                } else {
                    p.Font = "Sans 8";
                    p.Text(Locale.Text("Formula: {0}", item.formula), x, y);
                    y += 16;
                }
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
            this.actions.insert(this.result, this.formulaCard);
        this.Close();
    }

    BtnClose_Click() {
        this.Close();
    }
}
