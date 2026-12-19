/*
 * ImportForm -- a CSV, TSV or spreadsheet brought into the paper raw.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The cells are shown as a spreadsheet shows them, columns A, B, … and rows
 * from 1; a drag over them, or a range written as A2:C20, chooses what
 * comes in.  It comes in as a table (`table` region, edited on the sheet,
 * a name optional) or as a matrix of numbers (`name := [ … ]`, refused when
 * a cell is no number).  Nothing is read into the cells and nothing is
 * added to them: no summary, no fit, no chart.
 *
 * `ImportForm.open(source, onImport)`: `source` is `{ title, sheets, read }`
 * -- the sheets' names and `read(i)`, their cells as rows of strings -- and
 * `onImport` receives `{ as: "table" | "matrix", name, header, rows,
 * source }` (`source`, the matrix's definition).
 */
"use strict";

export class ImportForm extends Form {

    static open(source, onImport) {
        const dlg = new ImportForm();
        dlg.source = source;
        dlg.onImport = onImport;
        dlg.Modal = true;
        dlg.loading = true;
        dlg.LblFile.Text = source.title || "";
        const several = (source.sheets || []).length > 1;
        dlg.LblSheet.Visible = dlg.SheetList.Visible = several;
        dlg.SheetList.Items = several ? source.sheets : [""];
        dlg.SheetList.Index = 0;
        dlg.TxtName.Text = ImportForm.nameFor(source.title || "");
        dlg.loading = false;
        dlg.readSheet(0);
        dlg.Show();
        Timer.After(0, () => dlg.Cells.SetFocus());
        return dlg;
    }

    /* A name for what is imported: the file's, when the paper can use it. */
    static nameFor(title) {
        const base = String(title).split(".")[0].trim().toLowerCase().split(" ").join("_")
                                  .split("-").join("_");
        return base && Tabular.nameOk(base) ? base : "data";
    }

    /* The sheet's cells, the whole of them chosen. */
    readSheet(index) {
        try {
            this.rows = this.source.read(index) || [];
        } catch (error) {
            this.rows = [];
            this.problem(Locale.Text("Could not read the sheet: {0}", Engine.message(error)));
        }
        this.height = this.rows.length;
        this.width = Tabular.columns(this.rows);
        this.range = this.height && this.width
                   ? { top: 0, left: 0, bottom: this.height - 1, right: this.width - 1 } : null;
        /* a first row of words over cells of numbers names the columns */
        const first = this.rows[0] || [];
        const second = this.rows[1] || [];
        this.ChkHeader.Active = first.length > 0 && first.some((c) => String(c).trim()) &&
                                first.every((c) => Tabular.number(c) === null) &&
                                second.some((c) => Tabular.number(c) !== null);
        this.sizeGrid();
        this.showRange();
    }

    /* ---------------------------------------------------------- the grid */

    static get cellWidth() { return 96; }
    static get cellHeight() { return 22; }
    static get rowHead() { return 48; }
    /* the rows the grid shows; the range may run past them */
    static get shown() { return 500; }

    sizeGrid() {
        const rows = Math.min(this.height, ImportForm.shown);
        this.Cells.Width = ImportForm.rowHead + Math.max(1, this.width) * ImportForm.cellWidth + 1;
        this.Cells.Height = (rows + 1) * ImportForm.cellHeight + 1;
        this.LblShown.Visible = this.height > ImportForm.shown;
        this.LblShown.Text = Locale.Text("The first {0} of {1} rows are shown; a written range reaches every one.",
                                         ImportForm.shown, this.height);
        this.Cells.Redraw();
    }

