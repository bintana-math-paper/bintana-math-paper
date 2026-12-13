/*
 * SceneTask -- a 3D plot's scene built in a worker.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * `PaperForm.nextScene` queues the scenes a paper still needs; building one
 * in the window held it for a second or two.  The worker is sent the
 * paper's functions as source, the value of every name the plot writes and
 * GiAC's server (`Engine.sceneRequest`), so `Scene3D` runs there
 * (`Engine.workScene`); the answer is `Scene3D.toData`, plain data the
 * window compiles again.  A worker that fails, does not answer or meets a
 * name it was not sent leaves that scene to the window.
 *
 * `Scene3D` asks `Symbolic` (a surface solved for z), which reads `GiacFlow`
 * as a global: a task has only the libraries its file imports, so it is
 * imported here, and the window builds the scene itself without `giacflow`
 * (`PaperForm.startScene`).
 */
import { Engine } from "mathpaper";
import { GiacFlow } from "giacflow";

export class SceneTask extends Task {
    Run(message) {
        return Engine.workScene(message);
    }
}
