"""Heron UT-9 flight deck: two crew, three glass displays with standby dials, and a single-turboprop quadrant.

Everything is in real metres in the airframe's own frame; the game flies the Heron at its exported size.
"""
import re

import light_parts as parts
from layout import *  # noqa: F401,F403
from layout import SCALES as STANDARD

ID = "heron"
MODEL = "public/assets/heron-ut9.glb"
SCALE = 1.0
DETAIL = 2
COMPASS = True
NO_HSI = True
FLOOR = -0.512
SILL = 0.0
# The pilot's eye in src/aircraft/pilot.ts, in kit axes.
EYE = (-0.4, 1.0, 0.56)
PANEL = (0.0, 1.72, 0.05)
PEDESTAL = (0.0, 1.39, -0.293)
# In knots: rotation, approach and stall from the game's flight profile, then the limits on the standby dial.
YOKE_CARD = [("VR", "80"), ("VREF", "81"), ("VS", "73"), ("VFE", "125"), ("VMO", "175")]
OVERHEAD = (0.0, 0.89, 0.766)
KNEE_WALL = 1.98
BULKHEAD = 0.5
BACKLIT = ("overhead",)
PANEL_PAINT = (70, 72, 76)
PLATE_PAINT = (25, 26, 28)
MATERIALS = {
    "paint": ((62, 64, 68), 0.1, 0.55, {}),
    "paint_dark": ((156, 154, 148), 0.0, 0.76, {}),
    "cover": ((36, 37, 40), 0.0, 0.82, {}),
    "cushion": ((36, 48, 70), 0.0, 0.62, {}),
    "fabric": ((176, 108, 64), 0.0, 0.7, {}),
    "webbing": ((52, 55, 60), 0.0, 0.92, {}),
    "liner": ((206, 203, 194), 0.0, 0.78, {}),
    "carpet": ((46, 50, 58), 0.0, 0.96, {}),
}
SCALES = {
    **STANDARD,
    "airspeed": needle(
        [[0, 0], [40, 18], [220, 330]],
        major=[40, 60, 80, 100, 120, 140, 160, 180, 200, 220], minor=[50, 70, 90, 110, 130, 150, 170, 190, 210],
        labels={40: "40", 80: "80", 120: "120", 160: "160", 200: "200"},
        title="AIRSPEED", sub="KNOTS", arcs=[(73, 175, (70, 220, 90)), (175, 220, (235, 60, 50))],
    ),
    "torque": needle(
        sweep(0, 120, 20, -135, 135),
        major=[0, 20, 40, 60, 80, 100, 120], minor=[10, 30, 50, 70, 90, 110],
        labels={0: "0", 20: "2", 40: "4", 60: "6", 80: "8", 100: "10", 120: "12"},
        title="TORQUE", sub="% X 10", arcs=[(10, 100, (70, 220, 90)), (100, 120, (235, 60, 50))],
    ),
    "itt": needle(
        [[200, -135], [1000, 135]],
        major=[200, 400, 600, 800, 1000], minor=[300, 500, 700, 900],
        labels={200: "2", 400: "4", 600: "6", 800: "8", 1000: "10"},
        title="ITT", sub="C X 100", arcs=[(400, 805, (70, 220, 90)), (805, 1000, (235, 60, 50))],
    ),
    "flaps": needle(
        [[0, -90], [100, 60]],
        major=[0, 50, 100], minor=[25, 75],
        labels={0: "UP", 50: "15", 100: "30"},
        title="FLAPS", sub="DEGREES",
    ),
}
DIAL_SIZES = {"airspeed": 224, "altimeter": 224, "torque": 192, "itt": 192, "flaps": 192}
SURFACES = {
    "main": dict(scale=1380, x0=-0.71, x1=0.71, y0=-0.345, y1=0.2, left=0, top=0),
    "pedestal": dict(scale=1200, x0=-0.1, x1=0.1, y0=-0.33, y1=0.33, left=0, top=1256),
    "overhead": dict(scale=1200, x0=-0.2, x1=0.2, y0=-0.1, y1=0.1, left=248, top=1808),
}
BINS = [dict(x0=0, x1=820, x=0, y=560, row=0, y1=1250), dict(x0=1116, x1=2048, x=1116, y=560, row=0, y1=1800), dict(x0=248, x1=1108, x=248, y=1256, row=0, y1=1800)]
FRAMES = {"main": ("panel", PANEL, 8.0), "pedestal": ("flat", PEDESTAL), "overhead": ("overhead", OVERHEAD)}
# The old liner is cut away ahead of the new frame behind the seats; its cabin carries on aft of it.
CARVE = dict(min=(-0.9, -0.62, -4.1), max=(0.9, 0.9, -0.49), keep=re.compile(r"^(Fuselage|Windshield|Crew_window_(Left|Right)|Cabin_window_(Left|Right)_1)$"), touching=True)
REPLACES = ("Instrument_panel", "Display_bezel_-0.42", "Display_bezel_0", "Display_bezel_0.42", "Panel_support_-0.61", "Panel_support_0.61", "Throttle_pedestal", "Throttle_lever", "Throttle_handle", "Windshield_post",
            *(f"Yoke_{part}_{x}" for part in ("column", "crossbar") for x in ("-0.4", "0.4")), *(f"Yoke_grip_{x}_{side}" for x in ("-0.4", "0.4") for side in ("-1", "1")),
            *(f"Seat_{part}_0_{side}" for part in ("cushion", "back", "pedestal") for side in ("-1", "1")))
