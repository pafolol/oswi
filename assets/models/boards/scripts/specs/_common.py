"""Helpers shared by the board specs."""
from boardlib import NC, P


def gnd():
    return P("GND", "ground")


def v3(name="3V3"):
    return P(name, "power_out", "3V3", v=3.3)


def v5_in(name="5V", label="5V", vmax=5.5):
    return P(name, "power_in", label, v=5.0, vmax=vmax)


def gpio(n, fn=None, prefix="GPIO", label=None):
    return P("%s%d" % (prefix, n), "digital_io", str(n) if label is None else label, fn=fn)


def passives(b, items):
    for (t, x, y, r) in items:
        b.add(t, x, y, r)


PI_J8 = ["3V3", "5V", 2, "5V", 3, "GND", 4, 14, "GND", 15, 17, 18, 27, "GND", 22, 23, "3V3", 24, 10, "GND",
         9, 25, 11, 8, "GND", 7, 0, 1, 5, "GND", 6, 12, 13, "GND", 19, 16, 26, 20, "GND", 21]
PI_FN = {2: ["i2c_sda"], 3: ["i2c_scl"], 14: ["uart_tx"], 15: ["uart_rx"]}


def pi_header(b, x1, yc):
    """40-pin GPIO header: pin 1 at (x1, yc - 1.27), odd pins on the inner row."""
    rows = {0: [], 1: []}
    for i, s in enumerate(PI_J8):
        if s == "3V3":
            p = v3()
        elif s == "5V":
            p = v5_in(vmax=5.25)
        elif s == "GND":
            p = gnd()
        else:
            p = gpio(s, PI_FN.get(s))
        rows[i % 2].append((p, x1 + (i // 2) * 2.54, yc - 1.27 + (i % 2) * 2.54))
    b.header("male_up", rows[0], inward=(0, -1), stub=2.4, pad=1.6, square_first=True)
    b.header("male_up", rows[1], pad=1.6)
