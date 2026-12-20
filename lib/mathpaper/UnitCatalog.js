/*
 * lib/mathpaper/UnitCatalog.js -- every unit the paper knows (decision 2).
 *
 * One line per unit, read once by `Units.table` (Numeric's units, their
 * exact factors) and `Catalog.units` (Insert > Unit, the 2D editor's and
 * the parser's unit names, GiAC's safe names):
 *
 *   symbols | definition | flags | quantity | name | listed
 *
 *   symbols     the first is the one a result writes; the rest read as it
 *               (`° deg`, `Ω ohm`, full names)
 *   definition  exact, in units above it, numbers, `pi`, * / ^ and
 *               brackets (`lbf/in^2`, `648000/pi au`); a base unit writes
 *               its dimensions in brackets, [L] [M] [T] [I] [Θ] [N] [J]
 *               [A] (length, mass, time, current, temperature, amount,
 *               luminous intensity, angle), times a factor (`0.001 [M]`)
 *   flags       p: takes an SI prefix (kN, mGy); a <offset>: on a scale with
 *               its zero there, in K (°C, °F); k <unit>: a result with its
 *               dimensions is shown in <unit> when the source writes this
 *               one (2 Gy is 2 Gy, not 2 m²/s²; 1 Ci is 3.7E10 Bq)
 *   quantity    the group Insert > Unit lists it in
 *   name        what Insert > Unit and a hover call it
 *   listed      prefixed forms Insert > Unit lists too (`mm cm km`)
 *
 * To add a unit, add a line below the units its definition uses, with its
 * legal or conventional definition, and a case for it in
 * tests/parity/cases.py (UNITS, from a source other than this one).  A new
 * symbol of one letter is not taken: `2 b` is 2 times b, not two barns.
 */
"use strict";

export class UnitCatalog {

    /* The lines as rows: { symbols, definition, prefixable, offset,
     * quantity, name, listed }, in their order. */
    static get rows() {
        if (UnitCatalog.read)
            return UnitCatalog.read;
        const out = [];
        for (const raw of UnitCatalog.text.split("\n")) {
            const line = raw.trim();
            if (!line || line[0] === "#")
                continue;
            const cells = line.split("|").map((cell) => cell.trim());
            if (cells.length < 5)
                throw new Error(Locale.Text("UnitCatalog: a line needs five columns: {0}", line));
            const flags = cells[2].split(" ").filter((f) => f);
            const at = flags.indexOf("a");
            const kept = flags.indexOf("k");
            out.push({
                symbols: cells[0].split(" ").filter((s) => s),
                definition: cells[1],
                prefixable: flags.indexOf("p") >= 0,
                offset: at >= 0 ? flags[at + 1] : null,
                kept: kept >= 0 ? flags[kept + 1] : null,
                quantity: cells[3],
                name: cells[4],
                listed: (cells[5] || "").split(" ").filter((s) => s)
            });
        }
        UnitCatalog.read = out;
        return out;
    }
}

UnitCatalog.read = null;

