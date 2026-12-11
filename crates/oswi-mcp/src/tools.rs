use crate::ToolContext;
use anyhow::{Result, bail};
use oswi_catalog::{Catalog, Shape};
use oswi_core::graph::{Geometry, PinRef};
use oswi_core::{EventPayload, Patch, Role, TaskStatus};
use oswi_storage::{NewTask, Origin, Store};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

fn object(properties: Value, required: &[&str]) -> Value {
    json!({ "type": "object", "properties": properties, "required": required, "additionalProperties": false })
}

pub fn definitions(role: Role) -> Vec<Value> {
    let text = json!({ "type": "string" });
    let vec3 = json!({ "type": "array", "items": { "type": "number" }, "minItems": 3, "maxItems": 3 });
    let all = [
        ("get_project", "Read the requirements, parts, wires, firmware file list and tasks of the project.", object(json!({}), &[])),
        ("get_shopping_list", "List what has to be bought for this project, with quantities, approximate price ranges and which stores sell each part.", object(json!({}), &[])),
        ("search_components", "Search the component catalog. Returns ids, dimensions and exact pin names. An empty query lists everything.", object(json!({ "query": text }), &[])),
        ("add_requirement", "Record one product requirement.", object(json!({ "text": text }), &["text"])),
        ("add_assumption", "Record one assumption or limitation the user should know about.", object(json!({ "text": text }), &["text"])),
        ("create_task", "Delegate a task to an engineer. Returns the task key, usable in depends_on of later tasks.", object(json!({
            "title": text,
            "role": { "type": "string", "enum": ["electronics", "mechanical", "firmware", "quality"] },
            "brief": { "type": "string", "description": "Self-contained instructions." },
            "depends_on": { "type": "array", "items": text }
        }), &["title", "role", "brief"])),
        ("add_component", "Place a catalog component in the product. Returns its part id.", object(json!({
            "catalog_id": text, "name": text, "position": vec3
        }), &["catalog_id"])),
        ("add_mechanical_part", "Create a structural part such as a chassis plate or bracket. Size is [x, y, z] in mm; position is the base centre. For cylinders size is [diameter, height, diameter].", object(json!({
            "name": text,
            "shape": { "type": "string", "enum": ["box", "cylinder"] },
            "size": vec3, "position": vec3, "rotation": vec3,
            "color": { "type": "string", "description": "Hex such as #3a3f45" }
        }), &["name", "shape", "size", "position"])),
        ("move_component", "Move or rotate a part. Millimetres, Y up; rotation in degrees.", object(json!({
            "part_id": text, "position": vec3, "rotation": vec3
        }), &["part_id", "position"])),
        ("remove_component", "Remove a part and its wires.", object(json!({ "part_id": text }), &["part_id"])),
        ("connect_pins", "Wire two pins together.", object(json!({
            "from_part": text, "from_pin": text, "to_part": text, "to_pin": text
        }), &["from_part", "from_pin", "to_part", "to_pin"])),
        ("disconnect_wire", "Remove a wire by id.", object(json!({ "wire_id": text }), &["wire_id"])),
        ("run_electrical_checks", "Run deterministic electrical rule checks on the current wiring.", object(json!({}), &[])),
        ("write_firmware_file", "Create or replace a firmware source file.", object(json!({ "path": text, "content": text }), &["path", "content"])),
        ("read_firmware_file", "Read a firmware source file.", object(json!({ "path": text }), &["path"])),
        ("compile_firmware", "Compile the firmware for the product's microcontroller board. Returns success, memory use and compiler errors. The first compile for a board can take a few minutes.", object(json!({}), &[])),
    ];
    all.into_iter()
        .filter(|(name, _, _)| role.tools().contains(name))
        .map(|(name, description, schema)| json!({ "name": name, "description": description, "inputSchema": schema }))
        .collect()
}

fn args<T: DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).map_err(|e| anyhow::anyhow!("invalid arguments: {e}"))
}

#[derive(Deserialize)]
struct Text {
    text: String,
}

#[derive(Deserialize)]
struct Search {
    #[serde(default)]
    query: String,
}

#[derive(Deserialize)]
struct CreateTask {
    title: String,
    role: String,
    brief: String,
    #[serde(default)]
    depends_on: Vec<String>,
}

#[derive(Deserialize)]
struct AddComponent {
    catalog_id: String,
    name: Option<String>,
    position: Option<[f32; 3]>,
}

#[derive(Deserialize)]
struct AddMechanical {
    name: String,
    shape: Shape,
    size: [f32; 3],
    position: [f32; 3],
    rotation: Option<[f32; 3]>,
    color: Option<String>,
}

#[derive(Deserialize)]
struct Move {
    part_id: String,
    position: [f32; 3],
    rotation: Option<[f32; 3]>,
}

#[derive(Deserialize)]
struct PartId {
    part_id: String,
}

#[derive(Deserialize)]
struct Connect {
    from_part: String,
    from_pin: String,
    to_part: String,
    to_pin: String,
}

#[derive(Deserialize)]
struct WireId {
    wire_id: String,
}

#[derive(Deserialize)]
struct WriteFile {
    path: String,
    content: String,
}

#[derive(Deserialize)]
struct ReadFile {
    path: String,
}

