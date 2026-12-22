/*
 * TableRegion -- a table, edited where it prints.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The canvas draws the table with the page's own code (`Tabular.draw`) at
 * the sheet's scale, the selection, the current cell and, while one is
 * written, its caret over it; `TableEdit` is the editing.  As in a
 * spreadsheet: on a cell the arrows move and typing writes over it; Enter,
 * F2 or a double click write into it; writing, Enter and Tab keep the text
 * and move on, Escape gives it up.  Rows, columns and looks are the sheet's
 * context menu (`PaperContext.tableMenu`), which calls the commands below.
 */
"use strict";

class TableRegion extends Component {

    Load(data) {
        this.data = data;
        this.zoom = this.zoom || 1;
        this.edit = null;
        try {
            TableCanvas.InputMethod = true;
        } catch (error) {
            /* an older runtime: KeyPress carries the letters */
        }
    }

    Present(data) {
        this.data = data;
    }

    SetFocusHere() {
        TableCanvas.SetFocus();
    }

    /* Start editing: the first cell current. */
    startEditing() {
        this.edit = new TableEdit(this.data);
        this.blink = true;
        this.restartBlink();
        TableCanvas.Redraw();
    }

    /* Keep a cell being written; the table is the region's already. */
    stopEditing() {
        if (this.edit && this.edit.commit())
            this.changed();
        this.stopBlink();
        this.edit = null;
        /* a frame of a chain was edited as its slice: the region again */
        if (this.data && this.data.region)
            this.data = this.data.region;
    }

    /* How tall the table is, in points; a frame that goes on in another
     * keeps the height it was given. */
    contentHeight() {
        const height = Tabular.height(this.data, 0, this.textStyles);
        return this.data && this.data.next >= 0 && this.data.height > 0 ? this.data.height : height;
    }

    /* A frame's rows are the head's: what the edit changed is written back
     * there, and the cursor goes on into the next frame when it has gone
     * past the rows this one holds. */
    changed() {
        if (this.data && this.data.sync)
            this.data.sync();
        this.hopIfPast();
        TableCanvas.Redraw();
        if (this.onChange)
            this.onChange();
        if (this.onResize)
            this.onResize();
    }

    /* ------------------------------------------------------------ draw */

    /* The cells' texts as drawn: the cell being written shows its draft. */
    texts() {
        const rows = Tabular.rows(this.data);
        const e = this.edit;
        if (e && e.text !== null && rows[e.row])
            rows[e.row][e.column] = e.text;
        return rows;
    }

    TableCanvas_Draw(p, width, height) {
        const zoom = this.zoom || 1;
        p.Push();
        p.Color = this.background || "#ffffff";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        p.Scale(zoom);
        const geometryWidth = (width - 3) / zoom;
        const layout = Tabular.draw(p, geometryWidth, height / zoom, this.data,
                                    this.textStyles, 1, this.texts());
        this.lastLayout = layout;
        const e = this.edit;
        if (e && layout.columns) {
            const s = e.selection;
            const a = Tabular.cellBox(layout, s.top, s.left);
            const b = Tabular.cellBox(layout, s.bottom, s.right);
            if (e.hasSelection) {
                p.Color = "rgba(53,132,228,0.18)";
                p.Rectangle(a.x, a.y, b.x + b.w - a.x, b.y + b.h - a.y);
                p.Fill();
            }
            const cell = Tabular.cellBox(layout, e.row, e.column);
            /* where the caret falls at each place of the current cell's
             * text, for a click into it */
            const current = e.text !== null ? e.text : e.cellText(e.row, e.column);
            p.Font = layout.font(layout.boldAt(e.row, e.column),
                                 layout.lookAt(e.row, e.column).italic === true);
            const start = Tabular.textLeft(p, layout, this.data, e.row, e.column, current);
            this.stops = { row: e.row, column: e.column, xs: [] };
            for (let i = 0; i <= current.length; i++)
                this.stops.xs.push(start + p.TextWidth(current.slice(0, i)));
            p.Color = "#1c71d8";
            p.LineWidth = 2 / zoom;
            p.Rectangle(cell.x + 1 / zoom, cell.y + 1 / zoom, cell.w - 2 / zoom, cell.h - 2 / zoom);
            p.Stroke();
            if (e.text !== null) {
                p.Font = layout.font(layout.boldAt(e.row, e.column),
                                     layout.lookAt(e.row, e.column).italic === true);
                const left = Tabular.textLeft(p, layout, this.data, e.row, e.column, e.text);
                const x = left + p.TextWidth(e.text.slice(0, e.caret));
                const textHeight = Math.max(1, p.TextHeight("Ag"));
                const y = cell.y + layout.pad / 2 + (layout.line - textHeight) / 2;
                this.caretBox = { x: x, y: y, h: textHeight };
                if (this.blink && TableCanvas.Focused) {
                    p.Color = "#1c1c1c";
                    p.LineWidth = 1.2 / zoom;
                    p.MoveTo(x + 0.5 / zoom, y);
                    p.LineTo(x + 0.5 / zoom, y + textHeight);
                    p.Stroke();
                }
            }
        }
        p.Pop();
        if (e && e.text !== null && this.caretBox)
            TableCanvas.SetCaret(Math.round(this.caretBox.x * zoom), Math.round(this.caretBox.y * zoom),
                                 1, Math.max(1, Math.round(this.caretBox.h * zoom)));
    }

