"""Finch U-2 cabin: side-by-side trainer with two glass displays, standby dials, twin sticks and twin throttles.

Everything is in real metres in the airframe's own frame. The Finch has no flaps and fixed wheels, so neither has a control.
"""
import math
import re

import light_parts as parts
from layout import *  # noqa: F401,F403
from layout import SCALES as STANDARD

ID = "finch"
MODEL = "public/assets/finch-u2.glb"
SCALE = 1.0
DETAIL = 2
COMPASS = True
NO_HSI = True
FLOOR = -0.27
SILL = 0.252
# The pilot's eye in src/aircraft/pilot.ts, in kit axes.
EYE = (-0.3, 0.0, 1.01)
PANEL = (0.0, 0.8, 0.42)
CENTRE = (0.0, 0.2, 0.15)
SIDE = 0.556
SIDE_TOP = 0.17
CUSHION = 0.103
PANEL_PAINT = (62, 72, 82)
PLATE_PAINT = (25, 27, 30)
MATERIALS = {
    "paint": ((58, 67, 76), 0.1, 0.58, {}),
    "paint_dark": ((158, 160, 157), 0.0, 0.78, {}),
    "cover": ((34, 38, 43), 0.0, 0.84, {}),
    "cushion": ((34, 104, 103), 0.0, 0.86, {}),
    "fabric": ((206, 196, 168), 0.0, 0.8, {}),
    "webbing": ((60, 63, 68), 0.0, 0.92, {}),
    "carpet": ((47, 53, 60), 0.0, 0.96, {}),
}
SCALES = {
    **STANDARD,
    "airspeed": needle(
        [[0, 0], [30, 18], [180, 330]],
        major=[40, 60, 80, 100, 120, 140, 160, 180], minor=[30, 50, 70, 90, 110, 130, 150, 170],
        labels={40: "40", 80: "80", 120: "120", 160: "160"},
        title="AIRSPEED", sub="KNOTS", arcs=[(46, 131, (70, 220, 90)), (131, 160, (240, 176, 60)), (160, 180, (235, 60, 50))],
    ),
    "tachometer": needle(
        sweep(0, 3000, 500, -135, 135),
        major=[0, 500, 1000, 1500, 2000, 2500, 3000], minor=[250, 750, 1250, 1750, 2250, 2750],
        labels={0: "0", 500: "5", 1000: "10", 1500: "15", 2000: "20", 2500: "25", 3000: "30"},
        title="RPM", sub="X 100", arcs=[(800, 2500, (70, 220, 90)), (2500, 3000, (235, 60, 50))],
    ),
    "manifold": needle(
        sweep(10, 35, 5, -135, 135),
        major=[10, 15, 20, 25, 30, 35], minor=[12.5, 17.5, 22.5, 27.5, 32.5],
        labels={10: "10", 15: "15", 20: "20", 25: "25", 30: "30", 35: "35"},
        title="MANIFOLD", sub="IN HG", arcs=[(15, 29.5, (70, 220, 90))],
    ),
    "fuel": needle(
        sweep(0, 220, 20, -120, 120),
        major=[0, 50, 100, 150, 200], minor=[25, 75, 125, 175],
        labels={0: "E", 50: "50", 100: "100", 150: "150", 200: "200"},
        title="FUEL", sub="POUNDS", arcs=[(0, 21, (235, 60, 50))],
    ),
    "gmeter": needle(
        [[-4, -150], [1, 0], [6, 150]],
        major=[-4, -2, 0, 2, 4, 6], minor=[-3, -1, 1, 3, 5],
        labels={-4: "4", -2: "2", 0: "0", 2: "2", 4: "4", 6: "6"},
        title="G", sub="UNITS", arcs=[(4.4, 6, (235, 60, 50))],
    ),
}
DIAL_SIZES = {"airspeed": 224, "altimeter": 224, "tachometer": 224, "manifold": 224, "fuel": 224, "gmeter": 192}
SURFACES = {
    "main": dict(scale=1840, x0=-0.53, x1=0.53, y0=-0.206, y1=0.206, left=0, top=0),
    "centre": dict(scale=1240, x0=-0.074, x1=0.074, y0=-0.44, y1=0.56, left=0, top=768),
    "left": dict(scale=1400, x0=-0.054, x1=0.054, y0=-0.4, y1=0.4, left=196, top=768),
    "right": dict(scale=1400, x0=-0.054, x1=0.054, y0=-0.4, y1=0.4, left=360, top=768),
}
BINS = [dict(x0=524, x1=2048, x=524, y=768, row=0, y1=2040)]
FRAMES = {"main": ("panel", PANEL, 8.0), "centre": ("flat", CENTRE), "left": ("flat", (-SIDE, 0.24, SIDE_TOP)), "right": ("flat", (SIDE, 0.24, SIDE_TOP))}
# The airframe's simple cabin. Its canopy, struts and fuel cell stay.
REPLACES = (
    "Cockpit • Cabin • brushed aluminium", "Cockpit • Cabin • piston stainless", "Cockpit • Cabin • rubber seals", "Cockpit • Cabin • satin graphite", "Cockpit • Seats • charcoal upholstery",
    "ControlStick_Left", "ControlStick_Right", "DashboardHousing", "InstrumentPanel", "Mixture", "Throttle", "Power legends", "RearCabinBulkhead", "Seat_Left", "Seat_Right",
    *(f"RudderPedal_{side}_{pedal}" for side in ("Left", "Right") for pedal in ("-1", "1")),
)
REVIEW_HIDE = REPLACES
# The wing's centre section and loose mounting feet inside the cabin.
CARVE = dict(min=(-0.62, -0.28, -1.3), max=(0.62, 0.62, 0.82), keep=re.compile(r"^(Fuselage|Canopy)"))

