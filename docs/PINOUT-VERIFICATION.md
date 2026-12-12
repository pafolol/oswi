# Pinout and part verification

Owner rule: no pinout, dimension or pin position is taken from memory. Every fact below comes from a document that was downloaded and read (PDF pages rendered to images, CAD files parsed with a script). Anything not confirmed is listed as unverified and is carried in the catalog entry's `unverified_fields`.

## How the catalog shows it

- `verification` (assets/catalog/components.json, `Verification` in `crates/oswi-catalog/src/lib.rs`): `unverified` (shown in amber as "sin verificar" in the Components view, and flagged `pinout_unverified` for parts with pins in the shop/BOM output), `datasheet_checked` (green, "revisada con la hoja de datos": pin names, order and the main electrical figures were matched to a manufacturer document), `physically_measured` (green, measured on a real part; none yet).
- `references`: the URLs that were actually downloaded. `unverified_fields`: what the documents did not confirm; the Components view shows it as a tooltip on the verification label.
- `datasheet_checked` does NOT mean everything matches: dimensions or details listed in `unverified_fields` remain open. Where a document disagrees with the catalog and fixing it would need a new 3D model, the difference is recorded in `unverified_fields` as `datasheet differs, not applied`.

## Summary

Electronic entries: 72. `datasheet_checked`: 14. Still `unverified`: 58. (Mechanical stock parts carry their own `unverified_fields`; bearings were checked in an earlier pass.)

Corrections made in this pass: Mega pins AREF, IOREF, SDA, SCL (and dimensions 101.6 x 53.34 mm); Uno pins SCL, SDA, AREF, GND3, IOREF, RESET; Teensy 4.0 back pads (D24-D39, SD_GND, SD_3V3, USB_DM, USB_DP, VUSB, 21 new pins); MG996R, DHT22, DS18B20, PIR, VL53L0X supply and current; RC522 3.6 V pin limit; diode and 2N3904 ratings.

Findings that need a 3D model or catalog redesign (recorded, not applied): 28BYJ-48 terminals are wire colours Blue, Pink, Yellow, Orange, Red on a 2.5 mm JST XH, not IN1-IN4 on 1.57 mm (IN1-IN4 belong to the ULN2003 board); push-button: a B3F style switch has four terminals on a 6.5 x 4.5 mm rectangle, the entry has two; HC-SR501 sources disagree on pin order; TFT 2.4 in outline matches neither source; TB6612FNG layout matches the SparkFun breakout, not Pololu's.

## Boards verified in earlier passes (not re-checked here)

ESP32 DevKitC, Arduino Nano, ESP32-S3, ESP32-C3, NodeMCU, Pico W, Raspberry Pi 5 and Zero 2 W were handled in the earlier commits (3e5088f, a8a884b, 9289e41, 3b2b973); `assets/models/boards/STATUS.md` lists what each pass still marks as from memory. They stay `unverified` in the catalog until their documents are re-read in this format.

## Components

### Arduino Uno R3 (`arduino-uno-r3`) - datasheet_checked

- Source: https://docs.arduino.cc/hardware/uno-rev3/
- Source: https://docs.arduino.cc/static/6bb7a3ca51ebee82a252f60c0b418787/A000066-cad-files.zip (UNO-TH_Rev3e.brd, Eagle board: header pads and holes)
- Checked: Header pads and mounting holes read from Eagle board UNO-TH_Rev3e.brd (A000066 CAD zip): all 25 previous pins match to 0.05 mm; SCL, SDA, AREF, GND3, IOREF and RESET added
- Unverified: geometry (component placement on the 3D model is representative, not traced)
- Unverified: dimensions_mm[1] height 15 mm and 53.4 (Eagle outline is 68.58 x 53.34 mm)
- Unverified: supply_current_ma
- Unverified: pin functions: PWM/SPI tags are not per-pin

### Sensor ultrasónico HC-SR04 (`hc-sr04`) - datasheet_checked

- Source: https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf
- Checked: Pin order VCC, Trig, Echo, GND left to right: p.2 photo + label row
- Checked: Working voltage DC 5 V, working current 15 mA, dimension 45*20*15 mm: p.1 table
- Checked: Trigger input 10 us TTL pulse; Echo is TTL-level output
- Unverified: pin pitch 2.54 mm (position deltas) - not stated in the doc
- Unverified: max_voltage 5.5 on VCC/TRIG - doc gives only DC 5 V
- Unverified: ECHO voltage 5.0 - doc only says "TTL level"; catalog keywords claim 5 V needs a divider for 3.3 V inputs, not in doc

### Driver de motores doble TB6612FNG (`tb6612fng`) - unverified

- Source: https://toshiba.semicon-storage.com/info/TB6612FNG_datasheet_en_20141001.pdf
- Source: https://cdn.sparkfun.com/assets/0/1/b/b/3/TB6612FNG.pdf
- Source: https://cdn.sparkfun.com/assets/b/0/f/7/4/SparkFun_Motor_Driver-TB6612FNG_v11c.pdf
- Source: https://www.pololu.com/product/713
- Source: https://a.pololu-files.com/picture/0J4621.1200.jpg
- Source: https://a.pololu-files.com/picture/0J4619.1200.jpg
- Source: https://www.sparkfun.com/products/14450
- Source: https://learn.adafruit.com/adafruit-tb6612-h-bridge-dc-stepper-motor-driver-breakout/pinouts
- Checked: Toshiba p.2 pin table: VM 2.5-13.5 V, Vcc 2.7-5.5 V, control inputs; p.1 Iout 1.2 A ave / 3.2 A peak; p.3 abs max VM 15 V, Vcc 6 V; operating VM 4.5-13.5 V for full current
- Checked: SparkFun schematic v11c: JP1 pin8..1 = VM,VCC,GND,AO1,AO2,BO2,BO1,GND; JP2 pin1..8 = PWMA,AIN2,AIN1,STBY,BIN1,BIN2,PWMB,GND -> exactly the catalog pin order
- Checked: SparkFun product page: 0.1 in pitch headers, VCC 2.7-5.5, VM max 15 V, 1.2 A (3.2 A peak)
- Checked: Pololu 713 page: 4.5-13.5 V recommended, VCC 2.7-5.5 V, 1 A continuous / 3 A peak, 0.1 in header pitch, 0.6 x 0.8 in board (its own header order differs: GND,VCC,AO1,AO2,BO2,BO1,VMOT,GND / PWMA..GND)
- Unverified: dimensions_mm [20.3,4,20.3] and header row spacing (z=+-7.6, i.e. 15.2 mm): SparkFun/Adafruit board outline NOT found in a downloaded drawing. Pololu board is 15.24 x 20.32 mm (0.6 x 0.8 in) with rows 0.5 in apart, a different board
- Unverified: Adafruit board pin order (not seen as image)
- Unverified: datasheet differs, not applied (needs 3D model change): pins[VM].voltage / max_voltage: catalog voltage 6.0, max 13.5, document recommended 4.5-13.5 V; datasheet absolute max VM = 15 V; derating below 4.5 V (2.5 V min per pin table)
- Unverified: datasheet differs, not applied (needs 3D model change): pins[VCC].max_voltage: catalog 5.5, document 5.5 is the operating maximum (2.7-5.5 V); absolute max is 6 V

