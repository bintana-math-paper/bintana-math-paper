/*
 * Tabular -- a simple grid of text cells for a `table` region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The region stores `rows`, every row as long as the widest: a cell is its
 * text, as it was written or imported, or `{ text, bold, italic, color,
 * background, align }` when it has a look of its own, which goes with the
 * cell when rows or columns move.  `columns` gives each column an alignment
 * and a width (in points; none fits the text); `header` makes the first row
 * the columns' names; `name` makes the table part of the paper.  The same
 * `draw` paints the sheet (canvas units) and the PDF (page points), so the
 * cells print where they are shown.
 */
"use strict";

export class Tabular {

    /* A cell's text, whether it is a string or carries a look. */
    static text(cell) {
        if (cell && typeof cell === "object")
            return typeof cell.text === "string" ? cell.text : "";
        return cell === undefined || cell === null ? "" : String(cell);
    }

    /* A cell's look: `{ bold, italic, color, background, align }`, only
     * what it has. */
    static look(cell) {
        return cell && typeof cell === "object" ? cell : {};
    }

    /* A cell as the region keeps it: its text alone, or with its look. */
    static cellValue(cell) {
        const text = Tabular.text(cell);
        if (!cell || typeof cell !== "object")
            return text;
        const out = { text: text };
        if (cell.bold === true)
            out.bold = true;
        if (cell.italic === true)
            out.italic = true;
        if (typeof cell.color === "string" && Document.colorPattern.IsMatch(cell.color))
            out.color = cell.color;
        if (typeof cell.background === "string" && Document.colorPattern.IsMatch(cell.background))
            out.background = cell.background;
        if (["left", "center", "right"].indexOf(cell.align) >= 0)
            out.align = cell.align;
        return Dictionary.Entries(out).length > 1 ? out : text;
    }

    /* A table region as it is kept: every row as long as the widest, a
     * column entry for each column, a name the paper can use or none. */
    static value(region) {
        const rows = Array.isArray(region.rows)
                   ? region.rows.filter((row) => Array.isArray(row))
                                .map((row) => row.map((cell) => Tabular.cellValue(cell)))
                   : [];
        const width = Tabular.columns(rows);
        for (const row of rows)
            while (row.length < width)
                row.push("");
        const given = Array.isArray(region.columns) ? region.columns : [];
        const columns = [];
        for (let c = 0; c < width; c++) {
            const g = given[c] && typeof given[c] === "object" ? given[c] : {};
            const column = {};
            if (["left", "center", "right"].indexOf(g.align) >= 0)
                column.align = g.align;
            const w = Number(g.width);
            if (Document.finite(w) && w >= 12)
                column.width = Math.round(w);
            columns.push(column);
        }
        const out = {
            type: "table",
            rows: rows,
            columns: columns,
            header: region.header === true,
            align: Document.textAlign(region.align),
            border: region.border !== false,
            style: Document.textStyleName(region.style) || "body"
        };
        const name = typeof region.name === "string" ? region.name.trim() : "";
        if (name && Tabular.nameOk(name))
            out.name = name;
        return out;
    }

    /* Whether a word can be a name of the paper: what `name := 0` defines. */
    static nameOk(name) {
        try {
            const d = Engine.definition(name + " := 0");
            return !!d && d.name === name && !d.unit;
        } catch (error) {
            return false;
        }
    }