PANEL_OUTLINE = [(-0.524, 0.2), (0.524, 0.2), (0.524, -0.203), (-0.524, -0.203)]
DISPLAY_Y = 0.04
SCREEN = (0.211, 0.158)
STANDBY = dict(x=0.0, y=-0.068, r=0.0385)
CLOCK = dict(x=0.487, y=0.105, r=0.0265)
GAUGES = [
    ("prop_rpm", "tachometer", -0.097, 0.031, 0.0402, "main"),
    ("manifold", "manifold", 0.0, 0.031, 0.0402, "main"),
    ("fuel", "fuel", 0.097, 0.031, 0.0402, "main"),
    ("standby_airspeed", "airspeed", -0.097, -0.068, 0.0402, "main"),
    ("standby_altimeter", "altimeter", 0.097, -0.068, 0.0402, "main"),
    ("gmeter", "gmeter", -0.487, 0.105, 0.0265, "main"),
]


def alert(x, y, face, node=None):
    return button(x, y, face=face, w=0.056, h=0.0165, node=node, colour="annunciator")


def radio(x, active, standby, name):
    """One radio's window: the frequency in use over the one waiting."""
    return [L(active, x, 0.1255, 0.0135, colour="amber"), L(standby, x, 0.1085, 0.0095, colour="amber"), L(name, x, 0.0935, 0.006)]


