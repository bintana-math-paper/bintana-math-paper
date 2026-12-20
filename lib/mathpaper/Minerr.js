/*
 * Minerr -- the minerr solve block: minimize weighted equation residuals
 * with box bounds and inequalities, deterministic multi-start seeds (a grid
 * and a Halton spread), a growing penalty and an active-set KKT polish.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */
"use strict";

export class Minerr {

    /* `x <= 5`, `x + y >= 2`, one per line or semicolon.  Strict < and >
     * are treated as their closed forms; the numeric solver is not exact. */
    static parseConstraints(text, names) {
        const lines = OdeSolver.odeLines(typeof text === "string" ? text : "");
        const constraints = [];
        for (let i = 0; i < lines.length; i++) {
            /* The palette inserts ≤ and ≥; the scanner below knows the ASCII
             * forms, so normalise the two before looking for the operator. */
            const line = new Regex(/≤/).Replace(
                new Regex(/≥/).Replace(lines[i], ">="), "<=");
            let at = -1, op = "";
            const candidates = ["<=", ">=", "<", ">"];
            for (let c = 0; c < candidates.length; c++) {
                const index = line.indexOf(candidates[c]);
                if (index > 0 && (at < 0 || index < at)) {
                    at = index;
                    op = candidates[c];
                }
            }
            if (at < 0)
                throw new Error(Locale.Text("a solve constraint needs <=, >=, < or >"));
            const lhs = line.slice(0, at).trim();
            const rhs = line.slice(at + op.length).trim();
            if (!lhs || !rhs)
                throw new Error(Locale.Text("a solve constraint is missing a side"));
            constraints.push({
                equation: "(" + lhs + ") = (" + rhs + ")",
                sense: op[0] === "<" ? "le" : "ge",
                text: lines[i]
            });
        }
        return constraints;
    }

    static clampBounds(values, names, bounds) {
        const out = values.slice();
        for (let i = 0; i < names.length; i++) {
            const range = Dictionary.Get(bounds, names[i]);
            if (!range)
                continue;
            if (out[i] < range.lower)
                out[i] = range.lower;
            if (out[i] > range.upper)
                out[i] = range.upper;
        }
        return out;
    }

    static sumSquares(values) {
        let sum = 0;
        for (let i = 0; i < values.length; i++)
            sum += values[i] * values[i];
        return sum;
    }

    static minerrResidual(lines, constraints, names, values, weights, penalty) {
        const residual = [];
        for (let i = 0; i < lines.length; i++) {
            const weight = weights.length ? Math.sqrt(weights[i]) : 1;
            residual.push(weight *
                          SolveBlock.nonlinearResidual(lines[i], names, values));
        }
        for (let i = 0; i < constraints.length; i++) {
            const value = SolveBlock.nonlinearResidual(
                constraints[i].equation, names, values);
            const violation = constraints[i].sense === "le"
                            ? Math.max(0, value) : Math.max(0, -value);
            residual.push(penalty * violation);
        }
        return residual;
    }

    static constraintViolation(constraints, names, values) {
        let largest = 0;
        for (let i = 0; i < constraints.length; i++) {
            const value = SolveBlock.nonlinearResidual(
                constraints[i].equation, names, values);
            const violation = constraints[i].sense === "le"
                            ? Math.max(0, value) : Math.max(0, -value);
            largest = Math.max(largest, violation);
        }
        return largest;
    }

