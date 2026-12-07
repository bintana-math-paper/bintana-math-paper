/*
 * Recovery -- an autosaved copy of a paper's unsaved changes.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The window writes `<paper>.autosave` every so often while the paper is
 * dirty; a clean save or close removes it.  If the process is killed, the
 * next open of that paper finds the copy and offers it, and a person who
 * accepts gets the unsaved document, still with the paper's path.
 *
 * The copy is the same JSON `Document` saves -- results are not in it -- so
 * it parses with `Document.parse` and nothing else has to know the format.
 */
"use strict";

export class Recovery {

    /* The copy beside the paper, or "" for a paper that has never been
     * saved: there is no path to put it beside, and guessing one is worse
     * than not offering it. */
    static pathFor(paperPath) {
        return typeof paperPath === "string" && paperPath ? paperPath + ".autosave" : "";
    }

    static exists(paperPath) {
        const path = Recovery.pathFor(paperPath);
        return !!path && File.Exists(path);
    }

    /* Write the document, or false when there is no path to write beside or
     * the disk refuses.  A recovery that cannot be written must not stop the
     * edit that is happening. */
    static write(document, paperPath) {
        const path = Recovery.pathFor(paperPath);
        if (!path || !document)
            return false;
        try {
            File.Save(path, document.toJSON());
            return true;
        } catch (error) {
            return false;
        }
    }

    /* The document in the copy, or null when it is absent or unreadable. */
    static read(paperPath) {
        const path = Recovery.pathFor(paperPath);
        if (!path || !File.Exists(path))
            return null;
        try {
            return Document.parse(File.Load(path));
        } catch (error) {
            return null;
        }
    }

    static clear(paperPath) {
        const path = Recovery.pathFor(paperPath);
        if (!path || !File.Exists(path))
            return;
        try {
            File.Delete(path);
        } catch (error) {
            /* a copy that cannot be removed is left for the next open */
        }
    }
}