AMPS = ("5", "5", "10", "2", "15", "5", "7", "10", "3", "5", "20", "5", "5", "10", "2", "15", "5", "30", "5", "7")
PLATES = [
    # Under the glareshield: warnings, autopilot, name plate.
    plate("alerts", "main", -0.448, 0.15, -0.152, 0.196, controls=[
        button(-0.4235, 0.173, face="MASTER|WARNING", w=0.042, h=0.033, node="Lamp_master_warning", colour="redbutton"),
        button(-0.3775, 0.173, face="MASTER|CAUTION", w=0.042, h=0.033, node="Lamp_master", colour="amberbutton"),
        *(alert(-0.3215 + i * 0.0605, 0.182 - j * 0.0185, face, node) for (i, j), (face, node) in zip(((i, j) for j in range(2) for i in range(3)), (
            ("OIL PRESS", "Lamp_oil"), ("ALTNR OFF", "Lamp_generator"), ("LOW FUEL", "Lamp_fuel_low"), ("STALL", "Lamp_stall"), ("CANOPY", None), ("PITOT OFF", None)))),
    ]),
    auto_plate("autopilot", "main", -0.146, 0.15, 0.146, 0.196, "", [("knob", "HDG"), ("HDG", ""), ("NAV", ""), ("APR", ""), ("AP", ""), ("LVL", ""), ("ALT", ""), ("VS", ""), ("knob", "ALT")], columns=9, lettering=0.0062),
    plate("nameplate", "main", 0.152, 0.15, 0.448, 0.196, legends=[
        L("FINCH U-2", 0.219, 0.179, 0.0145), L("AEROBATIC TRAINER", 0.219, 0.1625, 0.0066), L("FLIGHT HOURS", 0.324, 0.184, 0.0062), L("01427.3", 0.324, 0.1665, 0.0125), L("ELT", 0.386, 0.1585, 0.0062)],
          controls=[guarded(0.386, 0.176), button(0.424, 0.173, face="LAMP|TEST", w=0.034, h=0.03)]),
    # Two displays with the radios and round dials between them.
    glass_unit("pfd", "main", -0.3, DISPLAY_Y, "PRIMARY FLIGHT"),
    glass_unit("mfd", "main", 0.3, DISPLAY_Y, "MAP / ENGINE"),
    plate("radios", "main", -0.146, 0.084, 0.146, 0.144, colour="black", legends=[*radio(-0.1, "118.700", "121.500", "COM 1"), *radio(0.0, "111.30", "108.00", "NAV 1"), *radio(0.1, "1200", "MODE C", "XPDR")],
          controls=[knob(-0.05, 0.12, r=0.0075, ticks=False), knob(-0.05, 0.0985, r=0.0055, ticks=False), knob(0.05, 0.12, r=0.0075, ticks=False), knob(0.05, 0.0985, r=0.0055, ticks=False), knob(0.137, 0.1, r=0.0055, ticks=False)]),
    # Switches along the bottom.
    auto_plate("electrical", "main", -0.448, -0.2, -0.152, -0.07, "ELECTRICAL", [
        ("guard", "BATTERY"), ("toggle", "ALTNR"), ("toggle", "AVIONICS"), ("toggle", "BOOST"), ("toggle", "PITOT"), ("toggle", "CARB HT"),
        ("toggle", "NAV"), ("toggle", "STROBE"), ("toggle", "BEACON"), ("toggle", "LANDING"), ("toggle", "TAXI"), ("toggle", "SMOKE")], columns=6, lettering=0.0068),
    auto_plate("engine", "main", -0.146, -0.2, 0.146, -0.121, "MAGNETOS / START", [("rotary", "OFF L R BOTH"), ("toggle", "LEFT"), ("toggle", "RIGHT"), ("guard", "STARTER"), ("green", "IGN"), ("green", "FUEL PMP")], columns=6, lettering=0.0066),
    auto_plate("cabin", "main", 0.152, -0.2, 0.448, -0.07, "LIGHTS / CABIN AIR", [
        ("knob", "PANEL"), ("knob", "GLASS"), ("knob", "FLOOD"), ("knob", "MAP"), ("toggle", "CABIN"), ("toggle", "USB"),
        ("rotary", "HEAT"), ("rotary", "DEFROST"), ("rotary", "FAN"), ("toggle", "VENT"), ("green", "CHARGE"), ("lamp", "HOT")], columns=6, lettering=0.0068),
    # Narrow strips outboard of the displays.
    plate("limits", "main", -0.52, -0.2, -0.454, -0.03, title="SPEEDS KT", legends=[item for i, (name, value) in enumerate((("VR", "55"), ("VREF", "59"), ("VS", "46"), ("VNO", "131"), ("VNE", "160")))
          for item in (L(name, -0.514, -0.064 - i * 0.028, 0.0078, align="l"), L(value, -0.46, -0.064 - i * 0.028, 0.0108, align="r", colour="red" if name == "VNE" else "white"))]),
    plate("pulls", "main", 0.454, -0.2, 0.52, -0.03, controls=[pull(0.487, -0.066, colour="yellow"), pull(0.487, -0.146, colour="black")],
          legends=[L("PARK", 0.487, -0.093, 0.0072), L("BRAKE", 0.487, -0.103, 0.0072), L("CABIN", 0.487, -0.173, 0.0072), L("AIR", 0.487, -0.183, 0.0072)]),
    # Between the seats: fuel tap, engine levers, trim.
    plate("fuel_tap", "centre", -0.066, 0.33, 0.066, 0.5, title="FUEL", legends=[L("ON", 0.0, 0.463, 0.0085), L("OFF", 0.046, 0.409, 0.0085, colour="red"), L("130 L USABLE", 0.0, 0.345, 0.0066)], controls=[rotary(0.0, 0.409, r=0.026)]),
    plate("quadrant", "centre", -0.066, 0.035, 0.066, 0.322, legends=[
        L("THROTTLE", -0.03, 0.308, 0.0072), L("MIXTURE", 0.032, 0.308, 0.0072), L("OPEN", -0.03, 0.288, 0.0064), L("RICH", 0.032, 0.288, 0.0064), L("IDLE", -0.03, 0.05, 0.0064), L("CUTOFF", 0.032, 0.05, 0.0064)]),
    plate("trim", "centre", -0.066, -0.17, 0.066, 0.027, legends=[L("NOSE DN", 0.043, 0.008, 0.0066), L("PITCH", 0.043, -0.066, 0.0066), L("TRIM", 0.043, -0.076, 0.0066), L("NOSE UP", 0.043, -0.15, 0.0066)]),
    # Left shelf: the pilot's own throttle.
    plate("throttle_left", "left", -0.047, -0.182, 0.047, 0.102, legends=[L("THROTTLE", 0.0, 0.088, 0.0076), L("OPEN", -0.022, 0.048, 0.0066), L("IDLE", -0.022, -0.128, 0.0066), L("FRICTION", 0.0, -0.17, 0.0062)]),
    auto_plate("left_aft", "left", -0.047, -0.36, 0.047, -0.19, "TRIM / AUDIO", [("toggle", "AIL TRIM"), ("toggle", "RUD TRIM"), ("knob", "VOLUME"), ("knob", "SQUELCH"), ("green", "NEUTRAL"), ("toggle", "INTERCOM")], columns=2, lettering=0.0068),
    auto_plate("left_fore", "left", -0.047, 0.11, 0.047, 0.35, "PILOT", [("knob", "MAP LT"), ("toggle", "AIR"), ("toggle", "HEAT"), ("knob", "FLOOD")], columns=2, lettering=0.0068),
    # Right shelf: circuit breakers, with the right seat's own switches behind them.
    plate("breakers", "right", -0.047, -0.1, 0.047, 0.35, title="CIRCUIT BREAKERS", legends=[L(amps, -0.033 + i % 4 * 0.022, 0.303 - i // 4 * 0.082, 0.0066) for i, amps in enumerate(AMPS)]),
    auto_plate("right_aft", "right", -0.047, -0.35, 0.047, -0.108, "COPILOT", [("knob", "MAP LT"), ("knob", "FLOOD"), ("knob", "VOLUME"), ("toggle", "INTERCOM"), ("toggle", "AIR"), ("toggle", "HEAT")], columns=2, lettering=0.0068),
]
# Superellipses (station, half width, top, bottom, exponent) kept 1-2 cm inside the skin below the canopy rail.
HULL = [(1.2, 0.575, 0.54, -0.43, 2.0), (1.0, 0.592, 0.55, -0.448, 2.0), (0.9, 0.601, 0.555, -0.455, 2.0), (0.8, 0.61, 0.56, -0.458, 2.0), (0.6, 0.62, 0.56, -0.462, 2.0), (0.4, 0.622, 0.56, -0.466, 2.0), (0.2, 0.617, 0.56, -0.47, 2.0),
        (0.0, 0.608, 0.555, -0.47, 2.0), (-0.2, 0.598, 0.55, -0.458, 2.0), (-0.4, 0.586, 0.545, -0.445, 2.0), (-0.6, 0.564, 0.54, -0.432, 2.0), (-0.7, 0.55, 0.535, -0.425, 2.0), (-0.8, 0.533, 0.53, -0.42, 2.0)]
# Half width of the canopy's rear hoop at each height, for the bulkhead behind the seats.
BULKHEAD = [(0.2, 0.51), (0.27, 0.485), (0.33, 0.45), (0.39, 0.4), (0.45, 0.34), (0.5, 0.265), (0.54, 0.17), (0.56, 0.0)]
VIEWS = {
    "forward": (EYE, (-0.3, 1.0, 0.74), 68),
    "panel": (EYE, (-0.16, 0.8, 0.42), 50),
    "right": (EYE, (0.6, 0.75, 0.3), 68),
    "left": (EYE, (-0.75, 0.6, 0.35), 68),
    "down": (EYE, (-0.12, 0.42, 0.1), 74),
    "seats": ((0.0, 0.7, 1.05), (0.0, -0.3, 0.2), 74),
    "rear": ((-0.1, 0.4, 0.95), (0.1, -0.8, 0.3), 70),
}


def build(k):
    k.tub(HULL, SILL, [1.2 - i * 0.1 for i in range(21)])
    k.sill_rails(HULL, SILL, -0.79, 1.18, count=18)
    # Glareshield, running forward under the windshield.
    rows = [(0.778, 0.57, 0.657, 6.5), (0.784, 0.574, 0.667, 6.5), (0.81, 0.571, 0.672, 6.5), (0.92, 0.558, 0.662, 5.0), (1.06, 0.545, 0.63, 4.0), (1.2, 0.532, 0.592, 3.2), (1.34, 0.478, 0.55, 2.8), (1.46, 0.412, 0.505, 2.6)]
    arcs = [k.hood_arc(half, top, 0.24, y, exponent=exponent) for y, half, top, exponent in rows]
    k.emit("Glareshield", "cover", k.loft(arcs, reverse=True))
    under = [k.hood_arc(half, top, 0.24, y, exponent=6.5) for y, half, top in ((0.838, 0.558, 0.63), (0.81, 0.562, 0.64), (0.783, 0.566, 0.648))]
    k.emit("Glareshield_lip", "rubber", k.loft([*under, arcs[0]], reverse=True))
    for sign in (-1, 1):
        # Defrost outlets, a grip to climb in by, and blanks from the panel out to the wall.
        for i in range(2):
            x, y = sign * (0.15 + i * 0.17), 1.08
            z = 0.24 + 0.386 * (1 - (abs(x) / 0.542) ** 3.9) ** (1 / 3.9)
            k.emit("Defrost_frame", "metal_dark", k.box(x - 0.062, y - 0.014, z - 0.012, x + 0.062, y + 0.014, z + 0.004, chamfer=0.002))
            k.emit("Defrost_slot", "rubber", k.box(x - 0.056, y - 0.008, z, x + 0.056, y + 0.008, z + 0.0046))
        k.emit("Climb_grip", "metal", k.tube([(sign * 0.235, 0.86, 0.655), (sign * 0.235, 0.845, 0.695), (sign * 0.25, 0.842, 0.702), (sign * 0.35, 0.842, 0.7), (sign * 0.365, 0.845, 0.692), (sign * 0.365, 0.86, 0.65)], 0.0075, 8))
        k.emit("Panel_cheek", "paint", k.box(min(sign * 0.522, sign * 0.577), -0.2, -0.03, max(sign * 0.522, sign * 0.577), 0.05, -0.0008), k.FRAMES["main"])
    # Instruments.
    k.main_panel("main", PANEL_OUTLINE, balls=(STANDBY,))
    for entry in PLATES:
        k.plate(entry)
    k.gauges()
    k.clock(CLOCK)
    k.adi(STANDBY, "Standby_ADI", "Standby_ADI_ball")
    k.readout("PFD", "main", -0.3, DISPLAY_Y + 0.003, *SCREEN)
    k.readout("MFD", "main", 0.3, DISPLAY_Y + 0.003, *SCREEN)
    for sign in (-1, 1):
        parts.vent(k, k.at("main", sign * 0.487, 0.025), r=0.027)
    parts.compass(k, 0.0, 0.9, 0.699)
    k.emit("Compass_foot", "black", k.box(-0.018, 0.895, 0.652, 0.018, 0.93, 0.675, chamfer=0.003))
    # Knee space, floor and the wing spar crossing under the knees.
    k.emit("Knee_wall", "paint", ([(-0.5, 1.02, FLOOR), (0.5, 1.02, FLOOR), (0.56, 1.02, 0.45), (-0.56, 1.02, 0.45)], [(3, 2, 1, 0)], []))
    k.emit("Carpet", "carpet", k.rectangle(-0.485, -0.78, 0.485, 1.02, FLOOR, step=0.08))
    k.emit("Spar_cover", "paint", k.box(-0.5, 0.17, FLOOR - 0.001, 0.5, 0.43, FLOOR + 0.05, chamfer=0.012))
    for sign in (-1, 1):
        k.emit("Foot_mat", "rubber", k.box(sign * 0.285 - 0.18, 0.47, FLOOR - 0.001, sign * 0.285 + 0.18, 0.98, FLOOR + 0.006, chamfer=0.003))
        for i in range(8):
            k.emit("Mat_rib", "rubber", k.box(sign * 0.285 - 0.165, 0.5 + i * 0.035, FLOOR + 0.005, sign * 0.285 + 0.165, 0.514 + i * 0.035, FLOOR + 0.0095, chamfer=0.001))
        for i in range(3):
            k.emit("Well_wiring", "wire", k.tube([(sign * (0.12 + i * 0.05), 1.02, -0.12 + i * 0.03), (sign * (0.14 + i * 0.05), 0.985, 0.0), (sign * (0.16 + i * 0.05), 1.02, 0.16)], 0.0052, 6))
    # Centre console.
    k.emit("Console_body", "paint", k.box(-0.074, -0.3, FLOOR, 0.074, 1.02, CENTRE[2] - 0.0006, chamfer=0.006))
    k.emit("Console_top", "atlas", k.rectangle(-0.0715, -0.18, 0.0715, 0.54, 0.0, k.surface_uv("centre"), step=0.05), k.FRAMES["centre"])
    k.emit("Console_lid", "cushion", k.box(-0.07, -0.31, CENTRE[2] - 0.002, 0.07, 0.022, CENTRE[2] + 0.034, chamfer=0.014))
    slot = (0.068, 0.272)
    with k.placed(prefix="Copilot_"):
        parts.lever(k, "centre", -0.03, 0.1, slot, "Throttle", "knob", node="Throttle_power")
    parts.lever(k, "centre", 0.032, 0.245, slot, "Mixture", "red")
    parts.trim_wheel(k, -0.018, 0.13, CENTRE[2] - 0.028, 1, r=0.072)
    k.emit("Trim_well", "rubber", k.box(-0.036, -0.145, k.PLATE_Z - 0.001, 0.0, 0.005, k.PLATE_Z + 0.0012), k.FRAMES["centre"])
    # Side shelves.
    for sign, surface in ((-1, "left"), (1, "right")):
        k.console(surface, sign * 0.505, sign * 0.606, -0.13, 0.61, SIDE_TOP, FLOOR)
    parts.lever(k, "left", 0.014, -0.105, (-0.132, 0.068), "Throttle", "knob", node="Throttle_power")
    parts.breakers(k, "right", -0.033, 0.282, 0.022, 0.082, 4, 5)
    # Two seats, each with its own stick and pedals.
    for x, prefix in ((-0.3, ""), (0.3, "Copilot_")):
        with k.placed((x, 0.0, 0.0), prefix=prefix):
            k.pedals(0.11, 0.71, FLOOR + 0.008)
            k.stick(0.3, FLOOR + 0.05)
        k.crew_seat(x, 0.012, FLOOR, CUSHION, recline=5.0, arms=False, thigh=0.035)
    # Behind the seats: baggage shelf and the bulkhead under the canopy's rear hoop.
    k.emit("Baggage_shelf", "carpet", k.rectangle(-0.535, -0.8, 0.535, -0.4, 0.2, step=0.08))
    k.emit("Baggage_front", "paint", ([(-0.5, -0.4, FLOOR), (0.5, -0.4, FLOOR), (0.545, -0.4, 0.2), (-0.545, -0.4, 0.2)], [(0, 1, 2, 3)], []))
    ring = [(-half, -0.795, z) for z, half in BULKHEAD] + [(half, -0.795, z) for z, half in BULKHEAD[-2::-1]]
    k.emit("Rear_bulkhead", "paint", (ring, [tuple(range(len(ring)))[::-1]], []))
    k.emit("Rear_hatch", "cover", k.box(-0.2, -0.8, 0.235, 0.2, -0.785, 0.44, chamfer=0.006))
    for x in (-0.17, 0.17):
        for z in (0.262, 0.412):
            k.emit("Hatch_latch", "metal", k.transform(k.lathe([(0.009, 0.0), (0.009, 0.003), (0.0, 0.0042)], 10), k.Matrix.Translation((x, -0.785, z)) @ k.Matrix.Rotation(-1.5707963, 4, "X")))
    for i in range(6):
        k.emit("Cargo_net", "webbing", k.strap([(-0.36 + i * 0.144, -0.41, 0.203), (-0.36 + i * 0.144, -0.77, 0.203)], 0.012, 0.002))
    for y in (-0.48, -0.59, -0.7):
        k.emit("Cargo_net", "webbing", k.strap([(-0.44, y, 0.2045), (0.44, y, 0.2045)], 0.012, 0.002, (0.0, 0.0, 1.0)))
    canopy(k)
    parts.fire_bottle(k, 0.0, -0.36, FLOOR)
    k.jettison_handle(-0.575, -0.3, 0.12, -1)
    k.map_case(0.565, -0.28, 0.08, 1)


def canopy(k):
    """Padded frames round each pane, two grab handles on the front hoop and the latch at its top."""
    owner, still = k.node("Canopy_attached", k.Matrix.Identity(4)), k.Matrix.Identity(4)
    for pane in ("Glass_Windshield", "Glass_Cabin_Left", "Glass_Cabin_Right"):
        k.pane_frame(MODEL, pane, owner)
    hoop = [p for p in k.glazing_outline(MODEL, "Glass_Windshield", 1.0) if p.y < 0.715]
    centre = k.Vector((0.0, 0.0, 0.6))
    for sign in (-1, 1):
        low, high = (min((p for p in hoop if p.x * sign > 0), key=lambda p: abs(p.z - z)) for z in (0.62, 0.79))
        ends = []
        for p in (low, high):
            inward = k.Vector((centre.x - p.x, 0.0, centre.z - p.z)).normalized()
            foot = k.Vector((p.x, 0.682, p.z)) + inward * 0.013
            ends.append((foot, foot + inward * 0.042))
            k.emit("Canopy_grip_foot", "metal_dark", k.lathe([(0.015, 0.0), (0.015, 0.005), (0.01, 0.008), (0.0, 0.008)], 14), k.Matrix.Translation(foot) @ inward.to_track_quat("Z", "Y").to_matrix().to_4x4(), owner)
        (a, b), (d, c) = ends
        k.emit("Canopy_grip", "metal", k.tube([a, a.lerp(b, 0.75), b.lerp(c, 0.12), b.lerp(c, 0.88), d.lerp(c, 0.75), d], 0.0075, 8), still, owner)
        k.emit("Canopy_grip_sleeve", "rubber", k.tube([b.lerp(c, 0.2), b.lerp(c, 0.8)], 0.0105, 10), still, owner)
    # Under the front of the spine, where either pilot can reach it.
    top = max(p.z for p in hoop) - 0.02
    k.emit("Canopy_latch_plate", "metal_dark", k.box(-0.032, 0.6, top - 0.012, 0.032, 0.7, top + 0.012, chamfer=0.004), still, owner)
    k.emit("Canopy_latch_pivot", "metal", k.lathe([(0.016, 0.0), (0.016, 0.012), (0.011, 0.016), (0.0, 0.016)], 18), k.Matrix.Translation((0.0, 0.675, top - 0.01)) @ k.Matrix.Rotation(math.pi, 4, "X"), owner)
    k.emit("Canopy_latch_lever", "red", k.box(-0.0085, 0.575, top - 0.029, 0.0085, 0.68, top - 0.02, chamfer=0.003), still, owner)
    k.emit("Canopy_latch_knob", "red", k.box(-0.012, 0.56, top - 0.034, 0.012, 0.588, top - 0.015, chamfer=0.005), still, owner)
