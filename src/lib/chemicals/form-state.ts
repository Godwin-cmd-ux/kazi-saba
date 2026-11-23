export type ChemActionState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export const initialChemState: ChemActionState = { status: "idle" };