    Cells_Draw(p, width, height) {
        const W = ImportForm.cellWidth, H = ImportForm.cellHeight, left = ImportForm.rowHead;
        p.Color = "#ffffff";
        p.Rectangle(0, 0, width, height);
        p.Fill();
        const rows = Math.min(this.height, ImportForm.shown);
        /* the headings, as a spreadsheet's */
        p.Color = "#f0f0f0";
        p.Rectangle(0, 0, width, H);
        p.Fill();
        p.Rectangle(0, 0, left, height);
        p.Fill();
        const r = this.range;
        if (r) {
            p.Color = "rgba(53,132,228,0.16)";
            const bottom = Math.min(r.bottom, rows - 1);
            if (bottom >= r.top) {
                p.Rectangle(left + r.left * W, (r.top + 1) * H, (r.right - r.left + 1) * W,
                            (bottom - r.top + 1) * H);
                p.Fill();
                if (this.ChkHeader.Active) {
                    p.Color = "rgba(53,132,228,0.18)";
                    p.Rectangle(left + r.left * W, (r.top + 1) * H, (r.right - r.left + 1) * W, H);
                    p.Fill();
                }
            }
        }
        p.LineWidth = 1;
        p.Color = "#d0d0d0";
        for (let k = 0; k <= rows + 1; k++) {
            p.MoveTo(0, k * H + 0.5);
            p.LineTo(width, k * H + 0.5);
            p.Stroke();
        }
        for (let c = 0; c <= this.width; c++) {
            p.MoveTo(left + c * W + 0.5, 0);
            p.LineTo(left + c * W + 0.5, height);
            p.Stroke();
        }
        p.Font = Document.canvasFont("Cantarell 9");
        p.Color = "#555555";
        for (let c = 0; c < this.width; c++) {
            const name = Tabular.columnName(c);
            p.Text(name, left + c * W + (W - p.TextWidth(name)) / 2, 5);
        }
        for (let k = 0; k < rows; k++) {
            const name = String(k + 1);
            p.Text(name, left - 6 - p.TextWidth(name), (k + 1) * H + 5);
        }
        p.Color = "#1c1c1c";
        for (let k = 0; k < rows; k++)
            for (let c = 0; c < this.width; c++) {
                const text = String((this.rows[k] || [])[c] === undefined ? "" : this.rows[k][c]);
                if (!text)
                    continue;
                p.Push();
                p.ClipRectangle(left + c * W + 3, (k + 1) * H, W - 6, H);
                p.Text(text, left + c * W + 5, (k + 1) * H + 5);
                p.Pop();
            }
        if (r) {
            p.Color = "#1c71d8";
            p.LineWidth = 2;
            const bottom = Math.min(r.bottom, rows - 1);
            p.Rectangle(left + r.left * W + 1, (r.top + 1) * H + 1, (r.right - r.left + 1) * W - 1,
                        (Math.max(bottom, r.top) - r.top + 1) * H - 1);
            p.Stroke();
        }
    }

    /* The cell under a point, inside the sheet; a heading takes its whole
     * column or row. */
    cellAt(x, y) {
        const W = ImportForm.cellWidth, H = ImportForm.cellHeight;
        const rows = Math.min(this.height, ImportForm.shown);
        if (!rows || !this.width)
            return null;
        const column = x < ImportForm.rowHead ? -1
                     : Math.max(0, Math.min(this.width - 1, Math.floor((x - ImportForm.rowHead) / W)));
        const row = y < H ? -1 : Math.max(0, Math.min(rows - 1, Math.floor(y / H) - 1));
        return { row: row, column: column };
    }

    Cells_MouseDown(x, y, button, ctrl, shift) {
        if (button !== 1)
            return;
        const at = this.cellAt(x, y);
        if (!at)
            return;
        this.Cells.SetFocus();
        if (at.row < 0 && at.column < 0) {
            this.BtnAll_Click();
            return;
        }
        if (at.row < 0) {
            /* a column heading: the whole column */
            this.anchor = { row: 0, column: at.column };
            this.drag = "column";
            this.select({ top: 0, bottom: this.height - 1, left: at.column, right: at.column });
            return;
        }
        if (at.column < 0) {
            this.anchor = { row: at.row, column: 0 };
            this.drag = "row";
            this.select({ top: at.row, bottom: at.row, left: 0, right: this.width - 1 });
            return;
        }
        this.anchor = shift && this.range ? { row: this.range.top, column: this.range.left } : at;
        this.drag = "cell";
        this.selectTo(at);
    }

