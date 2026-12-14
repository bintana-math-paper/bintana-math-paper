"use strict";

/*
 * Units without Qalculate: the unit expressions, conversions, the unit a
 * result is shown in (SI by default, engineering prefixes on request, CGS
 * and US), affine temperatures and the errors.  The conversions are the
 * ones Qalculate gave in the corpus taken before the module was written.
 */
class UnitsTest extends Test {

    near(actual, expected, what) {
        const ok = Math.abs(actual - expected) <=
                   1e-9 * Math.max(1, Math.abs(expected));
        this.Check(ok, (what || "") + ": " + actual + " != " + expected);
    }

    /* `value unit` as the paper would show it, in `options`. */
    shown(value, unit, options) {
        return Units.format(Units.quantity(value, unit), options);
    }

    same(result, value, unit, what) {
        this.near(result.value, value, what || unit);
        this.Eq(result.unit, unit, what || unit);
    }

    testSymbols() {
        for (const name of ["kg", "kN", "μm", "µF", "kWh", "mL", "hPa",
                            "min", "mol", "mi", "cd", "ha", "ms", "mph", "°C",
                            "Ω", "mrad", "GHz"])
            this.Check(Units.isUnit(name), name);
        for (const name of ["x", "Gal", "kmin", "kft", "°", "", "m2"])
            this.Check(!Units.isUnit(name) || name === "°", name);
        this.Check(Units.isUnit("°"), "the degree");
        /* a symbol of the table wins over a prefix */
        this.near(Units.unit("min").factor, 60, "min is a minute");
        this.near(Units.unit("cd").factor, 1, "cd is a candela, not a centi-day");
        this.near(Units.unit("ha").factor, 10000, "ha is a hectare");
        this.near(Units.unit("mi").factor, 1609.344, "mi is a mile");
    }

    testExpressions() {
        const accel = Units.unit("m/s^2");
        this.Eq(accel.dims.join(","), "1,0,-2,0,0,0,0,0");
        this.Eq(Units.unit("m/s²").dims.join(","), accel.dims.join(","), "superscripts");
        this.Eq(Units.unit("m⋅s⁻²").dims.join(","), accel.dims.join(","), "a negative superscript");
        this.near(Units.unit("km/h").factor, 1 / 3.6, "km/h");
        this.Eq(Units.unit("kg*m^2/s^2").dims.join(","), Units.unit("J").dims.join(","));
        this.Eq(Units.unit("N m").dims.join(","), Units.unit("J").dims.join(","), "a space multiplies");
        this.Eq(Units.unit("kg/(m*s^2)").dims.join(","), Units.unit("Pa").dims.join(","));
        this.Eq(Units.unit("1/s").dims.join(","), Units.unit("Hz").dims.join(","));
        this.Eq(Units.unit("m^(1/2)").dims[0], 0.5, "a rational exponent");
        this.Eq(this.Throws(() => Units.unit("furlong")).kind, "unknown");
        this.Eq(this.Throws(() => Units.unit("m^")).kind, "syntax");
        this.Eq(this.Throws(() => Units.unit("m)")).kind, "syntax");
        this.Eq(this.Throws(() => Units.unit("")).kind, "syntax");
    }

    /* every unit of the Insert > Unit catalog reads, and its quantity name
     * is the catalog's */
    /* UnitCatalog is every unit: each listed one reads, the quantities that
     * measure one thing have one set of dimensions, and no symbol of one
     * letter is taken beyond the SI's and h, d, t (2 b is 2 times b). */
    testCatalog() {
        const dims = new Map();
        for (const entry of Catalog.units) {
            const unit = Units.unit(entry.symbol);
            this.Check(entry.quantity !== "" && entry.name !== "", entry.symbol);
            if (["Length", "Mass", "Time", "Force", "Pressure", "Energy", "Power", "Area",
                 "Volume", "Speed", "Acceleration", "Density", "Flow", "Temperature", "Viscosity"]
                .indexOf(entry.quantity) < 0)
                continue;
            const key = unit.dims.slice(0, 7).join(",");
            if (!dims.has(entry.quantity))
                dims.set(entry.quantity, key);
            else if (entry.quantity !== "Viscosity")
                this.Eq(key, dims.get(entry.quantity), entry.symbol + " is " + entry.quantity);
        }
        const letters = Dictionary.Keys(Units.table())
            .filter((s) => new Regex(/^[A-Za-z]$/).IsMatch(s)).sort();
        this.Eq(letters.join(" "), "A C F H J K L N S T V W d g h m s t");
        this.Check(Catalog.units.length > 140, Catalog.units.length + " units listed");
    }

