/*
 * Text styles -- the three defaults and the styles derived from them.
 *
 * body, heading and title always exist.  Any number of other styles can be
 * made; each starts derived from the selected one and may change its base or
 * its font.  A text region picks a style in its own header, so editing a
 * style here changes every region that wears it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class TextStyleForm extends Form {

    static edit(document, onAccept) {
        const dlg = new TextStyleForm();

        dlg.document = document;
        dlg.onAccept = onAccept;
        dlg.styles = Document.textStylesValue(document.textStyles);
        dlg.current = "body";
        dlg.pendingName = null;
        dlg.closed = false;
        dlg.syncing = true;
        dlg.fontLocked = true;
        dlg.Text = Locale.Text("Text styles");
        dlg.Modal = true;

        dlg.fillStyles();
        dlg.fillFields();
        dlg.Show();
        Timer.After(140, () => {
            dlg.syncing = false;
            dlg.fontLocked = false;
        });
        return dlg;
    }

    names() {
        return Document.textStyleNames(this.styles);
    }

    resolved(name) {
        return Document.textStylesResolved(this.styles)[name] ||
               Document.defaultTextStyles().body;
    }

    isCustom(name) {
        return !Document.builtinTextStyleName(name);
    }

    fillStyles() {
        const names = this.names();
        let at = names.indexOf(this.current);
        if (at < 0) {
            this.current = "body";
            at = Math.max(0, names.indexOf("body"));
        }
        this.syncing = true;
        StyleList.Items = Document.textStyleLabels(names);
        StyleList.Index = at;
        this.syncing = false;
    }

    fillFields() {
        const names = this.names();
        const custom = this.isCustom(this.current);
        this.syncing = true;
        TxtName.Text = this.current;
        TxtName.Enabled = custom;
        BtnDelete.Enabled = custom;
        const bases = ["None"];
        for (let i = 0; i < names.length; i++)
            if (names[i] !== this.current)
                bases.push(names[i]);
        this.baseNames = bases;
        BaseStyle.Items = Document.textStyleLabels(bases);
        const base = this.styles[this.current].base;
        BaseStyle.Index = base ? Math.max(0, bases.indexOf(base)) : 0;
        BaseStyle.Enabled = custom;
        FontValue.Value = Document.fontValue(this.resolved(this.current));
        this.syncing = false;
        Preview.Redraw();
    }

    commitName() {
        if (!this.isCustom(this.current))
            return;
        const text = this.pendingName === undefined ? TxtName.Text
                                                    : this.pendingName;
        this.pendingName = null;
        const wanted = Document.customTextStyleName(text);
        if (!wanted || wanted === this.current || this.styles[wanted]) {
            this.syncing = true;
            TxtName.Text = this.current;
            this.syncing = false;
            return;
        }
        const old = this.current;
        this.styles[wanted] = this.styles[old];
        delete this.styles[old];
        this.renameReferences(old, wanted);
        this.current = wanted;
        this.fillStyles();
        this.fillFields();
    }

    renameReferences(old, wanted) {
        const regions = this.document.regions || [];
        for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            if (region.type === "text" && region.style === old)
                region.style = wanted;
        }
    }

    StyleList_Select() {
        if (this.syncing)
            return;
        this.commitName();
        const names = this.names();
        this.current = names[StyleList.Index] || "body";
        this.fillFields();
    }

    TxtName_Change() {
        if (this.syncing || !this.isCustom(this.current))
            return;
        this.pendingName = TxtName.Text;
    }

    TxtName_Activate() { this.commitName(); }
    TxtName_LostFocus() { this.commitName(); }

    BaseStyle_Select() {
        if (this.syncing || !this.isCustom(this.current))
            return;
        const base = this.baseNames[BaseStyle.Index] || "None";
        if (base === "None")
            delete this.styles[this.current].base;
        else
            this.styles[this.current].base = base;
        Preview.Redraw();
    }

    FontValue_Change() {
        if (this.syncing || this.fontLocked)
            return;
        const spec = Document.styleFromFont(FontValue.Value,
                                            this.resolved(this.current));
        const entry = this.styles[this.current];
        const base = entry.base ? this.resolved(entry.base) : null;
        if (!base) {
            entry.family = spec.family;
            entry.size = spec.size;
            entry.bold = spec.bold;
            entry.italic = spec.italic;
        } else {
            /* Only what differs from the base is stored, so a derived style
             * keeps following the fields it did not change. */
            const fields = ["family", "size", "bold", "italic"];
            for (let i = 0; i < fields.length; i++) {
                const key = fields[i];
                if (spec[key] === base[key])
                    delete entry[key];
                else
                    entry[key] = spec[key];
            }
        }
        Preview.Redraw();
    }

    BtnNew_Click() {
        this.commitName();
        const names = this.names();
        let n = 1;
        while (this.styles["User " + n])
            n++;
        const name = "User " + n;
        this.styles[name] = { base: this.current };
        this.current = name;
        this.fillStyles();
        this.fillFields();
        Timer.After(0, () => {
            TxtName.SetFocus();
            TxtName.Select(0, name.length);
        });
    }

    BtnDelete_Click() {
        this.commitName();
        if (!this.isCustom(this.current))
            return;
        const old = this.current;
        const base = this.styles[old].base || "body";
        delete this.styles[old];
        this.renameReferences(old, base);
        this.current = this.styles[base] ? base : "body";
        this.fillStyles();
        this.fillFields();
    }

    BtnOk_Click() {
        this.commitName();
        if (this.document)
            this.document.textStyles = Document.textStylesValue(this.styles);
        if (this.onAccept)
            this.onAccept();
        this.Close();
    }

    BtnCancel_Click() {
        this.Close();
    }

    Preview_Draw(p, width, height) {
        p.Color = "#f6f6f6";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        p.Color = "#d0d0d0";
        p.LineWidth = 1;
        p.Rectangle(0, 0, width, height);
        p.Stroke();

        p.Color = "#666666";
        p.Font = "Cantarell 8";
        const raw = this.styles[this.current] || {};
        p.Text(this.current +
               (raw.base ? "  ·  based on " + raw.base : ""), 10, 14);

        p.Color = "#222222";
        p.Font = Document.fontValue(this.resolved(this.current));
        p.Text("The quick brown fox jumps over the lazy dog.", 14, 54);
        p.Text("A second line in the same style.", 14, 84);
    }
}
