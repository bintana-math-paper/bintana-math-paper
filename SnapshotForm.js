/*
 * SnapshotForm -- named sets of tagged regions, exported as PNG images
 * beside the paper.  The list and the selected set's name, tags and auto
 * flag are edited here; OK commits them in one undo step through
 * PaperSnapshots.saveList.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SnapshotForm extends Form {

    static open(form) {
        const dlg = new SnapshotForm();
        dlg.form = form;
        dlg.list = Document.snapshotsOf(form.file.document).map((s) => ({
            name: s.name, targets: s.targets.slice(), auto: s.auto === true
        }));
        dlg.adjusting = false;
        dlg.Modal = true;
        dlg.refresh(dlg.list.length ? 0 : -1);
        dlg.Show();
        return dlg;
    }

    refresh(select) {
        this.adjusting = true;
        this.List.Items = this.list.map((s) =>
            s.name + (s.auto ? " · auto" : "") + " · " +
            Locale.Plural("{0} tag", "{0} tags", s.targets.length));
        const at = select !== undefined ? select : this.List.Index;
        this.List.Index = at >= 0 && at < this.list.length ? at
                         : (this.list.length ? 0 : -1);
        this.adjusting = false;
        this.show();
    }

    selected() {
        const at = this.List.Index;
        return at >= 0 && at < this.list.length ? this.list[at] : null;
    }

    show() {
        const item = this.selected();
        this.adjusting = true;
        this.SetName.Text = item ? item.name : "";
        this.Targets.Text = item ? item.targets.join(", ") : "";
        this.Auto.Active = !!(item && item.auto);
        this.SetName.Enabled = !!item;
        this.Targets.Enabled = !!item;
        this.Auto.Enabled = !!item;
        this.BtnDelete.Enabled = !!item;
        this.BtnExport.Enabled = this.list.length > 0;
        this.adjusting = false;
        if (!item && !this.list.length && !this.Hint.Text)
            this.Hint.Text = Locale.Text(
                "No snapshots yet. Select tagged regions and choose New from selection.");
    }

    static parseTags(text) {
        const tags = [], invalid = [];
        const parts = String(text === undefined || text === null ? "" : text).split(",");
        for (const raw of parts) {
            const token = raw.trim();
            if (!token)
                continue;
            const tag = Document.tagValue(token);
            if (tag) {
                if (tags.indexOf(tag) < 0)
                    tags.push(tag);
            } else if (invalid.indexOf(token) < 0) {
                invalid.push(token);
            }
        }
        return { tags: tags, invalid: invalid };
    }

    commitFields() {
        if (this.adjusting)
            return;
        const item = this.selected();
        if (!item)
            return;
        item.name = this.SetName.Text.trim();
        item.targets = SnapshotForm.parseTags(this.Targets.Text).tags;
        item.auto = this.Auto.Active === true;
    }

    updateFromFields() {
        if (this.adjusting)
            return;
        const at = this.List.Index;
        this.commitFields();
        this.refresh(at);
        this.Hint.Text = "";
    }

    List_Select() {
        if (this.adjusting)
            return;
        this.Hint.Text = "";
        this.show();
    }

    SetName_Change()  { this.updateFromFields(); }
    Targets_Change()  { this.updateFromFields(); }
    Auto_Click()      { this.updateFromFields(); }

    BtnFromSelection_Click() {
        const form = this.form;
        if (!form || !form.file.document)
            return;
        const picked = PaperSnapshots.tagsOfSelection(form);
        if (!picked.tags.length) {
            this.Hint.Text = picked.missing
                ? Locale.Text("Tag the selected regions first (Ctrl+Shift+T), then create the snapshot.")
                : Locale.Text("Select one or more regions first.");
            return;
        }
        if (picked.missing) {
            this.Hint.Text = Locale.Plural(
                "1 selected region has no tag; tag it first (Ctrl+Shift+T).",
                "{0} selected regions have no tag; tag them first (Ctrl+Shift+T).",
                picked.missing);
            return;
        }
        let n = 1;
        const names = this.list.map((s) => s.name);
        while (names.indexOf(Locale.Text("Snapshot {0}", n)) >= 0)
            n++;
        this.list.push({ name: Locale.Text("Snapshot {0}", n),
                         targets: picked.tags.slice(), auto: false });
        this.Hint.Text = "";
        this.refresh(this.list.length - 1);
    }

    BtnDelete_Click() {
        const at = this.List.Index;
        if (at < 0 || at >= this.list.length)
            return;
        this.list.splice(at, 1);
        this.Hint.Text = "";
        this.refresh(at < this.list.length ? at : this.list.length - 1);
    }

    BtnExport_Click() {
        if (!this.form || !this.form.file.document)
            return;
        if (!this.list.length) {
            this.Hint.Text = Locale.Text("No snapshots to export.");
            return;
        }
        this.commitFields();
        const copy = Document.snapshotsValue(this.list);
        PaperSnapshots.exportWith(this.form, copy, (report) => {
            if (report.unsaved) {
                this.Hint.Text = Locale.Text(
                    "Save the paper first so the images can be written beside it.");
                return;
            }
            if (report.error) {
                this.Hint.Text = report.error;
                return;
            }
            if (report.missing.length) {
                const tags = [];
                for (const item of report.missing)
                    if (tags.indexOf(item.tag) < 0)
                        tags.push(item.tag);
                this.Hint.Text = Locale.Text(
                    "Wrote {0} image(s); missing tags: {1}",
                    report.files.length, tags.join(", "));
            } else if (report.files.length) {
                this.Hint.Text = Locale.Text("Wrote {0} image(s).", report.files.length);
            }
            if (report.files.length && this.form.Status)
                this.form.Status.Text = Locale.Text("Wrote {0} snapshot images",
                                                    report.files.length);
        });
    }

    BtnOk_Click() {
        this.commitFields();
        const normalized = Document.snapshotsValue(this.list);
        if (normalized.length !== this.list.length) {
            this.Hint.Text = Locale.Text(
                "Each snapshot needs a name, unique in the paper, and at least one valid tag.");
            return;
        }
        PaperSnapshots.saveList(this.form, normalized);
        this.Close();
    }

    BtnCancel_Click() { this.Close(); }
}