    /* One seed of the minerr Gauss-Newton with a Levenberg-Marquardt damping
     * and a projected line search.  It stops at a small step or a flat
     * objective; a nonzero residual is the answer, not a failure. */
    static minerrSeed(lines, constraints, names, seed, weights, bounds,
                      penalty) {
        let values = Minerr.clampBounds(seed, names, bounds);
        let used = 0;
        for (let iteration = 0; iteration < 60; iteration++) {
            used = iteration + 1;
            const residual = Minerr.minerrResidual(
                lines, constraints, names, values, weights, penalty);
            const score = Minerr.sumSquares(residual);
            if (score < 1e-20)
                break;

            const jacobian = [];
            for (let r = 0; r < residual.length; r++)
                jacobian.push([]);
            for (let c = 0; c < names.length; c++) {
                const h = 1e-6 * Math.max(1, Math.abs(values[c]));
                const plus = values.slice();
                const minus = values.slice();
                plus[c] += h;
                minus[c] -= h;
                const up = Minerr.minerrResidual(
                    lines, constraints, names,
                    Minerr.clampBounds(plus, names, bounds), weights, penalty);
                const down = Minerr.minerrResidual(
                    lines, constraints, names,
                    Minerr.clampBounds(minus, names, bounds), weights, penalty);
                for (let r = 0; r < residual.length; r++)
                    jacobian[r].push((up[r] - down[r]) / (2 * h));
            }

            let step = null;
            let lambda = 1e-8;
            for (let attempt = 0; attempt < 6; attempt++) {
                const normal = [];
                const right = [];
                let trace = 0;
                for (let a = 0; a < names.length; a++) {
                    const row = [];
                    for (let b = 0; b < names.length; b++) {
                        let sum = 0;
                        for (let r = 0; r < residual.length; r++)
                            sum += jacobian[r][a] * jacobian[r][b];
                        row.push(sum);
                    }
                    trace += row[a];
                    normal.push(row);
                    let sum = 0;
                    for (let r = 0; r < residual.length; r++)
                        sum += jacobian[r][a] * residual[r];
                    right.push(-sum);
                }
                const damping = lambda * Math.max(1, trace);
                for (let a = 0; a < names.length; a++)
                    normal[a][a] += damping;
                step = SolveBlock.solveGaussian(normal, right);
                if (step)
                    break;
                lambda *= 10;
            }
            if (!step)
                break;

            let accepted = false;
            let trialScore = score;
            let alpha = 1;
            for (let attempt = 0; attempt < 20; attempt++) {
                const trial = [];
                for (let i = 0; i < values.length; i++)
                    trial.push(values[i] + alpha * step[i]);
                const projected = Minerr.clampBounds(trial, names, bounds);
                const trialResidual = Minerr.minerrResidual(
                    lines, constraints, names, projected, weights, penalty);
                trialScore = Minerr.sumSquares(trialResidual);
                if (trialScore < score) {
                    values = projected;
                    accepted = true;
                    break;
                }
                alpha /= 2;
            }
            if (!accepted)
                break;
            let largestStep = 0;
            for (let i = 0; i < step.length; i++)
                largestStep = Math.max(largestStep, Math.abs(alpha * step[i]));
            if (largestStep < 1e-9 ||
                score - trialScore < 1e-14 * Math.max(1, score))
                break;
        }
        const finalResidual = Minerr.minerrResidual(
            lines, constraints, names, values, weights, penalty);
        return { values: values, score: Minerr.sumSquares(finalResidual),
                 used: used };
    }

    /* The signed function of one inequality: <= 0 when the constraint
     * holds.  `equation` is lhs = rhs, its residual lhs − rhs. */
    static constraintValue(constraint, names, values) {
        const value = SolveBlock.nonlinearResidual(constraint.equation, names, values);
        return constraint.sense === "le" ? value : -value;
    }

