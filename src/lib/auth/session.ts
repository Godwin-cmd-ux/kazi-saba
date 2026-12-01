import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/lib/db";
import { getAuthSecret } from "@/lib/env";
import {
  REMEMBER_TTL_SECONDS,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
} from "@/lib/constants";

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  status: "ACTIVE" | "INVITED" | "SUSPENDED";
  locale: "EN" | "SW";
  department: { id: string; code: string; name: string; nameSw: string } | null;
  position: { id: string; title: string; titleSw: string | null } | null;
  employee: {
    id: string;
    status: "ACTIVE" | "ARCHIVED";
    departmentId: string;
    department: { code: string };
  } | null;
  roles: { id: string; key: string; name: string; nameSw: string }[];
  permissions: string[];
};

function clientInfoFromHeaders(headerStore: Headers) {
  const forwarded = headerStore.get("x-forwarded-for");
  const ipAddress = forwarded?.split(",")[0]?.trim() || headerStore.get("x-real-ip") || null;
  const userAgent = headerStore.get("user-agent");
  return { ipAddress, userAgent };
}

export async function createSession(
  userId: string,
  options: { remember?: boolean } = {},
): Promise<void> {
  const headerStore = await headers();
  const { ipAddress, userAgent } = clientInfoFromHeaders(headerStore);
  const ttl = options.remember ? REMEMBER_TTL_SECONDS : SESSION_TTL_SECONDS;
  const expiresAt = new Date(Date.now() + ttl * 1000);

  const session = await prisma.session.create({
    data: { userId, expiresAt, ipAddress, userAgent },
  });

  const token = await new SignJWT({ sid: session.id })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .setJti(session.id)
    .sign(getAuthSecret());

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function revokeCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, getAuthSecret());
      const sid = typeof payload.sid === "string" ? payload.sid : undefined;
      if (sid) {
        await prisma.session.updateMany({
          where: { id: sid, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    } catch {
      // Expired or tampered tokens are simply discarded.
    }
  }
  store.delete(SESSION_COOKIE);
}

export type SessionWithExpiry = {
  user: SessionUser;
  sessionId: string;
  expiresAt: Date;
  createdAt: Date;
};

/**
 * Resolves a session, including its server-side expiry, from an explicit
 * token. Used by the desktop synchronization/authentication API, which
 * receives the same JWT in an Authorization header (the Electron main process
 * reads the HttpOnly cookie from its own session).
 */
async function loadSessionWithExpiryFromToken(token: string): Promise<SessionWithExpiry | null> {
  let payload;
  try {
    const result = await jwtVerify(token, getAuthSecret());
    payload = result.payload;
  } catch {
    return null;
  }

  const sid = typeof payload.sid === "string" ? payload.sid : null;
  if (!sid) return null;

  const session = await prisma.session.findUnique({
    where: { id: sid },
    include: {
      user: {
        include: {
          department: true,
          position: true,
          employee: { select: { id: true, status: true, departmentId: true, department: { select: { code: true } } } },
          roles: {
            include: {
              role: {
                include: {
                  permissions: { include: { permission: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  if (session.user.status !== "ACTIVE") return null;

  const roles = session.user.roles.map(({ role }) => ({
    id: role.id,
    key: role.key,
    name: role.name,
    nameSw: role.nameSw,
  }));
  const permissions = Array.from(
    new Set(
      session.user.roles.flatMap(({ role }) =>
        role.permissions.map(({ permission }) => permission.key),
      ),
    ),
  ).sort();

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      status: session.user.status,
      locale: session.user.locale,
      department: session.user.department
        ? {
            id: session.user.department.id,
            code: session.user.department.code,
            name: session.user.department.name,
            nameSw: session.user.department.nameSw,
          }
        : null,
      position: session.user.position
        ? {
            id: session.user.position.id,
            title: session.user.position.title,
            titleSw: session.user.position.titleSw,
          }
        : null,
      employee: session.user.employee,
      roles,
      permissions,
    },
    sessionId: session.id,
    expiresAt: session.expiresAt,
    createdAt: session.createdAt,
  };
}

async function loadSessionUserFromToken(token: string): Promise<SessionUser | null> {
  const session = await loadSessionWithExpiryFromToken(token);
  return session?.user ?? null;
}

async function loadSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return loadSessionUserFromToken(token);
}

export { loadSessionUserFromToken, loadSessionWithExpiryFromToken };

export const getSessionUser = cache(loadSessionUser);

export async function requireUser(nextPath?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    const target = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
    redirect(`/login${target}`);
  }
  return user;
}

export { clientInfoFromHeaders };
