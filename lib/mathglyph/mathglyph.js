/*
 * MathGlyph -- the JavaScript half of the optional native font-outline plugin.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `MathGlyphNative` is installed by mathglyph.so when the runtime finds it
 * beside this file.  Without the shared object this library is still valid;
 * `available()` answers false and the caller keeps its own fallback.
 */
"use strict";

export class MathGlyph {

    /* Available() -> bool
     *   whether the native half was loaded
     */
    static available() {
        return typeof MathGlyphNative !== "undefined";
    }

    /* Outline(font, glyph, size) -> object
     *   the glyph's real outline: `Commands` is a flat array of 1 x y (move),
     *   2 x y (line), 3 x1 y1 x2 y2 x y (cubic) and 4 (close), in pixels with
     *   the baseline at the origin and y pointing down.  `Advance`, `XMin`,
     *   `YMin`, `XMax` and `YMax` are in the same pixels.
     */
    static outline(font, glyph, size) {
        if (!MathGlyph.available())
            throw new Error("MathGlyph: the native half is not loaded");
        return MathGlyphNative.Outline(font, glyph, size);
    }
}
