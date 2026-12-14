/*
 * Selection -- the selected regions of a paper: one primary region and a
 * set, valid against the document's ordered region list.  The window's
 * `pageSelection` selects one; Shift+click extends the set, and a group
 * selects all its members.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class RegionSelection {

    constructor() {
        this.primary = -1;
        this.regions = [];
    }

    /* A plain assignment selects one region. */
    select(index) {
        this.primary = index;
        this.regions = index >= 0 ? [index] : [];
    }

    /* Set a list and its primary (the last when none is given). */
    set(indices, primary) {
        this.regions = (indices || []).slice();
        this.primary = primary !== undefined
                     ? primary
                     : (this.regions.length ? this.regions[this.regions.length - 1] : -1);
    }

    contains(index) {
        return this.regions.indexOf(index) >= 0;
    }

    /* The selected indices, valid and without repeats; the primary alone
     * when the set was never filled. */
    indices(document) {
        const out = [];
        if (!document)
            return out;
        const count = document.regions.length;
        for (const index of this.regions)
            if (index >= 0 && index < count && out.indexOf(index) < 0)
                out.push(index);
        if (!out.length && this.primary >= 0 && this.primary < count)
            out.push(this.primary);
        return out;
    }

    /* Shift+click: add the region, or take it out when it was selected. */
    extend(index, document) {
        if (!document || index < 0 || index >= document.regions.length)
            return;
        const list = this.regions.slice();
        const at = list.indexOf(index);
        if (at >= 0) {
            list.splice(at, 1);
            if (this.primary === index)
                this.primary = list.length ? list[list.length - 1] : -1;
        } else {
            list.push(index);
            this.primary = index;
        }
        this.regions = list;
    }

    /* The regions that move and select with this one: its group, or just
     * itself. */
    groupIndices(index, document) {
        const out = [];
        if (!document || index < 0 || index >= document.regions.length)
            return out;
        const id = document.regions[index].group;
        if (!id)
            return [index];
        for (let i = 0; i < document.regions.length; i++)
            if (document.regions[i].group === id)
                out.push(i);
        return out;
    }

    /* Shift+click on a member adds or takes out the whole group. */
    extendGroup(index, document) {
        const members = this.groupIndices(index, document);
        let all = members.length > 0;
        for (const i of members)
            if (this.regions.indexOf(i) < 0)
                all = false;
        if (all) {
            for (const i of members)
                this.extend(i, document);
        } else {
            for (const i of members)
                if (this.regions.indexOf(i) < 0)
                    this.extend(i, document);
        }
    }
}