UnitCatalog.text = `
# symbols          | definition                  | flags      | quantity     | name                      | listed
# ------------------------------------------------------------------ SI base, and the radian
m metre meter      | [L]                         | p          | Length       | metre                     | mm cm km
g gram             | 0.001 [M]                   | p          | Mass         | gram                      | kg mg
s second           | [T]                         | p          | Time         | second                    | ms
A ampere           | [I]                         | p          | Electricity  | ampere                    | mA
K kelvin           | [Θ]                         | p          | Temperature  | kelvin
mol                | [N]                         | p          | Amount       | mole
cd                 | [J]                         | p          | Light        | candela
rad radian         | [A]                         | p          | Angle        | radian
# ------------------------------------------------------------------ SI derived
N newton           | kg*m/s^2                    | p          | Force        | newton                    | kN
Pa pascal          | N/m^2                       | p          | Pressure     | pascal                    | kPa MPa GPa
J joule            | N*m                         | p          | Energy       | joule                     | kJ MJ
W watt             | J/s                         | p          | Power        | watt                      | kW MW
C coulomb          | A*s                         | p          | Electricity  | coulomb
V volt             | W/A                         | p          | Electricity  | volt                      | kV
F farad            | C/V                         | p          | Electricity  | farad                     | μF
Ω ohm              | V/A                         | p          | Electricity  | ohm                       | kΩ
S siemens          | A/V                         | p          | Electricity  | siemens
Wb weber           | V*s                         | p          | Magnetism    | weber
T tesla            | Wb/m^2                      | p          | Magnetism    | tesla                     | mT
H henry            | Wb/A                        | p          | Electricity  | henry                     | mH
Hz hertz           | 1/s                         | p          | Frequency    | hertz                     | kHz MHz
sr steradian       | rad^2                       |            | Angle        | steradian
lm lumen           | cd*sr                       | p k lm     | Light        | lumen
lx lux             | lm/m^2                      | p k lx     | Light        | lux
Bq becquerel       | 1/s                         | p k Bq     | Radiation    | becquerel                 | kBq MBq
Gy gray            | J/kg                        | p k Gy     | Radiation    | gray                      | mGy
Sv sievert         | J/kg                        | p k Sv     | Radiation    | sievert                   | mSv μSv
kat katal          | mol/s                       | p k kat    | Amount       | katal
# ------------------------------------------------------------------ angle and rotation
° deg              | pi/180 rad                  |            | Angle        | degree
arcmin             | °/60                        |            | Angle        | minute of arc
arcsec             | arcmin/60                   |            | Angle        | second of arc
gon                | pi/200 rad                  |            | Angle        | gradian
rev turn           | 2*pi rad                    |            | Angle        | revolution
rpm                | rev/60/s                    |            | Frequency    | revolution per minute
# ------------------------------------------------------------------ time
min minute         | 60 s                        |            | Time         | minute
h hour             | 3600 s                      |            | Time         | hour
d day              | 86400 s                     |            | Time         | day
wk week            | 7 d                         |            | Time         | week
yr year            | 365.25 d                    |            | Time         | Julian year
# ------------------------------------------------------------------ length
in inch            | 0.0254 m                    |            | Length       | inch
ft foot feet       | 12 in                       |            | Length       | foot
yd yard            | 3 ft                        |            | Length       | yard
mi mile            | 5280 ft                     |            | Length       | mile
nmi                | 1852 m                      |            | Length       | nautical mile
mil thou           | 0.001 in                    |            | Length       | mil (thousandth of an inch)
ftm fathom         | 6 ft                        |            | Length       | fathom
Å angstrom         | 1e-10 m                     |            | Length       | ångström
au                 | 149597870700 m              |            | Length       | astronomical unit
ly                 | 9460730472580800 m          |            | Length       | light-year
pc parsec          | 648000/pi au                | p          | Length       | parsec                    | kpc Mpc
# ------------------------------------------------------------------ mass
t tonne            | 1000 kg                     |            | Mass         | tonne
lb pound           | 0.45359237 kg               |            | Mass         | pound
oz ounce           | lb/16                       |            | Mass         | ounce
ton                | 2000 lb                     |            | Mass         | short ton
stone              | 14 lb                       |            | Mass         | stone
gr grain           | lb/7000                     |            | Mass         | grain
ozt                | 480 gr                      |            | Mass         | troy ounce
ct carat           | 0.2 g                       |            | Mass         | carat
Da dalton          | 1.66053906660e-27 kg        | p          | Mass         | dalton                    | kDa
# ------------------------------------------------------------------ area and volume
ha hectare         | 10000 m^2                   |            | Area         | hectare
acre               | 43560 ft^2                  |            | Area         | acre
barn               | 1e-28 m^2                   |            | Area         | barn
L litre liter      | 0.001 m^3                   | p          | Volume       | litre                     | mL
cc                 | cm^3                        |            | Volume       | cubic centimetre
gal gallon         | 231 in^3                    |            | Volume       | US gallon
qt                 | gal/4                       |            | Volume       | US quart
pint               | gal/8                       |            | Volume       | US pint
cup                | gal/16                      |            | Volume       | US cup
floz               | gal/128                     |            | Volume       | US fluid ounce
tbsp               | floz/2                      |            | Volume       | US tablespoon
tsp                | floz/6                      |            | Volume       | US teaspoon
bbl                | 42 gal                      |            | Volume       | oil barrel
# ------------------------------------------------------------------ speed
knot kn            | nmi/h                       |            | Speed        | knot
mph                | mi/h                        |            | Speed        | mile per hour
# ------------------------------------------------------------------ force
lbf                | 4.4482216152605 N           |            | Force        | pound-force
kgf                | 9.80665 N                   |            | Force        | kilogram-force
kip                | 1000 lbf                    |            | Force        | kip
pdl                | lb*ft/s^2                   |            | Force        | poundal
dyn                | 1e-5 N                      |            | Force        | dyne
slug               | lbf*s^2/ft                  |            | Mass         | slug
# ------------------------------------------------------------------ pressure
bar                | 100000 Pa                   | p          | Pressure     | bar                       | mbar
atm                | 101325 Pa                   |            | Pressure     | standard atmosphere
psi                | lbf/in^2                    |            | Pressure     | pound per square inch
ksi                | 1000 psi                    |            | Pressure     | kilopound per square inch
Torr               | atm/760                     |            | Pressure     | torr
mmHg               | 133.322387415 Pa            |            | Pressure     | millimetre of mercury
inHg               | 25.4 mmHg                   |            | Pressure     | inch of mercury
# ------------------------------------------------------------------ energy and power
cal calorie        | 4.184 J                     | p          | Energy       | calorie                   | kcal
eV                 | 1.602176634e-19 J           | p          | Energy       | electronvolt              | keV MeV
Wh                 | 3600 J                      | p          | Energy       | watt-hour                 | kWh
BTU Btu            | 1055.05585262 J             |            | Energy       | British thermal unit
therm              | 100000 BTU                  |            | Energy       | therm (100000 BTU)
erg                | 1e-7 J                      |            | Energy       | erg
hp                 | 550 ft*lbf/s                |            | Power        | horsepower
PS                 | 75 kgf*m/s                  |            | Power        | metric horsepower
VA                 | V*A                         | p          | Power        | volt-ampere               | kVA
# ------------------------------------------------------------------ electricity and magnetism
Ah                 | A*h                         | p          | Electricity  | ampere-hour               | mAh
gauss              | 1e-4 T                      |            | Magnetism    | gauss
Mx maxwell         | 1e-8 Wb                     |            | Magnetism    | maxwell
Oe oersted         | 1000/(4*pi) A/m             |            | Magnetism    | oersted
# ------------------------------------------------------------------ radiation, viscosity
Ci curie           | 3.7e10 Bq                   | p k Bq     | Radiation    | curie                     | mCi
poise              | 0.1 Pa*s                    |            | Viscosity    | poise
cP                 | 0.001 Pa*s                  |            | Viscosity    | centipoise
St stokes          | 1e-4 m^2/s                  | p          | Viscosity    | stokes                    | cSt
# ------------------------------------------------------------------ temperature
°C                 | [Θ]                         | a 273.15   | Temperature  | degree Celsius
°F                 | 5/9 K                       | a 459.67*5/9 | Temperature | degree Fahrenheit
°R                 | 5/9 K                       |            | Temperature  | degree Rankine
`;
