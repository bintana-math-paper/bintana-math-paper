/*
 * lib/mathpaper/Special.js -- the special functions (decision 6): gamma,
 * beta, erf, erfc and Lambert's W, in two kinds.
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
 *
 * erf and W are monotone, so an interval's ends are worked out alone.
 *
 * For a compiled closure (a plot, a solver), in doubles: Lanczos (g = 7,
 * nine terms) for gamma, the same series and a continued fraction for erf
 * and erfc, Halley's iteration for W, Euler–Maclaurin for zeta, and for
 * J_n the trapezoid rule on Bessel's integral (1/2π) ∫ cos(nτ − x sin τ)
 * dτ over a period, exact past |x| + n points but for terms below 1e-16.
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
                throw new NumericError("division", "gamma has a pole at " + n);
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
            throw new NumericError("unsupported", "gamma at this precision");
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

    static wAt(r, a, branch) {
        const bits = r.bits;
        const one = r.exact(1);
        const A = Interval.point(a);
        const fromPoint = r.add(A, r.div(one, r.increasing(one, "Exp")));   /* a + 1/e */
        if (fromPoint.negative)
            throw new NumericError("domain", "lambertw of a number below −1/e is not real");
        if (fromPoint.touchesZero)
            throw new NumericUnsure("lambertw at its branch point");
        if (branch === -1 && a.Sign >= 0)
            throw new NumericError("domain", "the branch −1 of lambertw takes −1/e < x < 0");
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
                throw new NumericError("division", "zeta has a pole at 1");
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
            throw new NumericError("unsupported", "zeta at this precision");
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

    /* ---------------------------------------------------- still to come
     *
     * The special functions Qalculate has and the paper not yet: each is
     * here with the method it will use, and answers `unsupported` until it
     * is written, so its region is still Qalculate's.  To complete one:
     * write its interval version (an enclosure with a bound on what it
     * leaves out, like those above) and its double, take it out of
     * `Special.pending`, register it in `NumericRun.unary` (or `call` for
     * two arguments), `Compiled.unary`/`Compiled.call` and
     * `NumericCompiler.binary`, and add its cases to tests/parity/cases.py
     * (`special`, mpmath's references) and `NumericTest.testSpecial`. */

    /* Y_n(x), n whole, x > 0: J_n's series and the logarithmic one,
     * (2/π) J_n(x) ln(x/2) − (1/π) Σ (n−k−1)!/k! (x/2)^(2k−n) − (1/π) Σ
     * (ψ(k+1) + ψ(n+k+1)) (−x²/4)^k (x/2)^n / (k!(n+k)!), its tail bounded
     * as J_n's; doubles: the same, the trapezoid rule on Y_n's integral
     * past |x| = 4. */
    static bessely(r, n, x) {
        return Special.pending("bessely");
    }

    /* Si(x) = ∫₀ˣ sin t / t dt: Σ (−1)^k x^(2k+1) / ((2k+1)(2k+1)!),
     * alternating, the tail bounded by the first term left out; past the
     * bits, π/2 − f(x) cos x − g(x) sin x with its asymptotic bound. */
    static si(r, x) {
        return Special.pending("Si");
    }

    /* Ci(x) = γ + ln x + Σ (−1)^k x^(2k) / (2k (2k)!), x > 0, as Si. */
    static ci(r, x) {
        return Special.pending("Ci");
    }

    /* Ei(x) = γ + ln|x| + Σ x^k / (k k!), x ≠ 0: positive terms for x > 0,
     * the tail bounded once the ratio falls below 1/2; alternating below 0. */
    static ei(r, x) {
        return Special.pending("Ei");
    }

    /* li(x) = Ei(ln x), x > 0, x ≠ 1 (a pole: a division error). */
    static li(r, x) {
        return Special.pending("li");
    }

    /* ψ(x) = d/dx ln Γ(x): the recurrence ψ(x) = ψ(x + N) − Σ 1/(x + k) and
     * the asymptotic series ln y − 1/(2y) − Σ B_2k / (2k y^2k), its remainder
     * bounded by the first term left out (Stirling's plan, its Bernoulli
     * numbers); the reflection ψ(1 − x) − π cot(πx) below 0. */
    static digamma(r, x) {
        return Special.pending("digamma");
    }

    /* Ai(x): its two power series, f(x) Ai(0) + g(x) Ai'(0), for |x| up to
     * the bits allow, and the asymptotic expansions with their bounds
     * beyond. */
    static airy(r, x) {
        return Special.pending("airy");
    }

    /* A function still to come: unsupported, so the calculator answers. */
    static pending(name) {
        throw new NumericError("unsupported", name + " is not the paper's yet");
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
/* Qalculate's special functions the paper has not got yet, with the method
 * each will use (above): bessely, Si, Ci, Ei, li, digamma, airy. */
Special.pendingNames = ["bessely", "Si", "Ci", "Ei", "li", "digamma", "airy"];
Special.bernoullis = null;
Special.tangentNumbers = null;
Special.lanczos = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
                   771.32342877765313, -176.61502916214059, 12.507343278686905,
                   -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
