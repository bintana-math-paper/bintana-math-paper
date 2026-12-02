/*
 * Document -- the persisted shape of a calculation paper.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A document is a version, a title and an ordered list of regions.  A region
 * is a plain object: `{ type: "math", source }`, `{ type: "text", source }` or
 * `{ type: "plot", expression, xmin, xmax }`.  Results are not saved; opening
 * a document evaluates it again, which is the point of a live paper.
 *
 * The JSON is deliberately all there is: a file with no hidden state, which
 * diffs in git and can be written by another tool.
 */
"use strict";

export class Document {

    constructor(title) {
        this.format = "bintana-mathpaper/1";
        this.title = typeof title === "string" && title ? title : "Untitled";
        this.regions = [];
    }

    static finite(value) {
        return typeof value === "number" && value === value &&
               value !== Infinity && value !== -Infinity;
    }

    static parse(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch (error) {
            throw new Error("this is not a Math Papper document (its JSON does not parse)");
        }

        if (!data || data.format !== "bintana-mathpaper/1" ||
            !Array.isArray(data.regions))
            throw new Error("this is not a Math Papper document (no bintana-mathpaper/1 regions)");

        const document = new Document(typeof data.title === "string" ? data.title : "Untitled");

        for (let i = 0; i < data.regions.length; i++) {
            const region = data.regions[i];
            if (!region || typeof region.type !== "string")
                continue;

            if (region.type === "math" || region.type === "text") {
                document.regions.push({
                    type: region.type,
                    source: typeof region.source === "string" ? region.source : ""
                });
            } else if (region.type === "plot") {
                let xmin = Number(region.xmin);
                let xmax = Number(region.xmax);
                if (!Document.finite(xmin)) xmin = 0;
                if (!Document.finite(xmax) || xmax === xmin) xmax = xmin + 1;
                document.regions.push({
                    type: "plot",
                    expression: typeof region.expression === "string" ? region.expression : "sin(x)",
                    xmin: xmin,
                    xmax: xmax
                });
            }
        }
        return document;
    }

    /* What a new window opens with: enough to show the three regions and a
     * unit-aware calculation, and nothing that pretends to be a full paper. */
    static example() {
        const document = new Document("A calculation paper");

        document.regions.push({
            type: "text",
            source: "Math Papper\nA text region, live math with units, and a plot.\n" +
                    "Edit a math region; everything below it is calculated again in order."
        });
        document.regions.push({ type: "math", source: "mass := 2 kg" });
        document.regions.push({ type: "math", source: "accel := 3 m/s^2" });
        document.regions.push({ type: "math", source: "force := mass*accel" });
        document.regions.push({ type: "math", source: "force =" });
        document.regions.push({
            type: "plot",
            expression: "sin(x)",
            xmin: 0,
            xmax: 6.283185307
        });
        document.regions.push({
            type: "text",
            source: "The force is mass·accel, and the plot samples sin(x) from 0 to 2π."
        });
        return document;
    }

    toData() {
        const regions = [];
        for (let i = 0; i < this.regions.length; i++) {
            const r = this.regions[i];
            if (r.type === "math" || r.type === "text")
                regions.push({ type: r.type, source: r.source });
            else if (r.type === "plot")
                regions.push({
                    type: "plot",
                    expression: r.expression,
                    xmin: r.xmin,
                    xmax: r.xmax
                });
        }
        return {
            format: this.format,
            title: this.title,
            regions: regions
        };
    }

    toJSON() {
        return JSON.stringify(this.toData(), null, 2);
    }
}
