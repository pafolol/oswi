"""Raspberry Pi 5. Positions measured from the bottom-left PCB corner in the mechanical drawing, then centred."""
import boardlib as BL
from boardlib import NC
from ._common import passives, pi_header


def make():
    b = BL.Board("raspberry-pi-5", "Raspberry Pi 5", 85.0, 56.0, T=1.4, r=3.0, mask="green", finish="gold", io_max=3.6,
                 manufacturer="Raspberry Pi",
                 description="Quad-core Linux single-board computer with a 40-pin 3.3 V GPIO header, powered through USB-C (5 V, up to 5 A).",
                 protocols=["wifi", "bluetooth", "i2c", "spi", "uart", "pwm"], supply_current_ma=800,
                 references=["https://datasheets.raspberrypi.com/rpi5/raspberry-pi-5-mechanical-drawing.pdf",
                             "https://www.raspberrypi.com/documentation/computers/raspberry-pi.html"])
    for x in (-39.0, 19.0):
        for y in (-24.5, 24.5):
            b.hole(x, y, 2.7, ring=6.0)
    pi_header(b, -34.13, 24.5)
    b.header("male_up", [(NC(), 20.2 + 2.54 * i, 8.6 + 2.54 * j) for j in range(2) for i in range(2)], catalog=False, pad=1.6)

    b.add("rj45", 34.0, -17.8, 180)
    b.add("usb_a2", 35.7, 1.1, 180, color="blue")
    b.add("usb_a2", 35.7, 19.0, 180, color="plastic")
    b.add("usb_c", -31.3, -25.3, 90)
    b.add("hdmi", -16.7, -25.3, 90, kind="micro")
    b.add("hdmi", -3.3, -25.3, 90, kind="micro")
    b.add("fpc", 5.0, -19.0, 90, n=22)
    b.add("fpc", 11.6, -19.0, 90, n=22)
    b.add("fpc", -38.4, 7.0, 270, n=16)
    b.add("jst", -10.0, -25.9, 0, n=3, h=1.7)
    b.add("jst", 0.6, -19.6, 90, n=2, h=1.7)
    b.add("jst", 22.6, 18.6, 90, n=4, h=2.9, body="white")
    b.add("pwrbtn", -40.2, -10.4, 0)
    b.add("led", -40.6, -5.6, 90, color="green")
    b.add("sd", -36.2, -1.0, 0, side="bottom")
    b.add("lidchip", -12.5, 3.6, 0, sub=(17.0, 17.0, 0.7), lid=(14.4, 14.4, 1.1),
          label=[("2712ZPKFSB00C1T", 0.95), ("TA2313 P21", 0.75), ("764859-21 N3 W", 0.75)])
    b.add("ic", 6.0, 9.4, 0, size=(10.0, 14.5, 0.9), style="bga", label=[("D9ZCL", 1.3), ("4GB  2JN45", 0.95)], label_rot=90, ppm=36)
    b.add("ic", 14.0, -3.4, 0, size=(9.5, 9.5, 1.0), style="bga", label=[("RP1-C0", 1.25), ("2334", 0.95), ("TW  9R3", 0.75)], ppm=40)
    b.add("ic", -27.6, -13.4, 0, size=(7.0, 7.0, 0.85), nx=12, ny=12, pitch=0.5, style="qfn", label=[("DA9091", 0.85), ("2312 EAAB", 0.6)], ppm=44)
    b.add("ic", 18.4, -21.0, 0, size=(5.0, 5.0, 0.85), nx=8, ny=8, pitch=0.5, style="qfn", label=[("54213PE", 0.6), ("B1KFBG", 0.5)])
    b.add("module", -31.4, 12.4, 0, top=2.0, shield=(-6.2, 6.2, 5.2), label=[("CYW43455", 0.95), ("2ABCB-RPI5", 0.7)], label_rot=0, ppm=44)
    for (x, y) in ((-35.0, -15.6), (-30.4, -5.4), (-25.6, -5.4), (-21.6, -18.4)):
        b.add("inductor", x, y, 0, size=(4.0, 4.0, 2.0))
    b.add("inductor", -21.6, -12.6, 0, size=(3.0, 3.0, 1.5))
    b.add("xtal", 20.6, -13.6, 0, size=(3.2, 2.5))
    b.add("xtal", -1.4, -8.6, 0, size=(2.5, 2.0))
    row = [("c0402", -20.2 + 1.7 * i, 13.4, 90) for i in range(10)] + [("c0402", -20.2 + 1.7 * i, -6.2, 90) for i in range(10)]
    row += [("c0402", -2.4, -3.6 + 1.5 * i, 0) for i in range(8)] + [("c0402", -22.6, 0.0 + 1.5 * i, 0) for i in range(7)]
    row += [("c0603", -33.6, -9.8, 0), ("c0603", -30.4, -9.8, 0), ("c0603", -22.8, -9.2, 0), ("c0805", -36.0, -20.4, 90), ("c0805", -26.6, -20.2, 0),
            ("c0603", 7.4, -5.6, 90), ("c0603", 7.4, -1.8, 90), ("r0402", 14.0, 3.4, 0), ("c0402", 16.4, 3.4, 0), ("c0402", 11.6, 3.4, 0),
            ("c0402", 20.6, -6.0, 90), ("c0402", 20.6, -3.4, 90), ("r0402", 20.6, -0.8, 90), ("c0603", 14.6, 14.6, 0), ("r0603", 14.6, 17.0, 0),
            ("c0402", -9.6, -10.4, 0), ("r0402", -7.2, -10.4, 0), ("c0402", -12.4, -13.2, 90), ("sot23", -9.4, -15.0, 0), ("sot23", -9.4, -19.4, 0),
            ("c0603", 14.6, -12.6, 0), ("r0402", 23.6, 3.0, 90), ("c0402", -38.8, 17.4, 90), ("c0402", -36.9, 19.2, 0), ("sod", 23.8, -9.0, 90),
            ("c0603", 0.4, -12.6, 0), ("r0402", -15.0, -10.4, 0), ("c0402", -17.6, -10.4, 0)]
    passives(b, row)
    b.text("J8", -36.6, 20.4, 0.9)
    b.text("PWR", -37.2, -10.4, 0.7)
    b.text("CAM/DISP 0", 2.2, -18.6, 0.7, rot=90)
    b.text("CAM/DISP 1", 8.8, -18.6, 0.7, rot=90)
    b.text("HDMI0", -16.7, -20.4, 0.7)
    b.text("HDMI1", -3.3, -20.4, 0.7)
    b.text("UART", -10.0, -22.9, 0.65)
    b.text("BAT", 0.6, -16.0, 0.65)
    b.text("FAN", 22.6, 14.6, 0.7)
    b.text("PoE", 21.5, 6.4, 0.7)
    b.text("PCIe", -35.2, 7.0, 0.7, rot=90)
    b.text("STAT", -38.2, -5.6, 0.6)
    b.text("Single-board computer  /  5 V 5 A USB-C  /  3.3 V GPIO", 0.0, 0.0, 1.3, bold=True, side="bottom")
    b.fan = (-12.5, 3.6, 14.0, 14.0)
    b.cam_az, b.cam_el = -52.0, 36.0
    b.meta["normal_div"] = 2
    b.notes = [
        "mounting holes, GPIO header and the edge connectors are placed from the Pi 4/5 mechanical drawing as I remember it (Ethernet 10.2 mm, USB 29.1 / 47 mm, USB-C 11.2 mm, HDMI 25.8 / 39.2 mm from the corner); verify against the Pi 5 drawing",
        "USB 3 (blue) is modelled as the middle stack and USB 2 as the stack next to the header, from memory",
        "wire attach point is the tip of each header pin (1.4 mm PCB + 8.6 mm); 5V pins are exported as power_in, GPIO as digital_io with max 3.6 V",
        "placement and size of the SoC, RAM, RP1, PMIC, wireless can, FPC, fan, UART and battery connectors are approximate; the PCB antenna and test points are not modelled",
        "no fqbn (a Linux computer, not an Arduino target); chips carry text markings only, no Raspberry Pi or Broadcom logos",
    ]
    return b
