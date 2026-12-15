/*
 * PaperChecks -- the window's own assertions run by `--check-welcome`,
 * `--check-pages` and `--check-split`, without a person and with no golden.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class PaperChecks {

    /* One line per assertion, for the `--check-*` runs: the value is the
     * assertion and there is no golden. */
    static checkValue(form, prefix, what, got, want) {
        const same = got === want;
        Console.WriteLine(prefix + " " + what + ": " + got +
                          (same ? " ok" : " (want " + want + ") FAILED"));
        return same;
    }

    /* `--check-welcome`, without a person: the page a start with no paper
     * lands on, the commands a paper owns greyed, and the ways in working.
     * The values are the assertion, as in `--check`; there is no golden. */
    static checkWelcome(form) {
        let ok = true;
        const eq = (what, got, want) => form.checkValue("welcome", what, got, want);
        try {
            /* A bare stack, not a notebook: there is nothing to click between
             * a paper and no paper, and a strip over an empty workspace would
             * be a tab strip with nothing in it. */
            ok = eq("the pages are a bare stack", form.Pages.Strip, "None") && ok;
            ok = eq("with two of them", form.Pages.Count, 2) && ok;

            /* A start with nothing named leaves nothing open, which is the
             * one thing the page exists to say. */
            ok = eq("no paper is loaded", form.file.document, null) && ok;
            ok = eq("and the page is the welcome one", form.Pages.Current,
                    PAGE_WELCOME) && ok;

            /* The menu bar is on the window, so the commands that need a
             * paper have to be greyed here or they would be a crash rather
             * than a grey line; New and Open stay. */
            ok = eq("Save is greyed", form.MnuFileSave.Enabled, false) && ok;
            ok = eq("Save as", form.MnuFileSaveAs.Enabled, false) && ok;
            ok = eq("Export PNG", form.MnuPng.Enabled, false) && ok;
            ok = eq("Close paper", form.MnuFileClose.Enabled, false) && ok;
            ok = eq("Insert Math", form.MnuInsertMath.Enabled, false) && ok;
            ok = eq("Format Group", form.MnuFormatGroup.Enabled, false) && ok;
            ok = eq("Calculate", form.MnuMathCalculate.Enabled, false) && ok;
            ok = eq("Find", form.MnuEditFind.Enabled, false) && ok;
            ok = eq("while New", form.MnuFileNew.Enabled, true) && ok;
            ok = eq("and Open", form.MnuFileOpen.Enabled, true) && ok;
            ok = eq("and Preferences", form.MnuEditPreferences.Enabled,
                    true) && ok;

            /* The list, empty and not: one place decides whether there is
             * anything to open, so the menu and the page cannot disagree. */
            form.recentFiles = [];
            form.showRecent();
            ok = eq("an empty list says so", form.WelcomeRecent.Items[0],
                    Locale.Text("(none yet)")) && ok;
            ok = eq("the menu is out of reach", form.MnuFileRecent.Enabled,
                    false) && ok;
            ok = eq("and so is the page's", form.WelcomeRecent.Enabled, false) && ok;
            ok = eq("with no heading over it", form.LblWelcomeRecent.Visible,
                    false) && ok;
            ok = eq("and no empty box", form.WelcomeRecent.Visible, false) && ok;
            ok = eq("New is the door suggested", form.BtnWelcomeNew.Style,
                    "suggested-action") && ok;
            ok = eq("and Open is not", form.BtnWelcomeOpen.Style, "") && ok;

            /* Two papers, so the folder beside the name is what tells them
             * apart -- two papers called `paper.mpaper` are two papers. */
            const one = Path.Join(Application.Directory, "examples", "plane.mpaper");
            const two = Path.Join(Application.Directory, "examples", "odes.mpaper");
            form.recentFiles = [one, two];
            form.showRecent();
            ok = eq("both are listed", form.WelcomeRecent.Count, 2) && ok;
            ok = eq("with the folder beside the name", form.WelcomeRecent.Items[0],
                    Path.Name(one) + "  —  " + Path.Parent(one)) && ok;
            ok = eq("and the heading is there", form.LblWelcomeRecent.Visible,
                    true) && ok;
            ok = eq("and the list is there", form.WelcomeRecent.Visible,
                    true) && ok;
            ok = eq("and the list can be chosen from", form.WelcomeRecent.Enabled,
                    true) && ok;
            ok = eq("and the menu agrees", form.MnuFileRecent.Enabled,
                    true) && ok;
            ok = eq("Open is the door suggested", form.BtnWelcomeOpen.Style,
                    "suggested-action") && ok;
            ok = eq("and New is not", form.BtnWelcomeNew.Style, "") && ok;

            /* A door opens the workspace and gives it back its commands. */
            form.BtnWelcomeExample_Click();
            ok = eq("the example brings the workspace up", form.Pages.Current,
                    PAGE_WORK) && ok;
            ok = eq("with a paper in it", form.file.document !== null, true) && ok;
            ok = eq("and Save back", form.MnuFileSave.Enabled, true) && ok;

            /* Close paper is the way back, and the window is empty again. */
            form.closePaper();
            ok = eq("Close paper returns to the welcome page", form.Pages.Current,
                    PAGE_WELCOME) && ok;
            ok = eq("with nothing open again", form.file.document, null) && ok;
            ok = eq("and the commands greyed again",
                    form.MnuFileSave.Enabled, false) && ok;

            /* New is the other door, and it opens a blank paper. */
            form.BtnWelcomeNew_Click();
            ok = eq("New brings the workspace up", form.Pages.Current,
                    PAGE_WORK) && ok;
            ok = eq("with a blank paper", form.file.document !== null, true) && ok;
            ok = eq("and nothing to save yet", form.file.dirty, false) && ok;
        } catch (error) {
            Console.WriteLine("welcome FAILED: " + error.message);
            ok = false;
        }
        Application.Quit(ok ? 0 : 1);
    }

    /* `--check-pages`, without a person: a thumbnail per page, and the page
     * a thumbnail opens is the one marked -- including a scroll that lands
     * exactly on a fractional page top, where the integers of `ScrollY` used
     * to answer the page before.  Needs a paper of more than one page. */
    static checkPages(form) {
        let ok = true;
        const eq = (what, got, want) => form.checkValue("pages", what, got, want);
        try {
            ok = eq("there is a paper", form.file.document !== null, true) && ok;
            if (!form.file.document) {
                Application.Quit(1);
                return;
            }
            const pages = Math.max(1, Pdf.pageCount(form.file.document));
            ok = eq("with more than one page", pages > 1, true) && ok;

            /* Showing the form.Pages tab draws one thumbnail per page. */
            form.showSideTab(1);
            ok = eq("a thumbnail per page", form.pageState.thumbs.length, pages) && ok;

            const at = Math.min(3, pages);
            form.goToPage(at);
            ok = eq("the sheet shows the page asked for",
                    form.currentPageNumber(), at) && ok;
            ok = eq("and its thumbnail is the marked one",
                    form.pageState.at, at) && ok;

            /* The regression: a page top is fractional and `ScrollY` reads
             * back rounded, so a scroll exactly at the top of page N used to
             * answer N - 1. */
            const size = form.sheetSize();
            const stride = size.height * form.sheetZoom() + size.gap;
            form.Scroll.ScrollY = size.pad + (at - 1) * stride - 20;
            ok = eq("a scroll exactly at a page top is that page",
                    form.pageAtTop(), at) && ok;

            form.goToPage(1);
            ok = eq("and back to the first page",
                    form.currentPageNumber(), 1) && ok;
            ok = eq("marking the first page", form.pageState.at, 1) && ok;
        } catch (error) {
            Console.WriteLine("pages FAILED: " + error.message);
            ok = false;
        }
        Application.Quit(ok ? 0 : 1);
    }

    /* `--check-split`, without a person: the divider moves, the sidebar
     * takes the width, the sheet begins after it, and the sheet's canvas is
     * its own width -- the minimum the Scroller is handed, not the view, or
     * the split would have nothing to give.  Needs a paper, so there is a
     * sheet with a width. */
    static checkSplit(form) {
        let ok = true;
        const eq = (what, got, want) => form.checkValue("split", what, got, want);
        const size = form.sheetSize();
        const content = Math.round(size.width * form.sheetZoom()) + 2 * size.pad;
        try {
            form.Workspace.Position = 380;
            Timer.After(200, () => {
                try {
                    ok = eq("the divider moved", Math.round(form.SideTabs.Bounds().Width),
                            380) && ok;
                    ok = eq("the sheet begins after it", Math.round(form.Scroll.Bounds().X),
                            381) && ok;
                    ok = eq("the canvas is the sheet's own width",
                            form.canvasWidth(), content) && ok;
                    /* Below the 270 the form used to pin it to. */
                    form.Workspace.Position = 220;
                    Timer.After(200, () => {
                        try {
                            ok = eq("and it can go narrower",
                                    Math.round(form.SideTabs.Bounds().Width), 220) && ok;
                        } catch (error) {
                            Console.WriteLine("split FAILED: " + error.message);
                            ok = false;
                        }
                        Application.Quit(ok ? 0 : 1);
                    });
                } catch (error) {
                    Console.WriteLine("split FAILED: " + error.message);
                    Application.Quit(1);
                }
            });
        } catch (error) {
            Console.WriteLine("split FAILED: " + error.message);
            Application.Quit(1);
        }
    }
}
