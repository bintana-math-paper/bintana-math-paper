#!/usr/bin/env python3
"""The parity corpus's cases and their independent references.

    python3 tests/parity/cases.py          # writes tests/parity/cases.json
    python3 tests/parity/cases.py --check  # fails when cases.json is stale

A reference never comes from the engine being judged:

- a number is computed here with mpmath at 50 digits from its own
  expression ("by": "mpmath");
- a quantity is computed from the exact unit definitions below (NIST SP 811,
  SI 2019), cross-checked against sympy.physics.units where it has the unit
  ("by": "definition");
- an expression is a SymPy expression an answer must equal at sample points
  ("equivalent"), or the integrand an antiderivative must differentiate to
  ("antiderivative");
- "error": true is an answer that must be an error.  Some say so because a
  decision of the replacement plan says so (`note`), not because Qalculate
  does: 2 m to s is an error, though Qalculate answers 2 m.

A case's `regions` are sources (or region objects) evaluated in one paper;
the last is the one judged.  `precision` is the paper's; `format` a region
format whose shown text is frozen too.
"""
import json
import sys
from fractions import Fraction as F
from pathlib import Path

import mpmath

# 120 digits: 1 - cos(1e-30) is 5e-61, which 50 digits give as 0
mpmath.mp.dps = 120
HERE = Path(__file__).resolve().parent
DIMS = ["L", "M", "T", "I", "Θ", "N", "J", "A"]

# ---------------------------------------------------------------- units
# symbol: (factor to SI, dimensions, prefixable).  Exact where the
# definition is exact.
def d(text):
    out = [0] * 8
    for part in text.split():
        name, _, power = part.partition("^")
        out[DIMS.index(name)] += int(power or 1)
    return tuple(out)

PI = mpmath.pi
UNITS = {
    "m": (1, d("L"), True), "g": (F(1, 1000), d("M"), True),
    "s": (1, d("T"), True), "A": (1, d("I"), True), "K": (1, d("Θ"), True),
    "mol": (1, d("N"), True), "cd": (1, d("J"), True),
    "rad": (1, d("A"), True), "°": (PI / 180, d("A"), False),
    "rpm": (2 * PI / 60, d("A T^-1"), False),
    "min": (60, d("T"), False), "h": (3600, d("T"), False),
    "d": (86400, d("T"), False),
    "in": (F("0.0254"), d("L"), False), "ft": (F("0.3048"), d("L"), False),
    "yd": (F("0.9144"), d("L"), False), "mi": (F("1609.344"), d("L"), False),
    "nmi": (1852, d("L"), False),
    "t": (1000, d("M"), False), "lb": (F("0.45359237"), d("M"), False),
    "oz": (F("0.45359237") / 16, d("M"), False),
    "N": (1, d("M L T^-2"), True), "Pa": (1, d("M L^-1 T^-2"), True),
    "J": (1, d("M L^2 T^-2"), True), "W": (1, d("M L^2 T^-3"), True),
    "C": (1, d("T I"), True), "V": (1, d("M L^2 T^-3 I^-1"), True),
    "F": (1, d("M^-1 L^-2 T^4 I^2"), True), "Ω": (1, d("M L^2 T^-3 I^-2"), True),
    "H": (1, d("M L^2 T^-2 I^-2"), True), "T": (1, d("M T^-2 I^-1"), True),
    "Wb": (1, d("M L^2 T^-2 I^-1"), True), "Hz": (1, d("T^-1"), True),
    "L": (F(1, 1000), d("L^3"), True), "bar": (100000, d("M L^-1 T^-2"), True),
    "atm": (101325, d("M L^-1 T^-2"), False),
    # lbf = lb * standard gravity; psi = lbf / in^2
    "lbf": (F("0.45359237") * F("9.80665"), d("M L T^-2"), False),
    "psi": (F("0.45359237") * F("9.80665") / F("0.0254") ** 2, d("M L^-1 T^-2"), False),
    "cal": (F("4.184"), d("M L^2 T^-2"), True),
    "eV": (F("1.602176634e-19"), d("M L^2 T^-2"), True),
    "Wh": (3600, d("M L^2 T^-2"), True),
    "BTU": (F("1055.05585262"), d("M L^2 T^-2"), False),
    # mechanical horsepower: 550 ft*lbf/s
    "hp": (550 * F("0.3048") * F("0.45359237") * F("9.80665"), d("M L^2 T^-3"), False),
    "ha": (10000, d("L^2"), False), "acre": (F("4046.8564224"), d("L^2"), False),
    "gal": (F("0.003785411784"), d("L^3"), False),
    "knot": (F(1852, 3600), d("L T^-1"), False),
    "mph": (F("1609.344") / 3600, d("L T^-1"), False),
    # the extended catalog (decision 2), each from its definition by law
    # or convention -- NIST SP 811, IAU 2012, CODATA 2018 -- written apart
    # from UnitCatalog's chain of definitions
    "Torr": (F(101325, 760), d("M L^-1 T^-2"), False),
    # conventional: 13.5951 g/cm^3 of mercury, standard gravity
    "mmHg": (F("13595.1") * F("0.001") * F("9.80665"), d("M L^-1 T^-2"), False),
    "inHg": (F("13595.1") * F("0.0254") * F("9.80665"), d("M L^-1 T^-2"), False),
    "ksi": (1000 * F("0.45359237") * F("9.80665") / F("0.0254") ** 2, d("M L^-1 T^-2"), False),
    "au": (149597870700, d("L"), False),
    "ly": (299792458 * F("365.25") * 86400, d("L"), False),
    "pc": (149597870700 * 648000 / PI, d("L"), True),
    "therm": (100000 * F("1055.05585262"), d("M L^2 T^-2"), False),
    "PS": (75 * F("9.80665"), d("M L^2 T^-3"), False),
    "kgf": (F("9.80665"), d("M L T^-2"), False),
    "kip": (1000 * F("0.45359237") * F("9.80665"), d("M L T^-2"), False),
    "slug": (F("0.45359237") * F("9.80665") / F("0.3048"), d("M"), False),
    "ozt": (F("0.0311034768"), d("M"), False),
    "gr": (F("0.00006479891"), d("M"), False),
    "ct": (F("0.0002"), d("M"), False),
    "Da": (F("1.66053906660e-27"), d("M"), True),
    "yr": (F("365.25") * 86400, d("T"), False),
    "wk": (7 * 86400, d("T"), False),
    "bbl": (42 * 231 * F("0.0254") ** 3, d("L^3"), False),
    "cup": (231 * F("0.0254") ** 3 / 16, d("L^3"), False),
    "Ci": (F("3.7e10"), d("T^-1"), True),
    "Gy": (1, d("L^2 T^-2"), True), "Sv": (1, d("L^2 T^-2"), True),
    "Bq": (1, d("T^-1"), True), "kat": (1, d("N T^-1"), True),
    "Oe": (1000 / (4 * PI), d("I L^-1"), False),
    "gauss": (F("0.0001"), d("M T^-2 I^-1"), False),
    "cP": (F("0.001"), d("M L^-1 T^-1"), False),
    "St": (F("0.0001"), d("L^2 T^-1"), True),
    "Ah": (3600, d("T I"), True),
    "gon": (PI / 200, d("A"), False),
    "arcsec": (PI / 648000, d("A"), False),
}
AFFINE = {"°C": (1, F("273.15")), "°F": (F(5, 9), F("459.67") * F(5, 9))}
PREFIXES = {"k": 3, "M": 6, "G": 9, "m": -3, "μ": -6, "µ": -6, "n": -9, "c": -2,
            "da": 1, "h": 2}

