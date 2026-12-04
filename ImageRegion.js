/*
 * ImageRegion -- a picture embedded as base64.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The sheet and the PDF draw the region through `Raster`; this view carries
 * the data and the header buttons.  The display rectangle is the region's
 * geometry, so the bottom-right handle and the crop dialog change the same
 * fields.
 */
"use strict";

class ImageRegion extends Component {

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
