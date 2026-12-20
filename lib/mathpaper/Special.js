/*
 * lib/mathpaper/Special.js -- the special functions (decision 6): gamma,
 * beta, erf, erfc, Lambert's W, zeta, Bessel's J_n and Y_n, digamma, Si,
 * Ci, Ei, li and Airy's Ai, in two kinds.
 *
 * For an `=` region, over `Numeric`'s intervals at a run's bits, each with
 * a bound on what it leaves out, so the interval holds the value and the
 * shown digits are right:
 *
 *   gamma    Stirling's series for ln Γ(y), y = x + N moved up past where
 *            K terms reach the bits, its remainder bounded by the first
 *            term left out (y real and positive: the error has that term's
 *            sign and is smaller); Γ(x) = exp(ln Γ(y)) / x (x+1) … (x+N−1).
 *            Below 0, the reflection π / (sin(πx) Γ(1−x)); a whole number
 *            from 1 is a factorial, exactly.  The Bernoulli numbers are
 *            exact, from the tangent numbers (Brent and Harvey).
 *   erf      2/√π e^(−x²) Σ 2ⁿ x^(2n+1) / (1·3·…·(2n+1)): positive terms,
 *            nothing cancels, the tail after a term bounded by the term
 *            times q/(1−q), q the ratio from there on.  Past the bits,
 *            1 − e^(−x²)/(x√π) < erf(x) < 1.  erfc is 1 − erf.
 *   lambertw Newton in BigFloat, then checked: w e^w − x changes sign
 *            between the two ends of the interval (it is increasing above
 *            −1, the principal branch, and decreasing below, branch −1).
 *   beta     Γ(a) Γ(b) / Γ(a + b).
 *   zeta     Euler–Maclaurin: Σ n^-s to N − 1, N^(1−s)/(s − 1) + N^-s/2 and K
 *            Bernoulli terms, the remainder bounded by the first left out
 *            (Rademacher's bound, s real); below −1 the reflection
 *            2^s π^(s−1) sin(πs/2) Γ(1 − s) ζ(1 − s).  1 is a pole, a
 *            negative even number a zero, exactly.
 *   besselj  J_n(x), n whole: Σ (−1)^k (x/2)^(2k+n) / (k! (n+k)!), its terms
 *            alternating and falling once (k+1)(n+k+1) passes (x/2)², so the
 *            tail is bounded by the first term left out; J_−n = (−1)^n J_n.
 *   bessely  Y_n(x), n whole, x > 0: J_n's series and the logarithmic one,
 *            with γ and the harmonic numbers; Y_−n = (−1)^n Y_n.
 *   digamma  ψ(x) = ψ(x + N) − Σ 1/(x + j), and at y = x + N the asymptotic
 *            series ln y − 1/(2y) − Σ B_2k/(2k y^2k), its remainder below
 *            the first term left out; ψ(1 − x) − π cot(πx) below 0.  Euler's
 *            γ is −ψ(1).
 *   Si, Ci   their power series, and past about 0.77 bits, π/2 − f cos x −
 *            g sin x and f sin x − g cos x with the auxiliary functions'
 *            asymptotic series, each remainder below its first term left out.
 *   Ei, li   γ + ln|x| + Σ x^k/(k k!); far below 0, −E1(−x) by its
 *            asymptotic series; li(x) = Ei(ln x).
 *   airy     Ai(x) = Ai(0) f(x) + Ai'(0) g(x), its two power series, for
 *            |x| up to 100.
 *
 * A power series is summed by `Special.series`: it stops once a term is
 * below the bits and the ratio between terms is at most 1/2 from there on,
 * so what is left is at most twice that term.
 *
 * erf and W are monotone, so an interval's ends are worked out alone.
 *
 * For a compiled closure (a plot, a solver), in doubles: Lanczos (g = 7,
 * nine terms) for gamma, the same series and a continued fraction for erf
 * and erfc, Halley's iteration for W, Euler–Maclaurin for zeta, and for
 * J_n the trapezoid rule on Bessel's integral (1/2π) ∫ cos(nτ − x sin τ)
 * dτ over a period, exact past |x| + n points but for terms below 1e-16.
 * The rest (Y_n, ψ, Si, Ci, Ei, li, Ai) are their interval versions at the
 * bits x needs (`Special.viaIntervals`), the centre of the interval.
 */
"use strict";

export class Special {

    /* ------------------------------------------------------- intervals */

    /* Γ over an interval `x`, in the run `r` (a NumericRun). */
    static gamma(r, x) {
        if (x.integer) {
            const n = x.lo.ToNumber();
            if (n <= 0)
                /* a pole: a division by zero, final, not a complex value */
                throw new NumericError("division", Locale.Text("gamma has a pole at {0}", n));
            if (n <= 1000)
                return r.factorial(r.exact(n - 1));
        }
        /* a pole inside: a whole number from 0 down between the ends */
        const top = x.hi.Round("Down");
        if (top.Sign <= 0 && top.Compare(x.lo) >= 0)
            throw new NumericUnsure("a gamma that may be at a pole");
        if (x.lo.Sign <= 0) {
            /* all of it below 0: Γ(x) = π / (sin(πx) Γ(1 − x)) */
            const g = Special.positiveGamma(r, r.sub(r.exact(1), x));
            const s = r.trig(r.mul(r.pi(), x), "Sin", 0.5);
            return r.div(r.pi(), r.mul(s, g));
        }
        return Special.positiveGamma(r, x);
    }

    /* Γ for x > 0: Stirling at x + N. */
    static positiveGamma(r, x) {
        const plan = Special.stirlingPlan(r.bits, x.lo.ToNumber());
        const one = r.exact(1);
        let product = one, y = x;
        for (let j = 0; j < plan.N; j++) {
            product = r.mul(product, y);
            y = r.add(y, one);
        }
        const half = r.div(one, r.exact(2));
        let L = r.sub(r.mul(r.sub(y, half), r.log(y)), y);
        L = r.add(L, r.mul(half, r.log(r.mul(r.exact(2), r.pi()))));
        const y2 = r.mul(y, y);
        let power = y;                            /* y^(2k−1) */
        for (let k = 1; k <= plan.K; k++) {
            L = r.add(L, r.div(Special.bernoulli(r, 2 * k),
                               r.mul(r.exact(2 * k * (2 * k - 1)), power)));
            power = r.mul(power, y2);
        }
        /* the first term left out bounds what is left out */
        const m = 2 * plan.K + 2;
        const left = r.div(r.abs(Special.bernoulli(r, m)),
                           r.mul(r.exact(m * (m - 1)), power)).hi;
        L = new Interval(L.lo.Sub(left, r.bits, "Down"), L.hi.Add(left, r.bits, "Up"));
        return r.div(r.increasing(L, "Exp"), product);
    }