# sympy.physics.units names, for the cross-check; nmi is left out: SymPy's
# nautical mile is 6076 ft (1851.9648 m), not the international 1852 m.
SYMPY = {"m": "meter", "ft": "foot", "in": "inch", "yd": "yard", "mi": "mile",
         "lb": "pound", "g": "gram", "t": "tonne", "min": "minute", "h": "hour",
         "d": "day", "N": "newton", "Pa": "pascal", "bar": "bar", "atm": "atmosphere",
         "psi": "psi", "J": "joule", "eV": "electronvolt", "W": "watt", "ha": "hectare",
         "L": "liter", "V": "volt", "Ω": "ohm", "F": "farad", "H": "henry",
         "T": "tesla", "Wb": "weber", "C": "coulomb", "Hz": "hertz",
         "ly": "lightyear", "Da": "dalton", "mmHg": "mmHg", "Gy": "gray",
         "Bq": "becquerel", "kat": "katal"}


def symbol(name):
    if name in UNITS:
        f, dims, _ = UNITS[name]
        return mpmath.mpf(f.numerator) / f.denominator if isinstance(f, F) else mpmath.mpf(f), dims
    for prefix, power in sorted(PREFIXES.items(), key=lambda p: -len(p[0])):
        root = name[len(prefix):]
        if name.startswith(prefix) and root in UNITS and UNITS[root][2]:
            f, dims = symbol(root)
            return f * mpmath.mpf(10) ** power, dims
    raise KeyError(name)


def cross_check():
    from sympy.physics import units as u
    from sympy.physics.units import convert_to
    base = [u.kilogram, u.meter, u.second, u.ampere, u.kelvin, u.mole, u.candela]
    for ours, theirs in SYMPY.items():
        value = convert_to(1 * getattr(u, theirs), base)
        number = float(value.as_coeff_Mul()[0])
        mine = float(symbol(ours)[0])
        assert abs(number - mine) <= 1e-12 * abs(mine), (ours, number, mine)


class Q:
    """A quantity: an mpf in SI and dimensions; `scale` for °C/°F."""
    def __init__(self, value, dims=(0,) * 8, scale=None):
        self.value, self.dims, self.scale = mpmath.mpf(value), tuple(dims), scale

    def __mul__(self, o):
        o = o if isinstance(o, Q) else Q(o)
        return Q(self.value * o.value, [a + b for a, b in zip(self.dims, o.dims)])

    def __truediv__(self, o):
        o = o if isinstance(o, Q) else Q(o)
        return Q(self.value / o.value, [a - b for a, b in zip(self.dims, o.dims)])

    def __rtruediv__(self, o):
        return Q(o) / self

    __rmul__ = __mul__

    def __add__(self, o):
        o = o if isinstance(o, Q) else Q(o)
        assert self.dims[:7] == o.dims[:7], "dimensions"
        return Q(self.value + o.value, self.dims)

    def __pow__(self, n):
        return Q(self.value ** n, [a * n for a in self.dims])


def quantity(source):
    """`3 kg * 9.8 m/s^2` -> Q, with units the table defines."""
    import re
    text = source.replace("^", "**").replace("⋅", "*")
    for name, (factor, offset) in AFFINE.items():
        if name in text:
            number = text.replace(name, "").strip()
            return Q(mpmath.mpf(number) * (mpmath.mpf(factor.numerator) / factor.denominator)
                     + mpmath.mpf(offset.numerator) / offset.denominator, d("Θ"), name)
    tokens = re.findall(r"[A-Za-zμµΩ°]+|\d+\.?\d*(?:e-?\d+)?|\*\*|[-+*/()]|\S", text)
    out = []
    i = 0
    while i < len(tokens):
        token = tokens[i]
        if re.fullmatch(r"[\d.]+(?:e-?\d+)?", token):
            number = "mpf(%r)" % token
            # a number and the unit right after it are one quantity:
            # 2 m / 4 m is (2 m)/(4 m), and 2 m^2 is 2 (m^2)
            if i + 1 < len(tokens) and tokens[i + 1] not in FUNCTIONS and \
                    re.fullmatch(r"[A-Za-zμµΩ°]+", tokens[i + 1]):
                symbol(tokens[i + 1])
                unit = "U(%r)" % tokens[i + 1]
                i += 2
                if i + 1 < len(tokens) and tokens[i] == "**":
                    unit += "**" + tokens[i + 1]
                    i += 2
                out.append("(" + number + "*" + unit + ")")
                continue
            out.append(number)
        elif token in FUNCTIONS:
            out.append(token)
        elif re.fullmatch(r"[A-Za-zμµΩ°]+", token):
            symbol(token)
            out.append("U(%r)" % token)
        else:
            out.append(token)
        i += 1
    scope = {"U": lambda n: Q(*symbol(n)), "mpf": mpmath.mpf, "__builtins__": {}}
    scope.update(FUNCTIONS)
    return eval(" ".join(out), scope)


FUNCTIONS = {"sqrt": lambda q: (q if isinstance(q, Q) else Q(q)) ** mpmath.mpf("0.5")}


def dims_text(dims):
    return " ".join(str(int(round(float(x)))) for x in dims)


def number(value):
    return mpmath.nstr(value, 30, min_fixed=-5, max_fixed=30).rstrip(".")


def ref_quantity(source, unit=None, note=None):
    q = quantity(source)
    out = {"value": number(q.value), "dims": dims_text(q.dims), "by": "definition"}
    if unit:
        out["unit"] = unit
    if note:
        out["note"] = note
    return out


def ref_number(expression):
    value = eval(expression, {"mp": mpmath, "mpf": mpmath.mpf, "pi": mpmath.pi,
                              "e": mpmath.e, "__builtins__": {}})
    return {"value": number(value), "dims": dims_text((0,) * 8), "by": "mpmath",
            "expression": expression}


def ref_complex(expression):
    """A complex value from mpmath, its parts to 30 digits; a part below
    1e-60 is mpmath's rounding of an exact 0 (e^(iπ) + 1)."""
    value = mpmath.mpc(eval(expression, {"mp": mpmath, "mpf": mpmath.mpf, "mpc": mpmath.mpc,
                                         "I": mpmath.mpc(0, 1), "pi": mpmath.pi,
                                         "__builtins__": {}}))
    value = mpmath.chop(value, tol=mpmath.mpf("1e-60"))
    return {"complex": [number(value.real), number(value.imag)], "by": "mpmath",
            "expression": expression}


def error(note=None):
    out = {"error": True}
    if note:
        out["note"] = note
    return out


# ---------------------------------------------------------------- cases
CASES = []


def case(id, group, source, reference=None, **more):
    item = {"id": id, "group": group}
    if isinstance(source, list):
        item["regions"] = source
    else:
        item["source"] = source
    if reference is not None:
        item["reference"] = reference
    item.update(more)
    CASES.append(item)


def arithmetic():
    g = "arithmetic"
    for i, (source, mp) in enumerate([
        ("200/3", "mpf(200)/3"), ("1/3", "mpf(1)/3"), ("1/7", "mpf(1)/7"),
        ("0.1 + 0.2", "mpf('0.3')"), ("200/3 - 66", "mpf(2)/3"),
        ("sqrt(8)", "mp.sqrt(8)"), ("2^0.5", "mp.sqrt(2)"), ("2^64", "mpf(2)**64"),
        ("3^40", "mpf(3)**40"), ("10^400", "mpf(10)**400"),
        ("factorial(100)", "mp.factorial(100)"), ("exp(1000)", "mp.exp(1000)"),
        ("exp(2)", "mp.exp(2)"), ("ln(8)/ln(2)", "mpf(3)"),
        ("cos(pi/6)", "mp.sqrt(3)/2"), ("sqrt(2)^2 - 2", "mpf(0)"),
        ("cos(pi/2)", "mpf(0)"), ("(1 + 1e-20) - 1", "mpf('1e-20')"),
        ("mod(-7, 3)", "mpf(2)"), ("rem(-7, 3)", "mpf(-1)"),
        ("2^-3", "mpf(1)/8"), ("-2^2", "mpf(-4)"), ("(-8)^(1/3)", None),
        ("e^(i*pi)", "mpf(-1)"),
    ]):
        case("arithmetic/%02d" % i, g, source + " =",
             ref_number(mp) if mp else None)
    case("arithmetic/sqrt-negative", g, "sqrt(-4) =", {"equivalent": "2*I", "vars": []})
    case("arithmetic/complex-product", g, "(2 + 3i)*(1 - i) =",
         {"equivalent": "5 + I", "vars": []})
    for name, source, mp in [
        ("double-factorial-5", "5!!", "mpf(15)"),
        ("double-factorial-6", "6!!", "mpf(48)"),
        ("double-factorial-0", "0!!", "mpf(1)"),
        ("factorial-of-factorial", "(5!)!", "mp.factorial(120)"),
    ]:
        case("arithmetic/" + name, g, source + " =", ref_number(mp))
    case("arithmetic/divide-by-zero", g, "1/0 =", error())


