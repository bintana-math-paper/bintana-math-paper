/*
 * SheetSession -- the transient interaction state of the sheet: the
 * in-place editor, a drag of a region, a resize, a crop box, the
 * crosshair for a new insertion and the last sheet point clicked (where
 * pasted items land).  None of it survives a rebuild or a closed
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
        this.cropPreview = null;
        this.insert = null;
        this.pointer = null;
    }

    clear() {
        this.edit = null;
        this.inlineMath = null;
        this.drag = null;
        this.resize = null;
        this.crop = null;
        this.cropPreview = null;
        this.insert = null;
        this.pointer = null;
    }

    get editing() {
        return this.edit !== null;
    }
}
