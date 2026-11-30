import type { Prisma } from "@prisma/client";

export async function lockEmployeeIdentityKeys(
  tx: Prisma.TransactionClient,
  keys: string[],
): Promise<void> {
  for (const key of [...new Set(keys)].sort()) {
    // Advisory locks return void, so execute without deserializing a result set.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}
