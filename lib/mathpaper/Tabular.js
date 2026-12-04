/*
 * Tabular -- a simple grid of text cells for a `table` region.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The region stores `rows` (an array of arrays of strings), a `header` flag,
 * an alignment and a text style.  The same `draw` paints the sheet (canvas
 * units) and the PDF (page points), so the cells print where they are shown.
 */
"use strict";

export class Tabular {

    static rows(data) {
        const rows = [];
        if (!data || !Array.isArray(data.rows))
            return rows;
        for (let r = 0; r < data.rows.length; r++) {
            if (!Array.isArray(data.rows[r]))
                continue;
            const line = [];
            for (let c = 0; c < data.rows[r].length; c++) {
                const cell = data.rows[r][c];
                line.push(cell === undefined || cell === null
                          ? "" : String(cell));
            }
            rows.push(line);
        }
        return rows;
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

    static draw(p, width, height, data, styles, unit) {
        const rows = Tabular.rows(data);
        if (!rows.length)
            return;
        const columns = Tabular.columns(rows);
        if (!columns)
            return;
        if (unit === undefined)
            unit = 1;

        const spec = Tabular.spec(styles, data.style || "body");
        const normal = Document.absoluteFont(Tabular.font(spec, false), unit);
        const header = Document.absoluteFont(Tabular.font(spec,
                                                        data.header === true),
                                             unit);
        const line = spec.size * 1.8 * unit;
        const pad = 5 * unit;
        const align = Document.textAlign(data.align);
        p.Font = normal;
        const normalHeight = Math.max(1, p.TextHeight("Ag"));
        p.Font = header;
        const headerHeight = Math.max(1, p.TextHeight("Ag"));

        const widths = new Array(columns);
        for (let c = 0; c < columns; c++) widths[c] = 0;
        for (let r = 0; r < rows.length; r++) {
            p.Font = (data.header === true && r === 0) ? header : normal;
            for (let c = 0; c < rows[r].length; c++) {
                const w = p.TextWidth(rows[r][c]) + 2 * pad;
                if (w > widths[c]) widths[c] = w;
            }
        }
        let total = 0;
        for (let c = 0; c < columns; c++) total += widths[c];
        if (total > width && total > 0) {
            const scale = width / total;
            for (let c = 0; c < columns; c++) widths[c] *= scale;
        } else if (total < width && columns) {
            const extra = (width - total) / columns;
            for (let c = 0; c < columns; c++) widths[c] += extra;
        }

        const tableHeight = rows.length * (line + pad) + pad;
        const left = 0, top = 0;
        if (data.border !== false) {
            p.LineWidth = 1;
            p.Color = p.Dark ? "#888888" : "#bbbbbb";
            const right = width;
            for (let r = 0; r <= rows.length; r++) {
                const y = top + pad / 2 + r * (line + pad);
                p.MoveTo(left, y);
                p.LineTo(right, y);
                p.Stroke();
            }
            let x = left;
            for (let c = 0; c <= columns; c++) {
                p.MoveTo(x, top);
                p.LineTo(x, top + tableHeight);
                p.Stroke();
                if (c < columns) x += widths[c];
            }
        }

        p.Color = p.Foreground || "#333333";
        for (let r = 0; r < rows.length; r++) {
            const bold = data.header === true && r === 0;
            p.Font = bold ? header : normal;
            const textHeight = bold ? headerHeight : normalHeight;
            const y = top + pad / 2 + r * (line + pad) +
                      (line - textHeight) / 2 + textHeight * 0.76;
            let x = left;
            for (let c = 0; c < columns; c++) {
                const cell = rows[r][c] === undefined ? "" : rows[r][c];
                const textWidth = p.TextWidth(cell);
                let at = x + pad;
                if (align === "center")
                    at = x + (widths[c] - textWidth) / 2;
                else if (align === "right")
                    at = x + widths[c] - pad - textWidth;
                p.Text(cell, at, y);
                x += widths[c];
            }
        }
    }
}
