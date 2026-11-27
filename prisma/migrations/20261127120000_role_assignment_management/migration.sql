-- Establish the seven assignable role profiles used by User Management.
-- Existing users and their assignments are preserved; the legacy HR profile is
-- folded into Management and HR, and departmental roles keep only their module.

-- Management and HR
UPDATE "Role"
SET "name" = 'Management and HR',
    "nameSw" = 'Utawala na Rasilimali Watu',
    "description" = 'Employee lifecycle, casual workers, contracts, daily performance and leave administration.'
WHERE "key" = 'management_officer';

DELETE FROM "RolePermission" rp
USING "Role" r, "Permission" p
WHERE rp."roleId" = r."id"
  AND rp."permissionId" = p."id"
  AND r."key" = 'management_officer'
  AND p."key" <> 'dashboard.view'
  AND p."key" NOT LIKE 'management.%';

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p
  ON p."key" = 'dashboard.view' OR p."key" LIKE 'management.%'
WHERE r."key" = 'management_officer'
ON CONFLICT DO NOTHING;

-- Departmental roles may only reach their own module.
DELETE FROM "RolePermission" rp
USING "Role" r, "Permission" p
WHERE rp."roleId" = r."id"
  AND rp."permissionId" = p."id"
  AND (
    (r."key" = 'engineering_officer'
      AND p."key" <> 'dashboard.view'
      AND p."key" NOT LIKE 'engineering.%')
    OR (r."key" = 'finance_officer'
      AND p."key" <> 'dashboard.view'
      AND p."key" NOT LIKE 'finance.%')
    OR (r."key" = 'chemical_store_officer'
      AND p."key" <> 'dashboard.view'
      AND p."key" NOT LIKE 'chemical.%')
    OR (r."key" = 'procurement_officer'
      AND p."key" <> 'dashboard.view'
      AND p."key" NOT LIKE 'procurement.%')
    OR (r."key" = 'gold_dealing_officer'
      AND p."key" <> 'dashboard.view'
      AND p."key" NOT LIKE 'gold.%')
  );

-- Preserve existing HR users by moving them to the Management and HR profile.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Role" WHERE "key" = 'management_officer') THEN
    RAISE EXCEPTION 'management_officer role must exist before migrating HR users';
  END IF;
END $$;

INSERT INTO "UserRole" ("userId", "roleId")
SELECT ur."userId", mgr."id"
FROM "UserRole" ur
JOIN "Role" hr ON hr."id" = ur."roleId" AND hr."key" = 'hr_officer'
CROSS JOIN "Role" mgr
WHERE mgr."key" = 'management_officer'
ON CONFLICT ("userId", "roleId") DO NOTHING;

DELETE FROM "UserRole" ur
USING "Role" hr
WHERE ur."roleId" = hr."id" AND hr."key" = 'hr_officer';

-- The previous picker allowed invalid combinations. Normalize them without
-- removing the user or the unrestricted Super Administrator assignment.
DELETE FROM "UserRole" ur
USING "Role" own, "Role" super_admin
WHERE ur."userId" IN (
  SELECT member."userId"
  FROM "UserRole" member
  JOIN "Role" super_admin ON super_admin."id" = member."roleId" AND super_admin."key" = 'super_admin'
)
AND ur."roleId" = own."id"
AND own."key" <> 'super_admin';
