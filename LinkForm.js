/*
 * Link -- the address of a run of prose.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A web or mail address, a `#tag` of a region in this paper or a `#page:N`.
 * The tags are offered as a list, since a tag is a name a person must
 * otherwise remember.  An empty address removes the link.
 */
"use strict";

export class LinkForm extends Form {

    static edit(text, current, tags, known, onAccept, papers, folder) {
        const dlg = new LinkForm();
        dlg.onAccept = onAccept;
        dlg.tags = tags || [];
        dlg.known = known || dlg.tags;
        dlg.papers = Array.isArray(papers) ? papers.slice() : [];
        dlg.folder = folder || "";
        dlg.Modal = true;
        const shown = String(text || "");
        dlg.Selection.Text = shown.length > 80
                           ? shown.slice(0, 77) + "…" : shown;
        dlg.Address.Text = current || "";
        dlg.Tags.Items = [Locale.Text("(type an address)")]
            .concat(dlg.tags.map((tag) => "#" + tag))
            .concat(dlg.papers);
        dlg.Tags.Index = 0;
        dlg.Hint.Text = Locale.Text("Leave the address empty to remove the link.");
        dlg.Show();
        Timer.After(60, () => dlg.Address.SetFocus());
        return dlg;
    }

    Address_Change() {
        this.Hint.Text = Locale.Text("Leave the address empty to remove the link.");
    }

    Address_Activate() { this.BtnOk_Click(); }

    Tags_Select() {
        const index = this.Tags.Index || 0;
        if (index > 0) {
            this.Address.Text = this.Tags.Items[index];
            this.Address.SetFocus();
        }
    }

    BtnOk_Click() {
        let address = String(this.Address.Text || "").trim();
        if (address) {
            if (address[0] === "#") {
                const page = new Regex(/^#page:(\d+)$/).Match(address);
                if (page && Number(page.Group(1)) >= 1) {
                    /* a page link */
                } else if (!new Regex(/^#\S/).IsMatch(address) ||
                           this.known.indexOf(address.slice(1)) < 0) {
                    this.Hint.Text = Locale.Text("There is no region tagged {0}.",
                                                 address);
                    return;
                }
            } else if (!new Regex(/^[A-Za-z][A-Za-z0-9+.-]*:/).IsMatch(address) &&
                       new Regex(/\.mpaper(?:#.*)?$/i).IsMatch(address)) {
                const paper = Document.paperLink(address);
                if (!paper) {
                    this.Hint.Text = Locale.Text(
                        "Write a relative paper link, like getting-started.mpaper or other.mpaper#page:2");
                    return;
                }
                if (this.folder &&
                    !File.Exists(Path.Join(this.folder, paper.path))) {
                    this.Hint.Text = Locale.Text("There is no paper {0} beside this one.",
                                                 paper.path);
                    return;
                }
            } else {
                if (!new Regex(/^[A-Za-z][A-Za-z0-9+.-]*:/).IsMatch(address))
                    address = "https://" + address;
                if (!new Regex(/^(https?:\/\/|mailto:)/i).IsMatch(address)) {
                    this.Hint.Text = Locale.Text(
                        "Write https://…, mailto:…, #tag or #page:3.");
                    return;
                }
            }
        }
        const accept = this.onAccept;
        this.Close();
        if (accept)
            accept(address);
    }

    BtnCancel_Click() { this.Close(); }
}