### Motor TT con reductora (`tt-gear-motor`) - unverified

- Source: https://www.adafruit.com/product/3777
- Checked: Adafruit: rated 3-6 VDC, 1:48, body 70 x 22 x 18 mm, 200 mm wires, 150 mA no load, stall 1.1-1.5 A
- Unverified: M+/M- polarity and terminal positions (wire pair, no drawing)
- Unverified: voltage max 6 V not set on pins
- Unverified: mounting hole layout
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm: catalog [70,22.5,18.8], document 70 x 22 x 18 mm (Adafruit, rounded)

### Micro servo SG90 (`sg90-servo`) - unverified

- Source: http://www.ee.ic.ac.uk/pcheung/teaching/DE1_EE/stores/sg90_datasheet.pdf
- Source: https://www.friendlywire.com/projects/ne555-servo-safe/SG90-datasheet.pdf
- Checked: Wire colours PWM=Orange, Vcc=Red(+), Ground=Brown(-): p.7 figure and p.3 text
- Checked: Operating voltage 4.8-6 V (p.7), 4.8-6.0 V (p.4); catalog 5.0 nominal / 6.0 max consistent
- Checked: Dimensions: p.2 TowerPro listing 23.1 x 12.2 x 29.0 mm; catalog 22.8 x 12.2 x 29 is close (length differs 0.3)
- Unverified: catalog reference URL (ee.ic.ac.uk) could not be downloaded
- Unverified: Doc sources disagree on size: 22.2x11.8x31, 22x11.5x27, 26x13x24, 23x12.2x29, 32x23x28.5 (A..F table) - no authoritative drawing
- Unverified: supply_current_ma 250 - not stated
- Unverified: connector pin pitch (catalog uses 3 mm spacing) - not stated; standard servo connector pitch is not in this doc
- Unverified: connector pin order along the plug (catalog SIG,VCC,GND by z) - doc only gives wire colours/figure order PWM,Vcc,GND, consistent with catalog geometry

### Portapilas 4 × AA (`battery-4aa`) - unverified

- Source: https://files.batteryjunction.com/frontend/files/EN91.pdf
- Checked: EN91 p1: nominal 1.5 V per AA (4 in series = 6.0 V, catalog 6.0 ok); AA size 13.5-14.5 mm dia x 49.5-50.5 mm long
- Unverified: holder dimensions 62x18x58 mm (holder is generic; AA 14.5 x 50.5 would not fit as 4 in a row without checking)
- Unverified: only 6.0 V nominal; fresh 6.4 V / end 3.2 V not stated

### Módulo reductor de 5 V (`buck-5v`) - unverified

- Checked: LM2596 datasheet: VIN 4.5-40 V operating, 45 V abs max, 3 A (family only)
- Unverified: converter family is not named in the catalog and no module drawing was found; catalog Vin 7-20 V, 22 x 17 mm dimensions and pad positions unverified

### OLED SSD1306 de 0.96 pulgadas, I2C (`ssd1306-oled`) - unverified

- Source: https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf
- Checked: I2C slave address b0111100 / b0111101 selected by SA0: p.20; catalog 60 = 0x3C matches
- Checked: Controller supply VDD 1.65-3.3 V, VCC 7-15 V panel: p.6; abs max VDD -0.3..4 V, VCC 0..16 V, input up to VDD+0.3: p.47
- Checked: I2C mode pins SDAin, SDAout (tied), SCL, SA0 (D/C): p.14-15
- Unverified: MODULE pin order GND,VCC,SCL,SDA (catalog) vs VCC,GND,SCL,SDA - varies by vendor, not in controller doc
- Unverified: module VCC 3.3 / max 5.5 and pin max_voltage 5.5 (module regulator/charge pump not in doc; controller itself is 3.3 V max)
- Unverified: supply_current_ma 20 and module dimensions 27 x 27 (0.96 in) - not in doc
- Unverified: pin pitch 2.54 mm

### Módulo IMU MPU-6050 (GY-521) (`mpu6050`) - datasheet_checked

- Source: https://invensense.tdk.com/products/motion-tracking/6-axis/mpu-6050/
- Source: https://components101.com/sites/default/files/component_datasheet/MPU6050-DataSheet.pdf
- Source: https://jamtronic.com/wp-content/uploads/2022/12/GY-521.pdf
- Checked: I2C address AD0=0 1101000 (0x68), AD0=1 1101001 (0x69): InvenSense p.15, p.33; catalog i2c_address 104 = 0x68 correct
- Checked: Normal operating current 3.9 mA typ: p.14; catalog 4 ok
- Checked: Chip VDD 2.375-3.46 V, VLOGIC <= VDD: p.8, p.14
- Checked: GY-521 schematic p.2: J2 header pins 1 VCC_5V, 2 GND, 3 SCL, 4 SDA; 3.3 V LDO; 4.7k pull-ups on SDA/SCL to 3.3 V; text: power supply 3-5 V. Catalog order VCC,GND,SCL,SDA matches
- Unverified: module board dimensions 21 x 16 mm
- Unverified: header pitch 2.54 mm
- Unverified: max_voltage 5.5 on VCC (doc says 3-5 V; LDO input limit not given) and 3.6 on SCL/SDA (inferred from 3.3 V pull-ups, not stated)

### LED de 5 mm (`led-5mm`) - unverified

- Unverified: no LED datasheet downloaded (Vishay/Kingbright URLs failed); longer leg = anode, 5 mm dia, forward voltage not verified
- Unverified: pin spacing 2.54 mm (catalog +-1.27) unverified

