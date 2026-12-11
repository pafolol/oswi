"""NodeMCU ESP8266 v2 ("Amica", ESP-12E module, CP2102)."""
import boardlib as BL
from boardlib import NC, P
from ._common import gnd, passives, v3

LEFT = ["A0", "RSV", "RSV", "SD3", "SD2", "SD1", "CMD", "SD0", "CLK", "G", "3V3", "EN", "RST", "G", "VIN"]     # antenna end first
RIGHT = ["D0", "D1", "D2", "D3", "D4", "3V3", "G", "D5", "D6", "D7", "D8", "RX", "TX", "G", "3V3"]
FN = {"D1": ["i2c_scl"], "D2": ["i2c_sda"], "RX": ["uart_rx"], "TX": ["uart_tx"]}


def pin(s):
    if s == "G":
        return gnd()
    if s == "3V3":
        return v3()
    if s in ("RSV", "SD1", "CMD", "SD0", "CLK"):
        return NC(s)
    if s == "A0":
        return P("A0", "analog_in", vmax=3.3)
    if s in ("EN", "RST"):
        return P(s, "digital_in")
    if s == "VIN":
        return P("VIN", "power_in", v=5.0, vmax=10.0)
    return P(s, "digital_io", fn=FN.get(s))


def make():
    b = BL.Board("esp8266-nodemcu", "NodeMCU ESP8266 (ESP-12E)", 48.0, 26.0, r=1.5, mask="black", finish="gold", io_max=3.6,
                 manufacturer="NodeMCU / Ai-Thinker",
                 description="ESP8266 Wi-Fi development board (ESP-12E module), 3.3 V logic, powered through VIN or micro-USB.",
                 protocols=["wifi", "i2c", "spi", "uart", "pwm"], supply_current_ma=170,
                 references=["https://github.com/nodemcu/nodemcu-devkit-v1.0"])
    xs = [17.78 - 2.54 * i for i in range(15)]
    b.header("male_down", [(pin(s), x, 11.43) for s, x in zip(LEFT, xs)][::-1], lab=(0, -1, 1.05, 90, 0.95), inward=(0, -1), stub=3.2)
    b.header("male_down", [(pin(s), x, -11.43) for s, x in zip(RIGHT, xs)][::-1], lab=(0, 1, 1.05, 90, 0.95), inward=(0, 1), stub=3.2)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.hole(sx * 21.6, sy * 10.6, 3.0)
    b.add("module", 12.0, 0.0, 0, pcb=(24.0, 16.0), top=3.0, shield=(-11.3, 3.9, 6.1), side=(8, 2.0, -10.2), end=(6, 2.0),
          label=[("ESP8266MOD", 1.3), ("ESP-12E", 0.9), ("ISM 2.4 GHz  PA +25 dBm", 0.6), ("802.11 b/g/n", 0.6)])
    b.nopour.append((21.0, 0.0, 6.0, 16.0))
    b.add("usb", -22.0, 0.0)
    b.add("button", -16.9, 7.4, 0)
    b.add("button", -16.9, -7.4, 0)
    b.add("ic", -6.4, 2.4, 0, size=(5.0, 5.0, 0.85), nx=7, ny=7, pitch=0.5, style="qfn", label=[("SILABS", 0.55), ("CP2102", 0.62), ("DCL00X 2146", 0.45)])
    b.add("sot223", -10.2, -4.8, 0, label=[("AMS1117", 0.85), ("3.3  H2208", 0.7)])
    b.add("tant", -14.2, 2.6, 90)
    b.add("sod", -15.6, -2.6, 90)
    b.add("sot23", -3.4, -3.4, 0)
    b.add("sot23", -3.4, -6.6, 0)
    b.add("led", -1.6, 6.6, 0, color="blue")
    passives(b, [("c0603", -10.8, 3.0, 90), ("c0402", -2.2, 3.8, 90), ("c0402", -2.2, 1.2, 90), ("r0402", -6.4, 6.6, 0),
                 ("c0805", -5.6, -5.0, 90), ("r0402", -10.6, 7.0, 0), ("r0402", -1.4, -0.8, 0), ("c0603", -12.6, -8.2, 0),
                 ("r0402", -0.8, -4.6, 90), ("r0402", -4.6, 8.0, 0)])
    b.text("RST", -16.9, 5.0, 0.8)
    b.text("FLASH", -16.9, -5.0, 0.8)
    b.text("NodeMCU ESP8266  v2", -3.0, 1.6, 1.6, bold=True, side="bottom")
    b.text("ESP-12E  /  2.4 GHz Wi-Fi  /  3.3 V logic", -3.0, -1.6, 0.85, bold=True, side="bottom")
    b.fan = (-4.0, 0.0, 10.0, 6.0)
    b.notes = [
        "modelled as the narrow v2 'Amica' board (48 x 26 mm, 22.86 mm rows); the wider v3 'LoLin' clone (58 x 31 mm, 27.94 mm rows) is a different footprint",
        "pin order checked against the official nodemcu/nodemcu-devkit-v1.0 pin map (github.com/nodemcu/nodemcu-devkit-v1.0); RSV and the flash pins SD1/CMD/SD0/CLK are modelled and labelled but not exported as catalog pins",
        "SD2/SD3 (GPIO9/10) are exported as digital_io although GPIO9 is unusable on most modules; VIN max_voltage 10 V is a conservative guess for the AMS1117",
        "no fqbn (esp8266 is not in the allowed list); text markings only on the module can",
    ]
    return b
