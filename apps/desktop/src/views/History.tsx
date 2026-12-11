import { useStore } from "../lib/store";
import type { Payload } from "../lib/types";

function summary(p: Payload): string {
  switch (p.type) {
    case "ProjectCreated":
      return `Project created: ${p.name}`;
    case "ProjectStatusChanged":
      return `Project is now ${p.status.replace(/_/g, " ")}`;
    case "UserMessage":
      return `You: ${p.text}`;
    case "TaskCreated":
      return `Task ${p.task.key} created: ${p.task.title}`;
    case "TaskStatusChanged":
      return `Task ${p.key} is ${p.status}`;
    case "AgentStarted":
      return `${p.role} agent started`;
    case "AgentFinished":
      return `${p.role} agent ${p.ok ? "finished" : "failed"}`;
    case "ComponentAdded":
      return `Added ${p.part.name} (${p.part.id})`;
    case "ComponentRemoved":
      return `Removed ${p.part_id}`;
    case "ComponentMoved":
      return `Moved ${p.part_id} to ${p.position.map((v) => Math.round(v)).join(", ")}`;
    case "WireConnected":
      return `Connected ${p.wire.from.part} ${p.wire.from.pin} to ${p.wire.to.part} ${p.wire.to.pin}`;
    case "WireDisconnected":
      return `Disconnected wire ${p.wire_id}`;
    case "FirmwareUpdated":
      return `Updated ${p.file.path}`;
    case "ValidationCompleted":
      return `Checks finished with ${p.findings.length} findings`;
    case "ParameterChanged":
      return `${p.parameter.label} set to ${p.parameter.value} mm`;
    case "PartUpdated":
      return `Reshaped ${p.part.name} (${p.part.id})`;
    case "JointAdded":
      return `Joined ${p.joint.a} to ${p.joint.b}`;
    case "JointRemoved":
      return `Removed joint ${p.joint_id}`;
    case "BudgetSet":
      return `Budget set to $${p.usd}`;
    case "FilesGenerated":
      return p.message;
    case "ShopMessage":
      return `You asked about shopping: ${p.text}`;
    case "FirmwareCompiled":
      return p.report.ok ? "Program compiled" : "Program did not compile";
    case "RequirementAdded":
      return `Requirement ${p.requirement.id}: ${p.requirement.text}`;
    case "AssumptionAdded":
      return `Assumption: ${p.text}`;
    case "GoalChecked":
      return p.met ? `Checked against your idea: ${p.summary}` : `Not there yet: ${p.summary}`;
    case "DesignExplained":
      return `Your team explained the design: ${p.summary}`;
    case "QuestionAsked":
      return `Your team asked: ${p.question}`;
    case "AgentMessage":
      return `${p.role}: ${p.text}`;
    case "ToolCalled":
      return `${p.role} called ${p.tool}`;
    case "ToolCompleted":
      return p.ok ? "Tool finished" : "Tool failed";
    case "ApprovalRequested":
      return `${p.role} requested approval for ${p.tool}`;
    case "ApprovalResolved":
      return p.approved ? "Approval granted" : "Approval denied";
  }
}

const hidden = new Set(["ToolCalled", "ToolCompleted", "AgentMessage"]);

export function HistoryView() {
  const events = useStore((s) => s.snapshot!.events);
  const revision = useStore((s) => s.snapshot!.events.at(-1)?.revision ?? 0);
  const changes = events.filter((e) => !hidden.has(e.payload.type)).reverse();
  return (
    <div className="flex h-full flex-col">
      <p className="border-b border-line px-4 py-2.5 text-muted">Design revision {revision}. Newest first.</p>
      <ol className="selectable min-h-0 flex-1 overflow-y-auto">
        {changes.map((e) => (
          <li key={e.seq} className="flex gap-4 border-b border-line px-4 py-1.5">
            <time className="w-16 shrink-0 text-faint tabular-nums">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
            <span className="w-10 shrink-0 text-faint tabular-nums">r{e.revision}</span>
            <span className="min-w-0 break-words">{summary(e.payload)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