def functions():
    g = "functions"
    for i, (source, mp) in enumerate([
        ("gamma(0.5)", "mp.gamma(mpf('0.5'))"), ("erf(3)", "mp.erf(3)"),
        ("sin(1e22)", "mp.sin(mpf('1e22'))"), ("asin(0.5)", "mp.asin(mpf('0.5'))"),
        ("atan2(1, 2)", "mp.atan2(1, 2)"), ("sinh(1)", "mp.sinh(1)"),
        ("acosh(2)", "mp.acosh(2)"), ("log10(2)", "mp.log10(2)"),
        ("log(10, 3)", "mp.log(10, 3)"), ("cbrt(2)", "mp.cbrt(2)"),
        ("root(10, 5)", "mp.root(10, 5)"), ("hypot(1e200, 1e200)", "mp.sqrt(2)*mpf('1e200')"),
        ("floor(-2.5)", "mpf(-3)"), ("ceil(-2.5)", "mpf(-2)"), ("trunc(-2.5)", "mpf(-2)"),
        ("frac(-2.25)", None), ("binomial(50, 25)", "mp.binomial(50, 25)"),
        ("gcd(462, 1071)", "mpf(21)"), ("lcm(4, 6, 10)", "mpf(60)"),
        ("tan(1.5)", "mp.tan(mpf('1.5'))"), ("sec(1)", "mp.sec(1)"),
        ("mean([1, 2, 3, 10])", "mpf(4)"), ("stdev([2, 4, 4, 4, 5, 5, 7, 9])", None),
        ("det([2, 1; 1, 3])", "mpf(5)"), ("norm([1, 2, 2])", "mpf(3)"),
        ("dot([1, 2, 3], [4, 5, 6])", "mpf(32)"),
    ]):
        case("functions/%02d" % i, g, source + " =", ref_number(mp) if mp else None)


def precision():
    """The cancellation cases of the plan's §2.4 and annex E."""
    g = "precision"
    rows = [
        ("(1 + 0.05/31536000)^31536000", "(1 + mpf('0.05')/31536000)**31536000"),
        ("1 - cos(0.001)", "1 - mp.cos(mpf('0.001'))"),
        ("1 - cos(0.000001)", "1 - mp.cos(mpf('0.000001'))"),
        ("exp(1e-6/0.025852) - 1", "mp.exp(mpf('1e-6')/mpf('0.025852')) - 1"),
        ("exp(6.62607015e-34*299792458/(1.380649e-23*300)) - 1",
         "mp.exp(mpf('6.62607015e-34')*299792458/(mpf('1.380649e-23')*300)) - 1"),
        ("1/sqrt(1 - 30^2/299792458^2) - 1",
         "1/mp.sqrt(1 - mpf(30)**2/mpf(299792458)**2) - 1"),
        ("1/sqrt(1 - 3000000^2/299792458^2) - 1",
         "1/mp.sqrt(1 - mpf(3000000)**2/mpf(299792458)**2) - 1"),
        ("6371000 - sqrt(6371000^2 - 100^2)", "6371000 - mp.sqrt(mpf(6371000)**2 - 100**2)"),
        ("3.986004418e14*(1/6371000 - 1/6371001)",
         "mpf('3.986004418e14')*(mpf(1)/6371000 - mpf(1)/6371001)"),
        ("2.5*(1 + 0.000012*0.1) - 2.5", "mpf('2.5')*(1 + mpf('0.000012')*mpf('0.1')) - mpf('2.5')"),
        ("ln(101325) - ln(101320)", "mp.log(101325) - mp.log(101320)"),
        ("sinh(0.0001) - 0.0001", "mp.sinh(mpf('0.0001')) - mpf('0.0001')"),
        ("1 - cos(1e-30)", "1 - mp.cos(mpf('1e-30'))"),
        ("(1 + 1e-12)^1e12 - e", "(1 + mpf('1e-12'))**mpf('1e12') - mp.e"),
    ]
    for i, (source, mp) in enumerate(rows):
        case("precision/%02d" % i, g, source + " =", ref_number(mp))
    for i, (source, mp) in enumerate(rows[:6]):
        case("precision/15-%02d" % i, g, source + " =", ref_number(mp), precision=15)


def units():
    g = "units"
    for i, source in enumerate([
        "3 min", "3 mL", "3 L", "3 ft", "3 yd", "3 mi", "3 kPa", "3 kN", "3 bar",
        "3 atm", "3 psi", "3 lbf", "3 cal", "3 eV", "3 hp", "3 Hz", "3 kHz",
        "3 rpm", "3 °", "3 km/h", "3 mph", "3 knot", "3 lb", "3 oz", "3 t", "3 g",
        "3 ha", "3 acre", "3 gal", "3 °C", "3 °F", "3 K",
        "2 m + 1 ft", "3 kg * 9.8 m/s^2", "(3 m/s)^2", "1 km / 1 h", "5 N * 2 m",
        "10 m / 2 s", "1/(9.81 m/s^2)", "sqrt(4 m^2)", "1 V * 1 A", "1 Ω * 1 A",
        "1 C / 1 s", "1 Wb / 1 m^2", "1 F * 1 V", "1 H * 1 A", "1 J / 1 s",
        "1 N / 1 m^2", "1 kg * 1 m^2 / 1 s^2", "1 m * 1 kg", "2 m / 4 m",
        "2 kHz * 3 ms", "1500 W * 2 h", "9.81 m/s^2 * 70 kg", "5 m/s * 3 s",
        "0.5 * 2 kg * (3 m/s)^2", "1 mm * 1 mm", "1 kg/m^3", "2 mol/s",
    ]):
        case("units/%02d" % i, g, source + " =", ref_quantity(source))
    conversions = [
        ("20 °C", "K"), ("68 °F", "°C"), ("300 K", "°C"), ("37 °C", "°F"),
        ("0 K", "°C"), ("1 atm", "kPa"), ("1 bar", "psi"), ("60 mph", "km/h"),
        ("1 cal", "J"), ("1 eV", "J"), ("90 °", "rad"), ("1 rad", "°"),
        ("1 L", "m^3"), ("1 ha", "m^2"), ("100 km/h", "m/s"), ("1 kN", "N"),
        ("1 h", "s"), ("1 lbf", "N"), ("1 hp", "W"), ("1 knot", "m/s"),
        ("1 gal", "L"), ("1 acre", "m^2"), ("12 in", "ft"), ("1 mi", "km"),
        ("1 lb", "kg"), ("1 oz", "g"), ("1 d", "h"), ("1 m^3", "L"),
        ("1 mL", "cm^3"), ("1 GPa", "MPa"), ("1 km^2", "m^2"), ("1 m/s", "km/h"),
        ("1500 W * 2 h", "kJ"), ("(3 m/s)^2", "J/kg"), ("1 N * 1 m", "J"),
        ("1 kWh", "J"), ("1 BTU", "J"), ("1 rpm", "rad/s"),
    ]
    for i, (source, target) in enumerate(conversions):
        case("conversions/%02d" % i, "conversions", source + " to " + target + " =",
             ref_quantity(source, target))
    case("conversions/dimension", "conversions", "2 m to s =",
         error("a conversion between dimensions is an error (decision 24); "
               "Qalculate answers 2 m"))
    case("units/kg-plus-s", "errors", "2 kg + 3 s =", error())
    case("units/m-plus-number", "errors", "2 m + 3 =", error())
    case("units/divide-by-zero", "errors", "1 m / 0 s =", error())
    case("units/celsius-sum", "errors", "20 °C + 5 °C =",
         error("two temperatures in °C do not add (decision 25); Qalculate answers 25 °C"))
    case("units/celsius-product", "errors", "2 * 20 °C =",
         error("a temperature in °C is not multiplied (decision 25); Qalculate answers 40 °C"))
    case("units/celsius-difference", g, "20 °C - 10 °C =",
         {"value": "10", "dims": dims_text(d("Θ")), "by": "definition",
          "note": "a difference of temperatures is 10 K (decision 25)"})
    case("units/celsius-plus-kelvin", g, "20 °C + 5 K =", ref_quantity("25 °C"))


