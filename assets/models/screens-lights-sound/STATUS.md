# Batch 4 · Screens, lights and sound

Rebuild any selection with Blender 5.2 from this directory, for example:

    blender -b -t 4 --python-exit-code 1 -P scripts/build.py -- ssd1306-oled led-5mm lcd-1602 tft-24 neopixel-ring led-strip buzzer speaker relay-module

The two existing catalog entries are inputs. New entries describe generic, unverified variants. Dimensions are full X × Y × Z envelopes in application millimetres. The builder reimports each GLB into an empty scene, tests six bounds (0.025 mm tolerance) and checks each anchor against its named metal contact surface (0.015 mm tolerance). All parts use the stricter 30,000 triangle and 1,500,000 byte limits. The studio renders the imported mesh at 1200 × 1000. Materials and mesh legends are self-contained. No textures, logos or external model assets.

Electrical interface references: [NeoPixel connections](https://learn.adafruit.com/adafruit-neopixel-uberguide/basic-connections), [TFT SPI signals](https://learn.adafruit.com/adafruit-2-4-color-tft-touchscreen-breakout/spi-wiring-test), [character LCD wiring](https://learn.adafruit.com/character-lcd-with-raspberry-pi-or-beaglebone-black).

| Component | Envelope (mm) | Contacts | Triangles | GLB bytes | Modeled variant and assumptions |
| --- | --- | ---: | ---: | ---: | --- |
| ssd1306-oled | 27 × 4 × 27 | 4 | 6,564 | 388,824 | Existing catalog unchanged. Headerless blue PCB with four solder-filled lands at the catalog anchors and folded display flex. Header-equipped modules are taller. |
| led-5mm | 5 × 9 × 5 | 2 | 4,564 | 171,092 | Existing catalog unchanged. Trimmed equal-length leads end at A/K. The flanged lens fits the 5 mm catalog envelope; the fallback primitive specifies a wider 5.8 mm rim. |
| lcd-1602 | 80 × 8.6 × 36 | 16 | 22,051 | 1,232,348 | Generic 80 × 36 mm headerless HD44780-compatible board. Sixteen plated holes at 2.54 mm pitch, VSS first; A and K are the backlight terminals. Backlight resistor and outline vary by supplier. |
| tft-24 | 68 × 6.6 × 50 | 9 | 9,774 | 634,328 | Landscape 2.4-inch, 4:3 active area; generic 3.3 V nine-pin SPI carrier without touch or card reader. Header order, outline and separate LED pin are variant assumptions. Display shows a static color-bar test pattern. |
| neopixel-ring | 37 × 3.12 × 37 | 4 | 24,495 | 1,199,948 | Generic 12-pixel, 37 mm ring with a 23 mm central opening. Four front solder lands expose 5V, GND, DIN and DOUT. Their positions and the decoupling layout are illustrative. |
| led-strip | 83.33 × 1.88 × 10 | 6 | 14,409 | 885,044 | Flat five-pixel cut of 60 pixels/m tape, 10 mm wide without weatherproof coating. End pads share continuous 5V and GND rails; DOUT is the regenerated output of the fifth pixel. |
| buzzer | 12 × 12.008 × 12 | 2 | 4,279 | 99,488 | Polarized, internally driven 5 V magnetic sounder; 12 mm can and 7.6 mm lead pitch. The 4 mm trimmed leads and cap markings represent one variant. |
| speaker | 40 × 14.32 × 40 | 2 | 14,876 | 546,104 | Generic 40 mm square-frame 8 ohm dynamic speaker. Catalog anchors are on the top faces of the solder eyes below the flange. Mounting pattern, magnet and polarity lug placement vary. |
| relay-module | 50 × 16.66 × 26 | 6 | 16,079 | 1,023,156 | Generic 5 V single-channel SPDT board, VCC/GND/IN header and NC/COM/NO screw clamps. Anchors are on the clamp jaws inside the cable ports. Trigger polarity and load ratings are unspecified. |