    /* How many terms K and how far up N: the cheapest pair whose first term
     * left out is below 2^-(bits+12), from double estimates (the bound
     * itself is worked out in intervals). */
    static stirlingPlan(bits, x) {
        const target = (bits + 12) * Math.LN2;
        const start = Number.isFinite(x) ? x : 1e300;
        let best = null;
        for (let K = 1; K <= Special.maxTerms; K++) {
            const m = 2 * K + 2;
            /* ln |B_m| ≤ ln 2 + ln m! − m ln 2π + ln ζ(2), ζ(2) < 1.65 */
            const lnB = Math.LN2 + Special.lnFactorial(m) - m * Math.log(2 * Math.PI) + 0.5;
            const y = Math.exp((lnB - Math.log(m * (m - 1)) + target) / (m - 1));
            const N = Math.max(0, Math.ceil(y - start));
            const cost = N + 4 * K;
            if (!best || cost < best.cost)
                best = { K: K, N: N, cost: cost };
        }
        if (best.N > 50000)
            throw new NumericError("unsupported", Locale.Text("gamma at this precision"));
        return best;
    }

    static lnFactorial(n) {
        let s = 0;
        for (let i = 2; i <= n; i++)
            s += Math.log(i);
        return s;
    }

    /* B_n (n even, from 2) at the run's bits, exactly enclosed:
     * B_2k = (−1)^(k−1) 2k T_k / (4^k (4^k − 1)), T_k the tangent numbers. */
    static bernoulli(r, n) {
        const key = r.bits + ":" + n;
        const cache = Special.bernoullis || (Special.bernoullis = new Map());
        if (cache.has(key))
            return cache.get(key);
        const k = n / 2;
        const T = Special.tangents(k);
        const four = 4n ** BigInt(k);
        const num = BigInt(2 * k) * T[k], den = four * (four - 1n);
        const bits = r.bits;
        const of = (big) => {
            const text = big.toString();
            return new Interval(new BigFloat(text, bits, "Down"), new BigFloat(text, bits, "Up"));
        };
        let b = r.div(of(num), of(den));
        if (k % 2 === 0)
            b = r.neg(b);
        if (cache.size > 4096)
            cache.clear();
        cache.set(key, b);
        return b;
    }

    /* The tangent numbers T_1 … T_n (T_1 = 1, T_2 = 2, T_3 = 16), in whole
     * numbers only (Brent and Harvey, "Fast computation of Bernoulli,
     * tangent and secant numbers", 2011). */
    static tangents(n) {
        if (Special.tangentNumbers && Special.tangentNumbers.length > n)
            return Special.tangentNumbers;
        const size = Math.max(n, Special.maxTerms + 1);
        const T = new Array(size + 1).fill(0n);
        T[1] = 1n;
        for (let k = 2; k <= size; k++)
            T[k] = BigInt(k - 1) * T[k - 1];
        for (let k = 2; k <= size; k++)
            for (let j = k; j <= size; j++)
                T[j] = BigInt(j - k) * T[j - 1] + BigInt(j - k + 2) * T[j];
        Special.tangentNumbers = T;
        return T;
    }

    /* B(a, b) = Γ(a) Γ(b) / Γ(a + b). */
    static beta(r, a, b) {
        return r.div(r.mul(Special.gamma(r, a), Special.gamma(r, b)),
                     Special.gamma(r, r.add(a, b)));
    }

    /* erf, increasing: each end alone. */
    static erf(r, x) {
        return new Interval(Special.erfAt(r, x.lo).lo, Special.erfAt(r, x.hi).hi);
    }

    /* erfc = 1 − erf, decreasing. */
    static erfc(r, x) {
        const one = r.exact(1);
        return new Interval(r.sub(one, Special.erfAt(r, x.hi)).lo,
                            r.sub(one, Special.erfAt(r, x.lo)).hi);
    }

    /* erf at a point, enclosed. */
    static erfAt(r, p) {
        if (p.Sign === 0)
            return r.exact(0);
        if (p.Sign < 0)
            return r.neg(Special.erfAt(r, p.Neg()));
        const one = r.exact(1);
        const x = Interval.point(p);
        const x2 = r.mul(x, x);
        const fall = r.increasing(r.neg(x2), "Exp");          /* e^(−x²) */
        const rootPi = r.sqrt(r.pi());
        if (x2.lo.ToNumber() > (r.bits + 16) * Math.LN2) {
            /* 0 < erfc(x) < e^(−x²) / (x √π) */
            const most = r.div(fall, r.mul(x, rootPi));
            return new Interval(r.sub(one, most).lo, one.hi);
        }
        const twoX2 = r.mul(r.exact(2), x2);
        const reach = 2 * x2.hi.ToNumber();
        let term = x, sum = x, tail = null;
        for (let n = 0; n < 1000000; n++) {
            term = r.div(r.mul(term, twoX2), r.exact(2 * n + 3));
            sum = r.add(sum, term);
            const next = 2 * n + 5;
            if (next < 2 * reach)
                continue;
            /* the terms after this one fall by q = 2x²/(2n+5) or more each */
            const q = r.div(twoX2, r.exact(next));
            tail = r.div(r.mul(term, q), r.sub(one, q)).hi;
            /* small enough: below the sum by bits + 8 */
            if (tail.Mul(new BigFloat(2, 64).Pow(r.bits + 8, r.bits, "Up"), r.bits, "Up")
                    .Compare(sum.lo) < 0)
                break;
        }
        sum = new Interval(sum.lo, sum.hi.Add(tail, r.bits, "Up"));
        return r.mul(r.div(r.exact(2), rootPi), r.mul(fall, sum));
    }