    /* The extended units, each against its definition by law or convention
     * (NIST SP 811, IAU 2012, CODATA 2018). */
    testExtended() {
        const si = (text) => {
            const u = Units.unit(text);
            return Units.number(u.exact);
        };
        const cases = [["Torr", 101325 / 760], ["mmHg", 133.322387415], ["inHg", 3386.388640341],
                       ["au", 149597870700], ["ly", 9460730472580800], ["pc", 3.0856775814913673e16],
                       ["Å", 1e-10], ["therm", 105505585.262], ["PS", 735.49875], ["kgf", 9.80665],
                       ["kip", 4448.2216152605], ["slug", 14.593902937206365], ["ozt", 0.0311034768],
                       ["gr", 6.479891e-5], ["ct", 2e-4], ["Da", 1.6605390666e-27], ["yr", 31557600],
                       ["wk", 604800], ["bbl", 0.158987294928], ["cup", 2.365882365e-4],
                       ["tsp", 4.92892159375e-6], ["Ci", 3.7e10], ["Oe", 79.57747154594767],
                       ["gauss", 1e-4], ["cP", 1e-3], ["cSt", 1e-6], ["mAh", 3.6], ["gon", Math.PI / 200],
                       ["arcsec", Math.PI / 648000], ["kWh", 3.6e6], ["ksi", 6894757.293168361]];
        for (const [symbol, value] of cases)
            this.Check(Math.abs(si(symbol) - value) <= 1e-12 * Math.abs(value),
                       symbol + ": " + si(symbol) + ", want " + value);
        this.Eq(Units.dimsText(Units.unit("Gy").dims), Units.dimsText(Units.unit("J/kg").dims));
    }

    testConversions() {
        const to = (value, unit, target) =>
            Units.convert(Units.quantity(value, unit), target);
        this.same(to(20, "°C", "K"), 293.15, "K");
        this.same(to(68, "°F", "°C"), 20, "°C");
        this.same(to(300, "K", "°C"), 26.85, "°C");
        this.same(to(37, "°C", "°F"), 98.6, "°F");
        this.same(to(0, "K", "°C"), -273.15, "°C");
        this.same(to(1, "atm", "kPa"), 101.325, "kPa");
        this.same(to(1, "bar", "psi"), 14.503773773, "psi", "bar to psi");
        this.same(to(60, "mph", "km/h"), 96.56064, "km/h");
        this.same(to(1, "cal", "J"), 4.184, "J");
        this.same(to(1, "eV", "J"), 1.602176634e-19, "J");
        this.same(to(90, "°", "rad"), Math.PI / 2, "rad");
        this.same(to(1, "rad", "°"), 180 / Math.PI, "°");
        this.same(to(1, "L", "m^3"), 0.001, "m^3");
        this.same(to(1, "ha", "m^2"), 10000, "m^2");
        this.same(to(100, "km/h", "m/s"), 100 / 3.6, "m/s");
        this.same(to(1, "kN", "N"), 1000, "N");
        this.same(to(1, "h", "s"), 3600, "s");
        this.same(to(1, "lbf", "N"), 4.4482216152605, "N");
        this.same(to(1, "hp", "W"), 745.69987158227022, "W");
        this.same(to(1, "knot", "m/s"), 1852 / 3600, "m/s");
        this.same(to(1, "gal", "L"), 3.785411784, "L");
        this.same(to(1, "acre", "m^2"), 4046.8564224, "m^2");
        this.same(to(12, "in", "ft"), 1, "ft");
        this.same(to(1, "mi", "km"), 1.609344, "km");
        this.same(to(1, "lb", "kg"), 0.45359237, "kg");
        this.same(to(1, "oz", "g"), 28.349523125, "g");
        this.same(to(1, "d", "h"), 24, "h");
        this.same(to(1, "m^3", "L"), 1000, "L");
        this.same(to(1, "mL", "cm^3"), 1, "cm^3");
        this.same(to(1, "GPa", "MPa"), 1000, "MPa");
        this.same(to(1, "km^2", "m^2"), 1e6, "m^2");
        this.same(to(1, "m/s", "km/h"), 3.6, "km/h");
        this.same(to(1, "kWh", "J"), 3.6e6, "J", "kWh, which Qalculate missed");
        const energy = Units.multiply(Units.quantity(1500, "W"), Units.quantity(2, "h"));
        this.same(Units.convert(energy, "kJ"), 10800, "kJ");
        const square = Units.power(Units.quantity(3, "m/s"), 2);
        this.same(Units.convert(square, "J/kg"), 9, "J/kg");
        /* an angle rate to a frequency counts turns, not radians */
        this.same(to(1, "rpm", "Hz"), 1 / 60, "Hz", "rpm to Hz");
        this.same(to(60, "rpm", "Hz"), 1, "Hz");
        this.same(to(1, "Hz", "rad/s"), 2 * Math.PI, "rad/s");
        this.same(to(1, "Hz", "rpm"), 60, "rpm");
        this.same(to(1, "rad/s", "Hz"), 1 / (2 * Math.PI), "Hz");
        this.same(to(1, "rev/s", "Hz"), 1, "Hz");
        /* a plain number to a pure angle is read in radians */
        this.same(Units.convert(Units.quantity(1, ""), "°"), 180 / Math.PI, "°",
                  "a plain number as radians");
        /* to base */
        this.same(to(1, "kPa", "base"), 1000, "kg/(m*s^2)");
        this.same(to(1, "N", "base"), 1, "kg*m/s^2");
        this.same(to(1, "Hz", "base"), 1, "1/s");
        this.same(to(1, "ft", "base"), 0.3048, "m");
        /* a conversion between dimensions is an error, not 2 m */
        this.Eq(this.Throws(() => to(2, "m", "s")).kind, "conversion");
    }

