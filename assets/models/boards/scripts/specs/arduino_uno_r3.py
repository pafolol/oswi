"""Arduino Uno R3. Header pin positions come from the app catalog (they are binding), the rest follows the real board."""
import boardlib as BL
from boardlib import NC, P

PWM = {3, 5, 6, 9, 10, 11}


def make():
    b = BL.Board("arduino-uno-r3", "Arduino Uno R3", 68.6, 53.4, r=1.6, mask="teal", finish="tin", io_max=5.5)
    entry = BL.existing_entry(b.id)
    top, bot = [], []
    for p in entry["pins"]:
        x, _, z = p["position"]
        n = p["name"]
        lab = ("~" if n[0] == "D" and int(n[1:]) in PWM else "") + n[1:] if n[0] == "D" else n.rstrip("2") if n.startswith("GND") else n
        (top if z < 0 else bot).append((P(n, p["kind"], lab), x, -z))
    top.sort(key=lambda t: t[1])
    bot.sort(key=lambda t: t[1])
    mil = lambda m: (m - 1350) * 0.0254
    top += [(NC(lab), mil(m), top[0][2]) for lab, m in (("SCL", 740), ("SDA", 840), ("AREF", 940), ("GND", 1040))]
    bot += [(NC(lab), mil(m), bot[0][2]) for lab, m in (("", 1100), ("IOREF", 1200), ("RESET", 1300))]
    top.sort(key=lambda t: t[1])
    bot.sort(key=lambda t: t[1])
    b.header("female_up", top, lab=(0, -1, 1.75, 90, 1.0), inward=(0, -1), stub=5.4)
    b.header("female_up", bot, lab=(0, 1, 1.75, 90, 1.0), inward=(0, 1), stub=5.4)
    # ICSP headers (not catalog pins)
    b.header("male_up", [(NC(), 29.85 + 2.54 * i, -1.27 + 2.54 * j) for j in range(3) for i in range(2)], catalog=False, pad=1.7)
    b.header("male_up", [(NC(), -21.6 + 2.54 * i, 17.6 + 2.54 * j) for j in range(2) for i in range(3)], catalog=False, pad=1.7)
    for (x, y) in ((-19.05, 24.13), (-20.32, -24.13), (31.75, -19.05), (31.75, 8.89)):
        b.hole(x, y, 3.2)

    b.add("usb_b", -34.5, 12.2)
    b.add("barrel", -30.1, -18.6)
    b.add("dip", 9.0, -9.6, n=28, label=[("ATMEGA328P-PU", 2.3), ("2146 TW", 1.5)])
    b.add("ic", -11.5, 9.0, 0, size=(5.0, 5.0, 0.9), nx=8, ny=8, pitch=0.5, style="qfn", label=[("MEGA16U2", 0.62), ("-MU 2140", 0.5)])
    b.add("hc49", -19.5, 4.0, 90)
    b.add("blk", 2.6, -2.2, 0, size=(3.2, 1.3, 1.0), end=0.45, color="ceramic")
    b.add("sot223", -24.5, -4.5, 90, label=[("1117-5", 0.85), ("N1AG", 0.7)])
    b.add("ecap", -14.5, -13.2, 0)
    b.add("ecap", -14.5, -5.8, 0)
    b.add("sod", -22.5, -11.0, 0)
    b.add("blk", -15.2, 2.0, 90, size=(4.6, 3.2, 1.0), end=0.6, color="substrate")
    b.add("tact6", -30.0, 23.0, 0, color="red")
    b.add("ic", -4.5, -1.5, 0, size=(4.9, 3.9, 1.4), nx=4, pitch=1.27, lead=1.05, label=[("LMV358", 0.7), ("A148", 0.6)])
    b.add("ic", -10.5, 1.6, 0, size=(2.9, 1.6, 1.0), nx=3, pitch=0.95, lead=0.6, dot=False)
    b.add("sot23", -9.2, -2.6, 90)
    for (x, y, col, s) in ((-3.6, 17.3, "orange", "L"), (-3.6, 14.4, "yellow", "TX"), (-3.6, 11.9, "yellow", "RX"), (22.5, 13.6, "green", "ON")):
        b.add("led", x, y, 0, color=col)
        b.add("r0603", x + 3.1, y, 0)
        b.text(s, x - 2.2, y, 0.95)
    for (t, x, y, r) in (("c0603", -16.5, 13.5, 90), ("c0603", -7.6, 4.6, 0), ("r0603", -14.6, 16.2, 0), ("r0603", -11.4, 16.2, 0),
                         ("c0603", -6.6, 8.2, 90), ("c0805", -9.3, -9.6, 90), ("c0603", -3.2, 3.4, 0), ("r0603", 6.0, -2.2, 0),
                         ("c0603", 5.0, 1.2, 90), ("r0603", 7.2, 1.2, 90), ("c0603", 27.0, 10.6, 0), ("r0603", 25.5, -5.0, 0),
                         ("c0603", -17.2, -1.4, 90), ("c0603", 18.4, 13.6, 0), ("r0603", 14.6, 13.6, 0),
                         ("c0805", -27.6, -10.6, 90), ("c0603", 12.0, 1.4, 0), ("r0603", 16.0, 1.4, 0)):
        b.add(t, x, y, r)
    # resistor networks
    for (x, y) in ((4.6, 14.6), (4.6, 11.0)):
        b.add("blk", x, y, 90, size=(1.6, 3.2, 0.55), end=0.35, color="epoxy")

    b.text("UNO", 12.5, 7.4, 4.2, bold=True)
    b.text("R3", 24.0, 6.2, 1.8, bold=True)
    b.text("DIGITAL (PWM~)", 5.0, 17.4, 1.15, bold=True)
    b.line([(-14.8, 18.5), (-3.0, 18.5)], 0.15)
    b.line([(13.0, 18.5), (25.2, 18.5)], 0.15)
    b.text("ANALOG IN", 6.4, -17.2, 1.15, bold=True)
    b.line([(-0.8, -16.0), (13.6, -16.0)], 0.15)
    b.text("POWER", -8.9, -18.3, 0.9, bold=True)
    b.text("16 MHz", 2.6, -0.5, 0.7)
    b.text("ICSP", 31.1, 5.9, 0.95)
    b.text("RESET", -30.0, 18.4, 0.9)
    b.text("ICSP2", -19.0, 14.9, 0.85)
    b.text("Arduino Uno R3", 6.0, 3.0, 2.6, bold=True, side="bottom")
    b.text("ATmega328P  /  16 MHz  /  5 V logic", 6.0, -1.6, 1.2, bold=True, side="bottom")
    b.line([(-14.0, 6.4), (26.0, 6.4)], 0.18, side="bottom")
    b.line([(-14.0, -4.2), (26.0, -4.2)], 0.18, side="bottom")
    b.fan = (9.0, -9.6, 30.0, 5.0)
    b.cam_el = 38.0
    b.meta["normal_div"] = 1
    b.notes = [
        "header positions follow the Arduino Uno R3 drawing (2.54 mm grid from the left edge: digital SCL..D8 from 740 mil and D7..D0 from 1800 mil (the 160 mil gap), power NC..VIN from 1100 mil and A0..A5 from 2000 mil, so D0 lines up with A5, as measured on Arduino's official A000066 pinout); the catalog entry was corrected to match and D0/D1 were added",
        "SCL, SDA, AREF, the extra GND, IOREF and RESET sockets are modelled and labelled but are not catalog pins",
        "USB-B and barrel jack overhang the PCB edge as on the real board, so the model is 74.8 mm long against dimensions_mm 68.6 (PCB size)",
        "board outline is a plain rounded rectangle (the real PCB has a stepped right edge)",
        "component placement around the ATmega16U2/regulator is representative, not traced from the real layout; no Arduino logo",
    ]
    return b
