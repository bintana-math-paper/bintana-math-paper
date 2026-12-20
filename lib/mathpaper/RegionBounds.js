/*
 * RegionBounds -- the iterated integral's bounds read off a planar region of
 * inequalities, as a plot region holds it.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * A region is a list of inequalities g_i(x, y) <= 0.  For one order the
 * inner variable is solved out of each boundary equation by GiAC
 * (`Symbolic.solveRoots`); the outer critical values are the vertical
 * edges and wherever two boundary curves meet (including the two branches
 * of one quadratic).  Between two critical values the order of the curves
 * is fixed: the feasible bands are found by testing one inner value between
 * each pair of roots, and their boundaries are the exact root expressions.
 * A finite region comes out as one iterated integral per band, with the
 * outer integral summing the bands of its interval; adjacent intervals with
 * the same bands merge.  Problems are refused (an unbounded region, a
 * boundary GiAC cannot solve) instead of being clipped to the plot's range.
 */
"use strict";

export class RegionBounds {

    /* The inequalities of a plot's single region, as `Plane.item` reads
     * it; null when there is none, an error when there are several. */
    static plotRegion(curves) {
        let found = null;
        for (const curve of curves || []) {
            if (curve.kind !== "region")
                continue;
            let item;
            try {
                item = Plane.item(curve);
            } catch (error) {
                continue;
            }
            if (item.kind !== "region")
                continue;
            if (found)
                throw new Error(Locale.Text("write the region's inequalities as one region"));
            found = item;
        }
        return found;
    }

    static hasRegion(curves) {
        try {
            return RegionBounds.plotRegion(curves) !== null;
        } catch (error) {
            return false;
        }
    }

    /* `inner` is "y" (integrate dy dx) or "x" (dx dy); omitted picks the
     * order with fewer pieces, x first on a tie.  Returns the orders with
     * `{ inner, outer, intervals, count, source }`, the source ending in
     * `=` so the paper evaluates it; throws an Error saying why a region
     * has no finite bounds. */
    static integral(curves, inner, engine) {
        const item = RegionBounds.plotRegion(curves);
        if (!item)
            throw new Error(Locale.Text("the plot has no region of inequalities to integrate"));
        const constraints = RegionBounds.prepare(item.constraints);
        if (inner === "y" || inner === "x")
            return RegionBounds.order(constraints, inner, engine);
        let vertical = null, horizontal = null;
        let whyVertical = "", whyHorizontal = "";
        try {
            vertical = RegionBounds.order(constraints, "y", engine);
        } catch (error) {
            whyVertical = String(error.message || error);
        }
        try {
            horizontal = RegionBounds.order(constraints, "x", engine);
        } catch (error) {
            whyHorizontal = String(error.message || error);
        }
        if (!vertical && !horizontal)
            throw new Error(whyVertical && whyVertical === whyHorizontal
                          ? whyVertical : (whyVertical || whyHorizontal));
        if (!vertical)
            return horizontal;
        if (!horizontal)
            return vertical;
        return vertical.count <= horizontal.count ? vertical : horizontal;
    }

    static prepare(constraints) {
        const out = [];
        for (let i = 0; i < constraints.length; i++) {
            const c = constraints[i];
            const lhsF = Plane.compile(c.lhs);
            const rhsF = Plane.compile(c.rhs);
            if (!lhsF || !rhsF)
                throw new Error(Locale.Text("a region's inequalities must be plain arithmetic"));
            out.push({ lhs: c.lhs, rhs: c.rhs, strict: c.strict === true,
                       lhsF: lhsF, rhsF: rhsF });
        }
        return out;
    }

