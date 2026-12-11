"""Arduino Nano (classic ATmega328P, mini-USB)."""
import boardlib as BL
from boardlib import NC, P
from ._common import gnd, passives


def D(n, fn=None):
    return P("D%d" % n, "digital_io", str(n), fn=fn)


def A(n, kind="analog_in", fn=None):
    return P("A%d" % n, kind, "A%d" % n, fn=fn)


def make():
    b = BL.Board("arduino-nano", "Arduino Nano", 43.2, 17.8, r=0.6, mask="blue", finish="gold", io_max=5.5,
                 manufacturer="Arduino", fqbn="arduino:avr:nano",
                 description="Breadboard-sized ATmega328P board with 5 V logic, powered through VIN, the 5V pin or mini-USB.",
                 protocols=["i2c", "spi", "uart", "pwm"], supply_current_ma=30,
                 references=["https://docs.arduino.cc/hardware/nano/"])
    top = [D(12), D(11), D(10), D(9), D(8), D(7), D(6), D(5), D(4), D(3), D(2), gnd(), P("RESET", "digital_in", "RST"),
           P("D0", "digital_io", "RX0", fn=["uart_rx"]), P("D1", "digital_io", "TX1", fn=["uart_tx"])]
    bot = [D(13), P("3V3", "power_out", "3V3", v=3.3), P("AREF", "passive", "REF"), A(0), A(1), A(2), A(3),
           A(4, "digital_io", ["i2c_sda"]), A(5, "digital_io", ["i2c_scl"]), A(6), A(7), P("5V", "power_out", "5V", v=5.0),
           P("RESET", "digital_in", "RST"), gnd(), P("VIN", "power_in", "VIN", v=9.0, vmax=12.0)]
    b.header("male_down", BL.row(top, -17.78, 7.62), lab=(0, -1, 1.0, 90, 0.8), inward=(0, -1), stub=2.3)
    b.header("male_down", BL.row(bot, -17.78, -7.62), lab=(0, 1, 1.0, 90, 0.8), inward=(0, 1), stub=2.3, square_first=True)
    b.header("male_up", [(NC(), 16.4 + 2.54 * i, -2.54 + 2.54 * j) for j in range(3) for i in range(2)], catalog=False, pad=1.6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.hole(sx * 20.2, sy * 7.5, 1.6)

    b.add("usb_mini", -19.4, 0.0)
    b.add("ic", 1.0, 0.0, 0, size=(7.0, 7.0, 1.0), nx=8, ny=8, pitch=0.8, lead=1.0, label=[("ATMEGA328P", 0.85), ("AU 2146", 0.7)], ppm=56)
    b.add("button", 9.6, 0.0, 90, color="white")
    for (y, c) in ((-3.0, "red"), (-1.0, "green"), (1.0, "yellow"), (3.0, "orange")):
        b.add("led", 13.3, y, 0, color=c)
    b.add("blk", -6.3, 2.6, 90, size=(3.2, 1.3, 1.0), end=0.45, color="ceramic")
    b.add("sod", -7.4, -3.4, 0)
    passives(b, [("c0603", -9.4, 2.2, 90), ("r0603", -11.4, 0.2, 90), ("c0603", -9.2, -0.6, 0), ("c0402", -4.6, 5.0, 0),
                 ("c0402", 6.6, -4.9, 0), ("r0402", 6.6, 4.9, 0), ("c0402", -4.4, -0.2, 90)])
    b.add("ic", 3.0, 0.0, 0, side="bottom", size=(10.2, 5.3, 1.75), nx=14, pitch=0.65, lead=1.25, label=[("FT232RL", 0.9), ("2146-C", 0.7)])
    b.add("sot223", -11.0, 0.0, 90, side="bottom", label=[("1117-5", 0.85), ("N1AG", 0.7)])
    b.add("tant", -4.6, 0.0, 90, side="bottom")
    b.text("RST", 9.6, 4.6, 0.7)
    b.text("NANO", 16.0, 0.0, 1.5, rot=90, bold=True, side="bottom")
    b.fan = (1.0, 0.0, 6.0, 6.0)
    b.cam_el = 34.0
    b.notes = [
        "classic mini-USB Nano; board outline 43.2 x 17.8 mm and 15.24 mm row spacing from memory of the Arduino drawing",
        "the real ATmega328P sits rotated 45 degrees; modelled square to the board",
        "AREF is exported as a passive pin and both RESET pins as digital_in (RESET, RESET2)",
        "top-side passives and the FT232/regulator underneath are representative placements",
    ]
    return b
