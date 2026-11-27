-- Employee department classification used by HR-assisted workflows.
INSERT INTO "Department" ("id", "code", "name", "nameSw", "description", "sortOrder", "createdAt", "updatedAt")
VALUES (
  'dept_other',
  'OTHER',
  'Other',
  'Nyingine',
  'Employees whose responsibilities fall outside the six operational departments.',
  7,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;

UPDATE "Department"
SET "name" = CASE "code"
      WHEN 'MGMT' THEN 'Management and HR'
      WHEN 'CHEM' THEN 'Chemical Store'
      WHEN 'PMU' THEN 'Procurement'
      WHEN 'GOLD' THEN 'Gold Dealing'
      ELSE "name"
    END,
    "nameSw" = CASE "code"
      WHEN 'MGMT' THEN 'Utawala na Rasilimali Watu'
      WHEN 'CHEM' THEN 'Hifadhi ya Kemikali'
      WHEN 'PMU' THEN 'Ununuzi'
      WHEN 'GOLD' THEN 'Biashara ya Dhahabu'
      ELSE "nameSw"
    END
WHERE "code" IN ('MGMT', 'CHEM', 'PMU', 'GOLD');

-- A login account may reference one existing employee. Legacy accounts remain
-- valid without a link; new accounts created in User Management require one.
ALTER TABLE "User" ADD COLUMN "employeeId" TEXT;
CREATE UNIQUE INDEX "User_employeeId_key" ON "User"("employeeId");
ALTER TABLE "User"
ADD CONSTRAINT "User_employeeId_fkey"
FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve the employee's department on each leave request as a historical
-- snapshot, while the employee register remains the source of truth.
ALTER TABLE "LeaveRequest" ADD COLUMN "departmentId" TEXT;
UPDATE "LeaveRequest" lr
SET "departmentId" = e."departmentId"
FROM "Employee" e
WHERE e."id" = lr."employeeId";
ALTER TABLE "LeaveRequest" ALTER COLUMN "departmentId" SET NOT NULL;
ALTER TABLE "LeaveRequest"
ADD CONSTRAINT "LeaveRequest_departmentId_fkey"
FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD COLUMN "submittedAt" TIMESTAMP(3);
UPDATE "LeaveRequest" SET "submittedAt" = "createdAt" WHERE "submittedAt" IS NULL;
CREATE INDEX "LeaveRequest_departmentId_status_idx" ON "LeaveRequest"("departmentId", "status");

-- Historical department-level performance records cannot safely be attributed
-- to an employee, so employeeId stays nullable for those preserved records.
ALTER TABLE "DailyPerformanceReport" ADD COLUMN "employeeId" TEXT;
ALTER TABLE "DailyPerformanceReport"
ADD CONSTRAINT "DailyPerformanceReport_employeeId_fkey"
FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "DailyPerformanceReport_employeeId_reportDate_idx" ON "DailyPerformanceReport"("employeeId", "reportDate");

CREATE TYPE "PerformanceReviewAction" AS ENUM (
  'SUBMITTED',
  'REVIEWED',
  'RETURNED',
  'RESUBMITTED',
  'APPROVED'
);

CREATE TABLE "PerformanceReviewEvent" (
  "id" TEXT NOT NULL,
  "reportId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" "PerformanceReviewAction" NOT NULL,
  "fromStatus" "PerformanceStatus" NOT NULL,
  "toStatus" "PerformanceStatus" NOT NULL,
  "comment" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PerformanceReviewEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PerformanceReviewEvent_reportId_fkey"
    FOREIGN KEY ("reportId") REFERENCES "DailyPerformanceReport"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PerformanceReviewEvent_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PerformanceReviewEvent_reportId_createdAt_idx" ON "PerformanceReviewEvent"("reportId", "createdAt");
CREATE INDEX "PerformanceReviewEvent_actorId_idx" ON "PerformanceReviewEvent"("actorId");

INSERT INTO "Permission" ("id", "key", "module", "action", "label") VALUES
  ('perm_workflows_leave_view', 'workflows.leave.view', 'workflows', 'view', 'My leave — View'),
  ('perm_workflows_leave_create', 'workflows.leave.create', 'workflows', 'create', 'My leave — Submit'),
  ('perm_workflows_performance_view', 'workflows.performance.view', 'workflows', 'view', 'My daily performance — View'),
  ('perm_workflows_performance_submit', 'workflows.performance.submit', 'workflows', 'submit', 'My daily performance — Submit')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE r."key" IN (
  'super_admin',
  'management_officer',
  'engineering_officer',
  'finance_officer',
  'chemical_store_officer',
  'procurement_officer',
  'gold_dealing_officer',
  'hr_officer',
  'department_manager'
)
AND p."key" IN (
  'workflows.leave.view',
  'workflows.leave.create',
  'workflows.performance.view',
  'workflows.performance.submit'
)
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
