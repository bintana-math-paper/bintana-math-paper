/*
 * TableRegion -- a grid of text cells.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The sheet and the PDF draw the table through `Table.draw`, the same code
 * in `lib/mathpaper`; this view carries the region's data and the header
 * buttons.  The cells are written in the region's `rows` field.
 */
"use strict";

class TableRegion extends Component {

    Load(data) {
        this.data = data;
    }

    Present(data) {
        this.data = data;
    }

    SetFocusHere() {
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
