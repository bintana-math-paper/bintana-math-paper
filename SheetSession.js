/*
 * SheetSession -- the transient interaction state of the sheet: the
 * in-place editor, a drag of a region, a resize, a crop box and the
 * crosshair for a new insertion.  None of it survives a rebuild or a closed
 * paper; clearing it in one place is what `clearSheet` asks for.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetSession {

    constructor() {
        this.edit = null;
        this.inlineMath = null;
        this.drag = null;
        this.resize = null;
        this.crop = null;
        this.insert = null;
    }

    clear() {
        this.edit = null;
        this.inlineMath = null;
        this.drag = null;
        this.resize = null;
        this.crop = null;
        this.insert = null;
    }

    get editing() {
        return this.edit !== null;
    }
}