    selectTo(at) {
        const a = this.anchor;
        if (this.drag === "column")
            this.select({ top: 0, bottom: this.height - 1,
                          left: Math.min(a.column, Math.max(0, at.column)),
                          right: Math.max(a.column, Math.max(0, at.column)) });
        else if (this.drag === "row")
            this.select({ top: Math.min(a.row, Math.max(0, at.row)),
                          bottom: Math.max(a.row, Math.max(0, at.row)),
                          left: 0, right: this.width - 1 });
        else
            this.select({ top: Math.min(a.row, Math.max(0, at.row)),
                          bottom: Math.max(a.row, Math.max(0, at.row)),
                          left: Math.min(a.column, Math.max(0, at.column)),
                          right: Math.max(a.column, Math.max(0, at.column)) });
    }

    Cells_MouseMove(x, y) {
        if (!this.drag)
            return;
        const at = this.cellAt(x, y);
        if (at)
            this.selectTo(at);
    }

    Cells_MouseUp(x, y) {
        this.drag = null;
    }

    select(range) {
        this.range = range;
        this.showRange();
    }

    /* The range written beside the grid, and its size. */
    showRange() {
        this.loading = true;
        this.TxtRange.Text = this.range ? Tabular.rangeText(this.range) : "";
        this.loading = false;
        this.showSize();
        this.Cells.Redraw();
    }

    showSize() {
        const r = this.range;
        this.LblSize.Text = r ? Locale.Text("{0} rows × {1} columns", r.bottom - r.top + 1,
                                            r.right - r.left + 1) : "";
        this.problem("");
    }

    TxtRange_Change() {
        if (this.loading)
            return;
        const range = Tabular.parseRange(this.TxtRange.Text, this.height, this.width);
        if (!range) {
            this.problem(Locale.Text("{0} is no range of this sheet, which has {1} rows and columns A to {2}",
                                     this.TxtRange.Text.trim(), this.height,
                                     Tabular.columnName(Math.max(0, this.width - 1))));
            return;
        }
        this.range = range;
        this.showSize();
        this.Cells.Redraw();
    }

    BtnAll_Click() {
        if (this.height && this.width)
            this.select({ top: 0, left: 0, bottom: this.height - 1, right: this.width - 1 });
    }

    SheetList_Select() {
        if (!this.loading)
            this.readSheet(this.SheetList.Index);
    }

    ChkHeader_Click() {
        this.Cells.Redraw();
    }

    AsList_Select() {
        this.problem("");
    }

    TxtName_Change() {
        this.problem("");
    }

    problem(text) {
        this.LblProblem.Text = text;
        this.LblProblem.Visible = text !== "";
    }

    /* ---------------------------------------------------------- import */

    /* What comes in, or null with the reason shown. */
    result() {
        if (!this.range) {
            this.problem(Locale.Text("There are no cells to import."));
            return null;
        }
        const rows = Tabular.cut(this.rows, this.range);
        const name = this.TxtName.Text.trim();
        const header = this.ChkHeader.Active === true;
        if (name && !Tabular.nameOk(name)) {
            this.problem(Locale.Text("{0} is not a name the paper can use.", name));
            return null;
        }
        if (this.AsList.Index === 1) {
            if (!name) {
                this.problem(Locale.Text("A matrix needs a name."));
                return null;
            }
            const body = header ? rows.slice(1) : rows;
            const origin = { top: this.range.top + (header ? 1 : 0), left: this.range.left };
            try {
                return { as: "matrix", name: name, header: header, rows: body,
                         source: Tabular.matrixSource(name, body, origin) };
            } catch (error) {
                this.problem(Engine.message(error));
                return null;
            }
        }
        return { as: "table", name: name, header: header, rows: rows,
                 range: Tabular.originRange(this.range, this.height),
                 sheet: (this.source.sheets || []).length ? this.source.sheets[this.SheetList.Index] : "" };
    }

    BtnImport_Click() {
        const result = this.result();
        if (!result)
            return;
        this.Close();
        if (this.onImport)
            this.onImport(result);
    }

    BtnCancel_Click() {
        this.Close();
    }
}