    /* The caret blinks while the canvas has the focus. */
    restartBlink() {
        this.blink = true;
        this.stopBlink();
        this.blinkTimer = Timer.Every(530, () => {
            this.blink = !this.blink;
            if (this.edit && this.edit.text !== null)
                TableCanvas.Redraw();
        });
    }

    stopBlink() {
        if (this.blinkTimer) {
            this.blinkTimer.Stop();
            this.blinkTimer = null;
        }
    }

    TableCanvas_GotFocus() {
        this.restartBlink();
        TableCanvas.Redraw();
    }

    TableCanvas_LostFocus() {
        this.stopBlink();
        TableCanvas.Redraw();
    }

    /* ----------------------------------------------------------- mouse */

    cellAt(x, y) {
        const zoom = this.zoom || 1;
        return this.lastLayout ? Tabular.cellAt(this.lastLayout, x / zoom, y / zoom) : null;
    }

    /* The column whose right edge is under a point, within five pixels,
     * or -1: there a drag sets the column's width. */
    edgeAt(x) {
        const layout = this.lastLayout, zoom = this.zoom || 1;
        if (!layout)
            return -1;
        for (let c = 0; c < layout.columns; c++)
            if (Math.abs((layout.lefts[c] + layout.widths[c]) * zoom - x) <= 5)
                return c;
        return -1;
    }

    TableCanvas_MouseDown(x, y, button, ctrl, shift) {
        if (!this.edit)
            return;
        TableCanvas.SetFocus();
        const edge = button === 1 ? this.edgeAt(x) : -1;
        if (edge >= 0) {
            if (this.edit.commit())
                this.changed();
            this.edit.remember();
            /* the layout is in page points, the pointer in pixels */
            this.widening = { column: edge, startX: x, width: this.lastLayout.widths[edge] };
            return;
        }
        const at = this.cellAt(x, y);
        if (!at)
            return;
        if (button === 3) {
            /* a click inside the selection keeps it for the menu */
            const s = this.edit.selection;
            if (at.row < s.top || at.row > s.bottom || at.column < s.left || at.column > s.right)
                this.edit.moveTo(at.row, at.column);
            TableCanvas.Redraw();
            if (this.onContextMenu)
                this.onContextMenu(x, y);
            return;
        }
        if (button !== 1)
            return;
        const e = this.edit;
        if (e.text !== null && at.row === e.row && at.column === e.column) {
            e.caretTo(this.caretAt(x));
        } else {
            if (e.commit())
                this.changed();
            e.moveTo(at.row, at.column, shift);
            this.dragging = true;
        }
        this.restartBlink();
        TableCanvas.Redraw();
    }

    /* The caret's place in the current cell's text nearest a point, by
     * where the last drawing put each place; its end when that drawing was
     * of another cell. */
    caretAt(x) {
        const e = this.edit, zoom = this.zoom || 1;
        const stops = this.stops;
        const length = e.text !== null ? e.text.length : e.cellText(e.row, e.column).length;
        if (!stops || stops.row !== e.row || stops.column !== e.column)
            return length;
        let best = length, distance = Infinity;
        stops.xs.forEach((at, i) => {
            const d = Math.abs(at - x / zoom);
            if (d < distance) {
                distance = d;
                best = i;
            }
        });
        return Math.min(best, length);
    }

