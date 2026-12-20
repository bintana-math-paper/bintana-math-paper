/*
 * OdeSolver -- the ODE and DAE regions of a calculation paper: explicit
 * ODEs of order 1-6, fixed and adaptive RK4 and Dormand-Prince, stiff
 * implicit Euler and trapezoidal, state events and records, index-1 DAEs
 * with projection and one- or two-step index reduction.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class OdeSolver {

    /* x0, x1 or y0 as a value and its unit. */
    static odeConstant(text, label) {
        const source = typeof text === "string" ? text.trim() : "";
        if (!source)
            throw new Error(Locale.Text("{0} is empty", label));
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(Locale.Text("{0} could not be evaluated", label));
        try {
            return Engine.odeParseQuantity(answer.Text, source);
        } catch (error) {
            throw new Error(label + ": " + error.message);
        }
    }

    /* x0/x1 keep the unit the person wrote, because an implicit right-hand
     * side is read per that unit: `y' = -y` over minutes decays per minute,
     * not per second.  The calculator's unit (SI's, `odeConstant`) is the
     * fallback when the text is not a simple number followed by a unit. */
    static odeUserConstant(text, label) {
        const written = SolveBlock.writtenQuantity(text);
        if (written)
            return written;
        const quantity = OdeSolver.odeConstant(text, label);
        if (!quantity.unit)
            return quantity;
        const source = String(text).trim();
        const space = source.lastIndexOf(" ");
        if (space < 0)
            return quantity;
        const prefix = source.slice(0, space).trim();
        const token = source.slice(space + 1).trim();
        if (!prefix || !token || Engine.finite(Number(token)))
            return quantity;
        const answer = Engine.calculator(prefix);
        if (answer.Error)
            return quantity;
        let value;
        try {
            const number = Engine.odeParseQuantity(answer.Text, prefix);
            if (number.unit)
                return quantity;
            value = number.value;
        } catch (error) {
            return quantity;
        }
        const converted = Engine.odeConvert(value + " " + token, quantity.unit);
        if (!converted)
            return quantity;
        if (Math.abs(converted.value - quantity.value) >
            1e-9 * Math.max(1, Math.abs(quantity.value)))
            return quantity;
        return { value: value, unit: token, text: value + " " + token };
    }

    /* A state keeps a simple length or derived unit, but a time is kept in
     * seconds, one number to integrate (Qalculate printed hours as hours,
     * minutes and seconds). */
    static odeStateConstant(text, label) {
        const quantity = OdeSolver.odeUserConstant(text, label);
        if (quantity.unit) {
            /* a time, by its exact factor */
            let u = null;
            try {
                u = Units.unit(quantity.unit);
            } catch (error) {
                u = null;
            }
            if (u && !u.affine && u.dims.every((d, i) => d === (i === 2 ? 1 : 0))) {
                const value = quantity.value * u.factor;
                return { value: value, unit: "s", text: value + " s" };
            }
            if (u && !u.affine)
                return quantity;
            const seconds = Engine.odeConvert(quantity.text, "s");
            if (seconds)
                return seconds;
        }
        return quantity;
    }

    /* Evaluate one right-hand side or event with the state as quantities. */
    static odeQuantity(expression, x, xUnit, names, values, units, unitHint) {
        const map = { x: xUnit ? String(x) + " " + xUnit : String(x) };
        for (let i = 0; i < names.length; i++)
            map[names[i]] = units[i] ? String(values[i]) + " " + units[i]
                                     : String(values[i]);
        const source = Engine.substitute(expression, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(Locale.Text("the ODE could not evaluate {0}", source));
        try {
            return Engine.odeParseQuantity(answer.Text, source);
        } catch (error) {
            /* an answer that is not one quantity: the state's own unit
             * makes it one number again. */
            if (!unitHint)
                throw error;
            const converted = Engine.odeConvert(source, unitHint);
            if (converted)
                return converted;
            throw error;
        }
    }

    /* A unit as the solvers compare it: as written (Qalculate respelled
     * `m/s/s` as `m/s^2`).  Cached because a derivative asks for the same
     * units thousands of times. */
    static normalizeUnit(unit) {
        if (!unit)
            return "";
        if (!Engine.unitCache)
            Engine.unitCache = {};
        if (Dictionary.Has(Engine.unitCache, unit))
            return Dictionary.Get(Engine.unitCache, unit);
        /* a unit Units reads is kept as written: it is put after a number
         * (a derivative's `(3 m/min)`), so its factor must stay, and a
         * spelling that differs is converted where it is compared */
        let normalized = unit;
        try {
            Units.unit(unit);
        } catch (error) {
            normalized = unit;
        }
        Engine.unitCache[unit] = normalized;
        return normalized;
    }

    /* A slope in the state's unit, or in state-per-x when it says so. */
    /* An ODE expression compiled with its states in their units and x in
     * its: { fn, dims }, `fn([...states, x])` in SI; null when it does not
     * compile. */
    static compiledOde(expression, names, units, xUnit) {
        const key = "ode\u0000" + expression + "\u0000" + names.join(",") + "\u0000" +
                    units.join(",") + "\u0000" + (xUnit || "");
        return SolveBlock.compiled(key, () => {
            const variables = names.map((n, i) => units[i] ? { name: n, unit: units[i] } : n);
            variables.push(xUnit ? { name: "x", unit: xUnit } : "x");
            const out = Numeric.compile(MathAst.parse(expression), variables,
                                        { constant: SolveBlock.compiledConstant });
            return out.affine ? null : out;
        });
    }

    /* A compiled slope in the state's unit, or in state-per-x when that is
     * what it has; null when the dimensions are neither (the
     * `Engine.calculator` path then says so in its words). */
    static compiledSlope(compiled, x, values, expected, xUnit) {
        const value = compiled.fn(values.concat([x]));
        if (!Engine.finite(value))
            return null;
        const dims = compiled.dims;
        const tryUnit = (text) => {
            if (!text)
                return dims.every((d) => d === 0) ? value : null;
            try {
                const u = Units.unit(text);
                return !u.affine && Units.sameDims(dims, u.dims) &&
                       dims[7] === u.dims[7] ? value / u.factor : null;
            } catch (error) {
                return null;
            }
        };
        let out = tryUnit(expected);
        if (out === null && xUnit)
            out = tryUnit(expected ? expected + "/(" + xUnit + ")" : "1/(" + xUnit + ")");
        return out;
    }

    static odeSlope(expression, name, x, xUnit, names, values, units,
                    expectedUnit) {
        const compiled = OdeSolver.compiledOde(expression, names, units, xUnit);
        if (compiled) {
            const slope = OdeSolver.compiledSlope(compiled, x, values, expectedUnit, xUnit);
            if (slope !== null)
                return slope;
        }
        const expected = OdeSolver.normalizeUnit(expectedUnit);
        const explicit = expected && xUnit
                       ? OdeSolver.normalizeUnit(expected + "/" + xUnit) : "";
        const quantity = OdeSolver.odeQuantity(expression, x, xUnit, names,
                                            values, units, expected);
        if (!expected) {
            if (!quantity.unit)
                return quantity.value;
            if (xUnit) {
                const perX = "1/" + xUnit;
                if (quantity.unit === perX)
                    return quantity.value;
                const converted = Engine.odeConvert(quantity.text, perX);
                if (converted)
                    return converted.value;
            }
            throw new Error(Locale.Text("the ODE right-hand side for {0} has the unit {1}; {0} is unitless",
                            name, quantity.unit));
        }
        if (!quantity.unit)
            throw new Error(Locale.Text("the ODE right-hand side for {0} is unitless; {0} is in {1}",
                            name, expected));
        if (quantity.unit === expected ||
            (explicit && quantity.unit === explicit))
            return quantity.value;

        const candidates = [expected];
        if (explicit && explicit !== expectedUnit)
            candidates.push(explicit);
        for (let i = 0; i < candidates.length; i++) {
            const converted = Engine.odeConvert(quantity.text, candidates[i]);
            if (converted)
                return converted.value;
        }
        throw new Error(Locale.Text("the ODE right-hand side for {0} is in {1}; expected {2}",
                        name, quantity.unit, candidates.join(Locale.Text(" or "))));
    }

    static odeLines(text) {
        const lines = [];
        let current = "";
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "\n" || c === ";") {
                if (current.trim())
                    lines.push(current.trim());
                current = "";
            } else {
                current += c;
            }
        }
        if (current.trim())
            lines.push(current.trim());
        return lines;
    }

    /* Replace `y'` with the reduced state name before it is evaluated. */
    static derivativeState(text, variable, state) {
        return String(text).split(variable + "'").join(state)
                           .split(variable + "\u2032").join(state);
    }

    static odeDerivatives(expressions, names, x, values, units, xUnit) {
        const derivatives = [];
        for (let i = 0; i < expressions.length; i++)
            derivatives.push(OdeSolver.odeSlope(expressions[i], names[i], x, xUnit,
                                             names, values, units, units[i]));
        return derivatives;
    }

    static odeRk4(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const k1 = OdeSolver.odeDerivatives(expressions, names, x, values,
                                        units, xUnit);
        const y2 = [];
        for (let i = 0; i < n; i++)
            y2.push(values[i] + h * k1[i] / 2);
        const k2 = OdeSolver.odeDerivatives(expressions, names, x + h / 2, y2,
                                        units, xUnit);
        const y3 = [];
        for (let i = 0; i < n; i++)
            y3.push(values[i] + h * k2[i] / 2);
        const k3 = OdeSolver.odeDerivatives(expressions, names, x + h / 2, y3,
                                        units, xUnit);
        const y4 = [];
        for (let i = 0; i < n; i++)
            y4.push(values[i] + h * k3[i]);
        const k4 = OdeSolver.odeDerivatives(expressions, names, x + h, y4,
                                        units, xUnit);
        const next = [];
        for (let i = 0; i < n; i++)
            next.push(values[i] + h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6);
        return next;
    }

    /* Dormand-Prince 5(4): the next state and the estimate of its error. */
    static odeRk45(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const k1 = OdeSolver.odeDerivatives(expressions, names, x, values,
                                        units, xUnit);

        const y2 = [];
        for (let i = 0; i < n; i++)
            y2.push(values[i] + h * k1[i] / 5);
        const k2 = OdeSolver.odeDerivatives(expressions, names, x + h / 5, y2,
                                        units, xUnit);

        const y3 = [];
        for (let i = 0; i < n; i++)
            y3.push(values[i] + h * (3 * k1[i] / 40 + 9 * k2[i] / 40));
        const k3 = OdeSolver.odeDerivatives(expressions, names, x + 3 * h / 10, y3,
                                        units, xUnit);

        const y4 = [];
        for (let i = 0; i < n; i++)
            y4.push(values[i] + h * (44 * k1[i] / 45 - 56 * k2[i] / 15 +
                                    32 * k3[i] / 9));
        const k4 = OdeSolver.odeDerivatives(expressions, names, x + 4 * h / 5, y4,
                                        units, xUnit);

        const y5 = [];
        for (let i = 0; i < n; i++)
            y5.push(values[i] + h * (19372 * k1[i] / 6561 -
                                    25360 * k2[i] / 2187 +
                                    64448 * k3[i] / 6561 -
                                    212 * k4[i] / 729));
        const k5 = OdeSolver.odeDerivatives(expressions, names, x + 8 * h / 9, y5,
                                        units, xUnit);

        const y6 = [];
        for (let i = 0; i < n; i++)
            y6.push(values[i] + h * (9017 * k1[i] / 3168 -
                                    355 * k2[i] / 33 +
                                    46732 * k3[i] / 5247 +
                                    49 * k4[i] / 176 -
                                    5103 * k5[i] / 18656));
        const k6 = OdeSolver.odeDerivatives(expressions, names, x + h, y6,
                                        units, xUnit);

        const next = [];
        for (let i = 0; i < n; i++)
            next.push(values[i] + h * (35 * k1[i] / 384 +
                                       500 * k3[i] / 1113 +
                                       125 * k4[i] / 192 -
                                       2187 * k5[i] / 6784 +
                                       11 * k6[i] / 84));
        const k7 = OdeSolver.odeDerivatives(expressions, names, x + h, next,
                                        units, xUnit);

        const error = [];
        for (let i = 0; i < n; i++) {
            const fourth = values[i] + h * (5179 * k1[i] / 57600 +
                                            7571 * k3[i] / 16695 +
                                            393 * k4[i] / 640 -
                                            92097 * k5[i] / 339200 +
                                            187 * k6[i] / 2100 +
                                            k7[i] / 40);
            error.push(next[i] - fourth);
        }
        return { next: next, error: error };
    }

    /* One event per line (or semicolon): `y - 0.5`, `up: y - 0.5` or
     * `down: y - 0.5`.  The words rising/falling are accepted too. */
    /* Implicit Euler: solve y_next = y + h f(x + h, y_next) by Newton with a
     * numerical Jacobian.  It is the stiff fallback; the step size is the
     * region's own `steps`, not an adaptive tolerance. */
    static odeImplicitStep(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const at = x + h;
        let guess = values.slice();

        for (let iteration = 0; iteration < 30; iteration++) {
            const f = OdeSolver.odeDerivatives(expressions, names, at, guess,
                                            units, xUnit);
            const residual = [];
            let largest = 0, scale = 1;
            for (let i = 0; i < n; i++) {
                residual.push(guess[i] - values[i] - h * f[i]);
                largest = Math.max(largest, Math.abs(residual[i]));
                scale = Math.max(scale, Math.abs(guess[i]));
            }
            if (largest <= 1e-10 * scale)
                return guess;

            const jacobian = [];
            for (let i = 0; i < n; i++)
                jacobian.push([]);
            for (let j = 0; j < n; j++) {
                const eps = 1e-6 * Math.max(1, Math.abs(guess[j]));
                const plus = guess.slice();
                plus[j] += eps;
                const shifted = OdeSolver.odeDerivatives(expressions, names, at,
                                                      plus, units, xUnit);
                for (let i = 0; i < n; i++) {
                    const derivative = (shifted[i] - f[i]) / eps;
                    jacobian[i].push((i === j ? 1 : 0) - h * derivative);
                }
            }

            const right = [];
            for (let i = 0; i < n; i++)
                right.push(-residual[i]);
            let delta;
            try {
                delta = SolveBlock.solveGaussian(jacobian, right);
            } catch (error) {
                throw new Error(Locale.Text("the stiff ODE could not solve its Newton step"));
            }
            for (let i = 0; i < n; i++)
                guess[i] += delta[i];
        }

        throw new Error(Locale.Text("the stiff ODE did not converge"));
    }

    /* Implicit trapezoidal step: y_next = y + h/2 (f(x, y) + f(x+h, y_next)).
     * The adaptive stiff path uses it because first-order Euler needs too many
     * steps for a tight tolerance. */
    static odeImplicitTrapezoid(expressions, names, x, values, h, units, xUnit) {
        const n = values.length;
        const at = x + h;
        const f0 = OdeSolver.odeDerivatives(expressions, names, x, values,
                                         units, xUnit);
        let guess = values.slice();

        for (let iteration = 0; iteration < 30; iteration++) {
            const f1 = OdeSolver.odeDerivatives(expressions, names, at, guess,
                                             units, xUnit);
            const residual = [];
            let largest = 0, scale = 1;
            for (let i = 0; i < n; i++) {
                residual.push(guess[i] - values[i] -
                              h * (f0[i] + f1[i]) / 2);
                largest = Math.max(largest, Math.abs(residual[i]));
                scale = Math.max(scale, Math.abs(guess[i]));
            }
            if (largest <= 1e-10 * scale)
                return guess;

            const jacobian = [];
            for (let i = 0; i < n; i++)
                jacobian.push([]);
            for (let j = 0; j < n; j++) {
                const eps = 1e-6 * Math.max(1, Math.abs(guess[j]));
                const plus = guess.slice();
                plus[j] += eps;
                const shifted = OdeSolver.odeDerivatives(expressions, names, at,
                                                      plus, units, xUnit);
                for (let i = 0; i < n; i++) {
                    const derivative = (shifted[i] - f1[i]) / eps;
                    jacobian[i].push((i === j ? 1 : 0) - h * derivative / 2);
                }
            }

            const right = [];
            for (let i = 0; i < n; i++)
                right.push(-residual[i]);
            let delta;
            try {
                delta = SolveBlock.solveGaussian(jacobian, right);
            } catch (error) {
                throw new Error(Locale.Text("the stiff ODE could not solve its Newton step"));
            }
            for (let i = 0; i < n; i++)
                guess[i] += delta[i];
        }

        throw new Error(Locale.Text("the stiff ODE did not converge"));
    }

    /* Adaptive implicit Euler by step doubling: one h step against two h/2
     * steps, with the same tolerance shape as the RK45 path. */
    static odeImplicitAdaptive(expressions, names, x0, x1, initial, steps,
                               tolerance, events, units, xUnit, labels) {
        const span = Math.abs(x1 - x0);
        const direction = x1 > x0 ? 1 : -1;
        let x = x0;
        let state = initial.slice();
        const xs = [x0];
        const points = names.map((_, i) => [initial[i]]);
        let h = direction * span / steps;
        const maxAttempts = Math.min(10000, Math.max(1000, steps * 20));
        const minStep = span * 1e-14;
        let attempts = 0;
        let eventIndex = -1;
        const records = [];
        const markers = [];

        for (let e = 0; e < events.length; e++) {
            if (events[e].action !== "record" &&
                OdeSolver.odeEventValue(events[e].expression, names, x0, xUnit,
                                     state, units) === 0) {
                eventIndex = e;
                break;
            }
        }
        if (eventIndex >= 0) {
            return {
                state: state,
                series: points,
                endX: x0,
                eventIndex: eventIndex,
                records: records,
                markers: markers
            };
        }

        const stepAt = (size) => {
            const half = OdeSolver.odeImplicitTrapezoid(expressions, names, x,
                                                     state, size / 2, units,
                                                     xUnit);
            return OdeSolver.odeImplicitTrapezoid(expressions, names,
                                               x + size / 2, half, size / 2,
                                               units, xUnit);
        };

        while (Math.abs(x1 - x) > span * 1e-13) {
            if (attempts++ >= maxAttempts)
                throw new Error(Locale.Text("the stiff ODE did not converge within {0} adaptive attempts",
                                maxAttempts));
            if (Math.abs(h) > Math.abs(x1 - x))
                h = x1 - x;
            if (Math.abs(h) < minStep)
                throw new Error(Locale.Text("the stiff ODE step became too small"));

            const one = OdeSolver.odeImplicitTrapezoid(expressions, names, x,
                                                   state, h, units, xUnit);
            const two = stepAt(h);
            let error = 0;
            for (let i = 0; i < state.length; i++) {
                const scale = tolerance * Math.max(1, Math.abs(state[i]),
                                                   Math.abs(two[i]));
                const ratio = Math.abs(two[i] - one[i]) / scale;
                if (ratio > error)
                    error = ratio;
            }

            if (error <= 1) {
                const candidates = [];
                for (let e = 0; e < events.length; e++) {
                    const hit = OdeSolver.odeEvent(
                        events[e].expression, events[e].direction, names,
                        units, xUnit, stepAt, x, state, h, two);
                    if (hit)
                        candidates.push({ index: e, hit: hit,
                                          distance: Math.abs(hit.x - x) });
                }
                const stop = OdeSolver.odeApplyEvents(events, candidates, names,
                                                  units, xUnit, records,
                                                  markers, labels);
                if (stop) {
                    state = stop.hit.state;
                    x = stop.hit.x;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error(Locale.Text("the ODE left the finite numbers"));
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                    eventIndex = stop.index;
                    break;
                }

                state = two;
                x += h;
                for (let i = 0; i < state.length; i++) {
                    if (!Engine.finite(state[i]))
                        throw new Error(Locale.Text("the ODE left the finite numbers"));
                    points[i].push(state[i]);
                }
                xs.push(x);
                if (error === 0)
                    h *= 5;
                else
                    h *= Math.min(5, Math.max(0.2,
                                             0.9 * Math.pow(error, -1 / 3)));
                if (Math.abs(h) > span)
                    h = direction * span;
            } else {
                h *= Math.max(0.1, 0.9 * Math.pow(error, -1 / 3));
            }
        }

        return {
            state: state,
            series: OdeSolver.odeResample(points, xs, x0, x, steps),
            endX: x,
            eventIndex: eventIndex,
            records: records,
            markers: markers
        };
    }

    /* One event per line (or semicolon).  The words before the colon are
     * `stop` (the default), `record`, `up`/`rising` or `down`/`falling`, in
     * any order: `record down: y - 0.5`. */
    static odeEvents(text) {
        const lines = OdeSolver.odeLines(typeof text === "string" ? text : "");
        const events = [];
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i];
            let direction = "any";
            let action = "stop";
            const colon = line.indexOf(":");
            if (colon > 0 && line.slice(0, colon).trim()) {
                const words = line.slice(0, colon).trim().toLowerCase().split(" ");
                for (let w = 0; w < words.length; w++) {
                    const word = words[w].trim();
                    if (!word)
                        continue;
                    if (word === "up" || word === "rising")
                        direction = "up";
                    else if (word === "down" || word === "falling")
                        direction = "down";
                    else if (word === "record")
                        action = "record";
                    else if (word === "stop")
                        action = "stop";
                    else
                        throw new Error(Locale.Text("the ODE event prefix must be stop, record, up or down"));
                }
                line = line.slice(colon + 1).trim();
            }
            if (line)
                events.push({ expression: line, direction: direction,
                              action: action });
        }
        return events;
    }

    static odeRecordText(events, index, x, xUnit, names, values, units,
                         labels) {
        const event = events[index];
        let label = events.length === 1 ? Locale.Text("event")
                                        : Locale.Text("event {0}", index + 1);
        if (event.direction !== "any")
            label += " " + OdeSolver.odeDirection(event.direction);
        const at = SolveBlock.formatSolveValue(x) + (xUnit ? " " + xUnit : "");
        const parts = [];
        const display = labels || names;
        for (let i = 0; i < names.length; i++) {
            const unit = units[i] ? " " + units[i] : "";
            parts.push(display[i] + " = " + SolveBlock.formatSolveValue(values[i]) +
                       unit);
        }
        return Locale.Text("{0} at x = {1}: {2}", label, at, parts.join(", "));
    }

    /* Records in chronological order, then the first stop candidate, if any. */
    static odeApplyEvents(events, candidates, names, units, xUnit, records,
                          markers, labels) {
        candidates.sort((a, b) => a.distance - b.distance || a.index - b.index);
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            if (events[candidate.index].action === "record") {
                records.push(OdeSolver.odeRecordText(
                    events, candidate.index, candidate.hit.x, xUnit,
                    names, candidate.hit.state, units, labels));
                markers.push({ x: candidate.hit.x,
                               values: candidate.hit.state.slice() });
            } else {
                return candidate;
            }
        }
        return null;
    }

    static odeDirection(direction) {
        return direction === "up" ? Locale.Text("up") : Locale.Text("down");
    }

    static odeEventLabel(events, index) {
        if (index < 0 || index >= events.length)
            return "";
        if (events.length === 1)
            return events[0].direction === "any"
                 ? Locale.Text(" (event)")
                 : Locale.Text(" (event {0})", OdeSolver.odeDirection(events[0].direction));
        return events[index].direction === "any"
             ? Locale.Text(" (event {0})", index + 1)
             : Locale.Text(" (event {0} {1})", index + 1,
                           OdeSolver.odeDirection(events[index].direction));
    }

    static odeEventValue(expression, names, x, xUnit, values, units) {
        /* only its sign and where it crosses zero matter: SI is as good as
         * any unit */
        const compiled = OdeSolver.compiledOde(expression, names, units, xUnit);
        if (compiled) {
            const value = compiled.fn(values.concat([x]));
            if (Engine.finite(value))
                return value;
        }
        const map = { x: xUnit ? String(x) + " " + xUnit : String(x) };
        for (let i = 0; i < names.length; i++)
            map[names[i]] = units[i] ? String(values[i]) + " " + units[i]
                                     : String(values[i]);
        const source = Engine.substitute(expression, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(Locale.Text("the ODE could not evaluate {0}", source));
        try {
            return Engine.odeParseQuantity(answer.Text, source).value;
        } catch (error) {
            /* A time difference prints as minutes and seconds; the unit of
             * any state makes it one number, and only the sign is wanted. */
            for (let i = 0; i < units.length; i++) {
                const converted = units[i]
                                ? Engine.odeConvert(source, units[i]) : null;
                if (converted)
                    return converted.value;
            }
            throw error;
        }
    }

    /* The first allowed crossing of `event` inside one step, by bisection on
     * the step size.  `step(size)` integrates the same equations from
     * (x, state) with that size, so the event lands on the method's own path. */
    static odeEvent(event, direction, names, units, xUnit, step, x, state, h,
                    endState, valueAt) {
        const value = (atX, atState) => valueAt
            ? valueAt(event, atX, atState)
            : OdeSolver.odeEventValue(event, names, atX, xUnit, atState, units);
        const start = value(x, state);
        if (start === 0)
            return { x: x, state: state };
        const end = value(x + h, endState);
        if (end === 0) {
            if (direction === "up" && start > 0)
                return null;
            if (direction === "down" && start < 0)
                return null;
            return { x: x + h, state: endState };
        }
        if (direction === "up") {
            if (!(start < 0 && end > 0))
                return null;
        } else if (direction === "down") {
            if (!(start > 0 && end < 0))
                return null;
        } else if ((start < 0) === (end < 0)) {
            return null;
        }

        let lo = 0, hi = h, atLo = start;
        const tolerance = Math.abs(h) * 1e-12;
        for (let i = 0; i < 60 && Math.abs(hi - lo) > tolerance; i++) {
            const mid = (lo + hi) / 2;
            const midState = step(mid);
            const midValue = value(x + mid, midState);
            if (midValue === 0) {
                lo = mid;
                hi = mid;
                break;
            }
            if ((atLo < 0) === (midValue < 0)) {
                lo = mid;
                atLo = midValue;
            } else {
                hi = mid;
            }
        }

        const size = (lo + hi) / 2;
        return { x: x + size, state: step(size) };
    }

    /* The accepted adaptive points, resampled uniformly so the plot and the
     * PDF keep their simple index-to-x mapping. */
    static odeResample(points, xs, x0, x1, steps) {
        const series = points.map(() => []);
        let index = 0;
        for (let i = 0; i <= steps; i++) {
            const target = x0 + (x1 - x0) * i / steps;
            while (index + 1 < xs.length &&
                   ((x1 > x0 && xs[index + 1] < target) ||
                    (x1 < x0 && xs[index + 1] > target)))
                index++;
            if (index + 1 >= xs.length) {
                for (let j = 0; j < points.length; j++)
                    series[j].push(points[j][points[j].length - 1]);
            } else {
                const xa = xs[index], xb = xs[index + 1];
                const t = xb === xa ? 0 : (target - xa) / (xb - xa);
                for (let j = 0; j < points.length; j++)
                    series[j].push(points[j][index] +
                                   (points[j][index + 1] - points[j][index]) * t);
            }
        }
        return series;
    }

    static odeAdaptive(expressions, names, x0, x1, initial, steps, tolerance,
                       events, units, xUnit, labels) {
        const span = Math.abs(x1 - x0);
        const direction = x1 > x0 ? 1 : -1;
        let x = x0;
        let state = initial.slice();
        const xs = [x0];
        const points = names.map((_, i) => [initial[i]]);
        let h = direction * span / steps;
        const maxAttempts = Math.min(10000, Math.max(1000, steps * 20));
        const minStep = span * 1e-14;
        let attempts = 0;
        let eventIndex = -1;
        const records = [];
        const markers = [];

        for (let e = 0; e < events.length; e++) {
            if (events[e].action !== "record" &&
                OdeSolver.odeEventValue(events[e].expression, names, x0, xUnit,
                                     state, units) === 0) {
                eventIndex = e;
                break;
            }
        }
        if (eventIndex >= 0) {
            return {
                state: state,
                series: points,
                endX: x0,
                eventIndex: eventIndex,
                records: records,
                markers: markers
            };
        }

        while (Math.abs(x1 - x) > span * 1e-13) {
            if (attempts++ >= maxAttempts)
                throw new Error(Locale.Text("the ODE did not converge within {0} adaptive attempts",
                                maxAttempts));
            if (Math.abs(h) > Math.abs(x1 - x))
                h = x1 - x;
            if (Math.abs(h) < minStep)
                throw new Error(Locale.Text("the ODE step became too small"));

            const step = OdeSolver.odeRk45(expressions, names, x, state, h,
                                        units, xUnit);
            let error = 0;
            for (let i = 0; i < state.length; i++) {
                const scale = tolerance * Math.max(1, Math.abs(state[i]),
                                                   Math.abs(step.next[i]));
                const ratio = Math.abs(step.error[i]) / scale;
                if (ratio > error)
                    error = ratio;
            }

            if (error <= 1) {
                const candidates = [];
                for (let e = 0; e < events.length; e++) {
                    const hit = OdeSolver.odeEvent(
                        events[e].expression, events[e].direction, names,
                        units, xUnit,
                        (size) => OdeSolver.odeRk45(expressions, names, x, state,
                                                 size, units, xUnit).next,
                        x, state, h, step.next);
                    if (hit)
                        candidates.push({ index: e, hit: hit,
                                          distance: Math.abs(hit.x - x) });
                }
                const stop = OdeSolver.odeApplyEvents(events, candidates, names,
                                                  units, xUnit, records,
                                                  markers, labels);
                if (stop) {
                    state = stop.hit.state;
                    x = stop.hit.x;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error(Locale.Text("the ODE left the finite numbers"));
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                    eventIndex = stop.index;
                    break;
                }

                state = step.next;
                x += h;
                for (let i = 0; i < state.length; i++) {
                    if (!Engine.finite(state[i]))
                        throw new Error(Locale.Text("the ODE left the finite numbers"));
                    points[i].push(state[i]);
                }
                xs.push(x);
                if (error === 0)
                    h *= 5;
                else
                    h *= Math.min(5, Math.max(0.2,
                                             0.9 * Math.pow(error, -0.2)));
                if (Math.abs(h) > span)
                    h = direction * span;
            } else {
                h *= Math.max(0.1, 0.9 * Math.pow(error, -0.2));
            }
        }

        return {
            state: state,
            series: OdeSolver.odeResample(points, xs, x0, x, steps),
            endX: x,
            eventIndex: eventIndex,
            records: records,
            markers: markers
        };
    }

    /* One DAE equation as a quantity, with each y_i' replaced by the
     * backward-Euler difference and each y_i by its trial value. */
    static daeResidualQuantity(line, vars, at, guess, previous, h, xUnit) {
        const equal = line.indexOf("=");
        if (equal < 0)
            throw new Error(Locale.Text("every DAE line needs an equation"));
        let source = "(" + line.slice(0, equal) + ") - (" +
                     line.slice(equal + 1) + ")";
        for (let i = 0; i < vars.length; i++) {
            let unit = vars[i].unit;
            if (xUnit)
                unit = OdeSolver.normalizeUnit(unit ? unit + "/" + xUnit
                                                : "1/" + xUnit);
            const value = (guess[i] - previous[i]) / h;
            const derivative = "(" + value + (unit ? " " + unit : "") + ")";
            source = source.split(vars[i].name + "'").join(derivative)
                           .split(vars[i].name + "\u2032").join(derivative);
        }
        const map = { x: xUnit ? String(at) + " " + xUnit : String(at) };
        for (let i = 0; i < vars.length; i++)
            map[vars[i].name] = vars[i].unit
                ? String(guess[i]) + " " + vars[i].unit : String(guess[i]);
        source = Engine.substitute(source, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(Locale.Text("the DAE could not evaluate {0}", source));
        return Engine.parseQuantity(answer.Text, source, Locale.Text("the DAE"));
    }

    /* A DAE line or event compiled once: each `y'` (or y′) is a variable of
     * its own, in the state's unit per x's, beside the states and x:
     * `fn([...states, ...slopes, x])`, in SI; null when it does not
     * compile. */
    static compiledDae(text, vars, xUnit) {
        const key = "dae\u0000" + text + "\u0000" +
                    vars.map((v) => v.name + "[" + (v.unit || "") + "]").join(",") +
                    "\u0000" + (xUnit || "");
        return SolveBlock.compiled(key, () => {
            let source = String(text);
            const variables = vars.map((v) => v.unit ? { name: v.name, unit: v.unit } : v.name);
            for (let i = 0; i < vars.length; i++) {
                const slope = "daeslope" + i;
                source = source.split(vars[i].name + "'").join(slope)
                               .split(vars[i].name + "\u2032").join(slope);
                const unit = vars[i].unit
                    ? (xUnit ? vars[i].unit + "/(" + xUnit + ")" : vars[i].unit)
                    : (xUnit ? "1/(" + xUnit + ")" : "");
                variables.push(unit ? { name: slope, unit: unit } : slope);
            }
            variables.push(xUnit ? { name: "x", unit: xUnit } : "x");
            const out = Numeric.compile(MathAst.parse(source), variables,
                                        { constant: SolveBlock.compiledConstant });
            return out.affine ? null : out;
        });
    }

    static daeResidualNumber(line, vars, at, guess, previous, h, xUnit,
                             eqUnit) {
        if (line && typeof line === "object" &&
            typeof line.residual === "function")
            return line.residual(at, guess, previous, h);
        const equal = typeof line === "string" ? line.indexOf("=") : -1;
        const compiled = equal >= 0
            ? OdeSolver.compiledDae("(" + line.slice(0, equal) + ") - (" + line.slice(equal + 1) + ")",
                                 vars, xUnit)
            : null;
        if (compiled) {
            const values = guess.slice();
            for (let i = 0; i < vars.length; i++)
                values.push((guess[i] - previous[i]) / h);
            values.push(at);
            const value = compiled.fn(values);
            if (Engine.finite(value)) {
                const shown = SolveBlock.compiledInUnit(value, compiled.dims, eqUnit);
                if (shown !== null)
                    return shown;
            }
        }
        const quantity = OdeSolver.daeResidualQuantity(line, vars, at, guess,
                                                    previous, h, xUnit);
        if (!eqUnit) {
            if (quantity.unit)
                throw new Error(Locale.Text("the DAE residual has the unit {0}, not a plain number",
                                quantity.unit));
            return quantity.value;
        }
        if (!quantity.unit)
            throw new Error(Locale.Text("the DAE residual is unitless; expected {0}", eqUnit));
        if (quantity.unit === eqUnit)
            return quantity.value;
        const converted = Engine.odeConvert(quantity.text, eqUnit);
        if (!converted)
            throw new Error(Locale.Text("the DAE residual is in {0}, not {1}",
                            quantity.unit, eqUnit));
        return converted.value;
    }

    /* Whether a line differentiates `name`; the ASCII apostrophe and the
     * prime ′ are both accepted. */
    static daeHasDerivative(line, name) {
        return line.indexOf(name + "'") >= 0 ||
               line.indexOf(name + "\u2032") >= 0;
    }

    /* The variables whose derivative token appears in `expression`. */
    static daeDerivativeUsed(expression, vars) {
        const used = [];
        for (let i = 0; i < vars.length; i++)
            if (OdeSolver.daeHasDerivative(String(expression), vars[i].name))
                used.push(vars[i]);
        return used;
    }

    /* One event with `y_i'` read as the backward-Euler slope between
     * `previous` and the candidate `values` over `h`.  The derivative is a
     * first-order estimate, the same one the step itself uses. */
    static daeEventValue(expression, vars, x, values, previous, h, xUnit,
                         derivatives) {
        /* only its sign and where it crosses zero matter: SI will do */
        const compiled = OdeSolver.compiledDae(String(expression), vars, xUnit);
        if (compiled) {
            const point = values.slice();
            for (let i = 0; i < vars.length; i++)
                point.push(derivatives ? derivatives[i] : (values[i] - previous[i]) / h);
            point.push(x);
            const value = compiled.fn(point);
            if (Engine.finite(value))
                return value;
        }
        let source = String(expression);
        for (let i = 0; i < vars.length; i++) {
            if (!OdeSolver.daeHasDerivative(source, vars[i].name))
                continue;
            let unit = vars[i].unit;
            if (xUnit)
                unit = OdeSolver.normalizeUnit(unit ? unit + "/" + xUnit
                                                 : "1/" + xUnit);
            const value = derivatives
                        ? derivatives[i] : (values[i] - previous[i]) / h;
            const derivative = "(" + value + (unit ? " " + unit : "") + ")";
            source = source.split(vars[i].name + "'").join(derivative)
                           .split(vars[i].name + "\u2032").join(derivative);
        }
        const map = { x: xUnit ? String(x) + " " + xUnit : String(x) };
        for (let i = 0; i < vars.length; i++)
            map[vars[i].name] = vars[i].unit
                ? String(values[i]) + " " + vars[i].unit : String(values[i]);
        source = Engine.substitute(source, map, "");
        const answer = Engine.calculator(source);
        if (answer.Error)
            throw new Error(Locale.Text("the DAE could not evaluate {0}", source));
        return Engine.parseQuantity(answer.Text, source, Locale.Text("the DAE")).value;
    }

    /* The equations without a derivative: they constrain the state itself,
     * not its slope, and must hold at every accepted point. */
    static daeAlgebraicLines(lines, vars) {
        const indices = [];
        for (let i = 0; i < lines.length; i++) {
            let differentiated = false;
            for (let v = 0; v < vars.length; v++) {
                if (OdeSolver.daeHasDerivative(lines[i], vars[v].name)) {
                    differentiated = true;
                    break;
                }
            }
            if (!differentiated)
                indices.push(i);
        }
        return indices;
    }

    static daeIsDifferential(name, lines) {
        for (let i = 0; i < lines.length; i++)
            if (OdeSolver.daeHasDerivative(lines[i], name))
                return true;
        return false;
    }

    /* A derivative event names the states whose `y'` it uses; whether an
     * algebraic derivative is determined is decided when the event is
     * evaluated, from the differentiated constraints. */
    static daeCheckEvents(events, lines, vars) {
        for (let e = 0; e < events.length; e++) {
            const used = OdeSolver.daeDerivativeUsed(events[e].expression, vars);
            events[e].derivatives = [];
            for (let u = 0; u < used.length; u++)
                events[e].derivatives.push(used[u].name);
        }
        return events;
    }

    /* The backward-Euler slopes, with the algebraic ones replaced by the
     * solution of the differentiated algebraic constraints:
     *   g_x + sum_i g_yi * y_i' = 0.
     * If that system is not square or is singular, the algebraic derivative
     * is not determined by one differentiation and `determined` is false. */
    static daeEventDerivatives(lines, vars, x, values, previous, h, xUnit,
                               eqUnits) {
        const slopes = [];
        for (let i = 0; i < vars.length; i++)
            slopes.push((values[i] - previous[i]) / h);

        const algebraicVars = [];
        for (let i = 0; i < vars.length; i++)
            if (!OdeSolver.daeIsDifferential(vars[i].name, lines))
                algebraicVars.push(i);
        if (!algebraicVars.length)
            return { values: slopes, determined: true };

        const algebraicLines = OdeSolver.daeAlgebraicLines(lines, vars);
        if (algebraicLines.length !== algebraicVars.length)
            return { values: slopes, determined: false };

        const matrix = [], right = [];
        const epsX = 1e-6 * Math.max(1, Math.abs(x));
        for (let k = 0; k < algebraicLines.length; k++) {
            const line = lines[algebraicLines[k]];
            const eqUnit = eqUnits[algebraicLines[k]];
            const at = (xx, vv) => OdeSolver.daeConstraintResidual(
                line, vars, xx, vv, xUnit, eqUnit);
            const gx = (at(x + epsX, values) - at(x - epsX, values)) /
                       (2 * epsX);
            const row = [];
            let rhs = -gx;
            for (let i = 0; i < vars.length; i++) {
                const eps = 1e-6 * Math.max(1, Math.abs(values[i]));
                const plus = values.slice();
                const minus = values.slice();
                plus[i] += eps;
                minus[i] -= eps;
                const gy = (at(x, plus) - at(x, minus)) / (2 * eps);
                if (algebraicVars.indexOf(i) >= 0)
                    row.push(gy);
                else
                    rhs -= gy * slopes[i];
            }
            matrix.push(row);
            right.push(rhs);
        }
        const solution = SolveBlock.solveGaussian(matrix, right);
        if (!solution)
            return { values: slopes, determined: false };
        for (let i = 0; i < algebraicVars.length; i++)
            slopes[algebraicVars[i]] = solution[i];
        return { values: slopes, determined: true };
    }

    /* An algebraic constraint compiled once as a function of (x, states),
     * in its equation unit, or null when it does not compile (the caller
     * keeps daeConstraintResidual's calculator path).  The second
     * differentiation asks it for a Hessian, so the per-call key and value
     * arrays of the generic DAE residual would otherwise dominate a larger
     * system. */
    static daeConstraintFunction(line, vars, xUnit, eqUnit) {
        const key = "daeconstraint\u0000" + line + "\u0000" +
                    vars.map((v) => v.name + "[" + (v.unit || "") + "]").join(",") +
                    "\u0000" + (xUnit || "") + "\u0000" + (eqUnit || "");
        const out = SolveBlock.compiled(key, () => {
            const equal = typeof line === "string" ? line.indexOf("=") : -1;
            if (equal < 0)
                return null;
            let node;
            try {
                node = { type: "binary", op: "-",
                         left: { type: "group", value: MathAst.parse(line.slice(0, equal)) },
                         right: { type: "group", value: MathAst.parse(line.slice(equal + 1)) } };
            } catch (error) {
                return null;
            }
            const variables = vars.map((v) => v.unit ? { name: v.name, unit: v.unit } : v.name);
            variables.push(xUnit ? { name: "x", unit: xUnit } : "x");
            let compiled;
            try {
                compiled = Numeric.compile(node, variables,
                                           { constant: SolveBlock.compiledConstant });
            } catch (error) {
                return null;
            }
            if (compiled.affine)
                return null;
            let scale = 1;
            if (eqUnit) {
                let unit = null;
                try {
                    unit = Units.unit(eqUnit);
                } catch (error) {
                    unit = null;
                }
                if (!unit || unit.affine || !Units.sameDims(compiled.dims, unit.dims) ||
                    compiled.dims[7] !== unit.dims[7])
                    return null;
                scale = 1 / unit.factor;
            } else if (!compiled.dims.every((d) => d === 0))
                return null;
            return { fn: compiled.fn, scale: scale };
        });
        if (!out)
            return null;
        const fn = out.fn, scale = out.scale;
        return (x, values) => {
            const args = values.slice();
            args.push(x);
            const value = fn(args);
            if (!Engine.finite(value))
                throw new Error(Locale.Text("the DAE could not evaluate {0}", line));
            return value * scale;
        };
    }

    static daeConstraintResidual(line, vars, x, values, xUnit, eqUnit) {
        return OdeSolver.daeResidualNumber(line, vars, x, values, values, 1,
                                        xUnit, eqUnit);
    }

    /* The shortest move of `values` onto the algebraic constraints, by a
     * minimum-norm Gauss-Newton step.  Returns the corrected values and the
     * largest residual left; a singular Jacobian throws. */
    static daeProject(lines, vars, x, initial, xUnit, eqUnits) {
        const algebraic = OdeSolver.daeAlgebraicLines(lines, vars);
        if (!algebraic.length)
            return { values: initial.slice(), largest: 0, scale: 1 };

        let values = initial.slice();
        let largest = Infinity;
        const scale = Math.max(1, initial.reduce(
            (size, value) => Math.max(size, Math.abs(value)), 0));

        for (let iteration = 0; iteration < 50; iteration++) {
            const residual = [];
            largest = 0;
            for (let k = 0; k < algebraic.length; k++) {
                const value = OdeSolver.daeConstraintResidual(
                    lines[algebraic[k]], vars, x, values, xUnit,
                    eqUnits[algebraic[k]]);
                residual.push(value);
                largest = Math.max(largest, Math.abs(value));
            }
            if (largest <= 1e-10 * scale)
                break;

            const rows = algebraic.length;
            const columns = vars.length;
            const jacobian = [];
            for (let a = 0; a < rows; a++)
                jacobian.push([]);
            for (let c = 0; c < columns; c++) {
                const epsilon = 1e-6 * Math.max(1, Math.abs(values[c]));
                const plus = values.slice();
                const minus = values.slice();
                plus[c] += epsilon;
                minus[c] -= epsilon;
                for (let a = 0; a < rows; a++) {
                    const up = OdeSolver.daeConstraintResidual(
                        lines[algebraic[a]], vars, x, plus, xUnit,
                        eqUnits[algebraic[a]]);
                    const down = OdeSolver.daeConstraintResidual(
                        lines[algebraic[a]], vars, x, minus, xUnit,
                        eqUnits[algebraic[a]]);
                    jacobian[a].push((up - down) / (2 * epsilon));
                }
            }

            const normal = [];
            let trace = 0;
            for (let a = 0; a < rows; a++) {
                const row = [];
                for (let b = 0; b < rows; b++) {
                    let sum = 0;
                    for (let c = 0; c < columns; c++)
                        sum += jacobian[a][c] * jacobian[b][c];
                    row.push(sum);
                }
                trace += row[a];
                normal.push(row);
            }
            const regularization = 1e-12 * Math.max(1, trace);
            for (let a = 0; a < rows; a++)
                normal[a][a] += regularization;

            const lambda = SolveBlock.solveGaussian(normal, residual.slice());
            if (!lambda) {
                throw new Error(Locale.Text("the algebraic constraints are singular at x = {0}; " +
                                "check their equations", SolveBlock.formatSolveValue(x)));
            }
            const delta = [];
            for (let c = 0; c < columns; c++) {
                let sum = 0;
                for (let a = 0; a < rows; a++)
                    sum += jacobian[a][c] * lambda[a];
                delta.push(-sum);
            }

            let accepted = false, alpha = 1;
            for (let attempt = 0; attempt < 20; attempt++) {
                const trial = values.map(
                    (value, i) => value + alpha * delta[i]);
                let trialLargest = 0;
                try {
                    for (let a = 0; a < rows; a++) {
                        const value = OdeSolver.daeConstraintResidual(
                            lines[algebraic[a]], vars, x, trial, xUnit,
                            eqUnits[algebraic[a]]);
                        trialLargest = Math.max(trialLargest, Math.abs(value));
                    }
                } catch (error) {
                    trialLargest = Infinity;
                }
                if (trialLargest < largest) {
                    values = trial;
                    accepted = true;
                    break;
                }
                alpha /= 2;
            }
            if (!accepted)
                break;
        }
        return { values: values, largest: largest, scale: scale };
    }

    /* A projection after an accepted step; a residual that will not close is
     * a step that cannot stay on the constraint manifold. */
    static daeProjectStep(lines, vars, x, values, xUnit, eqUnits) {
        const projected = OdeSolver.daeProject(lines, vars, x, values, xUnit,
                                            eqUnits);
        if (projected.largest > 1e-7 * projected.scale) {
            throw new Error(Locale.Text("the DAE could not be projected onto the " +
                            "algebraic constraints at x = {0} (residual {1}); " +
                            "reduce the step or tolerance",
                            SolveBlock.formatSolveValue(x),
                            SolveBlock.formatSolveValue(projected.largest)));
        }
        return projected.values;
    }

    /* Move the user's initial state the shortest distance onto the algebraic
     * constraints before the first step.  The correction solves
     * J*J^T*lambda = r and takes delta = -J^T*lambda, so an underdetermined
     * constraint (a pendulum's x^2 + y^2 = L^2, say) moves every variable a
     * little instead of one of them a lot.  Returns the corrected values and
     * a note naming what changed. */
    static daeInitialValues(lines, vars, x0, initial, xUnit, eqUnits) {
        const projected = OdeSolver.daeProject(lines, vars, x0, initial, xUnit,
                                            eqUnits);
        if (projected.largest > 1e-7 * projected.scale) {
            throw new Error(Locale.Text("the initial values do not satisfy the algebraic " +
                            "constraints at x = {0} (residual {1}); check y0",
                            SolveBlock.formatSolveValue(x0),
                            SolveBlock.formatSolveValue(projected.largest)));
        }
        const values = projected.values;

        const changes = [];
        for (let i = 0; i < values.length; i++) {
            if (Math.abs(values[i] - initial[i]) >
                1e-9 * Math.max(1, Math.abs(initial[i]))) {
                const unit = vars[i].unit ? " " + vars[i].unit : "";
                changes.push(vars[i].name + " = " +
                             SolveBlock.formatSolveValue(values[i]) + unit);
            }
        }
        return {
            values: values,
            note: changes.length
                ? "initial values adjusted: " + changes.join(", ") : ""
        };
    }

    /* The explicit `y_i' = f_i` right-hand sides, by variable name. */
    static daeExplicit(lines, vars) {
        const explicit = {};
        for (let i = 0; i < lines.length; i++) {
            const at = lines[i].indexOf("=");
            if (at < 0)
                continue;
            const left = lines[i].slice(0, at).trim();
            for (let v = 0; v < vars.length; v++) {
                if (left === vars[v].name + "'" ||
                    left === vars[v].name + "\u2032")
                    explicit[vars[v].name] = lines[i].slice(at + 1).trim();
            }
        }
        return explicit;
    }

    /* The second total derivative of one algebraic constraint, as a residual
     * in the integrated system.  It uses the gradient and Hessian of the
     * constraint and the explicit `y_i' = f_i` equations for `y_i''`; a
     * variable without such an equation makes the reduction ambiguous. */
    static daeSecondResidual(line, vars, explicit, xUnit, eqUnit) {
        const names = vars.map((variable) => variable.name);
        const direct = OdeSolver.daeConstraintFunction(line, vars, xUnit, eqUnit);
        const rhsCache = {};
        const rhsValue = (rhs, xx, vv) => {
            let entry = rhsCache[rhs];
            if (entry === undefined) {
                const fn = SolveBlock.compiledExpression(rhs, names);
                entry = rhsCache[rhs] = { fn: fn };
            }
            if (entry.fn) {
                const value = entry.fn(vv);
                if (!Engine.finite(value))
                    throw new Error(Locale.Text("{0} has no real value at this point", rhs));
                return value;
            }
            return SolveBlock.expressionValue(rhs, names, vv);
        };
        return (x, values, previous, h) => {
            const at = direct || ((xx, vv) => OdeSolver.daeConstraintResidual(
                line, vars, xx, vv, xUnit, eqUnit));
            const epsX = 1e-4 * Math.max(1, Math.abs(x));
            const base = at(x, values);
            const xPlus = at(x + epsX, values);
            const xMinus = at(x - epsX, values);
            const gx = (xPlus - xMinus) / (2 * epsX);
            const gxx = (xPlus - 2 * base + xMinus) / (epsX * epsX);

            /* gradient and Hessian in the states: the 2n diagonal/Gaussian
             * points give the gradient and diagonal, each off-diagonal pair
             * four more (2n² + 1 constraint values instead of about 4n²) */
            const count = vars.length;
            const eps = [];
            const gy = new Array(count).fill(0);
            const gyy = [];
            for (let i = 0; i < count; i++) {
                const row = new Array(count).fill(0);
                gyy.push(row);
            }
            for (let i = 0; i < count; i++) {
                eps.push(1e-4 * Math.max(1, Math.abs(values[i])));
                const plus = values.slice();
                const minus = values.slice();
                plus[i] += eps[i];
                minus[i] -= eps[i];
                const up = at(x, plus);
                const down = at(x, minus);
                gy[i] = (up - down) / (2 * eps[i]);
                gyy[i][i] = (up - 2 * base + down) / (eps[i] * eps[i]);
            }
            for (let i = 0; i < count; i++) {
                for (let j = i + 1; j < count; j++) {
                    const pp = values.slice(), pm = values.slice();
                    const mp = values.slice(), mm = values.slice();
                    pp[i] += eps[i]; pp[j] += eps[j];
                    pm[i] += eps[i]; pm[j] -= eps[j];
                    mp[i] -= eps[i]; mp[j] += eps[j];
                    mm[i] -= eps[i]; mm[j] -= eps[j];
                    const value = (at(x, pp) - at(x, pm) -
                                   at(x, mp) + at(x, mm)) /
                                  (4 * eps[i] * eps[j]);
                    gyy[i][j] = value;
                    gyy[j][i] = value;
                }
            }
            const gxy = new Array(count).fill(0);
            for (let j = 0; j < count; j++) {
                const plus = values.slice();
                const minus = values.slice();
                plus[j] += eps[j];
                minus[j] -= eps[j];
                gxy[j] = (at(x + epsX, plus) - at(x + epsX, minus) -
                          at(x - epsX, plus) + at(x - epsX, minus)) /
                         (4 * epsX * eps[j]);
            }

            /* The continuous first derivatives: an explicit `y_i' = f_i`
             * gives f_i at the trial state; an algebraic variable falls back
             * to the backward-Euler slope, but its second derivative is not
             * determined and is refused below. */
            const yp = [];
            for (let i = 0; i < vars.length; i++) {
                const rhs = Dictionary.Get(explicit, vars[i].name);
                yp.push(rhs ? rhsValue(rhs, x, values)
                            : (values[i] - previous[i]) / h);
            }

            const ypp = [];
            for (let i = 0; i < vars.length; i++) {
                if (Math.abs(gy[i]) <= 1e-9) {
                    ypp.push(0);
                    continue;
                }
                const rhs = Dictionary.Get(explicit, vars[i].name);
                if (!rhs)
                    throw new Error(Locale.Text("the second differentiation needs an explicit {0}' = f equation",
                                    vars[i].name));
                const f = (xx, vv) => rhsValue(rhs, xx, vv);
                let value = (f(x + epsX, values) - f(x - epsX, values)) /
                            (2 * epsX);
                for (let j = 0; j < vars.length; j++) {
                    const plus = values.slice();
                    const minus = values.slice();
                    plus[j] += eps[j];
                    minus[j] -= eps[j];
                    const fy = (f(x, plus) - f(x, minus)) / (2 * eps[j]);
                    if (Math.abs(fy) > 1e-9 &&
                        !Dictionary.Get(explicit, vars[j].name))
                        throw new Error(Locale.Text("the second differentiation needs an explicit {0}' = f equation",
                                        vars[j].name));
                    value += fy * yp[j];
                }
                ypp.push(value);
            }

            let total = gxx;
            for (let i = 0; i < vars.length; i++) {
                total += 2 * gxy[i] * yp[i];
                total += gy[i] * ypp[i];
                for (let j = 0; j < vars.length; j++)
                    total += gyy[i][j] * yp[i] * yp[j];
            }
            return total;
        };
    }

    /* One differentiation of each algebraic constraint, as a residual    /* One differentiation of each algebraic constraint, as a residual
     * function in the integrated system.  The original constraints stay for
     * projection, so the state is put back on them after every step.  The
     * differentiated residual is evaluated numerically from the
     * constraint. */
    static daeReduce(lines, vars, x0, initial, xUnit, eqUnits, depth) {
        depth = depth === 2 ? 2 : 1;
        const algebraic = OdeSolver.daeAlgebraicLines(lines, vars);
        if (!algebraic.length)
            return { lines: lines.slice(), units: eqUnits.slice(),
                     reduced: false };
        const algebraicVars = [];
        for (let i = 0; i < vars.length; i++)
            if (!OdeSolver.daeIsDifferential(vars[i].name, lines))
                algebraicVars.push(i);
        if (algebraic.length !== algebraicVars.length) {
            throw new Error(Locale.Text("index reduction needs one algebraic equation per algebraic " +
                            "variable ({0} equations, {1} variables)",
                            algebraic.length, algebraicVars.length));
        }

        const integrated = [];
        const units = [];
        for (let i = 0; i < lines.length; i++) {
            if (algebraic.indexOf(i) < 0) {
                integrated.push(lines[i]);
                units.push(eqUnits[i]);
                continue;
            }
            const line = lines[i];
            const eqUnit = eqUnits[i];
            const derivativeUnit = xUnit
                ? OdeSolver.normalizeUnit(eqUnit ? eqUnit + "/" + xUnit
                                              : "1/" + xUnit)
                : eqUnit;
            if (depth === 2) {
                const secondUnit = xUnit
                    ? OdeSolver.normalizeUnit(eqUnit
                        ? eqUnit + "/" + xUnit + "/" + xUnit
                        : "1/" + xUnit + "/" + xUnit)
                    : eqUnit;
                const explicit = OdeSolver.daeExplicit(lines, vars);
                const second = OdeSolver.daeSecondResidual(
                    line, vars, explicit, xUnit, eqUnit);
                second(x0, initial, initial, 1);
                integrated.push({ residual: second, unit: secondUnit });
                units.push(secondUnit);
                continue;
            }
            integrated.push({
                residual: (x, values, previous, h) => {
                    const at = (xx, vv) => OdeSolver.daeConstraintResidual(
                        line, vars, xx, vv, xUnit, eqUnit);
                    const epsX = 1e-6 * Math.max(1, Math.abs(x));
                    let total = (at(x + epsX, values) -
                                 at(x - epsX, values)) / (2 * epsX);
                    for (let v = 0; v < vars.length; v++) {
                        const eps = 1e-6 * Math.max(1, Math.abs(values[v]));
                        const plus = values.slice();
                        const minus = values.slice();
                        plus[v] += eps;
                        minus[v] -= eps;
                        const gy = (at(x, plus) - at(x, minus)) / (2 * eps);
                        total += gy * (values[v] - previous[v]) / h;
                    }
                    return total;
                },
                unit: derivativeUnit
            });
            units.push(derivativeUnit);
        }
        return { lines: integrated, units: units, reduced: true };
    }

    static daeStep(lines, vars, x, previous, h, xUnit, eqUnits) {
        let guess = previous.slice();
        for (let iteration = 0; iteration < 30; iteration++) {
            const residual = [];
            let largest = 0, scale = 1;
            for (let i = 0; i < lines.length; i++) {
                residual.push(OdeSolver.daeResidualNumber(
                    lines[i], vars, x + h, guess, previous, h, xUnit,
                    eqUnits[i]));
                largest = Math.max(largest, Math.abs(residual[i]));
                scale = Math.max(scale, Math.abs(guess[i]));
            }
            if (largest <= 1e-7 * scale)
                return guess;

            const jacobian = [];
            for (let i = 0; i < lines.length; i++)
                jacobian.push([]);
            for (let c = 0; c < vars.length; c++) {
                const eps = 1e-6 * Math.max(1, Math.abs(guess[c]));
                const plus = guess.slice();
                const minus = guess.slice();
                plus[c] += eps;
                minus[c] -= eps;
                for (let i = 0; i < lines.length; i++) {
                    const up = OdeSolver.daeResidualNumber(
                        lines[i], vars, x + h, plus, previous, h, xUnit,
                        eqUnits[i]);
                    const down = OdeSolver.daeResidualNumber(
                        lines[i], vars, x + h, minus, previous, h, xUnit,
                        eqUnits[i]);
                    jacobian[i].push((up - down) / (2 * eps));
                }
            }

            const right = [];
            for (let i = 0; i < residual.length; i++)
                right.push(-residual[i]);
            const step = SolveBlock.solveGaussian(jacobian, right);
            if (!step)
                throw new Error(Locale.Text("the DAE is singular at x = {0}", x));

            let current = 0;
            for (let i = 0; i < residual.length; i++)
                current += residual[i] * residual[i];
            let accepted = false, alpha = 1;
            for (let attempt = 0; attempt < 12; attempt++) {
                const trial = [];
                for (let i = 0; i < guess.length; i++)
                    trial.push(guess[i] + alpha * step[i]);
                let score = 0;
                try {
                    for (let i = 0; i < lines.length; i++) {
                        const value = OdeSolver.daeResidualNumber(
                            lines[i], vars, x + h, trial, previous, h, xUnit,
                            eqUnits[i]);
                        score += value * value;
                    }
                } catch (error) {
                    score = Infinity;
                }
                if (score <= current) {
                    guess = trial;
                    accepted = true;
                    break;
                }
                alpha /= 2;
            }
            if (!accepted)
                break;
        }
        throw new Error(Locale.Text("the DAE did not converge at x = {0}", x));
    }

    /* Adaptive backward Euler for a DAE by step doubling. */
    static daeAdaptive(lines, eqUnits, projectLines, projectUnits, vars, x0,
                       x1, initial, steps, tolerance, xUnit, events, labels) {
        const span = Math.abs(x1 - x0);
        const direction = x1 > x0 ? 1 : -1;
        let x = x0;
        let state = initial.slice();
        let previous = null, previousH = 0;
        const xs = [x0];
        const points = vars.map((_, i) => [initial[i]]);
        let h = direction * span / steps;
        const maxAttempts = Math.min(10000, Math.max(1000, steps * 20));
        const minStep = span * 1e-14;
        let attempts = 0;
        let eventIndex = -1;
        const records = [], markers = [];
        const names = vars.map((variable) => variable.name);
        const units = vars.map((variable) => variable.unit);

        for (let e = 0; e < events.length; e++) {
            if (events[e].derivatives.length > 0)
                continue;
            if (events[e].action !== "record" &&
                OdeSolver.odeEventValue(events[e].expression, names, x0, xUnit,
                                     state, units) === 0) {
                eventIndex = e;
                break;
            }
        }
        if (eventIndex >= 0) {
            return {
                state: state,
                series: points,
                endX: x0,
                eventIndex: eventIndex,
                records: records,
                markers: markers
            };
        }

        while (Math.abs(x1 - x) > span * 1e-13) {
            if (attempts++ >= maxAttempts)
                throw new Error(Locale.Text("the DAE did not converge within {0} adaptive attempts",
                                maxAttempts));
            if (Math.abs(h) > Math.abs(x1 - x))
                h = x1 - x;
            if (Math.abs(h) < minStep)
                throw new Error(Locale.Text("the DAE step became too small"));

            let one = OdeSolver.daeStep(lines, vars, x, state, h, xUnit,
                                     eqUnits);
            const half = OdeSolver.daeStep(lines, vars, x, state, h / 2, xUnit,
                                        eqUnits);
            let two = OdeSolver.daeStep(lines, vars, x + h / 2, half, h / 2,
                                     xUnit, eqUnits);
            one = OdeSolver.daeProjectStep(projectLines, vars, x + h, one,
                                        xUnit, projectUnits);
            two = OdeSolver.daeProjectStep(projectLines, vars, x + h, two,
                                        xUnit, projectUnits);
            let error = 0;
            for (let i = 0; i < state.length; i++) {
                const scale = tolerance * Math.max(1, Math.abs(state[i]),
                                                   Math.abs(two[i]));
                error = Math.max(error, Math.abs(two[i] - one[i]) / scale);
            }

            if (error <= 1) {
                const candidates = [];
                for (let e = 0; e < events.length; e++) {
                    if (events[e].derivatives.length > 0 && !previous)
                        continue;
                    const valueAt = events[e].derivatives.length > 0
                        ? (expression, atX, atState) => {
                            const prior = atX === x ? previous : state;
                            const step = atX === x ? previousH : atX - x;
                            const computed = OdeSolver.daeEventDerivatives(
                                projectLines, vars, atX, atState, prior, step,
                                xUnit, projectUnits);
                            if (!computed.determined) {
                                const used = OdeSolver.daeDerivativeUsed(
                                    expression, vars);
                                for (let u = 0; u < used.length; u++)
                                    if (!OdeSolver.daeIsDifferential(
                                            used[u].name, projectLines))
                                        throw new Error(Locale.Text(
                                            "the DAE event uses {0}', but the algebraic " +
                                            "constraints do not determine it; index reduction " +
                                            "is needed", used[u].name));
                            }
                            return OdeSolver.daeEventValue(
                                expression, vars, atX, atState, prior, step,
                                xUnit, computed.values);
                        }
                        : undefined;
                    const hit = OdeSolver.odeEvent(
                        events[e].expression, events[e].direction, names,
                        units, xUnit,
                        (size) => OdeSolver.daeProjectStep(
                            projectLines, vars, x + size,
                            OdeSolver.daeStep(lines, vars, x, state, size,
                                           xUnit, eqUnits),
                            xUnit, projectUnits),
                        x, state, h, two, valueAt);
                    if (hit)
                        candidates.push({ index: e, hit: hit,
                                          distance: Math.abs(hit.x - x) });
                }
                const stop = OdeSolver.odeApplyEvents(events, candidates, names,
                                                  units, xUnit, records,
                                                  markers, labels);
                if (stop) {
                    state = stop.hit.state;
                    x = stop.hit.x;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error(Locale.Text("the DAE left the finite numbers"));
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                    eventIndex = stop.index;
                    break;
                }

                previous = state.slice();
                previousH = h;
                state = two;
                x += h;
                for (let i = 0; i < state.length; i++) {
                    if (!Engine.finite(state[i]))
                        throw new Error(Locale.Text("the DAE left the finite numbers"));
                    points[i].push(state[i]);
                }
                xs.push(x);
                if (error === 0)
                    h *= 5;
                else
                    h *= Math.min(5, Math.max(0.2,
                                             0.9 * Math.pow(error, -0.5)));
                if (Math.abs(h) > span)
                    h = direction * span;
            } else {
                h *= Math.max(0.1, 0.9 * Math.pow(error, -0.5));
            }
        }

        return {
            state: state,
            series: OdeSolver.odeResample(points, xs, x0, x, steps),
            endX: x,
            eventIndex: eventIndex,
            records: records,
            markers: markers
        };
    }

    static evaluateDae(region) {
        const lines = OdeSolver.odeLines(
            typeof region.expression === "string" ? region.expression.trim() : "");
        if (!lines.length)
            throw new Error(Locale.Text("the DAE needs an equation"));

        const start = OdeSolver.odeUserConstant(region.x0, Locale.Text("the DAE x0"));
        const finish = OdeSolver.odeUserConstant(region.x1, Locale.Text("the DAE x1"));
        let x0 = start.value, x1 = finish.value;
        const xUnit = start.unit;
        if (start.unit !== finish.unit) {
            if (!start.unit || !finish.unit)
                throw new Error(Locale.Text("the DAE needs x0 and x1 in the same unit"));
            const converted = Engine.odeConvert(
                finish.value + " " + finish.unit, start.unit);
            if (!converted)
                throw new Error(Locale.Text("the DAE needs x0 and x1 in the same unit"));
            x1 = converted.value;
        }
        let steps = Math.floor(Number(region.steps));
        if (!Engine.finite(x0) || !Engine.finite(x1))
            throw new Error(Locale.Text("the DAE needs finite x0 and x1"));
        if (!Engine.finite(steps) || steps < 2)
            steps = 2;
        if (steps > 10000)
            steps = 10000;
        if (x0 === x1)
            throw new Error(Locale.Text("the DAE needs x1 different from x0"));

        const values = String(region.y0 === undefined ? "" : region.y0)
            .split(",").map((value) => value.trim());
        if (values.length !== lines.length)
            throw new Error(Locale.Text("a DAE needs one initial value per equation"));
        const vars = [];
        let initial = [];
        for (let i = 0; i < values.length; i++) {
            const value = OdeSolver.odeStateConstant(values[i], Locale.Text("the DAE y0"));
            vars.push({ name: "y" + (i + 1), unit: value.unit });
            initial.push(value.value);
        }

        const eqUnits = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const equal = typeof line === "string" ? line.indexOf("=") : -1;
            const compiled = equal >= 0
                ? OdeSolver.compiledDae("(" + line.slice(0, equal) + ") - (" + line.slice(equal + 1) + ")",
                                     vars, xUnit)
                : null;
            const known = compiled ? SolveBlock.dimsUnit(compiled.dims) : null;
            eqUnits.push(known !== null ? known
                         : OdeSolver.daeResidualQuantity(line, vars, x0, initial, initial, 1,
                                                      xUnit).unit);
        }
        const consistent = OdeSolver.daeInitialValues(lines, vars, x0, initial,
                                                   xUnit, eqUnits);
        initial = consistent.values;
        region.initialNote = consistent.note;
        const names = vars.map((variable) => variable.name);
        const events = OdeSolver.daeCheckEvents(
            OdeSolver.odeEvents(
                typeof region.event === "string" ? region.event.trim() : ""),
            lines, vars);
        const labels = names.slice();

        let integrated = lines;
        let integratedUnits = eqUnits;
        let reduced = false;
        let depth = 0;
        if (region.reduce === true || region.reduce === "once")
            depth = 1;
        else if (region.reduce === "twice")
            depth = 2;
        if (depth > 0) {
            const result = OdeSolver.daeReduce(lines, vars, x0, initial, xUnit,
                                            eqUnits, depth);
            integrated = result.lines;
            integratedUnits = result.units;
            reduced = result.reduced;
        }

        const toleranceText = typeof region.tolerance === "string"
                            ? region.tolerance.trim() : "";
        let tolerance = 0;
        if (toleranceText) {
            tolerance = Number(toleranceText);
            if (!Engine.finite(tolerance) || tolerance <= 0)
                throw new Error(Locale.Text("the DAE tolerance must be a positive number"));
        }

        let series, state;
        let eventIndex = -1;
        let endX = x1;
        let records = [];
        let markers = [];
        if (tolerance) {
            const adaptive = OdeSolver.daeAdaptive(
                integrated, integratedUnits, lines, eqUnits, vars, x0, x1,
                initial, steps, tolerance, xUnit, events, labels);
            state = adaptive.state;
            series = adaptive.series;
            eventIndex = adaptive.eventIndex;
            endX = adaptive.endX;
            records = adaptive.records;
            markers = adaptive.markers;
        } else {
            series = vars.map((_, i) => [initial[i]]);
            state = initial.slice();
            let x = x0;
            const h = (x1 - x0) / steps;
            let previous = null, previousH = 0;
            eventIndex = -1;
            records = [];
            markers = [];

            for (let e = 0; e < events.length; e++) {
                if (events[e].derivatives.length > 0)
                    continue;
                if (events[e].action !== "record" &&
                    OdeSolver.odeEventValue(events[e].expression, names, x, xUnit,
                                         state, vars.map((v) => v.unit)) === 0) {
                    eventIndex = e;
                    endX = x;
                    break;
                }
            }
            if (eventIndex < 0) {
                for (let step = 0; step < steps; step++) {
                    let next = OdeSolver.daeStep(integrated, vars, x, state, h,
                                              xUnit, integratedUnits);
                    next = OdeSolver.daeProjectStep(lines, vars, x + h, next,
                                                 xUnit, eqUnits);
                    const candidates = [];
                    const units = vars.map((v) => v.unit);
                    for (let e = 0; e < events.length; e++) {
                        if (events[e].derivatives.length > 0 && !previous)
                            continue;
                        const valueAt = events[e].derivatives.length > 0
                            ? (expression, atX, atState) => {
                                const prior = atX === x ? previous : state;
                                const step = atX === x ? previousH : atX - x;
                                const computed = OdeSolver.daeEventDerivatives(
                                    lines, vars, atX, atState, prior, step,
                                    xUnit, eqUnits);
                                if (!computed.determined) {
                                    const used = OdeSolver.daeDerivativeUsed(
                                        expression, vars);
                                    for (let u = 0; u < used.length; u++)
                                        if (!OdeSolver.daeIsDifferential(
                                                used[u].name, lines))
                                            throw new Error(Locale.Text(
                                                "the DAE event uses {0}', but the algebraic " +
                                                "constraints do not determine it; index reduction " +
                                                "is needed", used[u].name));
                                }
                                return OdeSolver.daeEventValue(
                                    expression, vars, atX, atState, prior,
                                    step, xUnit, computed.values);
                            }
                            : undefined;
                        const hit = OdeSolver.odeEvent(
                            events[e].expression, events[e].direction, names,
                            units, xUnit,
                            (size) => OdeSolver.daeProjectStep(
                                lines, vars, x + size,
                                OdeSolver.daeStep(integrated, vars, x, state,
                                               size, xUnit, integratedUnits),
                                xUnit, eqUnits),
                            x, state, h, next, valueAt);
                        if (hit)
                            candidates.push({ index: e, hit: hit,
                                              distance: Math.abs(hit.x - x) });
                    }
                    const stop = OdeSolver.odeApplyEvents(
                        events, candidates, names, units, xUnit, records,
                        markers, labels);
                    if (stop) {
                        state = stop.hit.state;
                        x = stop.hit.x;
                        for (let i = 0; i < state.length; i++) {
                            if (!Engine.finite(state[i]))
                                throw new Error(Locale.Text("the DAE left the finite numbers"));
                            series[i].push(state[i]);
                        }
                        eventIndex = stop.index;
                        endX = x;
                        break;
                    }
                    previous = state.slice();
                    previousH = h;
                    state = next;
                    x += h;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error(Locale.Text("the DAE left the finite numbers"));
                        series[i].push(state[i]);
                    }
                }
            }
        }

        const units = vars.map((variable) => variable.unit);
        region.xmin = x0;
        region.xmax = endX;
        region.xUnit = xUnit;
        region.units = units;
        region.labels = names.slice();
        region.legend = names.map((name, i) =>
            units[i] ? name + " [" + units[i] + "]" : name);
        region.names = names;
        region.series = series;
        region.samples = series[0];
        region.records = records;
        region.markers = markers;
        region.eventHit = eventIndex >= 0;
        region.eventIndex = eventIndex;
        region.reduced = reduced;
        region.reduceDepth = depth;

        const atX = endX;
        const at = SolveBlock.formatSolveValue(atX) + (xUnit ? " " + xUnit : "");
        const parts = [];
        for (let i = 0; i < names.length; i++) {
            const unit = units[i] ? " " + units[i] : "";
            parts.push(names[i] + "(" + at + ") = " +
                       SolveBlock.formatSolveValue(state[i]) + unit);
        }
        return parts.join(", ") + OdeSolver.odeEventLabel(events, eventIndex);
    }

    /* y' = f(x,y), fourth-order Runge-Kutta, or an adaptive Dormand-Prince
     * 5(4) when `tolerance` is set.  x and the states may carry units: an
     * implicit right-hand side is read per x unit, an explicit one must be in
     * the state's unit or state/x. */
    /* An ODE region, or one whose x1 is two ends `a, b` around x0
     * (y(0) = 2 on [−1, 1]): run from x0 to each end, its steps shared in
     * proportion, and the two runs joined into one curve from a to b. */
    static evaluateOde(region) {
        const ends = region.dae === true || typeof region.x1 !== "string"
                   ? [] : region.x1.split(",").map((part) => part.trim());
        if (ends.length !== 2)
            return OdeSolver.evaluateOdeFrom(region);
        const start = OdeSolver.odeUserConstant(region.x0, Locale.Text("the ODE x0"));
        const x0 = start.value;
        const endValue = (text) => {
            const end = OdeSolver.odeUserConstant(text, Locale.Text("the ODE x1"));
            if (end.unit === start.unit)
                return end.value;
            if (!start.unit || !end.unit)
                throw new Error(Locale.Text("the ODE needs x0 and x1 in the same unit"));
            const converted = Engine.odeConvert(
                end.value + " " + end.unit, start.unit);
            if (!converted)
                throw new Error(Locale.Text("the ODE needs x0 and x1 in the same unit"));
            return converted.value;
        };
        const a = endValue(ends[0]);
        const b = endValue(ends[1]);
        if (!(a < x0 && x0 < b))
            throw new Error(Locale.Text("two ends of the ODE go one each side of x0: x1 = a, b with a < x0 < b"));
        let steps = Math.floor(Number(region.steps));
        if (!Engine.finite(steps) || steps < 4)
            steps = 4;
        const leftSteps = Math.max(2, Math.round(steps * (x0 - a) / (b - a)));
        const left = { ...region, x1: ends[0], steps: String(leftSteps) };
        const right = { ...region, x1: ends[1], steps: String(Math.max(2, steps - leftSteps)) };
        const leftText = OdeSolver.evaluateOdeFrom(left);
        const rightText = OdeSolver.evaluateOdeFrom(right);
        if (left.eventHit || right.eventHit)
            throw new Error(Locale.Text("a stop event ends one run: give the ODE one end in x1"));
        for (const key of ["xUnit", "order", "labels", "units", "legend", "names", "eventHit", "eventIndex"])
            region[key] = right[key];
        region.xmin = a;
        region.xmax = b;
        region.records = left.records.concat(right.records);
        region.markers = left.markers.concat(right.markers);
        region.series = right.series.map((points, i) =>
            left.series[i].slice().reverse().concat(points.slice(1)));
        region.samples = region.series[0];
        return leftText + "; " + rightText;
    }

    static evaluateOdeFrom(region) {
        if (region.dae === true)
            return OdeSolver.evaluateDae(region);
        let expressions = OdeSolver.odeLines(
            typeof region.expression === "string" ? region.expression.trim() : "");
        if (!expressions.length)
            throw new Error(Locale.Text("the ODE needs a right-hand side"));
        let order = Math.floor(Number(region.order));
        if (!Engine.finite(order) || order < 1)
            order = 1;
        if (order > 6)
            order = 6;


        const start = OdeSolver.odeUserConstant(region.x0, Locale.Text("the ODE x0"));
        const finish = OdeSolver.odeUserConstant(region.x1, Locale.Text("the ODE x1"));
        let x0 = start.value;
        let x1 = finish.value;
        const xUnit = start.unit;
        if (start.unit !== finish.unit) {
            if (!start.unit || !finish.unit)
                throw new Error(Locale.Text("the ODE needs x0 and x1 in the same unit"));
            const converted = Engine.odeConvert(
                finish.value + " " + finish.unit, start.unit);
            if (!converted)
                throw new Error(Locale.Text("the ODE needs x0 and x1 in the same unit"));
            x1 = converted.value;
        }
        let steps = Math.floor(Number(region.steps));
        if (!Engine.finite(x0) || !Engine.finite(x1))
            throw new Error(Locale.Text("the ODE needs finite x0 and x1"));
        if (!Engine.finite(steps) || steps < 2)
            steps = 2;
        if (steps > 10000)
            steps = 10000;
        if (x1 === x0)
            throw new Error(Locale.Text("the ODE needs x1 different from x0"));

        const stiff = region.stiff === true;
        const toleranceText = typeof region.tolerance === "string"
                            ? region.tolerance.trim() : "";
        let tolerance = 0;
        if (toleranceText) {
            tolerance = Number(toleranceText);
            if (!Engine.finite(tolerance) || tolerance <= 0)
                throw new Error(Locale.Text("the ODE tolerance must be a positive number"));
        }
        const events = OdeSolver.odeEvents(
            typeof region.event === "string" ? region.event.trim() : "");

        const names = [];
        const initial = [];
        const units = [];
        let labels;
        if (order > 1) {
            const count = expressions.length;
            const yValues = String(region.y0 === undefined ? "" : region.y0)
                .split(",").map((item) => item.trim());
            if (yValues.length !== count)
                throw new Error(Locale.Text("an order-{0} ODE needs one initial value per equation",
                                order));
            const dValues = String(region.dy0 === undefined ? "" : region.dy0)
                .split(",").map((item) => item.trim());
            if (dValues.length !== count * (order - 1))
                throw new Error(Locale.Text("an order-{0} ODE needs {1} initial derivatives",
                                order, count * (order - 1)));

            names.length = 0;
            labels = [];
            initial.length = 0;
            units.length = 0;
            for (let i = 0; i < count; i++) {
                const base = count === 1 ? "y" : "y" + (i + 1);
                const value = OdeSolver.odeStateConstant(yValues[i], Locale.Text("the ODE y0"));
                names.push(base);
                labels.push(base);
                initial.push(value.value);
                units.push(value.unit);
                for (let k = 1; k < order; k++) {
                    const derivative = OdeSolver.odeStateConstant(
                        dValues[(k - 1) * count + i],
                        Locale.Text("the ODE derivative {0}", k));
                    names.push("v" + (i + 1) + "_" + k);
                    labels.push(base + "'".repeat(k));
                    initial.push(derivative.value);
                    units.push(derivative.unit);
                }
            }

            const reduced = [];
            for (let i = 0; i < count; i++) {
                const base = count === 1 ? "y" : "y" + (i + 1);
                reduced.push("v" + (i + 1) + "_1");
                for (let k = 1; k < order - 1; k++)
                    reduced.push("v" + (i + 1) + "_" + (k + 1));
                let rhs = expressions[i];
                for (let k = order - 1; k >= 1; k--)
                    rhs = OdeSolver.derivativeState(
                        rhs, base + "'".repeat(k - 1), "v" + (i + 1) + "_" + k);
                reduced.push(rhs);
            }
            expressions = reduced;

            for (let e = 0; e < events.length; e++) {
                let event = events[e].expression;
                for (let i = 0; i < count; i++) {
                    const base = count === 1 ? "y" : "y" + (i + 1);
                    for (let k = order - 1; k >= 1; k--)
                        event = OdeSolver.derivativeState(
                            event, base + "'".repeat(k - 1),
                            "v" + (i + 1) + "_" + k);
                }
                events[e].expression = event;
            }
        } else if (expressions.length === 1) {
            const value = OdeSolver.odeStateConstant(region.y0, Locale.Text("the ODE y0"));
            names.push("y");
            labels = ["y"];
            initial.push(value.value);
            units.push(value.unit);
        } else {
            const values = String(region.y0 === undefined ? "" : region.y0)
                .split(",").map((value) => value.trim());
            if (values.length !== expressions.length)
                throw new Error(Locale.Text("an ODE system needs one initial value per equation"));
            for (let i = 0; i < expressions.length; i++) {
                const value = OdeSolver.odeStateConstant(values[i], Locale.Text("the ODE y0"));
                names.push("y" + (i + 1));
                initial.push(value.value);
                units.push(value.unit);
            }
            labels = names.slice();
        }
        for (let i = 0; i < initial.length; i++)
            if (!Engine.finite(initial[i]))
                throw new Error(Locale.Text("the ODE needs finite initial values"));

        let state;
        let series;
        let endX = x1;
        let eventIndex = -1;
        let records = [];
        let markers = [];
        if (tolerance) {
            const adaptive = stiff
                ? OdeSolver.odeImplicitAdaptive(expressions, names, x0, x1,
                                             initial, steps, tolerance, events,
                                             units, xUnit, labels)
                : OdeSolver.odeAdaptive(expressions, names, x0, x1,
                                     initial, steps, tolerance, events,
                                     units, xUnit, labels);
            state = adaptive.state;
            series = adaptive.series;
            endX = adaptive.endX;
            eventIndex = adaptive.eventIndex;
            endX = adaptive.endX;
            records = adaptive.records;
            markers = adaptive.markers;
        } else {
            const h = (x1 - x0) / steps;
            let x = x0;
            state = initial.slice();
            const points = names.map((_, i) => [initial[i]]);
            const xs = [x0];
            const stepAt = stiff
                ? (at, values, size) => OdeSolver.odeImplicitStep(
                      expressions, names, at, values, size, units, xUnit)
                : (at, values, size) => OdeSolver.odeRk4(
                      expressions, names, at, values, size, units, xUnit);

            for (let e = 0; e < events.length; e++) {
                if (events[e].action !== "record" &&
                    OdeSolver.odeEventValue(events[e].expression, names, x, xUnit,
                                         state, units) === 0) {
                    eventIndex = e;
                    endX = x;
                    break;
                }
            }

            if (eventIndex < 0) {
                for (let step = 0; step < steps; step++) {
                    const next = stepAt(x, state, h);
                    const candidates = [];
                    for (let e = 0; e < events.length; e++) {
                        const hit = OdeSolver.odeEvent(
                            events[e].expression, events[e].direction, names,
                            units, xUnit,
                            (size) => stepAt(x, state, size),
                            x, state, h, next);
                        if (hit)
                            candidates.push({ index: e, hit: hit,
                                              distance: Math.abs(hit.x - x) });
                    }
                    const stop = OdeSolver.odeApplyEvents(events, candidates,
                                                      names, units, xUnit,
                                                      records, markers, labels);
                    if (stop) {
                        state = stop.hit.state;
                        x = stop.hit.x;
                        for (let i = 0; i < state.length; i++) {
                            if (!Engine.finite(state[i]))
                                throw new Error(Locale.Text("the ODE left the finite numbers"));
                            points[i].push(state[i]);
                        }
                        xs.push(x);
                        endX = x;
                        eventIndex = stop.index;
                        endX = x;
                        break;
                    }

                    state = next;
                    x += h;
                    for (let i = 0; i < state.length; i++) {
                        if (!Engine.finite(state[i]))
                            throw new Error(Locale.Text("the ODE left the finite numbers"));
                        points[i].push(state[i]);
                    }
                    xs.push(x);
                }
            }

            if (eventIndex >= 0 && points[0].length > 1)
                series = OdeSolver.odeResample(points, xs, x0, endX, steps);
            else
                series = points;
        }

        const eventHit = eventIndex >= 0;
        region.xmin = x0;
        region.xmax = endX;
        region.xUnit = xUnit;
        region.order = order;
        region.labels = labels;
        region.units = units;
        region.legend = labels.map((name, i) =>
            units[i] ? name + " [" + units[i] + "]" : name);
        region.eventHit = eventHit;
        region.eventIndex = eventIndex;
        region.records = records;
        region.markers = markers;
        region.names = names;
        region.series = series;
        region.samples = series[0];

        const at = eventHit ? endX : x1;
        const atText = SolveBlock.formatSolveValue(at) +
                       (xUnit ? " " + xUnit : "");
        const parts = [];
        for (let i = 0; i < names.length; i++) {
            const unit = units[i] ? " " + units[i] : "";
            parts.push(labels[i] + "(" + atText + ") = " +
                       SolveBlock.formatSolveValue(state[i]) + unit);
        }
        return parts.join(", ") + OdeSolver.odeEventLabel(events, eventIndex);
    }

    /* Definitions are evaluated in dependency order, then expressions in
     * document order.  A paper can therefore use a value defined below it,
     * while a cycle is reported instead of guessed. */
    /* The computed fields of a region, and only those: a cache restores what
     * the evaluator wrote, never an input. */
}