    /* An active-set KKT polish of a minerr point: minimize the weighted
     * equation residuals subject to the constraints near their boundary
     * held at equality, solving the Gauss-Newton KKT system and dropping an
     * active constraint whose multiplier is negative.  It turns
     * x = 1.00000002 under x <= 1 into x = 1, and leaves a point already on
     * no boundary alone.  Returns null when no step can be taken. */
    static minerrPolish(lines, constraints, names, seed, weights, bounds) {
        if (!constraints.length)
            return null;
        const n = names.length;
        const valueAt = (x) => {
            const values = [];
            for (let i = 0; i < lines.length; i++) {
                const weight = weights.length ? Math.sqrt(weights[i]) : 1;
                values.push(weight * SolveBlock.nonlinearResidual(lines[i], names, x));
            }
            return values;
        };
        const objectiveAt = (x) => Minerr.sumSquares(valueAt(x));
        const constraintValues = (x) => {
            const out = [];
            for (let j = 0; j < constraints.length; j++) {
                try {
                    out.push(Minerr.constraintValue(constraints[j], names, x));
                } catch (error) {
                    out.push(NaN);
                }
            }
            return out;
        };
        let x = Minerr.clampBounds(seed, names, bounds);
        let iterations = 0;
        for (let step = 0; step < 32; step++) {
            iterations++;
            const r = valueAt(x);
            const g = constraintValues(x);
            let active = [];
            for (let j = 0; j < constraints.length; j++)
                if (Number.isFinite(g[j]) && g[j] >= -1e-4)
                    active.push(j);
            if (!active.length)
                break;

            /* the constraint gradients, one row each */
            const C = [];
            const cg = [];
            for (const j of active) {
                const row = [];
                let value = g[j];
                for (let c = 0; c < n; c++) {
                    const h = 1e-6 * Math.max(1, Math.abs(x[c]));
                    const plus = x.slice(), minus = x.slice();
                    plus[c] += h;
                    minus[c] -= h;
                    const up = Minerr.constraintValue(constraints[j], names, plus);
                    const down = Minerr.constraintValue(constraints[j], names, minus);
                    row.push((up - down) / (2 * h));
                }
                C.push(row);
                cg.push(value);
            }

            /* the weighted Jacobian of the residuals */
            const J = [];
            for (let i = 0; i < lines.length; i++)
                J.push(new Array(n).fill(0));
            for (let c = 0; c < n; c++) {
                const h = 1e-6 * Math.max(1, Math.abs(x[c]));
                const plus = x.slice(), minus = x.slice();
                plus[c] += h;
                minus[c] -= h;
                let up, down;
                try {
                    up = valueAt(plus);
                    down = valueAt(minus);
                } catch (error) {
                    return null;
                }
                for (let i = 0; i < lines.length; i++)
                    J[i][c] = (up[i] - down[i]) / (2 * h);
            }

            /* drop an active constraint whose multiplier is negative */
            let dx = null, lambda = null;
            for (let drop = 0; drop < active.length; drop++) {
                const m = active.length;
                const kkt = [];
                const rhs = [];
                for (let a = 0; a < n; a++) {
                    const row = new Array(n + m).fill(0);
                    for (let b = 0; b < n; b++) {
                        let sum = 0;
                        for (let i = 0; i < lines.length; i++)
                            sum += J[i][a] * J[i][b];
                        row[b] = sum;
                    }
                    for (let k = 0; k < m; k++)
                        row[n + k] = C[k][a];
                    let sum = 0;
                    for (let i = 0; i < lines.length; i++)
                        sum += J[i][a] * r[i];
                    kkt.push(row);
                    rhs.push(-sum);
                }
                for (let k = 0; k < m; k++) {
                    const row = new Array(n + m).fill(0);
                    for (let a = 0; a < n; a++)
                        row[a] = C[k][a];
                    kkt.push(row);
                    rhs.push(-cg[k]);
                }
                const solution = SolveBlock.solveGaussian(kkt, rhs);
                if (!solution)
                    break;
                dx = solution.slice(0, n);
                lambda = solution.slice(n);
                let worst = -1, at = -1;
                for (let k = 0; k < m; k++)
                    if (lambda[k] < worst) {
                        worst = lambda[k];
                        at = k;
                    }
                if (at >= 0 && worst <= 1e-9) {
                    /* a constraint needing no force is not active: the
                     * objective does not push against it */
                    active.splice(at, 1);
                    C.splice(at, 1);
                    cg.splice(at, 1);
                    if (!active.length) {
                        dx = null;
                        break;
                    }
                    continue;
                }
                break;
            }
            if (!dx)
                break;
            let largest = 0;
            for (const d of dx)
                largest = Math.max(largest, Math.abs(d));
            if (largest < 1e-13)
                break;

            const oldObjective = Minerr.sumSquares(r);
            let oldSlack = 0;
            for (const j of active)
                oldSlack += g[j] * g[j];
            let accepted = false;
            let alpha = 1;
            for (let attempt = 0; attempt < 12; attempt++) {
                const trial = [];
                for (let i = 0; i < n; i++)
                    trial.push(x[i] + alpha * dx[i]);
                const next = Minerr.clampBounds(trial, names, bounds);
                const ng = constraintValues(next);
                let slack = 0, violation = 0;
                for (const j of active)
                    slack += ng[j] * ng[j];
                for (let j = 0; j < constraints.length; j++)
                    violation = Math.max(violation, Math.max(0, ng[j]));
                if (Number.isFinite(slack) && violation < 1e-9 &&
                    (slack < oldSlack - 1e-24 ||
                     (slack <= 1e-18 && objectiveAt(next) <= oldObjective + 1e-12))) {
                    x = next;
                    accepted = true;
                    break;
                }
                alpha /= 2;
            }
            if (!accepted)
                break;
        }
        return { values: x, iterations: iterations };
    }

