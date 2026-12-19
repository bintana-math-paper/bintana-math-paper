/*
 * FindState -- what Find is looking for and where it was: the query's
 * options (match case, whole word), the current match index and the text
 * highlight on the sheet.  The occurrences themselves are found from the
 * document, without the window, so the search can be tested apart from it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class FindState {

    constructor() {
        this.matchCase = false;
        this.wholeWord = false;
        this.at = -1;
        this.key = "";
        this.hit = null;
    }

    options() {
        return { matchCase: this.matchCase === true,
                 wholeWord: this.wholeWord === true };
    }

    /* The identity of a query with its options: a new one starts over. */
    keyFor(query) {
        return String(query || "") + "\u0000" +
               (this.matchCase ? "1" : "0") + (this.wholeWord ? "1" : "0");
    }

    /* Whether the query changed since the last search. */
    note(query) {
        const key = this.keyFor(query);
        if (key === this.key)
            return false;
        this.key = key;
        this.at = -1;
        return true;
    }

    clear() {
        this.at = -1;
        this.hit = null;
    }

    /* The occurrences the paper holds, in reading order.  A text region
     * gives its plain words and the offsets the sheet can highlight; a
     * formula, solve, ODE or plot gives its fields, without an offset. */
    matches(document, query) {
        const q = String(query || "").trim();
        const out = [];
        if (!q || !document)
            return out;
        const options = this.options();
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (region.type === "text") {
                const plain = region.rich
                            ? Rich.plain(region.source || "")
                            : (region.source || "");
                const found = Document.findOccurrences(plain, q, options);
                for (let k = 0; k < found.length; k++)
                    out.push({ index: i, start: found[k].index,
                               end: found[k].index + found[k].length,
                               highlight: true });
                continue;
            }
            const fields = [region.source, region.equations, region.expression,
                            region.label, region.result];
            if (region.type === "plot3d")
                fields.push(...Document.plot3dFormulas(region));
            if (region.type === "plot")
                fields.push(...Plot.formulas(region));
            for (let f = 0; f < fields.length; f++) {
                if (typeof fields[f] !== "string")
                    continue;
                const found = Document.findOccurrences(fields[f], q, options);
                for (let k = 0; k < found.length; k++)
                    out.push({ index: i, start: -1, end: -1,
                               highlight: false });
            }
        }
        return out;
    }
}
