import { PrismaClient } from "@prisma/client";

// Supabase's session pooler allows at most 15 clients per user. Prisma's default
// pool is sized as cpus * 2 + 1, which exceeds that on multi-core hosts and
// makes parallel page queries fail with EMAXCONNSESSION.
function datasourceUrl(): string | undefined {
  const url = process.env.DATABASE_URL;
  if (!url) return undefined;
  const params: string[] = [];
  if (!/[?&]connection_limit=/.test(url)) params.push("connection_limit=5");
  if (!/[?&]pool_timeout=/.test(url)) params.push("pool_timeout=30");
  if (params.length === 0) return undefined;
  return `${url}${url.includes("?") ? "&" : "?"}${params.join("&")}`;
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasourceUrl: datasourceUrl(),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
