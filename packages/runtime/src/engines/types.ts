import type { Session, Run } from "../../../shared/src/index.js";
import type { SkillSession } from "../skills.js";
import type {
  ModelSelection,
  ModelCatalog,
} from "../../../shared/src/models.js";
export type ApprovalAnswer = {
  accept?: boolean;
  answers?: Record<string, unknown>;
  optionId?: string;
};
export type EngineContext = {
  root: string;
  cwd: string;
  local: string;
  port: number;
  token: string;
  skills?: SkillSession;
  binary: string;
  session: Session;
  run: Run;
  emit: (kind: string, data: any) => void;
  approve: (method: string, params: any) => Promise<ApprovalAnswer>;
  remember: (nativeId: string, instructionHash?: string) => void;
  configured: (selection: ModelSelection) => void;
};
export type EngineTurn = {
  text: string;
  instructions: string;
  selection: ModelSelection;
};
export interface AgentEngine {
  run(turn: EngineTurn): Promise<void>;
  stop(): Promise<void>;
}
export type ProbeContext = {
  root: string;
  local: string;
  binary: string;
  port: number;
};
export type CatalogReader = (context: ProbeContext) => Promise<ModelCatalog>;
