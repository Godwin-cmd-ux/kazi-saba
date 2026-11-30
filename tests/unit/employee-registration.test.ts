import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { employeeIdentityQuery } from "@/lib/hr/employee-identity-query";
import { lockEmployeeIdentityKeys } from "@/lib/hr/identity-lock";

test("employee identity locks execute without deserializing void results", async () => {
  const queries: Prisma.Sql[] = [];
  const tx = {
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      queries.push(Prisma.sql(strings, ...values));
      return 1;
    },
    $queryRaw: async () => {
      throw new Error("Advisory lock results must not be queried");
    },
  } as unknown as Prisma.TransactionClient;

  await lockEmployeeIdentityKeys(tx, ["employee:z", "employee:a", "employee:z"]);

  assert.equal(queries.length, 2);
  assert.match(queries[0].strings.join("?"), /pg_advisory_xact_lock/);
  assert.deepEqual(queries.map((query) => query.values), [["employee:a"], ["employee:z"]]);
});

test("duplicate employee query preserves regular expression escapes", () => {
  const query = employeeIdentityQuery({
    fullName: "qa employee",
    phone: "255700009993",
    email: null,
    nidaNumber: null,
    dateOfBirth: null,
  });
  const sql = query.strings.join("?");

  assert.ok(sql.includes("regexp_replace(e.\"phone\", '\\D', '', 'g')"));
  assert.ok(sql.includes("regexp_replace(lower(btrim(e.\"fullName\")), '\\s+', ' ', 'g')"));
  assert.deepEqual(query.values, ["qa employee", "255700009993"]);
});