    /* A deterministic low-discrepancy spread (Halton bases) over each
     * variable's bounds, or -3..3 when it has none: the grid of
     * SolveBlock.nonlinearSeeds is coarse, and a constrained minimum can sit
     * between its lines in another basin.  The same points every run. */
    static spreadSeeds(names, bounds) {
        const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
        const halton = (index, base) => {
            let fraction = 1, result = 0, i = index;
            while (i > 0) {
                fraction /= base;
                result += fraction * (i % base);
                i = Math.floor(i / base);
            }
            return result;
        };
        const out = [];
        for (let k = 1; k <= 12; k++) {
            const point = [];
            for (let i = 0; i < names.length; i++) {
                const range = Dictionary.Get(bounds, names[i]);
                const lower = range ? range.lower : -3;
                const upper = range ? range.upper : 3;
                point.push(lower + (upper - lower) *
                                   halton(k, primes[i] || (2 + 2 * i)));
            }
            out.push(point);
        }
        return out;
    }

    /* Minerr: minimize the weighted squared residuals, with box bounds and
     * optional inequalities.  A penalty grows over a few rounds until the
     * constraints are met, then the best point is polished on its active
     * constraints and reported. */
    static minerr(equations, variables, initial, boundsText, weightsText,
                  constraintsText, info) {
        const vars = SolveBlock.solveVariables(variables);
        if (vars.some((item) => item.declared && item.unit))
            throw new Error(Locale.Text("minerr does not support units; use mode find " +
                            "or remove the unit declaration"));
        const names = vars.map((item) => item.name);
        const lines = typeof equations === "string"
                    ? equations.split("\n").map((line) => line.trim())
                        .filter((line) => line)
                    : [];
        if (!names.length || !lines.length)
            throw new Error(Locale.Text("the solve block needs at least one equation and one variable"));
        for (let i = 0; i < lines.length; i++)
            if (lines[i].indexOf("=") < 0)
                throw new Error(Locale.Text("every solve block line needs an equation"));

        let weights = [];
        if (typeof weightsText === "string" && weightsText.trim()) {
            weights = weightsText.split(",").map((value) => Number(value.trim()));
            if (weights.length !== lines.length ||
                weights.some((value) => !Engine.finite(value) || value < 0))
                throw new Error(Locale.Text("the solve weights need one non-negative number per equation"));
        }

        const bounds = SolveBlock.parseBounds(boundsText, names);
        const constraints = Minerr.parseConstraints(constraintsText, names);
        let seeds = SolveBlock.nonlinearSeeds(names, bounds);
        for (const seed of Minerr.spreadSeeds(names, bounds))
            if (!seeds.some((known) => SolveBlock.sameSolution(known, seed)))
                seeds.push(seed);
        if (typeof initial === "string" && initial.trim()) {
            const guess = SolveBlock.guessValues(initial, names.length);
            if (guess.length !== names.length ||
                guess.some((value) => !Engine.finite(value)))
                throw new Error(Locale.Text("the solve block guess needs one number per variable"));
            /* the guess is the first start; the deterministic others follow
             * so a constrained minimum is not trapped in its basin */
            const first = Minerr.clampBounds(guess, names, bounds);
            seeds = [first].concat(seeds.filter((seed) => !SolveBlock.sameSolution(seed, first)));
        }

        let best = null, bestScore = 0, bestUsed = 0;
        let bestObjective = Infinity, bestViolation = Infinity;
        const objectiveOf = (values) => Minerr.sumSquares(
            Minerr.minerrResidual(lines, [], names, values, weights, 0));
        const consider = (result) => {
            const violation = Minerr.constraintViolation(constraints, names, result.values);
            const objective = objectiveOf(result.values);
            const feasible = violation <= 1e-6;
            const wasFeasible = bestViolation <= 1e-6;
            let better = !best;
            if (best) {
                if (feasible !== wasFeasible)
                    better = feasible;
                else if (feasible)
                    better = objective < bestObjective - 1e-12;
                else
                    better = violation < bestViolation - 1e-12 ||
                             (Math.abs(violation - bestViolation) <= 1e-12 &&
                              objective < bestObjective - 1e-12);
            }
            if (!better)
                return;
            best = result.values.slice();
            bestUsed = result.used;
            bestObjective = objective;
            bestViolation = violation;
            bestScore = objective;
        };

        let penalty = 1e4;
        let pool = seeds;
        for (let round = 0; round < 6; round++) {
            if (!pool.length)
                break;
            const results = [];
            for (let s = 0; s < pool.length; s++) {
                const result = Minerr.minerrSeed(
                    lines, constraints, names, pool[s], weights, bounds, penalty);
                consider(result);
                results.push(result);
            }
            if (bestViolation < 1e-9)
                break;
            /* the next round raises the penalty for the few best basins */
            results.sort((a, b) => a.score - b.score);
            const next = [];
            for (const result of results) {
                if (next.some((values) => SolveBlock.sameSolution(values, result.values)))
                    continue;
                next.push(result.values.slice());
                if (next.length >= 4)
                    break;
            }
            pool = next;
            penalty *= 100;
        }
        if (!best)
            throw new Error(Locale.Text("the solve block did not find a minimum"));
        best = Minerr.clampBounds(best, names, bounds);
        const polished = Minerr.minerrPolish(lines, constraints, names, best,
                                             weights, bounds);
        if (polished) {
            const beforeViolation = Minerr.constraintViolation(constraints, names, best);
            const afterViolation = Minerr.constraintViolation(constraints, names, polished.values);
            const beforeObjective = objectiveOf(best);
            const afterObjective = objectiveOf(polished.values);
            if (afterViolation < beforeViolation - 1e-12 ||
                (afterViolation <= beforeViolation + 1e-12 &&
                 afterViolation <= 1e-12 && afterObjective <= beforeObjective + 1e-12)) {
                best = polished.values;
                bestUsed += polished.iterations;
                bestObjective = afterObjective;
                bestViolation = afterViolation;
                bestScore = afterObjective;
            }
        }

        const equationResiduals = [];
        let largest = 0;
        for (let i = 0; i < lines.length; i++) {
            const value = SolveBlock.nonlinearResidual(lines[i], names, best);
            equationResiduals.push(value);
            largest = Math.max(largest, Math.abs(value));
        }
        const constraintLines = [];
        for (let i = 0; i < constraints.length; i++) {
            const value = SolveBlock.nonlinearResidual(
                constraints[i].equation, names, best);
            const violation = constraints[i].sense === "le"
                            ? Math.max(0, value) : Math.max(0, -value);
            constraintLines.push(constraints[i].text + " (" +
                (violation <= 1e-6 ? "ok" : "violated by " +
                 SolveBlock.formatSolveValue(violation)) + ")");
        }
        const residual = "equation residual = " +
                         SolveBlock.formatSolveValue(largest) +
                         (constraintLines.length
                          ? "\nconstraints: " + constraintLines.join("; ")
                          : "");
        const diagnostics = "minerr: objective = " +
                            SolveBlock.formatSolveValue(bestScore) +
                            ", iterations = " + bestUsed;

        if (info) {
            info.valid = true;
            info.unit = false;
            info.minerr = true;
            info.names = names;
            info.values = best;
            info.iterations = [{ Count: bestUsed, Residual: largest }];
            info.residual = residual;
            info.diagnostics = diagnostics;
        }
        return SolveBlock.formatSolution(names, best, ", ");
    }

}
