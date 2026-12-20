/*
 * PaperSpell -- the runtime's optional Spell global behind one guard:
 * dictionaries, language choice, readiness, scan, corrections, Add and
 * Ignore.  Without libspelling or an installed dictionary every call answers
 * empty or false, so the window and the spelling review stay usable.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperSpell {

    static available() {
        if (typeof Spell === "undefined" || !Spell)
            return false;
        try {
            return Spell.Available === true;
        } catch (error) {
            return false;
        }
    }

    static languages() {
        if (typeof Spell === "undefined" || !Spell)
            return [];
        try {
            const list = Spell.Languages();
            return Array.isArray(list) ? list : [];
        } catch (error) {
            return [];
        }
    }

    static supports(code) {
        if (typeof code !== "string" || !code)
            return false;
        if (typeof Spell === "undefined" || !Spell)
            return false;
        try {
            return Spell.Supports(code) === true;
        } catch (error) {
            return false;
        }
    }

    /* The installed code in effect: the chosen one when it is supported,
     * else `""`, which follows the desktop's language (`Spell.Language`). */
    static language(code) {
        return PaperSpell.supports(code) ? code : "";
    }

    static ready(code) {
        if (typeof code === "string" && code)
            return PaperSpell.supports(code);
        return PaperSpell.available();
    }

    static scan(text, code) {
        if (!text || typeof Spell === "undefined" || !Spell)
            return [];
        try {
            const found = code ? Spell.Scan(text, code) : Spell.Scan(text);
            return Array.isArray(found) ? found : [];
        } catch (error) {
            return [];
        }
    }

    static corrections(word, code) {
        if (!word || typeof Spell === "undefined" || !Spell)
            return [];
        try {
            const list = code ? Spell.Corrections(word, code)
                              : Spell.Corrections(word);
            return Array.isArray(list) ? list : [];
        } catch (error) {
            return [];
        }
    }

    /* Add and Ignore let the runtime's own error reach their caller, which
     * shows it in the review dialog or logs it from the editor's menu. */
    static add(word, code) {
        if (!word || typeof Spell === "undefined" || !Spell)
            return false;
        if (code)
            Spell.Add(word, code);
        else
            Spell.Add(word);
        return true;
    }

    static ignore(word, code) {
        if (!word || typeof Spell === "undefined" || !Spell)
            return false;
        if (code)
            Spell.Ignore(word, code);
        else
            Spell.Ignore(word);
        return true;
    }
}
