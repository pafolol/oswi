"""Raspberry Pi Zero 2 W, modelled with the 40-pin header populated."""
import boardlib as BL
from ._common import passives, pi_header


def make():
    b = BL.Board("raspberry-pi-zero-2w", "Raspberry Pi Zero 2 W", 65.0, 30.0, T=1.4, r=3.0, mask="green", finish="gold", io_max=3.6,
                 manufacturer="Raspberry Pi",
                 description="Compact quad-core Linux single-board computer with Wi-Fi and a 40-pin 3.3 V GPIO header, powered through micro-USB (5 V).",
                 protocols=["wifi", "bluetooth", "i2c", "spi", "uart", "pwm"], supply_current_ma=350,
                 references=["https://datasheets.raspberrypi.com/rpizero2/raspberry-pi-zero-2-w-mechanical-drawing.pdf",
                             "https://www.raspberrypi.com/documentation/computers/raspberry-pi.html"])
    for x in (-29.0, 29.0):
        for y in (-11.5, 11.5):
            b.hole(x, y, 2.75, ring=6.0)
    pi_header(b, -24.13, 11.5)
    b.add("hdmi", -20.1, -11.5, 90, kind="mini")
    b.add("usb", 8.9, -12.5, 90)
    b.add("usb", 21.5, -12.5, 90)
    b.add("sd", -25.7, 1.6, 0)
    b.add("fpc", 30.3, 0.0, 90, n=22, body="white")
    b.add("ic", -6.6, -1.4, 0, size=(14.0, 14.0, 1.25), style="bga", label=[("RP3A0-AU", 1.6), ("2146 TW", 1.1), ("L1M8H9", 0.9)], ppm=34)
    b.add("module", 15.4, 0.8, 0, top=1.9, shield=(-6.0, 6.0, 5.4), label=[("2ABCB-RPI02W", 0.85), ("IC: 20953-RPI02W", 0.62)], label_rot=0, ppm=44)
    b.add("ic", -17.6, -1.6, 0, size=(3.0, 3.0, 0.8), nx=5, ny=5, pitch=0.5, style="qfn", dot=False)
    b.add("inductor", -17.4, 3.6, 0, size=(2.5, 2.0, 1.0))
    b.add("inductor", -17.4, -6.2, 0, size=(2.5, 2.0, 1.0))
    b.add("xtal", 5.0, 6.6, 0, size=(2.5, 2.0))
    b.add("led", 26.6, -8.4, 0, color="green")
    row = [("c0402", -12.6 + 1.7 * i, 7.0, 90) for i in range(8)] + [("c0402", 2.0, -6.4 + 1.6 * i, 0) for i in range(6)]
    row += [("c0603", 2.6, -10.6, 0), ("c0603", -4.6, -11.6, 0), ("r0402", 14.6, -7.2, 0), ("c0402", 17.0, -7.2, 0), ("c0402", 23.4, 4.4, 90),
            ("r0402", 23.4, 1.6, 90), ("c0402", 23.4, -1.2, 90), ("c0603", -13.6, -10.6, 0), ("r0402", -10.4, -10.6, 0), ("c0402", 8.2, 2.4, 90),
            ("c0402", 8.2, -0.6, 90), ("c0805", 15.6, -11.6, 0)]
    passives(b, row)
    # PCB antenna cavity between the HDMI and USB connectors
    b.text("USB", 8.9, -8.2, 0.65)
    b.text("PWR IN", 21.5, -8.2, 0.65)
    b.text("HDMI", -20.1, -7.0, 0.65)
    b.text("ACT", 26.6, -6.8, 0.6)
    b.text("Zero 2 W  /  5 V micro-USB  /  3.3 V GPIO", 0.0, 0.0, 1.2, bold=True, side="bottom")
    b.fan = (-6.6, -1.4, 13.0, 13.0)
    b.cam_el = 34.0
    b.notes = [
        "modelled with the 40-pin header soldered (as on the Zero 2 WH); the plain Zero 2 W ships with empty holes",
        "wire attach point is the tip of each header pin (1.4 mm PCB + 8.6 mm); 5V pins are exported as power_in, GPIO as digital_io with max 3.6 V",
        "connector positions follow the Zero mechanical drawing as I remember it (mini-HDMI 12.4 mm, USB 41.4 mm, power 54 mm from the left edge); the test pads and the PCB antenna cut-out are not modelled",
        "size and placement of the RP3A0 package, wireless can, PMIC and passives are approximate",
        "no fqbn (a Linux computer, not an Arduino target); text markings only, no Raspberry Pi logo",
    ]
    return b
