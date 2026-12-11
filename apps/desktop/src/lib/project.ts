import type { Graph } from "./types";

export function kinds(graph: Graph) {
  return {
    electronic: graph.wires.length > 0 || graph.firmware.length > 0 || graph.parts.some((p) => p.catalog_id),
    made: graph.parts.some((p) => p.solid),
  };
}
