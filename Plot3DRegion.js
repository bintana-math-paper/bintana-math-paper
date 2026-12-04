/*
 * Plot3DRegion -- surfaces, their intersection curve and its references.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The sheet and the PDF draw the figure through `Plot3D`, the same code in
 * `lib/mathpaper`; the settings are `Plot3DForm`.  This view carries the
 * region's data and the header buttons, like the table's.
 */
"use strict";

class Plot3DRegion extends Component {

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
