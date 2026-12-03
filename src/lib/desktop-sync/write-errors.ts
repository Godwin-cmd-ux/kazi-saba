import { Prisma } from "@prisma/client";

/**
 * A constraint failure is deterministic: retrying the same operation will fail
 * the same way. Handlers report it as `rejected` instead of leaving it to the
 * outbox, which would otherwise retry it forever with backoff.
 */
export function deterministicWriteFailure(
  error: unknown,
): { code: string; error: string } | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code === "P2002") {
    return {
      code: "UNIQUE_VIOLATION",
      error: "A record with the same unique value already exists",
    };
  }
  if (error.code === "P2003") {
    return {
      code: "FOREIGN_KEY_VIOLATION",
      error: "A related record is missing or still in use",
    };
  }
  if (error.code === "P2025") {
    return { code: "NOT_FOUND", error: "The record no longer exists in the cloud database" };
  }
  return null;
}
