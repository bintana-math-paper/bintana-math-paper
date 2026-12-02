/*
 * DataRegion -- a CSV table, its summary and a scatter of two chosen columns.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

class DataRegion extends Component {

    Load(data) {
        this.data = null;
        Input.Text = data.source || "";
        XColumn.Text = data.xcolumn || "";
        YColumn.Text = data.ycolumn || "";
        this.data = data;
        this.update();
    }

    update() {
        if (!this.data)
            return;
        this.data.source = Input.Text;
        this.data.xcolumn = XColumn.Text;
        this.data.ycolumn = YColumn.Text;
        Summary.Text = Data.summary(Input.Text, XColumn.Text, YColumn.Text);
        Chart.Redraw();
    }

    Present(data) {
        Summary.Text = Data.summary(data.source || "", data.xcolumn || "",
                                    data.ycolumn || "");
        Chart.Redraw();
    }

    Chart_Draw(p, width, height) {
        if (this.data)
            Data.draw(p, width, height, this.data.source || "",
                      this.data.xcolumn || "", this.data.ycolumn || "");
    }

    SetFocusHere() {
        Input.SetFocus();
    }

    Input_Change() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    XColumn_Change() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    YColumn_Change() {
        if (!this.data)
            return;
        this.update();
        if (this.onChange)
            this.onChange();
    }

    Pick_Click() {
        if (this.onPick)
            this.onPick(this, Pick.Active);
    }

    BtnCopyRegion_Click() {
        if (this.onCopyRegion)
            this.onCopyRegion(this);
    }

    BtnDuplicate_Click() {
        if (this.onDuplicate)
            this.onDuplicate(this);
    }

    BtnRemove_Click() {
        if (this.onRemove)
            this.onRemove(this);
    }
}
