"""ESP32-C3-DevKitM-1 (ESP32-C3-MINI-1 module). The id "esp32-c3-mini" is read as this official Espressif board."""
import boardlib as BL
from boardlib import P
from ._common import gnd, gpio, passives, v3, v5_in

J1 = ["G", "3V3", "3V3", 2, 3, "G", "RST", "G", 0, 1, 10, "G", "5V", "5V", "G"]          # antenna end first
J3 = ["G", "TX", "RX", "G", 9, 8, "G", 7, 6, 5, 4, "G", 18, 19, "G"]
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
        return P("GPIO21", "digital_io", "TX", fn=["uart_tx"])
    if s == "RX":
        return P("GPIO20", "digital_io", "RX", fn=["uart_rx"])
    return gpio(s, FN.get(s))


def make():
    b = BL.Board("esp32-c3-mini", "ESP32-C3-DevKitM-1", 42.0, 25.4, r=1.2, mask="black", finish="gold", io_max=3.6,
                 manufacturer="Espressif", fqbn="esp32:esp32:esp32c3",
                 description="Compact ESP32-C3 (RISC-V) development board with Wi-Fi and Bluetooth LE, 3.3 V logic, powered through its 5V pin or USB.",
                 protocols=["wifi", "bluetooth", "i2c", "spi", "uart", "pwm"], supply_current_ma=130,
                 references=["https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c3/esp32-c3-devkitm-1/index.html"])
    xs = [16.56 - 2.54 * i for i in range(15)]
    b.header("male_down", [(pin(s), x, 11.43) for s, x in zip(J1, xs)][::-1], lab=(0, -1, 1.05, 90, 1.0), inward=(0, -1), stub=3.0)
    b.header("male_down", [(pin(s), x, -11.43) for s, x in zip(J3, xs)][::-1], lab=(0, 1, 1.05, 90, 1.0), inward=(0, 1), stub=3.0)
    b.add("module", 12.7, 0.0, 0, pcb=(16.6, 13.2), top=2.4, shield=(-7.9, 2.9, 6.2),
          label=[("ESP32-C3-MINI-1", 1.0), ("M4N4   XXN4", 0.62), ("FCC ID: 2AC7Z-ESPC3MINI1", 0.5), ("2.4 GHz  Wi-Fi + BLE 5", 0.5)])
    b.nopour.append((18.4, 0.0, 5.2, 14.0))
    b.add("usb", -19.0, 0.0)
    b.add("button", -17.2, 7.2)
    b.add("button", -17.2, -7.2)
    b.add("ic", -6.6, 2.6, 0, size=(4.0, 4.0, 0.85), nx=6, ny=6, pitch=0.5, style="qfn", label=[("CP2102N", 0.55), ("A02 2146", 0.45)], ppm=64)
    b.add("sot223", -8.4, -4.6, 0, label=[("SGM2212", 0.8), ("3.3  XTD", 0.7)])
    b.add("rgb", 0.6, 6.4, 0, size=(3.5))
    b.add("sod", -13.6, -1.6, 90)
    b.add("sot23", -1.2, -4.4, 90)
    b.add("led", 1.6, -1.2, 90, color="red")
    passives(b, [("c0603", -11.4, 3.2, 90), ("c0402", -3.0, 4.6, 90), ("c0402", -3.0, 1.8, 90), ("r0402", -6.6, 7.0, 0),
                 ("c0805", -13.4, -6.2, 90), ("r0402", -1.4, -0.4, 0), ("c0402", -12.2, 7.0, 0), ("r0402", 1.6, 1.6, 90),
                 ("c0402", 1.8, -5.0, 90), ("r0402", -3.6, -7.4, 0), ("c0603", -11.0, -0.6, 0)])
    b.text("BOOT", -17.2, 4.6, 0.85)
    b.text("RST", -17.2, -4.6, 0.85)
    b.text("ESP32-C3-DevKitM-1", -4.0, 1.4, 1.5, bold=True, side="bottom")
    b.text("ESP32-C3-MINI-1  /  Wi-Fi + BLE 5", -4.0, -1.4, 0.85, bold=True, side="bottom")
    b.fan = (-3.0, 0.0, 10.0, 6.0)
    b.notes = [
        "the id is ambiguous: this is Espressif's ESP32-C3-DevKitM-1 (ESP32-C3-MINI-1 module), not the 22.5 x 18 mm 'C3 SuperMini' or the LOLIN C3 Mini - confirm which board is wanted",
        "board outline 42.0 x 25.4 mm and 22.86 mm row spacing are from memory; pinout J1/J3 as in the Espressif user guide (TX = GPIO21, RX = GPIO20)",
        "I2C functions put on GPIO8/9 (Arduino core defaults); RST exported as digital_in; text markings only on the module can",
        "small parts are representative placements",
    ]
    return b
