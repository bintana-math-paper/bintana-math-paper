/*
 * Equation format -- the Math Styles of Chapter 4.
 *
 * Variables, Constants and Math Text Font are the three styles the guide
 * makes permanent; any number of user styles can be made, renamed and
 * deleted.  Units is a fourth, optional one: until it is changed a unit is
 * drawn as a name; its font can make units upright and the color row, with
 * Units chosen, gives them a color of their own.  Delete puts both back.  The document keeps the font of each style and one equation color;
 * a region keeps the style worn by a name or a number, so `x` in Vectors is
 * drawn in Vectors while the rest of the formula keeps Variables.
 *
 * Selecting a style with a name selected on the sheet assigns it to that
 * name, which is what Mathcad's drop-down does.  The font button changes the
 * style itself, for every name wearing it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class EquationForm extends Form {

    /*
     * EquationForm.edit(document, target, onChanged, onClosed)
     *
     * `target` is { region, names, numbers, style }: the math region the
     * editing lines were in, the names and numbers they covered, and the
     * style of the first of them.  `onChanged` is called after every edit so
     * the paper redraws; `onClosed` once, so one undo step can record them
     * all.
     */
    static edit(document, target, onChanged, onClosed) {
        const dlg = new EquationForm();

        dlg.document = document;
        dlg.target = target || { region: null, names: [], numbers: [],
                                 style: "Variables" };
        dlg.onChanged = onChanged;
        dlg.onClosed = onClosed;
        dlg.current = dlg.target.style || "Variables";
        dlg.closed = false;
        dlg.syncing = true;
        dlg.fontLocked = false;
        dlg.fontTimer = null;
        dlg.Text = Locale.Text("Equation format");
        dlg.Modal = true;

        dlg.fillStyles();
        dlg.fillFields();
        dlg.syncing = false;
        dlg.Show();
        dlg.StyleList.SetFocus();
        return dlg;
    }

    styles() {
        const names = ["Variables", "Constants", "Math Text Font", "Units"];
        const styles = this.document.mathStyles || {};
        const user = styles.user || {};
        for (const key in user)
            if (names.indexOf(key) < 0)
                names.push(key);
        return names;
    }

    static styleLabel(name) {
        if (name === "Variables") return Locale.Text("Variables");
        if (name === "Constants") return Locale.Text("Constants");
        if (name === "Math Text Font") return Locale.Text("Math Text Font");
        if (name === "Units") return Locale.Text("Units");
        return name;
    }

    fillStyles() {
        const names = this.styles();
        let at = names.indexOf(this.current);
        if (at < 0) {
            this.current = "Variables";
            at = 0;
        }
        this.syncing = true;
        StyleList.Items = names.map((name) => EquationForm.styleLabel(name));
        StyleList.Index = at;
        this.syncing = false;
    }

    spec(name) {
        const styles = this.document.mathStyles;
        if (!styles)
            return null;
        if (name === "Variables")
            return styles.variables;
        if (name === "Constants")
            return styles.constants;
        if (name === "Math Text Font")
            return styles.text;
        if (name === "Units")
            return styles.units || styles.variables;
        return styles.user ? styles.user[name] : null;
    }

    setSpec(name, spec) {
        const styles = this.document.mathStyles;
        if (!styles)
            return;
        if (name === "Variables")
            styles.variables = spec;
        else if (name === "Constants")
            styles.constants = spec;
        else if (name === "Math Text Font")
            styles.text = spec;
        else if (name === "Units")
            styles.units = spec;
        else
            styles.user[name] = spec;
    }

    isUser(name) {
        return name !== "Variables" && name !== "Constants" &&
               name !== "Math Text Font" && name !== "Units";
    }

    fillFields() {
        const name = this.current;
        this.syncing = true;
        TxtName.Text = this.isUser(name) ? name : "";
        TxtName.Enabled = this.isUser(name);
        const styles = this.document.mathStyles || {};
        const units = name === "Units";
        BtnDelete.Enabled = this.isUser(name) ||
                            (units && !!(styles.units || styles.unitColor));
        const spec = this.spec(name) || Document.defaultMathStyles().variables;
        FontValue.Value = Document.fontValue(spec);
        LblColor.Text = Locale.Text(units ? "Unit color" : "Equation color");
        ColValue.Value = (units ? styles.unitColor : "") || styles.color ||
                         "#333333";
        const how = this.document.mathStyles
                  ? this.document.mathStyles.multiplication : "dot";
        Multiply.Index = how === "times" ? 1 : how === "space" ? 2 : 0;
        this.syncing = false;
        /* GTK may report the description it settled on after the setter
         * returns (a family with no italic face comes back as Regular);
         * that report is not a person changing the font, so it must not
         * overwrite the style it was just asked to show. */
        this.fontLocked = true;
        if (this.fontTimer)
            this.fontTimer.Stop();
        this.fontTimer = Timer.After(120, () => {
            this.fontTimer = null;
            this.fontLocked = false;
        });
        Preview.Redraw();
    }

    changed() {
        if (this.onChanged)
            this.onChanged();
    }

    /* Choosing a style applies it to the name or number the sheet had
     * selected; with nothing selected the document styles are just edited. */
    assign(name) {
        const region = this.target.region;
        /* Units is where a formula writes a unit, not a style a name wears */
        if (!region || region.type !== "math" || name === "Units")
            return;
        if (this.target.names.length) {
            if (!region.nameStyles)
                region.nameStyles = {};
            for (let i = 0; i < this.target.names.length; i++) {
                const key = this.target.names[i];
                if (name === "Variables")
                    delete region.nameStyles[key];
                else
                    region.nameStyles[key] = name;
            }
        }
        if (this.target.numbers.length) {
            if (!region.numberStyles)
                region.numberStyles = {};
            for (let i = 0; i < this.target.numbers.length; i++) {
                const key = this.target.numbers[i];
                if (name === "Constants")
                    delete region.numberStyles[key];
                else
                    region.numberStyles[key] = name;
            }
        }
        this.changed();
    }

    StyleList_Select() {
        if (this.syncing)
            return;
        this.commitName();
        const names = this.styles();
        const name = names[StyleList.Index] || "Variables";
        this.assign(name);
        this.current = name;
        this.fillFields();
    }

    FontValue_Change() {
        if (this.syncing || this.fontLocked)
            return;
        const spec = Document.styleFromFont(FontValue.Value, this.spec(this.current));
        this.setSpec(this.current, spec);
        this.fillFields();
        this.changed();
    }

    /* The field is typed freely: renaming on every keystroke would rebuild
     * the list and put the caret back under the first letter, spelling the
     * new name backwards.  The name is taken on Enter, on leaving the field,
     * on choosing another style, or when the dialog closes. */
    TxtName_Change() {
        if (this.syncing || !this.isUser(this.current))
            return;
        this.pendingName = TxtName.Text;
    }

    TxtName_Activate() {
        this.commitName();
    }

    TxtName_LostFocus() {
        this.commitName();
    }

    commitName() {
        if (this.syncing || !this.isUser(this.current))
            return;
        const text = this.pendingName === undefined ? TxtName.Text
                                                    : this.pendingName;
        this.pendingName = undefined;
        const wanted = Document.styleName(text);
        const styles = this.document.mathStyles;
        if (!wanted || wanted === this.current || styles.user[wanted]) {
            this.syncing = true;
            TxtName.Text = this.current;
            this.syncing = false;
            return;
        }
        const old = this.current;
        styles.user[wanted] = styles.user[old];
        delete styles.user[old];
        this.renameReferences(old, wanted);
        this.current = wanted;
        this.fillStyles();
        this.fillFields();
        this.changed();
    }

    renameReferences(old, wanted, numbersWanted) {
        if (numbersWanted === undefined)
            numbersWanted = wanted;
        const regions = this.document.regions || [];
        for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            if (region.nameStyles)
                for (const name in region.nameStyles)
                    if (region.nameStyles[name] === old)
                        region.nameStyles[name] = wanted;
            if (region.numberStyles)
                for (const number in region.numberStyles)
                    if (region.numberStyles[number] === old)
                        region.numberStyles[number] = numbersWanted;
        }
    }

    BtnNew_Click() {
        this.commitName();
        const styles = this.document.mathStyles;
        if (!styles.user)
            styles.user = {};
        let n = 1;
        while (styles.user["User " + n])
            n++;
        const name = "User " + n;
        styles.user[name] = {
            family: styles.variables.family,
            size: styles.variables.size,
            bold: styles.variables.bold,
            italic: styles.variables.italic
        };
        this.current = name;
        this.assign(name);
        this.fillStyles();
        this.fillFields();
        this.changed();
        Timer.After(0, () => {
            TxtName.SetFocus();
            TxtName.Select(0, name.length);
        });
    }

    BtnDelete_Click() {
        this.commitName();
        if (this.current === "Units") {
            delete this.document.mathStyles.units;
            delete this.document.mathStyles.unitColor;
            this.fillFields();
            this.changed();
            return;
        }
        if (!this.isUser(this.current))
            return;
        const name = this.current;
        delete this.document.mathStyles.user[name];
        this.renameReferences(name, "Variables", "Constants");
        this.target.names = [];
        this.target.numbers = [];
        this.current = "Variables";
        this.fillStyles();
        this.fillFields();
        this.changed();
    }

    Multiply_Select() {
        if (this.syncing)
            return;
        this.document.mathStyles.multiplication =
            ["dot", "times", "space"][Multiply.Index || 0];
        Preview.Redraw();
        this.changed();
    }

    ColValue_Change() {
        if (this.syncing)
            return;
        if (this.current === "Units") {
            this.document.mathStyles.unitColor = ColValue.Value || "";
            BtnDelete.Enabled = true;
        } else
            this.document.mathStyles.color = ColValue.Value || "#333333";
        Preview.Redraw();
        this.changed();
    }

    BtnColorReset_Click() {
        if (this.current === "Units")
            delete this.document.mathStyles.unitColor;
        else
            this.document.mathStyles.color = "#333333";
        this.fillFields();
        this.changed();
    }

    BtnClose_Click() {
        this.commitName();
        this.Close();
    }

    Form_Close() {
        if (this.closed)
            return;
        this.commitName();
        this.closed = true;
        if (this.onClosed)
            this.onClosed();
    }

    Preview_Draw(p, width, height) {
        p.Color = "#e8e8e8";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        p.Color = "#c0c0c0";
        p.LineWidth = 1;
        p.Rectangle(0, 0, width, height);
        p.Stroke();

        const style = Document.mathStyleFor(this.target.region,
                                            this.document.mathStyles);
        const units = this.current === "Units";
        if (this.current && this.current !== "Variables" && !units)
            style.names["x"] = this.current;
        p.Color = "#666666";
        p.Font = "Cantarell 8";
        p.Text(units ? "units after a number, under a quantity or after to"
                     : "x wears " + this.current, 10, 14);
        MathLayout.draw(p, 12, 26, "x + 2 = 5", width - 24, 34, style);
        MathLayout.draw(p, 12, 62, "f(x) := a * x^2 + 1", width - 24, 34, style);
        MathLayout.draw(p, 12, 98, "F := 3 kg m/s^2", width - 24, 36, style);
    }
}
