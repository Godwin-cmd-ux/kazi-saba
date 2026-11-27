INSERT INTO "Permission" ("id", "key", "module", "action", "label") VALUES
  ('perm_leave_represent', 'workflows.leave.represent', 'workflows', 'represent', 'Employee Workflows — Leave · Register for department')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE p."key" = 'workflows.leave.represent'
  AND r."key" IN (
    'super_admin', 'company_admin', 'management_officer', 'hr_officer', 'department_manager',
    'engineering_officer', 'finance_officer', 'chemical_store_officer', 'procurement_officer', 'gold_dealing_officer'
  )
ON CONFLICT DO NOTHING;
