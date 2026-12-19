/*
 * TableFrame -- a frame of a long table, as `TableEdit` edits it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A table in linked frames (`Tabular.resolve`) is one table whose rows the
 * frames share.  Editing a frame is editing its slice of them: `rows` here
 * is that slice -- the heading, when the frame repeats it, and the rows it
 * shows -- whose row arrays are the table's own, so a cell written is the
 * table's at once, and `sync` writes a row added, removed or moved back
 * into the head's rows.  The columns, the style and the rest are the
 * head's.  It answers to the names of a table region, so `TableEdit` and
 * `Tabular` take it for one.
 */
"use strict";

export class TableFrame {

    constructor(document, index) {
        const chain = Tabular.chain(document, index);
        const at = chain.indexOf(index);
        this.document = document;
        this.region = document.regions[index];
        this.head = document.regions[chain[0]];
        const eff = this.region._eff;
        this.type = "table";
        this.lead = eff._lead;
        this.from = eff._from;
        this.count = eff.rows.length - eff._lead;
        this.widths = eff._widths;
        this.prev = at > 0 ? chain[at - 1] : -1;
        this.next = at < chain.length - 1 ? chain[at + 1] : -1;
        const geometry = Document.geometryOf(this.region);
        this.height = geometry ? geometry.height : 0;
        /* the body rows a frame holds: what fits its height under the
         * heading it repeats, the last frame growing past it */
        this.capacity = this.next >= 0
                      ? Math.max(1, Tabular.capacity(this.height, document.textStyles,
                                                     this.head.style || "body") - this.lead)
                      : Infinity;
        this.display = null;
    }

    get rows() {
        if (!this.display) {
            const all = Array.isArray(this.head.rows) ? this.head.rows : [];
            this.display = (this.lead ? [all[0]] : []).concat(all.slice(this.from, this.from + this.count));
        }
        return this.display;
    }

    /* An undo puts rows back whole. */
    set rows(value) {
        this.display = value;
        this.sync();
    }

    /* The rows as they are now, written into the head's. */
    sync() {
        const all = Array.isArray(this.head.rows) ? this.head.rows : [];
        const body = this.display.slice(this.lead);
        const out = all.slice(0, this.from).concat(body, all.slice(this.from + this.count));
        if (this.lead)
            out[0] = this.display[0];
        this.head.rows = out;
        this.count = body.length;
    }

    get columns() { return this.head.columns; }
    set columns(value) { this.head.columns = value; }
    get style() { return this.head.style; }
    set style(value) { this.head.style = value; }
    get header() { return this.head.header; }
    get align() { return this.head.align; }
    get border() { return this.head.border; }
    get name() { return this.head.name; }

    /* What `Tabular` reads: this frame's rows with the head's look. */
    get _eff() {
        return { type: "table", rows: this.rows, columns: this.head.columns,
                 header: this.head.header === true, align: this.head.align,
                 border: this.head.border, style: this.head.style, _widths: this.widths };
    }

    /* The first body row of the frame, where the cursor may be. */
    get minRow() { return this.lead; }
}
