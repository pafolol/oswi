use crate::assembly::{self, Insertion, Join};
use crate::checks::bounds;
use crate::fasteners::{self, Box3, Fastener};
use crate::layout::CutItem;
use crate::{HardwareNeed, made_parts};
use oswi_catalog::{Family, Catalog, FastenerKind, Form, Process};
use oswi_core::graph::Part;
use oswi_core::ProductGraph;
use serde::Serialize;

/// Material names are written as titles ("Tabla de pino"); mid-sentence they start in lower case, except acronyms ("MDF").
fn lower_first(name: &str) -> String {
    let mut chars = name.chars();
    match (chars.next(), chars.next()) {
        (Some(a), Some(b)) if !b.is_uppercase() => a.to_lowercase().chain(std::iter::once(b)).chain(chars).collect(),
        _ => name.to_owned(),
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    pub id: String,
    pub phase: &'static str,
    pub title: String,
    pub details: Vec<String>,
    pub tools: Vec<String>,
    pub parts: Vec<String>,
    pub lit: Vec<String>,
    pub safety: Option<String>,
    pub done_when: String,
    pub fasteners: Vec<Fastener>,
    pub focus: Option<Box3>,
    pub closes: bool,
    pub marks: Vec<Mark>,
    pub slide: Option<[f32; 3]>,
    /// How the parts added by this step come in, from their exploded place to their assembled one.
    pub insertion: Vec<Insertion>,
    /// How each of `fasteners` enters, in the same order.
    pub fastener_insertion: Vec<Insertion>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Measure {
    pub from: [f32; 3],
    pub mm: f32,
    pub edge: &'static str,
}

#[derive(Debug, Clone, Serialize)]
pub struct Mark {
    pub number: u32,
    pub part: String,
    pub at: [f32; 3],
    pub bit_mm: f32,
    pub depth_mm: Option<f32>,
    pub measures: Vec<Measure>,
}

fn tenth(v: f32) -> f32 {
    (v * 10.0).round() / 10.0
}

fn measures(part: &Part, point: [f32; 3], face_axis: usize) -> Vec<Measure> {
    let Some((low, high)) = bounds(part) else { return Vec::new() };
    (0..3)
        .filter(|&k| k != face_axis)
        .map(|k| {
            let (a, b) = (point[k] - low[k], high[k] - point[k]);
            let side = usize::from(b < a - 0.5);
            let mut from = point;
            from[k] = if side == 0 { low[k] } else { high[k] };
            Measure { from, mm: tenth(if side == 0 { a } else { b }), edge: EDGES[k][side] }
        })
        .collect()
}

fn mm(v: f32) -> String {
    if v.fract() == 0.0 { format!("{v:.0}") } else { format!("{v:.1}") }
}

fn plural(n: usize, one: &str, many: &str) -> String {
    if n == 1 { format!("1 {one}") } else { format!("{n} {many}") }
}

fn tools(list: &[&str]) -> Vec<String> {
    list.iter().map(|t| t.to_string()).collect()
}

fn drill_tools(diameters: &[f32], countersunk: bool) -> Vec<String> {
    let mut sizes = diameters.to_vec();
    sizes.sort_by(f32::total_cmp);
    sizes.dedup();
    let mut list = vec!["Taladro".to_string()];
    list.extend(sizes.iter().map(|d| format!("{} de {} mm", if *d >= 25.0 { "Sierra de copa" } else { "Broca" }, mm(*d))));
    if countersunk {
        list.push("Broca avellanadora".into());
    }
    list.extend(tools(&["Cinta métrica", "Lápiz"]));
    list
}

fn hole_lines(part: &Part) -> Vec<String> {
    let Some(r) = &part.resolved else { return Vec::new() };
    r.holes
        .iter()
        .map(|h| {
            let measured: Vec<String> = (0..3)
                .filter(|&k| k != h.axis.index())
                .map(|k| {
                    let (offset, edge) = match k {
                        0 => (h.position[0] + r.size[0] / 2.0, EDGES[0][0]),
                        1 => (h.position[1], EDGES[1][0]),
                        _ => (h.position[2] + r.size[2] / 2.0, EDGES[2][0]),
                    };
                    format!("a {} mm del {edge}", mm(offset))
                })
                .collect();
            let depth = h.depth.map_or("de lado a lado".to_string(), |d| format!("{} mm de profundidad", mm(d)));
            let purpose = if h.purpose.is_empty() { String::new() } else { format!(" ({})", h.purpose) };
            format!("Agujero de {} mm, {depth}, con el centro {}{purpose}", mm(h.diameter), measured.join(" y "))
        })
        .collect()
}

const EDGES: [[&str; 2]; 3] = [["borde izquierdo", "borde derecho"], ["borde inferior", "borde superior"], ["borde trasero", "borde frontal"]];
/// Side names as (masculine, feminine), for "lado ..." and "cara ...".
const SIDES: [[(&str, &str); 2]; 3] = [[("izquierdo", "izquierda"), ("derecho", "derecha")], [("inferior", "inferior"), ("superior", "superior")], [("trasero", "trasera"), ("frontal", "frontal")]];

fn from_edges(part: &Part, point: [f32; 3], face_axis: usize) -> String {
    measures(part, point, face_axis)
        .iter()
        .map(|m| format!("a {} mm del {}", mm(m.mm), m.edge))
        .collect::<Vec<_>>()
        .join(", ")
}

fn axis_of(f: &Fastener) -> usize {
    (0..3).find(|&k| f.direction[k] != 0.0).unwrap_or(1)
}

fn face(f: &Fastener, entry_side: bool) -> String {
    let k = axis_of(f);
    format!("cara {}", SIDES[k][usize::from((f.direction[k] > 0.0) != entry_side)].1)
}

fn dowel_holes(face: &str, bit: f32, depth: f32) -> String {
    format!("En la {face}, haz agujeros para tarugos de {} mm de diámetro y {} mm de profundidad (enrolla cinta en la broca para marcar la profundidad)", mm(bit), mm((depth + 1.0).round()))
}

fn drill_lines(graph: &ProductGraph, catalog: &Catalog, part: &Part, all: &[Fastener]) -> (Vec<String>, Vec<Fastener>, Vec<Mark>) {
    let mut groups: Vec<(String, Vec<(String, Mark)>)> = Vec::new();
    let mut used = Vec::new();
    for f in all {
        let Some(drill) = catalog.material(&f.hardware).and_then(|m| m.drilling.as_ref()) else { continue };
        let heading = match f.kind {
            FastenerKind::Bolt if f.through == part.id || f.into == part.id => {
                let side = face(f, f.through == part.id);
                format!("En la {side}, taladra de lado a lado con una broca de {} mm", mm(drill.hole_mm))
            }
            FastenerKind::Screw if f.through == part.id => {
                let bit = drill.clearance_mm.unwrap_or(drill.diameter_mm);
                let sink = drill.countersink_mm.map_or(String::new(), |c| format!(", luego ensancha la parte de arriba de cada uno a {} mm para que la cabeza del tornillo quede al ras", mm(c)));
                format!("En la {}, taladra de lado a lado con una broca de {} mm{sink}", face(f, true), mm(bit))
            }
            FastenerKind::Dowel if f.through == part.id => {
                dowel_holes(&face(f, false), drill.hole_mm, f.depth_through)
            }
            FastenerKind::Dowel if f.into == part.id => {
                dowel_holes(&face(f, true), drill.hole_mm, f.depth_into)
            }
            _ => continue,
        };
        let other = if f.through == part.id { &f.into } else { &f.through };
        let other = graph.part(other).map_or(String::new(), |p| format!(" (para {})", p.name));
        let at = f.meeting_point();
        let through = f.kind == FastenerKind::Bolt || f.kind == FastenerKind::Screw;
        let at = if through && f.through == part.id { f.start } else { at };
        let mark = Mark {
            number: 0,
            part: part.id.clone(),
            at,
            bit_mm: if through { drill.clearance_mm.unwrap_or(drill.diameter_mm) } else { drill.hole_mm },
            depth_mm: (!through).then(|| (if f.through == part.id { f.depth_through } else { f.depth_into } + 1.0).round()),
            measures: measures(part, at, axis_of(f)),
        };
        let spot = (format!("{}{other}", from_edges(part, at, axis_of(f))), mark);
        used.push(f.clone());
        match groups.iter_mut().find(|g| g.0 == heading) {
            Some(g) => g.1.push(spot),
            None => groups.push((heading, vec![spot])),
        }
    }
    let mut lines = Vec::new();
    let mut marks: Vec<Mark> = Vec::new();
    for (heading, spots) in groups {
        lines.push(format!("{heading}:"));
        for (text, mut mark) in spots {
            mark.number = marks.len() as u32 + 1;
            lines.push(format!("   Agujero {}: {text}", mark.number));
            marks.push(mark);
        }
    }
    (lines, used, marks)
}

fn seat(base: &Part, added: &Part) -> Option<String> {
    let ((bl, bh), (al, ah)) = (bounds(base)?, bounds(added)?);
    for (case, inner, (low, high), (il, ih)) in [(base, added, (bl, bh), (al, ah)), (added, base, (al, ah), (bl, bh))] {
        if case.resolved.as_ref()?.wall.is_some() && (0..3).all(|k| il[k] > low[k] - 1.0 && ih[k] < high[k] + 1.0) {
            return Some(format!(
                "Pon {} en el fondo de {}, a {} mm de su lado {} y a {} mm de su lado {}.",
                inner.name,
                case.name,
                mm((il[0] - low[0]).round()),
                SIDES[0][0].0,
                mm((il[2] - low[2]).round()),
                SIDES[2][0].0
            ));
        }
    }
    let touch = fasteners::contact(base, added)?;
    let spots: Vec<String> = (0..3)
        .filter(|&k| k != touch.axis && ah[k] - al[k] < bh[k] - bl[k] - 1.0)
        .map(|k| {
            let (a, b) = (al[k] - bl[k], bh[k] - ah[k]);
            if (a - b).abs() < 1.0 {
                format!("al centro entre sus lados {} y {}", SIDES[k][0].0, SIDES[k][1].0)
            } else {
                let side = usize::from(b < a);
                match a.min(b).round() {
                    gap if gap.abs() < 1.0 => format!("al ras con su lado {}", SIDES[k][side].0),
                    gap if gap > 0.0 => format!("a {} mm hacia adentro desde su lado {}", mm(gap), SIDES[k][side].0),
                    gap => format!("sobresaliendo {} mm más allá de su lado {}", mm(-gap), SIDES[k][side].0),
                }
            }
        })
        .collect();
    (!spots.is_empty()).then(|| format!("Coloca {} en {}: {}.", added.name, base.name, spots.join(", ")))
}

fn around(fasteners: &[Fastener]) -> Option<Box3> {
    let mut points = fasteners.iter().flat_map(|f| [f.start, f.end()]);
    let first = points.next()?;
    Some(points.fold((first, first), |(low, high), p| (std::array::from_fn(|k| low[k].min(p[k])), std::array::from_fn(|k| high[k].max(p[k])))))
}

fn group_name(graph: &ProductGraph, ids: &[String]) -> String {
    let mut parts: Vec<&Part> = ids.iter().filter_map(|id| graph.part(id)).collect();
    parts.sort_by(|a, b| {
        let size = |p: &Part| p.resolved.as_ref().map_or(0.0, |r| r.size.iter().product::<f32>());
        size(b).total_cmp(&size(a))
    });
    match parts.as_slice() {
        [] => String::new(),
        [one] => one.name.clone(),
        [a, b] => format!("{} y {}", a.name, b.name),
        [a, b, c] => format!("{}, {} y {}", a.name, b.name, c.name),
        [a, rest @ ..] => format!("sección de {} ({} piezas)", a.name, rest.len() + 1),
    }
}

struct Sawn<'a> {
    cut: &'a CutItem,
    family: Family,
    size: String,
    details: Vec<String>,
    tools: &'static [&'static str],
    safety: &'static str,
    done: &'static str,
}