### Resistencia de 220 Ω (`resistor-220`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Resistencia de 1 kΩ (`resistor-1k`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Resistencia de 2 kΩ (`resistor-2k`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Pulsador de 6 mm (`push-button`) - unverified

- Source: https://omronfs.omron.com/en_US/ecb/products/pdf/en-b3f.pdf
- Checked: B3F-1000: 6 +-0.2 square, height 4.3 +-0.2 (5.0 +-0.2 for -1020/-1022/-1025), four terminals, PCB holes 6.5 +-0.1 x 4.5 +-0.1 dia 1.0
- Unverified: Catalog entry is generic; Omron data used as reference only
- Unverified: contact rating 50 mA 12 VDC (not read in detail)
- Unverified: datasheet differs, not applied (needs 3D model change): pins / positions: catalog 2 pins at x=+-3 (6 mm apart, z=0), document 4 terminals on a 6.5 x 4.5 mm rectangle (1-2 and 3-4 are paired)
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm: catalog [6,5,6], document 6.0 x 4.3 (B3F-1000) high body, or 5.0 for B3F-1020 type

### Sensor ambiental BME280 (`bme280`) - unverified

- Source: https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf
- Checked: I2C address: SDO GND -> 0x76 (111011X0 write form), SDO VDDIO -> 0x77: p.33; catalog 118 = 0x76 matches default
- Checked: Chip pin names GND, CSB, SDI, SCK, SDO, VDDIO, VDD: p.38 Table 35; in I2C mode CSB connects to VDDIO, SDI=SDA, SCK=SCL
- Checked: VDD 1.71-3.6 V, VDDIO 1.2-3.6 V, abs max 4.25 V (supply), interface pins VDDIO+0.3: p.8, p.13
- Checked: Humidity-mode supply current 1.8 uA typ (1 Hz forced): p.9
- Unverified: MODULE pin order VIN,GND,SCL,SDA,CSB,SDO and 2.54 pitch are vendor-specific and not in the Bosch doc (breakout order unverified)
- Unverified: module dimensions 18 x 15 mm
- Unverified: supply_current_ma for the full device (only per-measurement currents read)
- Unverified: whether the module has a regulator / level shifter (VIN range)
- Unverified: datasheet differs, not applied (needs 3D model change): pins[CSB] note: catalog digital_in generic, document must be tied to VDDIO for I2C mode
- Unverified: pin voltages: the chip VDD is 1.71-3.6 V but the module VIN range depends on its regulator, so none is encoded; CSB must be tied to VDDIO for I2C (datasheet p.38)

### Sensor de temperatura y humedad DHT22 (`dht22`) - datasheet_checked

- Source: https://cdn-shop.adafruit.com/datasheets/Digital+humidity+and+temperature+sensor+AM2302.pdf
- Checked: Pin sequence 1 2 3 4 from left to right (front): VDD, DATA, [3], GND: p.2 dimension figure; connection diagram p.2 uses 1Pin VDD, 2Pin DATA, 4Pin GND (pin 3 unused) -> NC
- Checked: Pin pitch 2.54 mm and 0.5 mm lead: p.2 figure
- Checked: Body width 15.1 mm: p.2
- Checked: Supply 3.3-5.5 V (p.1 table) and 3.3 / 5 / 6 V min/typ/max (p.5)
- Checked: Measuring current 1 mA typ / 1.5 mA max; standby 40-50 uA: p.5
- Unverified: dimensions_mm[2] = 32.0: drawing shows 25.1 / 20.00 body and 8.5 mm leads; total length not unambiguous
- Unverified: Doc inconsistency: p.2 table lists pin 3 as GND and pin 4 as GND, but the connection diagram uses 4Pin for GND, so pin 3 = NC is inferred, not stated
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm[1] (thickness): catalog 7.34, document 7.7

### Termómetro digital DS18B20 (`ds18b20`) - datasheet_checked

- Source: https://cdn-shop.adafruit.com/datasheets/DS18B20.pdf
- Source: https://cdn.sparkfun.com/datasheets/Sensors/Temp/DS18B20.pdf
- Checked: TO-92 bottom view/front view labels GND, DQ, VDD as pins 1,2,3: p.1 of both; catalog order GND,DQ,VDD matches (front view, left to right)
- Checked: Supply 3.0-5.5 V, active current 1 mA typ / 1.5 mA max, abs max -0.5 to 6.0 V on any pin: Dallas doc p.24
- Unverified: TO-92 body dimensions 4.86 x 17.05 x 3.869 and 1.27 mm lead pitch - neither downloaded doc contains a package drawing (only linked externally)
- Unverified: x-axis sign convention of the position values

### Receptor GPS NEO-6M con antena de parche (`gps-neo6m`) - unverified

- Source: https://content.u-blox.com/sites/default/files/products/documents/NEO-6_DataSheet_(GPS.G6-HW-09005
- Checked: NEO-6 DS p12: chip pins TxD1 (20), RxD1 (21), GND; VCC 2.7-3.6 V for NEO-6Q/M/P/V/T (p15), abs max 3.6 V (p14); NEO-6G 1.75-1.95 V
- Checked: module-level names VCC,RX,TX,GND map to the chip UART1 pins RxD1/TxD1
- Unverified: 4-pin module order VCC,RX,TX,GND and 2.54 pitch (vendor board, no drawing found)
- Unverified: module supply: chip needs 2.7-3.6 V; the common blue breakout has an onboard regulator (3.3-5 V) - unverified, add voltage fields cautiously
- Unverified: module dimensions 72.95x9.65x25.5 (catalog) - unverified (the 25.5 mm patch antenna size etc.)
- Unverified: RX/TX naming is from the module viewpoint (RX = input to GPS)

### Módulo fotorresistencia con comparador (`light-ldr-module`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Módulo seguidor de línea TCRT5000 (`line-follower-tcrt5000`) - unverified

- Source: https://www.vishay.com/docs/83760/tcrt5000.pdf
- Checked: TCRT5000 DS p1: phototransistor C,E / emitter A,C pinout; package 10.2 x 5.8 x 7 mm; peak distance 2.5 mm; IF max 60 mA; emitter 950 nm
- Unverified: 3-pin module (OUT,GND,VCC) is a comparator board (LM393 typical) - no datasheet/drawing for it
- Unverified: module size 36x12 and pin order unverified
- Unverified: module supply 3.3-5 V unverified

