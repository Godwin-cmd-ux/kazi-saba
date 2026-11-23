export type ProcActionState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export const initialProcState: ProcActionState = { status: "idle" };
