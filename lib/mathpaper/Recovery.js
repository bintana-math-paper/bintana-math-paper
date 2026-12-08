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

    /* The copy beside a saved paper, or "" for one that has no path: an
     * untitled paper keeps its copy in the cache (`untitledPath`). */
    static pathFor(paperPath) {
        return typeof paperPath === "string" && paperPath ? paperPath + ".autosave" : "";
    }

    static exists(paperPath) {
        const path = Recovery.pathFor(paperPath);
        return !!path && File.Exists(path);
    }

    /* A paper that was never saved has no path to put a copy beside; each
     * window keeps its own copy in the cache, named for the window, so two
     * of them do not overwrite each other. */
    static untitledPath(name) {
        return Path.Join(Application.CacheDirectory,
                         name || "untitled.mpaper.autosave");
    }

    /* Every untitled copy in the cache, the fixed name of an older build
     * included. */
    static untitledFiles() {
        let names = [];
        try {
            names = Directory.List(Application.CacheDirectory, "untitled*");
        } catch (error) {
            names = [];
        }
        const out = [];
        for (let i = 0; i < names.length; i++)
            if (new Regex(/^untitled(-[^\/]+)?\.mpaper\.autosave$/).IsMatch(names[i]))
                out.push(Recovery.untitledPath(names[i]));
        return out;
    }

    static hasUntitled() {
        return Recovery.untitledFiles().length > 0;
    }

    static writeUntitled(document, name) {
        try {
            File.Save(Recovery.untitledPath(name), document.toJSON());
            return true;
        } catch (error) {
            return false;
        }
    }

    static readUntitled(name) {
        try {
            return Document.parse(File.Load(Recovery.untitledPath(name)));
        } catch (error) {
            return null;
        }
    }

    static clearUntitled(name) {
        try {
            File.Delete(Recovery.untitledPath(name));
        } catch (error) {
            /* a copy that cannot be removed is left for the next start */
        }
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