pub async fn call(store: &Store, catalog: &Catalog, context: &ToolContext, name: &str, input: Value) -> Result<Value> {
    if !context.role.tools().contains(&name) {
        bail!("the {} role is not allowed to use `{name}`", context.role.title());
    }
    let project = context.project_id;
    let origin = Origin { session_id: Some(context.session_id), task_key: context.task_key.as_deref() };
    let patch = match name {
        "get_project" => {
            let info = store.project(project).await?;
            let graph = store.graph(project).await?;
            let tasks = store.tasks(project).await?;
            return Ok(json!({
                "name": info.name,
                "user_request": info.prompt,
                "requirements": graph.requirements,
                "assumptions": graph.assumptions,
                "parts": graph.parts,
                "wires": graph.wires.iter().map(|w| json!({
                    "id": w.id,
                    "from": format!("{}.{}", w.from.part, w.from.pin),
                    "to": format!("{}.{}", w.to.part, w.to.pin)
                })).collect::<Vec<_>>(),
                "firmware_files": graph.firmware.iter().map(|f| &f.path).collect::<Vec<_>>(),
                "tasks": tasks.iter().map(|t| json!({
                    "key": t.key, "title": t.title, "role": t.role, "status": t.status, "summary": t.summary
                })).collect::<Vec<_>>(),
            }));
        }
        "get_shopping_list" => {
            return Ok(json!(crate::shop::shopping_list(&store.graph(project).await?, catalog)));
        }
        "search_components" => {
            let search: Search = args(input)?;
            let found: Vec<Value> = catalog
                .search(&search.query)
                .into_iter()
                .map(|c| json!({
                    "catalog_id": c.id,
                    "name": c.name,
                    "category": c.category,
                    "description": c.description,
                    "dimensions_mm": c.dimensions_mm,
                    "verification": c.verification,
                    "pins": c.pins.iter().map(|p| json!({
                        "name": p.name, "kind": p.kind, "voltage": p.voltage, "max_voltage": p.max_voltage, "required": p.required
                    })).collect::<Vec<_>>(),
                }))
                .collect();
            return Ok(json!(found));
        }
        "run_electrical_checks" => {
            let findings = oswi_electronics::check(&store.graph(project).await?, catalog);
            store.append(project, origin, EventPayload::ValidationCompleted { findings: findings.clone() }).await?;
            return Ok(json!({
                "findings": findings,
                "note": "Rule checks only. Passing does not guarantee electrical safety."
            }));
        }
        "read_firmware_file" => {
            let read: ReadFile = args(input)?;
            let graph = store.graph(project).await?;
            return match graph.firmware.into_iter().find(|f| f.path == read.path) {
                Some(file) => Ok(json!(file)),
                None => bail!("no firmware file `{}`", read.path),
            };
        }
        "create_task" => {
            let new: CreateTask = args(input)?;
            let Some(role) = Role::parse(&new.role).filter(|r| r.is_engineer()) else {
                bail!("role must be electronics, mechanical, firmware or quality");
            };
            if store.tasks(project).await?.iter().filter(|t| t.status == TaskStatus::Proposed).count() >= 8 {
                bail!("a plan is limited to 8 tasks");
            }
            let task = store
                .create_task(project, origin, NewTask {
                    title: new.title,
                    brief: new.brief,
                    role,
                    depends_on: new.depends_on,
                    status: TaskStatus::Proposed,
                })
                .await?;
            return Ok(json!({ "task_key": task.key }));
        }
        "add_requirement" => Patch::AddRequirement { text: args::<Text>(input)?.text },
        "add_assumption" => Patch::AddAssumption { text: args::<Text>(input)?.text },
        "add_component" => {
            let a: AddComponent = args(input)?;
            Patch::AddComponent { catalog_id: a.catalog_id, name: a.name, position: a.position }
        }
        "add_mechanical_part" => {
            let a: AddMechanical = args(input)?;
            Patch::AddMechanicalPart {
                name: a.name,
                geometry: Geometry { shape: a.shape, size: a.size, color: a.color.unwrap_or_else(|| "#8a9199".into()) },
                position: a.position,
                rotation: a.rotation.unwrap_or_default(),
            }
        }
        "move_component" => {
            let a: Move = args(input)?;
            Patch::MovePart { part_id: a.part_id, position: a.position, rotation: a.rotation }
        }
        "remove_component" => Patch::RemovePart { part_id: args::<PartId>(input)?.part_id },
        "connect_pins" => {
            let a: Connect = args(input)?;
            Patch::Connect {
                from: PinRef { part: a.from_part, pin: a.from_pin },
                to: PinRef { part: a.to_part, pin: a.to_pin },
                color: None,
            }
        }
        "disconnect_wire" => Patch::Disconnect { wire_id: args::<WireId>(input)?.wire_id },
        "write_firmware_file" => {
            let a: WriteFile = args(input)?;
            Patch::WriteFirmware { path: a.path, content: a.content }
        }
        other => bail!("unknown tool `{other}`"),
    };
    let (_, events) = store.apply_patch(catalog, project, origin, patch).await?;
    let result = events.iter().find_map(|e| match &e.payload {
        EventPayload::ComponentAdded { part } => Some(json!({ "part_id": part.id })),
        EventPayload::WireConnected { wire } => Some(json!({ "wire_id": wire.id })),
        _ => None,
    });
    Ok(result.unwrap_or_else(|| json!({ "ok": true })))
}
