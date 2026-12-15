/*
 * StepsTask -- a step chain computed in a worker.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The engine is interesting enough to be slow: an integral can keep GiAC for
 * much longer than a window should be frozen.  Each call is a giac-flow
 * server of its own, ended by its timeout or by this task's Stop; this keeps
 * the wait off the main thread.  The message is the translated GiAC input
 * (StepSource.engine on the window) and the server's path, which a worker
 * cannot look up, and the answer is plain data the dialog draws.
 */
import { GiacFlow } from "giacflow";

export class StepsTask extends Task {
    Run(message) {
        GiacFlow.Use(message.server || "");
        if (!GiacFlow.Available)
            return { unavailable: true };
        /* the chain and its checks share one server */
        GiacFlow.Begin();
        try {
            for (const condition of message.assumes || [])
                GiacFlow.Eval("assume(" + condition + ")", 2000, this.Cancellable);
            const result = GiacFlow.Steps(message.engine, message.timeout, this.Cancellable);
            let problems = [];
            if (result.ok && !result.timeout && result.steps &&
                result.steps.length) {
                const probe = (expression) => GiacFlow.Eval(
                    expression, 2000, this.Cancellable);
                problems = GiacFlow.Verify(message.engine, result, probe);
            }
            if (this.Stopping)
                return { cancelled: true };
            return { result: result, problems: problems };
        } catch (error) {
            if (this.Stopping)
                return { cancelled: true };
            return { error: String(error.message || error) };
        } finally {
            GiacFlow.End();
        }
    }
}
