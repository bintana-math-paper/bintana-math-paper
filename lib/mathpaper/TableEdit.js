/*
 * TableEdit -- what a table region is while it is edited on the sheet: a
 * current cell and an anchor (the selection is the rectangle between
 * them), the text of the cell being written with its caret, and the
 * operations on rows, columns and looks.  It writes into the region it is
 * given (`rows`, `columns`), so what is edited is what the page draws.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Two states, as in a spreadsheet: on a cell, the arrows move between
 * cells and typing starts writing over it; writing in a cell (`text` not
 * null), the arrows move the caret, Enter and Tab keep what was written
 * and move on, and Escape gives it up.  Every change is one undo step.
 */
"use strict";

export class TableEdit {

    constructor(region) {
        this.region = region;
        if (!Array.isArray(region.rows) || !region.rows.length)
            region.rows = [["", ""], ["", ""]];
        this.normalize();
        this.row = Math.min(this.minRow, this.height - 1);
        this.column = 0;
        this.anchor = { row: this.row, column: 0 };
        this.text = null;
        this.caret = 0;
        this.undoStack = [];
        this.redoStack = [];
    }

    get rows() { return this.region.rows; }
    get height() { return this.region.rows.length; }
    get width() { return Tabular.columns(this.region.rows); }

    /* Every row as long as the widest, a column entry for each column. */
    normalize() {
        const width = Math.max(1, Tabular.columns(this.region.rows));
        for (const row of this.region.rows)
            while (row.length < width)
                row.push("");
        if (!Array.isArray(this.region.columns))
            this.region.columns = [];
        while (this.region.columns.length < width)
            this.region.columns.push({});
        this.region.columns.length = width;
    }

    /* ------------------------------------------------------------ undo */

    snapshot() {
        return JSON.stringify({ rows: this.region.rows, columns: this.region.columns,
                                style: this.region.style || "body" });
    }

    /* Before a change: what to go back to. */
    remember() {
        this.undoStack.push(this.snapshot());
        if (this.undoStack.length > 200)
            this.undoStack.shift();
        this.redoStack = [];
    }

    restore(state) {
        const data = JSON.parse(state);
        this.region.rows = data.rows;
        this.region.columns = data.columns;
        this.region.style = data.style || "body";
        this.text = null;
        this.clampCursor();
    }

    undo() {
        if (this.text !== null) {
            this.cancel();
            return true;
        }
        if (!this.undoStack.length)
            return false;
        this.redoStack.push(this.snapshot());
        this.restore(this.undoStack.pop());
        return true;
    }

    redo() {
        if (!this.redoStack.length)
            return false;
        this.undoStack.push(this.snapshot());
        this.restore(this.redoStack.pop());
        return true;
    }

    /* ------------------------------------------------------- the cursor */

    /* The first row the cursor may be on: a frame that continues a table
     * shows the heading above its own rows, and does not edit it. */
    get minRow() {
        return this.region.minRow || 0;
    }

    clampCursor() {
        const low = Math.min(this.minRow, this.height - 1);
        this.row = Math.max(low, Math.min(this.height - 1, this.row));
        this.column = Math.max(0, Math.min(this.width - 1, this.column));
        this.anchor = { row: Math.max(low, Math.min(this.height - 1, this.anchor.row)),
                        column: Math.max(0, Math.min(this.width - 1, this.anchor.column)) };
    }

    /* The selected rectangle, `{ top, left, bottom, right }` (inclusive). */
    get selection() {
        return { top: Math.min(this.row, this.anchor.row),
                 bottom: Math.max(this.row, this.anchor.row),
                 left: Math.min(this.column, this.anchor.column),
                 right: Math.max(this.column, this.anchor.column) };
    }

    get hasSelection() {
        return this.row !== this.anchor.row || this.column !== this.anchor.column;
    }

    moveTo(row, column, extend) {
        if (this.text !== null)
            this.commit();
        this.row = row;
        this.column = column;
        this.clampCursor();
        if (!extend)
            this.anchor = { row: this.row, column: this.column };
    }

    move(rows, columns, extend) {
        this.moveTo(this.row + rows, this.column + columns, extend);
    }

    /* Tab: the next cell, the first of the next row after the last; past
     * the last cell a new row.  Shift+Tab goes back. */
    tab(back) {
        if (this.text !== null)
            this.commit();
        if (back) {
            if (this.column > 0)
                this.moveTo(this.row, this.column - 1);
            else if (this.row > 0)
                this.moveTo(this.row - 1, this.width - 1);
            return;
        }
        if (this.column < this.width - 1) {
            this.moveTo(this.row, this.column + 1);
            return;
        }
        if (this.row === this.height - 1)
            this.insertRows(this.height, 1);
        this.moveTo(this.row + 1, 0);
    }