REVIEW_HIDE = (*REPLACES, "Window_frames")

PANEL_OUTLINE = [(-0.7, 0.198), (0.7, 0.198), (0.7, -0.2), (0.1, -0.2), (0.1, -0.34), (-0.1, -0.34), (-0.1, -0.2), (-0.7, -0.2)]
DISPLAY_Y = 0.036
SCREEN = (0.211, 0.158)
STANDBY = dict(x=0.0, y=-0.134, r=0.0385)
CLOCK = dict(x=-0.626, y=0.085, r=0.036)
GAUGES = [
    ("standby_airspeed", "airspeed", -0.1, -0.134, 0.0405, "main"),
    ("standby_altimeter", "altimeter", 0.1, -0.134, 0.0405, "main"),
    ("torque", "torque", 0.2, 0.09, 0.034, "main"),
    ("itt", "itt", 0.2, 0.001, 0.034, "main"),
    ("flaps", "flaps", 0.626, 0.085, 0.036, "main"),
]


def alert(x, y, face, node=None, colour="annunciator"):
    return button(x, y, face=face, w=0.054, h=0.0165, node=node, colour=colour)


PLATES = [
    # Under the glareshield: warnings, autopilot, then the right seat's own lights.
    plate("alerts", "main", -0.548, 0.146, -0.156, 0.194, controls=[
        button(-0.517, 0.17, face="MASTER|WARNING", w=0.05, h=0.034, node="Lamp_master_warning", colour="redbutton"),
        button(-0.459, 0.17, face="MASTER|CAUTION", w=0.05, h=0.034, node="Lamp_master", colour="amberbutton"),
        *(alert(-0.396 + i * 0.0585, 0.1795 - j * 0.019, face, node) for (i, j), (face, node) in zip(((i, j) for j in range(2) for i in range(4)), (
            ("OIL PRESS", "Lamp_oil"), ("GEN OFF", "Lamp_generator"), ("LOW FUEL", "Lamp_fuel_low"), ("STALL", "Lamp_stall"), ("CHIP DET", None), ("DOOR OPEN", None), ("ICE DET", None), ("BOOST ON", None)))),
    ]),
    auto_plate("autopilot", "main", -0.148, 0.146, 0.148, 0.194, "", [("knob", "HDG"), ("HDG", ""), ("NAV", ""), ("APR", ""), ("AP", ""), ("YD", ""), ("FD", ""), ("ALT", ""), ("VS", ""), ("IAS", ""), ("knob", "ALT")], columns=11, lettering=0.006),
    plate("alerts_right", "main", 0.156, 0.146, 0.548, 0.194, legends=[L("ELT", 0.2, 0.158, 0.0062), L("FLIGHT HOURS", 0.31, 0.183, 0.0062), L("02184.6", 0.31, 0.165, 0.0125)], controls=[
        guarded(0.2, 0.174), button(0.396, 0.17, face="LAMP|TEST", w=0.036, h=0.03),
        button(0.459, 0.17, face="MASTER|CAUTION", w=0.05, h=0.034, node="Copilot_Lamp_master", colour="amberbutton"),
        button(0.517, 0.17, face="MASTER|WARNING", w=0.05, h=0.034, node="Copilot_Lamp_master_warning", colour="redbutton"),
    ]),
    # Three displays, with the audio panel and the standby engine dials between them.
    glass_unit("pfd_left", "main", -0.4, DISPLAY_Y, "PRIMARY FLIGHT"),
    auto_plate("audio", "main", -0.246, -0.068, -0.154, 0.14, "AUDIO", [("COM1", ""), ("COM2", ""), ("NAV1", ""), ("NAV2", ""), ("DME", ""), ("ADF", ""), ("MKR", ""), ("SPKR", ""), ("knob", "PILOT"), ("knob", "CREW")], columns=2, lettering=0.0062),
    glass_unit("mfd", "main", 0.0, DISPLAY_Y, "MULTI FUNCTION"),
    glass_unit("pfd_right", "main", 0.4, DISPLAY_Y, "PRIMARY FLIGHT"),
    # Switch rows either side of the standby instruments.
    auto_plate("electrical", "main", -0.695, -0.194, -0.43, -0.074, "ELECTRICAL / LIGHTS", [
        ("guard", "BATTERY"), ("toggle", "GEN"), ("toggle", "ALTNR"), ("toggle", "AVION 1"), ("toggle", "AVION 2"), ("toggle", "EXT PWR"),
        ("toggle", "NAV"), ("toggle", "STROBE"), ("toggle", "BEACON"), ("toggle", "LANDING"), ("toggle", "TAXI"), ("toggle", "WING")], columns=6, lettering=0.0064),
    auto_plate("engine", "main", -0.425, -0.194, -0.156, -0.074, "ENGINE START", [
        ("guard", "STARTER"), ("toggle", "IGNITION"), ("toggle", "BOOST"), ("toggle", "INERT SEP"), ("guard", "EMER PWR"),
        ("green", "IGN ON"), ("green", "START"), ("green", "BOOST"), ("lamp", "BYPASS"), ("lamp", "EMER")], columns=5, lettering=0.0064),
    auto_plate("ice", "main", 0.156, -0.194, 0.425, -0.074, "ICE PROTECTION", [
        ("toggle", "WSHLD"), ("toggle", "PROP"), ("toggle", "BOOTS"), ("toggle", "PITOT"), ("toggle", "STALL HT"),
        ("rotary", "CYCLE"), ("green", "PROP"), ("green", "BOOTS"), ("green", "PITOT"), ("lamp", "ICE")], columns=5, lettering=0.0064),
    auto_plate("comfort", "main", 0.43, -0.194, 0.695, -0.074, "CABIN AIR", [
        ("rotary", "TEMP"), ("rotary", "FAN"), ("toggle", "BLEED"), ("toggle", "VENT"), ("toggle", "DEFROST"),
        ("knob", "CABIN LT"), ("knob", "FLOOD"), ("toggle", "BELTS"), ("toggle", "NO SMKG"), ("toggle", "CARGO LT")], columns=5, lettering=0.0064),
    # The drop below the panel: flap lever and pull handles.
    plate("flap", "main", -0.095, -0.335, -0.003, -0.204, title="WING FLAPS", legends=[L("UP", -0.03, -0.246, 0.0068), L("15", -0.03, -0.275, 0.0068), L("30", -0.03, -0.304, 0.0068)]),
    plate("handles", "main", 0.003, -0.335, 0.095, -0.204, controls=[pull(0.027, -0.24, colour="yellow"), pull(0.071, -0.24, colour="yellow")],
          legends=[L("PARK", 0.027, -0.264, 0.0062), L("BRAKE", 0.027, -0.2715, 0.0062), L("FUEL", 0.071, -0.264, 0.0062), L("SHUTOFF", 0.071, -0.2715, 0.0062), L("PULL TO SET", 0.049, -0.315, 0.0066)]),
    # Pedestal.
    auto_plate("dimming", "pedestal", -0.095, 0.175, 0.095, 0.295, "DIMMING", [("knob", "PANEL"), ("knob", "GLASS"), ("knob", "FLOOD"), ("knob", "MAP")], columns=4, lettering=0.0064),
    plate("quadrant", "pedestal", -0.095, -0.125, 0.095, 0.17, legends=[
        L("POWER", -0.056, 0.152, 0.0074), L("PROP", 0.0, 0.152, 0.0074), L("FUEL", 0.056, 0.152, 0.0074),
        L("MAX", -0.056, 0.127, 0.006), L("MAX RPM", 0.0, 0.127, 0.006), L("RUN", 0.056, 0.127, 0.006),
        L("IDLE", -0.056, -0.113, 0.006), L("FEATHER", 0.0, -0.113, 0.006), L("CUTOFF", 0.056, -0.113, 0.006)]),
    auto_plate("trim", "pedestal", -0.095, -0.325, 0.095, -0.13, "TRIM", [("rotary", "RUDDER"), ("rotary", "AILERON"), ("toggle", "ELEV NORM"), ("green", "TAKEOFF"), ("knob", "FRICTION"), ("toggle", "STBY FLAP")], columns=2, lettering=0.0068),
    # Overhead: the wing tank selectors.
    plate("tanks", "overhead", -0.195, -0.095, 0.195, 0.095, title="FUEL TANK SELECTORS", colour="black", legends=[L("LEFT", -0.08, -0.05, 0.0095), L("RIGHT", 0.08, -0.05, 0.0095), L("BOTH ON FOR TAKEOFF AND LANDING", 0.0, -0.08, 0.0068), L("ON", -0.08, 0.05, 0.007), L("ON", 0.08, 0.05, 0.007), L("OFF", -0.034, 0.0, 0.007), L("OFF", 0.126, 0.0, 0.007)],
          controls=[rotary(-0.08, 0.0, r=0.023), rotary(0.08, 0.0, r=0.023), toggle(-0.165, 0.0), toggle(0.165, 0.0)]),
]
# Superellipses (station, half width, top, bottom, exponent) fitted to plane sections of the cabin, 11-14 mm RMS.
HULL = [(2.3, 0.685, 0.38, -0.6, 3.4), (2.2, 0.7, 0.41, -0.603, 3.4), (2.1, 0.709, 0.438, -0.604, 3.4), (2.0, 0.726, 0.47, -0.603, 3.5), (1.9, 0.746, 0.507, -0.603, 3.5), (1.8, 0.763, 0.543, -0.603, 3.5), (1.7, 0.779, 0.579, -0.603, 3.5),
        (1.6, 0.792, 0.613, -0.604, 3.5), (1.5, 0.802, 0.648, -0.604, 3.5), (1.4, 0.81, 0.681, -0.603, 3.5), (1.3, 0.818, 0.711, -0.603, 3.5), (1.2, 0.826, 0.744, -0.604, 3.5), (1.1, 0.838, 0.769, -0.604, 3.5),
        (1.0, 0.846, 0.779, -0.602, 3.5), (0.9, 0.853, 0.792, -0.603, 3.5), (0.8, 0.857, 0.806, -0.603, 3.5), (0.7, 0.859, 0.816, -0.603, 3.5), (0.6, 0.859, 0.82, -0.601, 3.6), (0.5, 0.859, 0.823, -0.601, 3.6), (0.4, 0.859, 0.824, -0.602, 3.6)]
