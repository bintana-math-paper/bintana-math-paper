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
 * Several fields in one panel share a `MathTools` bar instead of a bar each
 * (`options.tools`): the bar acts on the field the focus was in last.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class MathField {

    /* `document` gives the paper's math styles; `options.onChange(text)` is
     * called on every edit, `options.onEscape` on Escape in the 2D editor
     * (a dialog's Cancel), `options.onReturn` on Return; `options.tools`, a
     * `MathTools`, takes the place of the field's own bar. */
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
        this.tools = opts.tools || null;
        /* the caret only where the focus is, and the tools follow it */
        view.quietCaret = true;
        view.On("GotFocus", () => {
            view.MathCanvas.Redraw();
            if (this.tools)
                this.tools.use(this);
        });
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
        if (this.tools) {
            view.Header.Visible = false;
            this.tools.update();
        }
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

/* The formula tools of a panel of fields: one bar over them, acting on the
 * field the focus was in last -- the sheet's palette does the same for the
 * region being edited.  Its buttons take no focus, so the field keeps it. */
export class MathTools {

    constructor() {
        const bar = new Panel();
        bar.Arrangement = "Horizontal";
        bar.Spacing = 2;
        bar.HAlign = "Fill";
        this.bar = bar;
        this.target = null;
        const tools = [
            ["a/b", "BtnFraction_Click", Locale.Text("Put the selected term over an empty denominator")],
            ["x²", "BtnPower_Click", Locale.Text("Raise the selected term to a power")],
            ["√", "BtnRoot_Click", Locale.Text("Put the selected term under a square root")],
            ["∫", "BtnIntegral_Click", Locale.Text("Insert an integral")],
            ["∑", "BtnSum_Click", Locale.Text("Insert a sum")],
            ["↶", "BtnEditUndo_Click", Locale.Text("Undo the last 2D edit")],
            ["↷", "BtnEditRedo_Click", Locale.Text("Redo the last 2D edit")]
        ];
        this.buttons = [];
        for (const tool of tools) {
            const button = new Button();
            button.Text = tool[0];
            button.Tooltip = tool[2];
            button.Style = "flat";
            button.Focusable = false;
            button.On("Click", () => this.run(tool[1]));
            bar.Add(button);
            this.buttons.push(button);
        }
        const room = new Label();
        room.HExpand = true;
        bar.Add(room);
        const mode = new Button();
        mode.Style = "flat";
        mode.Focusable = false;
        mode.On("Click", () => this.run("Btn2D_Click"));
        bar.Add(mode);
        this.mode = mode;
        this.update();
    }

    /* The field the tools act on from now. */
    use(field) {
        this.target = field;
        this.update();
    }

    run(handler) {
        const field = this.target;
        if (!field)
            return;
        field.view[handler]();
        field.SetFocus();
        this.update();
    }

    /* The 2D tools only on a 2D formula; the button says where it goes. */
    update() {
        const view = this.target ? this.target.view : null;
        const twoD = !!view && view.mode === "2d";
        for (const button of this.buttons)
            button.Enabled = twoD;
        this.mode.Enabled = !!view;
        this.mode.Text = twoD ? Locale.Text("Text") : "2D";
        this.mode.Tooltip = twoD ? Locale.Text("Switch to the linear source editor")
                                 : Locale.Text("Edit this formula as 2D math");
    }
}