    /* Lambert's W, branch 0 (increasing, from −1/e) or −1 (decreasing, on
     * [−1/e, 0)). */
    static lambertw(r, x, branch) {
        if (branch === 0)
            return new Interval(Special.wAt(r, x.lo, 0).lo, Special.wAt(r, x.hi, 0).hi);
        return new Interval(Special.wAt(r, x.hi, -1).lo, Special.wAt(r, x.lo, -1).hi);
    }

    /* Whether all of x is below −1/e, where both real branches of W end
     * and the values are complex. */
    static belowBranchPoint(r, x) {
        const edge = r.add(x, r.div(r.exact(1), r.increasing(r.exact(1), "Exp")));
        return edge.hi.Sign < 0;
    }

    /* W(x) for x below −1/e: the principal branch's complex value (its
     * imaginary part in (0, π)), the branch −1 its conjugate.  Newton in
     * doubles, then in BigFloat, and the root checked by an interval Newton
     * step on a square around it: w − f(w)/f'(W) inside W, f(w) = w e^w − x,
     * proves the one root there (the average of f' along a segment of W is
     * in the rectangle f'(W), and is a complex multiplier, as f' is). */
    static lambertwComplex(r, x, branch) {
        const bits = r.bits;
        const X = x.lo.Add(x.hi, bits).Div(2, bits).ToNumber();
        /* complex doubles */
        const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
        const div = (a, b) => {
            const d = b[0] * b[0] + b[1] * b[1];
            return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
        };
        const exp = (a) => [Math.exp(a[0]) * Math.cos(a[1]), Math.exp(a[0]) * Math.sin(a[1])];
        let w;
        if (X > -2) {
            /* near the branch point: −1 + p − p²/3, p = i √(−2(e x + 1)) */
            const q = Math.sqrt(Math.max(0, -2 * (Math.E * X + 1)));
            w = [-1 + q * q / 3, q];
        } else {
            /* far out: L − ln L, L = ln|x| + iπ */
            const L = [Math.log(-X), Math.PI];
            const lnL = [Math.log(Math.hypot(L[0], L[1])), Math.atan2(L[1], L[0])];
            w = [L[0] - lnL[0], L[1] - lnL[1]];
        }
        for (let i = 0; i < 60; i++) {
            const e = exp(w);
            const f = [mul(w, e)[0] - X, mul(w, e)[1]];
            const d = mul(e, [w[0] + 1, w[1]]);
            const step = div(f, d);
            w = [w[0] - step[0], w[1] - step[1]];
            if (Math.abs(step[0]) + Math.abs(step[1]) < 1e-15 * (1 + Math.abs(w[0]) + Math.abs(w[1])))
                break;
        }
        /* complex intervals: [re, im] */
        const cmul = (a, b) => [r.sub(r.mul(a[0], b[0]), r.mul(a[1], b[1])),
                                r.add(r.mul(a[0], b[1]), r.mul(a[1], b[0]))];
        const cexp = (a) => {
            const m = r.increasing(a[0], "Exp");
            return [r.mul(m, r.trig(a[1], "Cos", 0)), r.mul(m, r.trig(a[1], "Sin", 0.5))];
        };
        const cdiv = (a, b) => {
            const d = r.add(r.mul(b[0], b[0]), r.mul(b[1], b[1]));
            return [r.div(r.add(r.mul(a[0], b[0]), r.mul(a[1], b[1])), d),
                    r.div(r.sub(r.mul(a[1], b[0]), r.mul(a[0], b[1])), d)];
        };
        const mid = (iv) => iv.lo.Add(iv.hi, bits).Div(2, bits);
        const one = r.exact(1);
        const f = (v, target) => {
            const t = cmul(v, cexp(v));
            return [r.sub(t[0], target), t[1]];
        };
        const slope = (v) => cmul(cexp(v), [r.add(v[0], one), v[1]]);
        /* Newton in BigFloat on points */
        let W = [r.exact(w[0]), r.exact(w[1])];
        const point = Interval.point(x.lo.Add(x.hi, bits).Div(2, bits));
        for (let i = 0; i < 4 + Math.ceil(Math.log2(bits / 32)); i++) {
            const step = cdiv(f(W, point), slope(W));
            W = [Interval.point(mid(r.sub(W[0], step[0]))), Interval.point(mid(r.sub(W[1], step[1])))];
        }
        /* the check, on squares growing until one holds */
        let radius = W[0].lo.Abs().Add(W[1].lo.Abs(), 64, "Up").Add(1, 64, "Up")
            .Mul(new BigFloat(2, 64).Pow(10 - bits, bits, "Up"), bits, "Up");
        for (let tries = 0; tries < 10; tries++) {
            const box = W.map((c) => new Interval(c.lo.Sub(radius, bits, "Down"),
                                                  c.hi.Add(radius, bits, "Up")));
            let N = null;
            try {
                const step = cdiv(f(W, x), slope(box));
                N = [r.sub(W[0], step[0]), r.sub(W[1], step[1])];
            } catch (error) {
                N = null;
            }
            const inside = (n, b) => n.lo.Compare(b.lo) > 0 && n.hi.Compare(b.hi) < 0;
            if (N && inside(N[0], box[0]) && inside(N[1], box[1]))
                return NumericValue.complex(N[0], branch === -1 ? r.neg(N[1]) : N[1]);
            radius = radius.Mul(16, bits, "Up");
        }
        throw new NumericUnsure("lambertw's complex value could not be checked");
    }

