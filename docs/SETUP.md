# Setup

Requirements: macOS, Rust, Node 22 or newer, pnpm, PostgreSQL 15 or newer (`brew install postgresql@16`), and Claude Code or Codex, signed in.

```sh
pnpm install
```

## Firmware compiling

```sh
brew install arduino-cli
arduino-cli core update-index --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core install arduino:avr
arduino-cli core install esp32:esp32 --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli lib install Servo ESP32Servo "Adafruit SSD1306" "Adafruit GFX Library" "Adafruit MPU6050"
```

The ESP32 package is several gigabytes.

## Run the desktop app

```sh
cd apps/desktop
pnpm tauri dev
```

Build `OSWI.app`:

```sh
pnpm tauri build --debug
open ../../target/debug/bundle/macos/OSWI.app
```

## Run in a browser (for UI work)

Terminal 1, from the repository root:

```sh
OSWI_DEV_TOKEN=choose-a-long-token cargo run -p oswi-runtime --bin oswi-devserver
```

Terminal 2:

```sh
cd apps/desktop
VITE_OSWI_DEV_URL=http://127.0.0.1:4317 VITE_OSWI_DEV_TOKEN=choose-a-long-token pnpm dev
```

Open http://localhost:1420. The development server keeps its data in `.oswi-dev/`.

## Environment variables

| Variable | Effect |
|---|---|
| `OSWI_DATA_DIR` | Data directory (default: the app data directory) |
| `OSWI_DATABASE_URL` | Use an external PostgreSQL instead of the managed one |
| `OSWI_PG_BIN` | Directory containing `pg_ctl` and `initdb` |

## Tests

```sh
cargo test --workspace
cargo clippy --workspace --all-targets
pnpm --dir apps/desktop build
```

The storage test creates and removes a temporary PostgreSQL cluster. No test calls a model.

### Libraries for the catalog's sensors, screens and motors

```sh
for lib in "Servo" "ESP32Servo" "Stepper" "AccelStepper" "Adafruit GFX Library" "Adafruit SSD1306" "Adafruit ILI9341" "Adafruit NeoPixel" "LiquidCrystal" "Adafruit MPU6050" "Adafruit BME280 Library" "Adafruit_VL53L0X" "DHT sensor library" "OneWire" "DallasTemperature" "HX711 Arduino Library" "MFRC522" "TinyGPSPlus" "Keypad" "Encoder"; do arduino-cli lib install "$lib"; done
```

## CAD engine

Needed to build STEP, STL and DXF files for furniture and printed parts. Requires [uv](https://docs.astral.sh/uv/).

```sh
tools/cad/setup.sh
```