    /* rule A: the SI unit, named when one has the dimensions, no prefix */
    testShownInSI() {
        this.same(this.shown(3, "min"), 180, "s");
        this.same(this.shown(3, "mL"), 3e-6, "m^3");
        this.same(this.shown(3, "L"), 0.003, "m^3");
        this.same(this.shown(3, "ft"), 0.9144, "m");
        this.same(this.shown(3, "kPa"), 3000, "Pa");
        this.same(this.shown(3, "kN"), 3000, "N");
        this.same(this.shown(3, "bar"), 300000, "Pa");
        this.same(this.shown(3, "Hz"), 3, "Hz");
        this.same(this.shown(3, "kHz"), 3000, "Hz");
        this.same(this.shown(3, "rpm"), 0.1 * Math.PI, "rad/s");
        this.same(this.shown(3, "°"), Math.PI / 60, "rad");
        this.same(this.shown(3, "km/h"), 3 / 3.6, "m/s");
        this.same(this.shown(3, "kg"), 3, "kg");
        this.same(this.shown(3, "g"), 0.003, "kg");
        this.same(this.shown(20, "°C"), 293.15, "K", "a temperature in K");
        const q = (value, unit) => Units.quantity(value, unit);
        const shown = (quantity) => Units.format(quantity);
        this.same(shown(Units.multiply(q(3, "kg"), q(9.8, "m/s^2"))), 29.4, "N");
        this.same(shown(Units.multiply(q(5, "N"), q(2, "m"))), 10, "J");
        this.same(shown(Units.multiply(q(1, "V"), q(1, "A"))), 1, "W");
        this.same(shown(Units.multiply(q(1, "Ω"), q(1, "A"))), 1, "V");
        this.same(shown(Units.divide(q(1, "C"), q(1, "s"))), 1, "A");
        this.same(shown(Units.divide(q(1, "Wb"), q(1, "m^2"))), 1, "T");
        this.same(shown(Units.multiply(q(1, "F"), q(1, "V"))), 1, "C");
        this.same(shown(Units.multiply(q(1, "H"), q(1, "A"))), 1, "Wb");
        this.same(shown(Units.divide(q(1, "J"), q(1, "s"))), 1, "W");
        this.same(shown(Units.divide(q(1, "N"), q(1, "m^2"))), 1, "Pa");
        this.same(shown(Units.multiply(q(1, "m"), q(1, "kg"))), 1, "kg*m");
        this.same(shown(Units.divide(q(2, "m"), q(4, "m"))), 0.5, "");
        this.same(shown(Units.multiply(q(2, "kHz"), q(3, "ms"))), 6, "");
        this.same(shown(Units.multiply(q(1500, "W"), q(2, "h"))), 1.08e7, "J");
        this.same(shown(Units.divide(q(1, ""), q(9.81, "m/s^2"))), 1 / 9.81, "s^2/m");
        this.same(shown(q(2, "mol/s")), 2, "mol/s");
        this.same(shown(q(1, "kg/m^3")), 1, "kg/m^3");
        this.same(shown(q(1, "kg/(m*s)")), 1, "Pa*s", "viscosity");
        this.same(shown(q(1, "kg*m/s")), 1, "N*s", "momentum");
        this.same(shown(Units.add(q(2, "m"), q(1, "ft"))), 2.3048, "m");
        this.same(shown(Units.power(q(4, "m^2"), 0.5)), 2, "m");
    }

    /* rule B, on request: a named unit alone takes an engineering prefix */
    testPrefixes() {
        const b = { prefixes: true };
        this.same(this.shown(3, "kPa", b), 3, "kPa");
        this.same(this.shown(3, "MPa", b), 3, "MPa");
        this.same(this.shown(0.25, "N", b), 250, "mN");
        this.same(this.shown(3, "ft", b), 914.4, "mm");
        this.same(this.shown(3, "mi", b), 4.828032, "km");
        this.same(this.shown(3, "L", b), 0.003, "m^3", "never on a power");
        this.same(this.shown(3, "km/h", b), 3 / 3.6, "m/s", "never on a quotient");
        this.same(this.shown(3000, "kg", b), 3000, "kg", "mass stops at kg");
        this.same(this.shown(0.003, "kg", b), 3, "g");
        this.same(this.shown(0, "m", b), 0, "m");
        this.same(this.shown(3, "Hz", b), 3, "Hz");
        const energy = Units.multiply(Units.quantity(1500, "W"), Units.quantity(2, "h"));
        this.same(Units.format(energy, b), 10.8, "MJ");
    }