    static wAt(r, a, branch) {
        const bits = r.bits;
        const one = r.exact(1);
        const A = Interval.point(a);
        const fromPoint = r.add(A, r.div(one, r.increasing(one, "Exp")));   /* a + 1/e */
        if (fromPoint.negative)
            throw new NumericError("domain", Locale.Text("lambertw of a number below −1/e is not real"));
        if (fromPoint.touchesZero)
            throw new NumericUnsure("lambertw at its branch point");
        if (branch === -1 && a.Sign >= 0)
            throw new NumericError("domain", Locale.Text("the branch −1 of lambertw takes −1/e < x < 0"));
        if (a.Sign === 0)
            return r.exact(0);
        /* a start in doubles, Newton in BigFloat with guard bits */
        const near = a.ToNumber();
        let w;
        if (Number.isFinite(near) && near !== 0) {
            w = new BigFloat(Special.lambertwDouble(near, branch), bits + 32);
        } else {
            /* past a double: ln a − ln ln a */
            const l = a.Log(bits + 32);
            w = l.Sub(l.Log(bits + 32), bits + 32);
        }
        const b = bits + 32;
        for (let i = 0; i < 8 + Math.ceil(Math.log2(bits / 32)); i++) {
            const ew = w.Exp(b);
            const f = w.Mul(ew, b).Sub(a, b);
            const slope = ew.Mul(w.Add(1, b), b);
            if (slope.Sign === 0)
                break;
            w = w.Sub(f.Div(slope, b), b);
        }
        /* the root between w − δ and w + δ, checked */
        const f = (v) => {
            const V = Interval.point(v);
            return r.sub(r.mul(V, r.increasing(V, "Exp")), A);
        };
        const minusOne = new BigFloat(-1, bits);
        let delta = w.Abs().Add(1, 64, "Up").Mul(new BigFloat(2, 64).Pow(6 - bits, bits, "Up"),
                                                   bits, "Up");
        for (let tries = 0; tries < 8; tries++) {
            let lo = w.Sub(delta, bits, "Down"), hi = w.Add(delta, bits, "Up");
            if (branch === 0 && lo.Compare(minusOne) < 0)
                lo = minusOne;
            if (branch === -1 && hi.Compare(minusOne) > 0)
                hi = minusOne;
            const flo = f(lo), fhi = f(hi);
            /* w e^w − a: up through the root on branch 0, down on −1 */
            const ok = branch === 0 ? flo.hi.Sign <= 0 && fhi.lo.Sign >= 0
                                    : flo.lo.Sign >= 0 && fhi.hi.Sign <= 0;
            if (ok)
                return new Interval(lo, hi);
            delta = delta.Mul(256, bits, "Up");
        }
        throw new NumericUnsure("lambertw too near its branch point");
    }

    /* ζ(s) over an interval. */
    static zeta(r, s) {
        if (s.integer) {
            const n = s.lo.ToNumber();
            if (n === 1)
                throw new NumericError("division", Locale.Text("zeta has a pole at 1"));
            if (n === 0)
                return r.div(r.exact(-1), r.exact(2));
            if (n < 0 && n % 2 === 0)
                return r.exact(0);
        }
        if (s.lo.Compare(1) <= 0 && s.hi.Compare(1) >= 0)
            throw new NumericUnsure("a zeta that may be at its pole");
        if (s.hi.Compare(-1) < 0) {
            /* ζ(s) = 2^s π^(s−1) sin(πs/2) Γ(1−s) ζ(1−s) */
            const one = r.exact(1);
            const t = r.sub(one, s);
            const two = r.increasing(r.mul(s, r.log(r.exact(2))), "Exp");
            const pi = r.increasing(r.mul(r.sub(s, one), r.log(r.pi())), "Exp");
            const sine = r.trig(r.mul(r.div(r.pi(), r.exact(2)), s), "Sin", 0.5);
            return r.mul(r.mul(two, pi), r.mul(sine, r.mul(Special.gamma(r, t),
                                                            Special.zetaSum(r, t))));
        }
        return Special.zetaSum(r, s);
    }

    /* Euler–Maclaurin for s ≥ −1, s ≠ 1. */
    static zetaSum(r, s) {
        const plan = Special.zetaPlan(r.bits, s.lo.ToNumber(), s.hi.ToNumber());
        const one = r.exact(1);
        let sum = r.exact(0);
        for (let n = 1; n < plan.N; n++)
            sum = r.add(sum, n === 1 ? one
                                      : r.increasing(r.neg(r.mul(s, r.log(r.exact(n)))), "Exp"));
        const N = r.exact(plan.N);
        const toS = r.increasing(r.neg(r.mul(s, r.log(N))), "Exp");     /* N^-s */
        sum = r.add(sum, r.div(r.mul(N, toS), r.sub(s, one)));
        sum = r.add(sum, r.div(toS, r.exact(2)));
        let product = s;                            /* s (s+1) … (s+2k−2) */
        let power = r.div(toS, N);                  /* N^(−s−2k+1) */
        const N2 = r.mul(N, N);
        let factorial = r.exact(2);                 /* (2k)! */
        for (let k = 1; k <= plan.K; k++) {
            sum = r.add(sum, r.div(r.mul(Special.bernoulli(r, 2 * k), r.mul(product, power)),
                                   factorial));
            product = r.mul(product, r.mul(r.add(s, r.exact(2 * k - 1)), r.add(s, r.exact(2 * k))));
            power = r.div(power, N2);
            factorial = r.mul(factorial, r.exact((2 * k + 1) * (2 * k + 2)));
        }
        /* |s (s+1) … (s+2K)| |B_(2K+2)| / (2K+2)! N^(−σ−2K−1): product and
         * factorial have run one step past K */
        const left = r.div(r.mul(r.abs(Special.bernoulli(r, 2 * plan.K + 2)),
                                 r.abs(r.mul(product, power))), factorial).hi;
        return new Interval(sum.lo.Sub(left, r.bits, "Down"), sum.hi.Add(left, r.bits, "Up"));
    }

    /* N and K for Euler–Maclaurin: the cheapest pair whose first term left
     * out is below 2^-(bits+16), from double estimates
     * (|B_2m|/(2m)! < 2.2/(2π)^2m). */
    static zetaPlan(bits, lo, hi) {
        const target = (bits + 16) * Math.LN2;
        const big = Math.max(Math.abs(lo), Math.abs(hi));
        let best = null;
        for (let K = 1; K <= Special.maxTerms; K++) {
            const m = 2 * K + 2;
            if (lo + m - 1 <= 0)
                continue;
            let a = Math.log(2.2) - m * Math.log(2 * Math.PI);
            for (let j = 0; j <= 2 * K; j++)
                a += Math.log(Math.max(1, big + j));
            const N = Math.max(2, Math.ceil(Math.exp((a + target) / (lo + m - 1))));
            const cost = N + 4 * K;
            if (!best || cost < best.cost)
                best = { N: N, K: K, cost: cost };
        }
        if (!best || best.N > 100000)
            throw new NumericError("unsupported", Locale.Text("zeta at this precision"));
        return best;
    }

