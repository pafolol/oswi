# 3D model batches

Detailed 3D models for the OSWI component catalog. One batch per category.

Token and time figures are rough estimates scaled from the first model (ESP32-DevKitC: about 145k tokens, 15 minutes).

Actual usage reported by Codex was far lower than estimated: about 59k tokens for all of batch 2 and 70k for all of batch 3. The estimates for the batches still waiting are probably high.

Models marked **in app** already exist in the catalog and only need a 3D model. The rest also need catalog data (pins and size), which starts out unverified.

## Overview

| Batch | Category | Models | Tokens | Time | Modeled by | Status |
|---|---|---|---|---|---|---|
| 0 | ESP32-DevKitC sample | 1 | 145k | 15 min | Fable 5.2, medium | Done |
| 1 | Boards | 10 | 1.35M (actual about 275k) | 2 h (actual about 30 min) | Fable 5.2, medium | Done |
| 2 | Sensors | 15 | 1.25M | 2.5 h | Codex GPT-6.2-Astra | Done |
| 3 | Motors and drivers | 12 | 800k | 1.5 h | Codex GPT-6.2-Astra | Done |
| 4 | Screens, lights and sound | 9 | 550k | 1 h | Not assigned | Waiting |
| 5 | Power | 8 | 450k | 1 h | Not assigned | Waiting |
| 6 | Controls | 6 | 270k | 35 min | Not assigned | Waiting |
| 7 | Basic parts | 6 | 180k | 25 min | Not assigned | Waiting |
| 8 | Mechanical | 6 | 180k | 25 min | Not assigned | Waiting |

## Batch 1: Boards

- [x] `arduino-uno-r3` Arduino Uno R3 (in app)
- [x] `arduino-nano` Arduino Nano
- [x] `arduino-mega-2560` Arduino Mega 2560
- [x] `esp32-s3-devkitc` ESP32-S3 DevKitC
- [x] `esp32-c3-mini` ESP32-C3 Mini
- [x] `esp8266-nodemcu` ESP8266 NodeMCU
- [x] `raspberry-pi-5` Raspberry Pi 5
- [x] `raspberry-pi-zero-2w` Raspberry Pi Zero 2 W
- [x] `raspberry-pi-pico-w` Raspberry Pi Pico W
- [x] `teensy-4-0` Teensy 4.0

## Batch 2: Sensors

- [x] `hc-sr04` HC-SR04 ultrasonic distance (in app)
- [x] `mpu6050` MPU-6050 motion (in app)
- [x] `dht22` DHT22 temperature and humidity
- [x] `bme280` BME280 weather
- [x] `ds18b20` DS18B20 temperature
- [x] `vl53l0x` VL53L0X laser distance
- [x] `pir-hc-sr501` HC-SR501 PIR motion
- [x] `light-ldr-module` Light sensor module
- [x] `soil-moisture` Soil moisture sensor
- [x] `mq2-gas` MQ-2 gas sensor
- [x] `line-follower-tcrt5000` TCRT5000 line follower
- [x] `microphone-max4466` MAX4466 microphone
- [x] `load-cell-hx711` Load cell with HX711
- [x] `gps-neo6m` NEO-6M GPS
- [x] `rfid-rc522` RC522 RFID reader

## Batch 3: Motors and drivers

- [x] `tt-gear-motor` TT gear motor (in app)
- [x] `sg90-servo` SG90 micro servo (in app)
- [x] `tb6612fng` TB6612FNG motor driver (in app)
- [x] `mg996r-servo` MG996R servo
- [x] `n20-gear-motor` N20 gear motor
- [x] `nema17-stepper` NEMA17 stepper
- [x] `stepper-28byj48` 28BYJ-48 stepper
- [x] `l298n-driver` L298N motor driver
- [x] `a4988-driver` A4988 stepper driver
- [x] `fan-30mm` 30 mm fan
- [x] `water-pump-mini` Mini water pump
- [x] `solenoid-12v` 12 V solenoid

## Batch 4: Screens, lights and sound

- [ ] `ssd1306-oled` 0.96 inch OLED screen (in app)
- [ ] `led-5mm` 5 mm LED (in app)
- [ ] `lcd-1602` LCD 16×2
- [ ] `tft-24` 2.4 inch color TFT
- [ ] `neopixel-ring` NeoPixel ring
- [ ] `led-strip` LED strip
- [ ] `buzzer` Buzzer
- [ ] `speaker` Small speaker
- [ ] `relay-module` Relay module

## Batch 5: Power

- [ ] `battery-4aa` 4×AA battery holder (in app)
- [ ] `buck-5v` 5 V step-down regulator (in app)
- [ ] `holder-18650` 18650 holder
- [ ] `lipo-battery` LiPo battery
- [ ] `tp4056-charger` TP4056 USB charger
- [ ] `boost-converter` Boost converter
- [ ] `battery-9v` 9 V battery
- [ ] `dc-jack` DC power jack

## Batch 6: Controls

- [ ] `push-button` 6 mm push button (in app)
- [ ] `toggle-switch` Toggle switch
- [ ] `potentiometer` Potentiometer
- [ ] `joystick` Joystick module
- [ ] `rotary-encoder` Rotary encoder
- [ ] `keypad-4x4` 4×4 keypad

## Batch 7: Basic parts

- [ ] `resistor-220`, `resistor-1k`, `resistor-2k` Resistors, one shape with three color codes (in app)
- [ ] `capacitor` Capacitor
- [ ] `diode` Diode
- [ ] `transistor` Transistor
- [ ] `breadboard` Breadboard
- [ ] `jumper-wires` Jumper wires

## Batch 8: Mechanical

- [ ] `wheel-65mm` 65 mm wheel (in app)
- [ ] `caster-ball` Ball caster (in app)
- [ ] `servo-bracket` Servo bracket
- [ ] `motor-bracket` Motor bracket
- [ ] `screws-standoffs` Screws and standoffs
- [ ] `gears` Gears