### Amplificador HX711 para celda de carga (`load-cell-hx711`) - unverified

- Source: https://cdn.sparkfun.com/datasheets/Sensors/ForceFlex/hx711_english.pdf
- Checked: HX711 DS p1: supply 2.6-5.5 V, <1.5 mA, 24-bit; p2 table: DVDD/AVDD 2.6-5.5 V, VSUP 2.7-5.5 V; DOUT (pin12), PD_SCK (pin11) -> module names DT/SCK ok
- Checked: Channel A: INA-/INA+, channel B: INB-/INB+ naming consistent with A-,A+,B-,B+
- Unverified: module 4-pin header order GND,DT,SCK,VCC and 6-pin terminal order E+,E-,A-,A+,B-,B+ are breakout-board specific: no module drawing downloaded
- Unverified: module dimensions 33x20 mm unverified
- Unverified: VCC range for the module: chip 2.6-5.5 V (put in max_voltage 5.5 only if board has no other limiter)

### Micrófono electret con amplificador MAX4466 (`microphone-max4466`) - unverified

- Source: https://courses.physics.illinois.edu/PHYS371/sp2023/code/MAX4465-MAX4469.pdf
- Source: https://www.adafruit.com/product/1063
- Checked: MAX4466 DS p1: supply +2.4 V to +5.5 V, gain stable >= +5, 600 kHz GBW, 5-pin SC70
- Checked: Adafruit product 1063: 'connect GND to ground, VCC to 2.4-5VDC'; output DC bias VCC/2; PCB thickness 1.6 mm, 7.8 mm incl. microphone
- Unverified: pad order OUT,GND,VCC and 2.54 pitch (Adafruit page text lists connections but no pin drawing was seen)
- Unverified: module size 20x14 mm; catalog height 12.1 vs Adafruit 7.8 mm incl. mic (probably includes header pins, unverified)
- Unverified: Adafruit recommends 2.4-5 V; chip allows 5.5 V

### Módulo sensor de gas MQ-2 (`mq2-gas`) - unverified

- Source: https://www.pololu.com/file/0J309/MQ2.pdf
- Checked: MQ-2 DS p1: heater voltage VH 5.0 V +-0.2 V (AC or DC), heater power <=900 mW, heater resistance 31 ohm +-3, loop voltage Vc <=24 V DC, preheat >48 h; sensor body about 16.8 dia
- Checked: AO/DO/GND/VCC: DS only describes the bare sensor (A,B,H pins), not the module
- Unverified: module pin order AO,DO,GND,VCC (vendor specific, no drawing)
- Unverified: module outline 36x22 and spacing unverified
- Unverified: catalog voltage: module VCC should be 5 V (heater 5.0+-0.2 V) - not yet encoded

### Detector de movimiento PIR HC-SR501 (`pir-hc-sr501`) - unverified

- Source: https://cdn.shopify.com/s/files/1/0015/7571/4865/files/datasheet.pdf
- Source: https://roboter-bausatz.de/datasheet/RBS10003.pdf
- Checked: Output 3.3 V high: both docs
- Checked: Module size 32x24x18 mm: RBS p.2
- Checked: Supply 5-20 V (shopify p.1) vs 4.5-20 V (RBS p.2), standby 60 uA (RBS p.2)
- Unverified: pin ORDER: shopify p.1 photo labels left-to-right Power, Output, Ground (arrow order); RBS p.2 lists 1 GND, 2 VCC, 3 OUT. The sources conflict; catalog VCC,OUT,GND follows the photo only. UNRESOLVED
- Unverified: pin pitch 2.54 mm - not in docs
- Unverified: supply_current_ma
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm: catalog [32.0, 23.85, 24.0], document doc says 32 x 24 x 18 mm; height 23.85 vs 18 differs (could include lens dome in catalog)

### Módulo lector RFID MFRC522 (`rfid-rc522`) - datasheet_checked

- Source: https://fab.cba.mit.edu/classes/863.25/people/YuWang/files/MFRC522.pdf
- Source: https://shillehtek.com/blogs/shillehtek-product-manuals/rc522-rfid-reader-writer-module-13-56mhz-kit-for-arduino-manual
- Checked: MFRC522 DS p7 Table 3: pin 24 SDA = NSS (SPI), pin 29 SCK, pin 30 MOSI, pin 31 MISO, pin 23 IRQ -> module names SDA,SCK,MOSI,MISO,IRQ ok
- Checked: DS Table 150 (p74): VDD abs max +4.0 V; Table 151: operating 2.5 / 3.3 / 3.6 V -> 3.3 V only
- Checked: Order SDA,SCK,MOSI,MISO,IRQ,GND,RST,3.3V is the reverse of the VCC,RST,GND,IRQ,MISO,MOSI,SCK,SDA order seen in web listings (same sequence)
- Unverified: module 8-pin header order is only confirmed by secondary listings, no vendor module drawing was downloaded
- Unverified: module size 60x40 mm and header pitch 2.54 unverified (only secondary web sources)
- Unverified: catalog max_voltage fields empty; chip abs max is 4.0 V (suggest max_voltage 3.6)
- Unverified: max_voltage 3.6 derived from the MFRC522 operating range 2.5-3.6 V (absolute maximum 4.0 V)

### Sensor capacitivo de humedad del suelo v1.2 (`soil-moisture`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Sensor de tiempo de vuelo VL53L0X (`vl53l0x`) - unverified

- Source: https://www.st.com/resource/en/datasheet/vl53l0x.pdf
- Checked: I2C address 0x52 (8-bit form) p.3 = 0x29 7-bit; catalog 41 = 0x29 matches (conversion by shifting right one bit)
- Checked: Chip pins AVDD, AVDDVCSEL, XSHUT (active low input), GPIO1 (open-drain interrupt output), SDA, SCL, GND: p.4 Table 3
- Checked: Operating voltage 2.6-3.5 V, abs max AVDD 3.6 V: p.3, p.19; 2V8 mode IO high must equal AVDD
- Checked: Active ranging average 19 mA typ, 20 mA max at 10 Hz, peak 40 mA: p.20
- Checked: Package 4.4 x 2.4 x 1.0 mm: p.3
- Unverified: MODULE pin order VIN,GND,SCL,SDA,GPIO1,XSHUT and 2.54 pitch - vendor-specific, not in ST doc
- Unverified: module dimensions 20 x 13 mm and whether module has a regulator/level shifter
- Unverified: pin voltages: the chip AVDD is 2.6-3.5 V but the module VIN range depends on its regulator, so none is encoded

