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
 */
import { Engine } from "mathpaper";

export class SceneTask extends Task {
    Run(message) {
        return Engine.workScene(message);
    }
}
