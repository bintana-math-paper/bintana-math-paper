/*
 * MathAssist -- MathRegion's completion candidates and hover help, apart from
 * the widgets: the words a prefix offers, and what a formula's slot names
 * (the signature of the function around it or the unit/constant/definition
 * of a symbol).
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class MathAssist {

    /* The completion words starting with `text`, case-insensitively, up to
     * eight, without an exact match; Ctrl+Space (`force`) offers even one
     * letter. */
    static completions(words, text, force) {
        if (!text || (!force && text.length < 2))
            return [];
        const prefix = String(text).toLowerCase();
        const matches = [];
        const list = words || [];
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (item.toLowerCase().indexOf(prefix) === 0 && item !== text) {
                matches.push(item);
                if (matches.length >= 8)
                    break;
            }
        }
        return matches;
    }

    /* The signature of the function whose argument is in this slot, or the
     * unit/constant/definition a symbol names; `definitionOf(name)` answers a
     * paper definition's value and region, or "". */
    static help(ast, slot, definitionOf) {
        if (!ast || !slot)
            return "";
        let node = MathEdit.target(slot);
        if (!node)
            return "";
        if (node.type === "sym" && definitionOf) {
            const defined = definitionOf(node.name);
            if (defined)
                return defined;
        }
        if (node.type === "call") {
            const defined = definitionOf && definitionOf(node.name);
            return defined || Catalog.help(node.name);
        }
        let parent = MathEdit.parentOf(ast, node);
        while (parent) {
            if (parent.type === "call") {
                const defined = definitionOf && definitionOf(parent.name);
                return defined || Catalog.help(parent.name);
            }
            if (parent === ast)
                break;
            node = parent;
            parent = MathEdit.parentOf(ast, node);
        }
        if (slot.kind === "leaf" && slot.node && slot.node.type === "sym") {
            const defined = definitionOf && definitionOf(slot.node.name);
            if (defined)
                return defined;
            return Catalog.help(slot.node.name);
        }
        return "";
    }
}