### Driver para motor paso a paso A4988 (`a4988-driver`) - datasheet_checked

- Source: https://www.allegromicro.com/-/media/files/datasheets/a4988-datasheet.pdf
- Source: https://www.pololu.com/product/1182
- Source: https://a.pololu-files.com/picture/0J10061.1200.jpg
- Checked: Pololu board bottom-view picture: left column top-bottom VMOT,GND,2B,2A,1A,1B,VDD,GND; right column EN,MS1,MS2,MS3,RST,SLP,STEP,DIR -> identical to catalog order
- Checked: Board 0.6 in x 0.8 in = 15.24 x 20.32 mm; 0.1 in pitch, hole rows ~0.5 in apart (measured from picture, consistent with catalog z=+-6.35)
- Checked: Pololu page: VMOT 8-35 V, VDD 3-5.5 V, ~1 A per phase without heat sink, 2 A with cooling
- Checked: Allegro A4988 datasheet: abs max VBB 35 V, IOUT +-2 A, VDD -0.3..5.5 V, logic in -0.3..5.5 V; operating VDD 3-5.5 V
- Unverified: dimensions_mm y=12.35 (height incl. pins/potentiometer): not given in downloaded drawing

### Ventilador axial de 30 mm (`fan-30mm`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Módulo doble puente H L298N (`l298n-driver`) - unverified

- Source: https://www.st.com/resource/en/datasheet/l298.pdf
- Source: https://media.jaycar.com.au/product/resources/XC4492_manualMain_154666.pdf
- Source: https://components101.com/modules/l293n-motor-driver-module
- Checked: ST L298 Table 1: VS abs max 50 V, VSS 7 V, input/enable -0.3..7 V, IO 2 A DC per channel (3 A non-repetitive 100 ms); operating supply up to 46 V
- Checked: Keyestudio sheet: L298N ST, logic 5 V, drive 5-35 V, 2 A per bridge, 25 W; board 43*43*27 mm; 78M05 onboard, remove 5V jumper above 12 V
- Checked: Components101: ENA/ENB speed (PWM) pins, IN1-IN4 direction, 5V pin is output when jumper fitted
- Unverified: Module header ORDER and positions (ENA, ENA_5V jumper, IN1..IN4, ENB) and screw-terminal positions: no drawing/schematic with pin positions downloaded
- Unverified: Pin voltages: VS 5-35 V operating, ENA_5V/5V as output only with jumper
- Unverified: 5V pin max
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm: catalog [43,26,43], document 43 x 43 x 27 mm per Keyestudio sheet (height 26 vs 27, minor, clone-dependent)

### Servo MG996R con engranajes metálicos (`mg996r-servo`) - datasheet_checked

- Source: https://www.electronicoscaldas.com/datasheet/MG996R_Tower-Pro.pdf
- Checked: Pin order PWM (orange), Vcc (red), Ground (brown): p.2 figure; catalog SIG,VCC,GND matches
- Checked: Body 40.7 x 19.7 x 42.9 mm: p.1; catalog height 42.9, depth 19.7 match
- Checked: Operating voltage 4.8-7.2 V, running current 500-900 mA (6 V), stall 2.5 A (6 V): p.2
- Unverified: dimension 54.5 mm (overall length including mounting ears) - doc gives only body 40.7
- Unverified: pin spacing 1.55 mm (position deltas) - not in doc; looks inconsistent with sg90 3 mm entry and with a standard 3-pin connector
- Unverified: SIG pin max_voltage

### Micro motorreductor metálico N20 (`n20-gear-motor`) - unverified

- Source: https://www.pololu.com/file/0J949/micro-metal-gearmotor-dimensions.pdf
- Source: https://www.pololu.com/product/3037
- Checked: Drawing p.3: gearbox cross section 12 x 10 mm, shaft dia 3 D, shaft 10 mm long, L 9 mm gearbox, motor 15.4 mm, rear 0.8 mm bump (OL max 25.6 mm excl. shaft), motor body Pololu 10x12 gearbox
- Unverified: dimensions_mm x=37: Pololu 10:1 total ~ 10 + 25.6 = 35.6 (+0.7 bearing), differs by ~1-1.4 mm; other gear ratios longer (1000:1 = 29.1 OL)
- Unverified: terminal positions/polarity: drawing shows rear solder tabs without labels
- Unverified: voltage (6 V / 12 V variants): not set in catalog

### Motor paso a paso bipolar NEMA 17 (`nema17-stepper`) - unverified

- Source: https://www.pololu.com/product/1200
- Source: https://a.pololu-files.com/picture/0J2980.1200.png
- Checked: Drawing: 42.3 max square, 31+-0.2 hole spacing, 4-M3 depth 4.5 min, pilot dia 22, shaft dia 5 D-cut, shaft length 24+-1, leads 300+-10 mm AWG26
- Checked: Pololu spec: 4 V, 1.2 A/coil, 3.3 ohm, 1.8 deg, body 48 mm; red-blue pair = coil 1, black-green pair = coil 2 (yellow/white = centre taps)
- Unverified: body length 40 mm (catalog 64 = 40 + 24 shaft): the Pololu motor has 48 mm body, 40 mm not confirmed in a downloaded drawing
- Unverified: pin order A+,A-,B+,B-: wire colours only (Pololu colors: red/blue coil A, black/green coil B); catalog positions are model-only
- Unverified: pin positions

### Solenoide de armazón abierto de 12 V (`solenoid-12v`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Motor paso a paso con reductora 28BYJ-48 (`stepper-28byj48`) - unverified

