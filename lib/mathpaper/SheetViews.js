/*
 * SheetViews -- the window's views of a paper's regions: the view itself
 * when it has been made, or a stub with the region's data until the region is
 * edited in place or presented.  It is the array and its lifecycle, apart
 * from the widgets that fill it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetViews {

    constructor() {
        this.list = [];
    }

    get count() {
        return this.list.length;
    }

    at(index) {
        return this.list[index];
    }

    set(index, view) {
        this.list[index] = view;
    }

    add(view) {
        this.list.push(view);
    }

    clear() {
        this.list = [];
    }

    find(predicate) {
        return this.list.findIndex(predicate);
    }

    forEach(visit) {
        this.list.forEach(visit);
    }

    /* The data of every view picked for a page copy. */
    picked() {
        const out = [];
        for (const view of this.list)
            if (view.picked)
                out.push(view.data);
        return out;
    }
}
