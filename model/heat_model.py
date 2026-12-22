"""Heat and delivery model behind Three worlds, one Sun.

Venus is one column of real carbon dioxide (CoolProp) over conducting rock,
stepped through time until the last of the CO2 is gone. Mars is a delivery
schedule checked against heat limits. This is not a climate model: no weather,
no difference between poles and equator.

    pip install -r model/requirements.txt
    python model/heat_model.py

Writes src/data/model.json (yearly state, read by the simulation) and
src/data/science.json (curves and ranges, read by the science page).
Year 0 is the first landing on Mercury. SI units unless a name says otherwise.
"""

import json
from pathlib import Path

import numpy as np
from CoolProp.CoolProp import PropsSI
from PIL import Image
from scipy.linalg import solve_banded

ROOT = Path(__file__).resolve().parent.parent
YEAR = 3.156e7
SIGMA = 5.67e-8

# Venus and Mars, NASA fact sheets
R_V, G_V, V_ESC = 6.0518e6, 8.87, 10.36e3
A_V = 4 * np.pi * R_V**2
M_ATM, MU = 4.8e20, 43.45
M_N2 = M_ATM * 0.035 * 28.0134 / MU  # 3.5% by volume, not by mass
M_CO2 = M_ATM - M_N2
P0 = M_CO2 * G_V / A_V
A_M, G_M = 4 * np.pi * 3.3895e6**2, 3.73
AU = 1.496e11

# Reference schedule: engineering choices, not model output
SHADE_CLOSED = 8.0
VENUS_BREATHABLE = 115
AIR_PLANT_LAG = 5  # years from first CO2 ice to the first air shipment
MARS_AIR_YEARS = 55
FIRST_WATER = 1.8e19  # kg, landed over 15 years
VENUS_WATER = 1.03e20  # kg, floods half the planet
MARS_FULL_SEAS = 180

T_CRIT, T_TRIPLE, T_CLEAN = 303.9, 216.6, 146.0
L_FUSION = 199e3


# ---------------------------------------------------------------- CO2
def p_sublimation(t):
    return 1e5 * 10 ** (6.81228 - 1301.679 / (t - 3.494))


def t_saturation(p):
    if p > 5.18e5:
        return PropsSI("T", "P", p, "Q", 0, "CO2")
    return 3.494 + 1301.679 / (6.81228 - np.log10(p / 1e5))


H_VAP_TP = PropsSI("H", "T", T_TRIPLE, "Q", 1, "CO2")
_T = np.linspace(T_TRIPLE, T_CRIT, 60)
_HL = np.array([PropsSI("H", "T", t, "Q", 0, "CO2") for t in _T])
_HV = np.array([PropsSI("H", "T", t, "Q", 1, "CO2") for t in _T])
_P = np.array([PropsSI("P", "T", t, "Q", 0, "CO2") for t in _T])


def saturated(t):
    """Enthalpy of condensate and vapour, and vapour pressure, at t."""
    if t >= T_TRIPLE:
        return np.interp(t, _T, _HL), np.interp(t, _T, _HV), np.interp(t, _T, _P)
    dt = T_TRIPLE - t
    return _HL[0] - L_FUSION - 1250 * dt, H_VAP_TP - 850 * dt, p_sublimation(t)


def saturated_enthalpy(t, mass):
    hc, hv, p = saturated(t)
    gas = min(mass, p * A_V / G_V)
    return gas * hv + (mass - gas) * hc


def convecting_column(ts):
    """Whole-planet enthalpy, and temperature at 1 bar, for surface temperature ts."""
    s = PropsSI("S", "T", ts, "P", P0, "CO2")
    p = np.linspace(P0, 5.3e5, 120)
    h = np.array([PropsSI("H", "P", x, "S", s, "CO2") for x in p])
    total = -np.trapezoid(h, p) / G_V + 5.3e5 / G_V * (h[-1] - 2.5e4)
    t5 = PropsSI("T", "P", 5.3e5, "S", s, "CO2")
    return total * A_V, max(t5 * (1e5 / 5.3e5) ** 0.23, t_saturation(1e5))