def symbolic():
    g = "symbolic"
    rows = [
        ("factor(x^2 - 5x + 6)", {"equivalent": "(x-2)*(x-3)", "vars": ["x"]}),
        ("factor(x^4 - 1)", {"equivalent": "x**4 - 1", "vars": ["x"]}),
        ("expand((x + 1)^3)", {"equivalent": "(x+1)**3", "vars": ["x"]}),
        ("diff(x^3*sin(x), x)", {"equivalent": "3*x**2*sin(x) + x**3*cos(x)", "vars": ["x"]}),
        ("diff(x^3, x, 2, 1)", ref_number("mpf(6)")),
        ("integrate(x*sin(x), x)", {"antiderivative": "x*sin(x)", "var": "x"}),
        ("integrate(1/x, x)", {"antiderivative": "1/x", "var": "x"}),
        ("integrate(x^3*tan(x)^4, x)", {"antiderivative": "x**3*tan(x)**4", "var": "x",
                                        "note": "no closed form (polylogarithms); Giac's answer "
                                                "was wrong (giac-flow-bench KI-001), fixed upstream"}),
        ("integrate(x^2, 0, 1, x)", ref_number("mpf(1)/3")),
        ("integrate(exp(-x^2), 0, 1, x)", ref_number("mp.quad(lambda x: mp.exp(-x**2), [0, 1])")),
        ("integrate(sqrt(1 - x^2), -1, 1, x)", ref_number("mp.pi/2")),
        ("limit(sin(x)/x, 0, x)", ref_number("mpf(1)")),
        ("limit((1 + 1/n)^n, infinity, n)", ref_number("mp.e")),
        ("sum(1/k^2, 1, infinity, k)", ref_number("mp.pi**2/6")),
        ("sum(k, 1, 100, k)", ref_number("mpf(5050)")),
        ("product(k, 1, 10, k)", ref_number("mp.factorial(10)")),
        ("taylor(exp(x), x, 0, 4)", {"equivalent": "1 + x + x**2/2 + x**3/6 + x**4/24", "vars": ["x"]}),
        ("solve(x^2 = 4, x)", {"values": ["-2", "2"]}),
        ("solve(x^3 - 6x^2 + 11x - 6 = 0, x)", {"values": ["1", "2", "3"]}),
        ("dsolve(diff(y, x) = 2x, 4, 1)", {"equivalent": "x**2 + 3", "vars": ["x"]}),
    ]
    for i, (source, reference) in enumerate(rows):
        case("symbolic/%02d" % i, g, source + " =", reference)
    # roots as a set, real or complex (a complex root is checked by
    # substitution in the engine; the reference is SymPy's own numbers)
    for name, source, roots in [
        ("solve-real-pair", "solve(x^2 - 4 = 0, x)", ["-2", "2"]),
        ("solve-complex-pair", "solve(x^2 + 1 = 0, x)", ["i", "-i"]),
        ("solve-complex-cubic", "solve(x^3 + 1 = 0, x)",
         ["-1", "(1 + i*sqrt(3))/2", "(1 - i*sqrt(3))/2"]),
    ]:
        case("symbolic/" + name, g, source + " =", {"roots": roots})
    # answers in special functions, which GiAC names otherwise (Zeta, Psi)
    for id, source, reference in [
        ("zeta-sum", "sum(1/k^3, 1, infinity, k)", "mp.zeta(3)"),
        ("si-integral", "integrate(sin(t)/t, 0, 2, t)", "mp.si(2)"),
        ("ei-integral", "integrate(e^t/t, 1, 2, t)", "mp.ei(2) - mp.ei(1)"),
        ("li-integral", "integrate(1/ln(t), 2, 10, t)", "mp.li(10) - mp.li(2)"),
    ]:
        case("symbolic/" + id, g, source + " =", ref_number(reference))


def quadrature():
    """Definite integrals with no closed form: GiAC has none, and the
    paper's quadrature (NumericQuadrature) gives every digit it shows."""
    g = "quadrature"
    for id, source, reference in [
        ("x-tan", "integrate(x*tan(x), 0, 1, x)", "mp.quad(lambda x: x*mp.tan(x), [0, 1])"),
        ("x3-tan4", "integrate(x^3*tan(x)^4, 0, 1, x)", "mp.quad(lambda x: x**3*mp.tan(x)**4, [0, 1])"),
        ("gauss-cos", "integrate(e^(-x^2)*cos(x^3), 0, 2, x)",
         "mp.quad(lambda x: mp.exp(-x**2)*mp.cos(x**3), [0, 2])"),
        ("elliptic", "integrate(sqrt(1 + x^3), 0, 2, x)", "mp.quad(lambda x: mp.sqrt(1 + x**3), [0, 2])"),
        ("sin-atan", "integrate(sin(x^2)*atan(x), 0, 3, x)",
         "mp.quad(lambda x: mp.sin(x**2)*mp.atan(x), [0, 3])"),
        ("reversed", "integrate(x*tan(x), 1, 0, x)", "-mp.quad(lambda x: x*mp.tan(x), [0, 1])"),
        ("in-a-formula", "2*integrate(x^2*tan(x), 0, 1, x) + 1",
         "2*mp.quad(lambda x: x**2*mp.tan(x), [0, 1]) + 1"),
    ]:
        case("quadrature/" + id, g, source + " =", ref_number(reference))
    case("quadrature/pole", g, "integrate(x*tan(x), 0, 2, x) =", error("a pole at π/2"))


def extended_units():
    """UnitCatalog's units past the first table (decision 2): Numeric's
    answer against each unit's definition by law or convention."""
    g = "units-extended"
    for i, source in enumerate([
        "3 Torr", "3 mmHg", "3 inHg", "3 ksi", "1 au", "1 ly", "1 pc", "1 Mpc",
        "3 therm", "3 PS", "3 kgf", "3 kip", "3 slug", "3 ozt", "3 gr", "3 ct",
        "3 kDa", "3 yr", "3 wk", "3 bbl", "3 cup", "3 mCi", "3 mGy", "2 Gy * 3 kg",
        "3 Oe", "3 gauss", "3 cP", "3 cSt", "3 mAh", "3 gon", "3 arcsec", "3 kat",
    ]):
        case("units-extended/%02d" % i, g, source + " =", ref_quantity(source))
    for i, (source, target) in enumerate([
        ("760 Torr", "atm"), ("1 ly", "au"), ("1 slug", "lb"), ("1 bbl", "gal"),
        ("1 therm", "BTU"), ("1 PS", "hp"), ("1 Ci", "Bq"), ("100 gon", "°"),
    ]):
        case("units-extended/to-%02d" % i, g, source + " to " + target + " =",
             ref_quantity(source, target))


