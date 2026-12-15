/*
 * EditTrail -- one editor's local undo trail: the snapshots taken before its
 * edits and the ones taken when they were undone, bounded to the last
 * `limit` entries.  A new edit drops the redo side.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class EditTrail {

    constructor(limit) {
        this.limit = limit === undefined ? 100 : limit;
        this.history = [];
        this.future = [];
    }

    get canUndo() { return this.history.length > 0; }
    get canRedo() { return this.future.length > 0; }

    /* Remember the snapshot before an edit; the redo side starts over. */
    record(snapshot) {
        this.history.push(snapshot);
        if (this.history.length > this.limit)
            this.history.shift();
        this.future = [];
        return snapshot;
    }

    /* Take the previous snapshot and keep `current` for redo; null when
     * there is nothing to undo. */
    undo(current) {
        if (!this.history.length)
            return null;
        const snapshot = this.history.pop();
        this.future.push(current);
        return snapshot;
    }

    redo(current) {
        if (!this.future.length)
            return null;
        const snapshot = this.future.pop();
        this.history.push(current);
        if (this.history.length > this.limit)
            this.history.shift();
        return snapshot;
    }

    clear() {
        this.history = [];
        this.future = [];
    }
}