    static order(constraints, inner, engine) {
        if (!Symbolic.Available)
            throw new Error(Locale.Text("reading a region's bounds needs GiAC, the giacflow library"));
        const outer = inner === "y" ? "x" : "y";
        const cache = new Map();
        const solve = (equation, variable) => {
            const key = equation + "\u0001" + variable;
            if (cache.has(key))
                return cache.get(key);
            const roots = Symbolic.solveRoots(equation, variable, engine);
            cache.set(key, roots);
            return roots;
        };

        /* Each constraint that involves the inner variable supplies the
         * curves where it changes sign; solve its boundary equation for the
         * inner variable. */
        const roots = [];
        for (let i = 0; i < constraints.length; i++) {
            const c = constraints[i];
            const names = Engine.namesIn(c.lhs + " - (" + c.rhs + ")");
            if (names.indexOf(inner) < 0)
                continue;
            const equation = "(" + c.lhs + ") = (" + c.rhs + ")";
            const found = solve(equation, inner);
            if (found === null)
                throw new Error(Locale.Text("could not solve the region's boundary {0} for {1}",
                                equation, inner));
            for (let k = 0; k < found.length; k++) {
                const source = MathAst.source(found[k]);
                if (roots.some((r) => r.source === source))
                    continue;
                const fn = Plane.compile(source, outer);
                if (!fn)
                    throw new Error(Locale.Text("could not read the boundary {0} as a function of {1}",
                                    source, outer));
                roots.push({ source: source, fn: fn, names: Engine.namesIn(source) });
            }
        }

        /* Outer critical values: edges independent of the inner variable,
         * and every meeting of two boundary curves (the two branches of a
         * quadratic meet where its radicand vanishes). */
        const critical = [];
        const addCritical = (source) => {
            let value;
            try {
                value = Plane.number(source);
            } catch (error) {
                return;
            }
            if (!Number.isFinite(value))
                return;
            critical.push({ expr: source, value: value });
        };
        for (let i = 0; i < constraints.length; i++) {
            const c = constraints[i];
            const names = Engine.namesIn(c.lhs + " - (" + c.rhs + ")");
            if (names.indexOf(inner) >= 0 || names.indexOf(outer) < 0)
                continue;
            const equation = "(" + c.lhs + ") = (" + c.rhs + ")";
            const found = solve(equation, outer);
            if (found === null)
                throw new Error(Locale.Text("could not solve the region's edge {0} for {1}",
                                equation, outer));
            for (let k = 0; k < found.length; k++)
                addCritical(MathAst.source(found[k]));
        }
        for (let i = 0; i < roots.length; i++)
            for (let j = i + 1; j < roots.length; j++) {
                if (roots[i].source === roots[j].source)
                    continue;
                if (roots[i].names.indexOf(outer) < 0 &&
                    roots[j].names.indexOf(outer) < 0)
                    continue;
                const equation = "(" + roots[i].source + ") = (" + roots[j].source + ")";
                const found = solve(equation, outer);
                if (found === null)
                    throw new Error(Locale.Text("could not solve where the region's boundaries " +
                                    "meet: {0}", equation));
                for (let k = 0; k < found.length; k++)
                    addCritical(MathAst.source(found[k]));
            }
        critical.sort((a, b) => a.value - b.value);
        const points = [];
        for (let i = 0; i < critical.length; i++) {
            const p = critical[i];
            if (points.length) {
                const last = points[points.length - 1];
                const scale = Math.max(1, Math.abs(last.value), Math.abs(p.value));
                if (Math.abs(p.value - last.value) <= 1e-9 * scale)
                    continue;
            }
            points.push(p);
        }
        if (points.length < 2)
            throw new Error(Locale.Text("the region is unbounded or has no finite {0} range", outer));

        const tail = Math.max(1, points[points.length - 1].value - points[0].value,
                              Math.abs(points[0].value),
                              Math.abs(points[points.length - 1].value));
        const leftTail = RegionBounds.sliceAt(points[0].value - tail, constraints,
                                              roots, inner, outer);
        const rightTail = RegionBounds.sliceAt(points[points.length - 1].value + tail,
                                               constraints, roots, inner, outer);
        if (leftTail.bands.length || leftTail.unbounded ||
            rightTail.bands.length || rightTail.unbounded)
            throw new Error(Locale.Text("the region is unbounded, so it has no finite iterated integral"));

        const intervals = [];
        for (let k = 0; k + 1 < points.length; k++) {
            const left = points[k], right = points[k + 1];
            if (!(right.value > left.value))
                continue;
            const mid = (left.value + right.value) / 2;
            const slice = RegionBounds.sliceAt(mid, constraints, roots, inner, outer);
            if (slice.unbounded)
                throw new Error(Locale.Text("the region is unbounded, so it has no finite iterated integral"));
            if (!slice.bands.length)
                continue;
            const signature = RegionBounds.signature(slice.bands);
            const at = [left.value + (right.value - left.value) * 0.25,
                        left.value + (right.value - left.value) * 0.75];
            for (let q = 0; q < at.length; q++) {
                const again = RegionBounds.sliceAt(at[q], constraints, roots, inner, outer);
                const other = again.bands.length
                            ? RegionBounds.signature(again.bands) : "";
                if (again.unbounded || other !== signature)
                    throw new Error(Locale.Text("the region's bounds change inside {0} = {1} " +
                                    "in a way that could not be read", outer, mid));
            }
            const last = intervals.length ? intervals[intervals.length - 1] : null;
            if (last && last.rightIndex === k && last.signature === signature) {
                last.right = right.expr;
                last.rightIndex = k + 1;
                continue;
            }
            intervals.push({ left: left.expr, right: right.expr,
                             leftIndex: k, rightIndex: k + 1,
                             bands: slice.bands, signature: signature });
        }
        if (!intervals.length)
            throw new Error(Locale.Text("the region is empty, or has no finite iterated bounds"));
        let count = 0;
        for (let i = 0; i < intervals.length; i++)
            count += intervals[i].bands.length;
        return { inner: inner, outer: outer, intervals: intervals,
                 count: count,
                 source: RegionBounds.source(inner, outer, intervals) };
    }