    /* J_n(x) over an interval, n whole. */
    static besselj(r, n, x) {
        if (n < 0) {
            const j = Special.besselj(r, -n, x);
            return n % 2 === 0 ? j : r.neg(j);
        }
        if (x.exact && x.lo.Sign === 0)
            return r.exact(n === 0 ? 1 : 0);
        const half = r.div(x, r.exact(2));
        const h2 = r.mul(half, half);
        let term = r.exact(1);                      /* (x/2)^n / n! */
        for (let i = 1; i <= n; i++)
            term = r.div(r.mul(term, half), r.exact(i));
        let sum = term;
        const reach = h2.hi.ToNumber();
        const small = new BigFloat(2, 64).Pow(-(r.bits + 8), r.bits, "Down");
        for (let k = 0; k < 1000000; k++) {
            const step = (k + 1) * (n + k + 1);
            term = r.neg(r.div(r.mul(term, h2), r.exact(step)));
            /* falling from here on: the first term left out bounds the tail */
            if (step > reach && r.abs(term).hi.Compare(small) < 0) {
                const left = r.abs(term).hi;
                return new Interval(sum.lo.Sub(left, r.bits, "Down"), sum.hi.Add(left, r.bits, "Up"));
            }
            sum = r.add(sum, term);
        }
        throw new NumericUnsure("besselj's series did not settle");
    }

    /* Σ t_k from `first`, each term from the one before (`next(term, k)`
     * is t_(k+1)), stopped once a term is below 2^-(bits+8) of the largest
     * and `ratio(j)` -- a double bound on |t_(i+1) / t_i| for every i ≥ j,
     * falling with j -- is at most 1/2 from there on: what is left is then
     * at most twice that term.  An interval. */
    static series(r, first, next, ratio, what) {
        let sum = first, term = first;
        let largest = r.abs(first).hi;
        const scale = new BigFloat(2, 64).Pow(-(r.bits + 8), 64);
        for (let k = 0; k < Special.seriesTerms; k++) {
            term = next(term, k);
            const size = r.abs(term).hi;
            if (size.Compare(largest) > 0)
                largest = size;
            if (ratio(k + 1) <= 0.5 &&
                size.Compare(largest.Mul(scale, r.bits, "Up")) <= 0) {
                const tail = size.Mul(2, r.bits, "Up");
                return new Interval(sum.lo.Sub(tail, r.bits, "Down"),
                                    sum.hi.Add(tail, r.bits, "Up"));
            }
            sum = r.add(sum, term);
        }
        throw new NumericError("unsupported", Locale.Text("{0} needs too many terms here", what));
    }

    /* |x| at most, as a double a little over it. */
    static upper(x) {
        return Math.max(Math.abs(x.lo.ToNumber()), Math.abs(x.hi.ToNumber())) * (1 + 1e-9);
    }

    /* Where the asymptotic expansions of Si, Ci and E1 take over from the
     * power series: their smallest term, about e^-|x|, is then below the
     * bits, and the series would cancel more bits than it has. */
    static asymptoticFrom(r) {
        return Math.max(40, 1.1 * r.bits * Math.LN2);
    }

    /* Euler's γ = −ψ(1), once per precision. */
    static euler(r) {
        if (!Special.eulers.has(r.bits))
            Special.eulers.set(r.bits, r.neg(Special.digammaPositive(r, r.exact(1))));
        return Special.eulers.get(r.bits);
    }

    /* ψ(x) = d/dx ln Γ(x). */
    static digamma(r, x) {
        if (x.integer && x.lo.Sign <= 0)
            throw new NumericError("division", Locale.Text("digamma has a pole at {0}", x.lo.ToNumber()));
        const top = x.hi.Round("Down");
        if (top.Sign <= 0 && top.Compare(x.lo) >= 0)
            throw new NumericUnsure("a digamma that may be at a pole");
        if (x.lo.Sign <= 0) {
            /* ψ(x) = ψ(1 − x) − π cot(πx) */
            const t = r.mul(r.pi(), x);
            const cot = r.div(r.trig(t, "Cos", 0), r.trig(t, "Sin", 0.5));
            return r.sub(Special.digammaPositive(r, r.sub(r.exact(1), x)), r.mul(r.pi(), cot));
        }
        return Special.digammaPositive(r, x);
    }

    /* ψ for x > 0: ψ(x) = ψ(x + N) − Σ 1/(x + j), and at y = x + N
     * ln y − 1/(2y) − Σ B_2k / (2k y^2k), its remainder below the first
     * term left out (y real and positive). */
    static digammaPositive(r, x) {
        const plan = Special.digammaPlan(r.bits, x.lo.ToNumber());
        const one = r.exact(1);
        let shift = r.exact(0), y = x;
        for (let j = 0; j < plan.N; j++) {
            shift = r.add(shift, r.div(one, y));
            y = r.add(y, one);
        }
        let p = r.sub(r.log(y), r.div(one, r.mul(r.exact(2), y)));
        const y2 = r.mul(y, y);
        let power = y2;                             /* y^2k */
        for (let k = 1; k <= plan.K; k++) {
            p = r.sub(p, r.div(Special.bernoulli(r, 2 * k), r.mul(r.exact(2 * k), power)));
            power = r.mul(power, y2);
        }
        const m = 2 * plan.K + 2;
        const left = r.div(r.abs(Special.bernoulli(r, m)), r.mul(r.exact(m), power)).hi;
        p = new Interval(p.lo.Sub(left, r.bits, "Down"), p.hi.Add(left, r.bits, "Up"));
        return r.sub(p, shift);
    }

    /* N and K for ψ: |B_m| / (m y^m) below 2^-(bits+12). */
    static digammaPlan(bits, x) {
        const target = (bits + 12) * Math.LN2;
        const start = Number.isFinite(x) ? x : 1e300;
        let best = null;
        for (let K = 1; K <= Special.maxTerms; K++) {
            const m = 2 * K + 2;
            const lnB = Math.LN2 + Special.lnFactorial(m) - m * Math.log(2 * Math.PI) + 0.5;
            const y = Math.exp((lnB - Math.log(m) + target) / m);
            const N = Math.max(0, Math.ceil(y - start));
            const cost = N + 4 * K;
            if (!best || cost < best.cost)
                best = { K: K, N: N, cost: cost };
        }
        if (best.N > 50000)
            throw new NumericError("unsupported", Locale.Text("digamma at this precision"));
        return best;
    }

