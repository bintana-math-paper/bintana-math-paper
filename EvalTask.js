/*
 * EvalTask -- the paper evaluated in a worker.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A pass takes from a fraction of a second to a few; on the window's thread
 * the sheet froze for that long.  `PaperForm.recalculate` resets Qalculate,
 * hands `Engine.passMessage` here and applies the answer (`Engine.applyPass`),
 * then builds the 3D scenes; the calculator is the one the window has, so the
 * definitions this pass makes are there when it does.
 */
import { Engine } from "mathpaper";
import { Qalculate } from "qalculate";

export class EvalTask extends Task {
    Run(message) {
        if (!Qalculate.Available)
            return { unavailable: true };
        return Engine.workPass(message);
    }
}