_TS = np.linspace(737, 304.5, 70)
_COL = np.array([convecting_column(t) for t in _TS])


# ---------------------------------------------------------------- Venus
def cool_venus(
    cover=1 / 3,  # share of Venus under radiators
    t_rad=600.0,  # radiator temperature
    second_law=0.5,  # heat pump efficiency against Carnot
    transmission=0.8,  # share of the glow that escapes
    launch_eff=0.995,
    launch_rate=4e11,  # kg/s
    p_emit=5e4,  # Pa, emission level once the air is cold
    k_rock=2.0,
    ramp=(8, 33),
    shade=SHADE_CLOSED,
    active=True,
    export=True,
    dt=0.05,
    t_max=2500,
):
    kappa = 1e-6
    z = np.concatenate([[0], np.geomspace(0.5, 3000, 60)])
    dz, n = np.diff(z), len(z)
    rock = np.full(n, 737.0)
    i = np.arange(1, n - 1)
    lo = 2 * kappa * dt * YEAR / (dz[i - 1] * (dz[i - 1] + dz[i]))
    up = 2 * kappa * dt * YEAR / (dz[i] * (dz[i - 1] + dz[i]))
    band = np.zeros((3, n))
    band[1, i], band[2, i - 1], band[0, i + 1] = 1 + lo + up, -lo, -up
    band[1, 0] = band[1, -1] = 1

    ts, heat, mass, t = 737.0, _COL[0, 0], M_CO2, shade
    gas_phase, frozen = True, 0.0
    heat_at_ocean = saturated_enthalpy(T_CRIT, M_CO2)
    out, ev = [], {}
    full_glow = A_V * cover * 0.9 * SIGMA * t_rad**4 * transmission

    while t < t_max:
        if gas_phase:
            ts = np.interp(heat, _COL[::-1, 0], _TS[::-1])
            stable = 1 + 0.137 * np.clip((ts - 304) / 433, 0, 1)
            t1 = max(np.interp(ts, _TS[::-1], _COL[::-1, 1]) * stable, 195.0)
            above = t1 * (p_emit / 1e5 / 5.5) ** 0.15 if t1 > 200 else 0
            te = max(above, t_saturation(p_emit))
        else:
            ps = saturated(ts)[2]
            te = min(ts, t_saturation(min(p_emit, ps)))
            t1 = min(ts, t_saturation(min(1e5, ps)))
        olr = 0.85 * SIGMA * te**4 * A_V

        rhs = rock.copy()
        rhs[0], rhs[-1] = ts, 737
        rock = solve_banded((1, 1), band, rhs)
        ground = k_rock * (rock[1] - rock[0]) / dz[0]

        flow = 0.0
        if not gas_phase and export:
            ev.setdefault("ocean", t)
            gas = saturated(ts)[2] * A_V / G_V
            flow = launch_rate * min(1, (t - ev["ocean"]) / 10 + 0.02)
            flow = min(flow, max(0, mass - gas) / (dt * YEAR))
        waste = (1 - launch_eff) / launch_eff * 0.5 * V_ESC**2 * flow

        pumped = 0.0
        unhandled = waste
        if active:
            glow = full_glow * np.clip((t - ramp[0]) / (ramp[1] - ramp[0]), 0, 1)
            unhandled = max(0, waste - glow)
            pumped = max(0, glow - waste) / (1 + (t_rad / t1 - 1) / second_law)
        lost = (olr + pumped - ground * A_V - unhandled) * dt * YEAR

        if gas_phase:
            heat -= lost
            if heat <= heat_at_ocean:
                gas_phase, ts = False, T_CRIT
                ev.setdefault("ocean", t)
        else:
            mass -= flow * dt * YEAR
            hc, hv, p = saturated(ts)
            gas = min(mass, p * A_V / G_V)
            cond = mass - gas
            if ts <= T_TRIPLE + 0.05 and frozen < 1 and cond > 1e15:
                ev.setdefault("triple", t)
                frozen += lost / (cond * L_FUSION)
                if frozen >= 1:
                    ts = 216.5
            else:
                # slope of the saturation curve, kept on one side of the freezing
                # step so the heat of fusion is only counted once
                low = ts - 0.5
                if ts > T_TRIPLE > low:
                    low = min(T_TRIPLE, ts - 0.05)
                d = ts - low
                hc1, _, p1 = saturated(max(low, T_TRIPLE) if ts > T_TRIPLE else low)
                gas1 = min(mass, p1 * A_V / G_V)
                capacity = (
                    (gas - gas1) * (hv - hc) / d
                    + cond * max(1000, (hc - hc1) / d)
                    + gas * 850
                    + M_N2 * 1040
                )
                new = ts - lost / capacity
                if frozen < 1 and new < T_TRIPLE:
                    ev.setdefault("triple", t)
                    if cond > 1e15:
                        new = T_TRIPLE
                    else:
                        frozen = 1
                ts = max(new, 90)

        total = mass * G_V / A_V
        p_gas = total if gas_phase else min(total, saturated(ts)[2])
        out.append((t, ts, p_gas / 1e5, (total - p_gas) / 1e5, mass, glow / A_V if active else 0))
        if not gas_phase and p_gas < 500 and (total <= p_gas + 1e3 or not export):
            ev["clean"] = t
            break
        t += dt
    return ev, np.array(out)


