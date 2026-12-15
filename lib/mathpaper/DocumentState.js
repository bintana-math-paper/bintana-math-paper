/*
 * DocumentState -- the paper a window has open and the file it belongs to:
 * the document itself, its path, whether it is a read-only example and
 * where that example lives, and whether it has unsaved changes.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class DocumentState {

    constructor() {
        this.document = null;
        this.path = "";
        this.readOnly = false;
        this.examplePath = "";
        this.dirty = false;
    }

    /* A window with no paper. */
    clear() {
        this.document = null;
        this.path = "";
        this.readOnly = false;
        this.examplePath = "";
        this.dirty = false;
    }

    /* A paper has been opened or made; an example stays read-only. */
    load(document, path, readOnly) {
        this.document = document;
        this.path = path || "";
        this.readOnly = readOnly === true;
        this.examplePath = this.readOnly ? this.path : "";
        this.dirty = false;
    }

    markDirty() {
        this.dirty = true;
    }

    /* Saved to `path`: the file is the paper's and it is clean. */
    markSaved(path) {
        if (typeof path === "string")
            this.path = path;
        this.dirty = false;
    }

    /* The name in the window's title, without the bullet. */
    name() {
        if (!this.document)
            return "";
        return this.path ? Path.Name(this.path)
                         : (this.document.title || "Untitled");
    }

    /* Whether the paper is one of the shipped examples. */
    isExample(files) {
        return this.readOnly && (files || []).indexOf(this.path) >= 0;
    }
}
