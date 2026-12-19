/*
 * TableForm -- a table region's settings: its name, whether the first row
 * names the columns, borders, alignment and text style.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The cells are edited on the sheet (`TableRegion`); this is what belongs
 * to the whole table.
 */
"use strict";

export class TableForm extends Form {

    static edit(region, textStyles, onChanged) {
        const dlg = new TableForm();
        dlg.region = region;
        dlg.onChanged = onChanged;
        dlg.Text = Locale.Text("Table settings");
        dlg.Modal = true;
        dlg.fill(region, textStyles);
        dlg.Show();
        dlg.TxtName.SetFocus();
        return dlg;
    }

    fill(region, textStyles) {
        this.TxtName.Text = region.name || "";
        this.Header.Active = region.header === true;
        this.Borders.Active = region.border !== false;

        this.alignNames = ["left", "center", "right"];
        this.AlignList.Items = [Locale.Text("Left"), Locale.Text("Center"), Locale.Text("Right")];
        let align = this.alignNames.indexOf(region.align);
        this.AlignList.Index = align < 0 ? 0 : align;

        const names = Document.textStyleNames(textStyles);
        this.styleNames = names;
        this.StyleList.Items = Document.textStyleLabels(names);
        let style = names.indexOf(region.style || "body");
        this.StyleList.Index = style < 0 ? Math.max(0, names.indexOf("body")) : style;

        /* an imported table's file: kept for Reload, or forgotten */
        const origin = region.origin;
        this.LblOrigin.Visible = this.KeepOrigin.Visible = !!origin;
        if (origin) {
            this.KeepOrigin.Text = Locale.Text("Reload from {0}", origin.path) +
                (origin.sheet ? " · " + origin.sheet : "") + (origin.range ? " · " + origin.range : "");
            this.KeepOrigin.Active = true;
        }
    }

    BtnOk_Click() {
        if (!this.region)
            return;
        const name = String(this.TxtName.Text || "").trim();
        if (name && !Tabular.nameOk(name)) {
            this.LblProblem.Text = Locale.Text("{0} is not a name the paper can use.", name);
            this.LblProblem.Visible = true;
            this.TxtName.SetFocus();
            return;
        }
        if (name)
            this.region.name = name;
        else
            delete this.region.name;
        this.region.header = this.Header.Active === true;
        this.region.border = this.Borders.Active === true;
        this.region.align = this.alignNames[this.AlignList.Index] || "left";
        this.region.style = this.styleNames[this.StyleList.Index] || "body";
        if (this.region.origin && this.KeepOrigin.Active !== true)
            delete this.region.origin;
        if (this.onChanged)
            this.onChanged();
        this.Close();
    }

    TxtName_Change() {
        this.LblProblem.Visible = false;
    }

    BtnCancel_Click() {
        this.Close();
    }
}