    /* The auxiliary functions of Si and Ci for x > 0 large:
     * f(x) ~ (1/x) Σ (−1)^k (2k)!/x^2k, g(x) ~ (1/x²) Σ (−1)^k (2k+1)!/x^2k,
     * each remainder below its first term left out (x > 0). */
    static auxiliary(r, x) {
        const x2 = r.mul(x, x);
        const X = x.lo.ToNumber();
        const one = r.exact(1);
        const sum = (firstFactor, offset) => {
            let term = one, total = one;
            for (let k = 1; ; k++) {
                /* (2k + offset)(2k − 1 + offset) / x² */
                const a = 2 * k + offset, b = 2 * k - 1 + offset;
                if (a * b >= X * X)
                    break;
                term = r.neg(r.div(r.mul(term, r.exact(a * b)), x2));
                total = r.add(total, term);
            }
            /* the next term bounds what is left out */
            const last = r.abs(term).hi;
            return r.div(new Interval(total.lo.Sub(last, r.bits, "Down"),
                                      total.hi.Add(last, r.bits, "Up")), firstFactor);
        };
        return { f: sum(x, 0), g: sum(x2, 1) };
    }

    /* Si(x) = ∫₀ˣ sin t / t dt. */
    static si(r, x) {
        if (x.exact && x.lo.Sign === 0)
            return r.exact(0);
        const T = Special.asymptoticFrom(r);
        const far = x.lo.ToNumber() >= T ? 1 : x.hi.ToNumber() <= -T ? -1 : 0;
        if (far) {
            const ax = far > 0 ? x : r.neg(x);
            const { f, g } = Special.auxiliary(r, ax);
            const v = r.sub(r.sub(r.div(r.pi(), r.exact(2)), r.mul(f, r.trig(ax, "Cos", 0))),
                            r.mul(g, r.trig(ax, "Sin", 0.5)));
            return far > 0 ? v : r.neg(v);
        }
        const X = Special.upper(x);
        const x2 = r.mul(x, x);
        let a = x;                                  /* (−1)^k x^(2k+1) / (2k+1)! */
        return Special.series(r, x, (term, k) => {
            a = r.neg(r.div(r.mul(a, x2), r.exact((2 * k + 2) * (2 * k + 3))));
            return r.div(a, r.exact(2 * k + 3));
        }, (j) => X * X / ((2 * j + 2) * (2 * j + 3)), "Si");
    }

    /* Ci(x) = γ + ln x + ∫₀ˣ (cos t − 1)/t dt, x > 0. */
    static ci(r, x) {
        if (x.hi.Sign <= 0)
            throw new NumericError("domain", Locale.Text("Ci of a number not above 0 is not real"));
        if (x.lo.Sign <= 0)
            throw new NumericUnsure("a Ci of a value that may be 0");
        if (x.lo.ToNumber() >= Special.asymptoticFrom(r)) {
            const { f, g } = Special.auxiliary(r, x);
            return r.sub(r.mul(f, r.trig(x, "Sin", 0.5)), r.mul(g, r.trig(x, "Cos", 0)));
        }
        const X = Special.upper(x);
        const x2 = r.mul(x, x);
        let b = r.neg(r.div(x2, r.exact(2)));       /* (−1)^k x^2k / (2k)! */
        const first = r.div(b, r.exact(2));
        const sum = Special.series(r, first, (term, k) => {
            const i = k + 1;
            b = r.neg(r.div(r.mul(b, x2), r.exact((2 * i + 1) * (2 * i + 2))));
            return r.div(b, r.exact(2 * i + 2));
        }, (j) => X * X / ((2 * j + 3) * (2 * j + 4)), "Ci");
        return r.add(r.add(Special.euler(r), r.log(x)), sum);
    }

    /* Ei(x) = γ + ln|x| + Σ x^k / (k k!), x ≠ 0; far below 0, −E1(−x) by
     * its asymptotic series e^−z/z Σ (−1)^k k!/z^k, its remainder below the
     * first term left out. */
    static ei(r, x) {
        if (x.exact && x.lo.Sign === 0)
            throw new NumericError("division", Locale.Text("Ei has a pole at 0"));
        if (x.lo.Sign <= 0 && x.hi.Sign >= 0)
            throw new NumericUnsure("an Ei of a value that may be 0");
        if (x.hi.ToNumber() <= -Special.asymptoticFrom(r)) {
            const z = r.neg(x);
            const Z = z.lo.ToNumber();
            let term = r.exact(1), total = term;
            for (let k = 1; k < Z; k++) {
                term = r.neg(r.div(r.mul(term, r.exact(k)), z));
                total = r.add(total, term);
            }
            const last = r.abs(term).hi;
            total = new Interval(total.lo.Sub(last, r.bits, "Down"), total.hi.Add(last, r.bits, "Up"));
            const e1 = r.div(r.mul(r.increasing(x, "Exp"), total), z);
            return r.neg(e1);
        }
        const X = Special.upper(x);
        let c = x;                                  /* x^k / k! */
        const sum = Special.series(r, x, (term, k) => {
            const i = k + 1;
            c = r.div(r.mul(c, x), r.exact(i + 1));
            return r.div(c, r.exact(i + 1));
        }, (j) => X / (j + 2), "Ei");
        return r.add(r.add(Special.euler(r), r.log(r.abs(x))), sum);
    }

    /* li(x) = Ei(ln x), x > 0; a pole at 1. */
    static li(r, x) {
        if (x.exact && x.lo.Compare(1) === 0)
            throw new NumericError("division", Locale.Text("li has a pole at 1"));
        if (x.hi.Sign <= 0)
            throw new NumericError("domain", Locale.Text("li of a number not above 0 is not real"));
        if (x.exact && x.lo.Sign === 0)
            return r.exact(0);
        return Special.ei(r, r.log(x));
    }

