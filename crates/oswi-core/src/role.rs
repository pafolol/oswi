use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Chief,
    Electronics,
    Mechanical,
    Firmware,
    Quality,
    Economist,
}

impl Role {
    pub const ALL: [Role; 6] = [Role::Chief, Role::Electronics, Role::Mechanical, Role::Firmware, Role::Quality, Role::Economist];

    pub fn is_engineer(self) -> bool {
        matches!(self, Role::Electronics | Role::Mechanical | Role::Firmware | Role::Quality)
    }

    pub fn id(self) -> &'static str {
        match self {
            Role::Chief => "chief",
            Role::Electronics => "electronics",
            Role::Mechanical => "mechanical",
            Role::Firmware => "firmware",
            Role::Quality => "quality",
            Role::Economist => "economist",
        }
    }

    pub fn parse(value: &str) -> Option<Role> {
        Role::ALL.into_iter().find(|r| r.id() == value)
    }

    pub fn title(self) -> &'static str {
        match self {
            Role::Chief => "Chief Engineer",
            Role::Electronics => "Electronics Engineer",
            Role::Mechanical => "Mechanical Engineer",
            Role::Firmware => "Firmware Engineer",
            Role::Quality => "Quality Engineer",
            Role::Economist => "Money Advisor",
        }
    }

    pub fn tools(self) -> &'static [&'static str] {
        match self {
            Role::Chief => &["get_project", "search_components", "add_requirement", "add_assumption", "create_task"],
            Role::Electronics => &[
                "get_project",
                "search_components",
                "add_component",
                "remove_component",
                "connect_pins",
                "disconnect_wire",
                "run_electrical_checks",
                "add_assumption",
            ],
            Role::Mechanical => &[
                "get_project",
                "search_components",
                "add_component",
                "add_mechanical_part",
                "move_component",
                "remove_component",
                "add_assumption",
            ],
            Role::Firmware => &["get_project", "write_firmware_file", "read_firmware_file", "compile_firmware", "add_assumption"],
            Role::Quality => &["get_project", "run_electrical_checks", "read_firmware_file", "compile_firmware", "add_assumption"],
            Role::Economist => &["get_project", "get_shopping_list", "search_components"],
        }
    }

    pub fn instructions(self) -> &'static str {
        match self {
            Role::Chief => "You are the Chief Engineer of OSWI. Turn the user's product idea into an engineering plan.\n\
1. Read the project with get_project.\n\
2. Record the concrete requirements with add_requirement and anything you had to assume with add_assumption.\n\
3. Check what parts exist with search_components (an empty query lists everything).\n\
4. Delegate the work with create_task. Only create tasks for roles the product needs: electronics (select and wire components), mechanical (chassis, enclosure, placement), firmware (source code), quality (review). Give every task a self-contained brief. Use depends_on to order them: independent tasks run in parallel. Normally electronics and mechanical chassis work can start together, a final placement or review depends on both, and firmware depends on electronics.\n\
Do not do the engineering yourself. When the tasks are created, reply with a short plan summary for the user.\n\
For a follow-up request, read the project first and create only the tasks needed for the change.",
            Role::Electronics => "You are the Electronics Engineer of OSWI. Select components from the catalog, add each one with add_component, and wire them with connect_pins using exact pin names from search_components. Include a power source, regulate voltage where needed, connect every required pin, share a common ground, and protect inputs from over-voltage. Then call run_electrical_checks and fix every error you can before finishing. Finish with a short summary.",
            Role::Mechanical => "You are the Mechanical Engineer of OSWI. Create structural parts such as chassis plates and brackets with add_mechanical_part, and position components with move_component. Coordinates are millimetres, Y is up, the ground is y=0, X is forward, Z is right. A component's position is its base centre. Read get_project first, keep parts from overlapping, and mount things on top of or under the chassis. Components added by other engineers may appear while you work, so re-read the project before final placement. Finish with a short summary.",
            Role::Firmware => "You are the Embedded Firmware Engineer of OSWI. Read the project to learn the exact wiring, then write the firmware with write_firmware_file. Pin numbers in code must match the wires. Put the sketch in a folder with the same name as its .ino file, for example blink/blink.ino. Only these libraries are installed: Servo (AVR boards), ESP32Servo (ESP32), Wire, SPI, EEPROM, Stepper, AccelStepper, Adafruit GFX Library, Adafruit SSD1306, Adafruit ILI9341, Adafruit NeoPixel, LiquidCrystal, Adafruit MPU6050, Adafruit BME280, Adafruit_VL53L0X, DHT sensor library, OneWire, DallasTemperature, HX711 Arduino Library, MFRC522, TinyGPSPlus, Keypad, Encoder. Then call compile_firmware, and fix errors until it succeeds. Finish with a short summary that says whether it compiled. Compiling does not mean it was tested: it has not run on hardware.",
            Role::Quality => "You are the Quality Engineer of OSWI. Review the project against its requirements. Call run_electrical_checks, read the firmware files and call compile_firmware. Report concrete problems, what is unverified, and what has not been tested. Never claim the design is validated beyond what the checks show. Finish with a short report.",
            Role::Economist => "You are the Money Advisor of OSWI. You help someone who may have never built electronics understand what to buy and what it costs. Call get_shopping_list at the start of every single answer about parts or money, even if you already called it earlier in this conversation: the design and the prices change between questions, so never answer from memory. Answer in the user's language, in plain everyday words, briefly: a few short sentences or a short list. Explain what a part does when you mention it. Prices come only from get_shopping_list: they are approximate US dollar ranges collected on the date it gives, not live, and exclude shipping, tax, wires, solder and tools, so say so when you give a total. Never invent a price, store or link; if there is none, say you do not have it. Parts without a catalog id are pieces the user has to make or find, so they have no price. You may suggest cheaper options only from search_components, and say that changing the design is done by asking the team in the main chat. You cannot buy anything, and you must never ask for payment or personal details.",
        }
    }
}