    TableCanvas_MouseMove(x, y) {
        if (this.widening && this.edit) {
            const zoom = this.zoom || 1, w = this.widening;
            const columns = Array.isArray(this.data.columns) ? this.data.columns.slice() : [];
            while (columns.length <= w.column)
                columns.push({});
            columns[w.column] = { ...columns[w.column],
                                  width: Math.max(12, Math.round(w.width + (x - w.startX) / zoom)) };
            this.data.columns = columns;
            this.changed();
            return;
        }
        if (this.edit && !this.dragging)
            TableCanvas.Cursor = this.edgeAt(x) >= 0 ? "ResizeColumn" : "Cell";
        if (!this.dragging || !this.edit)
            return;
        const at = this.cellAt(x, y);
        if (at && (at.row !== this.edit.row || at.column !== this.edit.column)) {
            this.edit.moveTo(at.row, at.column, true);
            TableCanvas.Redraw();
        }
    }

    TableCanvas_MouseUp(x, y) {
        this.dragging = false;
        this.widening = null;
    }

    /* A double click writes into the cell, the caret where it points. */
    TableCanvas_DblClick(x, y, button) {
        if (!this.edit || button !== 1)
            return;
        const at = this.cellAt(x, y);
        if (!at)
            return;
        this.edit.moveTo(at.row, at.column);
        this.edit.begin();
        this.edit.caretTo(this.caretAt(x));
        this.dragging = false;
        this.restartBlink();
        TableCanvas.Redraw();
    }

    /* -------------------------------------------------------- keyboard */

    TableCanvas_TextInput(text) {
        if (!this.edit || !text)
            return;
        this.edit.type(text);
        this.restartBlink();
        TableCanvas.Redraw();
    }

    TableCanvas_KeyPress(key, ctrl, shift, alt) {
        const e = this.edit;
        if (!e)
            return false;
        const writing = e.text !== null;
        const k = key.length === 1 ? key.toLowerCase() : key;
        if (ctrl) {
            if (k === "z" && !shift) { this.undo(); return true; }
            if ((k === "z" && shift) || k === "y") { this.redo(); return true; }
            if (k === "c") { this.copy(); return true; }
            if (k === "x") { this.cut(); return true; }
            if (k === "v") { this.paste(); return true; }
            if (k === "b") { this.look("bold"); return true; }
            if (k === "i") { this.look("italic"); return true; }
            if (k === "a" && !writing) {
                e.moveTo(0, 0);
                e.moveTo(e.height - 1, e.width - 1, true);
                TableCanvas.Redraw();
                return true;
            }
            return false;
        }
        const enter = key === "Return" || key === "KP_Enter" || key === "Enter";
        if (key === "Escape") {
            if (writing) {
                e.cancel();
                TableCanvas.Redraw();
            } else if (this.onBareEscape) {
                this.onBareEscape();
            }
            return true;
        }
        if (key === "Tab" || key === "ISO_Left_Tab") {
            const rows = e.height;
            e.tab(shift || key === "ISO_Left_Tab");
            this.after(rows !== e.height || true);
            return true;
        }
        if (enter) {
            if (writing) {
                const changed = e.commit();
                e.move(shift ? -1 : 1, 0);
                this.after(changed);
            } else {
                e.begin();
                this.restartBlink();
                TableCanvas.Redraw();
            }
            return true;
        }
        if (key === "F2" && !writing) {
            e.begin();
            this.restartBlink();
            TableCanvas.Redraw();
            return true;
        }
        if (writing) {
            switch (key) {
            case "Left": e.caretBy(-1); break;
            case "Right": e.caretBy(1); break;
            case "Home": e.caretTo(0); break;
            case "End": e.caretTo(e.text.length); break;
            case "BackSpace": e.backspace(); break;
            case "Delete": e.deleteForward(); break;
            case "Up":
            case "Down": {
                if (this.hopAtEdge(key, e, true))
                    return true;
                const changed = e.commit();
                e.move(key === "Up" ? -1 : 1, 0);
                this.after(changed);
                return true;
            }
            default:
                return this.typedKey(key);
            }
            this.restartBlink();
            TableCanvas.Redraw();
            return true;
        }
        if (!shift && this.hopAtEdge(key, e))
            return true;
        switch (key) {
        case "Left": e.move(0, -1, shift); break;
        case "Right": e.move(0, 1, shift); break;
        case "Up": e.move(-1, 0, shift); break;
        case "Down": e.move(1, 0, shift); break;
        case "Home": e.moveTo(e.row, 0, shift); break;
        case "End": e.moveTo(e.row, e.width - 1, shift); break;
        case "BackSpace":
        case "Delete":
            e.clear();
            this.after(true);
            return true;
        default:
            return this.typedKey(key);
        }
        TableCanvas.Redraw();
        return true;
    }

