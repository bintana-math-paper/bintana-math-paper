/*
 * Table of contents -- its heading, and nothing else: the entries are the
 * paper's title and headings, generated where the region is drawn.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class TocForm extends Form {

    static edit(current, onAccept) {
        const dlg = new TocForm();
        dlg.onAccept = onAccept;
        dlg.Modal = true;
        dlg.TocTitle.Text = Document.tocTitleValue(current);
        dlg.Show();
        Timer.After(60, () => {
            dlg.TocTitle.SetFocus();
            dlg.TocTitle.SelectAll();
        });
        return dlg;
    }

    TocTitle_Activate() { this.BtnOk_Click(); }

    BtnOk_Click() {
        const title = Document.tocTitleValue(this.TocTitle.Text);
        const accept = this.onAccept;
        this.Close();
        if (accept)
            accept(title);
    }

    BtnCancel_Click() { this.Close(); }
}