- Source: https://microcontroller-course.web.cern.ch/Project_Material/resources/stepd-01-data-sheet-1143075.pdf
- Source: https://cdn.shopify.com/s/files/1/0015/7571/4865/files/datasheet_28BYJ-48.pdf
- Source: https://www.ti.com/lit/ds/symlink/uln2003a.pdf
- Source: https://pcb.mit.edu/labs/lab_01_Altium/eXH.pdf
- Checked: Kiatronics: 5 VDC, 4 phase, speed variation ratio 1/64, stride angle 5.625 deg/64, DC resistance 50 ohm +-7%; connector JST XHP-5 (drawing text)
- Checked: Wiring diagram: 1 Blue, 2 Pink, 3 Yellow, 4 Orange, 5 Red (Red is the common tap of both coils)
- Checked: Drawing: body dia 28 mm, mounting ear hole spacing 35+-0.2 mm, ear R3.5 -> 42 mm overall (matches catalog 42), shaft dia 5, wire 250+-10 mm
- Checked: TI ULN2003 datasheet: 7 Darlington channels, 500 mA, 50 V outputs, pins 1B-7B =1-7, GND 8, COM 9, 7C-1C =10-16
- Unverified: dimensions_mm [42,29,36]: ear width 42 and diameter 28 confirmed; 29 and 36 (box/overall depth) not dimensioned in the drawing readably
- Unverified: ULN2003 driver board schematic and its 4-pin/5-pin header pitch: no board drawing downloaded (generic board)
- Unverified: gear ratio exact value (datasheet says 1/64 nominal; clones often 1/63.68)
- Unverified: datasheet differs, not applied (needs 3D model change): pins names: catalog IN1,IN2,IN3,IN4,COM (driver-board names), document Motor leads per datasheet connector: 1 Blue, 2 Pink, 3 Yellow, 4 Orange, 5 Red(COM, +5 V). IN1..IN4 belong to the ULN2003 board
- Unverified: datasheet differs, not applied (needs 3D model change): pins[*].position pitch: catalog 1.57 mm spacing, document JST XH connector pitch is 2.5 mm (datasheet says XHP-5)

### Mini bomba de agua sumergible de CC (`water-pump-mini`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Arduino Mega 2560 Rev3 (`arduino-mega-2560`) - datasheet_checked

- Source: https://docs.arduino.cc/hardware/mega-2560/
- Source: https://docs.arduino.cc/static/00ab83283ad8f7aae17832d0fe1b1d51/A000067-cad-files.zip (MEGA2560_Rev3e.brd, Eagle board: header pads, holes, outline)
- Source: https://docs.arduino.cc/resources/pinouts/A000067-full-pinout.pdf
- Source: https://github.com/arduino/ArduinoCore-avr/blob/master/variants/mega/pins_arduino.h (pin to port map)
- Checked: Header pads (all 9 rows, 85 catalog pins incl. the new AREF, IOREF, SDA, SCL), mounting holes and the 101.6 x 53.34 mm outline read from the Eagle board MEGA2560_Rev3e.brd (A000067 CAD zip) with a script; D22-D53 to AVR ports checked against ArduinoCore-avr pins_arduino.h; header order checked against the official A000067 pinout PDF page
- Unverified: geometry (component placement on the 3D model is representative, not traced)
- Unverified: dimensions_mm[1] height 15 mm (connector heights not in the CAD files)
- Unverified: supply_current_ma
- Unverified: VIN voltage range
- Unverified: pin functions other than I2C/UART (spi, pwm tags are not per-pin)

### Teensy 4.0 (`teensy-4-0`) - datasheet_checked

- Source: https://www.pjrc.com/store/teensy40.html
- Source: https://www.pjrc.com/teensy/dimensions_teensy40.png
- Source: https://www.pjrc.com/store/teensy40_card10a_rev2.png (front pin card)
- Source: https://www.pjrc.com/store/teensy40_card10b_rev2.png (back-side pin card)
- Checked: Front pin card (card10a): top row VIN, GND, 3V3, 23..13 and bottom row G, 0..12, end holes On/Off, Program, GND, 3.3V, VBat; back card (card10b): pins 24-33 pads, SD pads 34-39 + GND + 3.3V, USB host D-/D+, VUSB; dimensions_teensy40.png: 35.56 x 17.78 mm, 2.54 pitch, 15.24 mm row spacing, 10.16 mm end-hole span, back pad offsets 24.59, 4.17, 7.9, 0.64 mm
- Unverified: dimensions_mm[1] height 12.6 mm (includes the modelled headers; PJRC drawing gives 1.57 mm board, 3.07 mm USB connector)
- Unverified: back-pad sizes and the +-1.27 mm USB pad rows (read off drawing pixels, about +-0.15 mm)
- Unverified: back-pad positions in x use the drawing dimensions 24.59, 4.17, 7.9 and 0.64 mm from the first hole
- Unverified: VUSB direction and kind (power_out assumed)
- Unverified: supply_current_ma
- Unverified: pin functions beyond I2C D18/D19 and UART D0/D1

### Buzzer activo de 5 V (`buzzer`) - unverified

- Unverified: everything: no manufacturer datasheet downloaded; catalog "5 V active magnetic buzzer 12 mm" is generic; polarity/pin spacing 7.6 unverified

### LCD de 16 × 2 caracteres (`lcd-1602`) - datasheet_checked

- Source: https://cdn.sparkfun.com/assets/5/7/d/0/3/GDM1602K.pdf
- Source: https://www.sparkfun.com/datasheets/LCD/HD44780.pdf
- Checked: GDM1602K p1: pins 1-16 = VSS,VDD,V0,RS,R/W,E,DB0-DB7,A,K (matches catalog order)
- Checked: Drawing: pin pitch 2.54 x15 = 38.1 (catalog first-to-last 32.5..5.6 = 38.1)
- Checked: Module dimension 80.0x36.0 mm, VDD 5 V (4.7-5.5), abs max VDD-VSS 5.5 V, BKL anode +4.2 V / VF typ 4.2 V, IF 120 mA typ/160 max
- Unverified: header position offset: drawing puts pin 1 8.0 mm from left edge and row 2.5 mm from top edge (outline tol +-0.5); catalog has pin1 at x=-32.5 (=7.5 from edge) and z=-16.22 (=1.78 from edge) -> ~0.5 mm in x and ~0.7 mm in z differences, not corrected
- Unverified: thickness 8.6 mm (drawing shows 9.5 max with LED BKL, 8.6 body dims)
- Unverified: backlight A/K voltage/current not in catalog (add 4.2 V / 120 mA if wanted; many 1602 modules include a series resistor, vendor specific)

### Tira LED RGB direccionable (`led-strip`) - unverified

- Source: https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf
- Checked: WS2812B p2: pins 1 VDD, 2 DOUT, 3 VSS, 4 DIN; operating VDD 4.5-5.5 V, abs max VDD 3.5-5.3 V (as printed), VI -0.5..VDD+0.5; package 5.0 x 5.0 mm
- Unverified: strip connector pad order 5V,DIN,GND / 5V_OUT,DOUT,GND_OUT is strip-specific
- Unverified: strip length 83.33 and LED pitch not checked
- Unverified: note datasheet abs max 5.3 V: catalog max_voltage should be 5.3 for the LED (use 5.5 as operating limit)

