/*
 * SheetPages -- the sheet's page-view state: the zoom and its debounce timer,
 * the pages last drawn, and the Pages thumbnails with the page they mark.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetPages {

    constructor() {
        this.zoom = 1;
        this.zoomTimer = null;
        this.drawn = null;
        this.dirty = true;
        this.timer = null;
        this.thumbs = [];
        this.at = 0;
        this.count = 0;
    }

    /* The thumbnails are stale; the tab may redraw them after its pause. */
    invalidate() {
        this.dirty = true;
    }

    /* The thumbnails just made, the page count and the page in view. */
    setThumbs(thumbs, pages, at) {
        this.thumbs = thumbs || [];
        this.count = pages || 0;
        this.at = at || 0;
        this.dirty = false;
        this.timer = null;
    }

    mark(at) {
        this.at = at;
    }
}
