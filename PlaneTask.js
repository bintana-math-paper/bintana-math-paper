/*
 * PlaneTask -- a plane plot traced in a worker.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * An implicit curve, a region or a field is thousands of compiled values,
 * a second or more the first time the sheet shows it.  `PaperForm.planeDefer`
 * hands `Plane.request` here and draws the answer when it comes; the worker
 * has only what the request carries, so `Plane.work` answers
 * `{ window: true }` for a plot that needs more (a name the request did not
 * resolve) and the window traces that one itself.
 */
import { Plane } from "mathpaper";

export class PlaneTask extends Task {
    Run(request) {
        return Plane.work(request);
    }
}