### Anillo RGB direccionable de 12 píxeles (`neopixel-ring`) - unverified

- Source: https://www.adafruit.com/product/1643
- Source: https://www.adafruit.com/product/1463
- Source: https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf
- Checked: Adafruit 1643 (12 x 5050): outer diameter 36.8 mm, inner 23.3 mm, thickness 6.7 mm -> catalog 37 mm matches the 12-LED ring
- Checked: Adafruit 1463 (16 LED): outer diameter 44.5 mm - catalog does not model this
- Checked: Adafruit: power 5 VDC (4-7 V works); WS2812B/SK6812 LEDs
- Unverified: pad names/angular positions of 5V,DIN,GND,DOUT (no drawing viewed)
- Unverified: 7 mm vs 3.12 mm thickness interpretation
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm[1] thickness: catalog 3.12, document 6.7 (Adafruit lists 6.7 mm thickness)

### Módulo de relé de un canal (`relay-module`) - unverified

- Source: https://www.circuitbasics.com/wp-content/uploads/2015/11/SRD-05VDC-SL-C-Datasheet.pdf
- Checked: Songle SRD-05VDC-SL-C: coil 5 V, 71.4 mA, 70 ohm; contacts 10 A 125/250 VAC, 28 VDC, 7A 240VDC (CCC); relay body 19.1 x 15.5 x 15.3 max; pins 12.2 mm / 2 mm spacing (read from drawing)
- Unverified: module dimensions 50 x 26 x 16.66, header order VCC/GND/IN: vendor-specific, no module drawing downloaded; screw-terminal pitch 5.08 not confirmed
- Unverified: IN pin logic threshold

### Bocina en miniatura de 40 mm (`speaker`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### TFT SPI de 2.4 pulgadas (`tft-24`) - unverified

- Source: http://www.lcdwiki.com/2.4inch_SPI_Module_ILI9341_SKU:MSP2402
- Source: https://cdn-shop.adafruit.com/datasheets/ILI9341.pdf
- Source: https://cdn.shopify.com/s/files/1/0264/7629/files/DM-TFT24-401_Datasheet.pdf
- Source: https://www.adafruit.com/products/2478
- Checked: LCDwiki MSP2402 interface table: 1 VCC,2 GND,3 CS,4 RESET,5 DC/RS,6 SDI(MOSI),7 SCK,8 LED,9 SDO(MISO) = catalog order
- Checked: MSP2402: VCC 3.3-5 V, logic 3.3 V, 4-wire SPI, ILI9341
- Checked: ILI9341 datasheet V1.11 p.235: VDDI 1.65-3.3 V, VCI 2.5-3.3 V (chip itself is not 5 V tolerant; module regulator/level shifting is module-specific)
- Checked: DM-TFT24-401 module p4 (different vendor): 8 pins GND,VCC,CLK,MOSI,RES,DC,BLK,MISO, no CS, VCC 3.3 V -> proves order is vendor-specific
- Unverified: module outline 68x50 and thickness 6.6
- Unverified: pin pitch 2.54 mm and header position (no drawing image viewed)
- Unverified: pin voltage/max_voltage fields (catalog empty): module VCC 3.3-5 V, logic 3.3 V per LCDwiki
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm [68,*,50]: catalog 68 x 50, document MSP2402 PCB 77.18 x 42.72 mm (LCDwiki text); Adafruit 2478 PCB 53 x 60 x 4 mm, screen 43 x 60

### Pila alcalina de 9 V (`battery-9v`) - datasheet_checked

- Source: https://data.energizer.com/pdfs/522.pdf
- Checked: Energizer 522 datasheet p1: nominal 9.0 V; dims 26.5 x 17.5 mm (max), height 48.5 mm max -> catalog [26.5,48.5,17.5] ok
- Checked: terminal spacing dimension 12.45-12.95 mm (catalog 12.7)
- Unverified: terminal pin-to-pin height positions not checked

### Convertidor elevador MT3608 ajustable (`boost-converter`) - unverified

- Source: https://uploads.envistiamall.com/repository/assets/Envistia_Mall_MT3608_Boost_Converter_EM-POWER-0009.pdf
- Checked: Vendor sheet: MT3608, input 2-24 V, output up to >28 V, max 2 A, size 36 x 17 x 12 mm (matches catalog 36,12,17); photo: VOUT+/VIN+ on one edge, VOUT-/VIN- opposite
- Unverified: pad coordinates (+-16 / +-5.5) not dimensioned in the sheet
- Unverified: MT3608 chip datasheet not downloaded; vendor sheet only

### Jack de alimentación CC de 5.5 × 2.1 mm con interruptor (`dc-jack`) - unverified

- Source: https://www.sameskydevices.com/product/resource/pj-102a.pdf
- Checked: PJ-102A p2: mating plug dia 5.5 mm, center pin dia 2.0 mm, body 14.4 x 9.0 x 11.0 mm; rating 24 V DC, 2.5 A max (p1); terminals 1 center,2 sleeve,3 switch/shield per schematic
- Unverified: pin positions (CENTER x=5, SLEEVE x=-1, SWITCH) not verified
- Unverified: catalog has no voltage/current: add rated 24 V, 2.5 A for PJ-102A
- Unverified: plug inner 2.1 mm vs jack 2.0 mm pin: the 2.0 mm pin mates with a 2.1 mm plug, standard
- Unverified: datasheet differs, not applied (needs 3D model change): dimensions_mm [14.5,14,9]: catalog 14.5 x 14 x 9, document 14.4 x 11 x 9 for PJ-102A (14 mm height does not match this jack)

### Portapilas para una celda 18650 (`holder-18650`) - unverified

- Source: https://e2e.ti.com/cfs-file/__key/communityserver-discussions-components-files/196/Panasonic-NCR18650B-datasheet.pdf
- Checked: NCR18650B p1: max dia 18.5 mm, max height 65.3 mm, nominal 3.6 V, charge 4.20 V, discharge cut-off 2.5 V
- Unverified: holder body 78x20x21 mm unverified (generic holder)
- Unverified: datasheet differs, not applied (needs 3D model change): V+ voltage: catalog 3.7, document 3.6 nominal (Panasonic NCR18650B); full 4.2 V, cut-off 2.5 V

