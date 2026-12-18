/*
 * "What is this?" -- a region's kind, its source and result, the quantity of a
 * result, and (with the optional `giacflow` library) the analysis of a function:
 * domain, intercepts, symmetry, asymptotes and holes, monotonicity, extrema,
 * concavity and inflection points, each formula typeset with MathLayout.
 * DeltaCE's card is the model; here the facts are the paper's own and the
 * analysis is FlowCE's analyze.cc.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class FactsForm extends Form {

    static show(region, actions, styles, defined) {
        const dlg = new FactsForm();
        dlg.Modal = true;
        dlg.region = region;
        dlg.actions = actions || null;
        dlg.styles = styles || null;
        dlg.defined = defined || null;
        dlg.Kind.Text = FactsForm.kindOf(region.type);
        dlg.RegionSource.Text = FactsForm.sourceOf(region);
        dlg.Result.Text = region.result
            ? Locale.Text("Result: {0}", region.result) : "";
        const unit = typeof Engine !== "undefined" && region.result
                   ? Engine.resultUnit(region.result) : "";
        const quantity = unit ? Engine.resultQuantity(region.result) : "";
        dlg.QuantityLabel.Text = quantity
            ? Locale.Text("Quantity: {0}", quantity) : "";
        dlg.analysisItems = FactsForm.analysisItems(region, quantity);
        dlg.AnalysisView.Height = Math.max(80, dlg.measure(dlg.analysisItems) + 8);
        const math = region.type === "math";
        dlg.BtnSteps.Visible = math && typeof GiacFlow !== "undefined" && GiacFlow.Available;
        dlg.BtnDerivative.Visible = math && dlg.actions && dlg.actions.derivative;
        dlg.BtnIntegral.Visible = math && dlg.actions && dlg.actions.integral;
        dlg.BtnPlot.Visible = math && dlg.actions && dlg.actions.plot;
        dlg.Center();
        dlg.Show();
        Timer.After(60, () => dlg.BtnClose.SetFocus());
        dlg.AnalysisView.Redraw();
        return dlg;
    }

    static kindOf(type) {
        const names = {
            math: Locale.Text("Math"), text: Locale.Text("Text"),
            data: Locale.Text("Data table"), matrix: Locale.Text("Matrix"),
            table: Locale.Text("Table"), image: Locale.Text("Image"),
            plot: Locale.Text("Plot"), plot3d: Locale.Text("3D plot"),
            solve: Locale.Text("Solve block"),
            ode: Locale.Text("Differential equation")
        };
        return names[type] || type || Locale.Text("Region");
    }

    static sourceOf(region) {
        if (region.type === "data")
            return Locale.Text("CSV table");
        if (region.type === "image")
            return region.alt || Locale.Text("Image");
        if (region.type === "table")
            return Locale.Text("A table of {0} rows",
                               region.rows ? region.rows.length : 0);
        return (region.source || "").trim();
    }

    /* The analysis as rows: a section, a head, a sentence, or a label with its
     * formulas.  Each formula is the paper's source when StepSource reads it;
     * the text after \1 in an item (a note) stays text. */
    static analysisItems(region, quantity) {
        if (region.type !== "math")
            return [];
        if (typeof GiacFlow === "undefined" || !GiacFlow.Available)
            return [{ text: Locale.Text("The giacflow library is not available.") }];
        if (quantity)
            return [{ text: Locale.Text("The step engine has no units: no analysis for this one.") }];
        const source = StepSource.engine(StepSource.expanded(
            new Regex(/=\s*$/).Replace(region.source || "", "").trim()));
        if (source === null)
            return [{ text: Locale.Text("The paper solves this one: the engine has no analysis for it.") }];
        let result;
        try {
            result = GiacFlow.Analyze(source);
        } catch (error) {
            return [{ text: String(error.message || error) }];
        }
        if (!result.ok)
            return [{ text: Locale.Text("No analysis for this one.") },
                    { text: result.error || "" }];
        const items = [];
        for (const line of result.lines) {
            if (line.kind === 0)
                items.push({ section: line.text || "" });
            else if (line.kind === 1)
                items.push({ text: line.text || "",
                             formulas: FactsForm.formulas(line.math) });
            else if (line.kind === 2)
                items.push({ head: line.text || "" });
            else if (line.kind === 3)
                items.push({ formulas: FactsForm.formulas(line.math) });
        }
        return items;
    }

    static formulas(math) {
        const out = [];
        const parts = String(math || "").split("\n");
        for (const part of parts) {
            const pieces = part.split("\u0001");
            const formula = (pieces[0] || "").trim();
            const after = (pieces[1] || "").trim();
            if (formula) {
                const source = StepSource.source(formula);
                out.push(source !== null ? { source: source } : { text: formula });
            }
            if (after)
                out.push({ text: after });
        }
        return out;
    }

    measure(items) {
        let height = 0;
        for (const item of items) {
            if (item.section || item.head)
                height += 18;
            if (item.text)
                height += 16;
            for (const formula of item.formulas || []) {
                if (formula.source) {
                    const box = MathLayout.layout(formula.source, null, this.styles);
                    height += (box ? box.h : 18) + 6;
                } else {
                    height += 16;
                }
            }
        }
        return height;
    }

    AnalysisView_Draw(p, width, height) {
        let y = 4;
        for (const item of this.analysisItems || []) {
            if (item.section) {
                p.Font = "Sans Bold 9";
                p.Text(item.section, 6, y);
                y += 18;
            }
            if (item.head) {
                p.Font = "Sans 9";
                p.Text(item.head, 6, y);
                y += 18;
            }
            if (item.text) {
                p.Font = "Sans 9";
                p.Text(item.text, 6, y);
                y += 16;
            }
            for (const formula of item.formulas || []) {
                if (formula.source) {
                    const box = MathLayout.layout(formula.source,
                                                  MathLayout.painterMeasure(p),
                                                  this.styles);
                    if (!box)
                        continue;
                    MathLayout.drawBox(p, box, 18, y, width - 24, box.h);
                    y += box.h + 6;
                } else if (formula.text) {
                    p.Font = "Sans 9";
                    p.Text(formula.text, 18, y);
                    y += 16;
                }
            }
        }
    }

    static expression(region) {
        return new Regex(/=\s*$/).Replace(region.source || "", "").trim();
    }

    next(kind) {
        if (this.actions && this.actions[kind])
            this.actions[kind](FactsForm.expression(this.region));
        this.Close();
    }

    BtnDerivative_Click() { this.next("derivative"); }
    BtnIntegral_Click()   { this.next("integral"); }
    BtnPlot_Click()       { this.next("plot"); }

    BtnSteps_Click() {
        this.Close();
        if (this.region)
            StepsForm.show(this.region, this.actions, this.styles, this.defined);
    }

    BtnClose_Click() {
        this.Close();
    }
}