def calculus_units():
    """A unit in a definite integral's or a limit's limits: the change of
    variable x = s U leaves U a constant factor (decision 7)."""
    g = "calculus-units"
    for name, source, reference in [
        ("integral-length", "integrate(x, 0 m, 2 m, x)", ref_quantity("2 m^2")),
        ("work", "integrate(5 N, 0 m, 2 m, x)", ref_quantity("10 J")),
        ("cube", "integrate(x^2, 0, 2 m, x)", ref_quantity("8 m^3 / 3")),
        ("velocity", "integrate(3 m/s^2 * t, 0 s, 4 s, t)", ref_quantity("24 m")),
        ("logarithm", "integrate(1/x, 1 m, 2 m, x)", ref_number("mp.log(2)")),
        ("kilometres", "integrate(1, 0 km, 1 km, x)", ref_quantity("1000 m")),
        ("sum-unit", "sum(n, 1, 4, n) * 1 m", ref_quantity("10 m")),
    ]:
        case("calculus-units/" + name, g, source + " =", reference)
    case("calculus-units/spring", g, ["k := 200 N/m", "integrate(k*x, 0 m, 0.1 m, x) ="],
         ref_quantity("1 J"))
    case("calculus-units/mixed", g, "integrate(x, 0 m, 2 s, x) =", error("two dimensions"))
    case("calculus-units/temperature", g, "integrate(x, 0 °C, 2 °C, x) =",
         error("decision 25"))


def vectors():
    """The vector calculus, each component against SymPy's own: a defined
    x and y stay grad's variables (Qalculate answered [6x  4])."""
    g = "vector"
    xyz = ["x", "y", "z"]
    for name, source, reference in [
        ("grad", "grad(x^2*y, [x, y])", {"components": ["2*x*y", "x**2"], "vars": xyz}),
        ("div", "div([x*y, y^2, z], [x, y, z])", {"equivalent": "3*y + 1", "vars": xyz}),
        ("curl", "curl([y, -x, 0], [x, y, z])", {"components": ["0", "0", "-2"], "vars": xyz}),
        ("curl-plane", "curl([-y, x], [x, y])", ref_number("mpf(2)")),
        ("laplacian", "laplacian(x^2*y + y^3, [x, y])", {"equivalent": "2*y + 6*y", "vars": xyz}),
        ("hessian", "hessian(x^2*y, [x, y])", {"components": [["2*y", "2*x"], ["2*x", "0"]], "vars": xyz}),
        ("jacobian", "jacobian([x*y, x + y], [x, y])", {"components": [["y", "x"], ["1", "1"]], "vars": xyz}),
        ("diff-vector", "diff([cos(t), sin(t), t^2], t)",
         {"components": ["-sin(t)", "cos(t)", "2*t"], "vars": ["t"]}),
        ("integrate-vector", "integrate([1, t], 0, 1, t)", {"components": ["1", "1/2"]}),
        ("norm-grad", "norm(grad(x^2 + y^2, [x, y]))", {"equivalent": "2*sqrt(x**2 + y**2)", "vars": xyz}),
        ("arc-length", "integrate(norm(diff([cos(t), sin(t), t], t)), 0, 2*pi, t)",
         ref_number("2*mp.sqrt(2)*mp.pi")),
    ]:
        case("vector/" + name, g, source + " =", reference)
    case("vector/grad-defined", g, ["x := 2", "y := 3", "grad(x^2*y, [x, y]) ="],
         {"components": ["2*x*y", "x**2"], "vars": xyz})


def definitions():
    g = "definitions"
    case("definitions/function", g, ["f(x) := x^2 + 1", "f(3) ="], ref_number("mpf(10)"))
    case("definitions/force", g, ["mass := 2 kg", "accel := 3 m/s^2",
                                  "force := mass*accel", "force ="], ref_quantity("6 N"))
    case("definitions/area", g, ["r := 5 cm", "A := pi*r^2", "A ="],
         {"value": number(mpmath.pi * mpmath.mpf("0.05") ** 2), "dims": dims_text(d("L^2")),
          "by": "definition"})
    case("definitions/trip", g, ["v := 72 km/h", "t := 30 min", "dist := v*t", "dist to km ="],
         ref_quantity("36000 m", "km"))
    case("definitions/derivative", g, ["g(x) := diff(x^3, x)", "g(2) ="], ref_number("mpf(12)"))
    case("definitions/gravity", g, ["w := 70 kg * ℊ", "w ="], ref_quantity("70 kg * 9.80665 m/s^2"))


def formats():
    g = "format"
    for precision in (4, 10, 15):
        for i, (source, reference) in enumerate([
            ("pi", ref_number("mp.pi")), ("200/3", ref_number("mpf(200)/3")),
            ("12345.6789 m", ref_quantity("12345.6789 m")),
            ("1.234e-4 m/s", ref_quantity("0.0001234 m/s")),
            ("2^70", ref_number("mpf(2)**70")),
        ]):
            case("format/p%d-%d" % (precision, i), g, source + " =", reference, precision=precision)
    for i, (mode, places) in enumerate([("scientific", 3), ("engineering", 3),
                                        ("decimal", 2), ("general", 3)]):
        for j, (source, reference) in enumerate([
            ("123456.789 N", ref_quantity("123456.789 N")),
            ("0.000123456 m", ref_quantity("0.000123456 m")),
            ("1/3", ref_number("mpf(1)/3")),
        ]):
            case("format/%s-%d" % (mode, j), g, source + " =", reference,
                 format={"mode": mode, "places": places})


def complexes():
    """Complex numbers (decision 5): principal branches, as Mathcad's,
    Qalculate's and mpmath's, and the cancellation a double loses."""
    g = "complex"
    for name, source, mp in [
        ("sqrt", "sqrt(-4)", "mp.sqrt(-4)"), ("ln", "ln(-1)", "mp.log(-1)"),
        ("cube-root", "(-8)^(1/3)", "mp.power(-8, mpf(1)/3)"),
        ("real-root", "root(-8, 3)", "mpf(-2)"), ("even-root", "root(-4, 2)", "mp.sqrt(-4)"),
        ("asin", "asin(2)", "mp.asin(2)"), ("acos", "acos(2)", "mp.acos(2)"),
        ("atan", "atan(2i)", "mp.atan(2*I)"), ("half", "(-1)^0.5", "mp.sqrt(-1)"),
        ("product", "(1+2i)*(3-i)", "(1+2*I)*(3-I)"), ("quotient", "1/(3+4i)", "1/(3+4*I)"),
        ("abs", "abs(3+4i)", "mpf(5)"), ("arg", "arg(-1)", "mp.pi"),
        ("i-to-i", "i^i", "mp.power(I, I)"), ("euler", "e^(i*pi/3)", "mp.exp(I*mp.pi/3)"),
        ("sin", "sin(1+i)", "mp.sin(1+I)"), ("euler-zero", "e^(i*pi) + 1", "mp.exp(I*mp.pi) + 1"),
        ("cosh-tiny", "cos(1e-8*i) - 1", "mp.cos(mpf('1e-8')*I) - 1"),
        ("square-tiny", "(1 + 1e-10*i)^2 - 1", "(1 + mpf('1e-10')*I)**2 - 1"),
        ("root-squared", "sqrt(-2)^2 + 2", "mp.sqrt(-2)**2 + 2"),
        ("power", "(2+3i)^10", "(2+3*I)**10"), ("ln-tiny", "ln(-1e-300)", "mp.log(mpf('-1e-300'))"),
        ("unit-ratio", "(1+i)/(1-i)", "(1+I)/(1-I)"),
        ("root-scaled", "sqrt(-1e-20) * 1e10", "mp.sqrt(mpf('-1e-20'))*mpf('1e10')"),
        ("exp-large", "exp(1000i)", "mp.exp(1000*I)"),
        ("cube-root-of-minus-one", "(-1)^(1/3)", "mp.power(-1, mpf(1)/3)"),
    ]:
        case("complex/" + name, g, source + " =", ref_complex(mp))


