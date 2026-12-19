/*
 * TextFlow -- manual continuations between text regions.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A text frame may name the frame that continues it (`next`, by `id`, both
 * document-local).  The first frame of a chain holds the whole source; the
 * others are frames of the same story.  `resolve` lays the story out through
 * the chain: every frame but the last keeps its own height and shows the
 * lines that fit, the last shows the rest and grows with it.  This is an
 * association the person makes, not an automatic page break.
 */
"use strict";

export class TextFlow {

    static newId(document) {
        const used = new Set();
        if (document && Array.isArray(document.regions)) {
            for (const region of document.regions) {
                const id = Document.linkIdValue(region.id);
                if (id)
                    used.add(id);
            }
        }
        let n = (TextFlow.seq = (TextFlow.seq || 0) + 1);
        let id = "t" + Date.now().toString(36) + "-" + n.toString(36);
        while (used.has(id))
            id = "t" + Date.now().toString(36) + "-" + (++n).toString(36);
        TextFlow.seq = n;
        return id;
    }

    static idMap(document) {
        const map = new Map();
        if (!document || !Array.isArray(document.regions))
            return map;
        for (let i = 0; i < document.regions.length; i++) {
            const region = document.regions[i];
            if (!region || region.type !== "text")
                continue;
            const id = Document.linkIdValue(region.id);
            if (id && !map.has(id))
                map.set(id, i);
        }
        return map;
    }

    static nextIndex(document, index) {
        const regions = document && document.regions;
        const region = regions && regions[index];
        if (!region || region.type !== "text")
            return -1;
        const next = Document.linkIdValue(region.next);
        if (!next)
            return -1;
        const at = TextFlow.idMap(document).get(next);
        return at === undefined || at === index ? -1 : at;
    }

    static previousIndex(document, index) {
        const regions = document && document.regions;
        const region = regions && regions[index];
        if (!region || region.type !== "text")
            return -1;
        const id = Document.linkIdValue(region.id);
        if (!id)
            return -1;
        for (let i = 0; i < regions.length; i++) {
            const other = regions[i];
            if (i !== index && other && other.type === "text" &&
                Document.linkIdValue(other.next) === id)
                return i;
        }
        return -1;
    }

    static chain(document, index) {
        const regions = document && document.regions;
        if (!regions || !regions[index] || regions[index].type !== "text")
            return [index];
        let head = index;
        const seen = new Set([head]);
        for (let guard = 0; guard < regions.length; guard++) {
            const prev = TextFlow.previousIndex(document, head);
            if (prev < 0 || seen.has(prev))
                break;
            seen.add(prev);
            head = prev;
        }
        const chain = [head];
        const walked = new Set([head]);
        let at = head;
        for (let guard = 0; guard < regions.length; guard++) {
            const next = TextFlow.nextIndex(document, at);
            if (next < 0 || walked.has(next))
                break;
            walked.add(next);
            chain.push(next);
            at = next;
        }
        return chain;
    }

    static headIndex(document, index) {
        const chain = TextFlow.chain(document, index);
        return chain.length ? chain[0] : index;
    }

