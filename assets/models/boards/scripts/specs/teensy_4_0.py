"""PJRC Teensy 4.0 (NXP i.MX RT1062)."""
import boardlib as BL
from boardlib import P
from ._common import gnd, passives

FN = {0: ["uart_rx"], 1: ["uart_tx"], 18: ["i2c_sda"], 19: ["i2c_scl"]}


def D(n):
    return P("D%d" % n, "digital_io", str(n), fn=FN.get(n))


def make():
    b = BL.Board("teensy-4-0", "Teensy 4.0", 35.56, 17.78, r=0.5, mask="lgreen", finish="gold", io_max=3.6,
                 manufacturer="PJRC",
                 description="600 MHz ARM Cortex-M7 (i.MX RT1062) board, 3.3 V logic (not 5 V tolerant), powered through VIN or micro-USB.",
                 protocols=["i2c", "spi", "uart", "pwm"], supply_current_ma=100,
                 references=["https://www.pjrc.com/store/teensy40.html"])
    left = [gnd()] + [D(n) for n in range(0, 13)]
    right = [P("VIN", "power_in", "VIN", v=5.0, vmax=5.5), gnd(), P("3V3", "power_out", "3V3", v=3.3)] + [D(n) for n in range(23, 12, -1)]
    b.header("male_down", BL.row(left, -16.51, -7.62), lab=(0, 1, 0.98, 90, 0.72), inward=(0, 1), stub=0.0, pad=1.65, square_first=True)
    b.header("male_down", BL.row(right, -16.51, 7.62), lab=(0, -1, 0.98, 90, 0.72), inward=(0, -1), stub=0.0, pad=1.65)
    end = [P("VBAT", "power_in", "VBAT", v=3.0, vmax=3.6), P("3V3", "power_out", "3V3", v=3.3), gnd(), P("PROG", "digital_in", "PRG"),
           P("ON_OFF", "digital_in", "ON")]
    b.header("holes", [(s, 16.51, -5.08 + 2.54 * i) for i, s in enumerate(end)], lab=(-1, 0, 0.98, 0, 0.62), pad=1.65)
    # Back side (PJRC dimensions_teensy40.png bottom view + card10b back card). x from the USB end, y up in the top view.
    # Pads 24-33: two columns 24.59 mm (odd pins 25..33) and 28.76 mm (even pins 24..32) from pin 0's hole, rows on the 2.54 mm grid, 24/25 on the
    # +5.08 row; pixel-derived pad size about 2.8 x 1.0 mm. SD card pads on a 1.0 mm pitch, 7.9 mm from the first hole.
    x_odd, x_even = -16.51 + 24.59, -16.51 + 24.59 + 4.17
    pads = []
    for i in range(5):
        y = 5.08 - 2.54 * i
        pads += [(D(24 + 2 * i), x_even, y), (D(25 + 2 * i), x_odd, y)]
    b.header("pads_bottom", pads, pad=(2.8, 1.0))
    sd = [D(34), D(35), P("SD_GND", "ground", "GND"), D(36), P("SD_3V3", "power_out", "3V3", v=3.3), D(37), D(38), D(39)]
    b.header("pads_bottom", [(sp, -16.51 + 7.9, 3.5 - i) for i, sp in enumerate(sd)], pad=(2.1, 0.8))
    b.header("pads_bottom", [(P("USB_DM", "digital_io", "D-"), -16.51 + 0.64, 1.27), (P("USB_DP", "digital_io", "D+"), -16.51 + 0.64, -1.27)], pad=(3.0, 1.25))
    b.header("holes", [(P("VUSB", "power_out", "VUSB", v=5.0, vmax=5.5), -13.97, 5.08)], pad=1.75)
    b.add("usb", -15.8, 0.0)
    b.add("ic", 1.6, 0.0, 0, size=(10.0, 10.0, 1.1), style="bga", label=[("MIMXRT1062", 1.05), ("DVL6B", 0.95), ("1N00X CTAB2146", 0.6)], ppm=44)
    b.add("button", 10.6, 0.0, 90, color="white")
    b.add("ic", -7.6, -3.1, 0, size=(3.0, 3.0, 0.8), nx=4, ny=4, pitch=0.5, style="qfn", label=[("MKL02", 0.45), ("Z32V4", 0.4)], ppm=90)
    b.add("ic", -7.4, 2.9, 0, size=(3.0, 2.0, 0.6), nx=4, pitch=0.5, style="qfn", dot=False)
    b.add("xtal", -10.9, 4.3, 90, size=(2.0, 1.6))
    b.add("led", 9.6, 4.9, 0, color="orange")
    b.add("sot23", -11.4, -0.4, 90)
    passives(b, [("c0402", -4.6, 4.9, 0), ("c0402", -4.6, -5.3, 0), ("c0402", 7.6, -4.9, 0), ("r0402", 12.6, 4.9, 0), ("c0402", -4.5, 0.9, 90),
                 ("c0402", -4.5, -1.6, 90), ("r0402", -10.6, -4.6, 0), ("c0402", 8.2, 2.6, 90), ("c0402", 8.2, -2.4, 90), ("c0603", 13.0, -4.6, 0)])
    b.text("TEENSY 4.0", -1.0, 1.4, 1.5, bold=True, side="bottom")
    b.text("i.MX RT1062  /  600 MHz  /  3.3 V only", -1.0, -1.2, 0.72, bold=True, side="bottom")
    b.fan = (1.6, 0.0, 9.0, 9.0)
    b.cam_el = 34.0
    b.notes = [
        "modelled with soldered pin headers on the two long edges; the five end pins (VBAT, 3V3, GND, PROG, ON_OFF) are exported as catalog pins but left as unpopulated plated holes; their order (On/Off, Program, GND, 3.3V, VBat from the top-view top) was read from PJRC's pin card (card10a) and the 2.54 mm spacing / 10.16 mm span from dimensions_teensy40.png",
        "back-side pads from PJRC's back card (card10b) and the bottom view of dimensions_teensy40.png: D24-D33 (two columns, 24.59 and 28.76 mm from pin 0), SD pads D34-D39 with SD_GND and SD_3V3 (1.0 mm pitch, 7.9 mm), USB host USB_DM/USB_DP and the VUSB plated hole; the 24.59 / 4.17 / 7.9 / 0.64 mm offsets are drawing dimensions, pad sizes and the +-1.27 mm USB pad rows are read off the pixels (about +-0.15 mm); the pad numbering side (even pins on the column next to the end holes) is from the back card photo",
        "pin numbers are silkscreened on the top for legibility (the real board prints them underneath); back pads carry no silkscreen",
        "pins are named D0..D39; I2C functions put on D18/D19 and UART on D0/D1 (Teensyduino defaults); VUSB exported as power_out 5 V (direction unverified)",
        "no fqbn (teensy is not in the allowed list); no PJRC logo; small-part placement is representative",
    ]
    return b