GLAZING = ["Windshield", "Crew_window_Left", "Crew_window_Right"]
VIEWS = {
    "forward": (EYE, (-0.4, 2.0, 0.29), 68),
    "seat": (EYE, (-0.25, 1.72, 0.2), 68),
    "panel": (EYE, (-0.16, 1.8, 0.06), 50),
    "right": (EYE, (0.55, 1.62, 0.2), 68),
    "left": (EYE, (-0.85, 1.35, 0.2), 68),
    "pedestal": (EYE, (0.02, 1.5, -0.26), 60),
    "overhead": (EYE, (0.0, 1.05, 0.8), 80),
    "rear": ((0.0, 1.6, 0.4), (0.0, 0.3, 0.05), 78),
}


def flap_lever(k, x, y):
    """A flap-shaped handle rocking in a gate; the game turns it with the flaps."""
    frame = k.at("main", x, y, k.PLATE_Z)
    k.emit("Flap_gate", "rubber", k.box(-0.006, -0.038, -0.0005, 0.006, 0.038, 0.0012, chamfer=0.0003), frame)
    for sign in (-1, 1):
        k.emit("Flap_gate_lip", "metal_dark", k.box(sign * 0.0085 - 0.0025, -0.041, -0.0005, sign * 0.0085 + 0.0025, 0.041, 0.0028, chamfer=0.0006), frame)
    owner = k.node("Flap_handle", frame)
    k.emit("Flap_arm", "metal", k.box(-0.0035, -0.004, -0.002, 0.0035, 0.004, 0.05, chamfer=0.001), frame, owner)
    section = [(-0.013, 0.044), (0.013, 0.044), (0.011, 0.056), (0.0025, 0.076), (-0.0025, 0.076), (-0.011, 0.056)]
    across = k.Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    k.emit("Flap_paddle", "white", k.merge(k.transform(k.prism(section, -0.019, 0.019), across), k.transform(k.prism([(-u, v) for u, v in section], -0.019, 0.019), across @ k.Matrix.Rotation(3.14159265, 4, "Y") )), frame, owner)


