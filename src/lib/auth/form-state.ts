export type AuthState = {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: { fullName?: string; email?: string; phone?: string };
};

export const initialAuthState: AuthState = { status: "idle" };
