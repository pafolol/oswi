"""Raspberry Pi Pico W (RP2040 + CYW43439), modelled with soldered headers."""
import boardlib as BL
from boardlib import P
from ._common import gnd, gpio, passives

FN = {0: ["uart_tx"], 1: ["uart_rx"], 4: ["i2c_sda"], 5: ["i2c_scl"]}


def gp(n):
    return gpio(n, FN.get(n), prefix="GP")


def make():
    b = BL.Board("raspberry-pi-pico-w", "Raspberry Pi Pico W", 51.0, 21.0, T=1.0, r=0.5, mask="green", finish="gold", io_max=3.6,
                 manufacturer="Raspberry Pi",
                 description="RP2040 microcontroller board with 2.4 GHz Wi-Fi and Bluetooth, 3.3 V logic, powered through VSYS or micro-USB.",
                 protocols=["wifi", "bluetooth", "i2c", "spi", "uart", "pwm"], supply_current_ma=60,
                 references=["https://datasheets.raspberrypi.com/picow/pico-w-datasheet.pdf"])
    left = [gp(0), gp(1), gnd(), gp(2), gp(3), gp(4), gp(5), gnd(), gp(6), gp(7), gp(8), gp(9), gnd(), gp(10), gp(11), gp(12), gp(13),
            gnd(), gp(14), gp(15)]
    right = [P("VBUS", "power_out", "VBUS", v=5.0), P("VSYS", "power_in", "VSYS", v=5.0, vmax=5.5), gnd(), P("3V3_EN", "digital_in", "EN"),
             P("3V3", "power_out", "3V3", v=3.3), P("ADC_VREF", "passive", "REF"), gp(28), gnd(), gp(27), gp(26), P("RUN", "digital_in", "RUN"),
             gp(22), gnd(), gp(21), gp(20), gp(19), gp(18), gnd(), gp(17), gp(16)]
    b.header("male_down", BL.row(left, -24.13, -8.89), lab=(0, 1, 1.0, 90, 0.8), inward=(0, 1), stub=2.4, pad=1.6, square_first=True, castellated=True)
    b.header("male_down", BL.row(right, -24.13, 8.89), lab=(0, -1, 1.0, 90, 0.8), inward=(0, -1), stub=2.4, pad=1.6, castellated=True)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.hole(sx * 23.5, sy * 5.7, 2.1)
    b.add("usb", -24.2, 0.0)
    b.add("ic", -1.0, 0.0, 0, size=(7.0, 7.0, 0.85), nx=14, ny=14, pitch=0.4, style="qfn", label=[("RP2-B2", 0.95), ("22/36", 0.75), ("P64M15.00", 0.6)], ppm=56)
    b.add("button", -13.6, 3.0, 90, color="white")
    b.add("led", -19.4, 4.9, 90, color="green")
    b.add("ic", -8.6, -3.0, 0, size=(3.0, 2.0, 0.6), nx=4, pitch=0.5, style="qfn", dot=False)
    b.add("xtal", -7.6, 3.4, 0, size=(2.5, 2.0))
    b.add("ic", -15.4, -2.6, 0, size=(3.0, 3.0, 0.8), nx=5, ny=0, pitch=0.5, style="qfn", dot=False)
    b.add("inductor", -18.9, -3.4, 90, size=(2.5, 2.0, 1.0))
    b.add("module", 12.6, 0.0, 0, top=1.9, shield=(-5.0, 5.0, 4.3), label=[("CYW43439", 0.85), ("KUBG 2146", 0.6)], label_rot=0, ppm=60)
    b.add("sot23", 4.8, 4.6, 90)
    passives(b, [("c0402", -5.6, 4.9, 0), ("c0402", -5.6, -4.9, 0), ("c0402", 3.4, -4.7, 0), ("r0402", -11.2, -0.4, 90), ("c0402", -12.4, -4.6, 0),
                 ("r0402", -17.0, 2.0, 90), ("c0603", -19.2, 0.9, 90) if False else ("c0402", -9.8, 5.2, 0), ("r0402", 5.4, -0.6, 90), ("c0402", 5.4, -3.4, 90),
                 ("r0402", 19.6, 4.9, 0), ("c0402", 19.6, -4.9, 0), ("c0402", 4.6, 1.6, 90), ("r0402", -4.2, -5.6, 0) if False else ("r0402", 7.0, 5.4, 0)])
    # on-board antenna: bare zone at the far end with an inverted-F trace
    b.nopour.append((23.3, 0.0, 4.4, 9.0))
    b.copper += [("line", [(21.6, -3.6), (21.6, 3.6)], 0.5), ("line", [(21.6, 3.6), (24.6, 3.6)], 0.5), ("line", [(24.6, 3.6), (24.6, -2.0)], 0.5),
                 ("line", [(21.6, 0.6), (23.2, 0.6)], 0.4), ("line", [(18.4, 0.6), (21.6, 0.6)], 0.3)]
    b.text("USB", -17.4, 0.4, 0.7, rot=90)
    b.text("Raspberry Pi Pico W", 0.0, 1.2, 1.5, bold=True, side="bottom")
    b.text("RP2040  /  2.4 GHz Wi-Fi + BT  /  3.3 V logic", 0.0, -1.4, 0.8, bold=True, side="bottom")
    b.fan = (-1.0, 0.0, 6.5, 6.5)
    b.notes = [
        "modelled with soldered pin headers (like the Pico WH) so wires have something to attach to; the bare Pico W ships without headers",
        "pin names are silkscreened on the top for legibility; the real board only prints them underneath; board thickness 1.0 mm",
        "castellated edge pads are painted, not cut into the outline; the three SWD debug pads are not modelled",
        "ADC_VREF is exported as passive, 3V3_EN and RUN as digital_in; I2C/UART functions follow the Arduino-Pico core defaults (GP4/GP5, GP0/GP1)",
        "no fqbn (rp2040 is not in the allowed list); no Raspberry Pi logo; small-part placement is representative",
    ]
    return b