def special():
    """The special functions (decision 6): Numeric's own, every digit right,
    in the places a double or a series loses them."""
    g = "special"
    for name, source, mp in [
        ("gamma-half", "gamma(0.5)", "mp.gamma(mpf('0.5'))"),
        ("gamma-negative", "gamma(-1.5)", "mp.gamma(mpf('-1.5'))"),
        ("gamma-near-pole", "gamma(-0.001)", "mp.gamma(mpf('-0.001'))"),
        ("gamma-tiny", "gamma(1e-10)", "mp.gamma(mpf('1e-10'))"),
        ("gamma-past-double", "gamma(171.5)", "mp.gamma(mpf('171.5'))"),
        ("gamma-large", "gamma(1000.25)", "mp.gamma(mpf('1000.25'))"),
        ("gamma-third", "gamma(1/3)", "mp.gamma(mpf(1)/3)"),
        ("gamma-whole", "gamma(20)", "mp.gamma(20)"),
        ("beta", "beta(2.5, 3.5)", "mp.beta(mpf('2.5'), mpf('3.5'))"),
        ("erf-half", "erf(0.5)", "mp.erf(mpf('0.5'))"),
        ("erf-negative", "erf(-2)", "mp.erf(-2)"),
        ("erf-tiny", "erf(1e-8)", "mp.erf(mpf('1e-8'))"),
        ("erf-near-one", "1 - erf(4)", "1 - mp.erf(4)"),
        ("erfc", "erfc(5)", "mp.erfc(5)"),
        ("erfc-far", "erfc(10)", "mp.erfc(10)"),
        ("lambertw", "lambertw(1)", "mp.lambertw(1).real"),
        ("lambertw-negative", "lambertw(-0.2)", "mp.lambertw(mpf('-0.2')).real"),
        ("lambertw-branch", "lambertw(-0.2, -1)", "mp.lambertw(mpf('-0.2'), -1).real"),
        ("lambertw-large", "lambertw(1e10)", "mp.lambertw(mpf('1e10')).real"),
        ("zeta-two", "zeta(2)", "mp.zeta(2)"),
        ("zeta-half", "zeta(0.5)", "mp.zeta(mpf('0.5'))"),
        ("zeta-near-pole", "zeta(1.001)", "mp.zeta(mpf('1.001'))"),
        ("zeta-negative", "zeta(-7.5)", "mp.zeta(mpf('-7.5'))"),
        ("besselj", "besselj(1, 2.5)", "mp.besselj(1, mpf('2.5'))"),
        ("besselj-far", "besselj(0, 100)", "mp.besselj(0, 100)"),
        ("besselj-tiny", "besselj(5, 0.01)", "mp.besselj(5, mpf('0.01'))"),
    ]:
        case("special/" + name, g, source + " =", ref_number(mp))
    case("special/gamma-pole", g, "gamma(-3) =", error("a pole"))
    case("special/zeta-pole", g, "zeta(1) =", error("a pole"))
    case("special/lambertw-below", g, "lambertw(-0.5) =",
         ref_complex("mp.lambertw(mpf('-0.5'))"))


# ---------------------------------------------------------------- statistics
# The distributions as mpmath writes them, not as the paper's Worked layer
# does: the regularized incomplete beta and gamma functions, and quantiles
# found by mpmath's own root finder on those.
def t_cdf(x, nu):
    x, nu = mpmath.mpf(x), mpmath.mpf(nu)
    tail = mpmath.betainc(nu / 2, mpmath.mpf(1) / 2, 0, nu / (nu + x * x), regularized=True) / 2
    return 1 - tail if x >= 0 else tail


def t_sf(x, nu):
    """1 - t_cdf(x), without the cancellation."""
    return t_cdf(-mpmath.mpf(x), nu)


def t_pdf(x, nu):
    x, nu = mpmath.mpf(x), mpmath.mpf(nu)
    return (mpmath.gamma((nu + 1) / 2) / (mpmath.sqrt(nu * mpmath.pi) * mpmath.gamma(nu / 2))
            * (1 + x * x / nu) ** (-(nu + 1) / 2))


def chi_cdf(x, k):
    return mpmath.gammainc(mpmath.mpf(k) / 2, 0, mpmath.mpf(x) / 2, regularized=True)


def chi_sf(x, k):
    return mpmath.gammainc(mpmath.mpf(k) / 2, mpmath.mpf(x) / 2, mpmath.inf, regularized=True)


def chi_pdf(x, k):
    x, k = mpmath.mpf(x), mpmath.mpf(k)
    return x ** (k / 2 - 1) * mpmath.exp(-x / 2) / (2 ** (k / 2) * mpmath.gamma(k / 2))


def f_cdf(x, a, b):
    x, a, b = mpmath.mpf(x), mpmath.mpf(a), mpmath.mpf(b)
    return mpmath.betainc(a / 2, b / 2, 0, a * x / (a * x + b), regularized=True)


def f_sf(x, a, b):
    x, a, b = mpmath.mpf(x), mpmath.mpf(a), mpmath.mpf(b)
    return mpmath.betainc(a / 2, b / 2, a * x / (a * x + b), 1, regularized=True)


def f_pdf(x, a, b):
    x, a, b = mpmath.mpf(x), mpmath.mpf(a), mpmath.mpf(b)
    return (mpmath.sqrt((a * x) ** a * b ** b / (a * x + b) ** (a + b))
            / (x * mpmath.beta(a / 2, b / 2)))


def quantile(cdf, p, lo, hi):
    p = mpmath.mpf(p)
    return mpmath.findroot(lambda x: cdf(x) - p, (mpmath.mpf(lo), mpmath.mpf(hi)),
                           solver="anderson")


def binom_pmf(k, n, p):
    p = mpmath.mpf(p)
    return mpmath.binomial(n, k) * p ** k * (1 - p) ** (n - k)


def poisson_pmf(k, lam):
    lam = mpmath.mpf(lam)
    return mpmath.exp(-lam) * lam ** k / mpmath.factorial(k)


def mean(xs):
    return mpmath.fsum(xs) / len(xs)


def sample_var(xs):
    m = mean(xs)
    return mpmath.fsum((x - m) ** 2 for x in xs) / (len(xs) - 1)


def mp_list(text):
    return [mpmath.mpf(v) for v in text.split(",")]


def ref_value(value):
    return {"value": number(value), "dims": dims_text((0,) * 8), "by": "mpmath"}


def ref_components(values):
    return {"components": [number(v) for v in values], "by": "mpmath"}