# ---------------------------------------------------------------- seas
def heights(name):
    """Measured heights in metres with the area each pixel stands for, lowest first."""
    h = np.array(Image.open(ROOT / "model/data" / name)).astype(float) - 32768
    lat = np.radians(90 - (np.arange(h.shape[0]) + 0.5) * 180 / h.shape[0])
    w = np.repeat(np.cos(lat)[:, None], h.shape[1], 1)
    order = np.argsort(h.ravel())
    h, w = h.ravel()[order], w.ravel()[order] / w.sum()
    share = np.cumsum(w)
    depth = h * share - np.cumsum(h * w)  # even-layer depth that fills up to h
    return depth, share


VENUS = heights("venus_height.png")
MARS = heights("mars_height.png")


def cover(planet, depth):
    """Share flooded by water that would be `depth` metres deep if spread evenly."""
    return float(np.interp(depth, *planet))


def depth_for(planet, share):
    return float(np.interp(share, planet[1], planet[0]))


# ---------------------------------------------------------------- yearly table
def yearly(ev, run):
    clean, air0 = ev["clean"], ev["triple"] + AIR_PLANT_LAG
    ramp = lambda y, a, b: float(np.clip((y - a) / (b - a), 0, 1))
    ease = lambda y, a, b: (lambda q: q * q * (3 - 2 * q))(ramp(y, a, b))
    rows = []
    for y in range(221):
        r = run[min(np.searchsorted(run[:, 0], y), len(run) - 1)]
        if y < SHADE_CLOSED:
            ts, pc, cond, mass, glow = 737, 90.4, 0, M_CO2, 0
        elif y <= clean:
            ts, pc, cond, mass, glow = max(r[1], T_CLEAN), r[2], r[3], r[4], r[5]
        else:
            ts = T_CLEAN + (288 - T_CLEAN) * ease(y, VENUS_BREATHABLE - 10, VENUS_BREATHABLE - 1)
            pc, cond, mass, glow = 0.005, 0, 0, 0
        n2 = 2.09 - (2.09 - 0.78) * ramp(y, air0, VENUS_BREATHABLE - 3)
        o2 = 0.21 * ramp(y, clean + 3, VENUS_BREATHABLE - 1)
        later = (y - clean - 15) * FIRST_WATER / 15 if y > clean + 15 else 0
        water = FIRST_WATER * ramp(y, clean, clean + 15) + max(0, min(VENUS_WATER - FIRST_WATER, later))
        liquid = cond * 1e5 / G_V / (1050 if ts > T_TRIPLE else 1560)
        air = ramp(y, air0, air0 + MARS_AIR_YEARS)
        pm = 0.0064 + 0.99 * air
        tm = min(288, 214 + 41 * ease(y, 20, 40) + 33 * min(1, (pm - 0.0064) / 0.6))
        melt = 20 * ramp(y, air0 + 4, air0 + 45)
        if y > 139:
            melt = 20 + 80 * min(1, (y - 139) / (MARS_FULL_SEAS - 139))
        rows.append(
            dict(
                year=y,
                venusK=round(float(ts), 1),
                venusCO2=round(float(pc), 4),
                co2Ocean=round(cover(VENUS, liquid), 3) if cond > 0.05 else 0,
                co2Left=round(float(mass / M_CO2), 4),
                venusN2=round(n2, 3),
                venusO2=round(o2, 3),
                venusOcean=round(cover(VENUS, water / 1000 / A_V), 3) if water else 0,
                radiators=round(float(glow), 1),
                marsK=round(tm, 1),
                marsBar=round(pm, 4),
                marsN2=round(0.78 * air, 3),
                marsO2=round(0.21 * air, 3),
                marsOcean=round(cover(MARS, melt), 4) if melt > 0.1 else 0,
            )
        )
    return rows