pub fn steps(
    graph: &ProductGraph,
    catalog: &Catalog,
    cuts: &[CutItem],
    hardware: &[HardwareNeed],
    supplies: &[HardwareNeed],
) -> Vec<Step> {
    let made: Vec<_> = made_parts(graph, catalog).collect();
    if made.is_empty() {
        return Vec::new();
    }
    let all: Vec<String> = made.iter().map(|(p, _)| p.id.clone()).collect();
    let is_printed = |id: &str| made.iter().any(|(p, m)| p.id == id && m.has_process(Process::FdmPrint));
    let family = |id: &str| made.iter().find(|(p, _)| p.id == id).map(|(_, m)| m.family);
    let wood: Vec<String> = all.iter().filter(|id| !is_printed(id) && family(id) == Some(Family::Wood)).cloned().collect();
    let sewn_only = made.iter().all(|(_, m)| m.family == Family::Textile);
    let mut out: Vec<Step> = Vec::new();
    let mut push = |phase, title: String, details: Vec<String>, tools: Vec<String>, parts: &[String], lit: &[String], safety: Option<&str>, done: &str| {
        let id = format!("{phase}-{}", out.len() + 1);
        out.push(Step {
            id,
            phase,
            title,
            details,
            tools,
            parts: parts.to_vec(),
            lit: lit.to_vec(),
            safety: safety.map(str::to_owned),
            done_when: done.into(),
            fasteners: Vec::new(),
            focus: None,
            closes: false,
            marks: Vec::new(),
            slide: None,
            insertion: Vec::new(),
            fastener_insertion: Vec::new(),
        });
    };
    let hardware_layout = fasteners::layout(graph, catalog).fasteners;


    let mut shopping: Vec<String> = cuts
        .iter()
        .filter(|c| !is_printed(&c.parts[0]))
        .map(|c| format!("{} × pieza {}: {} × {} × {} mm, {}", c.quantity, c.label, mm(c.length_mm), mm(c.width_mm), mm(c.thickness_mm), lower_first(&c.material_name)))
        .collect();
    shopping.extend(hardware.iter().map(|h| format!("{} × {}", h.quantity, h.name)));
    shopping.extend(supplies.iter().map(|h| h.name.clone()));
    shopping.extend(graph.parts.iter().filter(|p| p.bought.is_some() && !p.is_owned()).map(|p| p.name.clone()));
    if !shopping.is_empty() {
        push("gather", "Junta todo lo que necesitas".into(), shopping, Vec::new(), &all, &[], None, "Todo lo de la lista está sobre tu mesa.");
    }

    let mut sawn: Vec<Sawn> = Vec::new();
    for cut in cuts.iter().filter(|c| !is_printed(&c.parts[0])) {
        let count = plural(cut.quantity, "pieza", "piezas");
        let Some(material) = catalog.material(&cut.material) else { continue };
        let long = material.form == Form::Board;
        let size = if long {
            format!("{count} de {} mm de largo, de {}.", mm(cut.length_mm), lower_first(&cut.material_name))
        } else {
            format!("{count} de {} × {} mm, de {}.", mm(cut.length_mm), mm(cut.width_mm), lower_first(&cut.material_name))
        };
        let label = &cut.label;
        let (details, used, safety, done): (Vec<String>, &'static [&'static str], &'static str, &'static str) = match material.family {
            Family::Wood => (
                vec![
                    format!("Corta {count} de {} × {} mm, de {}.", mm(cut.length_mm), mm(cut.width_mm), lower_first(&cut.material_name)),
                    format!("Escribe “{label}” en la pieza con lápiz y marca cuál lado es el de arriba y cuál el del frente. Las medidas de los agujeros usan esos nombres."),
                    "¿No tienes sierra? Muchas ferreterías cortan los tableros a tu medida.".into(),
                ],
                &["Cinta métrica", "Lápiz", "Escuadra", "Sierra"],
                "Sujeta la madera con prensas y mantén las dos manos detrás de la hoja. Usa lentes de seguridad.",
                "Cada pieza mide lo indicado arriba, con 1 mm de diferencia como máximo.",
            ),
            Family::Metal => (
                vec![
                    format!("Corta {size}"),
                    "Lima los bordes cortados hasta que nada te raspe los dedos.".into(),
                    format!("Escribe “{label}” en la pieza con un marcador y marca cuál lado es el de arriba y cuál el del frente."),
                    "¿No tienes sierra para metal? Un proveedor de metales puede cortarlo a la medida.".into(),
                ],
                &["Cinta métrica", "Marcador", "Escuadra", "Sierra para metal", "Lima para metal"],
                "Sujeta el metal con prensas. Los bordes cortados son filosos, así que usa guantes y lentes de seguridad.",
                "Cada pieza mide lo indicado arriba, con 1 mm de diferencia como máximo, y tiene los bordes lisos.",
            ),
            Family::Textile if long => (
                vec![
                    format!("Corta {size}"),
                    "Enrolla cinta alrededor del punto de corte antes de cortar para que la punta no se deshilache.".into(),
                    format!("Amarra una etiqueta con “{label}”."),
                ],
                &["Cinta métrica", "Tijeras para tela", "Cinta adhesiva"],
                "Corta alejando las tijeras de tus manos.",
                "Cada tramo tiene la medida de arriba y las puntas no se deshilachan.",
            ),
            Family::Textile => (
                vec![
                    format!("Dibuja {size} Esta es la medida final."),
                    "Dibuja una segunda línea 3 cm hacia afuera de la primera, por todo el contorno, para el dobladillo, y corta por la línea de afuera.".into(),
                    format!("Prende con alfileres una etiqueta de papel con “{label}”."),
                ],
                &["Cinta métrica", "Tiza", "Tijeras para tela", "Alfileres"],
                "Mantén la otra mano lejos de las tijeras.",
                "Cada pieza tiene la medida final más 3 cm por todos los lados.",
            ),
            Family::Plastic => (
                vec![
                    format!("Corta {size}"),
                    "Deja puesta la película protectora mientras trabajas. Corta despacio con una hoja de dientes finos para que no se agriete.".into(),
                    format!("Escribe “{label}” sobre la película."),
                ],
                &["Cinta métrica", "Marcador", "Escuadra", "Sierra"],
                "Sujétalo plano con prensas a los dos lados del corte y usa lentes de seguridad.",
                "Cada pieza mide lo indicado arriba, con 1 mm de diferencia como máximo, y no tiene grietas.",
            ),
        };
        sawn.push(Sawn { cut, family: material.family, size, details, tools: used, safety, done });
    }
    // Laser: flat parts of a laser-cuttable material have a DXF outline; offered inside the saw cut step.
    let laser_hint = |parts: &[String]| -> Option<String> {
        let files: Vec<String> = made
            .iter()
            .filter(|(p, m)| {
                parts.contains(&p.id)
                    && m.has_process(Process::Laser)
                    && p.solid.as_ref().zip(p.resolved.as_ref()).is_some_and(|(solid, r)| crate::cad::is_flat(m.form, solid.shape, r.size))
            })
            .map(|(p, _)| format!("{}-{}.dxf", p.id, crate::cad::slug(&p.name)))
            .collect();
        (!files.is_empty()).then(|| format!("¿Tienes cortadora láser, o un taller que la preste? Corta con ella estos contornos en vez de serrar: {}. Prueba velocidad y potencia en un recorte del mismo material antes (no hay valores universales) y no la dejes sin vigilar.", files.join(", ")))
    };
    // Cuts in the same material are one job at the same bench, so they share a step.
    while !sawn.is_empty() {
        let family = sawn[0].family;
        let (mut group, rest): (Vec<Sawn>, Vec<Sawn>) = sawn.into_iter().partition(|s| s.family == family);
        sawn = rest;
        if group.len() == 1 {
            let mut one = group.remove(0);
            one.details.extend(laser_hint(&one.cut.parts));
            let title = format!("Corta la pieza {}: {}", one.cut.label, one.cut.name);
            push("cut", title, one.details, tools(one.tools), &one.cut.parts, &one.cut.parts, Some(one.safety), one.done);
            continue;
        }
        let mut details: Vec<String> = group.iter().map(|s| format!("Pieza {} ({}): {}", s.cut.label, s.cut.name, s.size)).collect();
        details.push("Escribe su letra en cada pieza apenas la cortes y marca cuál lado es el de arriba y cuál el del frente.".into());
        details.extend(match family {
            Family::Wood => Some("¿No tienes sierra? Muchas ferreterías cortan la madera a tu medida.".into()),
            Family::Metal => Some("Lima los bordes cortados hasta que nada te raspe los dedos.".into()),
            Family::Textile => Some(format!(
                "Los patrones de tela (archivos pattern-*.svg y .dxf) ya incluyen {} mm de margen de costura por cada orilla (parámetro seam_allowance); si el dobladillo pide más, agrégalo al cortar. Las partes curvas que no se aplanan exactamente (cuerpos redondeados, tirantes en curva) salen aproximadas: haz un molde de papel y pruébalo antes de cortar la tela. En cintas y cuerdas, pon cinta en el corte para que no se deshilachen.",
                crate::cad::seam_allowance(graph)
            )),
            Family::Plastic => Some("Deja puesta la película protectora y corta despacio para que no se agriete.".into()),
        });
        let parts: Vec<String> = group.iter().flat_map(|s| s.cut.parts.clone()).collect();
        details.extend(laser_hint(&parts));
        let what = match family {
            Family::Wood => "de madera",
            Family::Metal => "de metal",
            Family::Textile => "de tela y cuerda",
            Family::Plastic => "de plástico",
        };
        let count: usize = group.iter().map(|s| s.cut.quantity).sum();
        let first = &group[0];
        push("cut", format!("Corta las {count} piezas {what}"), details, tools(first.tools), &parts, &parts, Some(first.safety), "Cada pieza mide lo que dice la lista, con 1 mm de diferencia como máximo, y tiene su letra.");
    }

    for (part, material) in &made {
        if material.has_process(Process::Sew) && material.form == Form::Sheet {
            push(
                "sew",
                format!("Haz el dobladillo de {}", part.name),
                vec![
                    "En cada orilla, dobla 1.5 cm hacia atrás y vuelve a doblar 1.5 cm para esconder el borde sin acabado.".into(),
                    "Sujétalo con alfileres y cose por el doblez de adentro. Pasa dos veces por cada esquina.".into(),
                ],
                tools(&["Máquina de coser o aguja", "Alfileres"]),
                std::slice::from_ref(&part.id),
                std::slice::from_ref(&part.id),
                Some("Saca cada alfiler antes de que la aguja llegue a él."),
                "Todas las orillas están dobladas hacia adentro y la costura no tiene huecos.",
            );
        }
    }

    let printed: Vec<(&Part, &oswi_catalog::Material)> = made.iter().filter(|(_, m)| m.has_process(Process::FdmPrint)).map(|(p, m)| (*p, *m)).collect();
    if !printed.is_empty() {
        let size = |part: &Part| part.resolved.as_ref().map_or([0.0; 3], |r| r.size);
        let measures = |part: &Part| format!("{} × {} × {} mm", mm(size(part)[0]), mm(size(part)[1]), mm(size(part)[2]));
        let title = match printed.as_slice() {
            [(part, _)] => format!("Imprime en 3D {}", part.name),
            _ => format!("Imprime en 3D las {} piezas", printed.len()),
        };
        let mut details: Vec<String> = printed.iter().map(|(part, material)| format!("{}: {}, en {}.", part.name, measures(part), lower_first(&material.name))).collect();
        details.push("Abre el archivo STL de cada pieza en tu software de laminado (slicer). La cama de tu impresora debe ser al menos del tamaño de la pieza más grande.".into());
        details.push("Los archivos STL y 3MF ya salen con la orientación de impresión que menos soportes necesita (está en los avisos del proyecto). Los agujeros que reciben un eje, rodamiento o tornillo ya llevan la holgura de tu perfil de impresora, y la pieza se escala por la contracción del material si la indicaste.".into());
        details.push("¿No tienes impresora? Manda los STL a un servicio de impresión o a un taller maker.".into());
        let parts: Vec<String> = printed.iter().map(|(p, _)| p.id.clone()).collect();
        push(
            "print",
            title,
            details,
            tools(&["Impresora 3D", "Software de laminado"]),
            &parts,
            &parts,
            Some("La boquilla y la cama se calientan lo suficiente para quemarte."),
            "Las impresiones están completas, sin capas separadas ni levantadas.",
        );
    }

    let mut drilled: Vec<(String, Vec<Fastener>, Vec<Mark>)> = Vec::new();
    for (part, material) in &made {
        if material.has_process(Process::FdmPrint) || material.has_process(Process::Sew) {
            continue;
        }
        let mut lines = hole_lines(part);
        let (more, used, marks) = drill_lines(graph, catalog, part, &hardware_layout);
        lines.extend(more);
        let drilled_holes: Vec<f32> = part.resolved.iter().flat_map(|r| &r.holes).map(|h| h.diameter).chain(marks.iter().map(|m| m.bit_mm)).collect();
        let countersunk = used.iter().any(|f| {
            f.kind == FastenerKind::Screw && f.through == part.id && catalog.material(&f.hardware).and_then(|m| m.drilling.as_ref()).is_some_and(|d| d.countersink_mm.is_some())
        });
        if !lines.is_empty() {
            let title = format!("Haz los agujeros de {}", part.name);
            drilled.push((title.clone(), used, marks));
            let safety = match material.family {
                Family::Metal => "Sujeta la pieza con prensas, usa una broca para metal y lentes de seguridad. Las virutas son filosas y están calientes.",
                _ => "Pon un trozo de madera de desecho debajo y usa lentes de seguridad.",
            };
            push(
                "drill",
                title,
                lines,
                drill_tools(&drilled_holes, countersunk),
                std::slice::from_ref(&part.id),
                std::slice::from_ref(&part.id),
                Some(safety),
                "Cada agujero está donde dice la lista.",
            );
        }
    }

    if !wood.is_empty() {
        push(
            "sand",
            "Lija los bordes y las caras".into(),
            vec!["Empieza con la lija más gruesa y sigue con la más fina hasta que nada te raspe la mano.".into(), "Quita el polvo con un trapo.".into()],
            tools(&["Lija"]),
            &wood,
            &wood,
            Some("Usa mascarilla contra el polvo."),
            "Los bordes se sienten lisos.",
        );
    }

    if graph.joints.len() > 1 && !sewn_only {
        let mut dry = vec!["Junta todas las piezas en el orden de los pasos siguientes, sin pegamento ni tornillos.".to_string()];
        if !wood.is_empty() {
            dry.push("Revisa que todavía puedas alcanzar cada tornillo. Si una pieza que se pone después tapa un tornillo, pon ese tornillo primero.".into());
        }
        let loose: Vec<&str> = made
            .iter()
            .filter(|(p, _)| !graph.joints.iter().any(|j| j.a == p.id || j.b == p.id))
            .map(|(p, _)| p.name.as_str())
            .collect();
        if !loose.is_empty() {
            dry.push(format!("Estas piezas no van fijas a nada, solo encajan o giran en su lugar: {}. Agrégalas sobre la marcha.", loose.join(", ")));
        }
        dry.push("Desármalo otra vez y guarda las piezas en orden.".into());
        push(
            "dry_run",
            "Haz una prueba sin pegamento".into(),
            dry,
            if wood.is_empty() { Vec::new() } else { tools(&["Prensas o un ayudante"]) },
            &all,
            &[],
            None,
            "Todas las piezas encajan sin forzarlas.",
        );
    }

    let case_top = made
        .iter()
        .filter(|(p, _)| p.resolved.as_ref().is_some_and(|r| r.wall.is_some()))
        .filter_map(|(p, _)| bounds(p))
        .map(|(_, high)| high[1])
        .reduce(f32::max);
    let mut assembled: Vec<(String, Vec<Fastener>, bool, Option<[f32; 3]>, Vec<Insertion>)> = Vec::new();
    for join in assembly::plan(graph, &hardware_layout) {
        let Join { moving, fixed, joints, slide, awkward } = &join;
        let moving_name = group_name(graph, moving);
        let fixed_name = group_name(graph, fixed);
        let plastic = moving.iter().chain(fixed).all(|id| is_printed(id));
        let metal = moving.iter().chain(fixed).any(|id| family(id) == Some(Family::Metal));
        let glue = if plastic { "pegamento instantáneo" } else if metal { "epoxi de dos componentes" } else { "pegamento para madera" };
        let name = |id: &str| graph.part(id).map_or("", |p| p.name.as_str());
        let mut details = Vec::new();
        let mut used: Vec<String> = Vec::new();
        let mut here: Vec<Fastener> = Vec::new();
        if moving.len() > 1 || fixed.len() > 1 {
            let built: Vec<&str> = [(moving, &moving_name), (fixed, &fixed_name)].iter().filter(|g| g.0.len() > 1).map(|g| g.1.as_str()).collect();
            details.push(format!("Usa lo que ya armaste: {}.", built.join("; ")));
        }
        if let Some(first) = joints.first() {
            let (base, added) = if fixed.contains(&first.a) { (&first.a, &first.b) } else { (&first.b, &first.a) };
            if let (Some(base), Some(added)) = (graph.part(base), graph.part(added)) {
                details.push(seat(base, added).unwrap_or_else(|| format!("Encaja {} en {}.", added.name, base.name)));
            }
        }
        if *awkward {
            details.push("Esta unión queda muy justa. Pruébala primero sin pegamento y pide a un ayudante que sostenga las piezas.".into());
        }
        let mut dowelled = false;
        let mut screwed: Vec<Fastener> = Vec::new();
        for joint in joints {
            let mine: Vec<Fastener> = hardware_layout.iter().filter(|f| f.joint == joint.id).cloned().collect();
            let hardware = joint.hardware.as_deref().and_then(|id| catalog.material(id));
            match mine.first().map(|f| f.kind) {
                Some(FastenerKind::Dowel) => {
                    let holder = if fixed.contains(&mine[0].into) { &mine[0].into } else { &mine[0].through };
                    let other = if holder == &mine[0].into { &mine[0].through } else { &mine[0].into };
                    let sticking = if holder == &mine[0].into { mine[0].depth_through } else { mine[0].depth_into };
                    details.push(format!(
                        "Pon una gota de {glue} en los agujeros y mete a golpecitos {} en {}, donde va {}. {} unos {} mm.",
                        plural(mine.len(), "tarugo", "tarugos"),
                        name(holder),
                        name(other),
                        if mine.len() == 1 { "Debe sobresalir" } else { "Deben sobresalir" },
                        mm(sticking.round())
                    ));
                    dowelled = true;
                }
                Some(FastenerKind::Screw | FastenerKind::Bolt) => screwed.extend(mine.iter().cloned()),
                None if [&joint.a, &joint.b].iter().any(|id| family(id) == Some(Family::Textile)) => {
                    let soft = |id: &str| family(id) == Some(Family::Textile);
                    if soft(&joint.a) && soft(&joint.b) {
                        details.push(format!("Prende con alfileres {} a {} por donde se juntan y cose las dos piezas con dos filas de puntadas.", name(&joint.b), name(&joint.a)));
                        used.extend(tools(&["Máquina de coser o aguja", "Alfileres"]));
                    } else {
                        let (cloth, solid) = if soft(&joint.a) { (&joint.a, &joint.b) } else { (&joint.b, &joint.a) };
                        details.push(format!("Envuelve la punta de {} alrededor de {}, luego cose o anuda la punta sobre sí misma para que no se salga.", name(cloth), name(solid)));
                        used.extend(tools(&["Máquina de coser o aguja"]));
                    }
                }
                None => {
                    if joint.glue {
                        details.push(if plastic {
                            format!("Pon una gota pequeña de pegamento instantáneo donde se juntan {} y {}. Mantenlo lejos de todo lo que deba moverse.", name(&joint.a), name(&joint.b))
                        } else {
                            format!("Extiende {glue} donde se juntan {} y {}.", name(&joint.a), name(&joint.b))
                        });
                        used.extend(tools(&[if plastic { "Pegamento instantáneo" } else { "Prensas o un ayudante" }]));
                    }
                    if let Some(hardware) = hardware {
                        details.push(format!("Únelas con {} × {} donde se juntan las dos piezas.", joint.count, lower_first(&hardware.name)));
                        used.extend(tools(&["Taladro", "Punta de destornillador"]));
                    }
                }
            }
            here.extend(mine);
        }
        if dowelled {
            if joints.iter().any(|j| j.glue) {
                details.push(format!("Extiende una línea delgada de {glue} en las caras que se van a tocar."));
            }
            let way = match slide {
                Some((1, _)) => "Baja",
                Some((0, s)) if *s > 0.0 => "Desde la derecha, desliza",
                Some((0, _)) => "Desde la izquierda, desliza",
                Some((_, s)) if *s > 0.0 => "Desde el frente, desliza",
                Some(_) => "Desde atrás, desliza",
                None => "Empuja",
            };
            details.push(format!("{way} {moving_name} recto sobre todos los tarugos al mismo tiempo, hasta que no quede espacio."));
            used.extend(tools(&["Mazo", "Prensas o un ayudante", "Escuadra", "Paño húmedo"]));
        }
        for (i, f) in screwed.iter_mut().enumerate() {
            f.number = i as u32 + 1;
        }
        if let Some(first) = screwed.first().cloned() {
            if !dowelled && joints.iter().any(|j| j.glue) {
                details.push(format!("Extiende una línea delgada de {glue} donde se van a tocar las piezas."));
            }
            details.push("Sujeta las piezas en su lugar con prensas y revisa la esquina con una escuadra.".into());
            let mut done: Vec<&str> = Vec::new();
            for f in &screwed {
                if done.contains(&f.joint.as_str()) {
                    continue;
                }
                done.push(&f.joint);
                let group: Vec<&Fastener> = screwed.iter().filter(|o| o.joint == f.joint).collect();
                let material = catalog.material(&f.hardware);
                if f.kind == FastenerKind::Bolt {
                    details.push(format!(
                        "Alinea los agujeros de {} y {}. Pasa {} ({}) desde la {}, pon una arandela y una tuerca del otro lado y aprieta.",
                        name(&f.through),
                        name(&f.into),
                        plural(group.len(), "perno", "pernos"),
                        material.map_or_else(String::new, |m| lower_first(&m.name)),
                        face(f, true)
                    ));
                    for bolt in group {
                        if let Some(part) = graph.part(&bolt.through) {
                            details.push(format!("Perno {}: {}.", bolt.number, from_edges(part, bolt.start, axis_of(bolt))));
                        }
                    }
                    continue;
                }
                let pilot = material.and_then(|m| m.drilling.as_ref()).map_or(3.0, |d| d.hole_mm);
                let through = name(&f.through);
                details.push(format!(
                    "Por los agujeros de {through}, taladra agujeros guía de {} mm y {} mm de profundidad en {}. Así la madera no se rompe.",
                    mm(pilot),
                    mm((f.depth_into + 1.0).round()),
                    name(&f.into)
                ));
                details.push(format!(
                    "Atornilla {} ({}) por la {} de {through}. Para cuando cada cabeza quede al ras; si aprietas más, se barre el agujero.",
                    plural(group.len(), "tornillo", "tornillos"),
                    material.map_or_else(String::new, |m| lower_first(&m.name)),
                    face(f, true)
                ));
                for screw in group {
                    if let Some(part) = graph.part(&screw.through) {
                        details.push(format!("Tornillo {}: {}.", screw.number, from_edges(part, screw.start, axis_of(screw))));
                    }
                }
            }
            if first.direction[1] > 0.5 && first.kind == FastenerKind::Screw {
                details.push("Estos tornillos se meten desde abajo: apoya el trabajo sobre dos sillas o pide a un ayudante que lo sostenga.".into());
            }
            if screwed.iter().any(|f| f.kind == FastenerKind::Screw) {
                used.extend(tools(&["Punta de destornillador"]));
            }
            if screwed.iter().any(|f| f.kind == FastenerKind::Bolt) {
                used.extend(tools(&["Llave de tuercas"]));
            }
            used.extend(tools(&["Taladro", "Prensas o un ayudante", "Escuadra"]));
        }
        used.sort();
        used.dedup();
        for f in &mut here {
            if let Some(renumbered) = screwed.iter().find(|s| s.joint == f.joint && s.start == f.start) {
                f.number = renumbered.number;
            }
        }
        here.sort_by_key(|f| (f.kind == FastenerKind::Dowel, f.number));
        let mut title = format!("Une {moving_name} a {fixed_name}");
        while assembled.iter().any(|a| a.0 == title) {
            title.push_str(" otra vez");
        }
        let closes = case_top.is_some_and(|top| moving.iter().filter_map(|id| graph.part(id).and_then(bounds)).all(|(_, high)| high[1] >= top - 1.0));
        let away = slide.map(|(axis, sign)| std::array::from_fn(|k| if k == axis { sign } else { 0.0 }));
        let coming = assembly::insertion(graph, &join);
        assembled.push((title.clone(), here, closes, away, coming));
        let shown: Vec<String> = fixed.iter().chain(moving).cloned().collect();
        push(
            "assemble",
            title,
            details,
            used,
            &shown,
            moving,
            None,
            if plastic {
                "Las piezas están en su lugar y lo que debe moverse todavía se mueve."
            } else if sewn_only {
                "La costura aguanta cuando tiras de ella con fuerza."
            } else {
                "No hay espacio entre las piezas y las esquinas están a escuadra."
            },
        );
    }

    if supplies.iter().any(|s| s.material == "finish-poly") {
        push(
            "finish",
            "Protege la madera (opcional)".into(),
            vec!["Aplica una capa delgada con la brocha, déjala secar como indica la lata, lija suavemente y da una segunda capa.".into()],
            tools(&["Brocha"]),
            &all,
            &wood,
            Some("Abre una ventana mientras trabajas."),
            "La superficie está seca y ya no se siente pegajosa.",
        );
    }
    let (checks, passed): (&[&str], &str) = if sewn_only {
        (&["Tira con fuerza de cada costura y de cada correa.", "Vuelve a coser donde se haya abierto alguna puntada.", "Agrega peso poco a poco. No se calculó qué tanto aguanta."], "Ninguna costura se abre al tirar de ella.")
    } else {
        (
            &["Ponlo donde va a estar y empújalo suavemente desde cada lado.", "Aprieta todo lo que se mueva y no debería.", "Agrega peso poco a poco. No se calculó qué tanto aguanta."],
            "Queda a nivel y no se balancea.",
        )
    };
    push("check", "Revísalo antes de usarlo".into(), checks.iter().map(|c| c.to_string()).collect(), Vec::new(), &all, &[], None, passed);
    for step in &mut out {
        if step.phase == "drill"
            && let Some((_, fasteners, marks)) = drilled.iter().find(|d| d.0 == step.title)
        {
            step.marks = marks.clone();
            if fasteners.iter().any(|f| f.kind == FastenerKind::Dowel) {
                step.details.push("Consejo: haz los agujeros de un lado de cada unión con tarugos con estas medidas, luego pon puntas de centrado para tarugos en esos agujeros y presiona la otra pieza contra ellas para marcarla. Así quedan alineados aunque hayas medido un poco mal.".into());
                step.tools.push("Puntas de centrado para tarugos".into());
            }
            step.fasteners = fasteners.clone();
        }
        if step.phase == "assemble"
            && let Some((_, fasteners, closes, slide, coming)) = assembled.iter().find(|a| a.0 == step.title)
        {
            step.slide = *slide;
            step.insertion = coming.clone();
            step.fastener_insertion = fasteners.iter().map(assembly::fastener_insertion).collect();
            step.focus = around(fasteners);
            step.fasteners = fasteners.clone();
            step.closes = *closes;
            step.marks = fasteners
                .iter()
                .filter(|f| f.kind != FastenerKind::Dowel)
                .filter_map(|f| {
                    let part = graph.part(&f.through)?;
                    let drill = catalog.material(&f.hardware)?.drilling.as_ref()?;
                    Some(Mark {
                        number: f.number,
                        part: part.id.clone(),
                        at: f.start,
                        bit_mm: drill.clearance_mm.unwrap_or(drill.diameter_mm),
                        depth_mm: None,
                        measures: measures(part, f.start, axis_of(f)),
                    })
                })
                .collect();
        }
    }
    out
}
