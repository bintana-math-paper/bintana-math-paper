/*
 * SceneTask -- a 3D plot's scene built in a worker.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `PaperForm.nextScene` queues the scenes a paper still needs; building one
 * in the window held it for a second or two.  The worker has Qalculate (the
 * plugin declares `BTA_PLUGIN_WORKER_SAFE`) and the paper's functions as
 * source, so `Scene3D` runs there; the answer is `Scene3D.toData`, plain
 * data the window compiles again.  A worker without Qalculate answers
 * `unavailable` and the window builds that scene itself.
 */
import { Compiled, MathAst, Scene3D } from "mathpaper";
import { Qalculate } from "qalculate";

export class SceneTask extends Task {
    Run(message) {
        if (!Qalculate.Available)
            return { unavailable: true };
        Compiled.functions = new Map();
        for (const f of message.functions || [])
            Compiled.functions.set(f.key, { params: f.params,
                                            node: MathAst.parse(f.source),
                                            source: f.source });
        /* The worker has the calculator the pass left its definitions in. */
        Compiled.constants = null;
        Compiled.unresolved = false;
        const scene = new Scene3D(message.region).build();
        return { scene: scene.toData(), error: scene.errors.join("; ") };
    }
}