def ranges(runs=400, seed=7):
    """Vary the assumptions together; return the 5th, 50th and 95th percentile dates."""
    rng = np.random.default_rng(seed)
    got = []
    for _ in range(runs):
        ev, _run = cool_venus(
            dt=0.2,
            cover=rng.uniform(0.2, 0.5),
            t_rad=rng.uniform(550, 650),
            second_law=rng.uniform(0.4, 0.6),
            transmission=rng.uniform(0.65, 0.9),
            launch_eff=rng.uniform(0.99, 0.998),
            launch_rate=4e11 * 2 ** rng.uniform(-1, 1),
            p_emit=10 ** rng.uniform(4, 5),
            k_rock=rng.uniform(1.5, 3),
            ramp=(8, rng.uniform(25, 58)),
            shade=rng.uniform(7, 12),
        )
        venus = ev["clean"] + rng.uniform(11, 30)
        mars = ev["triple"] + AIR_PLANT_LAG + rng.uniform(35, 80)
        got.append((ev["ocean"], ev["triple"], ev["clean"], venus, mars))
    got = np.array(got)
    p = np.percentile(got, [5, 50, 95], axis=0).round().astype(int)
    names = ["ocean", "freeze", "clear", "venus", "mars"]
    return {n: p[:, i].tolist() for i, n in enumerate(names)}, float((got[:, 4] < got[:, 3]).mean())


def curve(run, step):
    ys = np.arange(SHADE_CLOSED, run[-1, 0], step)
    pts = [[round(float(y), 1), round(max(float(np.interp(y, run[:, 0], run[:, 1])), T_CLEAN), 1)] for y in ys]
    return pts + [[round(float(run[-1, 0]), 1), T_CLEAN]]


def main():
    ev, run = cool_venus()
    ev_p, passive = cool_venus(active=False, export=False, dt=0.1)
    rows = yearly(ev, run)
    sweep = []
    for c in (0, 0.05, 0.1, 0.167, 0.25, 1 / 3, 0.5, 0.75, 1):
        e, _ = cool_venus(cover=c, active=c > 0, dt=0.1)
        sweep.append([round(c * 100), round(e["clean"])])
    span, mars_first = ranges()
    science = dict(
        events={k: round(v, 1) for k, v in ev.items()},
        shadeOnlyClean=round(ev_p["clean"], 1),
        cooling=dict(machines=curve(run, 2), shadeOnly=curve(passive, 10)),
        sweep=sweep,
        ranges=span,
        marsFirst=round(mars_first, 3),
    )
    data = ROOT / "src/data"
    data.mkdir(parents=True, exist_ok=True)
    keys = list(rows[0])
    body = ",\n".join("  " + json.dumps([r[k] for k in keys]) for r in rows)
    (data / "model.json").write_text(f'{{\n "columns": {json.dumps(keys)},\n "rows": [\n{body}\n ]\n}}\n')
    (data / "science.json").write_text(json.dumps(science) + "\n")
    print(science["events"], science["shadeOnlyClean"], sweep, span, science["marsFirst"])


if __name__ == "__main__":
    main()
