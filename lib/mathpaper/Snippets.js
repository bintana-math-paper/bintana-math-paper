/*
 * Snippets -- named fragments of a paper kept for later insertion.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A snippet is plain data: a title, an optional description and the
 * normalized regions of a selection, with their sizes and offsets relative
 * to the selection's top-left corner.  It holds no result and no cache, and
 * tags, groups and locks belong to the paper a region lives in, not to the
 * fragment: a snippet is always inserted unlocked and untagged.
 */
"use strict";

export class Snippets {

    static title(value) {
        return typeof value === "string" ? value.trim().slice(0, 80) : "";
    }

    static description(value) {
        return typeof value === "string" ? value.trim().slice(0, 400) : "";
    }

    /* One stored snippet, normalized; null when it has no title or no
     * region the document format knows. */
    static normalize(value) {
        if (!value || typeof value !== "object" || Array.isArray(value))
            return null;
        const title = Snippets.title(value.title);
        if (!title)
            return null;
        const list = Array.isArray(value.regions) ? value.regions : [];
        const regions = [];
        for (let i = 0; i < list.length; i++) {
            const raw = list[i];
            if (!raw || typeof raw !== "object" || Array.isArray(raw))
                continue;
            const copy = Document.cloneRegion(raw);
            if (!copy)
                continue;
            delete copy.tag;
            delete copy.group;
            delete copy.locked;
            delete copy.toc;
            delete copy.id;
            delete copy.next;
            delete copy.story;
            regions.push(copy);
        }
        if (!regions.length)
            return null;
        return { title: title, description: Snippets.description(value.description),
                 regions: regions };
    }

    static normalizeList(value) {
        const out = [];
        if (!Array.isArray(value))
            return out;
        for (let i = 0; i < value.length; i++) {
            const snippet = Snippets.normalize(value[i]);
            if (snippet)
                out.push(snippet);
        }
        return out;
    }

    /* A snippet made from the selected regions of `document`, in document
     * order.  Coordinates are relative to the selection's top-left corner;
     * a region from the old flow format gets a place after the placed ones. */
    static fromSelection(document, indices, title, description) {
        if (!document || !Array.isArray(indices))
            return null;
        const list = [];
        for (let k = 0; k < indices.length; k++) {
            const index = indices[k];
            if (index === undefined || index === null)
                continue;
            const region = document.regions[index];
            if (!region)
                continue;
            const copy = Document.cloneRegion(region);
            if (!copy)
                continue;
            delete copy.tag;
            delete copy.group;
            delete copy.locked;
            delete copy.toc;
            delete copy.id;
            delete copy.next;
            delete copy.story;
            list.push(copy);
        }
        if (!list.length)
            return null;
        let minX = Infinity, minY = Infinity, placed = false;
        for (let i = 0; i < list.length; i++) {
            const geometry = Document.geometryOf(list[i]);
            if (!geometry)
                continue;
            placed = true;
            minX = Math.min(minX, geometry.x);
            minY = Math.min(minY, geometry.y);
        }
        if (!placed) {
            minX = 0;
            minY = 0;
        }
        let nextY = 0;
        for (let i = 0; i < list.length; i++) {
            const copy = list[i];
            const geometry = Document.geometryOf(copy);
            if (geometry) {
                copy.page = 1;
                copy.x = Math.max(0, geometry.x - minX);
                copy.y = Math.max(0, geometry.y - minY);
                copy.width = geometry.width;
                copy.height = geometry.height;
            } else {
                copy.page = 1;
                copy.x = 0;
                copy.y = nextY;
                copy.width = 300;
                copy.height = 24;
                nextY += copy.height + 8;
            }
        }
        return Snippets.normalize({ title: title, description: description,
                                    regions: list });
    }

    /* How far right and down a snippet reaches from its anchor. */
    static extent(snippet) {
        let width = 0, height = 0;
        if (!snippet || !Array.isArray(snippet.regions))
            return { width: width, height: height };
        for (let i = 0; i < snippet.regions.length; i++) {
            const region = snippet.regions[i];
            const x = Number(region.x) || 0;
            const y = Number(region.y) || 0;
            const w = Number(region.width) > 0 ? Number(region.width) : 120;
            const h = Number(region.height) > 0 ? Number(region.height) : 24;
            width = Math.max(width, x + w);
            height = Math.max(height, y + h);
        }
        return { width: width, height: height };
    }

    static search(list, query) {
        const items = Array.isArray(list) ? list : [];
        const needle = typeof query === "string" ? query.trim().toLowerCase() : "";
        if (!needle)
            return items.slice();
        return items.filter((snippet) =>
            (snippet.title + " " + (snippet.description || ""))
                .toLowerCase().indexOf(needle) >= 0);
    }
}