    /* -------------------------------------------------- writing a cell */

    cellText(row, column) {
        return Tabular.text(this.rows[row][column]);
    }

    /* Start writing the current cell: over what it has (`replace`, the
     * first typed character), or into it with the caret at its end. */
    begin(replace) {
        this.anchor = { row: this.row, column: this.column };
        const old = this.cellText(this.row, this.column);
        this.text = replace === undefined ? old : replace;
        this.caret = this.text.length;
    }

    type(text) {
        if (this.text === null)
            this.begin("");
        this.text = this.text.slice(0, this.caret) + text + this.text.slice(this.caret);
        this.caret += text.length;
    }

    backspace() {
        if (this.text === null || this.caret === 0)
            return;
        const step = TableEdit.stepBack(this.text, this.caret);
        this.text = this.text.slice(0, this.caret - step) + this.text.slice(this.caret);
        this.caret -= step;
    }

    deleteForward() {
        if (this.text === null || this.caret >= this.text.length)
            return;
        const step = TableEdit.stepAhead(this.text, this.caret);
        this.text = this.text.slice(0, this.caret) + this.text.slice(this.caret + step);
    }

    caretBy(by) {
        if (this.text === null)
            return;
        if (by < 0 && this.caret > 0)
            this.caret -= TableEdit.stepBack(this.text, this.caret);
        else if (by > 0 && this.caret < this.text.length)
            this.caret += TableEdit.stepAhead(this.text, this.caret);
    }

    caretTo(at) {
        if (this.text !== null)
            this.caret = Math.max(0, Math.min(this.text.length, at));
    }

    /* A surrogate pair is one character. */
    static stepBack(text, at) {
        const c = text.charCodeAt(at - 1);
        return at > 1 && c >= 0xdc00 && c <= 0xdfff ? 2 : 1;
    }

    static stepAhead(text, at) {
        const c = text.charCodeAt(at);
        return c >= 0xd800 && c <= 0xdbff ? 2 : 1;
    }

    /* Keep what was written in the cell, its look with it. */
    commit() {
        if (this.text === null)
            return false;
        const text = this.text;
        this.text = null;
        if (text === this.cellText(this.row, this.column))
            return false;
        this.remember();
        this.setText(this.row, this.column, text);
        return true;
    }

    cancel() {
        this.text = null;
    }

    setText(row, column, text) {
        const cell = this.rows[row][column];
        if (cell && typeof cell === "object")
            cell.text = text;
        else
            this.rows[row][column] = text;
    }

    /* Empty the selected cells, their looks kept. */
    clear() {
        if (this.text !== null)
            this.cancel();
        const s = this.selection;
        this.remember();
        for (let r = s.top; r <= s.bottom; r++)
            for (let c = s.left; c <= s.right; c++)
                this.setText(r, c, "");
    }

    /* -------------------------------------------------- rows, columns */

    insertRows(at, count) {
        this.commit();
        this.remember();
        const width = this.width;
        for (let k = 0; k < count; k++)
            this.rows.splice(at, 0, new Array(width).fill(""));
        if (this.row >= at)
            this.row += count;
        if (this.anchor.row >= at)
            this.anchor.row += count;
    }

    insertColumns(at, count) {
        this.commit();
        this.remember();
        for (const row of this.rows)
            for (let k = 0; k < count; k++)
                row.splice(at, 0, "");
        for (let k = 0; k < count; k++)
            this.region.columns.splice(at, 0, {});
        if (this.column >= at)
            this.column += count;
        if (this.anchor.column >= at)
            this.anchor.column += count;
    }

    /* The selected rows go; a table keeps at least one. */
    removeRows() {
        this.commit();
        const s = this.selection;
        if (s.bottom - s.top + 1 >= this.height)
            return false;
        this.remember();
        this.rows.splice(s.top, s.bottom - s.top + 1);
        this.row = this.anchor.row = Math.min(s.top, this.height - 1);
        this.anchor.column = this.column;
        return true;
    }

    removeColumns() {
        this.commit();
        const s = this.selection;
        if (s.right - s.left + 1 >= this.width)
            return false;
        this.remember();
        for (const row of this.rows)
            row.splice(s.left, s.right - s.left + 1);
        this.region.columns.splice(s.left, s.right - s.left + 1);
        this.column = this.anchor.column = Math.min(s.left, this.width - 1);
        this.anchor.row = this.row;
        return true;
    }