    testSystems() {
        const us = { system: "US" };
        const cgs = { system: "CGS" };
        const q = (value, unit) => Units.quantity(value, unit);
        this.same(Units.format(Units.add(q(2, "m"), q(1, "ft")), us), 2.3048 / 0.3048, "ft");
        this.same(this.shown(3, "kg", us), 3 / 0.45359237, "lb");
        this.same(this.shown(10, "N", us), 10 / 4.4482216152605, "lbf");
        this.same(this.shown(1, "atm", us), 101325 / (4.4482216152605 / 0.00064516), "psi");
        this.same(this.shown(1, "kJ", us), 1000 / 1055.05585262, "BTU");
        this.same(this.shown(1, "kW", us), 1000 / 745.69987158227022, "hp");
        this.same(this.shown(20, "°C", us), 527.67, "°R");
        this.same(this.shown(1, "m/s", us), 1 / 0.3048, "ft/s");
        this.same(this.shown(1, "N", cgs), 1e5, "dyn");
        this.same(this.shown(1, "J", cgs), 1e7, "erg");
        this.same(this.shown(1, "m", cgs), 100, "cm");
        this.same(this.shown(1, "kg/m^3", cgs), 0.001, "g/cm^3");
        this.same(this.shown(1, "Pa", cgs), 10, "dyn/cm^2");
        this.same(this.shown(1, "N", { system: "nonsense" }), 1, "N", "an unknown system is SI");
    }

    /* °C and °F remember their scale: a difference, a difference added,
     * and a conversion; nothing else */
    testTemperatures() {
        const q = (value, unit) => Units.quantity(value, unit);
        const difference = Units.subtract(q(20, "°C"), q(10, "°C"));
        this.Eq(difference.affine, null, "a difference is not a temperature");
        this.same(Units.format(difference), 10, "K");
        this.same(Units.convert(Units.subtract(q(68, "°F"), q(32, "°F")), "K"), 20, "K",
                  "a difference in °F");
        const warmer = Units.add(q(20, "°C"), q(5, "K"));
        this.Eq(warmer.affine, "°C");
        this.same(Units.convert(warmer, "°C"), 25, "°C");
        this.same(Units.convert(Units.add(q(5, "K"), q(20, "°C")), "°C"), 25, "°C");
        this.Eq(this.Throws(() => Units.add(q(20, "°C"), q(5, "°C"))).kind, "affine");
        this.Eq(this.Throws(() => Units.multiply(q(2, ""), q(20, "°C"))).kind, "affine");
        this.Eq(this.Throws(() => Units.subtract(q(5, "K"), q(20, "°C"))).kind, "affine");
        this.Eq(this.Throws(() => Units.power(q(20, "°C"), 2)).kind, "affine");
        this.Eq(this.Throws(() => Units.unit("°C/s")).kind, "affine");
        this.Eq(this.Throws(() => Units.unit("°C^2")).kind, "affine");
        this.Eq(this.Throws(() => Units.add(q(20, "°C"), q(5, "m"))).kind, "mismatch");
    }

    /* the constants the paper knows by name, with their units */
    testConstants() {
        this.same(Units.format(Units.constant("c")), 299792458, "m/s");
        this.same(Units.format(Units.constant("ℊ")), 9.80665, "m/s^2");
        const weight = Units.multiply(Units.quantity(70, "kg"), Units.constant("ℊ"));
        this.same(Units.format(weight), 686.4655, "N");
        this.same(Units.format(Units.constant("G")), 6.6743e-11, "m^3/(kg*s^2)");
        this.Eq(Units.constant("h"), null, "h is a name or an hour, not Planck's");
        this.Eq(Units.constant("toString"), null);
    }

    testErrors() {
        const q = (value, unit) => Units.quantity(value, unit);
        this.Eq(this.Throws(() => Units.add(q(2, "kg"), q(3, "s"))).kind, "mismatch");
        this.Eq(this.Throws(() => Units.add(q(2, "m"), q(3, ""))).kind, "mismatch");
        /* an angle counts as dimensionless */
        this.same(Units.format(Units.add(q(1, "rad"), q(1, ""))), 2, "rad");
        this.same(Units.format(Units.subtract(q(1, ""), q(0.5, "rad"))), 0.5, "");
    }
}
