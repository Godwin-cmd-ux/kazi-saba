-- Reuse an existing unlinked employee when the login email identifies the same
-- person. Employee department and position become the account's source of truth.
UPDATE "User" u
SET "employeeId" = e."id",
    "departmentId" = e."departmentId",
    "positionId" = e."positionId",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Employee" e
WHERE u."employeeId" IS NULL
  AND e."email" IS NOT NULL
  AND lower(e."email") = lower(u."email")
  AND NOT EXISTS (
    SELECT 1 FROM "User" linked WHERE linked."employeeId" = e."id"
  )
  AND e."id" = (
    SELECT candidate."id"
    FROM "Employee" candidate
    WHERE candidate."email" IS NOT NULL
      AND lower(candidate."email") = lower(u."email")
      AND NOT EXISTS (
        SELECT 1 FROM "User" linked WHERE linked."employeeId" = candidate."id"
      )
    ORDER BY candidate."createdAt", candidate."id"
    LIMIT 1
  );

-- Legacy accounts predate employee registration. Create their missing employee
-- record without inventing a phone number or employee number, then link it.
INSERT INTO "Employee" (
  "id",
  "fullName",
  "phone",
  "email",
  "departmentId",
  "positionId",
  "status",
  "hiredAt",
  "notes",
  "createdAt",
  "updatedAt"
)
SELECT
  'legacy_' || substr(md5(u."id"), 1, 24),
  u."fullName",
  COALESCE(u."phone", ''),
  u."email",
  u."departmentId",
  u."positionId",
  'ACTIVE',
  u."createdAt"::date,
  'Employee record backfilled from an existing system account.',
  u."createdAt",
  CURRENT_TIMESTAMP
FROM "User" u
WHERE u."employeeId" IS NULL
  AND u."departmentId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "Employee" e
    WHERE e."email" IS NOT NULL
      AND lower(e."email") = lower(u."email")
      AND NOT EXISTS (
        SELECT 1 FROM "User" linked WHERE linked."employeeId" = e."id"
      )
  )
ON CONFLICT ("id") DO NOTHING;

UPDATE "User" u
SET "employeeId" = e."id",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Employee" e
WHERE u."employeeId" IS NULL
  AND e."id" = 'legacy_' || substr(md5(u."id"), 1, 24);