    /* Ai(x) = Ai(0) f(x) + Ai'(0) g(x), f = Σ x^3k / ((2·3)(5·6)…),
     * g = Σ x^(3k+1) / ((3·4)(6·7)…), Ai(0) = 1/(3^(2/3) Γ(2/3)),
     * Ai'(0) = −1/(3^(1/3) Γ(1/3)). */
    static airy(r, x) {
        const X = Special.upper(x);
        if (X > 100)
            throw new NumericError("unsupported", Locale.Text("airy past |x| = 100"));
        if (!Special.airyConstants.has(r.bits)) {
            const third = r.div(r.exact(1), r.exact(3));
            const ln3 = r.log(r.exact(3));
            const a0 = r.div(r.exact(1), r.mul(r.increasing(r.mul(r.mul(r.exact(2), third), ln3), "Exp"),
                                               Special.gamma(r, r.mul(r.exact(2), third))));
            const a1 = r.div(r.exact(1), r.mul(r.increasing(r.mul(third, ln3), "Exp"),
                                               Special.gamma(r, third)));
            Special.airyConstants.set(r.bits, { a0: a0, a1: a1 });
        }
        const { a0, a1 } = Special.airyConstants.get(r.bits);
        const x3 = r.mul(r.mul(x, x), x);
        const X3 = X * X * X;
        const f = Special.series(r, r.exact(1), (term, k) =>
            r.div(r.mul(term, x3), r.exact((3 * k + 2) * (3 * k + 3))),
            (j) => X3 / ((3 * j + 2) * (3 * j + 3)), "airy");
        const g = Special.series(r, x, (term, k) =>
            r.div(r.mul(term, x3), r.exact((3 * k + 3) * (3 * k + 4))),
            (j) => X3 / ((3 * j + 3) * (3 * j + 4)), "airy");
        return r.sub(r.mul(a0, f), r.mul(a1, g));
    }

    /* Y_n(x), n whole, x > 0:
     * (2/π) J_n(x) (ln(x/2) + γ) − (1/π) Σ_(k<n) (n−k−1)!/k! (x/2)^(2k−n)
     * − (1/π) Σ (H_k + H_(n+k)) (−1)^k (x/2)^(2k+n) / (k! (n+k)!);
     * Y_−n = (−1)^n Y_n. */
    static bessely(r, n, x) {
        if (n < 0) {
            const y = Special.bessely(r, -n, x);
            return n % 2 === 0 ? y : r.neg(y);
        }
        if (x.hi.Sign <= 0)
            throw new NumericError("domain", Locale.Text("bessely of a number not above 0 is not real"));
        if (x.lo.Sign <= 0)
            throw new NumericUnsure("a bessely of a value that may be 0");
        const X = Special.upper(x);
        const h = r.div(x, r.exact(2));
        const h2 = r.mul(h, h);
        const one = r.exact(1);
        /* (x/2)^n / n! */
        let c = one;
        for (let i = 1; i <= n; i++)
            c = r.div(r.mul(c, h), r.exact(i));
        let H = r.exact(0), Hn = r.exact(0);        /* H_k, H_(n+k) */
        for (let i = 1; i <= n; i++)
            Hn = r.add(Hn, r.div(one, r.exact(i)));
        const second = Special.series(r, r.mul(r.add(H, Hn), c), (term, k) => {
            c = r.neg(r.div(r.mul(c, h2), r.exact((k + 1) * (n + k + 1))));
            H = r.add(H, r.div(one, r.exact(k + 1)));
            Hn = r.add(Hn, r.div(one, r.exact(n + k + 1)));
            return r.mul(r.add(H, Hn), c);
        }, (j) => 3 * (X * X / 4) / ((j + 1) * (n + j + 1)), "bessely");
        /* Σ_(k<n) (n−k−1)!/k! (x/2)^(2k−n) */
        let first = r.exact(0);
        if (n > 0) {
            let power = r.div(one, r.pow(h, r.exact(n)));   /* (x/2)^(2k−n) */
            for (let k = 0; k < n; k++) {
                first = r.add(first, r.div(r.mul(r.factorial(r.exact(n - k - 1)), power),
                                           r.factorial(r.exact(k))));
                power = r.mul(power, h2);
            }
        }
        const J = Special.besselj(r, n, x);
        const lead = r.mul(r.div(r.mul(r.exact(2), J), r.pi()),
                           r.add(r.log(h), Special.euler(r)));
        return r.sub(lead, r.div(r.add(first, second), r.pi()));
    }

    /* --------------------------------------------------------- doubles */

    static zetaDouble(s) {
        if (s !== s || s === 1)
            return NaN;
        if (s < -1) {
            const t = 1 - s;
            return Math.pow(2, s) * Math.pow(Math.PI, s - 1) * Math.sin(Math.PI * s / 2) *
                   Special.gammaDouble(t) * Special.zetaDouble(t);
        }
        const N = 12;
        let sum = 0;
        for (let n = 1; n < N; n++)
            sum += Math.pow(n, -s);
        const toS = Math.pow(N, -s);
        sum += N * toS / (s - 1) + toS / 2;
        const B = [1 / 6, -1 / 30, 1 / 42, -1 / 30, 5 / 66, -691 / 2730, 7 / 6, -3617 / 510];
        let product = s, power = toS / N, factorial = 2;
        for (let k = 1; k <= B.length; k++) {
            sum += B[k - 1] * product * power / factorial;
            product *= (s + 2 * k - 1) * (s + 2 * k);
            power /= N * N;
            factorial *= (2 * k + 1) * (2 * k + 2);
        }
        return sum;
    }

    /* A function above in doubles: its interval at enough bits for x
     * (the series cancel about 1.5 bits a unit of |x|), its centre. */
    static viaIntervals(bits, fn) {
        return Numeric.runDouble(Math.min(4096, Math.ceil(bits)), fn);
    }

    static siDouble(x) {
        return Number.isFinite(x)
            ? Special.viaIntervals(96 + 1.6 * Math.abs(x), (r) => Special.si(r, r.exact(x))) : NaN;
    }

    static ciDouble(x) {
        return Number.isFinite(x) && x > 0
            ? Special.viaIntervals(96 + 1.6 * x, (r) => Special.ci(r, r.exact(x))) : NaN;
    }

