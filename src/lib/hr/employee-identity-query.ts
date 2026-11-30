import { Prisma } from "@prisma/client";

export type EmployeeIdentityQueryInput = {
  fullName: string;
  phone: string;
  email: string | null;
  nidaNumber: string | null;
  dateOfBirth: string | null;
};

export function employeeIdentityQuery(
  identity: EmployeeIdentityQueryInput,
  exceptId?: string,
): Prisma.Sql {
  const phoneDigits = Prisma.sql`regexp_replace(e."phone", '\\D', '', 'g')`;
  const storedPhone = Prisma.sql`(CASE WHEN length(${phoneDigits}) = 10 AND ${phoneDigits} LIKE '0%' THEN '255' || substr(${phoneDigits}, 2) ELSE ${phoneDigits} END)`;
  const storedName = Prisma.sql`regexp_replace(lower(btrim(e."fullName")), '\\s+', ' ', 'g')`;
  const conditions: Prisma.Sql[] = [
    Prisma.sql`(${storedName} = ${identity.fullName} AND ${storedPhone} = ${identity.phone})`,
  ];
  if (identity.dateOfBirth) {
    conditions.push(Prisma.sql`(${storedName} = ${identity.fullName}
      AND to_char(e."dateOfBirth", 'YYYY-MM-DD') = ${identity.dateOfBirth})`);
  }
  if (identity.email) conditions.push(Prisma.sql`lower(btrim(e."email")) = ${identity.email}`);
  if (identity.nidaNumber) {
    conditions.push(Prisma.sql`upper(regexp_replace(btrim(e."nidaNumber"), '[^[:alnum:]]', '', 'g')) = ${identity.nidaNumber}`);
  }
  const exclusion = exceptId ? Prisma.sql`AND e."id" <> ${exceptId}` : Prisma.sql``;

  return Prisma.sql`
    SELECT e."id", e."fullName", e."phone", e."email", e."nidaNumber",
      to_char(e."dateOfBirth", 'YYYY-MM-DD') AS "dateOfBirth"
    FROM "Employee" e
    WHERE (${Prisma.join(conditions, " OR ")}) ${exclusion}
    LIMIT 5
  `;
}
