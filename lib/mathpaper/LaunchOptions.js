/*
 * LaunchOptions -- the command line a window is started with: the debug
 * outputs (a capture directory, MathML, a PDF), the checks, a paper dropped or
 * handed in, a watermark, a command list for a test, and the starting page or
 * inline editor.  Parsing it is separated from the window, so the flags and
 * their names can be tested without one.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class LaunchOptions {

    constructor() {
        this.captureDirectory = "";
        this.mathmlPath = "";
        this.pdfPath = "";
        this.checkFlag = false;
        this.checkWelcomeFlag = false;
        this.checkPagesFlag = false;
        this.checkSplitFlag = false;
        this.checkPath = "";
        this.dropArgs = [];
        this.watermarkArgs = [];
        this.invokeArgs = [];
        this.savePath = "";
        this.startPage = false;
        this.startNoSidebar = false;
        this.startInline = -1;
    }

    static parse(argumentsList) {
        const out = new LaunchOptions();
        const args = argumentsList || [];
        for (let i = 0; i < args.length; i++) {
            const argument = String(args[i]);
            if (argument.indexOf("--watermark") === 0)
                out.watermarkArgs.push(argument);
            else if (argument.indexOf("--capture=") === 0)
                out.captureDirectory = argument.slice(10);
            else if (argument.indexOf("--mathml=") === 0)
                out.mathmlPath = argument.slice(9);
            else if (argument.indexOf("--pdf=") === 0)
                out.pdfPath = argument.slice(6);
            else if (argument.indexOf("--invoke=") === 0)
                out.invokeArgs.push(argument.slice(9));
            else if (argument.indexOf("--save=") === 0)
                out.savePath = argument.slice(7);
            else if (argument === "--check")
                out.checkFlag = true;
            else if (argument === "--check-welcome")
                out.checkWelcomeFlag = true;
            else if (argument === "--check-pages")
                out.checkPagesFlag = true;
            else if (argument === "--check-split")
                out.checkSplitFlag = true;
            else if (argument.indexOf("--check=") === 0) {
                out.checkFlag = true;
                out.checkPath = argument.slice(8);
            }
            else if (argument.indexOf("--drop=") === 0)
                out.dropArgs.push(argument.slice(7));
            else if (argument === "--page")
                out.startPage = true;
            else if (argument === "--no-sidebar")
                out.startNoSidebar = true;
            else if (argument.indexOf("--inline=") === 0) {
                out.startInline = Number(argument.slice(9));
                out.startPage = true;
            }
        }
        return out;
    }

    /* A run whose answer is a file or a check, not a person's window: no
     * unsaved-changes question, no recent paper reopened. */
    get output() {
        return !!(this.captureDirectory || this.mathmlPath || this.pdfPath ||
                  this.checkFlag || this.checkWelcomeFlag ||
                  this.checkPagesFlag || this.checkSplitFlag);
    }
}
