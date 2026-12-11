use oswi_catalog::{Catalog, Component, Pin, PinKind};
use oswi_core::graph::PinRef;
use oswi_core::{Finding, ProductGraph, Severity};
use std::collections::{BTreeMap, HashMap, HashSet};

struct Node<'a> {
    part_id: &'a str,
    part_name: &'a str,
    component: &'a Component,
    pin: &'a Pin,
}

impl Node<'_> {
    fn label(&self) -> String {
        format!("{} ({}) {}", self.part_name, self.part_id, self.pin.name)
    }
}

fn find_root(parents: &mut [usize], mut i: usize) -> usize {
    while parents[i] != i {
        parents[i] = parents[parents[i]];
        i = parents[i];
    }
    i
}

fn finding(rule: &str, severity: Severity, message: String, suggestion: &str, parts: &[&str]) -> Finding {
    let mut parts: Vec<String> = parts.iter().map(|p| p.to_string()).collect();
    parts.sort();
    parts.dedup();
    Finding { rule: rule.into(), severity, message, suggestion: suggestion.into(), parts }
}

type SeriesLinks<'a> = HashMap<&'a str, HashSet<&'a str>>;

fn is_battery(node: &Node) -> bool {
    node.component.category == "power_source"
}

fn series_links<'a>(nodes: &[Node<'a>], nets: &BTreeMap<usize, Vec<usize>>) -> SeriesLinks<'a> {
    let mut links: SeriesLinks = HashMap::new();
    for members in nets.values() {
        for &g in members {
            let upper = &nodes[g];
            if upper.pin.kind != PinKind::Ground || !is_battery(upper) {
                continue;
            }
            for &s in members {
                let lower = &nodes[s];
                if lower.pin.kind == PinKind::PowerOut && is_battery(lower) && lower.part_id != upper.part_id {
                    links.entry(upper.part_id).or_default().insert(lower.part_id);
                }
            }
        }
    }
    let looped: Vec<&str> = links.keys().copied().filter(|p| reaches(&links, p, p)).collect();
    for part in looped {
        links.remove(part);
    }
    links
}

fn reaches(links: &SeriesLinks, from: &str, target: &str) -> bool {
    let mut seen = HashSet::new();
    let mut stack = vec![from];
    while let Some(part) = stack.pop() {
        for &below in links.get(part).into_iter().flatten() {
            if below == target {
                return true;
            }
            if seen.insert(below) {
                stack.push(below);
            }
        }
    }
    false
}

fn stacked_below(part: &str, links: &SeriesLinks, nodes: &[Node]) -> f32 {
    links
        .get(part)
        .into_iter()
        .flatten()
        .map(|&below| {
            let own = nodes
                .iter()
                .find(|n| n.part_id == below && n.pin.kind == PinKind::PowerOut)
                .and_then(|n| n.pin.voltage)
                .unwrap_or(0.0);
            own + stacked_below(below, links, nodes)
        })
        .fold(0.0, f32::max)
}

