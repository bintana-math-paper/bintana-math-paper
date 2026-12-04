/*
 * TableForm -- edit a table region's rows, header, alignment and style.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * One line in the editor is one row; cells are separated by `|`.  The
 * region keeps `rows` as an array of string arrays, so a table can also be
 * written directly in the document.
 */
"use strict";

export class TableForm extends Form {

    static edit(region, textStyles, onChanged) {
        const dlg = new TableForm();
        dlg.region = region;
        dlg.onChanged = onChanged;
        dlg.Text = "Table settings";
        dlg.Modal = true;
        dlg.fill(region, textStyles);
        dlg.Show();
        dlg.RowsText.SetFocus();
        return dlg;
    }

    fill(region, textStyles) {
        const rows = region.rows || [];
        this.RowsText.Text = rows.map((row) => row.join(" | ")).join("\n");
        this.Header.Active = region.header === true;
        this.Borders.Active = region.border !== false;

        this.AlignList.Items = ["left", "center", "right"];
        let align = this.AlignList.Items.indexOf(region.align);
        this.AlignList.Index = align < 0 ? 0 : align;

        const names = Document.textStyleNames(textStyles);
        this.StyleList.Items = names;
        let style = names.indexOf(region.style || "body");
        this.StyleList.Index = style < 0 ? 0 : style;
    }

    BtnOk_Click() {
        if (!this.region)
            return;
        const lines = String(this.RowsText.Text || "").split("\n");
        const rows = [];
        for (let i = 0; i < lines.length; i++) {
            if (!lines[i].length)
                continue;
            rows.push(lines[i].split("|").map((cell) => cell.trim()));
        }
        this.region.rows = rows;
        this.region.header = this.Header.Active === true;
        this.region.border = this.Borders.Active === true;
        this.region.align = this.AlignList.Items[this.AlignList.Index] || "left";
        this.region.style = this.StyleList.Items[this.StyleList.Index] || "body";
        if (this.onChanged)
            this.onChanged();
        this.Close();
    }

    BtnCancel_Click() {
        this.Close();
    }
}