    static eiDouble(x) {
        return Number.isFinite(x) && x !== 0
            ? Special.viaIntervals(96 + (x < 0 ? 1.6 * -x : 0), (r) => Special.ei(r, r.exact(x))) : NaN;
    }

    static liDouble(x) {
        return Number.isFinite(x) && x > 0 && x !== 1
            ? Special.viaIntervals(96, (r) => Special.li(r, r.exact(x))) : NaN;
    }

    static digammaDouble(x) {
        return Number.isFinite(x)
            ? Special.viaIntervals(96, (r) => Special.digamma(r, r.exact(x))) : NaN;
    }

    static airyDouble(x) {
        return Number.isFinite(x) && Math.abs(x) <= 100
            ? Special.viaIntervals(96 + 2.2 * Math.pow(Math.abs(x), 1.5),
                                   (r) => Special.airy(r, r.exact(x))) : NaN;
    }

    static besselyDouble(n, x) {
        return Number.isFinite(x) && x > 0 && Math.floor(n) === n
            ? Special.viaIntervals(96 + 1.6 * x, (r) => Special.bessely(r, n, r.exact(x))) : NaN;
    }

    static besseljDouble(n, x) {
        if (n !== n || x !== x || Math.floor(n) !== n)
            return NaN;
        if (n < 0)
            return (n % 2 === 0 ? 1 : -1) * Special.besseljDouble(-n, x);
        /* small x: the series, its terms falling at once, a value however
         * small to its last digits */
        if (Math.abs(x) <= 4) {
            const h2 = x * x / 4;
            let term = 1;
            for (let i = 1; i <= n; i++)
                term *= (x / 2) / i;
            let sum = term;
            for (let k = 0; k < 60; k++) {
                term *= -h2 / ((k + 1) * (n + k + 1));
                sum += term;
                if (Math.abs(term) <= 1e-17 * Math.abs(sum))
                    break;
            }
            return sum;
        }
        const M = 2 * Math.ceil((Math.abs(x) + Math.abs(n) + 40) / 2);
        let sum = 0;
        for (let j = 0; j < M; j++) {
            const t = 2 * Math.PI * j / M;
            sum += Math.cos(n * t - x * Math.sin(t));
        }
        return sum / M;
    }

    static gammaDouble(x) {
        if (x !== x)
            return NaN;
        if (Math.floor(x) === x) {
            if (x <= 0)
                return NaN;
            if (x <= 171) {
                let p = 1;
                for (let i = 2; i < x; i++)
                    p *= i;
                return p;
            }
            return Infinity;
        }
        if (x < 0.5)
            return Math.PI / (Math.sin(Math.PI * x) * Special.gammaDouble(1 - x));
        if (x > 171.7)
            return Infinity;
        const p = Special.lanczos;
        const z = x - 1;
        let a = p[0];
        const t = z + 7.5;
        for (let i = 1; i < 9; i++)
            a += p[i] / (z + i);
        const h = Math.pow(t, (z + 0.5) / 2);
        return Math.sqrt(2 * Math.PI) * h * (h * Math.exp(-t)) * a;
    }

    static betaDouble(a, b) {
        return Special.gammaDouble(a) * Special.gammaDouble(b) / Special.gammaDouble(a + b);
    }

    static erfDouble(x) {
        if (x !== x)
            return NaN;
        if (x < 0)
            return -Special.erfDouble(-x);
        if (x >= 3)
            return 1 - Special.erfcDouble(x);
        const x2 = x * x;
        let term = x, sum = x;
        for (let n = 0; n < 500; n++) {
            term *= 2 * x2 / (2 * n + 3);
            sum += term;
            if (term < 1e-17 * sum)
                break;
        }
        return 2 / Math.sqrt(Math.PI) * Math.exp(-x2) * sum;
    }

    static erfcDouble(x) {
        if (x !== x)
            return NaN;
        if (x < 0)
            return 2 - Special.erfcDouble(-x);
        if (x < 2)
            return 1 - Special.erfDouble(x);
        if (x > 27)
            return 0;
        /* e^(−x²)/√π · 1/(x + (1/2)/(x + 1/(x + (3/2)/(x + …)))) */
        let f = x;
        for (let n = 120; n >= 1; n--)
            f = x + (n / 2) / f;
        return Math.exp(-x * x) / (Math.sqrt(Math.PI) * f);
    }

    /* W_0 (branch 0) or W_−1 (branch −1); NaN outside their domain. */
    static lambertwDouble(x, branch) {
        const point = -1 / Math.E;
        if (x !== x || x < point || (branch === -1 && x >= 0) || (branch !== 0 && branch !== -1))
            return NaN;
        if (x === 0)
            return branch === 0 ? 0 : -Infinity;
        if (x - point < 1e-16)
            return -1;
        let w;
        if (branch === 0) {
            if (x < 1) {
                const p = Math.sqrt(2 * (Math.E * x + 1));
                w = -1 + p - p * p / 3 + 11 / 72 * p * p * p;
            } else {
                w = Math.log(x);
                if (x > 3)
                    w -= Math.log(w);
            }
        } else if (x < -0.25) {
            const p = -Math.sqrt(2 * (Math.E * x + 1));
            w = -1 + p - p * p / 3 + 11 / 72 * p * p * p;
        } else {
            const l1 = Math.log(-x), l2 = Math.log(-l1);
            w = l1 - l2 + l2 / l1;
        }
        for (let i = 0; i < 40; i++) {
            const e = Math.exp(w);
            const f = w * e - x;
            const step = f / (e * (w + 1) - (w + 2) * f / (2 * w + 2));
            if (!Number.isFinite(step))
                break;
            w -= step;
            if (Math.abs(step) <= 1e-15 * (1 + Math.abs(w)))
                break;
        }
        return w;
    }
}

/* The most Stirling terms worked out (B_242 the last Bernoulli number):
 * past that, x is moved further up instead. */
Special.maxTerms = 120;
Special.seriesTerms = 20000;
Special.eulers = new Map();
Special.airyConstants = new Map();
Special.bernoullis = null;
Special.tangentNumbers = null;
Special.lanczos = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
                   771.32342877765313, -176.61502916214059, 12.507343278686905,
                   -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