pub fn check(graph: &ProductGraph, catalog: &Catalog) -> Vec<Finding> {
    let mut nodes: Vec<Node> = Vec::new();
    let mut index: HashMap<PinRef, usize> = HashMap::new();
    for part in &graph.parts {
        let Some(component) = part.catalog_id.as_deref().and_then(|id| catalog.get(id)) else { continue };
        for pin in &component.pins {
            index.insert(PinRef { part: part.id.clone(), pin: pin.name.clone() }, nodes.len());
            nodes.push(Node { part_id: &part.id, part_name: &part.name, component, pin });
        }
    }

    let mut parents: Vec<usize> = (0..nodes.len()).collect();
    let mut wired: HashSet<usize> = HashSet::new();
    for wire in &graph.wires {
        let (Some(&a), Some(&b)) = (index.get(&wire.from), index.get(&wire.to)) else { continue };
        wired.insert(a);
        wired.insert(b);
        let (ra, rb) = (find_root(&mut parents, a), find_root(&mut parents, b));
        parents[ra] = rb;
    }

    let mut nets: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for i in 0..nodes.len() {
        if wired.contains(&i) {
            nets.entry(find_root(&mut parents, i)).or_default().push(i);
        }
    }

    let series = series_links(&nodes, &nets);
    let mut out = Vec::new();

    for (i, node) in nodes.iter().enumerate() {
        if node.pin.required && !wired.contains(&i) {
            let (rule, suggestion) = match node.pin.kind {
                PinKind::Ground => ("missing_ground", "Connect this pin to the common ground."),
                PinKind::PowerIn => ("missing_power", "Connect this pin to a supply with the right voltage."),
                _ => ("unconnected_pin", "Wire this pin or remove the part."),
            };
            out.push(finding(rule, Severity::Error, format!("{} is not connected.", node.label()), suggestion, &[node.part_id]));
        }
    }

    for part in &graph.parts {
        let Some(component) = part.catalog_id.as_deref().and_then(|id| catalog.get(id)) else { continue };
        let is_controller = component.category == "microcontroller";
        let has_ground = component.pins.iter().any(|p| p.kind == PinKind::Ground);
        let grounded = nodes
            .iter()
            .enumerate()
            .any(|(i, n)| n.part_id == part.id && n.pin.kind == PinKind::Ground && wired.contains(&i));
        if is_controller && has_ground && !grounded {
            out.push(finding(
                "missing_ground",
                Severity::Error,
                format!("{} ({}) has no ground connection.", part.name, part.id),
                "Connect a GND pin to the common ground.",
                &[&part.id],
            ));
        }
    }

    for part in &graph.parts {
        let Some(component) = part.catalog_id.as_deref().and_then(|id| catalog.get(id)) else { continue };
        let externally_powered = nodes
            .iter()
            .enumerate()
            .any(|(i, n)| n.part_id == part.id && n.pin.kind == PinKind::PowerIn && wired.contains(&i));
        if component.usb_powered && !externally_powered {
            out.push(finding(
                "usb_power_assumed",
                Severity::Info,
                format!("{} ({}) has no wired supply, so it is assumed to be powered over USB.", part.name, part.id),
                "Wire a supply to it if the product has to run without a USB cable.",
                &[&part.id],
            ));
        }
    }

    for members in nets.values() {
        let of_kind = |kinds: &[PinKind]| -> Vec<&Node> {
            members.iter().map(|&i| &nodes[i]).filter(|n| kinds.contains(&n.pin.kind)).collect()
        };
        let sources = of_kind(&[PinKind::PowerOut]);
        let grounds: Vec<&Node> = of_kind(&[PinKind::Ground])
            .into_iter()
            .filter(|g| !sources.iter().any(|s| series.get(g.part_id).is_some_and(|below| below.contains(s.part_id))))
            .collect();
        let drivers = of_kind(&[PinKind::DigitalOut, PinKind::MotorOut]);

        if let (Some(g), Some(s)) = (grounds.first(), sources.first()) {
            out.push(finding(
                "short_circuit",
                Severity::Error,
                format!("{} is wired to ground through {}. This shorts the supply.", s.label(), g.label()),
                "Remove the wire that joins power and ground.",
                &[s.part_id, g.part_id],
            ));
        }

        if sources.len() + drivers.len() > 1 {
            let all: Vec<&&Node> = sources.iter().chain(drivers.iter()).collect();
            out.push(finding(
                "output_conflict",
                Severity::Error,
                format!("Several outputs drive the same net: {}.", all.iter().map(|n| n.label()).collect::<Vec<_>>().join(", ")),
                "Each net should have a single driver.",
                &all.iter().map(|n| n.part_id).collect::<Vec<_>>(),
            ));
        }

        let supply = sources
            .iter()
            .chain(drivers.iter())
            .filter_map(|n| n.pin.voltage.map(|v| (v + stacked_below(n.part_id, &series, &nodes), *n)))
            .max_by(|a, b| a.0.total_cmp(&b.0));
        if let Some((voltage, source)) = supply {
            for &i in members {
                let node = &nodes[i];
                if let Some(max) = node.pin.max_voltage
                    && voltage > max + 0.01
                {
                    out.push(finding(
                        "over_voltage",
                        Severity::Error,
                        format!("{} puts {voltage} V on {}, which is rated for {max} V (catalog value, unverified).", source.label(), node.label()),
                        "Use a lower supply, a regulator, or a voltage divider.",
                        &[source.part_id, node.part_id],
                    ));
                }
                if node.pin.kind == PinKind::PowerIn
                    && let Some(nominal) = node.pin.voltage
                    && voltage < nominal * 0.9
                {
                    out.push(finding(
                        "under_voltage",
                        Severity::Warning,
                        format!("{} supplies {voltage} V but {} expects about {nominal} V.", source.label(), node.label()),
                        "Check the part's minimum operating voltage or use a higher supply.",
                        &[source.part_id, node.part_id],
                    ));
                }
            }
        }

        for node in members.iter().map(|&i| &nodes[i]) {
            if node.pin.kind == PinKind::PowerIn && sources.is_empty() && !drivers.iter().any(|d| d.pin.kind == PinKind::MotorOut) {
                let through_passive = members.iter().any(|&i| nodes[i].pin.kind == PinKind::Passive);
                if !through_passive {
                    out.push(finding(
                        "missing_power",
                        Severity::Error,
                        format!("{} is wired but nothing on that net supplies power.", node.label()),
                        "Connect it to a power output.",
                        &[node.part_id],
                    ));
                }
            }
        }

        let mut addresses: HashMap<u8, HashSet<&str>> = HashMap::new();
        for node in members.iter().map(|&i| &nodes[i]) {
            if node.pin.functions.iter().any(|f| f == "i2c_sda")
                && let Some(address) = node.component.i2c_address
            {
                addresses.entry(address).or_default().insert(node.part_id);
            }
        }
        for (address, parts) in addresses {
            if parts.len() > 1 {
                out.push(finding(
                    "i2c_address_conflict",
                    Severity::Error,
                    format!("{} devices share I2C address 0x{address:02X}.", parts.len()),
                    "Change one device's address or use a second bus.",
                    &parts.into_iter().collect::<Vec<_>>(),
                ));
            }
        }
    }

    for part in &graph.parts {
        if part.catalog_id.as_deref() != Some("led-5mm") {
            continue;
        }
        let has_resistor = ["A", "K"].iter().any(|name| {
            let Some(&i) = index.get(&PinRef { part: part.id.clone(), pin: (*name).into() }) else { return false };
            if !wired.contains(&i) {
                return false;
            }
            let root = find_root(&mut parents, i);
            nets.get(&root).is_some_and(|m| m.iter().any(|&j| nodes[j].component.category == "resistor"))
        });
        if !has_resistor {
            out.push(finding(
                "missing_resistor",
                Severity::Error,
                format!("LED {} has no series resistor.", part.id),
                "Put a resistor in series with the LED.",
                &[&part.id],
            ));
        }
    }

    out.sort_by(|a, b| a.severity.cmp(&b.severity).then_with(|| a.message.cmp(&b.message)));
    out.dedup_by(|a, b| a.rule == b.rule && a.message == b.message);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use oswi_core::Patch;

    fn build(parts: &[&str], wires: &[(&str, &str, &str, &str)]) -> Vec<Finding> {
        let catalog = Catalog::builtin().unwrap();
        let mut graph = ProductGraph::default();
        for id in parts {
            graph
                .apply(&catalog, Patch::AddComponent { catalog_id: (*id).into(), name: None, position: None })
                .unwrap();
        }
        for (a, ap, b, bp) in wires {
            let from = PinRef { part: (*a).into(), pin: (*ap).into() };
            let to = PinRef { part: (*b).into(), pin: (*bp).into() };
            graph.apply(&catalog, Patch::Connect { from, to, color: None }).unwrap();
        }
        check(&graph, &catalog)
    }

    fn has(findings: &[Finding], rule: &str) -> bool {
        findings.iter().any(|f| f.rule == rule)
    }

    #[test]
    fn flags_five_volt_echo_into_esp32() {
        let findings = build(&["esp32-devkitc", "hc-sr04"], &[("P2", "ECHO", "P1", "GPIO18")]);
        assert!(has(&findings, "over_voltage"));
    }

    #[test]
    fn flags_short_circuit() {
        let findings = build(&["battery-4aa"], &[("P1", "V+", "P1", "GND")]);
        assert!(has(&findings, "short_circuit"));
    }

    #[test]
    fn batteries_in_series_add_voltage_instead_of_shorting() {
        let findings = build(
            &["battery-4aa", "battery-4aa", "buck-5v"],
            &[("P1", "V+", "P2", "GND"), ("P2", "V+", "P3", "VIN"), ("P1", "GND", "P3", "GND")],
        );
        assert!(!has(&findings, "short_circuit"), "{findings:#?}");
        assert!(!has(&findings, "under_voltage"), "{findings:#?}");
    }

    #[test]
    fn two_batteries_connected_in_a_loop_are_a_short() {
        let findings = build(&["battery-4aa", "battery-4aa"], &[("P1", "V+", "P2", "GND"), ("P2", "V+", "P1", "GND")]);
        assert!(has(&findings, "short_circuit"));
    }

    #[test]
    fn usb_powered_controller_is_not_an_error() {
        let findings = build(&["esp32-devkitc", "ssd1306-oled"], &[("P1", "3V3", "P2", "VCC"), ("P1", "GND", "P2", "GND")]);
        assert!(findings.iter().all(|f| f.severity != Severity::Error), "{findings:#?}");
        assert!(has(&findings, "usb_power_assumed"));
    }

    #[test]
    fn a_motor_driver_powers_the_pump_on_its_output() {
        let findings = build(&["tb6612fng", "water-pump-mini"], &[("P1", "AO1", "P2", "V+"), ("P1", "AO2", "P2", "GND")]);
        assert!(!findings.iter().any(|f| f.rule == "missing_power" && f.message.contains("pump")), "{findings:#?}");
    }

    #[test]
    fn flags_unpowered_sensor() {
        let findings = build(&["hc-sr04"], &[]);
        assert!(has(&findings, "missing_power"));
        assert!(has(&findings, "missing_ground"));
    }

    #[test]
    fn flags_led_without_resistor() {
        let findings = build(&["esp32-devkitc", "led-5mm"], &[("P1", "GPIO2", "P2", "A"), ("P2", "K", "P1", "GND")]);
        assert!(has(&findings, "missing_resistor"));
    }

    #[test]
    fn accepts_correctly_powered_display() {
        let findings = build(
            &["esp32-devkitc", "ssd1306-oled", "buck-5v", "battery-4aa"],
            &[
                ("P4", "V+", "P3", "VIN"),
                ("P4", "GND", "P3", "GND"),
                ("P3", "VOUT", "P1", "5V"),
                ("P3", "GND2", "P1", "GND"),
                ("P1", "3V3", "P2", "VCC"),
                ("P1", "GND2", "P2", "GND"),
                ("P1", "GPIO21", "P2", "SDA"),
                ("P1", "GPIO22", "P2", "SCL"),
            ],
        );
        let errors: Vec<_> = findings.iter().filter(|f| f.severity == Severity::Error).collect();
        assert!(errors.is_empty(), "{errors:#?}");
    }
}
