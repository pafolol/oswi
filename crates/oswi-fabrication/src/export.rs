use crate::layout::{CutItem, Stock};
use crate::Plan;
use std::fmt::Write;

pub fn csv_field(text: &str) -> String {
    let safe = if text.starts_with(['=', '+', '-', '@', '\t', '\r']) { format!("'{text}") } else { text.to_owned() };
    format!("\"{}\"", safe.replace('"', "\"\""))
}

pub fn cut_list_csv(cuts: &[CutItem]) -> String {
    let mut out = String::from("Etiqueta,Cantidad,Nombre,Material,Largo mm,Ancho mm,Grosor mm,Agujeros por pieza\n");
    for c in cuts {
        let _ = writeln!(
            out,
            "{},{},{},{},{},{},{},{}",
            c.label,
            c.quantity,
            csv_field(&c.name),
            csv_field(&c.material_name),
            c.length_mm,
            c.width_mm,
            c.thickness_mm,
            c.holes
        );
    }
    out
}

fn xml(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

pub fn layout_svg(stock: &[Stock]) -> String {
    const GAP: f32 = 140.0;
    let mut body = String::new();
    let mut y = GAP;
    let mut widest: f32 = 0.0;
    for s in stock.iter().filter(|s| !s.pieces.is_empty()) {
        widest = widest.max(s.length_mm);
        for (i, piece) in s.pieces.iter().enumerate() {
            let _ = write!(
                body,
                "<text x=\"0\" y=\"{}\" font-size=\"48\">{} — pieza {} de {} ({} × {} mm)</text>",
                y - 24.0,
                xml(&s.name),
                i + 1,
                s.pieces.len(),
                s.length_mm,
                s.width_mm
            );
            let _ = write!(body, "<rect x=\"0\" y=\"{y}\" width=\"{}\" height=\"{}\" fill=\"#f4ead8\" stroke=\"#000\" stroke-width=\"3\"/>", s.length_mm, s.width_mm);
            for p in &piece.placements {
                let _ = write!(
                    body,
                    "<rect x=\"{x}\" y=\"{py}\" width=\"{w}\" height=\"{h}\" fill=\"#fff\" stroke=\"#000\" stroke-width=\"2\"/><text x=\"{tx}\" y=\"{ty}\" font-size=\"{fs}\" text-anchor=\"middle\">{label}: {a} × {b}</text>",
                    x = p.x,
                    py = y + p.y,
                    w = p.length,
                    h = p.width,
                    tx = p.x + p.length / 2.0,
                    ty = y + p.y + p.width / 2.0 + 12.0,
                    fs = (p.width / 3.0).clamp(18.0, 40.0),
                    label = xml(&p.label),
                    a = p.length,
                    b = p.width,
                );
            }
            y += s.width_mm + GAP;
        }
    }
    format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{widest}mm\" height=\"{y}mm\" viewBox=\"0 0 {widest} {y}\" font-family=\"sans-serif\">{body}</svg>\n"
    )
}

pub fn build_guide(plan: &Plan) -> String {
    let mut out = String::from("# Guía de armado\n\n> No se calculó qué tanto aguanta. Revisa cada medida antes de cortar.\n\n");
    for (i, step) in plan.steps.iter().enumerate() {
        let _ = writeln!(out, "## {}. {}\n", i + 1, step.title);
        if !step.tools.is_empty() {
            let _ = writeln!(out, "**Herramientas:** {}\n", step.tools.join(", "));
        }
        for line in &step.details {
            let _ = writeln!(out, "- {line}");
        }
        if let Some(safety) = &step.safety {
            let _ = writeln!(out, "\n**Seguridad:** {safety}");
        }
        let _ = writeln!(out, "\n*Listo cuando:* {}\n", step.done_when);
    }
    out
}
