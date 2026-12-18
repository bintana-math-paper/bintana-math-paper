/*
 * MathField -- a formula field for a dialog: the paper's 2D editor
 * (`MathRegion`) with its formula tools only, no result and no region
 * buttons.  What the 2D editor reads is edited as 2D math; anything else
 * (a list, ranges after a comma) stays the linear source with its preview,
 * and the 2D button goes back and forth as on the sheet.
 *
 * `field.view` is the widget to add to the dialog; `field.Text` is the
 * linear source.  Assigning it loads the field without calling `onChange`;
 * every edit after that, in 2D or in the linear source, calls
 * `onChange(text)` once.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class MathField {

    /* `document` gives the paper's math styles; `options.onChange(text)` is
     * called on every edit, `options.onEscape` on Escape in the 2D editor
     * (a dialog's Cancel), `options.onReturn` on Return. */
    constructor(document, options) {
        const opts = options || {};
        const view = new MathRegion();
        view.HExpand = true;
        view.Margin = 0;
        view.Spacing = 2;
        view.mathStyles = document ? document.mathStyles : null;
        view.textStyles = document ? document.textStyles : null;
        view.onDefinition = () => {};
        view.onBareEscape = opts.onEscape || null;
        view.onCommit = opts.onReturn || null;
        view.onChange = () => this.report();
        view.onSource = () => this.report();
        this.view = view;
        this.onChange = opts.onChange || null;
        this.loading = false;
        this.last = "";
        this.Text = "";
    }

    get Text() { return String(this.view.Input.Text || ""); }

    set Text(value) {
        const view = this.view;
        this.loading = true;
        view.data = { type: "math", source: String(value || "") };
        view.Load(view.data);
        this.last = this.Text;
        this.loading = false;
        MathField.bare(view);
    }

    SetFocus() { this.view.SetFocusHere(); }

    /* Report the source once per change: the 2D editor writes it into its
     * linear box, which may raise Change for the same text. */
    report() {
        if (this.loading)
            return;
        const text = this.Text;
        if (text === this.last)
            return;
        this.last = text;
        if (this.onChange)
            this.onChange(text);
    }

    /* The region's own buttons and its result are the sheet's. */
    static bare(view) {
        for (const name of ["Kind", "BtnLatex", "BtnMathml", "Pick",
                            "BtnCopyRegion", "BtnDuplicate", "BtnRemove"])
            view[name].Visible = false;
        view.Output.Visible = false;
        view.ResultView.Visible = false;
    }
}
