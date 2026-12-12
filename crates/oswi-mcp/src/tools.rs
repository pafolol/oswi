use crate::ToolContext;
use anyhow::{Result, bail};
use oswi_catalog::{Catalog, Shape};
use oswi_core::fabrication::Solid;
use oswi_core::graph::{Bought, Geometry, PinRef};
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
    let size = json!({ "type": "array", "items": { "type": ["number", "string"] }, "minItems": 3, "maxItems": 3 });
    let engineers: Vec<&str> = Role::ALL.iter().filter(|r| r.is_engineer()).map(|r| r.id()).collect();
    let solid = json!({
        "name": text,
        "shape": { "type": "string", "enum": ["box", "cylinder", "extrusion", "shell", "revolve", "sling", "sweep", "loft"], "description": "Pick the shape that matches the real object; never fake a curved or tapered object with boxes. box/cylinder/extrusion: straight parts, plates, profiled plates. shell: hollow box open at the top, for cases and trays. revolve: a turned part (leg, knob, bobbin, pulley, bottle neck): profile is [radius, height] points revolved around the vertical axis. sweep: a `section` swept along a 3D `path` of 3-32 points, for straps, handles, hooks, pipes, cables. loft: 2-8 `sections` at different heights blended smoothly, for tapered or rounded bodies (bag bodies, bottles, ergonomic grips). sling is hanging fabric such as a hammock bed: size is [length, how far the middle hangs below the ends, width] and position is its lowest point. For sweep and loft the size is computed from the path or sections: send [1, 1, 1]." },
        "path": { "type": "array", "items": { "type": "array", "items": { "type": ["number", "string"] }, "minItems": 3, "maxItems": 3 }, "minItems": 3, "maxItems": 32, "description": "Sweep only: [x, y, z] points of the centre line in mm, y up, numbers or expressions. The whole path is re-centred on x and z and put on y=0 with the profile's thickness around it, and `position` is then the centre of its bottom. No two neighbouring points closer than 0.5 mm and no turn sharper than 120 degrees at one point (add points to make a tight curve). Example hook: [[0,0,0],[0,60,0],[15,85,0],[40,90,0],[60,75,0]] with smooth true." },
        "smooth": { "type": "boolean", "description": "Sweep only: true runs a smooth spline through the path points (straps over a shoulder, hooks); false (default) makes straight segments with rounded corners." },
        "section": { "description": "Sweep only: the profile that travels along the path. Mass and volume are profile area x path length. Example webbing strap: {\"kind\":\"rect\",\"width\":38,\"thickness\":3}; a pipe or rope: {\"kind\":\"circle\",\"radius\":6}. width is measured sideways to the path (horizontal where the path allows), thickness across it.", "type": "object", "properties": { "kind": { "type": "string", "enum": ["rect", "ellipse", "circle"] }, "width": { "type": ["number", "string"] }, "thickness": { "type": ["number", "string"] }, "radius": { "type": ["number", "string"], "description": "For circle." }, "corner_radius": { "type": ["number", "string"], "description": "Rounds a rect's corners; at most half its shorter side." } }, "additionalProperties": false },
        "sections": { "type": "array", "minItems": 2, "maxItems": 8, "items": { "type": "object", "properties": { "kind": { "type": "string", "enum": ["rect", "ellipse", "circle"] }, "width": { "type": ["number", "string"], "description": "Along x." }, "thickness": { "type": ["number", "string"], "description": "Along z." }, "radius": { "type": ["number", "string"] }, "corner_radius": { "type": ["number", "string"] }, "height": { "type": ["number", "string"], "description": "Where this section sits, in y. Strictly increasing from one section to the next." }, "offset": { "type": "array", "items": { "type": ["number", "string"] }, "minItems": 2, "maxItems": 2, "description": "[x, z] of the section centre, default [0, 0]; use it to lean or bulge a body." } }, "required": ["height"], "additionalProperties": false }, "description": "Loft only. Example backpack body 300 x 120 mm at the bottom, 280 x 100 mm at the top, 400 mm tall: [{\"kind\":\"rect\",\"width\":300,\"thickness\":120,\"corner_radius\":25,\"height\":0},{\"kind\":\"rect\",\"width\":280,\"thickness\":100,\"corner_radius\":25,\"height\":400}]. A smooth loft through 3 or more different sections can bulge about 2% past the largest one." },
        "wall": { "type": ["number", "string"], "description": "For shell: wall and floor thickness in mm. Default 2.4." },
        "material": { "type": "string", "description": "A sheet, board or filament id from search_materials." },
        "color": { "type": "string", "pattern": "^#[0-9a-fA-F]{6}$", "description": "The colour the user chose for this piece, as #rrggbb (black PETG: #1d1f22). Always set it when the user named a colour; the catalog colour of the material (PETG is teal) is only the default." },
        "size": { "type": "array", "items": { "type": ["number", "string"] }, "minItems": 3, "maxItems": 3, "description": "[x, y, z] in mm, each a number or an expression of parameters such as \"width - 2*t\". Cylinder: [diameter, height, diameter]. Extrusion: only z (its length) is used." },
        "position": { "type": "array", "items": { "type": ["number", "string"] }, "minItems": 3, "maxItems": 3, "description": "Centre of the bottom face, numbers or expressions." },
        "rotation": vec3,
        "holes": { "type": "array", "items": object(json!({
            "axis": { "type": "string", "enum": ["x", "y", "z"] },
            "position": size,
            "diameter": { "type": ["number", "string"] },
            "depth": { "type": ["number", "string"], "description": "Leave out to drill through. For a blind hole, position must be on the face being drilled." },
            "purpose": text,
            "style": { "type": "string", "enum": ["plain", "countersink", "counterbore"] },
            "head_diameter": { "type": ["number", "string"], "description": "Countersink or counterbore diameter at the surface; must exceed the hole diameter." },
            "head_depth": { "type": ["number", "string"], "description": "Counterbore depth." },
            "angle": { "type": ["number", "string"], "description": "Countersink angle in degrees, default 90." },
            "flip": { "type": "boolean", "description": "Through holes put the head on the highest face; true puts it on the lowest." },
            "pattern": { "description": "Repeat this hole instead of listing every copy (up to 200 holes per part). The hole as written is the first copy.", "oneOf": [
                object(json!({ "kind": { "const": "linear" }, "count": { "type": ["number", "string"] }, "step": size }), &["kind", "count", "step"]),
                object(json!({ "kind": { "const": "polar" }, "count": { "type": ["number", "string"] }, "center": size, "sweep": { "type": ["number", "string"], "description": "Degrees covered, default 360." } }), &["kind", "count", "center"])
            ] }
        }), &["axis", "position", "diameter"]) },
        "fillet": { "type": ["number", "string"], "description": "Radius that rounds the edges, mainly for printed parts." },
        "chamfer": { "type": ["number", "string"], "description": "Size of a 45 degree bevel on the edges. Use fillet or chamfer, not both." },
        "edges": { "type": "string", "enum": ["auto", "all", "top", "bottom", "vertical", "front", "back"], "description": "Which edges fillet or chamfer affect. auto: edges along z for an extrusion, along y otherwise. top and bottom are the edges of the highest and lowest y face; vertical is parallel to y; front and back are the edges of the highest and lowest z face." },
        "profile": { "type": "array", "items": { "type": "array", "items": { "type": ["number", "string"] }, "minItems": 2, "maxItems": 2 }, "description": "For extrusion: side outline as [x, y] points in order, with the lowest point at y=0 and x centred on 0. It is extruded along z. For revolve: [radius, height] points, radius 0 or more, not self-crossing." }
    });
    let part = object(solid.clone(), &["name", "shape", "material", "size", "position"]);
    let joint = object(json!({
        "part_a": text, "part_b": text,
        "hardware": { "type": "string", "description": "A hardware id from search_materials. Leave out for glue only." },
        "count": { "type": "integer" }, "glue": { "type": "boolean" }
    }), &["part_a", "part_b"]);
    let mut update = solid.clone();
    update["part_id"] = text.clone();
    let all = [
        ("set_budget", "Record the most the user wants to spend, in US dollars.", object(json!({ "usd": { "type": "number" } }), &["usd"])),
        ("set_categories", "Say what kind of product this is. Several can apply at once. The app also detects them from the parts, wires and motions, so this only adds what the design does not show yet. Replaces your earlier list; an empty list clears it.", object(json!({
            "categories": { "type": "array", "maxItems": 6, "items": { "type": "string", "enum": ["furniture", "printed", "mechanism", "electronics", "textile", "metalwork"] }, "description": "furniture: wooden sheets or boards. printed: 3D printed parts. mechanism: it moves (hinges, wheels, gears, linkages). electronics: circuits, wires, firmware. textile: fabric, webbing, rope. metalwork: tube, bar or sheet metal." }
        }), &["categories"])),
        ("search_materials", "List every material parts can be made from (wood, metal, fabric, rope, plastic, filament) with its stock size and family, and the screws, bolts and supplies that join them.", object(json!({}), &[])),
        ("set_parameter", "Create or change a named dimension in mm that parts refer to. Changing it regenerates every part that uses it.", object(json!({
            "name": { "type": "string", "description": "lowercase, for example width" }, "label": text, "value": { "type": "number" }, "min": { "type": "number" }, "max": { "type": "number" }
        }), &["name", "value"])),
        ("add_part", "Create one part that will be manufactured, with exact geometry. Returns its part id. To create several, use add_parts. Choose the shape that matches the object instead of stacking boxes: Textile: a strap that curves over the shoulder or a handle is a sweep (webbing material, rect section 38 x 3, smooth path); a rounded bag or pouch body is a loft (rect sections with corner_radius). Textile parts also get a flat pattern with seam allowance (10 mm, set the parameter seam_allowance to change it): flat rectangles are exact, sweeps unfold to a strip, lofts only approximately (the plan says so). Mechanical: a hook, pipe, cable guide or bent handle is a sweep with a smooth path; a bottle, knob or ergonomic grip is a loft or a revolve; a hollow housing is a shell. Mechanism: pulleys, cams, shafts and bobbins are revolve profiles; a curved link or cable is a sweep; use extrusion for flat linkages, crank arms and plates. Examples: revolve profile [[0,0],[20,0],[20,3],[8,3],[8,37],[20,37],[20,40],[0,40]]; shell wall 2.4; sweep and loft as described on shape. Boxes are only for things that really are flat or square.", part.clone()),
        ("add_parts", "Create many manufactured parts in one call: much faster than one at a time. Returns one result per part, in order, with its part id or what was wrong with it.", object(json!({ "parts": { "type": "array", "items": part, "minItems": 1, "maxItems": 60 } }), &["parts"])),
        ("update_part", "Change a manufactured part. Send part_id and only the fields that change; the rest stay as they are. A field you send replaces the old one completely, so holes must be the full list.", object(update, &["part_id"])),
        ("add_joint", "Fix two touching parts together. To make several joints, use add_joints.", joint.clone()),
        ("add_joints", "Make many joints in one call: much faster than one at a time. Returns one result per joint, in order.", object(json!({ "joints": { "type": "array", "items": joint, "minItems": 1, "maxItems": 150 } }), &["joints"])),
        ("set_motion", "Say how the finished product moves, so the user can watch it. Only for things that really move in use. Calling it again with the same name replaces it; an empty parts list removes it.", object(json!({
            "name": { "type": "string", "description": "In Spanish, what happens, for example \"La hamaca se mece\"." },
            "kind": { "type": "string", "enum": ["swing", "hinge", "spin", "slide"], "description": "swing: back and forth around a point (hammock, swing). hinge: opens and closes from where it is drawn (door, lid). spin: turns all the way round (wheel, crank, fan). slide: moves along the axis and back (drawer)." },
            "parts": { "type": "array", "items": text, "description": "Ids of every part that moves together." },
            "pivot": { "type": "array", "items": { "type": "number" }, "minItems": 3, "maxItems": 3, "description": "[x, y, z] in mm of the point it moves around: for a hammock the middle of the line between the two ends it hangs from; for a door a point on the hinge edge; for a wheel its centre." },
            "axis": { "type": "string", "enum": ["x", "y", "z"], "description": "The axis it turns around, or slides along. A hammock hanging along x swings around x." },
            "amount": { "type": "number", "description": "Degrees (swing to each side, or how far a hinge opens; negative goes the other way), or mm for slide." },
            "seconds": { "type": "number", "description": "Seconds for one full cycle." }
        }), &["name", "kind", "parts", "pivot", "axis", "amount"])),
        ("set_link", "Define how parts move relative to each other, so the app computes the motion (positions, travel, jams, collisions). The drawn pose is value 0. kind: revolute (hinge: parts turn around `axis` through `pivot`, min/max degrees), prismatic (slider along `axis`, min/max mm), gear (turns opposite to `driver` by `ratio` = driver turns per turn of this one), belt (same direction as driver), crank (crank arm `parts` turn about `axis` through `pivot`; `rod_parts` and `slider_parts` follow; the drawing must show the crank pointing along `slide_axis`; slider travels along `slide_axis`, `offset` mm off the crank axis), fixed (rides on `parent`). A part belongs to one link. Omit `id` to create, send an existing id to replace.", object(json!({
            "id": text, "name": text,
            "kind": { "type": "string", "enum": ["fixed", "revolute", "prismatic", "gear", "belt", "crank"] },
            "parts": { "type": "array", "items": text, "minItems": 1, "description": "Ids of the parts that move together." },
            "parent": { "type": "string", "description": "Id of another link that carries this one; leave out for the product frame." },
            "pivot": { "type": "array", "items": { "type": "number" }, "minItems": 3, "maxItems": 3, "description": "A point on the rotation axis, mm, as drawn." },
            "axis": { "type": "array", "items": { "type": "number" }, "minItems": 3, "maxItems": 3, "description": "Rotation axis, or sliding direction for prismatic." },
            "min": { "type": "number", "description": "Lower limit in degrees or mm." }, "max": { "type": "number", "description": "Upper limit in degrees or mm. A crank turns 0 to 360 if both are left out." },
            "driver": { "type": "string", "description": "Gear and belt: id of the link that drives it." }, "ratio": { "type": "number", "description": "Gear and belt: driver turns per turn of this link, above 0." },
            "slide_axis": { "type": "array", "items": { "type": "number" }, "minItems": 3, "maxItems": 3, "description": "Crank: direction the slider moves, perpendicular to axis." },
            "crank_radius": { "type": "number" }, "rod_length": { "type": "number" }, "offset": { "type": "number" },
            "rod_parts": { "type": "array", "items": text }, "slider_parts": { "type": "array", "items": text }
        }), &["name", "kind", "parts"])),
        ("remove_link", "Remove a link by id. Links that use it as parent or driver must be removed first.", object(json!({ "link_id": text }), &["link_id"])),
        ("check_motion", "Computes, from the links, the range of every link and the travel of its outputs (for example the stroke of a crank slider), and where a crank jams. With `link_id`, also moves that link through its range and looks for the first mesh collision (needs generate_files to be current). Does not calculate forces, friction or strength.", object(json!({ "link_id": text, "steps": { "type": "integer", "description": "Poses sampled along the range, default 36, at most 180." } }), &[])),
        ("remove_joint", "Remove a joint by id. To remove several, use remove_joints.", object(json!({ "joint_id": text }), &["joint_id"])),
        ("remove_joints", "Remove many joints in one call.", object(json!({ "joint_ids": { "type": "array", "items": text, "minItems": 1, "maxItems": 150 } }), &["joint_ids"])),
        ("change_joints", "Change what holds many joints in one call, for example to switch every bolt to a cheaper screw. Fields you leave out stay as they are. The joints get new ids.", object(json!({
            "joint_ids": { "type": "array", "items": text, "minItems": 1, "maxItems": 150 },
            "hardware": { "type": "string", "description": "A hardware id from search_materials, or \"none\" for glue only." },
            "count": { "type": "integer" }, "glue": { "type": "boolean" }
        }), &["joint_ids"])),
        ("run_design_checks", "Check manufactured parts: thickness, size against stock, overlaps and joints. Does not calculate strength.", object(json!({}), &[])),
        ("get_manufacturing_plan", "The cut list, sheets needed, hardware and build steps derived from the current parts.", object(json!({}), &[])),
        ("generate_files", "Build the real CAD and manufacturing files (STEP, STL, DXF, cut list, build guide) and report whether every solid is valid.", object(json!({}), &[])),
        ("get_project", "Read the requirements, parts, joints, wires, firmware file list and tasks of the project. Sizes are in mm. Pass part_ids to see only those parts in full, with their joints and exact formulas.", object(json!({ "part_ids": { "type": "array", "items": text } }), &[])),
        ("get_shopping_list", "List what has to be bought for this project, with quantities, approximate price ranges and which stores sell each part.", object(json!({}), &[])),
        ("search_components", "Search the component catalog. Searching by name returns ids, dimensions and exact pin names for the closest matches. An empty query lists every component briefly.", object(json!({ "query": text }), &[])),
        ("add_requirement", "Record one product requirement.", object(json!({ "text": text }), &["text"])),
        ("add_assumption", "Record one assumption or limitation the user should know about.", object(json!({ "text": text }), &["text"])),
        ("create_task", "Delegate a task to an engineer. Returns the task key, usable in depends_on of later tasks.", object(json!({
            "title": text,
            "role": { "type": "string", "enum": engineers },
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
        ("add_bought_part", "Add something the user buys ready-made because no material in search_materials can make it: springs, wheels, glass, foam, a cushion, a pump, a buckle, a carabiner. It shows in the 3D model, the shopping list and the build guide. Millimetres; position is the base centre. Shape sling draws hanging cloth: size is [length, how far the middle hangs below the ends, width]. Never use this for a part that can be made from a listed material, unless the user asked to buy it.", object(json!({
            "name": text,
            "shape": { "type": "string", "enum": ["box", "cylinder", "sling"] },
            "size": vec3, "position": vec3, "rotation": vec3,
            "color": { "type": "string", "description": "Hex such as #c8553d" },
            "search": { "type": "string", "description": "Words to type into a store to find it, including the size." },
            "install": { "type": "string", "description": "One or two plain sentences telling a beginner how to fit it." }
        }), &["name", "shape", "size", "position", "search", "install"])),
        ("add_existing_item", "Draw something the user ALREADY HAS that the product hangs from, sits on or moves: their hammock, two trees, a wall, a door, a table, a plant pot. Without it the 3D model looks like loose parts. It is never put on the shopping list or the build steps. Millimetres; position is the base centre. A hammock or other hanging cloth uses shape sling: size is [length, how far the middle hangs below the ends, width], position is its lowest point, and rotation [0, 90, 0] makes it run along Z. A tree trunk or post is a cylinder.", object(json!({
            "name": text,
            "shape": { "type": "string", "enum": ["box", "cylinder", "sling"] },
            "size": vec3, "position": vec3, "rotation": vec3,
            "color": { "type": "string", "description": "Hex such as #c8553d" }
        }), &["name", "shape", "size", "position"])),
        ("list_models", "List the realistic 3D models already in the library, to reuse one with use_model.", object(json!({}), &[])),
        ("use_model", "Draw a bought part or something the user has with a model from the library.", object(json!({
            "part_id": text, "key": text
        }), &["part_id", "key"])),
        ("model_part", "Model a bought part, or something the user already has, so it looks real. It is built in Blender, saved in the library and shown in the 3D view. Describe it with many simple shapes (usually 8 to 40): the body, then caps, edges, screws, knobs, cables, labels, in realistic colours. Millimetres, Y up, positions measured from the middle of the part's base to the centre of each shape; fill the part's size.", object(json!({
            "part_id": text,
            "pieces": { "type": "array", "minItems": 1, "maxItems": 120, "items": object(json!({
                "shape": { "type": "string", "enum": ["box", "cylinder", "cone", "hexagon", "sphere", "ring", "tube", "lathe"] },
                "size": { "type": "array", "items": { "type": "number" }, "description": "[x, y, z]. cylinder and hexagon: [diameter, height, diameter], standing along Y. cone: [bottom diameter, height, top diameter]. ring (flat, around Y): [outer diameter, thickness, outer diameter]." },
                "position": { "type": "array", "items": { "type": "number" } },
                "rotation": { "type": "array", "items": { "type": "number" }, "description": "Degrees around X, Y, Z." },
                "points": { "type": "array", "items": { "type": "array", "items": { "type": "number" } }, "description": "tube only: the points a smooth cable, hose, handle or branch passes through." },
                "radius": { "type": "number", "description": "tube only." },
                "profile": { "type": "array", "items": { "type": "array", "items": { "type": "number" } }, "description": "lathe only: [radius, height] pairs from bottom to top, spun around Y. For knobs, bottles, pulleys, vases, legs." },
                "bevel": { "type": "number", "description": "How rounded the edges are, in mm." },
                "color": { "type": "string", "description": "#rrggbb" },
                "material": { "type": "string", "enum": ["metal", "brushed", "paint", "plastic", "rubber", "wood", "fabric", "ceramic", "glass", "light"] }
            }), &["shape", "color", "material"]) }
        }), &["part_id", "pieces"])),
        ("look_at_product", "See a picture of the product as it is designed now, from six sides (corner, front, behind, side, above, other corner) with a ground shadow.", object(json!({}), &[])),
        ("report_goal", "After checking the finished design against what the user asked for, say whether it really delivers it.", object(json!({
            "met": { "type": "boolean" },
            "seen": { "type": "string", "description": "What the picture from look_at_product literally shows: the main form and which recognisable features are visible, in one or two plain sentences." },
            "summary": { "type": "string", "description": "One or two plain sentences for the user, in their language." },
            "missing": { "type": "array", "items": text, "description": "What is still wrong or missing, in plain words. Empty when met." }
        }), &["met", "seen", "summary"])),
        ("ask_user", "Ask the user up to 6 design questions before planning. They see them one at a time as big buttons, and can also type their own answer. After calling it, end your turn without creating tasks; the answers arrive as the next message. You can ask again, up to 4 rounds, until nothing important is left to guess.", object(json!({
            "questions": { "type": "array", "minItems": 1, "maxItems": 6, "items": object(json!({
                "question": { "type": "string", "description": "One short question in Spanish." },
                "options": { "type": "array", "minItems": 2, "maxItems": 4, "items": object(json!({
                    "label": { "type": "string", "description": "A few words." },
                    "detail": { "type": "string", "description": "One short sentence saying what this choice means for the user." }
                }), &["label", "detail"]), "description": "Put the one you recommend first." },
                "multiple": { "type": "boolean", "description": "True when several answers can be picked together." }
            }), &["question", "options"]) }
        }), &["questions"])),
        ("explain_design", "Tell the user, in plain words and in Spanish, what you are about to design, before creating any task: what it is, how it works, what they will make, what they will buy and what they already have to provide. 3 to 6 short lines, each starting with \"- \". No jargon.", object(json!({ "summary": text }), &["summary"])),
        ("move_component", "Move or rotate a part. Millimetres, Y up; rotation in degrees.", object(json!({
            "part_id": text, "position": vec3, "rotation": vec3
        }), &["part_id", "position"])),
        ("remove_component", "Remove a part and its wires.", object(json!({ "part_id": text }), &["part_id"])),
        ("connect_pins", "Wire two pins together.", object(json!({
            "from_part": text, "from_pin": text, "to_part": text, "to_pin": text
        }), &["from_part", "from_pin", "to_part", "to_pin"])),
        ("connect_wires", "Make many wires in one call: much faster than one at a time. Returns one result per wire, in order.", object(json!({ "wires": { "type": "array", "items": object(json!({ "from_part": text, "from_pin": text, "to_part": text, "to_pin": text }), &["from_part", "from_pin", "to_part", "to_pin"]), "minItems": 1, "maxItems": 80 } }), &["wires"])),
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
struct AddBought {
    name: String,
    shape: Shape,
    size: [f32; 3],
    position: [f32; 3],
    rotation: Option<[f32; 3]>,
    color: Option<String>,
    #[serde(default)]
    search: String,
    #[serde(default)]
    install: String,
}

#[derive(Deserialize)]
struct Questions {
    questions: Vec<Question>,
}

#[derive(Deserialize)]
struct Question {
    question: String,
    options: Vec<Choice>,
    #[serde(default)]
    multiple: bool,
}

#[derive(Deserialize)]
struct Choice {
    label: String,
    #[serde(default)]
    detail: String,
}

#[derive(Deserialize)]
struct Verdict {
    met: bool,
    #[serde(default)]
    seen: String,
    summary: String,
    #[serde(default)]
    missing: Vec<String>,
}

#[derive(Deserialize)]
struct Summary {
    summary: String,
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

#[derive(Deserialize)]
struct Categories {
    categories: Vec<oswi_core::Category>,
}

#[derive(Deserialize)]
struct Budget {
    usd: f64,
}

#[derive(Deserialize)]
struct SetParameter {
    name: String,
    label: Option<String>,
    value: f32,
    min: Option<f32>,
    max: Option<f32>,
}

#[derive(Deserialize)]
struct NewPart {
    name: String,
    #[serde(flatten)]
    solid: Solid,
}

#[derive(Deserialize)]
struct ChangedPart {
    part_id: String,
    name: Option<String>,
    #[serde(flatten)]
    solid: Solid,
}

#[derive(Deserialize)]
struct NewJoint {
    part_a: String,
    part_b: String,
    hardware: Option<String>,
    #[serde(default)]
    count: u32,
    #[serde(default)]
    glue: bool,
}

#[derive(Deserialize)]
struct LinkId {
    link_id: String,
}

#[derive(Deserialize)]
struct CheckMotion {
    link_id: Option<String>,
    steps: Option<usize>,
}

#[derive(Deserialize)]
struct JointId {
    joint_id: String,
}

/// The plan without the drawing data, which is too large for an agent to read and repeats the step text.
fn readable_plan(plan: &oswi_fabrication::Plan) -> Value {
    json!({
        "cuts": plan.cuts.iter().map(|c| format!("{}: {} x {} {:.0}x{:.0}x{:.0} mm, {} holes ({})", c.label, c.quantity, c.material, c.length_mm, c.width_mm, c.thickness_mm, c.holes, c.parts.join(" "))).collect::<Vec<_>>(),
        "stock": plan.stock.iter().map(|s| json!({ "material": s.material, "units": s.units(), "used_percent": s.used_percent })).collect::<Vec<_>>(),
        "hardware": plan.hardware,
        "supplies": plan.supplies,
        "steps": plan.steps.iter().map(|s| s.title.as_str()).collect::<Vec<_>>(),
    })
}

/// What an update leaves out stays as it was, so an agent that only saw a summary cannot erase a wall or a profile.
fn joint_line(j: &oswi_core::fabrication::Joint) -> String {
    let hardware = j.hardware.as_ref().map_or_else(String::new, |h| format!(" {} x{}", h, j.count));
    format!("{}: {} + {}{}{}", j.id, j.a, j.b, hardware, if j.glue { " glue" } else { "" })
}

/// Claude Code hides any tool result over about 50 KB from the agent, so asking about
/// a few parts returns only those, and old task reports are cut short.
fn only_parts(graph: &oswi_core::ProductGraph, ids: &[Value]) -> Value {
    let wanted = |id: &str| ids.iter().any(|v| v.as_str() == Some(id));
    json!({
        "parts": graph.parts.iter().filter(|p| wanted(&p.id)).collect::<Vec<_>>(),
        "joints": graph.joints.iter().filter(|j| wanted(&j.a) || wanted(&j.b)).map(joint_line).collect::<Vec<_>>(),
        "parameters": graph.parameters,
    })
}

fn gist(summary: &str) -> String {
    match summary.char_indices().nth(300) {
        Some((end, _)) => format!("{}…", &summary[..end]),
        None => summary.to_string(),
    }
}

fn keep_missing(current: Value, mut input: Value) -> Value {
    if let (Value::Object(current), Some(sent)) = (current, input.as_object_mut()) {
        for (key, value) in current {
            sent.entry(key).or_insert(value);
        }
    }
    input
}

async fn change_joints(store: &Store, catalog: &Catalog, context: &ToolContext, input: &Value) -> Result<Value> {
    let ids = input["joint_ids"].as_array().filter(|ids| !ids.is_empty()).ok_or_else(|| anyhow::anyhow!("`joint_ids` must be a list with at least one id"))?;
    let mut results = Vec::with_capacity(ids.len());
    for id in ids.iter().take(150).filter_map(Value::as_str) {
        let graph = store.graph(context.project_id).await?;
        let Some(old) = graph.joints.iter().find(|j| j.id == id) else {
            results.push(json!({ "joint_id": id, "error": "no such joint" }));
            continue;
        };
        let before = json!({ "part_a": old.a, "part_b": old.b, "hardware": old.hardware, "count": old.count, "glue": old.glue });
        let mut after = before.clone();
        match input["hardware"].as_str() {
            Some("none") => after["hardware"] = Value::Null,
            Some(hardware) => after["hardware"] = json!(hardware),
            None => {}
        }
        for field in ["count", "glue"] {
            if !input[field].is_null() {
                after[field] = input[field].clone();
            }
        }
        Box::pin(call(store, catalog, context, "remove_joint", json!({ "joint_id": id }))).await?;
        results.push(match Box::pin(call(store, catalog, context, "add_joint", after)).await {
            Ok(done) => json!({ "was": id, "now": done["joint_id"] }),
            Err(error) => {
                // The new version was refused, so the joint goes back as it was.
                match Box::pin(call(store, catalog, context, "add_joint", before.clone())).await {
                    Ok(back) => json!({ "was": id, "now": back["joint_id"], "unchanged_because": error.to_string() }),
                    Err(_) => json!({ "joint_id": id, "error": error.to_string(), "removed_joint_to_add_again": before }),
                }
            }
        });
    }
    Ok(json!({ "results": results }))
}

pub async fn call(store: &Store, catalog: &Catalog, context: &ToolContext, name: &str, input: Value) -> Result<Value> {
    if !context.role.tools().contains(&name) {
        bail!("the {} role is not allowed to use `{name}`", context.role.title());
    }
    if name == "change_joints" {
        return change_joints(store, catalog, context, &input).await;
    }
    let batches = [("add_parts", ("parts", "add_part")), ("add_joints", ("joints", "add_joint")), ("remove_joints", ("joint_ids", "remove_joint")), ("connect_wires", ("wires", "connect_pins"))];
    if let Some((list, single)) = batches.iter().find(|b| b.0 == name).map(|b| b.1) {
        let items = input[list].as_array().filter(|items| !items.is_empty()).ok_or_else(|| anyhow::anyhow!("`{list}` must be a list with at least one item"))?;
        let mut results = Vec::with_capacity(items.len());
        for item in items.iter().take(150) {
            // One bad item does not undo the others; its error comes back in its place.
            let item = match item.as_str() {
                Some(id) => json!({ "joint_id": id }),
                None => item.clone(),
            };
            results.push(match Box::pin(call(store, catalog, context, single, item)).await {
                Ok(done) => done,
                Err(error) => json!({ "error": error.to_string() }),
            });
        }
        return Ok(json!({ "results": results }));
    }
    let project = context.project_id;
    let origin = Origin { session_id: Some(context.session_id), task_key: context.task_key.as_deref() };
    let patch = match name {
        "list_models" => return Ok(json!(crate::models::list(&context.exports))),
        "use_model" => {
            let part_id = input["part_id"].as_str().unwrap_or_default().to_owned();
            let (entry, _) = crate::models::find(&context.exports, input["key"].as_str().unwrap_or_default())?;
            Patch::SetModel { part_id, model: entry.key }
        }
        "model_part" => {
            let part_id = input["part_id"].as_str().unwrap_or_default().to_owned();
            let graph = store.graph(project).await?;
            let part = graph.part(&part_id).ok_or_else(|| anyhow::anyhow!("no part `{part_id}` in this project"))?;
            let (Some(geometry), None) = (&part.custom, &part.solid) else {
                bail!("only bought parts, things the user already has and simple shapes can be modelled; parts made from a material are drawn from their real measurements");
            };
            let entry = crate::models::create(&context.exports, &part.name, geometry.size, &input["pieces"]).await?;
            Patch::SetModel { part_id, model: entry.key }
        }
        "get_project" => {
            let info = store.project(project).await?;
            let graph = store.graph(project).await?;
            if let Some(ids) = input["part_ids"].as_array().filter(|ids| !ids.is_empty()) {
                return Ok(only_parts(&graph, ids));
            }
            let tasks = store.tasks(project).await?;
            let workshop = oswi_fabrication::Workshop::load(&crate::workshop_file(&context.exports));
            return Ok(json!({
                "workshop": workshop.describe(),
                "name": info.name,
                "user_request": info.prompt,
                "requirements": graph.requirements,
                "assumptions": graph.assumptions,
                "parameters": graph.parameters,
                "budget_usd": graph.budget_usd,
                "categories": graph.categories(catalog).iter().map(|c| c.id()).collect::<Vec<_>>(),
                "joints": graph.joints.iter().map(joint_line).collect::<Vec<_>>(),
                "parts": graph.parts.iter().map(crate::brief::part).collect::<Vec<_>>(),
                "wires": graph.wires.iter().map(|w| json!({
                    "id": w.id,
                    "from": format!("{}.{}", w.from.part, w.from.pin),
                    "to": format!("{}.{}", w.to.part, w.to.pin)
                })).collect::<Vec<_>>(),
                "firmware_files": graph.firmware.iter().map(|f| &f.path).collect::<Vec<_>>(),
                "build_status": tasks.iter().map(|t| json!({
                    "key": t.key, "title": t.title, "role": t.role, "status": t.status, "summary": t.summary.as_deref().map(gist)
                })).collect::<Vec<_>>(),
            }));
        }
        "ask_user" => {
            let a: Questions = args(input)?;
            let short = |text: &str, limit: usize| text.trim().chars().take(limit).collect::<String>();
            let mut asked = Vec::new();
            for q in a.questions.into_iter().take(6) {
                let question = short(&q.question, 300);
                let choices: Vec<(String, String)> =
                    q.options.iter().map(|o| (short(&o.label, 80), short(&o.detail, 200))).filter(|o| !o.0.is_empty()).take(4).collect();
                if question.is_empty() || choices.len() < 2 {
                    bail!("every question needs a text and at least two options");
                }
                let (options, details) = choices.into_iter().unzip();
                asked.push(EventPayload::QuestionAsked { question, options, details, multiple: q.multiple });
            }
            if asked.is_empty() {
                bail!("ask at least one question");
            }
            let mut rounds = 0;
            let mut in_round = false;
            for event in store.events_since(project, 0).await? {
                match event.payload {
                    EventPayload::QuestionAsked { .. } if !in_round => {
                        rounds += 1;
                        in_round = true;
                    }
                    EventPayload::UserMessage { .. } => in_round = false,
                    _ => {}
                }
            }
            if rounds >= 4 && !in_round {
                bail!("you have already asked four rounds of questions; decide the rest yourself and say what you decided in explain_design");
            }
            for payload in asked {
                store.append(project, origin, payload).await?;
            }
            return Ok(json!({ "ok": true, "next": "End your turn now with one short sentence. The answers will arrive as the next message." }));
        }
        "report_goal" => {
            let v: Verdict = args(input)?;
            let short = |text: &str| text.trim().chars().take(400).collect::<String>();
            let missing = v.missing.iter().map(|m| short(m)).filter(|m| !m.is_empty()).take(8).collect();
            store.append(project, origin, EventPayload::GoalChecked { met: v.met, seen: short(&v.seen), summary: short(&v.summary), missing }).await?;
            return Ok(json!({ "ok": true }));
        }
        "explain_design" => {
            let summary = args::<Summary>(input)?.summary.trim().chars().take(1_500).collect::<String>();
            if summary.is_empty() {
                bail!("say what you are going to design");
            }
            let new_product = store.graph(project).await?.parts.is_empty();
            if new_product && !store.events_since(project, 0).await?.iter().any(|e| matches!(e.payload, EventPayload::QuestionAsked { .. })) {
                bail!("this is a new product and the user has not been asked anything: call ask_user first, about materials, size, where it goes and what they want");
            }
            store.append(project, origin, EventPayload::DesignExplained { summary }).await?;
            return Ok(json!({ "ok": true }));
        }
        "get_shopping_list" => {
            return Ok(json!(crate::shop::shopping_list(&store.graph(project).await?, catalog)));
        }
        "search_materials" => return Ok(json!(catalog.materials())),
        "run_design_checks" => {
            let graph = store.graph(project).await?;
            let mut findings = oswi_fabrication::check(&graph, catalog);
            findings.extend(oswi_fabrication::Workshop::load(&crate::workshop_file(&context.exports)).check(&graph, catalog));
            store.append(project, origin, EventPayload::ValidationCompleted { findings: crate::check_project(&graph, catalog) }).await?;
            return Ok(json!({ "findings": findings, "note": "Geometry and stock checks only. Strength is not calculated." }));
        }
        "check_motion" => {
            let a: CheckMotion = args(input)?;
            let graph = store.graph(project).await?;
            if graph.links.is_empty() {
                bail!("todavía no hay enlaces: defínelos con set_link");
            }
            let links = oswi_fabrication::kinematics::analyze(&graph).map_err(|e| anyhow::anyhow!(e))?;
            let mut result = json!({ "links": links, "not_calculated": "fuerzas, par, fricción, esfuerzo, tiempos" });
            if let Some(id) = a.link_id {
                let link = graph.links.iter().find(|l| l.id == id).ok_or_else(|| anyhow::anyhow!("no existe el enlace `{id}`"))?;
                let swept = oswi_fabrication::kinematics::sweep(&graph, &id, link.min, link.max, a.steps.unwrap_or(36).min(180), &Default::default()).map_err(|e| anyhow::anyhow!(e))?;
                match oswi_fabrication::collision::collide(&graph, catalog, &context.exports.join(project.to_string()), &swept).await {
                    Ok(collisions) => result["collisions"] = json!(collisions),
                    Err(error) => result["collisions_error"] = json!(format!("{error:#}")),
                }
            }
            return Ok(result);
        }
        "get_manufacturing_plan" => return Ok(readable_plan(&oswi_fabrication::plan(&store.graph(project).await?, catalog))),
        "generate_files" => {
            let manifest = crate::generate_files(store, catalog, &context.exports, project, origin).await?;
            return Ok(json!(manifest));
        }
        "search_components" => {
            let search: Search = args(input)?;
            let matches = catalog.search(&search.query);
            // Pins and descriptions only for a narrow search: the whole catalog in detail is too big to read.
            let detailed = if search.query.trim().is_empty() { 0 } else { 8 };
            let others: Vec<Value> = matches.iter().skip(detailed).map(|c| json!({ "catalog_id": c.id, "name": c.name, "category": c.category })).collect();
            let found: Vec<Value> = matches
                .into_iter()
                .take(detailed)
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
            if others.is_empty() {
                return Ok(json!(found));
            }
            return Ok(json!({ "components": found, "also": others, "note": "Search a component's name to get its pins and size." }));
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
            let paths = graph.firmware.iter().map(|f| f.path.as_str()).collect::<Vec<_>>().join(", ");
            return match graph.firmware.into_iter().find(|f| f.path == read.path) {
                Some(file) => Ok(json!(file)),
                None => bail!("no firmware file `{}`. The files are: {}", read.path, paths),
            };
        }
        "create_task" => {
            let new: CreateTask = args(input)?;
            let Some(role) = Role::parse(&new.role).filter(|r| r.is_engineer()) else {
                bail!("that role cannot be given tasks");
            };
            let explained = store.events_since(project, 0).await?.iter().rev().find_map(|e| match e.payload {
                EventPayload::DesignExplained { .. } => Some(true),
                EventPayload::UserMessage { .. } => Some(false),
                _ => None,
            });
            if explained != Some(true) {
                bail!("call explain_design first, so the user knows what you are going to make");
            }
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
        "set_categories" => Patch::SetCategories { categories: args::<Categories>(input)?.categories },
        "set_budget" => Patch::SetBudget { usd: args::<Budget>(input)?.usd },
        "set_parameter" => {
            let a: SetParameter = args(input)?;
            Patch::SetParameter { name: a.name, label: a.label, value: a.value, min: a.min, max: a.max }
        }
        "add_part" => {
            let a: NewPart = args(input)?;
            Patch::AddSolid { name: a.name, solid: a.solid }
        }
        "update_part" => {
            let graph = store.graph(project).await?;
            let current = input["part_id"].as_str().and_then(|id| graph.part(id)).and_then(|p| p.solid.as_ref());
            let input = match current {
                Some(solid) => keep_missing(serde_json::to_value(solid)?, input),
                None => input,
            };
            let a: ChangedPart = args(input)?;
            Patch::UpdateSolid { part_id: a.part_id, name: a.name, solid: a.solid }
        }
        "add_joint" => {
            let a: NewJoint = args(input)?;
            Patch::AddJoint { a: a.part_a, b: a.part_b, hardware: a.hardware, count: a.count, glue: a.glue }
        }
        "set_motion" => {
            let mut input = input;
            if input["seconds"].is_null() {
                input["seconds"] = json!(3);
            }
            Patch::SetMotion { motion: args(input)? }
        }
        "set_link" => Patch::SetLink { link: args(input)? },
        "remove_link" => Patch::RemoveLink { link_id: args::<LinkId>(input)?.link_id },
        "remove_joint" => Patch::RemoveJoint { joint_id: args::<JointId>(input)?.joint_id },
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
        "add_bought_part" | "add_existing_item" => {
            let mut a: AddBought = args(input)?;
            let owned = name == "add_existing_item";
            if owned {
                a.search = a.name.clone();
                a.install = "Esto ya lo tienes.".into();
            }
            Patch::AddBoughtPart {
                name: a.name,
                geometry: Geometry { shape: a.shape, size: a.size, color: a.color.unwrap_or_else(|| "#b8895a".into()) },
                position: a.position,
                rotation: a.rotation.unwrap_or_default(),
                bought: Bought { search: a.search, install: a.install, owned },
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
    // A bought thing we already have a model for is drawn with it at once, so no agent spends time on it.
    for event in &events {
        if let EventPayload::ComponentAdded { part } = &event.payload {
            if let (Some(_), None, Some(key)) = (&part.custom, &part.solid, crate::models::for_name(&part.name)) {
                let origin = Origin { session_id: Some(context.session_id), task_key: context.task_key.as_deref() };
                store.apply_patch(catalog, project, origin, Patch::SetModel { part_id: part.id.clone(), model: key.to_owned() }).await?;
            }
        }
    }
    let result = events.iter().find_map(|e| match &e.payload {
        EventPayload::ComponentAdded { part } => Some(json!({ "part_id": part.id })),
        EventPayload::WireConnected { wire } => Some(json!({ "wire_id": wire.id })),
        EventPayload::JointAdded { joint } => Some(json!({ "joint_id": joint.id })),
        EventPayload::PartUpdated { part } => Some(json!({ "part_id": part.id, "resolved": part.resolved })),
        _ => None,
    });
    Ok(result.unwrap_or_else(|| json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_task_reports_are_cut_short() {
        assert_eq!(super::gist("listo"), "listo");
        assert_eq!(super::gist(&"á".repeat(900)).chars().count(), 301);
    }

    #[test]
    fn an_update_keeps_what_it_does_not_mention() {
        let current = json!({ "shape": "shell", "wall": "2", "size": ["width", "40", "60"], "holes": [1] });
        let merged = keep_missing(current, json!({ "part_id": "M1", "size": ["80", "40", "60"], "holes": [] }));
        assert_eq!(merged, json!({ "part_id": "M1", "shape": "shell", "wall": "2", "size": ["80", "40", "60"], "holes": [] }));
    }
}