def build(k):
    # Shell: the tub to the window sill, then the liner over the top with the real windows cut out.
    k.tub(HULL, SILL, [2.24 - i * 0.12 for i in range(15)])
    windows = [k.glazing_outline(MODEL, name, SCALE) for name in GLAZING]
    k.windowed_liner(HULL, SILL, [BULKHEAD + i * 0.02 for i in range(88)], windows, shrink=0.013)
    for outline in windows:
        k.window_frame(HULL, outline, trim=0.03)
    # The post down the middle of the windshield, just inside the glass.
    roof = lambda y: k._surface(HULL, y, k.TAU / 4, 0.014)[2]
    post = [2.21 - i * 0.05 for i in range(24)]
    k.emit("Windshield_centre_post", "cover", k.loft([[(-0.026, y, roof(y)), (-0.015, y, roof(y) - 0.026), (0.015, y, roof(y) - 0.026), (0.026, y, roof(y))] for y in post]))
    parts.hoop(k, HULL, "Cabin_frame", "paint_dark", BULKHEAD - 0.05, BULKHEAD + 0.012, reach=0.065)
    parts.hoop(k, HULL, "Cabin_frame_trim", "cover", BULKHEAD - 0.012, BULKHEAD + 0.018, reach=0.072)
    # Glareshield: a square lip over the panel, sloping up to the foot of the windshield.
    wide = lambda y, z: k.hull_half(HULL, z, y) + 0.004
    rows = [(1.69, 0.27, 7.0), (1.696, 0.281, 7.0), (1.72, 0.288, 7.0), (1.86, 0.303, 5.2), (1.98, 0.338, 4.0), (2.1, 0.374, 3.2), (2.21, 0.398, 3.0)]
    arcs = [k.hood_arc(wide(y, 0.12), top, 0.1, y, exponent=exponent) for y, top, exponent in rows]
    k.emit("Glareshield", "cover", k.loft(arcs, reverse=True))
    under = [k.hood_arc(wide(y, 0.12) - 0.004, top, 0.08, y, exponent=7.0) for y, top in ((1.756, 0.244), (1.72, 0.25), (1.694, 0.258))]
    k.emit("Glareshield_lip", "rubber", k.loft([*under, arcs[0]], reverse=True))
    for sign in (-1, 1):
        # Defrost outlets along the glareshield, and blanks from the panel out to the wall.
        for i in range(3):
            x, y = sign * (0.16 + i * 0.15), 1.98
            z = 0.1 + 0.238 * (1 - (abs(x) / wide(y, 0.12)) ** 4.0) ** 0.25
            k.emit("Defrost_frame", "metal_dark", k.box(x - 0.055, y - 0.014, z - 0.012, x + 0.055, y + 0.014, z + 0.004, chamfer=0.002))
            k.emit("Defrost_slot", "rubber", k.box(x - 0.049, y - 0.008, z, x + 0.049, y + 0.008, z + 0.0046))
        k.emit("Panel_cheek", "paint", k.box(min(sign * 0.698, sign * 0.775), -0.2, -0.03, max(sign * 0.698, sign * 0.775), 0.11, -0.0008), k.FRAMES["main"])
    # Instruments.
    k.main_panel("main", PANEL_OUTLINE, balls=(STANDBY,))
    for entry in PLATES:
        k.plate(entry)
    k.gauges()
    k.clock(CLOCK)
    k.adi(STANDBY, "Standby_ADI", "Standby_ADI_ball")
    k.readout("PFD", "main", -0.4, DISPLAY_Y + 0.003, *SCREEN)
    k.readout("MFD", "main", 0.0, DISPLAY_Y + 0.003, *SCREEN)
    with k.placed(prefix="Copilot_"):
        k.readout("PFD", "main", 0.4, DISPLAY_Y + 0.003, *SCREEN)
    for sign in (-1, 1):
        parts.vent(k, k.at("main", sign * 0.626, -0.014), r=0.028)
    flap_lever(k, -0.055, -0.275)
    parts.compass(k, 0.0, 1.44, 0.6)
    k.emit("Compass_arm", "black", k.box(-0.007, 1.452, 0.622, 0.007, 1.468, 0.64, chamfer=0.002))
    # Below the panel: knee space, floor and the pedestal column.
    k.emit("Knee_wall", "paint", ([(-0.72, KNEE_WALL, FLOOR), (0.72, KNEE_WALL, FLOOR), (0.72, KNEE_WALL, -0.1), (-0.72, KNEE_WALL, -0.1)], [(3, 2, 1, 0)], []))
    k.emit("Pedestal_body", "paint", k.box(-0.1, 1.05, FLOOR, 0.1, 1.7, PEDESTAL[2] - 0.0006, chamfer=0.006))
    k.emit("Pedestal_neck", "paint", k.box(-0.0995, 1.69, FLOOR, 0.0995, KNEE_WALL + 0.01, -0.16))
    k.emit("Pedestal_top", "atlas", k.rectangle(-0.098, -0.33, 0.098, 0.3, 0.0, k.surface_uv("pedestal"), step=0.05), k.FRAMES["pedestal"])
    k.emit("Carpet", "carpet", k.rectangle(-0.66, BULKHEAD - 0.05, 0.66, KNEE_WALL, FLOOR, step=0.08))
    for sign in (-1, 1):
        k.emit("Foot_mat", "rubber", k.box(sign * 0.4 - 0.2, 1.32, FLOOR - 0.001, sign * 0.4 + 0.2, 1.95, FLOOR + 0.006, chamfer=0.003))
        for i in range(9):
            k.emit("Mat_rib", "rubber", k.box(sign * 0.4 - 0.18, 1.36 + i * 0.045, FLOOR + 0.005, sign * 0.4 + 0.18, 1.375 + i * 0.045, FLOOR + 0.0095, chamfer=0.001))
        for i in range(3):
            path = [(sign * (0.13 + i * 0.05), KNEE_WALL, -0.42 + i * 0.03), (sign * (0.15 + i * 0.05), KNEE_WALL - 0.035, -0.32), (sign * (0.17 + i * 0.05), KNEE_WALL, -0.2)]
            k.emit("Well_wiring", "wire", k.tube(path, 0.0052, 6))
    # Engine controls. The power lever is the one the game moves.
    slot = (-0.1, 0.115)
    parts.lever(k, "pedestal", -0.056, -0.04, slot, "Power", "knob", node="Throttle_power")
    parts.lever(k, "pedestal", 0.0, 0.085, slot, "Prop", "blue")
    parts.lever(k, "pedestal", 0.056, 0.085, slot, "Condition", "red")
    for sign in (-1, 1):
        parts.trim_wheel(k, sign * 0.101, 1.185, -0.37, sign)
    parts.fire_bottle(k, 0.0, 1.002, FLOOR)
    # Two crew stations.
    for x, side, prefix in ((-0.4, "left", ""), (0.4, "right", "Copilot_")):
        with k.placed((x, 0.0, 0.0), prefix=prefix):
            k.pedals(0.12, 1.8, FLOOR - 0.065)
        k.yoke(side, x, 1.582, FLOOR, 0.466)
        k.crew_seat(x, 1.02, FLOOR, -0.299)
    # Doors, side panels and roof.
    for sign in (-1, 1):
        parts.wall_patch(k, HULL, "Door_panel", "cover", sign, 0.6, 1.42, -0.44, -0.03)
        parts.wall_patch(k, HULL, "Door_inlay", "liner", sign, 0.66, 1.36, -0.25, -0.07, thick=0.019)
        wall = lambda y, z: sign * (parts.wall_x(k, HULL, y, z, 0.014) - 0.012)
        x = wall(1.0, -0.2)
        k.emit("Arm_rest", "cushion", k.box(min(x + sign * 0.02, x - sign * 0.055), 0.76, -0.19, max(x + sign * 0.02, x - sign * 0.055), 1.12, -0.145, chamfer=0.014))
        x = wall(1.25, -0.12)
        k.emit("Door_handle_plate", "metal_dark", k.box(min(x + sign * 0.012, x - sign * 0.012), 1.2, -0.155, max(x + sign * 0.012, x - sign * 0.012), 1.32, -0.095, chamfer=0.003))
        k.emit("Door_handle", "metal", k.box(min(x - sign * 0.01, x - sign * 0.032), 1.18, -0.135, max(x - sign * 0.01, x - sign * 0.032), 1.27, -0.117, chamfer=0.006))
        k.map_case(wall(1.0, -0.36), 0.98, -0.36, sign)
        k.breaker_panel(sign * (parts.wall_x(k, HULL, 1.62, -0.1) - 0.004), 1.6, -0.1, sign)
        k.emit("Grab_handle", "cover", k.tube([(sign * 0.73, 1.0, 0.63), (sign * 0.665, 1.0, 0.585), (sign * 0.655, 0.93, 0.585), (sign * 0.655, 0.8, 0.59), (sign * 0.665, 0.73, 0.59), (sign * 0.75, 0.73, 0.64)], 0.011, 10))
        parts.sun_visor(k, sign * 0.3, 1.075, 0.71)
    frame = k.FRAMES["overhead"]
    k.emit("Overhead_case", "cover", k.box(-0.21, -0.11, -0.05, 0.21, 0.11, -0.0006, chamfer=0.008), frame)
    for x in (-0.17, 0.17):
        k.emit("Reading_light", "white", k.lathe([(0.014, -0.002), (0.014, 0.006), (0.009, 0.011), (0.0, 0.011)], 16), frame @ k.Matrix.Translation((x, 0.058, k.PLATE_Z)))