def statistics():
    """The worked layer's distributions and tests: every shown digit right,
    in the middle and in a tail, where 1 - F loses them in doubles."""
    g = "statistics"
    for name, source, value in [
        ("normalpdf", "normalpdf(1.3, 2, 0.5)", mpmath.npdf(mpmath.mpf("1.3"), 2, mpmath.mpf("0.5"))),
        ("normalcdf", "normalcdf(1.5)", mpmath.ncdf(mpmath.mpf("1.5"))),
        ("normalcdf-tail", "normalcdf(-6)", mpmath.ncdf(-6)),
        ("normalquantile", "normalquantile(0.975)", quantile(mpmath.ncdf, "0.975", 1, 3)),
        ("normalquantile-shifted", "normalquantile(0.1, 10, 2)",
         quantile(lambda x: mpmath.ncdf(x, 10, 2), "0.1", 5, 10)),
        ("binomialpdf", "binomialpdf(7, 20, 0.35)", binom_pmf(7, 20, "0.35")),
        ("binomialcdf", "binomialcdf(7, 20, 0.35)",
         mpmath.fsum(binom_pmf(k, 20, "0.35") for k in range(8))),
        ("studenttpdf", "studenttpdf(1.7, 7)", t_pdf("1.7", 7)),
        ("studenttcdf", "studenttcdf(2, 5)", t_cdf(2, 5)),
        ("studenttcdf-negative", "studenttcdf(-1.3, 12)", t_cdf("-1.3", 12)),
        ("studenttcdf-tail", "studenttcdf(-8, 10)", t_cdf(-8, 10)),
        ("studenttquantile", "studenttquantile(0.975, 5)",
         quantile(lambda x: t_cdf(x, 5), "0.975", 1, 4)),
        ("studenttquantile-low", "studenttquantile(0.01, 30)",
         quantile(lambda x: t_cdf(x, 30), "0.01", -4, -1)),
        ("chisquarepdf", "chisquarepdf(3.2, 5)", chi_pdf("3.2", 5)),
        ("chisquarecdf", "chisquarecdf(3.2, 5)", chi_cdf("3.2", 5)),
        ("chisquarecdf-odd", "chisquarecdf(0.7, 1)", chi_cdf("0.7", 1)),
        ("chisquarequantile", "chisquarequantile(0.95, 4)",
         quantile(lambda x: chi_cdf(x, 4), "0.95", 5, 15)),
        ("poissonpdf", "poissonpdf(4, 2.5)", poisson_pmf(4, "2.5")),
        ("poissoncdf", "poissoncdf(4, 2.5)", mpmath.fsum(poisson_pmf(k, "2.5") for k in range(5))),
        ("fpdf", "fpdf(1.8, 3, 12)", f_pdf("1.8", 3, 12)),
        ("fcdf", "fcdf(1.8, 3, 12)", f_cdf("1.8", 3, 12)),
        ("fquantile", "fquantile(0.95, 4, 6)",
         quantile(lambda x: f_cdf(x, 4, 6), "0.95", 2, 8)),
    ]:
        case("statistics/" + name, g, source + " =", ref_value(value))
    for name, source, k in [
        ("binomialquantile", "binomialquantile(0.6, 20, 0.35)",
         next(k for k in range(21) if mpmath.fsum(binom_pmf(j, 20, "0.35") for j in range(k + 1))
              >= mpmath.mpf("0.6"))),
        ("poissonquantile", "poissonquantile(0.9, 2.5)",
         next(k for k in range(50) if mpmath.fsum(poisson_pmf(j, "2.5") for j in range(k + 1))
              >= mpmath.mpf("0.9"))),
    ]:
        case("statistics/" + name, g, source + " =", ref_value(mpmath.mpf(k)))

    # the tests, [statistic, p-value]
    data = "5.1, 4.9, 5.6, 5.8, 6.0, 5.3"
    xs = mp_list(data)
    t = (mean(xs) - 5) / mpmath.sqrt(sample_var(xs) / len(xs))
    case("statistics/ttest", g, "ttest([%s], 5) =" % data,
         ref_components([t, 2 * t_sf(abs(t), len(xs) - 1)]))
    case("statistics/ttest-inside", g, "2*ttest([%s], 5)[2] =" % data,
         ref_value(4 * t_sf(abs(t), len(xs) - 1)))
    case("statistics/ttest-greater", g, "ttest([%s], 5, greater) =" % data,
         ref_components([t, t_sf(t, len(xs) - 1)]))
    far = "10.2, 10.4, 10.1, 10.3, 10.2, 10.5, 10.3, 10.2"
    ys = mp_list(far)
    t = (mean(ys) - 9) / mpmath.sqrt(sample_var(ys) / len(ys))
    case("statistics/ttest-small-p", g, "ttest([%s], 9) =" % far,
         ref_components([t, 2 * t_sf(abs(t), len(ys) - 1)]))
    z = (mean(xs) - 5) / (mpmath.mpf("0.4") / mpmath.sqrt(len(xs)))
    case("statistics/ztest", g, "ztest([%s], 5, 0.4) =" % data,
         ref_components([z, 2 * mpmath.ncdf(-abs(z))]))
    a, b = mp_list("20.1, 19.8, 21.3, 20.7, 22.0"), mp_list("18.9, 19.5, 19.1, 20.2, 18.7, 19.4")
    va, vb = sample_var(a) / len(a), sample_var(b) / len(b)
    t = (mean(a) - mean(b)) / mpmath.sqrt(va + vb)
    df = (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
    case("statistics/ttest2", g,
         "ttest2([20.1, 19.8, 21.3, 20.7, 22.0], [18.9, 19.5, 19.1, 20.2, 18.7, 19.4]) =",
         ref_components([t, 2 * t_sf(abs(t), df)]))
    obs, exp = [18, 22, 29, 31], [25, 25, 25, 25]
    chi = mpmath.fsum(mpmath.mpf(o - e) ** 2 / e for o, e in zip(obs, exp))
    case("statistics/chi2test", g, "chi2test([18, 22, 29, 31], [25, 25, 25, 25]) =",
         ref_components([chi, chi_sf(chi, 3)]))
    groups = [mp_list("4.1, 5.0, 4.6, 4.8"), mp_list("5.9, 6.3, 5.5, 6.1"),
              mp_list("4.9, 5.4, 5.2, 5.6")]
    allv = [v for gr in groups for v in gr]
    grand = mean(allv)
    ssb = mpmath.fsum(len(gr) * (mean(gr) - grand) ** 2 for gr in groups)
    ssw = mpmath.fsum((v - mean(gr)) ** 2 for gr in groups for v in gr)
    d1, d2 = len(groups) - 1, len(allv) - len(groups)
    fstat = (ssb / d1) / (ssw / d2)
    case("statistics/anova1", g,
         "anova1([4.1, 5.0, 4.6, 4.8], [5.9, 6.3, 5.5, 6.1], [4.9, 5.4, 5.2, 5.6]) =",
         ref_components([fstat, f_sf(fstat, d1, d2)]))


def numerical():
    """The worked numerical methods, each rule computed here at 120 digits
    from its own textbook definition."""
    g = "numerical"
    f = lambda x: mpmath.sin(x)
    a, b, n = 0, mpmath.mpf(1), 4
    h = (b - a) / n
    trap = h * (f(a) / 2 + mpmath.fsum(f(a + i * h) for i in range(1, n)) + f(b) / 2)
    simp = h / 3 * (f(a) + f(b) + mpmath.fsum((4 if i % 2 else 2) * f(a + i * h)
                                               for i in range(1, n)))
    case("numerical/trapezoid", g, "trapezoid(sin(x), 0, 1, 4) =", ref_value(trap))
    case("numerical/simpson", g, "simpson(sin(x), 0, 1, 4) =", ref_value(simp))
    # Newton on x^3 - 2x - 5 from 2, five steps (Wallis's equation)
    x = mpmath.mpf(2)
    for _ in range(5):
        x = x - (x ** 3 - 2 * x - 5) / (3 * x ** 2 - 2)
    case("numerical/newton", g, "newton(x^3 - 2x - 5, 2, 5) =", ref_value(x))
    # y' = x + y, y(0) = 1, to x = 1 in 4 steps
    def rk4(fn, x0, y0, x1, steps):
        hh = (mpmath.mpf(x1) - x0) / steps
        xx, yy = mpmath.mpf(x0), mpmath.mpf(y0)
        for _ in range(steps):
            k1 = fn(xx, yy)
            k2 = fn(xx + hh / 2, yy + hh / 2 * k1)
            k3 = fn(xx + hh / 2, yy + hh / 2 * k2)
            k4 = fn(xx + hh, yy + hh * k3)
            yy += hh / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
            xx += hh
        return yy
    def euler(fn, x0, y0, x1, steps):
        hh = (mpmath.mpf(x1) - x0) / steps
        xx, yy = mpmath.mpf(x0), mpmath.mpf(y0)
        for _ in range(steps):
            yy += hh * fn(xx, yy)
            xx += hh
        return yy
    def heun(fn, x0, y0, x1, steps):
        hh = (mpmath.mpf(x1) - x0) / steps
        xx, yy = mpmath.mpf(x0), mpmath.mpf(y0)
        for _ in range(steps):
            k1 = fn(xx, yy)
            k2 = fn(xx + hh, yy + hh * k1)
            yy += hh / 2 * (k1 + k2)
            xx += hh
        return yy
    fn = lambda xx, yy: xx + yy
    case("numerical/rungekutta", g, "rungekutta(x + y, 0, 1, 1, 4) =", ref_value(rk4(fn, 0, 1, 1, 4)))
    case("numerical/euler", g, "euler(x + y, 0, 1, 1, 4) =", ref_value(euler(fn, 0, 1, 1, 4)))
    case("numerical/heun", g, "heun(x + y, 0, 1, 1, 4) =", ref_value(heun(fn, 0, 1, 1, 4)))


def indices():
    """v[i] and M[i, j], counted from 1; a vector written out gives one
    element even when the others have no value."""
    g = "index"
    v = ["v := [3, 5, 9]"]
    m = ["M := [1.5, 2; 3, 4.25]"]
    case("index/vector", g, v + ["v[2] ="], ref_value(mpmath.mpf(5)))
    case("index/expression", g, v + ["k := 1", "v[k + 2]^2 - v[1] ="], ref_value(mpmath.mpf(78)))
    case("index/matrix", g, m + ["M[2, 2] / M[1, 1] ="],
         ref_value(mpmath.mpf("4.25") / mpmath.mpf("1.5")))
    case("index/column", g, ["c := [1; 2; 3]", "c[3] ="], ref_value(mpmath.mpf(3)))
    case("index/quantity", g, ["w := [2 m, 3 m, 4 m]", "w[3] * 2 ="], ref_quantity("8 m"))
    case("index/function", g, v + ["f(i) := v[i]^2", "f(3) ="], ref_value(mpmath.mpf(81)))
    case("index/symbolic", g, ["a := [p, q, 7]", "a[3] * 2 ="], ref_value(mpmath.mpf(14)))
    case("index/outside", g, v + ["v[4] ="], error("index 4 is outside 1..3"))
    case("index/zero", g, v + ["v[0] ="], error("counted from 1"))
    case("index/fraction", g, v + ["v[1.5] ="], error("an index is a whole number"))
    case("index/matrix-one", g, m + ["M[1] ="], error("a matrix takes a row and a column"))
    case("index/no-vector", g, ["u[2] ="], error("u has no value"))


def ranges():
    """a..b and a, b..c as columns, a formula worked out per value, a
    row per value as a table; each value against mpmath's."""
    g = "range"
    col = lambda values: {"components": [[number(v)] for v in values], "by": "mpmath"}
    xs = [mpmath.mpf(k) / 4 for k in range(5)]
    case("range/step", g, "0, 0.25..1 =", col(xs))
    case("range/down", g, "5..1 =", col([5, 4, 3, 2, 1]))
    case("range/function", g, ["x := 0, 0.25..1", "f(t) := exp(-t) * sin(3 t)", "f(x) ="],
         col([mpmath.exp(-x) * mpmath.sin(3 * x) for x in xs]))
    case("range/definition", g, ["x := 0, 0.25..1", "y := x^2", "sqrt(y + 1) ="],
         col([mpmath.sqrt(x * x + 1) for x in xs]))
    case("range/table", g, ["x := 0, 0.5..1", "[x, x^3] ="],
         {"components": [[number(x), number(x ** 3)] for x in [0, mpmath.mpf("0.5"), 1]],
          "by": "mpmath"})
    case("range/two", g, ["i := 1..4", "j := 2, 4..8", "i * j ="], col([2, 8, 18, 32]))
    case("range/whole", g, ["x := 0, 0.25..1", "mean(x^2) + max(x) ="],
         ref_value(mpmath.fsum(x * x for x in xs) / len(xs) + max(xs)))
    case("range/power", g, "2^(0..10) =", col([2 ** k for k in range(11)]))
    case("range/tenths", g, "0, 0.1..0.5 =", col([mpmath.mpf(k) / 10 for k in range(6)]))
    case("range/zero-step", g, "0, 0..1 =", error("a range's step is 0"))
    case("range/away", g, "1, 0.5..3 =", error("the step goes away from the end"))
    case("range/lengths", g, ["i := 1..4", "j := 1..5", "i + j ="], error("two lengths"))


def recurrences():
    """A vector defined by its elements, in order: Euler's method by hand
    against the rule written out here, Fibonacci's numbers, a logistic
    map; each element against mpmath's."""
    g = "recurrence"
    col = lambda values: {"components": [[number(v)] for v in values], "by": "mpmath"}
    h = mpmath.mpf("0.1")
    ys, x = [mpmath.mpf(1)], mpmath.mpf(0)
    for k in range(10):
        ys.append(ys[-1] + h * (x - ys[-1] ** 2))
        x += h
    case("recurrence/euler", g, ["h := 0.1", "x := 0, h..1", "i := 1..10", "y[1] := 1",
                                 "y[i + 1] := y[i] + h*(x[i] - y[i]^2)", "y ="], col(ys))
    fib = [1, 1]
    while len(fib) < 20:
        fib.append(fib[-1] + fib[-2])
    case("recurrence/fibonacci", g, ["F[1] := 1", "F[2] := 1", "n := 3..20",
                                     "F[n] := F[n - 1] + F[n - 2]", "F[20] ="],
         ref_value(mpmath.mpf(fib[-1])))
    r, p = mpmath.mpf("3.7"), [mpmath.mpf("0.2")]
    for k in range(30):
        p.append(r * p[-1] * (1 - p[-1]))
    case("recurrence/logistic", g, ["p[1] := 0.2", "k := 1..30", "p[k + 1] := 3.7 p[k] (1 - p[k])",
                                    "p[31] ="], ref_value(p[-1]))
    case("recurrence/missing", g, ["z[2] := 5", "z ="], error("z[1] is not defined"))
    case("recurrence/early", g, ["w[1] := w[2]", "w[2] := 3", "w ="], error("w[2] used early"))


def build():
    CASES.clear()
    arithmetic()
    complexes()
    special()
    vectors()
    calculus_units()
    extended_units()
    functions()
    precision()
    units()
    symbolic()
    quadrature()
    definitions()
    formats()
    statistics()
    numerical()
    indices()
    ranges()
    recurrences()
    ids = [c["id"] for c in CASES]
    assert len(ids) == len(set(ids)), "duplicate ids"
    return {"format": "math-papper-parity/1",
            "about": "Cases with independent references; written by cases.py, "
                     "judged by judge.py. Do not edit by hand.",
            "cases": CASES}


def main():
    cross_check()
    text = json.dumps(build(), ensure_ascii=False, indent=1) + "\n"
    path = HERE / "cases.json"
    if "--check" in sys.argv:
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            print("cases.json is stale: run python3 tests/parity/cases.py")
            return 1
        print("cases.json: %d cases, current" % len(CASES))
        return 0
    path.write_text(text, encoding="utf-8")
    print("cases.json: %d cases" % len(CASES))
    return 0


if __name__ == "__main__":
    sys.exit(main())
