"""ESP32-S3-DevKitC-1 (v1.1, two USB-C ports, ESP32-S3-WROOM-1 module)."""
import boardlib as BL
from boardlib import P
from ._common import gnd, gpio, passives, v3, v5_in

J1 = ["3V3", "3V3", "RST", 4, 5, 6, 7, 15, 16, 17, 18, 8, 3, 46, 9, 10, 11, 12, 13, 14, "5V", "G"]      # antenna end first
J3 = ["G", "TX", "RX", 1, 2, 42, 41, 40, 39, 38, 37, 36, 35, 0, 45, 48, 47, 21, 20, 19, "G", "G"]
FN = {8: ["i2c_sda"], 9: ["i2c_scl"]}


def pin(s):
    if s == "3V3":
        return v3()
    if s == "5V":
        return v5_in()
    if s == "G":
        return gnd()
    if s == "RST":
        return P("RST", "digital_in", "RST")
    if s == "TX":
        return P("GPIO43", "digital_io", "TX", fn=["uart_tx"])
    if s == "RX":
        return P("GPIO44", "digital_io", "RX", fn=["uart_rx"])
    return gpio(s, FN.get(s))


def make():
    b = BL.Board("esp32-s3-devkitc", "ESP32-S3-DevKitC-1", 62.7, 25.4, r=1.2, mask="black", finish="gold", io_max=3.6,
                 manufacturer="Espressif", fqbn="esp32:esp32:esp32s3",
                 description="ESP32-S3 development board with Wi-Fi and Bluetooth LE, 3.3 V logic, two USB-C ports, powered through its 5V pin or USB.",
                 protocols=["wifi", "bluetooth", "i2c", "spi", "uart", "pwm"], supply_current_ma=200,
                 references=["https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/index.html"])
    x_last = 24.85
    xs = [x_last - 2.54 * i for i in range(22)]
    b.header("male_down", [(pin(s), x, 11.43) for s, x in zip(J1, xs)][::-1], lab=(0, -1, 1.05, 90, 1.0), inward=(0, -1), stub=3.0)
    b.header("male_down", [(pin(s), x, -11.43) for s, x in zip(J3, xs)][::-1], lab=(0, 1, 1.05, 90, 1.0), inward=(0, 1), stub=3.0)
    b.add("module", 18.6, 0.0, 0, pcb=(25.5, 18.0), top=3.1, shield=(-12.15, 5.45, 7.9), side=(14, 1.27, -11.25), end=(12, 1.27),
          label=[("ESP32-S3-WROOM-1", 1.25), ("MCN8R8   XXN8R8", 0.72), ("FCC ID: 2AC7Z-ESPS3WROOM1", 0.6), ("2.4 GHz  Wi-Fi + BLE 5", 0.6)])
    b.nopour.append((28.35, 0.0, 6.0, 25.4))
    b.add("usb_c", -28.65, 5.2)
    b.add("usb_c", -28.65, -5.2)
    b.add("button", -21.2, 7.4, 90)
    b.add("button", -21.2, -7.4, 90)
    b.add("ic", -13.6, 3.6, 0, size=(5.0, 5.0, 0.85), nx=7, ny=7, pitch=0.5, style="qfn", label=[("SILABS", 0.55), ("CP2102N", 0.62), ("A02 2146", 0.5)])
    b.add("sot223", -4.6, -4.6, 0, label=[("SGM2212", 0.8), ("3.3  XTD", 0.7)])
    b.add("tant", -13.6, -4.8, 0)
    b.add("rgb", -4.2, 5.4, 0, size=(3.5))
    b.add("sod", -20.6, 0.0, 90)
    b.add("sot23", -9.0, -0.6, 0)
    b.add("sot23", 1.4, 5.8, 90)
    b.add("led", 1.6, -1.4, 90, color="red")
    passives(b, [("c0603", -17.6, 3.6, 90), ("c0402", -9.6, 5.4, 90), ("c0402", -9.6, 2.6, 90), ("r0402", -8.2, 7.4, 0),
                 ("c0805", -9.4, -5.6, 90), ("r0402", -17.2, -1.2, 0), ("r0402", -17.2, -2.6, 0), ("c0402", -16.6, 7.6, 0),
                 ("r0402", 1.6, 1.4, 90), ("c0603", 0.0, -5.6, 90), ("r0402", -1.0, 2.2, 0), ("c0402", -6.0, 1.6, 0),
                 ("r0402", -17.6, -6.6, 90), ("c0402", 3.4, -5.0, 90), ("r0402", -4.4, 1.6, 0)])
    b.text("BOOT", -21.2, 4.6, 0.85)
    b.text("RST", -21.2, -4.6, 0.85)
    b.text("ESP32-S3-DevKitC-1", -4.0, 1.6, 1.7, bold=True, side="bottom")
    b.text("ESP32-S3-WROOM-1  /  2.4 GHz Wi-Fi + BLE 5", -4.0, -1.6, 0.85, bold=True, side="bottom")
    b.line([(-22.0, 4.2), (14.0, 4.2)], side="bottom")
    b.line([(-22.0, -3.6), (14.0, -3.6)], side="bottom")
    b.fan = (-6.0, 0.0, 14.0, 6.0)
    b.notes = [
        "modelled as the v1.1 board with two USB-C ports; board outline 62.7 x 25.4 mm, 22.86 mm row spacing and the position of the pin rows along the board are from memory, not the mechanical drawing",
        "pinout J1/J3 as in the Espressif user guide (GPIO43/44 are the TX/RX pins; I2C functions put on GPIO8/9, the Arduino core defaults)",
        "RST is exported as digital_in; the module can carries text markings only (no Espressif logo)",
        "small parts between the USB ports and the module are representative placements",
    ]
    return b
