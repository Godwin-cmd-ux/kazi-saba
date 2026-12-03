import type { DesktopWorkOrderActionInput, DesktopWorkOrderInput } from "./types.js";

export class MaintenanceWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "MaintenanceWriteError";
    this.fieldErrors = fieldErrors;
  }
}

export const WORK_ORDER_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const WORK_ORDER_ACTIONS = ["approve", "cancel", "start", "complete"] as const;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new MaintenanceWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new MaintenanceWriteError(`${field} is too long`);
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = text(value, field, max);
  return trimmed.length > 0 ? trimmed : null;
}

/** Validates a maintenance request exactly as the Engineering form does. */
export function parseWorkOrderInput(input: unknown): DesktopWorkOrderInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new MaintenanceWriteError("Invalid work order payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const machineId = text(raw.machineId, "machineId", 64);
  if (!machineId) fieldErrors.machineId = ["Select a machine."];
  const title = text(raw.title, "title", 140);
  if (title.length < 3) fieldErrors.title = ["Enter a work order title."];
  const description = text(raw.description, "description", 4_000);
  if (description.length < 5) fieldErrors.description = ["Describe the maintenance work."];
  const priority = text(raw.priority, "priority", 32) || "MEDIUM";
  if (!(WORK_ORDER_PRIORITIES as readonly string[]).includes(priority)) {
    fieldErrors.priority = ["Select a valid priority."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new MaintenanceWriteError("Please correct the highlighted fields.", fieldErrors);
  }
  return {
    machineId,
    title,
    description,
    priority: priority as DesktopWorkOrderInput["priority"],
  };
}

/** Validates an approval/start/completion action posted from the work order page. */
export function parseWorkOrderActionInput(input: unknown): DesktopWorkOrderActionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new MaintenanceWriteError("Invalid work order action");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!ID_PATTERN.test(id)) throw new MaintenanceWriteError("Invalid work order id");
  const action = text(raw.action, "action", 32);
  if (!(WORK_ORDER_ACTIONS as readonly string[]).includes(action)) {
    throw new MaintenanceWriteError("Select a valid maintenance action.");
  }

  if (action !== "complete") {
    return { id, action: action as DesktopWorkOrderActionInput["action"] };
  }

  const fieldErrors: Record<string, string[]> = {};
  const resolution = text(raw.resolution, "resolution", 4_000);
  if (resolution.length < 3) fieldErrors.resolution = ["Enter the resolution."];

  let costTzs: number | null = null;
  if (raw.costTzs !== undefined && raw.costTzs !== null && raw.costTzs !== "") {
    const value = typeof raw.costTzs === "number" ? raw.costTzs : Number(raw.costTzs);
    if (!Number.isFinite(value) || value < 0 || value > 100_000_000) {
      fieldErrors.costTzs = ["Enter a valid cost."];
    } else {
      costTzs = value;
    }
  }
  const payee = optionalText(raw.payee, "payee", 160);
  if ((costTzs ?? 0) > 0 && (!payee || payee.length < 2)) {
    fieldErrors.payee = ["Enter the payee for the maintenance cost."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new MaintenanceWriteError("Please correct the highlighted fields.", fieldErrors);
  }
  return {
    id,
    action: "complete",
    resolution,
    costTzs,
    payee,
  };
}

/**
 * The local patch and the server-only fields for completing a work order. The
 * payee is not a column on the record, so it travels with the outbox operation;
 * the server requires it whenever a cost is entered.
 */
export function workOrderCompletionPatch(input: DesktopWorkOrderActionInput): {
  row: Record<string, unknown>;
  serverPayload: Record<string, unknown> | undefined;
} {
  return {
    row: {
      status: "COMPLETED",
      resolution: input.resolution ?? null,
      costTzs:
        input.costTzs === null || input.costTzs === undefined ? null : String(input.costTzs),
    },
    serverPayload: input.payee ? { payee: input.payee } : undefined,
  };
}

export function workOrderRowFromInput(
  input: DesktopWorkOrderInput,
  options: { requestedById: string },
): Record<string, unknown> {
  return {
    machineId: input.machineId,
    title: input.title,
    description: input.description,
    priority: input.priority,
    status: "REQUESTED",
    requestedById: options.requestedById,
  };
}
