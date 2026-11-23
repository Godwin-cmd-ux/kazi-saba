export type GoldActionState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export const initialGoldState: GoldActionState = { status: "idle" };
