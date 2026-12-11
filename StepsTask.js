/*
 * StepsTask -- a step chain computed in a worker.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The engine is interesting enough to be slow: an integral can keep GiAC for
 * much longer than a window should be frozen.  The plugin is worker-safe and
 * has its own timeout; this moves the call off the main thread.  The message
 * is the translated GiAC input (StepSource.engine on the window), and the
 * answer is plain data the dialog draws.
 */
import { GiacFlow } from "giacflow";

export class StepsTask extends Task {
    Run(message) {
        if (!GiacFlow.Available)
            return { unavailable: true };
        try {
            const result = GiacFlow.Steps(message.engine, message.timeout);
            let problems = [];
            if (result.ok && !result.timeout && result.steps &&
                result.steps.length)
                problems = GiacFlow.Verify(message.engine, result);
            return { result: result, problems: problems };
        } catch (error) {
            return { error: String(error.message || error) };
        }
    }
}