    /* What can change a frame's slice: the text styles, every text region's
     * content, style and link, and the geometry of each frame that hands
     * text on.  The last frame's height follows its text, so it is left out
     * and a fit does not invalidate the resolved chain. */
    static key(document) {
        const parts = [JSON.stringify(document.textStyles || ""),
                       JSON.stringify(document.mathStyles || "")];
        const regions = document.regions;
        for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            if (!region || region.type !== "text") {
                parts.push("x");
                continue;
            }
            const next = Document.linkIdValue(region.next);
            const fixed = next !== "" || region.heightMode === "fixed";
            const inset = Document.insetOf(region);
            parts.push([
                "t", i, Document.linkIdValue(region.id), next,
                region.source || "", region.rich === true ? 1 : 0,
                region.style || "", region.align || "",
                region.toc === true ? 1 : 0,
                inset.top, inset.right, inset.bottom, inset.left,
                region.heightMode === "fixed" ? 1 : 0,
                fixed ? region.width : "", fixed ? region.height : ""
            ].join("|"));
        }
        return parts.join("\u0001");
    }

    /* Lay every linked chain out and attach `_flow` to its frames: `head`,
     * `prev`, `next`, `start`, `end`, `last`, `model` (the frame's slice) and
     * `rich`.  Standalone text regions lose any old `_flow`. */
    static resolve(document) {
        if (!document || !Array.isArray(document.regions))
            return;
        Tabular.resolve(document);
        Document.syncStories(document);
        const key = TextFlow.key(document);
        if (document._textFlowReady === true &&
            document._textFlowKey === key)
            return;
        document._textFlowKey = key;
        const stylesKey = JSON.stringify(document.textStyles || "") + "\u0002" +
                          JSON.stringify(document.mathStyles || "");
        const regions = document.regions;
        for (const region of regions)
            delete region._flow;
        const byId = TextFlow.idMap(document);
        const incoming = new Map();
        for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            if (!region || region.type !== "text")
                continue;
            const next = Document.linkIdValue(region.next);
            if (!next)
                continue;
            const target = byId.get(next);
            if (target === undefined || target === i)
                continue;
            if (!incoming.has(target))
                incoming.set(target, i);
        }
        for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            if (!region || region.type !== "text" || incoming.has(i))
                continue;
            const chain = [];
            const seen = new Set();
            let at = i;
            while (at >= 0 && !seen.has(at)) {
                const current = regions[at];
                if (!current || current.type !== "text")
                    break;
                seen.add(at);
                chain.push(at);
                at = TextFlow.nextIndex(document, at);
            }
            const head = regions[chain[0]];
            if (chain.length < 2 && head.heightMode !== "fixed")
                continue;
            const rich = head.rich === true;
            const headSource = head.source || "";
            let model;
            const modelCache = head._textFlowModel;
            if (modelCache && modelCache.source === headSource &&
                modelCache.rich === rich) {
                model = modelCache.model;
            } else {
                model = Rich.parse(headSource, rich);
                head._textFlowModel = { source: headSource, rich: rich,
                                        model: model };
            }
            let start = 0;
            for (let k = 0; k < chain.length; k++) {
                const frame = regions[chain[k]];
                const last = k === chain.length - 1;
                const geometry = Document.geometryOf(frame);
                const width = geometry ? geometry.width : 499;
                const inset = Document.insetOf(frame);
                const insetKey = [inset.top, inset.right, inset.bottom,
                                  inset.left].join(",");
                const fixed = !last || frame.heightMode === "fixed";
                let end = model.text.length;
                let overflow = 0;
                if (fixed) {
                    /* Height resizing keeps the source, width and style, so
                     * the whole-block layout is reusable and only the line
                     * that fits the new height is found again. */
                    const measureCache = frame._textFlowMeasure;
                    let layout = null;
                    if (measureCache && measureCache.source === headSource &&
                        measureCache.rich === rich && measureCache.start === start &&
                        measureCache.width === width &&
                        measureCache.style === frame.style &&
                        measureCache.align === frame.align &&
                        measureCache.insetKey === insetKey &&
                        measureCache.stylesKey === stylesKey)
                        layout = measureCache.layout;
                    if (!layout) {
                        const rest = Rich.slice(model, start, model.text.length);
                        const measure = {
                            type: "text", style: frame.style,
                            align: frame.align, rich: rich, inset: frame.inset
                        };
                        layout = Pdf.textLayout(
                            measure, width, document.textStyles, rest, null,
                            document.mathStyles);
                        frame._textFlowMeasure = {
                            source: headSource, rich: rich, start: start,
                            width: width, style: frame.style,
                            align: frame.align, insetKey: insetKey,
                            stylesKey: stylesKey, layout: layout
                        };
                    }
                    const capacity = geometry
                                   ? geometry.height - inset.bottom : Infinity;
                    const fit = Pdf.textFitOffset(layout, capacity);
                    end = Math.min(model.text.length, start + fit);
                    if (!last && end < start)
                        end = start;
                    if (last && end < model.text.length)
                        overflow = model.text.length - end;
                }
                const slice = Rich.slice(model, start, end);
                frame._flow = {
                    head: chain[0],
                    prev: k > 0 ? chain[k - 1] : -1,
                    next: k < chain.length - 1 ? chain[k + 1] : -1,
                    start: start,
                    end: end,
                    last: last,
                    fixed: fixed,
                    overflow: overflow,
                    model: slice,
                    rich: rich
                };
                start = end;
            }
        }
        document._textFlowReady = true;
    }

    /* Associate `sourceIndex` with `targetIndex` as its continuation.  Any
     * text already in the target joins the end of the story; the target's
     * frame keeps its geometry. */
    static link(document, sourceIndex, targetIndex) {
        const regions = document && document.regions;
        if (!regions || sourceIndex === targetIndex)
            return null;
        const source = regions[sourceIndex], target = regions[targetIndex];
        if (!source || !target || source.type !== "text" ||
            target.type !== "text" || source.toc === true ||
            target.toc === true || source.style === "title" ||
            target.style === "title")
            return null;
        if (TextFlow.nextIndex(document, sourceIndex) >= 0)
            return null;
        if (TextFlow.previousIndex(document, targetIndex) >= 0)
            return null;
        const sourceChain = TextFlow.chain(document, sourceIndex);
        if (sourceChain.indexOf(targetIndex) >= 0)
            return null;
        const headIndex = sourceChain[0];
        const head = regions[headIndex];
        const rich = head.rich === true;
        if (typeof target.source === "string" && target.source.length > 0) {
            let extra = target.source;
            if ((target.rich === true) !== rich)
                extra = Rich.serialize(Rich.parse(extra, target.rich === true),
                                       rich);
            head.source = head.source ? head.source + "\n" + extra : extra;
        }
        /* The target's own chain, if it had one, rides after it. */
        const targetChain = TextFlow.chain(document, targetIndex);
        target.source = "";
        const merged = sourceChain.concat(targetChain);
        for (const at of merged) {
            const frame = regions[at];
            if (!frame)
                continue;
            frame.rich = rich;
            frame.style = head.style;
            frame.align = head.align;
        }
        if (!Document.linkIdValue(head.id))
            head.id = TextFlow.newId(document);
        if (!Document.linkIdValue(source.id))
            source.id = TextFlow.newId(document);
        if (!Document.linkIdValue(target.id) || target.id === source.id)
            target.id = TextFlow.newId(document);
        source.next = target.id;
        TextFlow.resolve(document);
        return { head: headIndex, source: sourceIndex, target: targetIndex };
    }

    /* Split the chain just before `index`: the part up to `index` keeps the
     * story's prefix and `index` starts a story with the suffix. */
    static unlinkBefore(document, index) {
        const regions = document && document.regions;
        if (!regions || !regions[index] || regions[index].type !== "text")
            return false;
        const prev = TextFlow.previousIndex(document, index);
        if (prev < 0)
            return false;
        TextFlow.resolve(document);
        const chain = TextFlow.chain(document, index);
        const headIndex = chain[0];
        const head = regions[headIndex];
        const region = regions[index];
        const flow = region._flow;
        if (!flow)
            return false;
        const rich = head.rich === true;
        const model = Rich.parse(head.source || "", rich);
        const before = Rich.slice(model, 0, flow.start);
        const after = Rich.slice(model, flow.start, model.text.length);
        head.source = Rich.serialize(before, rich);
        region.source = Rich.serialize(after, rich);
        region.rich = rich;
        delete regions[prev].next;
        TextFlow.resolve(document);
        return true;
    }

    static unlinkAfter(document, index) {
        const next = TextFlow.nextIndex(document, index);
        return next >= 0 && TextFlow.unlinkBefore(document, next);
    }

    /* Heal the chain before removing `index` from the document.  Removing a
     * head hands the story to its successor; removing a middle frame joins
     * its predecessor to its successor. */
    static detach(document, index) {
        const regions = document && document.regions;
        const region = regions && regions[index];
        if (!region || region.type !== "text")
            return;
        const prev = TextFlow.previousIndex(document, index);
        const next = TextFlow.nextIndex(document, index);
        if (prev >= 0) {
            if (next >= 0 && regions[next] && regions[next].id)
                regions[prev].next = regions[next].id;
            else
                delete regions[prev].next;
            return;
        }
        if (next >= 0) {
            const target = regions[next];
            target.source = region.source || "";
            target.rich = region.rich === true;
        }
    }

    /* Text style and alignment belong to the story's frames together: a
     * change on one frame of a shared story is applied to every frame in
     * its chain.  Both return whether any frame changed. */
    static setStoryStyle(document, index, style) {
        const region = document && document.regions
                     ? document.regions[index] : null;
        if (!region || region.type !== "text")
            return false;
        const value = Document.textStyleName(style) || "body";
        let changed = false;
        const chain = TextFlow.chain(document, index);
        for (const at of chain) {
            const frame = document.regions[at];
            if (!frame || frame.type !== "text")
                continue;
            if ((frame.style || "body") !== value) {
                frame.style = value;
                changed = true;
            }
        }
        return changed;
    }

    static setStoryAlign(document, index, align) {
        const region = document && document.regions
                     ? document.regions[index] : null;
        if (!region || region.type !== "text")
            return false;
        const value = Document.textAlign(align);
        let changed = false;
        const chain = TextFlow.chain(document, index);
        for (const at of chain) {
            const frame = document.regions[at];
            if (!frame || frame.type !== "text")
                continue;
            if (Document.textAlign(frame.align) !== value) {
                frame.align = value;
                changed = true;
            }
        }
        return changed;
    }

    /* Join the stories of two or more selected text frames into one manual
     * chain, in reading order (page, y, x).  The first frame keeps the whole
     * concatenated story and the others become its continuations; returns
     * `{ head, count }` or null when the selection is not two different
     * stories. */
    static join(document, indices) {
        const regions = document && document.regions;
        if (!regions || !Array.isArray(indices))
            return null;
        const wanted = [];
        for (const raw of indices) {
            const index = Math.floor(Number(raw));
            if (!Document.finite(index) || index < 0 || index >= regions.length ||
                wanted.indexOf(index) >= 0)
                continue;
            const region = regions[index];
            if (!region || region.type !== "text" || region.toc === true ||
                region.style === "title" || region.locked === true)
                continue;
            wanted.push(index);
        }
        if (wanted.length < 2)
            return null;
        const groups = [];
        const seen = new Set();
        for (const index of wanted) {
            const chain = TextFlow.chain(document, index);
            const head = chain[0];
            if (seen.has(head))
                return null;
            seen.add(head);
            groups.push({ head: head, chain: chain });
        }
        const position = (group) => {
            const geometry = Document.geometryOf(regions[group.head]);
            return geometry ? geometry : { page: 1, y: 0, x: 0 };
        };
        groups.sort((a, b) => {
            const pa = position(a), pb = position(b);
            return (pa.page - pb.page) || (pa.y - pb.y) ||
                   (pa.x - pb.x) || (a.head - b.head);
        });
        const firstHead = regions[groups[0].head];
        const rich = firstHead.rich === true;
        let combined = firstHead.source || "";
        for (let g = 1; g < groups.length; g++) {
            const head = regions[groups[g].head];
            let extra = head.source || "";
            if ((head.rich === true) !== rich)
                extra = Rich.serialize(Rich.parse(extra, head.rich === true),
                                       rich);
            if (combined.length && extra.length) {
                const last = combined[combined.length - 1];
                const first = extra[0];
                if (last !== "\n" && first !== "\n")
                    combined += "\n";
            }
            combined += extra;
        }
        const all = [];
        for (const group of groups)
            for (const index of group.chain)
                all.push(index);
        for (const index of all) {
            const frame = regions[index];
            if (!Document.linkIdValue(frame.id))
                frame.id = TextFlow.newId(document);
        }
        let previous = null;
        for (let g = 0; g < groups.length; g++) {
            const chain = groups[g].chain;
            for (let k = 0; k < chain.length; k++) {
                const frame = regions[chain[k]];
                if (previous && k === 0)
                    previous.next = frame.id;
                if (k < chain.length - 1)
                    frame.next = regions[chain[k + 1]].id;
                else {
                    if (g === groups.length - 1)
                        delete frame.next;
                    previous = frame;
                }
            }
        }
        const headIndex = groups[0].head;
        for (const index of all) {
            const frame = regions[index];
            frame.rich = rich;
            frame.style = firstHead.style;
            frame.align = firstHead.align;
            frame.source = index === headIndex ? combined : "";
        }
        Document.syncStories(document);
        TextFlow.resolve(document);
        return { head: headIndex, count: all.length };
    }

    /* Text regions that can follow the region at `index`: not itself, not a
     * table of contents or a title, not locked, and not already a
     * continuation of another frame. */
    static linkTargets(document, index) {
        const regions = document && document.regions;
        if (!regions || !regions[index] || regions[index].type !== "text")
            return [];
        const chain = new Set(TextFlow.chain(document, index));
        const out = [];
        for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            if (i === index || !region || region.type !== "text" ||
                region.toc === true || region.style === "title" ||
                region.locked === true || chain.has(i))
                continue;
            if (TextFlow.previousIndex(document, i) >= 0)
                continue;
            out.push(i);
        }
        return out;
    }

    static targetLabel(document, index) {
        const region = document.regions[index];
        const geometry = Document.geometryOf(region);
        const page = geometry ? geometry.page : 0;
        const model = Rich.parse(region.source || "", region.rich === true);
        let preview = model.text.split("\n")[0].trim();
        if (preview.length > 24)
            preview = preview.slice(0, 23) + "…";
        if (!preview)
            preview = "(empty)";
        return "Region " + (index + 1) + " · page " + page + " · " + preview;
    }
}
