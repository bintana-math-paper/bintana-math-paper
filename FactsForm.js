/*
 * "What is this?" -- a region's kind, its source and result, the quantity of a
 * result, and (with the optional `giac` library) the analysis of a function:
 * domain, intercepts, symmetry, asymptotes and holes, monotonicity, extrema,
 * concavity and inflection points.  DeltaCE's card is the model; here the
 * facts are the paper's own and the analysis is FlowCE's analyze.cc.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class FactsForm extends Form {

    static show(region, actions) {
        const dlg = new FactsForm();
        dlg.Modal = true;
        dlg.region = region;
        dlg.actions = actions || null;
        dlg.Kind.Text = FactsForm.kindOf(region.type);
        dlg.RegionSource.Text = FactsForm.sourceOf(region);
        dlg.Result.Text = region.result ? "Result: " + region.result : "";
        const quantity = typeof Engine !== "undefined"
                       ? Engine.resultQuantity(region.result) : "";
        dlg.Quantity.Text = quantity ? "Quantity: " + quantity : "";
        dlg.Analysis.Text = FactsForm.analysis(region);
        const math = region.type === "math";
        dlg.BtnSteps.Visible = math && typeof Giac !== "undefined" && Giac.Available;
        dlg.BtnDerivative.Visible = math && dlg.actions && dlg.actions.derivative;
        dlg.BtnIntegral.Visible = math && dlg.actions && dlg.actions.integral;
        dlg.BtnPlot.Visible = math && dlg.actions && dlg.actions.plot;
        dlg.Show();
        return dlg;
    }

    static kindOf(type) {
        const names = {
            math: "Math", text: "Text", data: "Data table",
            matrix: "Matrix", table: "Table", image: "Image",
            plot: "Plot", plot3d: "3D plot", solve: "Solve block",
            ode: "Differential equation"
        };
        return names[type] || type || "Region";
    }

    static sourceOf(region) {
        if (region.type === "data")
            return "CSV table";
        if (region.type === "image")
            return region.alt || "Image";
        if (region.type === "table")
            return "A table of " + (region.rows ? region.rows.length : 0) + " rows";
        return (region.source || "").trim();
    }

    /* The analysis of a function, as the engine's lines: a section title, a
     * row (a label and its math) or a sentence.  Empty when the region is not
     * a function or the library is absent. */
    static analysis(region) {
        if (region.type !== "math")
            return "";
        if (typeof Giac === "undefined" || !Giac.Available)
            return "The giac library is not available.";
        const source = StepSource.expanded(
            new Regex(/=\s*$/).Replace(region.source || "", "").trim());
        let result;
        try {
            result = Giac.Analyze(source);
        } catch (error) {
            return String(error.message || error);
        }
        if (!result.ok)
            return "No analysis for this one." + (result.error ? "\n" + result.error : "");
        const lines = [];
        for (const line of result.lines) {
            let math = String(line.math || "");
            math = new Regex(/\u0001/).Replace(math, " ");
            math = new Regex(/\n/).Replace(math, ", ");
            math = math.trim();
            if (line.kind === 0)
                lines.push((lines.length ? "\n" : "") + line.text);
            else if (line.kind === 1)
                lines.push((line.text ? line.text + (math ? ": " : "") : "") + math);
            else if (line.kind === 2)
                lines.push(line.text);
            else if (math)
                lines.push(math);
        }
        return lines.join("\n") || "No analysis for this one.";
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
            StepsForm.show(this.region);
    }

    BtnClose_Click() {
        this.Close();
    }
}