    /* A runtime without an input method on the canvas hears letters as
     * keys: one printable character is typed. */
    typedKey(key) {
        if (key.length !== 1)
            return false;
        this.TableCanvas_TextInput(key);
        return true;
    }

    after(changed) {
        if (changed)
            this.changed();
        else {
            this.hopIfPast();
            TableCanvas.Redraw();
        }
    }

    /* Up from a frame's first row goes to the last row of the one before
     * it, Down from its last to the first of the one after. */
    hopAtEdge(key, e, writing) {
        const f = this.data;
        if (!f || !f.sync)
            return false;
        if (key === "Down" && f.next >= 0 && e.row >= f.lead + Math.min(f.count, f.capacity) - 1) {
            if (writing)
                e.commit();
            this.hop(f.next, 0, e.column);
            return true;
        }
        if (key === "Up" && f.prev >= 0 && e.row <= f.lead) {
            if (writing)
                e.commit();
            this.hop(f.prev, -1, e.column);
            return true;
        }
        return false;
    }

    /* Past the last row a frame holds, the cursor is on the next frame's
     * first row: the editing goes there. */
    hopIfPast() {
        const f = this.data, e = this.edit;
        if (!f || !f.sync || !e || f.next < 0 || this.hopping)
            return;
        const past = e.row - (f.lead + f.capacity);
        if (past >= 0)
            this.hop(f.next, past, e.column);
    }

    /* Edit goes on in another frame, `row` rows into its body. */
    hop(target, row, column) {
        if (!this.onHop)
            return;
        this.hopping = true;
        this.onHop(target, row, column);
    }

    /* ------------------------------------------------ the menu's commands */

    run(action) {
        if (!this.edit)
            return;
        action(this.edit);
        this.changed();
        TableCanvas.SetFocus();
    }

    insertRowAbove()    { this.run((e) => e.insertRows(e.selection.top, 1)); }
    insertRowBelow()    { this.run((e) => { e.insertRows(e.selection.bottom + 1, 1); e.moveTo(e.selection.bottom + 1, e.column); }); }
    insertColumnLeft()  { this.run((e) => e.insertColumns(e.selection.left, 1)); }
    insertColumnRight() { this.run((e) => { e.insertColumns(e.selection.right + 1, 1); e.moveTo(e.row, e.selection.right + 1); }); }
    removeRows()        { this.run((e) => e.removeRows()); }
    removeColumns()     { this.run((e) => e.removeColumns()); }
    moveRows(by)        { this.run((e) => e.moveRows(by)); }
    moveColumns(by)     { this.run((e) => e.moveColumns(by)); }
    look(key, value)    { this.run((e) => e.setLook(key, value)); }
    plain()             { this.run((e) => e.plain()); }
    columnAlign(align)  { this.run((e) => e.setColumn("align", align)); }
    /* the table's text style, an undo step of its own */
    setStyle(name)      { this.run((e) => e.setStyle(name)); }

    undo() {
        if (this.edit && this.edit.undo())
            this.changed();
    }

    redo() {
        if (this.edit && this.edit.redo())
            this.changed();
    }

    copy() {
        if (this.edit)
            Clipboard.Copy(this.edit.text !== null ? this.edit.text : this.edit.copy());
    }

    cut() {
        if (!this.edit || this.edit.text !== null)
            return;
        this.copy();
        this.edit.clear();
        this.changed();
    }

    paste() {
        Clipboard.Paste((text) => {
            if (!text || !this.edit)
                return;
            this.edit.paste(text);
            this.changed();
        });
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