    /* The selected rows one place up (-1) or down (1), the selection with
     * them. */
    moveRows(by) {
        this.commit();
        const s = this.selection;
        if (s.top + by < 0 || s.bottom + by >= this.height)
            return false;
        this.remember();
        const block = this.rows.splice(s.top, s.bottom - s.top + 1);
        this.rows.splice(s.top + by, 0, ...block);
        this.row += by;
        this.anchor.row += by;
        return true;
    }

    moveColumns(by) {
        this.commit();
        const s = this.selection;
        if (s.left + by < 0 || s.right + by >= this.width)
            return false;
        this.remember();
        const count = s.right - s.left + 1;
        for (const row of this.rows) {
            const block = row.splice(s.left, count);
            row.splice(s.left + by, 0, ...block);
        }
        const looks = this.region.columns.splice(s.left, count);
        this.region.columns.splice(s.left + by, 0, ...looks);
        this.column += by;
        this.anchor.column += by;
        return true;
    }

    /* ------------------------------------------------------------ looks */

    /* A look on the selected cells: `bold` and `italic` turn on unless
     * every one has it already; `color`, `background` and `align` are set
     * ("" takes them away). */
    setLook(key, value) {
        this.commit();
        const s = this.selection;
        this.remember();
        let every = true;
        for (let r = s.top; r <= s.bottom; r++)
            for (let c = s.left; c <= s.right; c++)
                if (Tabular.look(this.rows[r][c])[key] !== true)
                    every = false;
        for (let r = s.top; r <= s.bottom; r++)
            for (let c = s.left; c <= s.right; c++) {
                const cell = this.rows[r][c];
                const out = cell && typeof cell === "object" ? cell : { text: Tabular.text(cell) };
                if (key === "bold" || key === "italic") {
                    if (every)
                        delete out[key];
                    else
                        out[key] = true;
                } else if (value) {
                    out[key] = value;
                } else {
                    delete out[key];
                }
                this.rows[r][c] = Tabular.cellValue(out);
            }
    }

    /* The selected cells' looks taken away. */
    plain() {
        this.commit();
        const s = this.selection;
        this.remember();
        for (let r = s.top; r <= s.bottom; r++)
            for (let c = s.left; c <= s.right; c++)
                this.rows[r][c] = Tabular.text(this.rows[r][c]);
    }

    /* The table's text style, a name of the paper's text styles. */
    setStyle(name) {
        this.commit();
        if ((this.region.style || "body") === name)
            return;
        this.remember();
        this.region.style = name;
    }

    /* A column's alignment and width, for every selected column. */
    setColumn(key, value) {
        this.commit();
        const s = this.selection;
        this.remember();
        for (let c = s.left; c <= s.right; c++) {
            if (value)
                this.region.columns[c][key] = value;
            else
                delete this.region.columns[c][key];
        }
    }

    /* -------------------------------------------------------- clipboard */

    /* The selection as a spreadsheet copies it: a tab between cells, a
     * newline between rows. */
    copy() {
        const s = this.selection;
        const lines = [];
        for (let r = s.top; r <= s.bottom; r++) {
            const cells = [];
            for (let c = s.left; c <= s.right; c++)
                cells.push(this.cellText(r, c));
            lines.push(cells.join("\t"));
        }
        return lines.join("\n");
    }

    /* Text from a spreadsheet (tabs) or one line, from the current cell
     * on; the table grows to hold it.  Text with no tab and no newline is
     * typed into the cell. */
    paste(text) {
        let source = String(text || "").split("\r\n").join("\n");
        if (source.endsWith("\n"))
            source = source.slice(0, -1);
        if (source.indexOf("\t") < 0 && source.indexOf("\n") < 0) {
            if (this.text === null)
                this.begin();
            this.type(source);
            return;
        }
        this.commit();
        this.remember();
        const lines = source.split("\n").map((line) => line.split("\t"));
        const needRows = this.row + lines.length - this.height;
        let needColumns = 0;
        for (const line of lines)
            needColumns = Math.max(needColumns, this.column + line.length - this.width);
        const width = this.width;
        for (let k = 0; k < needRows; k++)
            this.rows.push(new Array(width).fill(""));
        if (needColumns > 0)
            for (const row of this.rows)
                for (let k = 0; k < needColumns; k++)
                    row.push("");
        this.normalize();
        lines.forEach((line, r) => line.forEach((value, c) =>
            this.setText(this.row + r, this.column + c, value)));
        this.anchor = { row: this.row, column: this.column };
        this.row += lines.length - 1;
        this.column += Math.max(...lines.map((line) => line.length)) - 1;
    }
}
