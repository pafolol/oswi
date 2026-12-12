"""Arduino Mega 2560 Rev3. Header coordinates follow the published mil grid (origin bottom-left, board 4000 x 2100 mil)."""
import boardlib as BL
from boardlib import NC, P
from ._common import gnd, passives

PWM = set(range(2, 14)) | {44, 45, 46}


def mm(xm, ym):
    return ((xm - 2000) * 0.0254, (ym - 1050) * 0.0254)


def D(n):
    fn = {0: ["uart_rx"], 1: ["uart_tx"], 20: ["i2c_sda"], 21: ["i2c_scl"]}.get(n)
    return P("D%d" % n, "digital_io", ("~" if n in PWM and n < 14 else "") + str(n), fn=fn)


def make():
    b = BL.Board("arduino-mega-2560", "Arduino Mega 2560 Rev3", 101.52, 53.3, r=1.6, mask="teal", finish="tin", io_max=5.5,
                 manufacturer="Arduino", fqbn="arduino:avr:mega",
                 description="ATmega2560 development board with 54 digital pins and 16 analog inputs, 5 V logic, powered through VIN or USB.",
                 protocols=["i2c", "spi", "uart", "pwm"], supply_current_ma=70,
                 references=["https://docs.arduino.cc/hardware/mega-2560/"])

    def run(specs, x0, y):
        return [(s, mm(x0 + 100 * i, y)[0], mm(0, y)[1]) for i, s in enumerate(specs)]

    lab_t, lab_b = (0, -1, 1.75, 90, 0.95), (0, 1, 1.75, 90, 0.95)
    b.header("female_up", run([P("SCL", "digital_io", "SCL", fn=["i2c_scl"]), P("SDA", "digital_io", "SDA", fn=["i2c_sda"]), P("AREF", "passive", "AREF"), gnd()] + [D(n) for n in range(13, 7, -1)], 740, 2000), lab=lab_t, inward=(0, -1), stub=5.2)
    b.header("female_up", run([D(n) for n in range(7, -1, -1)], 1800, 2000), lab=lab_t, inward=(0, -1), stub=5.2)
    b.header("female_up", run([D(n) for n in range(14, 22)], 2700, 2000), lab=lab_t, inward=(0, -1), stub=5.2)
    pw = [NC(""), P("IOREF", "power_out", "IOREF", v=5.0), P("RESET", "digital_in", "RESET"), P("3V3", "power_out", "3V3", v=3.3), P("5V", "power_out", "5V", v=5.0),
          gnd(), gnd(), P("VIN", "power_in", "VIN", v=9.0, vmax=12.0)]
    b.header("female_up", run(pw, 1100, 100), lab=lab_b, inward=(0, 1), stub=5.2)
    b.header("female_up", run([P("A%d" % n, "analog_in") for n in range(0, 8)], 2000, 100), lab=lab_b, inward=(0, 1), stub=5.2)
    b.header("female_up", run([P("A%d" % n, "analog_in") for n in range(8, 16)], 2900, 100), lab=lab_b, inward=(0, 1), stub=5.2)
    inner = [P("5V", "power_out", "5V", v=5.0)] + [D(n) for n in range(22, 54, 2)] + [gnd()]
    outer = [P("5V", "power_out", "", v=5.0)] + [D(n) for n in range(23, 54, 2)] + [P("GND", "ground", "")]
    b.header("female_up", [(s, mm(3700, 0)[0], mm(0, 2000 - 100 * i)[1]) for i, s in enumerate(inner)], lab=(-1, 0, 1.75, 0, 0.9), inward=(-1, 0), stub=5.0)
    b.header("female_up", [(s, mm(3800, 0)[0], mm(0, 2000 - 100 * i)[1]) for i, s in enumerate(outer)], lab=(1, 0, 1.7, 0, 0.9))
    b.header("male_up", [(NC(), 12.83 + 2.54 * i, -1.27 + 2.54 * j) for j in range(3) for i in range(2)], catalog=False, pad=1.7)
    b.header("male_up", [(NC(), -38.06 + 2.54 * i, 17.6 + 2.54 * j) for j in range(2) for i in range(3)], catalog=False, pad=1.7)
    for (x, y) in ((550, 100), (600, 2000), (2600, 300), (2600, 1400), (3550, 2000), (3800, 100)):
        b.hole(*mm(x, y), 3.2)

    b.add("usb_b", -50.96, 12.2)
    b.add("barrel", -46.56, -18.6)
    b.add("ic", 0.5, -3.0, 0, size=(14.0, 14.0, 1.0), nx=25, ny=25, pitch=0.5, lead=1.0, label=[("ATMEGA2560", 1.5), ("16AU 2146", 1.1)], ppm=36)
    b.add("ic", -27.96, 9.0, 0, size=(5.0, 5.0, 0.9), nx=8, ny=8, pitch=0.5, style="qfn", label=[("MEGA16U2", 0.62), ("-MU 2140", 0.5)])
    b.add("hc49", -35.96, 4.0, 90)
    b.add("hc49", -13.6, -3.4, 90)
    b.add("sot223", -40.96, -4.5, 90, label=[("1117-5", 0.85), ("N1AG", 0.7)])
    b.add("ecap", -30.96, -13.2, 0)
    b.add("ecap", -30.96, -5.8, 0)
    b.add("sod", -38.96, -11.0, 0)
    b.add("blk", -31.66, 2.0, 90, size=(4.6, 3.2, 1.0), end=0.6, color="substrate")
    b.add("tact6", 25.0, 2.6, 0, color="red")
    b.add("ic", -21.0, -1.5, 0, size=(4.9, 3.9, 1.4), nx=4, pitch=1.27, lead=1.05, label=[("LMV358", 0.7), ("A148", 0.6)])
    b.add("ic", -22.4, 4.8, 0, size=(2.9, 1.6, 1.0), nx=3, pitch=0.95, lead=0.6, dot=False)
    b.add("sot23", -25.7, -2.6, 90)
    for (x, y, col, s) in ((-20.0, 17.3, "orange", "L"), (-20.0, 14.4, "yellow", "TX"), (-20.0, 11.9, "yellow", "RX"), (24.0, 14.6, "green", "ON")):
        b.add("led", x, y, 0, color=col)
        b.add("r0603", x + 3.1, y, 0)
        b.text(s, x - 2.2, y, 0.95)
    passives(b, [("c0603", -33.0, 13.5, 90), ("c0603", -24.0, 8.6, 90), ("r0603", -31.0, 16.2, 0), ("r0603", -27.8, 16.2, 0),
                 ("c0603", -23.0, 12.6, 90), ("c0805", -25.8, -9.6, 90), ("c0603", -17.0, 3.4, 0), ("c0603", -9.6, 6.4, 0),
                 ("c0603", 10.2, 6.4, 0), ("r0603", 10.6, -8.8, 90), ("c0603", -9.4, -12.0, 0), ("c0603", 5.0, -12.6, 0),
                 ("c0603", -33.6, -1.4, 90), ("c0603", 20.0, 14.6, 0), ("r0603", 16.4, 9.4, 0), ("c0805", -44.0, -10.6, 90),
                 ("c0603", 24.0, -6.0, 0), ("r0603", 28.0, -6.0, 0), ("c0603", 32.0, 6.0, 90), ("r0603", 34.4, 6.0, 90)])
    for (x, y) in ((-11.8, 14.6), (-11.8, 11.0), (31.0, 11.6), (35.0, 11.6)):
        b.add("blk", x, y, 90, size=(1.6, 3.2, 0.55), end=0.35, color="epoxy")

    b.text("MEGA", 25.0, -11.0, 3.6, bold=True)
    b.text("2560", 25.6, -16.0, 1.9, bold=True)
    b.text("PWM", -8.0, 17.4, 1.1, bold=True)
    b.text("COMMUNICATION", 27.8, 17.4, 1.05, bold=True)
    b.text("ANALOG IN", 21.0, -19.2, 1.1, bold=True)
    b.text("POWER", -14.0, -18.4, 0.95, bold=True)
    b.text("DIGITAL", 39.0, 1.0, 1.1, rot=90, bold=True)
    b.text("ICSP", 14.1, 5.9, 0.95)
    b.text("RESET", 25.0, 7.2, 0.9)
    b.text("Arduino Mega 2560 R3", 4.0, 3.0, 2.8, bold=True, side="bottom")
    b.text("ATmega2560  /  16 MHz  /  5 V logic", 4.0, -1.8, 1.3, bold=True, side="bottom")
    b.line([(-24.0, 6.6), (32.0, 6.6)], 0.18, side="bottom")
    b.line([(-24.0, -4.6), (32.0, -4.6)], 0.18, side="bottom")
    b.fan = (0.5, -3.0, 13.0, 13.0)
    b.cam_el = 38.0
    b.meta["normal_div"] = 2
    b.notes = [
        "header positions, mounting holes and outline are measured from Arduino's Eagle board file MEGA2560_Rev3e.brd (A000067 CAD zip): single rows on the 100 mil grid, the 2x18 rows with 5V at y = 2000 mil down to GND at 300 mil, even pins (22..52) on the inner column x = 3700 mil and odd pins (23..53) on the outer column x = 3800 mil; D0..D53 to ATmega ports checked against ArduinoCore-avr pins_arduino.h",
        "SCL, SDA, AREF and IOREF are catalog pins (IOREF is the +5V net on the Rev3 board); SDA/SCL are the same nets as D20/D21; only the unconnected first power-header socket is modelled and labelled but not a catalog pin",
        "USB-B and barrel jack overhang the PCB edge, so the model is 107.7 mm long against dimensions_mm 101.6 (Eagle PCB outline; the modelled outline is 101.52 mm, 0.08 mm shorter); outline is a plain rounded rectangle",
        "component placement is representative; no Arduino logo",
    ]
    return b
