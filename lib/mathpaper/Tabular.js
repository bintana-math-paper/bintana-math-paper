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
        const origin = Tabular.originValue(region.origin);
        if (origin)
            out.origin = origin;
        /* a frame that continues in another (see `resolve`) */
        const id = Document.linkIdValue(region.id), next = Document.linkIdValue(region.next);
        if (id)
            out.id = id;
        if (next)
            out.next = next;
        return out;
    }

    /* Where an imported table's cells came from, for Reload: the file (as
     * written: relative to the paper's folder, or absolute), the sheet of a
     * workbook by name, the range (open at the bottom when it reached the
     * last row) and whether its first row names the columns. */
    static originValue(value) {
        if (!value || typeof value !== "object" || typeof value.path !== "string" || !value.path.trim())
            return null;
        const out = { path: value.path.trim(),
                      range: typeof value.range === "string" ? value.range.trim() : "" };
        if (typeof value.sheet === "string" && value.sheet)
            out.sheet = value.sheet;
        return out;
    }

    /* A range as Reload keeps it: open at the bottom when it reaches the
     * last of `height` rows, so the rows a file gains come in. */
    static originRange(range, height) {
        if (range.bottom < height - 1)
            return Tabular.rangeText(range);
        return Tabular.columnName(range.left) + (range.top + 1) + ":" + Tabular.columnName(range.right);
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

    /* A plot of a named table: the points of each column of numbers
     * against the first, over the first's range and a little more.  The
     * plot region's data, or `{ problem }` when the table has nothing to
     * plot. */
    static plotOf(region) {
        if (!region || !region.name || region.header !== true)
            return { problem: Locale.Text("Give the table a name and a heading row first (Table settings…)") };
        const columns = Tabular.definitions(region).filter((d) => d.name !== region.name);
        if (columns.length < 2)
            return { problem: Locale.Text("The table needs two columns of numbers to plot") };
        const x = columns[0].name;
        const rows = (region.rows || []).slice(1);
        const at = Tabular.text(region.rows[0][0]) === x ? 0
                 : region.rows[0].findIndex((cell) => Tabular.text(cell).trim() === x);
        const xs = rows.map((row) => Number(Tabular.number(Tabular.text(row[at]))));
        let lo = Math.min(...xs), hi = Math.max(...xs);
        const pad = hi > lo ? 0.05 * (hi - lo) : 1;
        lo -= pad;
        hi += pad;
        const curves = columns.slice(1).map((c) => ({ kind: "points", x: x, y: c.name, joined: false,
                                                      name: c.name }));
        return { type: "plot", curves: curves, xauto: true,
                 xmin: Number(lo.toPrecision(6)), xmax: Number(hi.toPrecision(6)),
                 xlabel: x, ylabel: curves.length === 1 ? curves[0].y : "",
                 legend: curves.length > 1 ? "top-left" : "none" };
    }

    /* The same in 3D: the first two columns of numbers are x and y, and
     * each other column a set of points over them; the range is the
     * data's. */
    static plot3dOf(region) {
        if (!region || !region.name || region.header !== true)
            return { problem: Locale.Text("Give the table a name and a heading row first (Table settings…)") };
        const columns = Tabular.definitions(region).filter((d) => d.name !== region.name);
        if (columns.length < 3)
            return { problem: Locale.Text("The table needs three columns of numbers to plot in 3D") };
        const x = columns[0].name, y = columns[1].name;
        return Document.plot3dValue({
            type: "plot3d", surfaces: [], panels: [], autorange: true,
            data: columns.slice(2).map((c) => ({ label: c.name, x: x, y: y, z: c.name }))
        });
    }

    /* ----------------------------------------------------- importing
     * A spreadsheet's or a CSV's cells come in raw: a range of them, the
     * columns named as a spreadsheet names them (A … Z, AA …), rows from 1. */

    /* Column 0 is A, 25 is Z, 26 is AA. */
    static columnName(index) {
        let n = index + 1, out = "";
        while (n > 0) {
            const k = (n - 1) % 26;
            out = String.fromCharCode(65 + k) + out;
            n = Math.floor((n - 1) / 26);
        }
        return out;
    }

    static columnIndex(name) {
        let n = 0;
        for (const c of name.toUpperCase())
            n = n * 26 + (c.charCodeAt(0) - 64);
        return n - 1;
    }

    /* "B2:D20" as `{ top, left, bottom, right }` (from 0, inclusive) inside
     * `height` rows and `width` columns: "B2:D" runs to the last row, "B:D"
     * takes every row, "B2" is one cell and "" the whole sheet; null for
     * what is no range or falls outside. */
    static parseRange(text, height, width) {
        const t = String(text || "").trim().toUpperCase().split(" ").join("");
        if (!t)
            return height && width ? { top: 0, left: 0, bottom: height - 1, right: width - 1 } : null;
        const end = new Regex(/^([A-Z]{1,3})([0-9]*)$/);
        const parts = t.split(":");
        if (parts.length > 2)
            return null;
        const a = end.Match(parts[0]);
        const b = end.Match(parts.length === 2 ? parts[1] : parts[0]);
        if (!a || !b)
            return null;
        const left = Tabular.columnIndex(a.Group(1)), right = Tabular.columnIndex(b.Group(1));
        const top = a.Group(2) ? Number(a.Group(2)) - 1 : 0;
        let bottom = b.Group(2) ? Number(b.Group(2)) - 1 : height - 1;
        if (parts.length === 1 && a.Group(2))
            bottom = top;
        const out = { top: Math.min(top, bottom), bottom: Math.max(top, bottom),
                      left: Math.min(left, right), right: Math.max(left, right) };
        if (out.top < 0 || out.left < 0 || out.bottom >= height || out.right >= width)
            return null;
        return out;
    }

    static rangeText(range) {
        return Tabular.columnName(range.left) + (range.top + 1) + ":" +
               Tabular.columnName(range.right) + (range.bottom + 1);
    }

    /* A sheet read by `Xlsx.Read` or `ReadSheet` as rows of strings, every
     * cell as the workbook has it (a number as its digits, an empty one ""). */
    static sheetRows(sheet) {
        const rows = sheet && Array.isArray(sheet.Rows) ? sheet.Rows : [];
        return rows.map((row) => (Array.isArray(row) ? row : []).map((cell) =>
            cell === undefined || cell === null ? "" : String(cell)));
    }

    /* A table as a CSV, its cells as written: a comma between them, a cell
     * with a comma, a semicolon, a quote, a newline or an edge space in
     * quotes. */
    static csv(region) {
        const quote = (cell) => {
            const text = Tabular.text(cell);
            if (new Regex(/[,;"\n]/).IsMatch(text) || text !== text.trim())
                return '"' + text.split('"').join('""') + '"';
            return text;
        };
        return Tabular.value(region).rows.map((row) => row.map(quote).join(",")).join("\n") + "\n";
    }

    /* A table as an `Xlsx.Write` sheet: its first row the headings, the
     * rest the rows.  A column is numbers when every filled cell below the
     * first is one and none has a leading zero (an identifier, 007, stays
     * text); a decimal comma is read as a point.  Read back, it is the same
     * cells. */
    static xlsxSheet(region, name) {
        const rows = Tabular.value(region).rows.map((row) => row.map((cell) => Tabular.text(cell)));
        const head = rows[0] || [""];
        const body = rows.slice(1);
        const columns = head.map((text, c) => {
            const filled = body.map((row) => row[c].trim()).filter((t) => t !== "");
            const numeric = filled.length > 0 && filled.every((t) =>
                Tabular.number(t) !== null && !new Regex(/^[-+]?0[0-9]/).IsMatch(t));
            return { Text: text, Kind: numeric ? "number" : "text" };
        });
        return {
            Name: String(name || "Table").slice(0, 31),
            Columns: columns,
            Rows: body.map((row) => row.map((t, c) =>
                columns[c].Kind === "number" ? (t.trim() === "" ? null : Number(Tabular.number(t))) : t))
        };
    }

    /* The cells of a range, every row as wide as the range. */
    static cut(rows, range) {
        const out = [];
        for (let r = range.top; r <= range.bottom; r++) {
            const row = [];
            for (let c = range.left; c <= range.right; c++) {
                const cell = rows[r] ? rows[r][c] : "";
                row.push(cell === undefined || cell === null ? "" : String(cell));
            }
            out.push(row);
        }
        return out;
    }

    /* A matrix of the paper from raw cells: `name := [a, b; c, d]`, or an
     * Error saying which cell is no number, by its place in the sheet
     * (`origin`, the range's top left). */
    static matrixSource(name, rows, origin) {
        const at = origin || { top: 0, left: 0 };
        const lines = [];
        for (let r = 0; r < rows.length; r++) {
            const cells = [];
            for (let c = 0; c < rows[r].length; c++) {
                const value = Tabular.number(rows[r][c]);
                if (value === null)
                    throw new Error(Locale.Text("a matrix takes numbers only, and cell {0} is \"{1}\"",
                                                Tabular.columnName(at.left + c) + (at.top + r + 1),
                                                rows[r][c]));
                cells.push(value);
            }
            lines.push(cells.join(", "));
        }
        if (!lines.length)
            throw new Error(Locale.Text("the range is empty"));
        return name + " := [" + lines.join("; ") + "]";
    }

    /* What a frame of a chain shows (`resolve`): its slice of the head's
     * rows, with the head's look; a table on its own is itself. */
    static view(data) {
        return data && data._eff ? data._eff : data;
    }

    /* ------------------------------------------- frames of a long table
     * A table may name the frame that continues it (`next`, by `id`, both
     * document-local), as a text frame does.  The first frame holds every
     * row; each frame shows the rows that fit its height, the ones that
     * continue it repeat the heading row, and the last shows the rest and
     * grows.  An association the person makes, not an automatic page break:
     * the paper is still a free layout. */

    /* How many rows a frame of `height` points holds, at least one. */
    static capacity(height, styles, style) {
        const line = Tabular.lineHeight(styles, style), pad = 5;
        return Math.max(1, Math.floor((height - pad) / (line + pad)));
    }

    /* The chain a table starts or belongs to, as region indices from its
     * head; [index] for a table on its own. */
    static chain(document, index) {
        const regions = document.regions;
        const byId = new Map();
        regions.forEach((r, i) => {
            const id = r && r.type === "table" ? Document.linkIdValue(r.id) : "";
            if (id && !byId.has(id))
                byId.set(id, i);
        });
        const nextOf = (i) => {
            const next = Document.linkIdValue(regions[i].next);
            const at = next ? byId.get(next) : undefined;
            return at === undefined || at === i ? -1 : at;
        };
        let head = index;
        const seen = new Set([head]);
        for (let guard = 0; guard < regions.length; guard++) {
            const id = Document.linkIdValue(regions[head].id);
            let prev = -1;
            if (id)
                for (let i = 0; i < regions.length; i++)
                    if (i !== head && regions[i] && regions[i].type === "table" &&
                        Document.linkIdValue(regions[i].next) === id) {
                        prev = i;
                        break;
                    }
            if (prev < 0 || seen.has(prev))
                break;
            seen.add(prev);
            head = prev;
        }
        const chain = [head], walked = new Set([head]);
        for (let at = head, guard = 0; guard < regions.length; guard++) {
            const next = nextOf(at);
            if (next < 0 || walked.has(next))
                break;
            walked.add(next);
            chain.push(next);
            at = next;
        }
        return chain;
    }

    /* Give every frame of every chain its view (`_eff`): the rows it shows
     * and the columns as wide as the whole table's.  A table on its own
     * loses any old one.  Called wherever the paper is laid out
     * (`TextFlow.resolve`), and cheap when no table is linked. */
    static resolve(document) {
        if (!document || !Array.isArray(document.regions))
            return;
        const regions = document.regions;
        let linked = false;
        for (const r of regions) {
            if (r && r.type === "table") {
                if (r._eff)
                    delete r._eff;
                if (Document.linkIdValue(r.next) || Document.linkIdValue(r.id))
                    linked = true;
            }
        }
        if (!linked)
            return;
        const done = new Set();
        for (let i = 0; i < regions.length; i++) {
            const r = regions[i];
            if (!r || r.type !== "table" || done.has(i))
                continue;
            const chain = Tabular.chain(document, i);
            chain.forEach((k) => done.add(k));
            if (chain.length < 2)
                continue;
            const head = regions[chain[0]];
            const source = Array.isArray(head.rows) ? head.rows : [];
            const styles = document.textStyles;
            const style = head.style || "body";
            const repeat = head.header === true && source.length > 0;
            /* the columns as wide as the whole table makes them */
            const widths = Tabular.layout(null, 1e9, { ...head, _eff: undefined },
                                          styles, 1).widths;
            let from = 0;
            for (let k = 0; k < chain.length; k++) {
                const frame = regions[chain[k]];
                const last = k === chain.length - 1;
                const geometry = Document.geometryOf(frame);
                const room = Tabular.capacity(geometry ? geometry.height : 0, styles, style);
                const lead = k > 0 && repeat ? [source[0]] : [];
                const take = last ? source.length - from : Math.max(0, room - lead.length);
                const body = source.slice(from, Math.min(source.length, from + take));
                from += body.length;
                frame._eff = { type: "table", rows: lead.concat(body), columns: head.columns,
                               header: head.header === true, align: head.align,
                               border: head.border, style: head.style, _widths: widths,
                               _from: from - body.length, _lead: lead.length };
            }
        }
    }

    /* What the sheet edits for a table: the table itself, or for a frame of
     * a chain its slice (`TableFrame`). */
    static editable(document, index) {
        const region = document.regions[index];
        return region && region._eff ? new TableFrame(document, index) : region;
    }

    /* Lay a long table out in frames: the head cut to what fits under it on
     * its page, and one frame a page after it, as tall as the page's
     * margins leave, for the rest.  Answers the regions to add after the
     * head, each linked to the next, or [] when the table fits (or has no
     * more to give). */
    static paginate(document, index) {
        const head = document.regions[index];
        const styles = document.textStyles;
        const geometry = Document.geometryOf(head);
        if (!head || head.type !== "table" || !geometry)
            return [];
        const page = Document.pageOf(document), margins = Document.marginsOf(document);
        const style = head.style || "body", line = Tabular.lineHeight(styles, style), pad = 5;
        const bottom = page.height - margins.bottom, top = Document.contentTop(document);
        const total = Tabular.rows({ rows: head.rows }).length;
        const repeat = head.header === true;
        const heightFor = (rows) => rows * (line + pad) + pad;
        const firstRoom = Math.floor((bottom - geometry.y - pad) / (line + pad));
        if (total <= firstRoom || firstRoom < 2)
            return [];
        const out = [];
        let shown = firstRoom;
        if (!Document.linkIdValue(head.id))
            head.id = TextFlow.newId(document);
        head.height = heightFor(firstRoom);
        const perPage = Math.floor((bottom - top - pad) / (line + pad));
        let pageNumber = geometry.page;
        while (shown < total) {
            pageNumber++;
            const lead = repeat ? 1 : 0;
            const left = total - shown;
            const take = Math.min(perPage - lead, left);
            const last = take >= left;
            const frame = { type: "table", rows: [], page: pageNumber, x: geometry.x, y: top,
                            width: geometry.width, height: heightFor(last ? take + lead : perPage),
                            id: TextFlow.newId({ regions: document.regions.concat(out) }) };
            (out.length ? out[out.length - 1] : head).next = frame.id;
            out.push(frame);
            shown += take;
        }
        return out;
    }

    /* The cells' texts, row by row. */
    static rows(data) {
        data = Tabular.view(data);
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
        data = Tabular.view(data);
        const rows = Tabular.rows(data);
        if (!rows.length)
            return 24;
        const line = Tabular.lineHeight(styles,
                                      data && data.style ? data.style
                                                         : "body");
        const pad = 5;
        return rows.length * (line + pad) + pad;
    }

    /* How wide the table is drawn in `width` page points: its columns, and
     * the right border's line. */
    static width(data, width, styles) {
        data = Tabular.view(data);
        if (!Tabular.rows(data).length)
            return width;
        return Math.ceil(Tabular.layout(null, width, data, styles, 1).right) + 1;
    }

    /* Where everything is: each column's left edge and width, each row's
     * top, the row height and the padding, in the painter's units; the
     * fonts are measured with `p`, or with `Text.Width` when there is none.
     * A column is its own width or its widest text's; the table is as wide
     * as its columns, narrowed to `width` when it does not fit, never
     * stretched to it.  The editor finds a cell with it and the page draws
     * with it, so the two agree.  `texts` replaces the cells' texts (the
     * editor's draft), row by row. */
    static layout(p, width, data, styles, unit, texts) {
        data = Tabular.view(data);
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
            /* a frame of a chain has its columns as wide as the whole table's */
            if (!fixed && data._widths && data._widths[c]) {
                widths.push(data._widths[c] * unit);
                continue;
            }
            let w = fixed;
            if (!fixed)
                for (let r = 0; r < rows.length; r++) {
                    const f = font(boldAt(r, c), lookAt(r, c).italic === true);
                    let measured;
                    if (p) {
                        p.Font = f;
                        measured = p.TextWidth(rows[r][c] || "");
                    } else {
                        measured = Text.Width(rows[r][c] || "", f);
                    }
                    w = Math.max(w, measured + 2 * pad);
                }
            widths.push(Math.max(w, 24 * unit));
        }
        /* narrowed to the room there is, every column alike */
        let total = 0;
        for (const w of widths)
            total += w;
        if (total > width && total > 0 && width > 0) {
            const scale = width / total;
            for (let c = 0; c < columns; c++)
                widths[c] *= scale;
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

    /* How a cell is aligned: its own alignment, its column's, then the
     * table's -- the drawing's and the exports' one rule. */
    static alignAt(data, row, column) {
        data = Tabular.view(data);
        const cell = Tabular.look(((data.rows || [])[row] || [])[column]);
        const given = Array.isArray(data.columns) ? data.columns[column] || {} : {};
        return cell.align || given.align || Document.textAlign(data.align);
    }

    /* A column's alignment, before any cell's own. */
    static columnAlign(data, column) {
        data = Tabular.view(data);
        const given = Array.isArray(data.columns) ? data.columns[column] || {} : {};
        return given.align || Document.textAlign(data.align);
    }

    /* Where a cell's text starts, as it is aligned (`alignAt`). */
    static textLeft(p, layout, data, row, column, text) {
        data = Tabular.view(data);
        const align = Tabular.alignAt(data, row, column);
        const x = layout.lefts[column], w = layout.widths[column];
        const textWidth = p.TextWidth(text);
        if (align === "center")
            return x + (w - textWidth) / 2;
        if (align === "right")
            return x + w - layout.pad - textWidth;
        return x + layout.pad;
    }

    static draw(p, width, height, data, styles, unit, texts) {
        data = Tabular.view(data);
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
