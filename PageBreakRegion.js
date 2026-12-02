/*
 * PageBreakRegion -- a marker that starts a new page in the PDF.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

class PageBreakRegion extends Component {

    Load(data) {
        this.data = data;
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
