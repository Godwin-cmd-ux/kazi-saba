-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INVITED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('EN', 'SW');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "EmploymentCategory" AS ENUM ('PERMANENT', 'FIXED_TERM', 'PROBATION');

-- CreateEnum
CREATE TYPE "EmployeeEventType" AS ENUM ('JOINED', 'TRANSFERRED', 'PROMOTED', 'CONTRACT_STARTED', 'CONTRACT_RENEWED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('ACTIVE', 'RENEWED', 'TERMINATED');

-- CreateEnum
CREATE TYPE "ExternalContractCategory" AS ENUM ('SUPPLIER', 'CONTRACTOR', 'SERVICE_PROVIDER', 'CONSULTANT', 'PARTNER', 'OTHER');

-- CreateEnum
CREATE TYPE "ExternalContractStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'TERMINATED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FinanceClearanceStatus" AS ENUM ('PENDING', 'CLEARED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CompanyTaxType" AS ENUM ('CIT', 'VAT', 'WHT', 'SDL', 'OTHER');

-- CreateEnum
CREATE TYPE "CompanyTaxStatus" AS ENUM ('DRAFT', 'ESTIMATED', 'ASSESSED', 'PAID');

-- CreateEnum
CREATE TYPE "CasualWorkerStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "PerformanceStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'REVIEWED', 'APPROVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "PerformanceReviewAction" AS ENUM ('SUBMITTED', 'REVIEWED', 'RETURNED', 'RESUBMITTED', 'APPROVED');

-- CreateEnum
CREATE TYPE "LeaveType" AS ENUM ('ANNUAL', 'SICK', 'MATERNITY', 'PATERNITY', 'COMPASSIONATE', 'UNPAID');

-- CreateEnum
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MachineCategory" AS ENUM ('ELUTION_PLANT', 'CRUSHER', 'MILL', 'CONCENTRATOR', 'GENERATOR', 'VEHICLE', 'OTHER');

-- CreateEnum
CREATE TYPE "MachineStatus" AS ENUM ('OPERATIONAL', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED');

-- CreateEnum
CREATE TYPE "ElutionStatus" AS ENUM ('ESTIMATED', 'VERIFIED');

-- CreateEnum
CREATE TYPE "ShiftType" AS ENUM ('DAY', 'NIGHT');

-- CreateEnum
CREATE TYPE "SafetyInspectionType" AS ENUM ('ROUTINE', 'HAZARD', 'INCIDENT');

-- CreateEnum
CREATE TYPE "SafetyRiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SafetyInspectionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');

-- CreateEnum
CREATE TYPE "MaintenancePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('REQUESTED', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChemicalUnit" AS ENUM ('KG', 'G', 'L', 'ML', 'UNIT');

-- CreateEnum
CREATE TYPE "ChemicalReceiptStatus" AS ENUM ('PENDING', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChemicalIssueStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChemicalSaleStatus" AS ENUM ('SUBMITTED', 'POSTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChemicalAdjustmentType" AS ENUM ('POSITIVE', 'NEGATIVE');

-- CreateEnum
CREATE TYPE "ChemicalAdjustmentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChemicalMovementType" AS ENUM ('RECEIPT', 'ISSUE', 'SALE', 'ADJUSTMENT_POSITIVE', 'ADJUSTMENT_NEGATIVE');

-- CreateEnum
CREATE TYPE "FinanceSaleStatus" AS ENUM ('SUBMITTED', 'POSTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "FinanceTaxTreatment" AS ENUM ('STANDARD', 'ZERO_RATED', 'EXEMPT', 'UNSPECIFIED');

-- CreateEnum
CREATE TYPE "FinancePaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'MOBILE_MONEY', 'CHEQUE');

-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'PAID', 'REJECTED');

-- CreateEnum
CREATE TYPE "DebtorType" AS ENUM ('MINER', 'CUSTOMER', 'SUPPLIER', 'OTHER');

-- CreateEnum
CREATE TYPE "DebtTransactionType" AS ENUM ('ADVANCE', 'CHARGE', 'REPAYMENT', 'CREDIT');

-- CreateEnum
CREATE TYPE "DebtTransactionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SalaryAdvanceStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'PAID', 'CLOSED');

-- CreateEnum
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'POSTED');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('INFLOW', 'OUTFLOW');

-- CreateEnum
CREATE TYPE "LedgerCategory" AS ENUM ('SALES', 'COLLECTION', 'EXPENSE', 'MINER_ADVANCE', 'MINER_REPAYMENT', 'SALARY_ADVANCE', 'PAYROLL', 'PROCUREMENT', 'GOLD_PURCHASE', 'GOLD_SALE', 'OTHER');

-- CreateEnum
CREATE TYPE "SalePaymentStatus" AS ENUM ('PENDING', 'POSTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RequisitionStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RfqStatus" AS ENUM ('OPEN', 'AWARDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('RECEIVED', 'SELECTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GoodsReceiptStatus" AS ENUM ('PENDING', 'POSTED');

-- CreateEnum
CREATE TYPE "SupplierInvoiceStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "GoldSellerType" AS ENUM ('INDIVIDUAL', 'COMPANY');

-- CreateEnum
CREATE TYPE "GoldIdType" AS ENUM ('NIDA', 'PASSPORT', 'DRIVER_LICENCE', 'TIN', 'LICENCE');

-- CreateEnum
CREATE TYPE "GoldKycRisk" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "GoldKycStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GoldPurchaseStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'RECEIVED');

-- CreateEnum
CREATE TYPE "GoldSaleStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GoldTransferStatus" AS ENUM ('IN_TRANSIT', 'RECEIVED');

-- CreateEnum
CREATE TYPE "GoldMovementType" AS ENUM ('RECEIPT', 'SALE', 'TRANSFER_OUT', 'TRANSFER_IN');

-- CreateEnum
CREATE TYPE "GoldLotStatus" AS ENUM ('AVAILABLE', 'DEPLETED');

-- CreateEnum
CREATE TYPE "BackupKind" AS ENUM ('AUTOMATIC', 'INDUCED');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameSw" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Position" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "titleSw" TEXT,
    "departmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Position_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "employeeNumber" TEXT,
    "employeeId" TEXT,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "locale" "Locale" NOT NULL DEFAULT 'EN',
    "departmentId" TEXT,
    "positionId" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "emailVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameSw" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permission" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "description" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "dateOfBirth" DATE,
    "nidaNumber" TEXT,
    "fromField" TEXT,
    "relativeName" TEXT,
    "relativePhone" TEXT,
    "departmentId" TEXT NOT NULL,
    "positionId" TEXT,
    "supervisorId" TEXT,
    "category" "EmploymentCategory" NOT NULL DEFAULT 'PERMANENT',
    "salaryGrade" TEXT,
    "basicSalaryTzs" DECIMAL(20,2),
    "bankName" TEXT,
    "bankAccount" TEXT,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "hiredAt" DATE NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "archiveReason" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmploymentContract" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "employeeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "status" "ContractStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmploymentContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalContract" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "externalParty" TEXT NOT NULL,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "category" "ExternalContractCategory" NOT NULL,
    "contractType" TEXT,
    "description" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "valueTzs" DECIMAL(20,2),
    "terms" TEXT,
    "status" "ExternalContractStatus" NOT NULL DEFAULT 'DRAFT',
    "archivedAt" TIMESTAMP(3),
    "archiveReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalContractEvent" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalContractEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmploymentEvent" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "type" "EmployeeEventType" NOT NULL,
    "summary" TEXT NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmploymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CasualWorker" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "fromField" TEXT,
    "relativeContacts" TEXT,
    "departmentId" TEXT NOT NULL,
    "dailyRate" DECIMAL(12,2) NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "status" "CasualWorkerStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CasualWorker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CasualAssignment" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "workerId" TEXT NOT NULL,
    "workDate" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "days" DECIMAL(4,1) NOT NULL DEFAULT 1,
    "departmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CasualAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyPerformanceReport" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "employeeId" TEXT,
    "departmentId" TEXT NOT NULL,
    "reportDate" DATE NOT NULL,
    "workCompleted" TEXT NOT NULL,
    "activities" TEXT,
    "achievements" TEXT,
    "challenges" TEXT,
    "status" "PerformanceStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "managementComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyPerformanceReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "employeeId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "type" "LeaveType" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "reason" TEXT,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceReviewEvent" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" "PerformanceReviewAction" NOT NULL,
    "fromStatus" "PerformanceStatus" NOT NULL,
    "toStatus" "PerformanceStatus" NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerformanceReviewEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HrDocument" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "title" TEXT,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "employeeId" TEXT,
    "contractId" TEXT,
    "externalContractId" TEXT,
    "workerId" TEXT,
    "performanceReportId" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HrDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Machine" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "MachineCategory" NOT NULL,
    "location" TEXT,
    "status" "MachineStatus" NOT NULL DEFAULT 'OPERATIONAL',
    "commissionedAt" DATE,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElutionJob" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "jobDate" DATE NOT NULL,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "totalHours" DECIMAL(10,2),
    "responsibleEmployeeId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerContact" TEXT,
    "machineId" TEXT NOT NULL,
    "estimatedProduct" DECIMAL(12,3) NOT NULL,
    "actualVerifiedOutput" DECIMAL(12,3),
    "status" "ElutionStatus" NOT NULL DEFAULT 'ESTIMATED',
    "verificationNote" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ElutionJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionReport" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "reportDate" DATE NOT NULL,
    "shift" "ShiftType" NOT NULL,
    "machineId" TEXT,
    "tonsMilled" DECIMAL(10,2) NOT NULL,
    "headGrade" DECIMAL(8,2) NOT NULL,
    "recoveryPct" DECIMAL(5,1) NOT NULL,
    "goldProduced" DECIMAL(12,3) NOT NULL,
    "tailingsGrade" DECIMAL(8,2),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductionReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafetyInspection" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "inspectionDate" DATE NOT NULL,
    "machineId" TEXT,
    "area" TEXT NOT NULL,
    "inspectionType" "SafetyInspectionType" NOT NULL DEFAULT 'ROUTINE',
    "riskLevel" "SafetyRiskLevel" NOT NULL DEFAULT 'LOW',
    "findings" TEXT NOT NULL,
    "correctiveAction" TEXT,
    "status" "SafetyInspectionStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SafetyInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceWorkOrder" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "machineId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" "MaintenancePriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "resolution" TEXT,
    "costTzs" DECIMAL(14,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaintenanceWorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Chemical" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "casNumber" TEXT,
    "hazardClass" TEXT,
    "baseUnit" "ChemicalUnit" NOT NULL DEFAULT 'KG',
    "reorderLevel" DECIMAL(20,6),
    "gclaRegistration" TEXT,
    "gclaPermitExpiry" DATE,
    "sdsVersion" TEXT,
    "defaultLocationId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Chemical_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalBatch" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "chemicalId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "supplierName" TEXT,
    "receivedAt" DATE NOT NULL,
    "expiryDate" DATE,
    "sdsVersion" TEXT,
    "unitCostTzs" DECIMAL(20,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalReceipt" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "receivedDate" DATE NOT NULL,
    "supplierName" TEXT NOT NULL,
    "deliveryNoteRef" TEXT,
    "status" "ChemicalReceiptStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "postedById" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChemicalReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "chemicalId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "expiryDate" DATE,
    "sdsVersion" TEXT,
    "unitCostTzs" DECIMAL(20,2),
    "batchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalIssue" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "issueDate" DATE NOT NULL,
    "requestedFor" TEXT NOT NULL,
    "purpose" TEXT,
    "status" "ChemicalIssueStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChemicalIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalIssueLine" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalIssueLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalSale" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "saleDate" DATE NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerContact" TEXT,
    "batchId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitPriceTzs" DECIMAL(20,2) NOT NULL,
    "status" "ChemicalSaleStatus" NOT NULL DEFAULT 'SUBMITTED',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalAdjustment" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "adjustmentDate" DATE NOT NULL,
    "batchId" TEXT NOT NULL,
    "type" "ChemicalAdjustmentType" NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ChemicalAdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChemicalAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalMovement" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "type" "ChemicalMovementType" NOT NULL,
    "chemicalId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "balanceAfter" DECIMAL(20,6) NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "tin" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSale" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT,
    "saleDate" DATE NOT NULL,
    "status" "FinanceSaleStatus" NOT NULL DEFAULT 'SUBMITTED',
    "taxTreatment" "FinanceTaxTreatment" NOT NULL DEFAULT 'STANDARD',
    "taxRate" DECIMAL(9,6) NOT NULL DEFAULT 0.18,
    "subtotal" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "discountTotal" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "paidAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSaleLine" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPrice" DECIMAL(20,6) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(20,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceSaleLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalePayment" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "saleId" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "paidAt" DATE NOT NULL,
    "method" "FinancePaymentMethod" NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "status" "SalePaymentStatus" NOT NULL DEFAULT 'POSTED',
    "idempotencyKey" TEXT,
    "receivedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "expenseDate" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "departmentId" TEXT,
    "payee" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "supportingRef" TEXT,
    "status" "ExpenseStatus" NOT NULL DEFAULT 'SUBMITTED',
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidById" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentMethod" "FinancePaymentMethod",
    "paymentReference" TEXT,
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtorAccount" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "type" "DebtorType" NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DebtorAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtTransaction" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "accountId" TEXT NOT NULL,
    "type" "DebtTransactionType" NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "transactionDate" DATE NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "status" "DebtTransactionStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryAdvance" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "employeeId" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "recoveryMonths" INTEGER NOT NULL DEFAULT 1,
    "purpose" TEXT,
    "requestDate" DATE NOT NULL,
    "status" "SalaryAdvanceStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "paidById" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryAdvance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryAdvanceRecovery" (
    "id" TEXT NOT NULL,
    "advanceId" TEXT NOT NULL,
    "payrollItemId" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalaryAdvanceRecovery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollRun" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "postedById" TEXT,
    "postedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "basicSalary" DECIMAL(20,2) NOT NULL,
    "taxableAllowances" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "nonTaxableAllowances" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "overtime" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "bonus" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "otherEarnings" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "grossSalary" DECIMAL(20,2) NOT NULL,
    "paye" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "nssfEmployee" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "nssfEmployer" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "advanceRecovery" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "otherDeductions" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "netSalary" DECIMAL(20,2) NOT NULL,
    "employerCost" DECIMAL(20,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollTaxBand" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "lowerBound" DECIMAL(20,2) NOT NULL,
    "upperBound" DECIMAL(20,2),
    "fixedAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "rate" DECIMAL(9,6) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollTaxBand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" DECIMAL(9,6) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyTaxProfile" (
    "id" TEXT NOT NULL DEFAULT 'company',
    "legalName" TEXT,
    "tin" TEXT,
    "jurisdiction" TEXT NOT NULL DEFAULT 'TANZANIA_MAINLAND',
    "taxYearStartMonth" INTEGER,
    "configuration" JSONB NOT NULL DEFAULT '{}',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyTaxProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyTaxRule" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "taxType" "CompanyTaxType" NOT NULL,
    "label" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "rate" DECIMAL(9,6) NOT NULL,
    "threshold" DECIMAL(20,2),
    "configuration" JSONB NOT NULL DEFAULT '{}',
    "sourceTitle" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyTaxRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyTaxCalculation" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "taxType" "CompanyTaxType" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "status" "CompanyTaxStatus" NOT NULL DEFAULT 'DRAFT',
    "baseAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "adjustments" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "taxableAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "rate" DECIMAL(9,6) NOT NULL,
    "estimatedAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "assessedAmount" DECIMAL(20,2),
    "paidAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "paidAt" TIMESTAMP(3),
    "ruleId" TEXT,
    "ruleSnapshot" JSONB NOT NULL,
    "inputs" JSONB NOT NULL,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyTaxCalculation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceClearance" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "departmentCode" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "status" "FinanceClearanceStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceClearance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceClearanceEvent" (
    "id" TEXT NOT NULL,
    "clearanceId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceClearanceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceLedgerEntry" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "entryDate" DATE NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "category" "LedgerCategory" NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "description" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "tin" TEXT,
    "address" TEXT,
    "category" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Requisition" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "requestDate" DATE NOT NULL,
    "neededBy" DATE,
    "departmentId" TEXT,
    "purpose" TEXT NOT NULL,
    "justification" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "status" "RequisitionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "estimatedTotal" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Requisition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequisitionLine" (
    "id" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit" TEXT,
    "estimatedUnitPrice" DECIMAL(20,6) NOT NULL,
    "lineTotal" DECIMAL(20,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequisitionLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rfq" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "issuedAt" DATE NOT NULL,
    "deadline" DATE,
    "status" "RfqStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rfq_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "rfqId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "receivedAt" DATE NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,
    "status" "QuotationStatus" NOT NULL DEFAULT 'RECEIVED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationLine" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPrice" DECIMAL(20,6) NOT NULL,
    "lineTotal" DECIMAL(20,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "quotationId" TEXT NOT NULL,
    "rfqId" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "orderDate" DATE NOT NULL,
    "expectedDate" DATE,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'SUBMITTED',
    "subtotal" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderLine" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPrice" DECIMAL(20,6) NOT NULL,
    "lineTotal" DECIMAL(20,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "poId" TEXT NOT NULL,
    "receivedAt" DATE NOT NULL,
    "deliveryNoteRef" TEXT,
    "status" "GoodsReceiptStatus" NOT NULL DEFAULT 'PENDING',
    "inspectionNote" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "inspectedById" TEXT,
    "inspectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "poLineId" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoodsReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierInvoice" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "poId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "status" "SupplierInvoiceStatus" NOT NULL DEFAULT 'SUBMITTED',
    "notes" TEXT,
    "submittedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "paidById" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentMethod" "FinancePaymentMethod",
    "paymentReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SellerKyc" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "legalName" TEXT NOT NULL,
    "sellerType" "GoldSellerType" NOT NULL DEFAULT 'INDIVIDUAL',
    "idType" "GoldIdType" NOT NULL,
    "idNumber" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT NOT NULL,
    "beneficialOwner" TEXT,
    "licenceRef" TEXT,
    "sourceNotes" TEXT,
    "riskRating" "GoldKycRisk" NOT NULL DEFAULT 'MEDIUM',
    "pepStatus" BOOLEAN NOT NULL DEFAULT false,
    "sanctionsChecked" BOOLEAN NOT NULL DEFAULT false,
    "status" "GoldKycStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerKyc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldPurchase" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "kycId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "unitPriceTzs" DECIMAL(20,2) NOT NULL,
    "grossValue" DECIMAL(20,2) NOT NULL,
    "deductions" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "netPayable" DECIMAL(20,2) NOT NULL,
    "paymentMethod" "FinancePaymentMethod" NOT NULL,
    "paymentReference" TEXT,
    "status" "GoldPurchaseStatus" NOT NULL DEFAULT 'SUBMITTED',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "custodyLocationId" TEXT,
    "receivedById" TEXT,
    "receivedAt" TIMESTAMP(3),
    "custodyNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoldPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldLot" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "receivedAt" DATE NOT NULL,
    "status" "GoldLotStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoldLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldSale" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "saleDate" DATE NOT NULL,
    "buyerName" TEXT NOT NULL,
    "buyerContact" TEXT,
    "locationId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "unitPriceTzs" DECIMAL(20,2) NOT NULL,
    "totalTzs" DECIMAL(20,2) NOT NULL,
    "paymentMethod" "FinancePaymentMethod" NOT NULL,
    "paymentReference" TEXT,
    "status" "GoldSaleStatus" NOT NULL DEFAULT 'SUBMITTED',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoldSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldTransfer" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "transferDate" DATE NOT NULL,
    "fromLocationId" TEXT NOT NULL,
    "toLocationId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "status" "GoldTransferStatus" NOT NULL DEFAULT 'IN_TRANSIT',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "receivedById" TEXT,
    "receivedAt" TIMESTAMP(3),
    "receiveNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoldTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BackupRecord" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "kind" "BackupKind" NOT NULL,
    "status" "BackupStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "schemaPath" TEXT,
    "seedPath" TEXT,
    "schemaUrl" TEXT,
    "seedUrl" TEXT,
    "schemaBytes" INTEGER,
    "seedBytes" INTEGER,
    "storage" TEXT NOT NULL DEFAULT 'LOCAL',
    "cloudError" TEXT,
    "error" TEXT,
    "triggeredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackupRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "GoldMovement" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "movedAt" DATE NOT NULL,
    "type" "GoldMovementType" NOT NULL,
    "locationId" TEXT NOT NULL,
    "lotId" TEXT,
    "purchaseId" TEXT,
    "saleId" TEXT,
    "transferId" TEXT,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoldMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Department_code_key" ON "Department"("code");

-- CreateIndex
CREATE INDEX "Position_departmentId_idx" ON "Position"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Location_code_key" ON "Location"("code");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeNumber_key" ON "User"("employeeNumber");

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeId_key" ON "User"("employeeId");

-- CreateIndex
CREATE INDEX "User_departmentId_idx" ON "User"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Role_key_key" ON "Role"("key");

-- CreateIndex
CREATE UNIQUE INDEX "Permission_key_key" ON "Permission"("key");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_module_createdAt_idx" ON "AuditLog"("module", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_seq_key" ON "Employee"("seq");

-- CreateIndex
CREATE INDEX "Employee_departmentId_idx" ON "Employee"("departmentId");

-- CreateIndex
CREATE INDEX "Employee_status_idx" ON "Employee"("status");

-- CreateIndex
CREATE INDEX "Employee_fullName_idx" ON "Employee"("fullName");

-- CreateIndex
CREATE UNIQUE INDEX "EmploymentContract_seq_key" ON "EmploymentContract"("seq");

-- CreateIndex
CREATE INDEX "EmploymentContract_employeeId_version_idx" ON "EmploymentContract"("employeeId", "version");

-- CreateIndex
CREATE INDEX "EmploymentContract_employeeId_idx" ON "EmploymentContract"("employeeId");

-- CreateIndex
CREATE INDEX "EmploymentContract_endDate_idx" ON "EmploymentContract"("endDate");

-- CreateIndex
CREATE INDEX "EmploymentContract_status_idx" ON "EmploymentContract"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalContract_seq_key" ON "ExternalContract"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalContract_reference_key" ON "ExternalContract"("reference");

-- CreateIndex
CREATE INDEX "ExternalContract_status_endDate_idx" ON "ExternalContract"("status", "endDate");

-- CreateIndex
CREATE INDEX "ExternalContract_externalParty_idx" ON "ExternalContract"("externalParty");

-- CreateIndex
CREATE INDEX "ExternalContractEvent_contractId_createdAt_idx" ON "ExternalContractEvent"("contractId", "createdAt");

-- CreateIndex
CREATE INDEX "EmploymentEvent_employeeId_effectiveDate_idx" ON "EmploymentEvent"("employeeId", "effectiveDate");

-- CreateIndex
CREATE UNIQUE INDEX "CasualWorker_seq_key" ON "CasualWorker"("seq");

-- CreateIndex
CREATE INDEX "CasualWorker_departmentId_idx" ON "CasualWorker"("departmentId");

-- CreateIndex
CREATE INDEX "CasualWorker_status_idx" ON "CasualWorker"("status");

-- CreateIndex
CREATE INDEX "CasualWorker_fullName_idx" ON "CasualWorker"("fullName");

-- CreateIndex
CREATE UNIQUE INDEX "CasualAssignment_seq_key" ON "CasualAssignment"("seq");

-- CreateIndex
CREATE INDEX "CasualAssignment_workerId_workDate_idx" ON "CasualAssignment"("workerId", "workDate");

-- CreateIndex
CREATE UNIQUE INDEX "DailyPerformanceReport_seq_key" ON "DailyPerformanceReport"("seq");

-- CreateIndex
CREATE INDEX "DailyPerformanceReport_employeeId_reportDate_idx" ON "DailyPerformanceReport"("employeeId", "reportDate");

-- CreateIndex
CREATE INDEX "DailyPerformanceReport_departmentId_reportDate_idx" ON "DailyPerformanceReport"("departmentId", "reportDate");

-- CreateIndex
CREATE INDEX "DailyPerformanceReport_reportDate_idx" ON "DailyPerformanceReport"("reportDate");

-- CreateIndex
CREATE INDEX "DailyPerformanceReport_status_idx" ON "DailyPerformanceReport"("status");

-- CreateIndex
CREATE UNIQUE INDEX "LeaveRequest_seq_key" ON "LeaveRequest"("seq");

-- CreateIndex
CREATE INDEX "LeaveRequest_employeeId_idx" ON "LeaveRequest"("employeeId");

-- CreateIndex
CREATE INDEX "LeaveRequest_departmentId_status_idx" ON "LeaveRequest"("departmentId", "status");

-- CreateIndex
CREATE INDEX "LeaveRequest_status_idx" ON "LeaveRequest"("status");

-- CreateIndex
CREATE INDEX "LeaveRequest_startDate_idx" ON "LeaveRequest"("startDate");

-- CreateIndex
CREATE INDEX "PerformanceReviewEvent_reportId_createdAt_idx" ON "PerformanceReviewEvent"("reportId", "createdAt");

-- CreateIndex
CREATE INDEX "PerformanceReviewEvent_actorId_idx" ON "PerformanceReviewEvent"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "HrDocument_seq_key" ON "HrDocument"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "HrDocument_storageKey_key" ON "HrDocument"("storageKey");

-- CreateIndex
CREATE INDEX "HrDocument_employeeId_idx" ON "HrDocument"("employeeId");

-- CreateIndex
CREATE INDEX "HrDocument_contractId_idx" ON "HrDocument"("contractId");

-- CreateIndex
CREATE INDEX "HrDocument_externalContractId_idx" ON "HrDocument"("externalContractId");

-- CreateIndex
CREATE INDEX "HrDocument_workerId_idx" ON "HrDocument"("workerId");

-- CreateIndex
CREATE INDEX "HrDocument_performanceReportId_idx" ON "HrDocument"("performanceReportId");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_seq_key" ON "Machine"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_code_key" ON "Machine"("code");

-- CreateIndex
CREATE INDEX "Machine_status_idx" ON "Machine"("status");

-- CreateIndex
CREATE INDEX "Machine_category_idx" ON "Machine"("category");

-- CreateIndex
CREATE INDEX "Machine_name_idx" ON "Machine"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ElutionJob_seq_key" ON "ElutionJob"("seq");

-- CreateIndex
CREATE INDEX "ElutionJob_jobDate_idx" ON "ElutionJob"("jobDate");

-- CreateIndex
CREATE INDEX "ElutionJob_startedAt_idx" ON "ElutionJob"("startedAt");

-- CreateIndex
CREATE INDEX "ElutionJob_responsibleEmployeeId_idx" ON "ElutionJob"("responsibleEmployeeId");

-- CreateIndex
CREATE INDEX "ElutionJob_machineId_idx" ON "ElutionJob"("machineId");

-- CreateIndex
CREATE INDEX "ElutionJob_status_idx" ON "ElutionJob"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionReport_seq_key" ON "ProductionReport"("seq");

-- CreateIndex
CREATE INDEX "ProductionReport_reportDate_idx" ON "ProductionReport"("reportDate");

-- CreateIndex
CREATE INDEX "ProductionReport_machineId_idx" ON "ProductionReport"("machineId");

-- CreateIndex
CREATE UNIQUE INDEX "SafetyInspection_seq_key" ON "SafetyInspection"("seq");

-- CreateIndex
CREATE INDEX "SafetyInspection_inspectionDate_idx" ON "SafetyInspection"("inspectionDate");

-- CreateIndex
CREATE INDEX "SafetyInspection_status_idx" ON "SafetyInspection"("status");

-- CreateIndex
CREATE INDEX "SafetyInspection_machineId_idx" ON "SafetyInspection"("machineId");

-- CreateIndex
CREATE UNIQUE INDEX "MaintenanceWorkOrder_seq_key" ON "MaintenanceWorkOrder"("seq");

-- CreateIndex
CREATE INDEX "MaintenanceWorkOrder_machineId_idx" ON "MaintenanceWorkOrder"("machineId");

-- CreateIndex
CREATE INDEX "MaintenanceWorkOrder_status_idx" ON "MaintenanceWorkOrder"("status");

-- CreateIndex
CREATE INDEX "MaintenanceWorkOrder_priority_idx" ON "MaintenanceWorkOrder"("priority");

-- CreateIndex
CREATE UNIQUE INDEX "Chemical_seq_key" ON "Chemical"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "Chemical_code_key" ON "Chemical"("code");

-- CreateIndex
CREATE INDEX "Chemical_name_idx" ON "Chemical"("name");

-- CreateIndex
CREATE INDEX "Chemical_isActive_idx" ON "Chemical"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalBatch_seq_key" ON "ChemicalBatch"("seq");

-- CreateIndex
CREATE INDEX "ChemicalBatch_locationId_idx" ON "ChemicalBatch"("locationId");

-- CreateIndex
CREATE INDEX "ChemicalBatch_expiryDate_idx" ON "ChemicalBatch"("expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalBatch_chemicalId_batchNumber_key" ON "ChemicalBatch"("chemicalId", "batchNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalReceipt_seq_key" ON "ChemicalReceipt"("seq");

-- CreateIndex
CREATE INDEX "ChemicalReceipt_status_idx" ON "ChemicalReceipt"("status");

-- CreateIndex
CREATE INDEX "ChemicalReceipt_receivedDate_idx" ON "ChemicalReceipt"("receivedDate");

-- CreateIndex
CREATE INDEX "ChemicalReceiptLine_receiptId_idx" ON "ChemicalReceiptLine"("receiptId");

-- CreateIndex
CREATE INDEX "ChemicalReceiptLine_chemicalId_idx" ON "ChemicalReceiptLine"("chemicalId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalIssue_seq_key" ON "ChemicalIssue"("seq");

-- CreateIndex
CREATE INDEX "ChemicalIssue_status_idx" ON "ChemicalIssue"("status");

-- CreateIndex
CREATE INDEX "ChemicalIssue_issueDate_idx" ON "ChemicalIssue"("issueDate");

-- CreateIndex
CREATE INDEX "ChemicalIssueLine_issueId_idx" ON "ChemicalIssueLine"("issueId");

-- CreateIndex
CREATE INDEX "ChemicalIssueLine_batchId_idx" ON "ChemicalIssueLine"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalSale_seq_key" ON "ChemicalSale"("seq");

-- CreateIndex
CREATE INDEX "ChemicalSale_saleDate_idx" ON "ChemicalSale"("saleDate");

-- CreateIndex
CREATE INDEX "ChemicalSale_batchId_idx" ON "ChemicalSale"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalAdjustment_seq_key" ON "ChemicalAdjustment"("seq");

-- CreateIndex
CREATE INDEX "ChemicalAdjustment_status_idx" ON "ChemicalAdjustment"("status");

-- CreateIndex
CREATE INDEX "ChemicalAdjustment_batchId_idx" ON "ChemicalAdjustment"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalMovement_seq_key" ON "ChemicalMovement"("seq");

-- CreateIndex
CREATE INDEX "ChemicalMovement_chemicalId_createdAt_idx" ON "ChemicalMovement"("chemicalId", "createdAt");

-- CreateIndex
CREATE INDEX "ChemicalMovement_batchId_createdAt_idx" ON "ChemicalMovement"("batchId", "createdAt");

-- CreateIndex
CREATE INDEX "ChemicalMovement_type_idx" ON "ChemicalMovement"("type");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_seq_key" ON "Customer"("seq");

-- CreateIndex
CREATE INDEX "Customer_name_idx" ON "Customer"("name");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceSale_seq_key" ON "FinanceSale"("seq");

-- CreateIndex
CREATE INDEX "FinanceSale_status_saleDate_idx" ON "FinanceSale"("status", "saleDate");

-- CreateIndex
CREATE INDEX "FinanceSale_customerId_idx" ON "FinanceSale"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceSale_sourceType_sourceId_key" ON "FinanceSale"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "FinanceSaleLine_saleId_idx" ON "FinanceSaleLine"("saleId");

-- CreateIndex
CREATE UNIQUE INDEX "SalePayment_seq_key" ON "SalePayment"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "SalePayment_idempotencyKey_key" ON "SalePayment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "SalePayment_saleId_paidAt_idx" ON "SalePayment"("saleId", "paidAt");

-- CreateIndex
CREATE INDEX "SalePayment_status_idx" ON "SalePayment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_seq_key" ON "Expense"("seq");

-- CreateIndex
CREATE INDEX "Expense_status_expenseDate_idx" ON "Expense"("status", "expenseDate");

-- CreateIndex
CREATE INDEX "Expense_departmentId_idx" ON "Expense"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "DebtorAccount_seq_key" ON "DebtorAccount"("seq");

-- CreateIndex
CREATE INDEX "DebtorAccount_type_isActive_idx" ON "DebtorAccount"("type", "isActive");

-- CreateIndex
CREATE INDEX "DebtorAccount_name_idx" ON "DebtorAccount"("name");

-- CreateIndex
CREATE UNIQUE INDEX "DebtTransaction_seq_key" ON "DebtTransaction"("seq");

-- CreateIndex
CREATE INDEX "DebtTransaction_accountId_transactionDate_idx" ON "DebtTransaction"("accountId", "transactionDate");

-- CreateIndex
CREATE INDEX "DebtTransaction_status_idx" ON "DebtTransaction"("status");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAdvance_seq_key" ON "SalaryAdvance"("seq");

-- CreateIndex
CREATE INDEX "SalaryAdvance_employeeId_status_idx" ON "SalaryAdvance"("employeeId", "status");

-- CreateIndex
CREATE INDEX "SalaryAdvance_status_idx" ON "SalaryAdvance"("status");

-- CreateIndex
CREATE INDEX "SalaryAdvanceRecovery_payrollItemId_idx" ON "SalaryAdvanceRecovery"("payrollItemId");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAdvanceRecovery_advanceId_payrollItemId_key" ON "SalaryAdvanceRecovery"("advanceId", "payrollItemId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_seq_key" ON "PayrollRun"("seq");

-- CreateIndex
CREATE INDEX "PayrollRun_status_idx" ON "PayrollRun"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_year_month_key" ON "PayrollRun"("year", "month");

-- CreateIndex
CREATE INDEX "PayrollItem_employeeId_idx" ON "PayrollItem"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollItem_runId_employeeId_key" ON "PayrollItem"("runId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollTaxBand_effectiveFrom_sortOrder_key" ON "PayrollTaxBand"("effectiveFrom", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceSetting_key_key" ON "FinanceSetting"("key");

-- CreateIndex
CREATE INDEX "CompanyTaxRule_taxType_effectiveFrom_idx" ON "CompanyTaxRule"("taxType", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyTaxRule_key_effectiveFrom_key" ON "CompanyTaxRule"("key", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyTaxCalculation_seq_key" ON "CompanyTaxCalculation"("seq");

-- CreateIndex
CREATE INDEX "CompanyTaxCalculation_taxType_periodStart_idx" ON "CompanyTaxCalculation"("taxType", "periodStart");

-- CreateIndex
CREATE INDEX "CompanyTaxCalculation_status_idx" ON "CompanyTaxCalculation"("status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceClearance_seq_key" ON "FinanceClearance"("seq");

-- CreateIndex
CREATE INDEX "FinanceClearance_status_requestedAt_idx" ON "FinanceClearance"("status", "requestedAt");

-- CreateIndex
CREATE INDEX "FinanceClearance_departmentCode_status_idx" ON "FinanceClearance"("departmentCode", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceClearance_sourceType_sourceId_key" ON "FinanceClearance"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "FinanceClearanceEvent_clearanceId_createdAt_idx" ON "FinanceClearanceEvent"("clearanceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceLedgerEntry_seq_key" ON "FinanceLedgerEntry"("seq");

-- CreateIndex
CREATE INDEX "FinanceLedgerEntry_entryDate_direction_idx" ON "FinanceLedgerEntry"("entryDate", "direction");

-- CreateIndex
CREATE INDEX "FinanceLedgerEntry_category_idx" ON "FinanceLedgerEntry"("category");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceLedgerEntry_sourceType_sourceId_key" ON "FinanceLedgerEntry"("sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_seq_key" ON "Supplier"("seq");

-- CreateIndex
CREATE INDEX "Supplier_name_idx" ON "Supplier"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Requisition_seq_key" ON "Requisition"("seq");

-- CreateIndex
CREATE INDEX "Requisition_status_requestDate_idx" ON "Requisition"("status", "requestDate");

-- CreateIndex
CREATE INDEX "Requisition_departmentId_idx" ON "Requisition"("departmentId");

-- CreateIndex
CREATE INDEX "RequisitionLine_requisitionId_idx" ON "RequisitionLine"("requisitionId");

-- CreateIndex
CREATE UNIQUE INDEX "Rfq_seq_key" ON "Rfq"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "Rfq_requisitionId_key" ON "Rfq"("requisitionId");

-- CreateIndex
CREATE INDEX "Rfq_status_idx" ON "Rfq"("status");

-- CreateIndex
CREATE INDEX "Quotation_rfqId_idx" ON "Quotation"("rfqId");

-- CreateIndex
CREATE INDEX "Quotation_supplierId_idx" ON "Quotation"("supplierId");

-- CreateIndex
CREATE INDEX "QuotationLine_quotationId_idx" ON "QuotationLine"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_seq_key" ON "PurchaseOrder"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_quotationId_key" ON "PurchaseOrder"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_rfqId_key" ON "PurchaseOrder"("rfqId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_requisitionId_key" ON "PurchaseOrder"("requisitionId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_status_orderDate_idx" ON "PurchaseOrder"("status", "orderDate");

-- CreateIndex
CREATE INDEX "PurchaseOrder_supplierId_idx" ON "PurchaseOrder"("supplierId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_poId_idx" ON "PurchaseOrderLine"("poId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_seq_key" ON "GoodsReceipt"("seq");

-- CreateIndex
CREATE INDEX "GoodsReceipt_status_receivedAt_idx" ON "GoodsReceipt"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "GoodsReceipt_poId_idx" ON "GoodsReceipt"("poId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_receiptId_idx" ON "GoodsReceiptLine"("receiptId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_poLineId_idx" ON "GoodsReceiptLine"("poLineId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_seq_key" ON "SupplierInvoice"("seq");

-- CreateIndex
CREATE INDEX "SupplierInvoice_status_invoiceDate_idx" ON "SupplierInvoice"("status", "invoiceDate");

-- CreateIndex
CREATE INDEX "SupplierInvoice_poId_idx" ON "SupplierInvoice"("poId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_supplierId_invoiceNumber_key" ON "SupplierInvoice"("supplierId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SellerKyc_seq_key" ON "SellerKyc"("seq");

-- CreateIndex
CREATE INDEX "SellerKyc_status_idx" ON "SellerKyc"("status");

-- CreateIndex
CREATE INDEX "SellerKyc_legalName_idx" ON "SellerKyc"("legalName");

-- CreateIndex
CREATE UNIQUE INDEX "SellerKyc_idType_idNumber_key" ON "SellerKyc"("idType", "idNumber");

-- CreateIndex
CREATE UNIQUE INDEX "GoldPurchase_seq_key" ON "GoldPurchase"("seq");

-- CreateIndex
CREATE INDEX "GoldPurchase_status_purchaseDate_idx" ON "GoldPurchase"("status", "purchaseDate");

-- CreateIndex
CREATE INDEX "GoldPurchase_kycId_idx" ON "GoldPurchase"("kycId");

-- CreateIndex
CREATE INDEX "GoldPurchase_custodyLocationId_idx" ON "GoldPurchase"("custodyLocationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoldLot_seq_key" ON "GoldLot"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "GoldLot_purchaseId_key" ON "GoldLot"("purchaseId");

-- CreateIndex
CREATE INDEX "GoldLot_locationId_idx" ON "GoldLot"("locationId");

-- CreateIndex
CREATE INDEX "GoldLot_status_idx" ON "GoldLot"("status");

-- CreateIndex
CREATE UNIQUE INDEX "GoldSale_seq_key" ON "GoldSale"("seq");

-- CreateIndex
CREATE INDEX "GoldSale_status_saleDate_idx" ON "GoldSale"("status", "saleDate");

-- CreateIndex
CREATE INDEX "GoldSale_locationId_idx" ON "GoldSale"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoldTransfer_seq_key" ON "GoldTransfer"("seq");

-- CreateIndex
CREATE INDEX "GoldTransfer_status_transferDate_idx" ON "GoldTransfer"("status", "transferDate");

-- CreateIndex
CREATE INDEX "GoldTransfer_fromLocationId_idx" ON "GoldTransfer"("fromLocationId");

-- CreateIndex
CREATE INDEX "GoldTransfer_toLocationId_idx" ON "GoldTransfer"("toLocationId");

-- CreateIndex
CREATE UNIQUE INDEX "BackupRecord_seq_key" ON "BackupRecord"("seq");

-- CreateIndex
CREATE INDEX "BackupRecord_kind_startedAt_idx" ON "BackupRecord"("kind", "startedAt");

-- CreateIndex
CREATE INDEX "BackupRecord_status_idx" ON "BackupRecord"("status");

-- CreateIndex
CREATE UNIQUE INDEX "GoldMovement_seq_key" ON "GoldMovement"("seq");

-- CreateIndex
CREATE INDEX "GoldMovement_locationId_idx" ON "GoldMovement"("locationId");

-- CreateIndex
CREATE INDEX "GoldMovement_type_idx" ON "GoldMovement"("type");

-- CreateIndex
CREATE INDEX "GoldMovement_movedAt_idx" ON "GoldMovement"("movedAt");

-- AddForeignKey
ALTER TABLE "Position" ADD CONSTRAINT "Position_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "Position"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "Position"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentContract" ADD CONSTRAINT "EmploymentContract_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContract" ADD CONSTRAINT "ExternalContract_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContractEvent" ADD CONSTRAINT "ExternalContractEvent_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ExternalContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContractEvent" ADD CONSTRAINT "ExternalContractEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualWorker" ADD CONSTRAINT "CasualWorker_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualAssignment" ADD CONSTRAINT "CasualAssignment_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "CasualWorker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CasualAssignment" ADD CONSTRAINT "CasualAssignment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyPerformanceReport" ADD CONSTRAINT "DailyPerformanceReport_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyPerformanceReport" ADD CONSTRAINT "DailyPerformanceReport_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyPerformanceReport" ADD CONSTRAINT "DailyPerformanceReport_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyPerformanceReport" ADD CONSTRAINT "DailyPerformanceReport_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReviewEvent" ADD CONSTRAINT "PerformanceReviewEvent_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "DailyPerformanceReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReviewEvent" ADD CONSTRAINT "PerformanceReviewEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrDocument" ADD CONSTRAINT "HrDocument_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrDocument" ADD CONSTRAINT "HrDocument_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "EmploymentContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrDocument" ADD CONSTRAINT "HrDocument_externalContractId_fkey" FOREIGN KEY ("externalContractId") REFERENCES "ExternalContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrDocument" ADD CONSTRAINT "HrDocument_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "CasualWorker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrDocument" ADD CONSTRAINT "HrDocument_performanceReportId_fkey" FOREIGN KEY ("performanceReportId") REFERENCES "DailyPerformanceReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrDocument" ADD CONSTRAINT "HrDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Machine" ADD CONSTRAINT "Machine_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_responsibleEmployeeId_fkey" FOREIGN KEY ("responsibleEmployeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionReport" ADD CONSTRAINT "ProductionReport_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionReport" ADD CONSTRAINT "ProductionReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyInspection" ADD CONSTRAINT "SafetyInspection_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyInspection" ADD CONSTRAINT "SafetyInspection_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyInspection" ADD CONSTRAINT "SafetyInspection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceWorkOrder" ADD CONSTRAINT "MaintenanceWorkOrder_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceWorkOrder" ADD CONSTRAINT "MaintenanceWorkOrder_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceWorkOrder" ADD CONSTRAINT "MaintenanceWorkOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chemical" ADD CONSTRAINT "Chemical_defaultLocationId_fkey" FOREIGN KEY ("defaultLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chemical" ADD CONSTRAINT "Chemical_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalBatch" ADD CONSTRAINT "ChemicalBatch_chemicalId_fkey" FOREIGN KEY ("chemicalId") REFERENCES "Chemical"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalBatch" ADD CONSTRAINT "ChemicalBatch_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceipt" ADD CONSTRAINT "ChemicalReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceipt" ADD CONSTRAINT "ChemicalReceipt_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "ChemicalReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_chemicalId_fkey" FOREIGN KEY ("chemicalId") REFERENCES "Chemical"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssue" ADD CONSTRAINT "ChemicalIssue_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssue" ADD CONSTRAINT "ChemicalIssue_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssueLine" ADD CONSTRAINT "ChemicalIssueLine_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "ChemicalIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssueLine" ADD CONSTRAINT "ChemicalIssueLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalSale" ADD CONSTRAINT "ChemicalSale_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalSale" ADD CONSTRAINT "ChemicalSale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalAdjustment" ADD CONSTRAINT "ChemicalAdjustment_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalAdjustment" ADD CONSTRAINT "ChemicalAdjustment_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalAdjustment" ADD CONSTRAINT "ChemicalAdjustment_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalMovement" ADD CONSTRAINT "ChemicalMovement_chemicalId_fkey" FOREIGN KEY ("chemicalId") REFERENCES "Chemical"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalMovement" ADD CONSTRAINT "ChemicalMovement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalMovement" ADD CONSTRAINT "ChemicalMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSale" ADD CONSTRAINT "FinanceSale_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSale" ADD CONSTRAINT "FinanceSale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSale" ADD CONSTRAINT "FinanceSale_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSaleLine" ADD CONSTRAINT "FinanceSaleLine_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "FinanceSale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalePayment" ADD CONSTRAINT "SalePayment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "FinanceSale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalePayment" ADD CONSTRAINT "SalePayment_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtorAccount" ADD CONSTRAINT "DebtorAccount_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtTransaction" ADD CONSTRAINT "DebtTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "DebtorAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtTransaction" ADD CONSTRAINT "DebtTransaction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtTransaction" ADD CONSTRAINT "DebtTransaction_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvanceRecovery" ADD CONSTRAINT "SalaryAdvanceRecovery_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "SalaryAdvance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvanceRecovery" ADD CONSTRAINT "SalaryAdvanceRecovery_payrollItemId_fkey" FOREIGN KEY ("payrollItemId") REFERENCES "PayrollItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollItem" ADD CONSTRAINT "PayrollItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollItem" ADD CONSTRAINT "PayrollItem_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxProfile" ADD CONSTRAINT "CompanyTaxProfile_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxRule" ADD CONSTRAINT "CompanyTaxRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CompanyTaxRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearance" ADD CONSTRAINT "FinanceClearance_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearance" ADD CONSTRAINT "FinanceClearance_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearanceEvent" ADD CONSTRAINT "FinanceClearanceEvent_clearanceId_fkey" FOREIGN KEY ("clearanceId") REFERENCES "FinanceClearance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearanceEvent" ADD CONSTRAINT "FinanceClearanceEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceLedgerEntry" ADD CONSTRAINT "FinanceLedgerEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequisitionLine" ADD CONSTRAINT "RequisitionLine_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rfq" ADD CONSTRAINT "Rfq_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rfq" ADD CONSTRAINT "Rfq_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "Rfq"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLine" ADD CONSTRAINT "QuotationLine_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "Rfq"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_inspectedById_fkey" FOREIGN KEY ("inspectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_poLineId_fkey" FOREIGN KEY ("poLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerKyc" ADD CONSTRAINT "SellerKyc_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerKyc" ADD CONSTRAINT "SellerKyc_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_kycId_fkey" FOREIGN KEY ("kycId") REFERENCES "SellerKyc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_custodyLocationId_fkey" FOREIGN KEY ("custodyLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldLot" ADD CONSTRAINT "GoldLot_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "GoldPurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldLot" ADD CONSTRAINT "GoldLot_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldSale" ADD CONSTRAINT "GoldSale_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldSale" ADD CONSTRAINT "GoldSale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldSale" ADD CONSTRAINT "GoldSale_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_fromLocationId_fkey" FOREIGN KEY ("fromLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_toLocationId_fkey" FOREIGN KEY ("toLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackupRecord" ADD CONSTRAINT "BackupRecord_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "GoldLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "GoldPurchase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "GoldSale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "GoldTransfer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