### Batería LiPo de una celda (pouch) (`lipo-battery`) - unverified

- Unverified: no manufacturer datasheet downloaded; 3.7 V nominal / 4.2 V full / 3.0 V cut-off is typical but unverified; dimensions 62x6x30 generic

### Cargador USB-C TP4056 con protección (`tp4056-charger`) - unverified

- Source: https://www.nznelectronics.co.nz/apps/nzn/doc/tp4056-usb-c-lithium-battery-charging-module-5v-1a-18650-protection/28575571542112
- Source: https://dlnmh9ip6v2uc.cloudfront.net/datasheets/Prototyping/TP4056.pdf
- Checked: TP4056 datasheet: charge voltage fixed 4.2 V +-1.5%, 1000 mA max charge, Vcc 4.0-8.0 V (abs max 8 V), BAT pin current 1200 mA
- Checked: NZN guide: right edge top to bottom OUT+, B+, B-, OUT- = catalog order; USB-C input, 5 V nominal only, 1 A nominal, 1S only
- Unverified: IN+/IN- pads at left (x=-11.8): not shown on NZN diagram (USB-C at left) -> positions unverified
- Unverified: dimensions_mm 28 x 4.8 x 17: not in a downloaded drawing
- Unverified: OUT voltage follows the cell (not regulated); catalog fine

### Joystick de pulgar de dos ejes (`joystick`) - unverified

- Unverified: everything: KY-023 style module has no official maker drawing; order GND,+5V,VRx,VRy,SW and 2.54 pitch unverified

### Teclado de membrana 4 × 4 (`keypad-4x4`) - unverified

- Unverified: everything: no datasheet downloaded; row/column order and 2.54 pitch connector unverified

### Potenciómetro lineal de 10 kΩ (`potentiometer`) - unverified

- Unverified: everything: no datasheet downloaded; pin pitch 5.0 and dimensions unverified; wiper = terminal 2 is the universal convention but not verified by a document

### Encoder rotativo incremental (`rotary-encoder`) - unverified

- Source: https://www.bourns.com/docs/Product-Datasheets/PEC11R.pdf
- Checked: PEC11R p.1: A, C(common), B channel pins in that order; A-B distance 5.0 mm (2.5 mm pitch); switch version pins; 10 mA @ 5 VDC; 2-bit quadrature; 12.5 mm wide
- Unverified: dimensions_mm [12.63,29,14.44]: Bourns shows 12.5 and 13.4 (14.0 for another version); differences 0.13 / 1.0 mm; 29 height (shaft) not confirmed
- Unverified: Alps EC11 not downloaded
- Unverified: switch pin offset (z=-7)

### Interruptor de palanca miniatura (`toggle-switch`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Protoboard mini de 170 puntos (`breadboard`) - unverified

- Source: https://www.farnell.com/datasheets/4789863.pdf
- Source: https://sparkfun.com/products/12043
- Checked: Catalog has 17 columns x 10 rows (A-J), i.e. 170 tie points, 46x35 -> a mini breadboard, not 830 points
- Checked: Adafruit 239 full-size 830: 2.2 in x 7 in (165 x 55 mm) / 16.3 x 5.3 x 1 cm; Adafruit 64 half 400: 3.25 x 2.2 in
- Checked: 170-point mini: Farnell sheet HxWxD 8 x 33 x 46 mm and 17 rows of 5 points per side; SparkFun PRT-12043 47 x 35 x 10 mm
- Unverified: height 6.5 mm (sources give 8-10 mm for 170-point minis)
- Unverified: pitch 2.54 mm (no manufacturer drawing downloaded)

### Capacitor radial de 47 µF (`capacitor`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Diodo rectificador 1N4007 (`diode`) - datasheet_checked

- Source: https://www.vishay.com/docs/88503/1n4001.pdf
- Checked: p1: 1N4007 VRRM 1000 V, IF(AV) 1.0 A, VF 1.1 V; polarity: color band marks cathode
- Checked: p4 DO-41 outline: body dia 2.0-2.7 mm, body length 4.1-5.2 mm, lead dia 0.71-0.86, leads 25.4 mm min
- Unverified: catalog length 14 mm (pins at +-7) is lead span, not specified by datasheet
- Unverified: catalog has no voltage/current: add 1000 V / 1 A

### Cables jumper macho-macho (`jumper-wires`) - unverified

- Unverified: generic - unverified: not checked against a datasheet (time budget)

### Transistor NPN 2N3904 (`transistor`) - datasheet_checked

- Source: https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf
- Checked: onsemi 2N3903/2N3904 datasheet p.1: TO-92 Style 1, pin 1 emitter, 2 base, 3 collector; catalog order E-B-C (marking view, legs down) matches
- Checked: P2N2222A p1: TO-92 style 17 pin 1 COLLECTOR, 2 BASE, 3 EMITTER; Vceo 40 V, Vcbo 75 V, Vebo 6 V, Ic 600 mA, PD 625 mW
- Unverified: body dimensions 4.9 x 10.5 x 3.7 mm (TO-92 outline drawing not read)
- Unverified: lead pitch 1.27 mm
- Unverified: hFE and switching figures not encoded

### Not checked in this pass

No manufacturer document was read for these entries; they stay `unverified`: `esp32-devkitc`, `wheel-65mm`, `caster-ball`, `arduino-nano`, `esp32-c3-mini`, `esp32-s3-devkitc`, `esp8266-nodemcu`, `raspberry-pi-5`, `raspberry-pi-pico-w`, `raspberry-pi-zero-2w`, `caster-swivel-50-plate`.

## Method notes

- Arduino boards: Eagle `.brd` files from the product page's CAD zip, parsed with `xml.etree` (pad coordinates, rotations, holes). Teensy: PJRC's dimensions PNG and pin cards were looked at; dimensions printed on the drawing were used first, pixel measurements only for pad sizes and the USB pad rows (about +-0.15 mm).
- Module breakouts (BME280, VL53L0X, SSD1306, GPS, HX711, MQ-2 and similar) have no single maker; the chip datasheet was checked and the module pin order is marked unverified.
- Model rebuilds: `assets/models/boards/scripts/build_board.py` (new header kind `pads_bottom` for SMD pads on the underside); the Mega and Uno GLBs did not change (the extra pins were already modelled and labelled).
