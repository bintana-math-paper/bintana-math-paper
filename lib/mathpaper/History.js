/*
 * History -- a paper's undo/redo steps and its clean point.  Each step is a
 * snapshot text and the two callbacks that put it back on the sheet; the
 * state object is shared with the step beside it, so an undo entry holds one
 * snapshot and not two.  A change that recorded no step of its own is folded
 * into the next step instead of being dropped by a later Undo.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class History {

    /* `snapshot()` reads the document as text; `restore(text)` parses it back
     * into the window; `onChange` updates the Undo and Redo buttons. */
    constructor(snapshot, restore, onChange) {
        this.take = snapshot;
        this.apply = restore;
        this.undoStack = new UndoStack();
        this.undoStack.Limit = 100;
        this.undoStack.OnChange = () => {
            if (onChange)
                onChange();
        };
        this.committed = "";
        this.currentState = null;
    }

    get undo() { return this.undoStack; }

    get canUndo() { return this.undoStack.CanUndo; }
    get canRedo() { return this.undoStack.CanRedo; }

    snapshot() {
        return this.take();
    }

    /* Close the paper or start with no document. */
    clear() {
        this.undoStack.Clear();
        this.undoStack.MarkClean();
        this.committed = "";
        this.currentState = null;
    }

    /* A new document has just been loaded or evaluated: it is clean. */
    reset() {
        this.undoStack.Clear();
        this.undoStack.MarkClean();
        this.committed = this.snapshot();
        this.currentState = { text: this.committed };
    }

    markClean() {
        this.undoStack.MarkClean();
    }

    isClean() {
        return this.snapshot() === this.committed;
    }

    restore(text) {
        this.apply(text);
        this.committed = this.snapshot();
        if (this.currentState)
            this.currentState.text = this.committed;
    }

    /* One undo step, from the document as the last step left it to the
     * document as it is.  `readOnly` refuses to record anything. */
    commit(text, readOnly) {
        if (readOnly)
            return false;
        const after = this.snapshot();
        if (after === this.committed)
            return false;
        const before = this.currentState || { text: this.committed };
        const next = { text: after };
        this.committed = after;
        this.currentState = next;
        /* Add's first callback is the redo, the second the undo. */
        this.undoStack.Add(text, () => {
            this.currentState = next;
            this.restore(next.text);
        }, () => {
            this.currentState = before;
            this.restore(before.text);
        });
        return true;
    }

    flush(text) {
        return this.commit(text, false);
    }

    undoStep() {
        return this.undoStack.Undo();
    }

    redoStep() {
        return this.undoStack.Redo();
    }

    /* A step a view recorded itself (an in-place formula or text edit).
     * Like `commit`, it keeps `currentState` at the state the step left so
     * the next ordinary step captures the right "before" and undo/redo of
     * either kind agree. */
    record(text, redo, undo) {
        const before = this.currentState || { text: this.committed };
        const next = { text: this.snapshot() };
        this.committed = next.text;
        this.currentState = next;
        this.undoStack.Add(text, () => {
            this.currentState = next;
            redo();
            next.text = this.snapshot();
            this.committed = next.text;
        }, () => {
            this.currentState = before;
            undo();
            before.text = this.snapshot();
            this.committed = before.text;
        });
    }

    /* The document moved with a custom step, without changing the step. */
    sync() {
        this.committed = this.snapshot();
    }

    /* What a pass ends with: a clean result updates the clean point. */
    refresh(clean) {
        if (clean) {
            this.committed = this.snapshot();
            if (this.currentState)
                this.currentState.text = this.committed;
        }
    }
}
