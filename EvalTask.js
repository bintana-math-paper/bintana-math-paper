/*
 * EvalTask -- the paper evaluated in a worker.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A pass takes from a fraction of a second to a few; on the window's thread
 * the sheet froze for that long.  `PaperForm.recalculate` hands
 * `Engine.passMessage` here and applies the answer (`Engine.applyPass`),
 * then builds the 3D scenes.
 *
 * A task has the libraries its file imports and no others: `mathpaper`'s
 * own `giacflow?` does not come with it.  `Symbolic` reads `GiacFlow` as a
 * global, which the import below puts there; without it a definition's
 * calculus (`Y(x) := dsolve(…)`) was never worked out and its plot had no
 * values.  The window starts this task only when it has `giacflow` itself
 * (`PaperForm.recalculate`).
 */
import { Engine } from "mathpaper";
import { GiacFlow } from "giacflow";

export class EvalTask extends Task {
    Run(message) {
        return Engine.workPass(message);
    }
}
