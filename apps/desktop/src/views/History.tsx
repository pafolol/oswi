import { History } from "lucide-react";
import { eventGlyph } from "../components/icons";
import { EmptyState } from "../components/kit";
import { categoryLabel } from "../lib/project";
import { roles, taskStatusLabel } from "../lib/roles";
import { useStore } from "../lib/store";
import type { Payload, ProjectStatus } from "../lib/types";

const projectStatus: Record<ProjectStatus, string> = {
  idle: "en pausa",
  planning: "planeando",
  awaiting_approval: "esperando tu visto bueno",
  executing: "trabajando",
  failed: "con un fallo",
};

function summary(p: Payload): string {
  switch (p.type) {
    case "ProjectCreated":
      return `Proyecto creado: ${p.name}`;
    case "ProjectStatusChanged":
      return `El proyecto está ${projectStatus[p.status]}`;
    case "UserMessage":
      return `Tú: ${p.text}`;
    case "TaskCreated":
      return `Paso nuevo (${p.task.key}): ${p.task.title}`;
    case "TaskStatusChanged":
      return `Paso ${p.key}: ${taskStatusLabel[p.status].toLowerCase()}`;
    case "AgentStarted":
      return `${roles[p.role].short} empezó a trabajar`;
    case "AgentFinished":
      return `${roles[p.role].short} ${p.ok ? "terminó" : "no pudo terminar"}`;
    case "ComponentAdded":
      return `Se agregó ${p.part.name} (${p.part.id})`;
    case "ComponentRemoved":
      return `Se quitó ${p.part_id}`;
    case "MotionSet":
      return `Movimiento: ${p.motion.name}`;
    case "LinkSet":
      return `Enlace mecánico: ${p.link.name}`;
    case "LinkRemoved":
      return `Se quitó el enlace ${p.link_id}`;
    case "ModelSet":
      return `Se modeló ${p.part_id} en 3D`;
    case "ComponentMoved":
      return `Se movió ${p.part_id} a ${p.position.map((v) => Math.round(v)).join(", ")}`;
    case "WireConnected":
      return `Se conectó ${p.wire.from.part} ${p.wire.from.pin} con ${p.wire.to.part} ${p.wire.to.pin}`;
    case "WireDisconnected":
      return `Se desconectó el cable ${p.wire_id}`;
    case "FirmwareUpdated":
      return `Se actualizó ${p.file.path}`;
    case "ValidationCompleted":
      return `Las revisiones terminaron con ${p.findings.length} ${p.findings.length === 1 ? "hallazgo" : "hallazgos"}`;
    case "ParameterChanged":
      return `${p.parameter.label} ajustado a ${p.parameter.value} mm`;
    case "PartUpdated":
      return `Se remodeló ${p.part.name} (${p.part.id})`;
    case "JointAdded":
      return `Se unió ${p.joint.a} con ${p.joint.b}`;
    case "JointRemoved":
      return `Se quitó la unión ${p.joint_id}`;
    case "BudgetSet":
      return `Presupuesto fijado en $${p.usd}`;
    case "CategoriesSet":
      return p.categories.length ? `Tipo de producto: ${p.categories.map((c) => categoryLabel[c]).join(", ")}` : "Se quitó el tipo de producto indicado";
    case "FilesGenerated":
      return p.message;
    case "ShopMessage":
      return `Preguntaste sobre compras: ${p.text}`;
    case "FirmwareCompiled":
      return p.report.ok ? "El programa se preparó bien" : "El programa tiene errores y no se pudo preparar";
    case "RequirementAdded":
      return `Requisito ${p.requirement.id}: ${p.requirement.text}`;
    case "AssumptionAdded":
      return `Suposición: ${p.text}`;
    case "GoalChecked":
      return (p.met ? `Revisado contra tu idea: ${p.summary}` : `Todavía falta: ${p.summary}`) + ((p as { seen?: string }).seen ? ` En la imagen se ve: ${(p as { seen?: string }).seen}` : "");
    case "DesignExplained":
      return `Tu equipo explicó el diseño: ${p.summary}`;
    case "QuestionAsked":
      return `Tu equipo preguntó: ${p.question}`;
    case "AgentMessage":
      return `${roles[p.role].short}: ${p.text}`;
    case "ToolCalled":
      return `${roles[p.role].short} usó ${p.tool}`;
    case "ToolCompleted":
      return p.ok ? "La herramienta terminó" : "La herramienta falló";
    case "ApprovalRequested":
      return `${roles[p.role].short} pidió permiso para ${p.tool}`;
    case "ApprovalResolved":
      return p.approved ? "Permiso concedido" : "Permiso denegado";
  }
}

const hidden = new Set(["ToolCalled", "ToolCompleted", "AgentMessage"]);

export function HistoryView() {
  const events = useStore((s) => s.snapshot!.events);
  const revision = useStore((s) => s.snapshot!.events.at(-1)?.revision ?? 0);
  const changes = events.filter((e) => !hidden.has(e.payload.type)).reverse();
  return (
    <div className="flex h-full flex-col">
      <p className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-muted">
        <History size={16} aria-hidden="true" /> Revisión {revision}, lo más reciente primero
      </p>
      {changes.length === 0 && <EmptyState icon={History} title="Todavía no hay cambios">Aquí se anota todo lo que haga tu equipo.</EmptyState>}
      <ol className="selectable min-h-0 flex-1 overflow-y-auto">
        {changes.map((e) => {
          const Icon = eventGlyph(e.payload.type);
          return (
          <li key={e.seq} className="flex items-start gap-3 border-b border-line px-4 py-1.5 hover:bg-hover">
            <time className="w-16 shrink-0 text-muted tabular-nums">{new Date(e.at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
            <span className="w-10 shrink-0 text-muted tabular-nums" title={`Revisión ${e.revision}`}>r{e.revision}</span>
            <Icon size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
            <span className="line-clamp-4 min-w-0 break-words">{summary(e.payload)}</span>
          </li>
          );
        })}
      </ol>
    </div>
  );
}