    /* A cell's number as the paper writes it -- "1,5" or "1.5" -- or null
     * for a cell that is not one. */
    static number(text) {
        const t = Engine.asciiMinus(String(text).trim());
        if (!t)
            return null;
        const source = t.indexOf(".") < 0 && t.split(",").length === 2 ? t.replace(",", ".") : t;
        return new Regex(/^[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/).IsMatch(source)
             ? source : null;
    }

    /* What a named table defines, as the paper would write it: each
     * column whose cells are all numbers, as a column vector named by its
     * heading, and the table, `name`, as a matrix when every cell below
     * the heading is a number.  `[{ name, source }]`; none for a table
     * without a name. */
    static definitions(region) {
        if (!region || region.type !== "table" || !region.name)
            return [];
        const rows = Array.isArray(region.rows) ? region.rows : [];
        const body = region.header === true ? rows.slice(1) : rows;
        if (!body.length)
            return [];
        const width = Tabular.columns(rows);
        const numbers = body.map((row) => {
            const out = [];
            for (let c = 0; c < width; c++)
                out.push(Tabular.number(Tabular.text(row[c])));
            return out;
        });
        const out = [];
        if (region.header === true)
            for (let c = 0; c < width; c++) {
                const name = Tabular.text(rows[0][c]).trim();
                if (!name || name === region.name || !Tabular.nameOk(name))
                    continue;
                const column = numbers.map((row) => row[c]);
                if (column.every((v) => v !== null))
                    out.push({ name: name, source: name + " := [" + column.join("; ") + "]" });
            }
        if (numbers.every((row) => row.every((v) => v !== null)))
            out.push({ name: region.name,
                       source: region.name + " := [" + numbers.map((row) => row.join(", ")).join("; ") + "]" });
        return out;
    }

    /* The cells' texts, row by row. */
    static rows(data) {
        if (!data || !Array.isArray(data.rows))
            return [];
        return data.rows.filter((row) => Array.isArray(row))
                        .map((row) => row.map((cell) => Tabular.text(cell)));
    }

    static columns(rows) {
        let columns = 0;
        for (let r = 0; r < rows.length; r++)
            if (rows[r].length > columns)
                columns = rows[r].length;
        return columns;
    }

    static spec(styles, name) {
        const list = Document.textStylesResolved(styles);
        const key = Document.textStyleName(name) || "body";
        return Dictionary.Has(list, key) ? Dictionary.Get(list, key)
                                         : list.body;
    }

    static font(spec, bold) {
        let out = spec.family;
        if (bold || spec.bold)
            out += " Bold";
        if (spec.italic)
            out += " Italic";
        return out + " " + spec.size;
    }

    static lineHeight(styles, name) {
        return Tabular.spec(styles, name || "body").size * 1.8;
    }

    static height(data, width, styles) {
        const rows = Tabular.rows(data);
        if (!rows.length)
            return 24;
        const line = Tabular.lineHeight(styles,
                                      data && data.style ? data.style
                                                         : "body");
        const pad = 5;
        return rows.length * (line + pad) + pad;
    }

    /* Where everything is: each column's left edge and width, each row's
     * top, the row height and the padding, in the painter's units; the
     * fonts are measured with `p`.  The editor finds a cell with it and the
     * page draws with it, so the two agree.  `texts` replaces the cells'
     * texts (the editor's draft), row by row. */
    static layout(p, width, data, styles, unit, texts) {
        const rows = texts || Tabular.rows(data);
        const columns = Tabular.columns(rows);
        if (unit === undefined)
            unit = 1;
        const spec = Tabular.spec(styles, data.style || "body");
        const fonts = {};
        const font = (bold, italic) => {
            const key = (bold ? "b" : "") + (italic ? "i" : "");
            if (!fonts[key]) {
                let name = spec.family;
                if (bold || spec.bold)
                    name += " Bold";
                if (italic || spec.italic)
                    name += " Italic";
                fonts[key] = Document.absoluteFont(name + " " + spec.size, unit);
            }
            return fonts[key];
        };
        const line = spec.size * 1.8 * unit;
        const pad = 5 * unit;
        const looks = (data.rows || []).map((row) => row.map((cell) => Tabular.look(cell)));
        const lookAt = (r, c) => (looks[r] && looks[r][c]) || {};
        const boldAt = (r, c) => (data.header === true && r === 0) || lookAt(r, c).bold === true;
        const given = Array.isArray(data.columns) ? data.columns : [];
        const widths = [];
        for (let c = 0; c < columns; c++) {
            const fixed = given[c] && Number(given[c].width) >= 12 ? Number(given[c].width) * unit : 0;
            let w = fixed;
            if (!fixed)
                for (let r = 0; r < rows.length; r++) {
                    p.Font = font(boldAt(r, c), lookAt(r, c).italic === true);
                    w = Math.max(w, p.TextWidth(rows[r][c] || "") + 2 * pad);
                }
            widths.push(Math.max(w, 24 * unit));
        }
        /* the columns without a width share what the page has left */
        let total = 0;
        for (const w of widths)
            total += w;
        const free = [];
        for (let c = 0; c < columns; c++)
            if (!(given[c] && Number(given[c].width) >= 12))
                free.push(c);
        if (total > width && total > 0) {
            const scale = width / total;
            for (let c = 0; c < columns; c++)
                widths[c] *= scale;
        } else if (total < width && free.length) {
            const extra = (width - total) / free.length;
            for (const c of free)
                widths[c] += extra;
        }
        const lefts = [];
        let x = 0;
        for (let c = 0; c < columns; c++) {
            lefts.push(x);
            x += widths[c];
        }
        const tops = [];
        for (let r = 0; r < rows.length; r++)
            tops.push(pad / 2 + r * (line + pad));
        return { rows: rows, columns: columns, widths: widths, lefts: lefts, tops: tops,
                 line: line, pad: pad, right: x, bottom: pad / 2 + rows.length * (line + pad),
                 font: font, lookAt: lookAt, boldAt: boldAt };
    }

    /* The cell at a point, `{ row, column }`, the nearest one inside. */
    static cellAt(layout, x, y) {
        if (!layout.rows.length || !layout.columns)
            return null;
        let row = Math.floor((y - layout.pad / 2) / (layout.line + layout.pad));
        row = Math.max(0, Math.min(layout.rows.length - 1, row));
        let column = layout.columns - 1;
        for (let c = 0; c < layout.columns; c++)
            if (x < layout.lefts[c] + layout.widths[c]) {
                column = c;
                break;
            }
        return { row: row, column: Math.max(0, column) };
    }

    /* A cell's rectangle, `{ x, y, w, h }`. */
    static cellBox(layout, row, column) {
        return { x: layout.lefts[column], y: layout.tops[row],
                 w: layout.widths[column], h: layout.line + layout.pad };
    }

    /* Where a cell's text starts, as it is aligned: its own alignment, its
     * column's, then the table's. */
    static textLeft(p, layout, data, row, column, text) {
        const given = Array.isArray(data.columns) ? data.columns[column] || {} : {};
        const align = layout.lookAt(row, column).align || given.align ||
                      Document.textAlign(data.align);
        const x = layout.lefts[column], w = layout.widths[column];
        const textWidth = p.TextWidth(text);
        if (align === "center")
            return x + (w - textWidth) / 2;
        if (align === "right")
            return x + w - layout.pad - textWidth;
        return x + layout.pad;
    }

    static draw(p, width, height, data, styles, unit, texts) {
        const layout = Tabular.layout(p, width, data, styles, unit, texts);
        if (!layout.rows.length || !layout.columns)
            return layout;
        const { rows, columns, widths, lefts, tops, line, pad } = layout;
        /* the cells' backgrounds, under the rules */
        for (let r = 0; r < rows.length; r++)
            for (let c = 0; c < columns; c++) {
                const background = layout.lookAt(r, c).background;
                if (background) {
                    p.Color = background;
                    p.Rectangle(lefts[c], tops[r], widths[c], line + pad);
                    p.Fill();
                }
            }
        if (data.border !== false) {
            p.LineWidth = 1;
            p.Color = p.Dark ? "#888888" : "#bbbbbb";
            for (let r = 0; r <= rows.length; r++) {
                const y = pad / 2 + r * (line + pad);
                p.MoveTo(0, y);
                p.LineTo(layout.right, y);
                p.Stroke();
            }
            for (let c = 0; c <= columns; c++) {
                const x = c < columns ? lefts[c] : layout.right;
                p.MoveTo(x, pad / 2);
                p.LineTo(x, layout.bottom);
                p.Stroke();
            }
        }
        for (let r = 0; r < rows.length; r++)
            for (let c = 0; c < columns; c++) {
                const look = layout.lookAt(r, c);
                p.Font = layout.font(layout.boldAt(r, c), look.italic === true);
                p.Color = look.color || p.Foreground || "#333333";
                const text = rows[r][c] || "";
                const textHeight = Math.max(1, p.TextHeight("Ag"));
                p.Text(text, Tabular.textLeft(p, layout, data, r, c, text),
                       tops[r] + pad / 2 + (line - textHeight) / 2);
            }
        return layout;
    }
}
