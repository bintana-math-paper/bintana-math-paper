/*
 * Control -- the pure half of a sheet control: a slider, stepper or check
 * linked to a scalar numeric definition in the same paper.  The value lives
 * in that definition (name := number [unit]), never in a second field on the
 * control; this module finds it, formats it, reads pointer gestures and draws
 * the control in the PDF, while the application supplies the widget layer.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class SheetControl {

    static finite(value) {
        return typeof value === "number" && value === value &&
               value !== Infinity && value !== -Infinity;
    }

    static kinds() {
        return ["slider", "stepper", "check"];
    }

    static kindName(kind) {
        return kind === "stepper" || kind === "check" ? kind : "slider";
    }

    /* The persisted shape: only the link and the gesture's range.  The value
     * is the target definition's right side. */
    static normalize(region) {
        let kind = SheetControl.kindName(region && region.kind);
        let name = region && typeof region.name === "string"
                 ? region.name.trim().slice(0, 120) : "";
        if (name && typeof Engine !== "undefined" && !Engine.identifier(name))
            name = "";
        let min = region ? Number(region.min) : 0;
        let max = region ? Number(region.max) : 10;
        let step = region ? Number(region.step) : 1;
        if (!SheetControl.finite(min))
            min = 0;
        if (!SheetControl.finite(max))
            max = 10;
        if (!(max > min)) {
            min = 0;
            max = 10;
        }
        if (!SheetControl.finite(step) || step <= 0)
            step = (max - min) / 10 || 1;
        if (step > max - min)
            step = max - min;
        if (kind === "check") {
            min = 0;
            max = 1;
            step = 1;
        }
        return { type: "control", name: name, kind: kind,
                 min: min, max: max, step: step };
    }

    static numberText(value) {
        const v = Number(value);
        if (!SheetControl.finite(v))
            return "";
        if (v === 0)
            return "0";
        return String(Number(v.toPrecision(12)));
    }

    static quantityText(value, unit) {
        const number = SheetControl.numberText(value);
        return unit ? number + " " + unit : number;
    }

    /* A definition a control can drive: a math region with a plain name and
     * one number with an optional unit on its right side.  The last such
     * definition wins, as it does in the paper. */
    static target(document, name) {
        const wanted = String(name === undefined || name === null
                              ? "" : name).trim();
        if (!document || !wanted || typeof Engine === "undefined")
            return null;
        for (let i = document.regions.length - 1; i >= 0; i--) {
            const region = document.regions[i];
            if (!region || region.type !== "math")
                continue;
            let definition = null;
            try {
                definition = Engine.definition(String(region.source || ""));
            } catch (error) {
                continue;
            }
            if (!definition || definition.unit || definition.names ||
                definition.name !== wanted ||
                Engine.parameters(definition.name).length)
                continue;
            try {
                const quantity = Engine.parseQuantity(definition.rhs,
                                                      region.source);
                return { region: region, index: i, definition: definition,
                         quantity: quantity };
            } catch (error) {
                return null;
            }
        }
        return null;
    }

    /* Every scalar number definition a new control could link to, once per
     * name, the later definition winning and therefore first. */
    static targets(document) {
        const out = [], seen = [];
        if (!document || typeof Engine === "undefined")
            return out;
        for (let i = document.regions.length - 1; i >= 0; i--) {
            const region = document.regions[i];
            if (!region || region.type !== "math" ||
                region.locked === true)
                continue;
            let definition = null;
            try {
                definition = Engine.definition(String(region.source || ""));
            } catch (error) {
                continue;
            }
            if (!definition || definition.unit || definition.names ||
                !Engine.identifier(definition.name) ||
                Engine.parameters(definition.name).length ||
                seen.indexOf(definition.name) >= 0)
                continue;
            try {
                const quantity = Engine.parseQuantity(definition.rhs,
                                                      region.source);
                seen.push(definition.name);
                out.push({ name: definition.name, region: region, index: i,
                           definition: definition, quantity: quantity });
            } catch (error) {
                /* an expression or a non-number cannot be driven by a slider */
            }
        }
        return out;
    }

    /* The runtime fields the pass stores on every control, drawn by the
     * sheet, the PDF and the exports. */
    static sync(document, region) {
        region.error = "";
        region.value = null;
        region.unit = "";
        region.checked = false;
        if (!region.name) {
            region.error = Locale.Text("the control has no definition");
            return;
        }
        const found = SheetControl.target(document, region.name);
        if (!found) {
            region.error = Locale.Text("{0} is not a single number definition",
                                       region.name);
            return;
        }
        region.value = found.quantity.value;
        region.unit = found.quantity.unit;
        region.checked = found.quantity.value !== 0;
    }

    static label(region) {
        if (region.error)
            return region.error;
        if (!SheetControl.finite(region.value))
            return (region.name || "?") + " = …";
        return (region.name || "?") + " = " +
               SheetControl.quantityText(region.value, region.unit || "");
    }

    static exportText(region) {
        return SheetControl.label(region);
    }

    static height(region) {
        const height = Number(region && region.height);
        return SheetControl.finite(height) && height > 0 ? height : 48;
    }

    /* A range around the current value for a new control: 40 steps across,
     * with a step one decade below the value's magnitude. */
    static defaultRange(value) {
        const current = SheetControl.finite(value) ? value : 0;
        const magnitude = Math.abs(current);
        let step = 1;
        if (magnitude > 0) {
            const exp = Math.floor(Math.log(magnitude) / Math.LN10);
            step = Math.pow(10, exp - 1);
            if (step < 0.01)
                step = 0.01;
        }
        const span = step * 40;
        let min = Math.floor((current - span / 2) / step + 1e-9) * step;
        let max = Math.ceil((current + span / 2) / step - 1e-9) * step;
        if (!(max > min))
            max = min + step;
        return { min: Number(min.toPrecision(12)),
                 max: Number(max.toPrecision(12)),
                 step: Number(step.toPrecision(12)) };
    }

    static quantize(control, value) {
        const spec = SheetControl.normalize(control);
        let valueNumber = Number(value);
        if (!SheetControl.finite(valueNumber))
            valueNumber = spec.min;
        valueNumber = Math.max(spec.min, Math.min(spec.max, valueNumber));
        const k = Math.round((valueNumber - spec.min) / spec.step);
        let out = spec.min + k * spec.step;
        if (out > spec.max + 1e-12)
            out = spec.min + (k - 1) * spec.step;
        if (out < spec.min - 1e-12)
            out = spec.min;
        return Number(out.toPrecision(12));
    }

    static stepValue(control, direction) {
        const spec = SheetControl.normalize(control);
        const current = SheetControl.quantize(spec, control.value);
        return SheetControl.quantize(spec, current + (direction < 0 ? -1 : 1) *
                                                spec.step);
    }

    static toggleValue(control) {
        const current = SheetControl.quantize(control, control.value);
        return current !== 0 ? 0 : 1;
    }

    /* Write a value into the linked definition's linear source, preserving
     * its name and unit.  False when the definition is missing or the value
     * is already that value. */
    static writeValue(document, control, value) {
        const found = SheetControl.target(document, control.name);
        if (!found || found.region.locked === true)
            return false;
        const next = SheetControl.quantize(control, value);
        const number = SheetControl.numberText(next);
        const unit = found.quantity.unit
                   ? " " + found.quantity.unit : "";
        const source = found.definition.name + " := " + number + unit;
        if (found.region.source === source) {
            SheetControl.sync(document, control);
            return false;
        }
        found.region.source = source;
        SheetControl.sync(document, control);
        return true;
    }

    /* The shared geometry of the drawn control and its hit areas. */
    static trackGeometry(width, height) {
        const pad = 12;
        return { x0: pad, x1: Math.max(pad + 1, width - pad),
                 y: Math.max(18, height - 12) };
    }

    static stepGeometry(width, height) {
        const size = 24, gap = 4, right = 10;
        const plus = { x: Math.max(10, width - right - size),
                       y: Math.max(2, (height - size) / 2) };
        const minus = { x: Math.max(2, plus.x - gap - size), y: plus.y };
        return { size: size, plus: plus, minus: minus };
    }

    static checkGeometry(width, height) {
        const size = 20;
        return { x: 10, y: Math.max(2, (height - size) / 2), size: size };
    }

    static hit(control, width, height, px, py) {
        if (!control || control.error || py < 0 || py > height)
            return "";
        if (control.kind === "stepper") {
            const boxes = SheetControl.stepGeometry(width, height);
            const inside = (box) => px >= box.x - 2 &&
                                    px <= box.x + boxes.size + 2 &&
                                    py >= box.y - 2 &&
                                    py <= box.y + boxes.size + 2;
            if (inside(boxes.minus))
                return "minus";
            if (inside(boxes.plus))
                return "plus";
            return "";
        }
        if (control.kind === "check") {
            const box = SheetControl.checkGeometry(width, height);
            if (px >= box.x - 4 && px <= box.x + box.size + 4 &&
                py >= box.y - 4 && py <= box.y + box.size + 4)
                return "check";
            return "";
        }
        const track = SheetControl.trackGeometry(width, height);
        if (px >= track.x0 - 10 && px <= track.x1 + 10 &&
            py >= track.y - 12 && py <= height)
            return "track";
        return "";
    }

    static trackValue(control, width, height, px) {
        const spec = SheetControl.normalize(control);
        const track = SheetControl.trackGeometry(width, height);
        if (!(track.x1 > track.x0))
            return spec.min;
        const t = Math.max(0, Math.min(1, (px - track.x0) /
                                          (track.x1 - track.x0)));
        return SheetControl.quantize(spec, spec.min + t * (spec.max - spec.min));
    }

    static fitText(p, text, maxWidth) {
        let value = String(text === undefined || text === null ? "" : text);
        if (!maxWidth || p.TextWidth(value) <= maxWidth)
            return value;
        while (value.length > 1 && p.TextWidth(value + "…") > maxWidth)
            value = value.slice(0, -1);
        return value + "…";
    }

    static drawButton(p, box, size, symbol) {
        p.Color = "#ffffff";
        p.Rectangle(box.x, box.y, size, size);
        p.Fill();
        p.Color = "#9a9a9a";
        p.LineWidth = 1;
        p.Rectangle(box.x, box.y, size, size);
        p.Stroke();
        p.Color = "#333333";
        p.Font = Document.pageFont("Cantarell Bold 12");
        const w = p.TextWidth(symbol), h = p.TextHeight(symbol);
        p.Text(symbol, box.x + (size - w) / 2, box.y + (size - h) / 2);
    }

    /* Draw one control into a width x height page-point box at (x, y). */
    static draw(p, region, x, y, width, height) {
        height = SheetControl.finite(height) && height > 0 ? height
                                                       : SheetControl.height(region);
        p.Push();
        p.Translate(x, y);
        p.ClipRectangle(0, 0, width, height);
        p.Color = "#f7f7f7";
        p.Rectangle(0.5, 0.5, Math.max(1, width - 1),
                    Math.max(1, height - 1));
        p.Fill();
        p.Color = region.error ? "#a51d2d" : "#b8b8b8";
        p.LineWidth = 1;
        p.Rectangle(0.5, 0.5, Math.max(1, width - 1),
                    Math.max(1, height - 1));
        p.Stroke();

        if (region.error) {
            p.Color = "#a51d2d";
            p.Font = Document.pageFont("Cantarell 10");
            const text = SheetControl.fitText(p, region.error, Math.max(10, width - 20));
            p.Text(text, 10, Math.max(4, (height - p.TextHeight(text)) / 2));
            p.Pop();
            return;
        }

        const label = SheetControl.label(region);
        if (region.kind === "check") {
            const box = SheetControl.checkGeometry(width, height);
            const size = box.size;
            p.Color = "#ffffff";
            p.Rectangle(box.x, box.y, size, size);
            p.Fill();
            p.Color = "#6a6a6a";
            p.LineWidth = 1.5;
            p.Rectangle(box.x, box.y, size, size);
            p.Stroke();
            if (region.checked || region.value !== 0) {
                p.Color = "#1c71d8";
                p.LineWidth = 2.5;
                p.MoveTo(box.x + size * 0.20, box.y + size * 0.52);
                p.LineTo(box.x + size * 0.42, box.y + size * 0.75);
                p.LineTo(box.x + size * 0.82, box.y + size * 0.25);
                p.Stroke();
            }
            p.Color = "#222222";
            p.Font = Document.pageFont("Cantarell 10");
            const maxWidth = Math.max(10, width - box.x - size - 18);
            const text = SheetControl.fitText(p, label, maxWidth);
            p.Text(text, box.x + size + 8,
                   Math.max(4, (height - p.TextHeight(text)) / 2));
            p.Pop();
            return;
        }

        if (region.kind === "stepper") {
            const boxes = SheetControl.stepGeometry(width, height);
            const maxWidth = Math.max(10, boxes.minus.x - 16);
            p.Color = "#222222";
            p.Font = Document.pageFont("Cantarell 10");
            const text = SheetControl.fitText(p, label, maxWidth);
            p.Text(text, 10, Math.max(4, (height - p.TextHeight(text)) / 2));
            SheetControl.drawButton(p, boxes.minus, boxes.size, "−");
            SheetControl.drawButton(p, boxes.plus, boxes.size, "+");
            p.Pop();
            return;
        }

        p.Color = "#222222";
        p.Font = Document.pageFont("Cantarell 10");
        const text = SheetControl.fitText(p, label, Math.max(10, width - 20));
        p.Text(text, 10, 5);

        const track = SheetControl.trackGeometry(width, height);
        const spec = SheetControl.normalize(region);
        const value = SheetControl.finite(region.value) ? region.value : spec.min;
        const t = Math.max(0, Math.min(1, (value - spec.min) /
                                          (spec.max - spec.min)));
        const knob = track.x0 + t * (track.x1 - track.x0);
        p.Color = "#c2c2c2";
        p.LineWidth = 3;
        p.MoveTo(track.x0, track.y);
        p.LineTo(track.x1, track.y);
        p.Stroke();
        if (knob > track.x0) {
            p.Color = "#3584e4";
            p.LineWidth = 3;
            p.MoveTo(track.x0, track.y);
            p.LineTo(knob, track.y);
            p.Stroke();
        }
        p.Color = "#3584e4";
        p.Arc(knob, track.y, 7, 0, 360);
        p.Fill();
        p.Color = "#ffffff";
        p.Arc(knob, track.y, 3, 0, 360);
        p.Fill();
        p.Pop();
    }
}