    static signature(bands) {
        const parts = [];
        for (let i = 0; i < bands.length; i++)
            parts.push(bands[i].lo.source + "\u0001" + bands[i].hi.source);
        return parts.join("\u0002");
    }

    /* The feasible bands of the inner variable at one outer value, or that
     * a band runs to infinity.  The roots of every boundary equation split
     * the inner line; the sign of each inequality is fixed between them. */
    static sliceAt(outerValue, constraints, roots, inner, outer) {
        const entries = [];
        for (let i = 0; i < roots.length; i++) {
            const value = roots[i].fn(outerValue, 0, 0);
            if (Number.isFinite(value))
                entries.push({ entry: roots[i], value: value });
        }
        entries.sort((a, b) => a.value - b.value);
        const grouped = [];
        for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            if (grouped.length) {
                const last = grouped[grouped.length - 1];
                const scale = Math.max(1, Math.abs(last.value), Math.abs(e.value));
                if (Math.abs(e.value - last.value) <= 1e-8 * scale)
                    continue;
            }
            grouped.push(e);
        }
        const feasibleAt = (v) => {
            const x = outer === "x" ? outerValue : v;
            const y = outer === "y" ? outerValue : v;
            for (let i = 0; i < constraints.length; i++) {
                const c = constraints[i];
                const l = c.lhsF(x, y, 0), r = c.rhsF(x, y, 0);
                if (!Number.isFinite(l) || !Number.isFinite(r))
                    return false;
                if (l - r > 1e-8 * Math.max(1, Math.abs(l), Math.abs(r)))
                    return false;
            }
            return true;
        };
        const bands = [];
        let unbounded = false;
        const test = (lo, hi, value) => {
            if (!feasibleAt(value))
                return;
            if (lo < 0 || hi >= grouped.length) {
                unbounded = true;
                return;
            }
            bands.push({ lo: grouped[lo].entry, hi: grouped[hi].entry });
        };
        if (!grouped.length) {
            test(-1, 0, 0);
        } else {
            const first = grouped[0].value;
            test(-1, 0, first - Math.max(1, Math.abs(first) * 0.5));
            for (let k = 0; k + 1 < grouped.length; k++)
                test(k, k + 1, (grouped[k].value + grouped[k + 1].value) / 2);
            const last = grouped[grouped.length - 1].value;
            test(grouped.length - 1, grouped.length,
                 last + Math.max(1, Math.abs(last) * 0.5));
        }
        return { bands: bands, unbounded: unbounded };
    }

    static source(inner, outer, intervals) {
        const parts = [];
        for (let i = 0; i < intervals.length; i++) {
            const interval = intervals[i];
            const pieces = [];
            for (let k = 0; k < interval.bands.length; k++) {
                const band = interval.bands[k];
                pieces.push("integrate(1, " + band.lo.source + ", " +
                            band.hi.source + ", " + inner + ")");
            }
            const inside = pieces.length === 1 ? pieces[0]
                                               : "(" + pieces.join(" + ") + ")";
            parts.push("integrate(" + inside + ", " +
                       interval.left + ", " + interval.right + ", " + outer + ")");
        }
        return parts.join(" + ") + " =";
    }
}
