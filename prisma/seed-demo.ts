/* Operational demo data for dashboard charts.
 * Run: npx tsx prisma/seed-demo.ts
 * All rows use ids prefixed with "demo-" and are purged before each run.
 * Users are never created or modified, so the registered-user count is preserved. */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const DEMO = "demo-";
const PASSWORD = "KaziSaba@2026";

const now = new Date();
const TODAY = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const day = (offset: number) => new Date(TODAY.getTime() + offset * 86_400_000);
const at = (base: Date, hour: number, minute = 0) =>
  new Date(base.getTime() + hour * 3_600_000 + minute * 60_000);
const round2 = (value: number) => Math.round(value * 100) / 100;
const round3 = (value: number) => Math.round(value * 1000) / 1000;
const round4 = (value: number) => Math.round(value * 10000) / 10000;

let state = 20261123;
function rnd(): number {
  state |= 0;
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}
const randInt = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
const pick = <T>(items: readonly T[]): T => items[Math.floor(rnd() * items.length)];

async function cleanup() {
  await prisma.chemicalMovement.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemicalSale.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemicalAdjustment.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemicalIssueLine.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemicalIssue.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemicalReceiptLine.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemicalReceipt.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemicalBatch.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.chemical.deleteMany({ where: { id: { startsWith: DEMO } } });

  await prisma.goodsReceiptLine.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.goodsReceipt.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.supplierInvoice.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.purchaseOrderLine.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.purchaseOrder.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.quotationLine.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.quotation.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.rfq.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.requisitionLine.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.requisition.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.supplier.deleteMany({ where: { id: { startsWith: DEMO } } });

  await prisma.salePayment.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.financeSaleLine.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.financeSale.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.expense.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.debtTransaction.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.debtorAccount.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.payrollItem.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.payrollRun.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.salaryAdvanceRecovery.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.salaryAdvance.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.financeLedgerEntry.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.customer.deleteMany({ where: { id: { startsWith: DEMO } } });

  await prisma.goldMovement.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.goldSale.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.goldTransfer.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.goldLot.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.goldPurchase.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.sellerKyc.deleteMany({ where: { id: { startsWith: DEMO } } });

  await prisma.elutionJob.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.productionReport.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.safetyInspection.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.maintenanceWorkOrder.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.machine.deleteMany({ where: { id: { startsWith: DEMO } } });

  await prisma.leaveRequest.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.dailyPerformanceReport.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.employmentEvent.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.employmentContract.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.casualAssignment.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.casualWorker.deleteMany({ where: { id: { startsWith: DEMO } } });
  await prisma.employee.deleteMany({ where: { id: { startsWith: DEMO } } });
}

const EMPLOYEE_NAMES = [
  "Juma Hamisi Mwakyusa",
  "Neema Joseph Mushi",
  "Baraka Emmanuel Kessy",
  "Halima Rashid Mwinyi",
  "Peter John Shayo",
  "Zawadi Hamza Mkwawa",
  "Emmanuel Charles Mbogo",
  "Fatuma Salum Juma",
  "Joseph Michael Mwenda",
  "Rehema Abdallah Kileo",
  "Daudi Musa Nyagawa",
  "Asha Omari Kihwelo",
  "Frank Godfrey Mkoba",
  "Grace William Mwakalinga",
  "Hamisi Bakari Mwang'onda",
  "Anna Peter Massawe",
  "Selemani Rashid Kilindo",
  "Mariam Hassan Mwasha",
  "Joel Samson Lyimo",
  "Esther Daniel Mbwambo",
  "Rashid Ali Mfaume",
  "Tatu Selemani Mgeni",
  "Michael Anthony Kavishe",
  "Sofia Ramadhani Mkwawa",
  "Elias Zakaria Mwanjelwa",
  "Beatrice Charles Mhando",
  "Said Hassan Mvungi",
  "Agnes Robert Mushi",
  "Kelvin Joseph Mdemu",
  "Lucy Michael Kiwelu",
];

const CASUAL_NAMES = [
  "John Petro Magesa",
  "Mariam Ally Kisanga",
  "Omary Said Mkwabi",
  "Elia Shija Masanja",
  "Hawa Juma Mpemba",
  "Charles Nyaga Bundala",
  "Salma Hassan Mboweto",
  "Zuberi Kasim Nyanda",
  "Pendo Michael Mlelwa",
  "Jumanne Athumani Kondo",
  "Amina Shabani Mwakyoma",
  "Dickson Elias Mwaipopo",
  "Rose Godfrey Mbwilo",
  "Athumani Rashid Kizigo",
  "Vumilia Charles Ntambi",
  "Godfrey Method Sanga",
  "Zainabu Musa Kambaya",
  "Erick Daudi Mwita",
  "Jenifa Paul Nyamizi",
  "Mbaraka Hassan Kitenge",
  "Ester Samson Chacha",
  "Nyambura Peter Rioba",
  "Shabani Mussa Kaguo",
  "Deogratius Simon Bwire",
  "Anitha Juma Mlekwa",
  "Aloyce Mathew Kalinga",
  "Judith Emmanuel Mwenda",
  "Hamza Salum Mfaume",
  "Dotto Boniface Mtega",
  "Susan Alfred Mbelle",
  "Mussa Hassan Chande",
  "Winfrida John Kabuje",
  "Paulo Joseph Mpiluka",
  "Rukia Omari Seif",
  "Stephen Charles Mabula",
  "Lidya Method Kimaro",
  "Bakari Rashid Mnyone",
  "Furaha Moses Kweka",
  "Nickson Peter Malima",
  "Zawadi Ali Mkwizu",
];

const SUPPLIER_NAMES = [
  "Nyakato Hardware Ltd",
  "Geita Mining Supplies Ltd",
  "Lake Zone Logistics Co.",
  "Tanzania Fuel Distributors",
  "Msasa Safety Equipment",
  "Kahama Industrial Parts",
  "Mwadui Drilling Services",
  "Serengeti Chemicals Ltd",
];

const CHEMICALS = [
  { name: "Sodium Cyanide", unit: "KG", reorder: 300, cas: "143-33-9", hazard: "Acute toxicity — Category 1" },
  { name: "Zinc Dust", unit: "KG", reorder: 150, cas: "7440-66-6", hazard: "Water-reactive, flammable" },
  { name: "Hydrochloric Acid 33%", unit: "L", reorder: 200, cas: "7647-01-0", hazard: "Corrosive — Category 1" },
  { name: "Sodium Hydroxide Pellets", unit: "KG", reorder: 250, cas: "1310-73-2", hazard: "Corrosive — Category 1" },
  { name: "Activated Carbon (CIL grade)", unit: "KG", reorder: 400, cas: "7440-44-0", hazard: "Combustible dust" },
  { name: "Hydrated Lime", unit: "KG", reorder: 600, cas: "1305-62-0", hazard: "Irritant" },
  { name: "Hydrogen Peroxide 50%", unit: "L", reorder: 120, cas: "7722-84-1", hazard: "Oxidiser — Category 2" },
  { name: "Nitric Acid 68%", unit: "L", reorder: 80, cas: "7697-37-2", hazard: "Oxidiser, corrosive" },
  { name: "Copper Sulphate", unit: "KG", reorder: 100, cas: "7758-98-7", hazard: "Harmful if swallowed" },
  { name: "Flocculant (anionic)", unit: "KG", reorder: 90, cas: null, hazard: "Low hazard" },
] as const;

const REQUISITION_ITEMS = [
  { description: "Diesel — 200L drums", unit: "DRUM", price: 480_000 },
  { description: "Grinding media balls (60mm)", unit: "KG", price: 3_200 },
  { description: "PPE set — helmet, boots, gloves", unit: "SET", price: 85_000 },
  { description: "Hydraulic oil ISO 68", unit: "L", price: 9_500 },
  { description: "Sodium cyanide drums", unit: "DRUM", price: 620_000 },
  { description: "Welding electrodes", unit: "PKT", price: 24_000 },
  { description: "Conveyor belt 800mm", unit: "M", price: 145_000 },
  { description: "Water treatment chemicals", unit: "KG", price: 5_400 },
  { description: "Ball mill liners", unit: "SET", price: 1_250_000 },
  { description: "Safety signage kit", unit: "KIT", price: 38_000 },
];

const EXPENSE_CATEGORIES = [
  "FUEL",
  "MAINTENANCE",
  "TRANSPORT",
  "UTILITIES",
  "OFFICE",
  "PROFESSIONAL",
  "TRAVEL",
  "OTHER",
];

const SALES_LINES = [
  { description: "Gold ore toll processing", unitPrice: 2_850_000, quantity: 1 },
  { description: "Activated carbon — CIL grade", unitPrice: 82_000, quantity: 25 },
  { description: "Excavator hire (820 hours)", unitPrice: 48_000, quantity: 16 },
  { description: "Elution and electrowinning service", unitPrice: 1_950_000, quantity: 1 },
  { description: "Site security services (monthly)", unitPrice: 1_250_000, quantity: 1 },
  { description: "Assay and laboratory analysis", unitPrice: 65_000, quantity: 12 },
];

const GOLD_BUYERS = [
  "Bank of Tanzania — Gold Purchase Programme",
  "MMTC Tanzania Ltd",
  "Mwanza Gold Refinery Ltd",
  "Serengeti Bullion House",
];

async function seed(ids: {
  hr: string;
  manager: string;
  md: string;
  engineering: string;
  finance: string;
  chemicals: string;
  procurement: string;
  gold: string;
}) {
  const departments = await prisma.department.findMany();
  const deptByCode = new Map(departments.map((d) => [d.code, d.id]));
  const deptIds = ["MGMT", "ENG", "FIN", "CHEM", "PMU", "GOLD"].map((code) => {
    const id = deptByCode.get(code);
    if (!id) throw new Error(`Missing department ${code}`);
    return id;
  });
  const deptCodes = ["MGMT", "ENG", "FIN", "CHEM", "PMU", "GOLD"];

  const positions = await prisma.position.findMany();
  const positionByTitle = new Map(positions.map((p) => [p.title, p.id]));
  const locationRows = await prisma.location.findMany();
  const locByCode = new Map(locationRows.map((l) => [l.code, l.id]));
  const locGold = locByCode.get("GOLD-V")!;
  const locGold2 = locByCode.get("GOLD-V2")!;
  const locChem = locByCode.get("CHEM-A")!;

  const suppliers = await prisma.supplier.findMany({ select: { id: true, name: true } });

  // ─── HR ─────────────────────────────────────────────────────────────────
  const supervisorId = `${DEMO}emp-01`;
  const posForDept = [
    "Department Manager",
    "Engineering Officer",
    "Finance Officer",
    "Chemical Store Officer",
    "Procurement Officer",
    "Gold Unit Officer",
  ];

  const employees: { id: string; basic: number; status: string }[] = [];
  for (let i = 0; i < EMPLOYEE_NAMES.length; i += 1) {
    const deptIndex = i % 6;
    const archived = i >= 26;
    const id = `${DEMO}emp-${String(i + 1).padStart(2, "0")}`;
    const basic = 520_000 + i * 23_000;
    await prisma.employee.create({
      data: {
        id,
        fullName: EMPLOYEE_NAMES[i],
        phone: `+255712${String(100000 + i * 137).padStart(6, "0")}`,
        email: null,
        departmentId: deptIds[deptIndex],
        positionId: positionByTitle.get(posForDept[deptIndex]) ?? null,
        supervisorId: archived || i === 0 ? null : supervisorId,
        category: i % 3 === 0 ? "PERMANENT" : i % 3 === 1 ? "FIXED_TERM" : "PROBATION",
        salaryGrade: `G${4 + (i % 6)}`,
        basicSalaryTzs: basic,
        bankName: "CRDB Bank",
        bankAccount: `0150${String(200000 + i * 41).padStart(6, "0")}`,
        status: archived ? "ARCHIVED" : "ACTIVE",
        hiredAt: day(-(420 - i * 7)),
        archivedAt: archived ? day(-30 - (i - 26) * 4) : null,
        archiveReason: archived ? "Contract concluded — workforce rationalisation" : null,
        createdById: ids.hr,
      },
    });
    employees.push({ id, basic, status: archived ? "ARCHIVED" : "ACTIVE" });
  }

  for (let i = 0; i < employees.length; i += 1) {
    const archived = employees[i].status === "ARCHIVED";
    const start = day(-(420 - i * 7));
    const end = archived ? day(-30 - (i - 26) * 4) : i < 6 ? day(8 + i * 7) : i % 4 === 0 ? null : day(300 + i * 5);
    await prisma.employmentContract.create({
      data: {
        id: `${DEMO}con-${String(i + 1).padStart(2, "0")}`,
        employeeId: employees[i].id,
        version: 1,
        startDate: start,
        endDate: end,
        status: archived ? "TERMINATED" : "ACTIVE",
        notes: archived ? "Contract terminated at natural expiry." : "Renewable employment contract.",
      },
    });
    await prisma.employmentEvent.create({
      data: {
        id: `${DEMO}evt-${String(i + 1).padStart(2, "0")}-j`,
        employeeId: employees[i].id,
        type: "JOINED",
        summary: `Joined ${deptCodes[i % 6]} department as ${posForDept[i % 6]}.`,
        effectiveDate: start,
        createdAt: at(start, 9),
      },
    });
    if (archived) {
      await prisma.employmentEvent.create({
        data: {
          id: `${DEMO}evt-${String(i + 1).padStart(2, "0")}-a`,
          employeeId: employees[i].id,
          type: "ARCHIVED",
          summary: "Employment archived after contract conclusion.",
          effectiveDate: day(-30 - (i - 26) * 4),
          createdAt: at(day(-30 - (i - 26) * 4), 10),
        },
      });
    }
  }

  const recentEvents: { employeeId: string; type: "PROMOTED" | "TRANSFERRED" | "CONTRACT_RENEWED"; summary: string; daysAgo: number }[] = [
    { employeeId: employees[2].id, type: "PROMOTED", summary: "Promoted to Senior Engineering Officer.", daysAgo: 1 },
    { employeeId: employees[3].id, type: "TRANSFERRED", summary: "Transferred from Finance to Chemical Department.", daysAgo: 2 },
    { employeeId: employees[7].id, type: "PROMOTED", summary: "Promoted to Shift Supervisor — Processing.", daysAgo: 3 },
    { employeeId: employees[9].id, type: "CONTRACT_RENEWED", summary: "Fixed-term contract renewed for 24 months.", daysAgo: 4 },
    { employeeId: employees[13].id, type: "PROMOTED", summary: "Promoted to Procurement Team Lead.", daysAgo: 5 },
  ];
  for (const [index, event] of recentEvents.entries()) {
    await prisma.employmentEvent.create({
      data: {
        id: `${DEMO}evt-recent-${index + 1}`,
        employeeId: event.employeeId,
        type: event.type,
        summary: event.summary,
        effectiveDate: day(-event.daysAgo),
        createdAt: at(day(-event.daysAgo), 11),
      },
    });
  }

  const casuals: string[] = [];
  for (let i = 0; i < CASUAL_NAMES.length; i += 1) {
    const id = `${DEMO}cw-${String(i + 1).padStart(2, "0")}`;
    const inactive = i >= 32;
    await prisma.casualWorker.create({
      data: {
        id,
        fullName: CASUAL_NAMES[i],
        phone: `+255754${String(200000 + i * 211).padStart(6, "0")}`,
        fromField: "Mwanza",
        relativeContacts: `Next of kin: +255757${String(300000 + i * 97).padStart(6, "0")}`,
        departmentId: deptIds[i % 6],
        dailyRate: 15_000 + (i % 5) * 2_500,
        startDate: day(-(25 + (i % 70))),
        endDate: inactive ? day(-(3 + (i % 15))) : null,
        status: inactive ? "INACTIVE" : "ACTIVE",
        notes: "Engaged on daily casual terms.",
      },
    });
    casuals.push(id);
  }

  for (let i = 0; i < 30; i += 1) {
    const workerId = casuals[i % 32];
    const workDate = day(-(i % 10));
    await prisma.casualAssignment.create({
      data: {
        id: `${DEMO}cas-${String(i + 1).padStart(2, "0")}`,
        workerId,
        workDate,
        description: pick([
          "Batch feeding at the mill",
          "Manual sorting of ore stockpile",
          "Site cleaning and housekeeping",
          "Assisting elution plant change-out",
          "Loading chemical drums at the store",
        ]),
        days: 1,
        departmentId: deptIds[i % 6],
        createdAt: at(workDate, 7),
      },
    });
  }

  const deptWork: Record<string, string> = {
    MGMT: "Coordination meetings, payroll review, contractor correspondence.",
    ENG: "Crusher and mill performance review, plant inspection and maintenance planning.",
    FIN: "Sales posting, payment reconciliation and expense approvals.",
    CHEM: "Chemical stock checks, receipt posting and GCLA permit follow-up.",
    PMU: "Requisition processing, supplier follow-up and quotation analysis.",
    GOLD: "Seller KYC review, purchase valuation and custody reconciliation.",
  };
  for (let d = 0; d < 14; d += 1) {
    for (let deptIndex = 0; deptIndex < 6; deptIndex += 1) {
      const reportDate = day(-d);
      const status = d <= 2 ? "SUBMITTED" : d <= 5 ? "REVIEWED" : "APPROVED";
      await prisma.dailyPerformanceReport.create({
        data: {
          id: `${DEMO}dpr-${d}-${deptCodes[deptIndex]}`,
          departmentId: deptIds[deptIndex],
          reportDate,
          workCompleted: deptWork[deptCodes[deptIndex]],
          activities: "Daily routine activities completed according to plan.",
          achievements: d % 3 === 0 ? "All scheduled tasks completed ahead of time." : null,
          challenges: d % 4 === 0 ? "Spare parts delivery delayed by one day." : null,
          status,
          submittedById: deptIndex === 0 ? ids.manager : ids.hr,
          submittedAt: at(reportDate, 17),
          reviewedById: status === "SUBMITTED" ? null : ids.manager,
          reviewedAt: status === "SUBMITTED" ? null : at(reportDate, 18),
          managementComment: status === "APPROVED" ? "Reviewed and accepted." : null,
          createdAt: at(reportDate, 17),
        },
      });
    }
  }

  const leaveTypes = ["ANNUAL", "SICK", "COMPASSIONATE", "ANNUAL", "UNPAID"] as const;
  for (let i = 0; i < 14; i += 1) {
    const start = day(3 + i * 2);
    const end = new Date(start.getTime() + (i % 4) * 86_400_000);
    const decided = i >= 10;
    await prisma.leaveRequest.create({
      data: {
        id: `${DEMO}leave-${String(i + 1).padStart(2, "0")}`,
        employeeId: employees[i].id,
        departmentId: deptIds[i % 6],
        type: leaveTypes[i % leaveTypes.length],
        startDate: start,
        endDate: end,
        days: 1 + (i % 4),
        reason: "Family responsibilities and personal matters.",
        status: decided ? (i === 13 ? "REJECTED" : "APPROVED") : "PENDING",
        requestedById: ids.hr,
        submittedAt: at(day(-(2 + (i % 8))), 9),
        decidedById: decided ? ids.manager : null,
        decidedAt: decided ? at(day(-(1 + (i % 5))), 10) : null,
        decisionNote: decided ? (i === 13 ? "Operational coverage insufficient." : "Approved — cover arranged.") : null,
        createdAt: at(day(-(2 + (i % 8))), 9),
      },
    });
  }

  // ─── Engineering ────────────────────────────────────────────────────────
  const machines = [
    { code: "KS-MCH-001", name: "Jaw Crusher JC-01", category: "CRUSHER", status: "OPERATIONAL" },
    { code: "KS-MCH-002", name: "Cone Crusher CC-02", category: "CRUSHER", status: "OPERATIONAL" },
    { code: "KS-MCH-003", name: "Ball Mill BM-01", category: "MILL", status: "OPERATIONAL" },
    { code: "KS-MCH-004", name: "Ball Mill BM-02", category: "MILL", status: "UNDER_MAINTENANCE" },
    { code: "KS-MCH-005", name: "Elution Plant EP-01", category: "ELUTION_PLANT", status: "OPERATIONAL" },
    { code: "KS-MCH-006", name: "Elution Plant EP-02", category: "ELUTION_PLANT", status: "OPERATIONAL" },
    { code: "KS-MCH-007", name: "Knelson Concentrator KC-01", category: "CONCENTRATOR", status: "OPERATIONAL" },
    { code: "KS-MCH-008", name: "Gravity Concentrator GC-02", category: "CONCENTRATOR", status: "UNDER_MAINTENANCE" },
    { code: "KS-MCH-009", name: "Generator 500kVA", category: "GENERATOR", status: "OPERATIONAL" },
    { code: "KS-MCH-010", name: "Generator 250kVA", category: "GENERATOR", status: "OUT_OF_SERVICE" },
    { code: "KS-MCH-011", name: "Toyota Land Cruiser", category: "VEHICLE", status: "OPERATIONAL" },
    { code: "KS-MCH-012", name: "Forklift 3T", category: "VEHICLE", status: "RETIRED" },
    { code: "KS-MCH-013", name: "Centrifugal Pump CP-03", category: "OTHER", status: "OPERATIONAL" },
  ] as const;
  const machineIds: string[] = [];
  for (const [index, machine] of machines.entries()) {
    const id = `${DEMO}mch-${String(index + 1).padStart(2, "0")}`;
    await prisma.machine.create({
      data: {
        id,
        code: machine.code,
        name: machine.name,
        category: machine.category,
        location: index < 8 ? "Mwangaza Processing Plant" : "Engineering Workshop",
        status: machine.status,
        commissionedAt: day(-(900 - index * 40)),
        notes: "Commissioned under the 2024 plant upgrade.",
        createdById: ids.engineering,
      },
    });
    machineIds.push(id);
  }

  for (let d = 0; d < 14; d += 1) {
    for (const shift of ["DAY", "NIGHT"] as const) {
      const machineId = shift === "DAY" ? machineIds[2] : machineIds[0];
      const tons = 95 + ((d * 7 + (shift === "DAY" ? 3 : 9)) % 60);
      const grade = round2(0.55 + ((d * 13) % 80) / 100);
      const recovery = round2(78 + ((d * 5) % 14) + (shift === "DAY" ? 0.5 : 0));
      const goldProduced = round3(tons * grade * (recovery / 100));
      const reportDate = day(-d);
      await prisma.productionReport.create({
        data: {
          id: `${DEMO}prod-${d}-${shift}`,
          reportDate,
          shift,
          machineId,
          tonsMilled: tons,
          headGrade: grade,
          recoveryPct: recovery,
          goldProduced,
          tailingsGrade: round2(0.02 + (d % 3) / 100),
          notes: shift === "DAY" ? "Stable throughput, mill at rated capacity." : "Night shift with minor belt adjustment.",
          createdById: ids.engineering,
          createdAt: at(reportDate, shift === "DAY" ? 18 : 6),
        },
      });
    }
  }

  for (let i = 0; i < 10; i += 1) {
    const jobDate = day(-(1 + i * 2));
    const estimated = 280 + ((i * 61) % 620);
    const verified = i % 3 !== 0;
    await prisma.elutionJob.create({
      data: {
        id: `${DEMO}elu-${String(i + 1).padStart(2, "0")}`,
        jobDate,
        customerName: GOLD_BUYERS[i % GOLD_BUYERS.length],
        customerContact: `+255715${String(400000 + i * 173).padStart(6, "0")}`,
        machineId: machineIds[4 + (i % 2)],
        estimatedProduct: estimated,
        actualVerifiedOutput: verified ? round3(estimated * (0.9 + (i % 5) * 0.03)) : null,
        status: verified ? "VERIFIED" : "ESTIMATED",
        verificationNote: verified ? "Verified against smelted bullion weight." : null,
        verifiedAt: verified ? at(day(-(i * 2)), 16) : null,
        verifiedById: verified ? ids.manager : null,
        notes: "Elution run per weekly processing schedule.",
        createdById: ids.engineering,
        createdAt: at(jobDate, 8),
      },
    });
  }

  const safetyAreas = [
    "Crusher floor",
    "Elution plant",
    "Tailings dam",
    "Workshop",
    "Fuel storage bay",
    "Chemical store",
    "Mill feed platform",
  ];
  for (let i = 0; i < 12; i += 1) {
    const inspectionDate = day(-(1 + i * 2));
    const type = i % 5 === 0 ? "HAZARD" : i % 7 === 0 ? "INCIDENT" : "ROUTINE";
    const risk = i % 6 === 0 ? "HIGH" : i % 3 === 0 ? "MEDIUM" : "LOW";
    const status = i < 4 ? "OPEN" : i < 7 ? "IN_PROGRESS" : "CLOSED";
    await prisma.safetyInspection.create({
      data: {
        id: `${DEMO}saf-${String(i + 1).padStart(2, "0")}`,
        inspectionDate,
        machineId: i % 3 === 0 ? machineIds[i % machineIds.length] : null,
        area: safetyAreas[i % safetyAreas.length],
        inspectionType: type,
        riskLevel: risk,
        findings: pick([
          "Guard rails intact, walkway clear.",
          "Spill kit partially depleted — restock required.",
          "Emergency stop tested and functional.",
          "PPE compliance good; two workers reminded on eye protection.",
          "Minor oil leak under gearbox observed.",
        ]),
        correctiveAction: status === "CLOSED" ? "Corrective action implemented and verified." : "Action assigned to engineering supervisor.",
        status,
        closedAt: status === "CLOSED" ? at(day(-(i * 2)), 15) : null,
        closedById: status === "CLOSED" ? ids.manager : null,
        createdById: ids.engineering,
        createdAt: at(inspectionDate, 11),
      },
    });
  }

  for (let i = 0; i < 12; i += 1) {
    const status = i < 3 ? "REQUESTED" : i < 5 ? "APPROVED" : i < 7 ? "IN_PROGRESS" : i < 11 ? "COMPLETED" : "CANCELLED";
    const createdAt = day(-(2 + i * 3));
    const decided = status === "APPROVED" || status === "IN_PROGRESS" || status === "COMPLETED";
    const started = status === "IN_PROGRESS" || status === "COMPLETED";
    await prisma.maintenanceWorkOrder.create({
      data: {
        id: `${DEMO}mwo-${String(i + 1).padStart(2, "0")}`,
        machineId: machineIds[i % machineIds.length],
        title: pick([
          "Replace mill discharge screen",
          "Service hydraulic power pack",
          "Replace conveyor belt rollers",
          "Generator alternator inspection",
          "Rebuild pump impeller",
          "Crusher jaw plate replacement",
        ]),
        description: "Planned corrective maintenance raised from plant inspection findings.",
        priority: i % 4 === 0 ? "HIGH" : i % 3 === 0 ? "MEDIUM" : "LOW",
        status,
        requestedById: ids.engineering,
        approvedById: decided ? ids.manager : null,
        approvedAt: decided ? at(day(-(1 + i * 3)), 9) : null,
        startedAt: started ? at(day(-(i * 3)), 8) : null,
        completedAt: status === "COMPLETED" ? at(day(-(i * 3)), 17) : null,
        resolution: status === "COMPLETED" ? "Completed by plant maintenance crew; machine returned to service." : null,
        costTzs: status === "COMPLETED" ? 450_000 + i * 125_000 : null,
        createdAt: at(createdAt, 10),
      },
    });
  }

  // ─── Chemicals ─────────────────────────────────────────────────────────
  const chemicalIds: string[] = [];
  for (let i = 0; i < CHEMICALS.length; i += 1) {
    const chemical = CHEMICALS[i];
    const id = `${DEMO}chem-${String(i + 1).padStart(2, "0")}`;
    await prisma.chemical.create({
      data: {
        id,
        code: `CHM-${String(i + 1).padStart(3, "0")}`,
        name: chemical.name,
        casNumber: chemical.cas,
        hazardClass: chemical.hazard,
        baseUnit: chemical.unit,
        reorderLevel: chemical.reorder,
        gclaRegistration: i < 6 ? `GCLA-DEMO-${String(100 + i)}` : null,
        gclaPermitExpiry: i < 4 ? day(90 + i * 10) : null,
        sdsVersion: "v3.2",
        defaultLocationId: locChem,
        isActive: true,
        notes: "Regulated chemical — GCLA permit conditions apply.",
        createdById: ids.chemicals,
      },
    });
    chemicalIds.push(id);
  }

  type BatchRow = { id: string; batchNumber: string; chemicalId: string; quantity: number; chemicalIndex: number };
  const batches: BatchRow[] = [];
  for (let i = 0; i < CHEMICALS.length; i += 1) {
    for (const variant of ["A", "B"] as const) {
      const id = `${DEMO}batch-${String(i + 1).padStart(2, "0")}-${variant}`;
      const batchNumber = `DEMO-2026-${String(i + 1).padStart(2, "0")}${variant}`;
      const receivedAt = day(-(58 - i) + (variant === "B" ? 20 : 0));
      let expiryDate: Date | null = day(300 + i * 10);
      if (variant === "A" && i < 4) expiryDate = day(10 + i * 4);
      if (variant === "A" && (i === 4 || i === 5)) expiryDate = day(-12 + i * 2);
      if (variant === "B" && i % 3 === 0) expiryDate = day(20 + i);
      const quantity =
        i === 8 && variant === "A" ? 60 : i === 9 && variant === "A" ? 50 : i === 5 && variant === "A" ? 420 : 900 + i * 140 + (variant === "B" ? 200 : 0);
      await prisma.chemicalBatch.create({
        data: {
          id,
          chemicalId: chemicalIds[i],
          batchNumber,
          locationId: locChem,
          supplierName: SUPPLIER_NAMES[i % SUPPLIER_NAMES.length],
          receivedAt,
          expiryDate,
          sdsVersion: "v3.2",
          unitCostTzs: 15_000 + i * 4_200,
        },
      });
      batches.push({ id, batchNumber, chemicalId: chemicalIds[i], quantity, chemicalIndex: i });
    }
  }

  type MoveEvent = {
    batchIndex: number;
    type: "RECEIPT" | "ISSUE" | "SALE" | "ADJUSTMENT_POSITIVE" | "ADJUSTMENT_NEGATIVE";
    quantity: number;
    sourceType: string;
    sourceId: string;
    when: Date;
    note?: string;
  };
  const moveEvents: MoveEvent[] = [];
  for (const [index, batch] of batches.entries()) {
    moveEvents.push({
      batchIndex: index,
      type: "RECEIPT",
      quantity: batch.quantity,
      sourceType: "receipt",
      sourceId: `${DEMO}receipt-init-${index}`,
      when: at(day(-(58 - batch.chemicalIndex) + (batch.id.endsWith("B") ? 20 : 0)), 9),
      note: "Opening stock receipt.",
    });
  }

  const activeIndices = [0, 1, 2, 3, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17];
  let moveCounter = 0;
  for (let d = 13; d >= 0; d -= 1) {
    const perDay = 3;
    for (let k = 0; k < perDay; k += 1) {
      const batchIndex = activeIndices[(d * 3 + k * 5) % activeIndices.length];
      const type = (["ISSUE", "SALE", "ADJUSTMENT_NEGATIVE", "ADJUSTMENT_POSITIVE"] as const)[(d + k) % 4];
      const quantity = 15 + ((d * 11 + k * 17) % 45);
      moveCounter += 1;
      moveEvents.push({
        batchIndex,
        type,
        quantity,
        sourceType: type === "ISSUE" ? "issue" : type === "SALE" ? "sale" : "adjustment",
        sourceId: `${DEMO}mv-${String(moveCounter).padStart(3, "0")}`,
        when: at(day(-d), 9 + k),
        note: type === "ISSUE" ? "Issued to process plant." : type === "SALE" ? "Customer collection." : "Stock reconciliation.",
      });
    }
  }

  // Documented chemical issues
  const issueSpecs = [
    { status: "PENDING" as const, quantity: 30, daysAgo: 1, note: null },
    { status: "PENDING" as const, quantity: 18, daysAgo: 2, note: null },
    { status: "APPROVED" as const, quantity: 24, daysAgo: 4, note: "Approved for CIL plant dosing." },
    { status: "REJECTED" as const, quantity: 12, daysAgo: 6, note: "Insufficient justification." },
  ];
  for (const [index, spec] of issueSpecs.entries()) {
    const batch = batches[activeIndices[(index * 3) % activeIndices.length]];
    const issueDate = day(-spec.daysAgo);
    const issueId = `${DEMO}iss-${index + 1}`;
    await prisma.chemicalIssue.create({
      data: {
        id: issueId,
        issueDate,
        requestedFor: "CIL plant — day shift",
        purpose: "Reagent dosing for carbon-in-leach circuit.",
        status: spec.status,
        notes: spec.note,
        requestedById: ids.chemicals,
        decidedById: spec.status === "PENDING" ? null : ids.manager,
        decidedAt: spec.status === "PENDING" ? null : at(issueDate, 14),
        decisionNote: spec.status === "PENDING" ? null : spec.note,
        createdAt: at(issueDate, 8),
      },
    });
    await prisma.chemicalIssueLine.create({
      data: {
        id: `${DEMO}issl-${index + 1}`,
        issueId,
        batchId: batch.id,
        quantity: spec.quantity,
        createdAt: at(issueDate, 8),
      },
    });
    if (spec.status === "APPROVED") {
      moveEvents.push({
        batchIndex: activeIndices[(index * 3) % activeIndices.length],
        type: "ISSUE",
        quantity: spec.quantity,
        sourceType: "issue",
        sourceId: issueId,
        when: at(issueDate, 14),
        note: "Approved issue to process plant.",
      });
    }
  }

  const saleSpecs = [
    { daysAgo: 3, quantity: 40, customer: "Geita Mining Supplies Ltd" },
    { daysAgo: 5, quantity: 25, customer: "Kahama Processing Co." },
    { daysAgo: 9, quantity: 55, customer: "Nyakato Hardware Ltd" },
  ];
  for (const [index, spec] of saleSpecs.entries()) {
    const batchIndex = activeIndices[(index * 4 + 1) % activeIndices.length];
    const batch = batches[batchIndex];
    const saleDate = day(-spec.daysAgo);
    const saleId = `${DEMO}csale-${index + 1}`;
    const unitPrice = 30_000 + index * 12_000;
    await prisma.chemicalSale.create({
      data: {
        id: saleId,
        saleDate,
        customerName: spec.customer,
        customerContact: `+255713${String(500000 + index * 311).padStart(6, "0")}`,
        batchId: batch.id,
        quantity: spec.quantity,
        unitPriceTzs: unitPrice,
        status: "POSTED",
        notes: "Chemical resale with GCLA authorisation reference.",
        createdById: ids.chemicals,
        createdAt: at(saleDate, 11),
      },
    });
    moveEvents.push({
      batchIndex,
      type: "SALE",
      quantity: spec.quantity,
      sourceType: "sale",
      sourceId: saleId,
      when: at(saleDate, 11),
      note: "Chemical sale delivery.",
    });
  }

  const adjustmentSpecs = [
    { type: "ADJUSTMENT_POSITIVE" as const, quantity: 35, status: "APPROVED" as const, daysAgo: 2 },
    { type: "ADJUSTMENT_NEGATIVE" as const, quantity: 10, status: "APPROVED" as const, daysAgo: 5 },
    { type: "ADJUSTMENT_NEGATIVE" as const, quantity: 6, status: "PENDING" as const, daysAgo: 1 },
  ];
  for (const [index, spec] of adjustmentSpecs.entries()) {
    const batchIndex = activeIndices[(index * 5 + 2) % activeIndices.length];
    const adjustmentDate = day(-spec.daysAgo);
    const adjustmentId = `${DEMO}adj-${index + 1}`;
    await prisma.chemicalAdjustment.create({
      data: {
        id: adjustmentId,
        adjustmentDate,
        batchId: batches[batchIndex].id,
        type: spec.type === "ADJUSTMENT_POSITIVE" ? "POSITIVE" : "NEGATIVE",
        quantity: spec.quantity,
        reason: "Physical stock count reconciliation.",
        status: spec.status,
        requestedById: ids.chemicals,
        decidedById: spec.status === "APPROVED" ? ids.manager : null,
        decidedAt: spec.status === "APPROVED" ? at(adjustmentDate, 15) : null,
        decisionNote: spec.status === "APPROVED" ? "Count verified by two officers." : null,
        createdAt: at(adjustmentDate, 10),
      },
    });
    if (spec.status === "APPROVED") {
      moveEvents.push({
        batchIndex,
        type: spec.type,
        quantity: spec.quantity,
        sourceType: "adjustment",
        sourceId: adjustmentId,
        when: at(adjustmentDate, 15),
        note: "Approved stock adjustment.",
      });
    }
  }

  const receiptDocSpecs = [
    { status: "POSTED" as const, daysAgo: 2, batchIndex: activeIndices[0] },
    { status: "POSTED" as const, daysAgo: 6, batchIndex: activeIndices[4] },
    { status: "PENDING" as const, daysAgo: 1, batchIndex: null },
    { status: "PENDING" as const, daysAgo: 3, batchIndex: null },
  ];
  for (const [index, spec] of receiptDocSpecs.entries()) {
    const receivedDate = day(-spec.daysAgo);
    const receiptId = `${DEMO}crec-${index + 1}`;
    await prisma.chemicalReceipt.create({
      data: {
        id: receiptId,
        receivedDate,
        supplierName: SUPPLIER_NAMES[(index + 2) % SUPPLIER_NAMES.length],
        deliveryNoteRef: `DN-DEMO-${String(810 + index)}`,
        status: spec.status,
        notes: spec.status === "POSTED" ? "Chemical delivery inspected and posted." : "Chemical delivery awaiting inspection.",
        createdById: ids.chemicals,
        postedById: spec.status === "POSTED" ? ids.manager : null,
        postedAt: spec.status === "POSTED" ? at(receivedDate, 13) : null,
        createdAt: at(receivedDate, 9),
      },
    });
    const chemicalIndex = spec.batchIndex === null ? (index * 2 + 1) % CHEMICALS.length : batches[spec.batchIndex].chemicalIndex;
    const quantity = spec.batchIndex === null ? 250 + index * 60 : 120;
    await prisma.chemicalReceiptLine.create({
      data: {
        id: `${DEMO}crecl-${index + 1}`,
        receiptId,
        chemicalId: chemicalIds[chemicalIndex],
        batchNumber: spec.batchIndex === null ? `DEMO-PEND-${String(index)}` : batches[spec.batchIndex].batchNumber,
        locationId: locChem,
        quantity,
        expiryDate: day(200 + index * 30),
        sdsVersion: "v3.2",
        unitCostTzs: 18_000 + index * 2_500,
        batchId: spec.batchIndex === null ? null : batches[spec.batchIndex].id,
        createdAt: at(receivedDate, 9),
      },
    });
  }

  moveEvents.sort((a, b) => a.when.getTime() - b.when.getTime());
  const runningBalances = new Map<number, number>();
  let movementSeq = 0;
  for (const event of moveEvents) {
    const batch = batches[event.batchIndex];
    const current = runningBalances.get(event.batchIndex) ?? 0;
    const delta = event.type === "RECEIPT" || event.type === "ADJUSTMENT_POSITIVE" ? event.quantity : -event.quantity;
    if (current + delta < 0) continue;
    const next = current + delta;
    runningBalances.set(event.batchIndex, next);
    movementSeq += 1;
    await prisma.chemicalMovement.create({
      data: {
        id: `${DEMO}cmov-${String(movementSeq).padStart(4, "0")}`,
        type: event.type,
        chemicalId: batch.chemicalId,
        batchId: batch.id,
        quantity: event.quantity,
        balanceAfter: next,
        sourceType: event.sourceType,
        sourceId: event.sourceId,
        note: event.note ?? null,
        createdById: ids.chemicals,
        createdAt: event.when,
      },
    });
  }

  // ─── Procurement ───────────────────────────────────────────────────────
  const demoSuppliers: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const id = `${DEMO}sup-${i + 1}`;
    await prisma.supplier.create({
      data: {
        id,
        name: SUPPLIER_NAMES[i],
        contactName: EMPLOYEE_NAMES[(i + 4) % 20],
        phone: `+255716${String(600000 + i * 219).padStart(6, "0")}`,
        email: `sales${i + 1}@supplier-demo.co.tz`,
        tin: `TIN-DEMO-${String(5100 + i)}`,
        address: "Mwanza, Tanzania",
        category: "Mining supplies",
        isActive: true,
        createdById: ids.procurement,
      },
    });
    demoSuppliers.push(id);
  }
  const supplierPool = [...suppliers.map((s) => ({ id: s.id, name: s.name })), ...SUPPLIER_NAMES.slice(0, 5).map((name, i) => ({ id: demoSuppliers[i], name }))];

  const requisitionRows: { id: string; requestDate: Date; status: "SUBMITTED" | "APPROVED" | "REJECTED"; total: number }[] = [];
  for (let i = 0; i < 20; i += 1) {
    const status = i < 8 ? "SUBMITTED" : i < 18 ? "APPROVED" : "REJECTED";
    const offset = i < 8 ? -(i % 7) : -(6 + i);
    const requestDate = day(offset);
    const id = `${DEMO}req-${String(i + 1).padStart(2, "0")}`;
    const itemA = REQUISITION_ITEMS[i % REQUISITION_ITEMS.length];
    const itemB = REQUISITION_ITEMS[(i + 3) % REQUISITION_ITEMS.length];
    const qtyA = 2 + (i % 6);
    const qtyB = 4 + (i % 9);
    const total = round2(itemA.price * qtyA + itemB.price * qtyB);
    await prisma.requisition.create({
      data: {
        id,
        requestDate,
        neededBy: day(offset + 14),
        departmentId: deptIds[(i % 5) + 1],
        purpose: `Operational supplies for ${deptCodes[(i % 5) + 1]} department.`,
        justification: "Required to sustain production and maintenance schedules.",
        priority: i % 6 === 0 ? "HIGH" : "NORMAL",
        status,
        estimatedTotal: total,
        notes: "Standard procurement requisition.",
        createdById: ids.procurement,
        decidedById: status === "SUBMITTED" ? null : ids.manager,
        decidedAt: status === "SUBMITTED" ? null : at(day(offset + 1), 10),
        decisionNote: status === "REJECTED" ? "Specification incomplete — resubmit." : status === "APPROVED" ? "Approved for RFQ." : null,
        createdAt: at(requestDate, 9),
        lines: {
          create: [
            { id: `${DEMO}reql-${i + 1}-a`, description: itemA.description, quantity: qtyA, unit: itemA.unit, estimatedUnitPrice: itemA.price, lineTotal: round2(itemA.price * qtyA), sortOrder: 0 },
            { id: `${DEMO}reql-${i + 1}-b`, description: itemB.description, quantity: qtyB, unit: itemB.unit, estimatedUnitPrice: itemB.price, lineTotal: round2(itemB.price * qtyB), sortOrder: 1 },
          ],
        },
      },
    });
    requisitionRows.push({ id, requestDate, status, total });
  }

  const approved = requisitionRows.filter((r) => r.status === "APPROVED").slice(0, 4);
  type ChainSpec = {
    req: (typeof requisitionRows)[number];
    rfqStatus: "OPEN" | "AWARDED";
    quoteCount: number;
    po: false | "APPROVED" | "SUBMITTED";
    receipt: false | "POSTED";
    invoice: null | "APPROVED" | "SUBMITTED" | "PAID";
  };
  const chainSpecs: ChainSpec[] = [
    { req: approved[0], rfqStatus: "OPEN", quoteCount: 2, po: false, receipt: false, invoice: null },
    { req: approved[1], rfqStatus: "AWARDED", quoteCount: 2, po: "APPROVED", receipt: "POSTED", invoice: "APPROVED" },
    { req: approved[2], rfqStatus: "AWARDED", quoteCount: 1, po: "SUBMITTED", receipt: false, invoice: "SUBMITTED" },
    { req: approved[3], rfqStatus: "AWARDED", quoteCount: 2, po: "APPROVED", receipt: "POSTED", invoice: "PAID" },
  ];
  let invoiceSeq = 0;
  for (const [chainIndex, spec] of chainSpecs.entries()) {
    const req = spec.req;
    const rfqId = `${DEMO}rfq-${chainIndex + 1}`;
    const issuedAt = new Date(req.requestDate.getTime() + 86_400_000);
    await prisma.rfq.create({
      data: {
        id: rfqId,
        requisitionId: req.id,
        issuedAt,
        deadline: new Date(issuedAt.getTime() + 7 * 86_400_000),
        status: spec.rfqStatus,
        notes: "RFQ issued to prequalified suppliers.",
        createdById: ids.procurement,
      },
    });
    const reqLines = REQUISITION_ITEMS.slice(chainIndex, chainIndex + 2);
    const quotationIds: string[] = [];
    for (let q = 0; q < spec.quoteCount; q += 1) {
      const supplier = supplierPool[(chainIndex * 2 + q) % supplierPool.length];
      const quotationId = `${DEMO}quo-${chainIndex + 1}-${q + 1}`;
      const factor = q === 0 ? 0.97 : 1.04;
      const lines = reqLines.map((line, lineIndex) => ({
        id: `${DEMO}quol-${chainIndex + 1}-${q + 1}-${lineIndex + 1}`,
        description: line.description,
        quantity: 5 + chainIndex * 2 + lineIndex,
        unitPrice: round2(line.price * factor),
        lineTotal: round2(round2(line.price * factor) * (5 + chainIndex * 2 + lineIndex)),
        sortOrder: lineIndex,
      }));
      const total = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
      const selected = spec.po !== false ? q === 0 : false;
      await prisma.quotation.create({
        data: {
          id: quotationId,
          rfqId,
          supplierId: supplier.id,
          receivedAt: new Date(issuedAt.getTime() + 3 * 86_400_000),
          total,
          status: spec.po === false ? "RECEIVED" : selected ? "SELECTED" : "DECLINED",
          notes: "Quotation received by email.",
          lines: { create: lines },
          createdAt: at(new Date(issuedAt.getTime() + 3 * 86_400_000), 14),
        },
      });
      quotationIds.push(quotationId);
    }

    if (spec.po) {
      const quotation = await prisma.quotation.findUniqueOrThrow({
        where: { id: quotationIds[0] },
        include: { lines: true },
      });
      const orderDate = new Date(issuedAt.getTime() + 6 * 86_400_000);
      const poId = `${DEMO}po-${chainIndex + 1}`;
      await prisma.purchaseOrder.create({
        data: {
          id: poId,
          quotationId: quotation.id,
          rfqId,
          requisitionId: req.id,
          supplierId: quotation.supplierId,
          orderDate,
          expectedDate: new Date(orderDate.getTime() + 10 * 86_400_000),
          status: spec.po,
          subtotal: quotation.total,
          total: quotation.total,
          notes: "Purchase order raised from selected quotation.",
          createdById: ids.procurement,
          approvedById: spec.po === "APPROVED" ? ids.manager : null,
          approvedAt: spec.po === "APPROVED" ? at(orderDate, 15) : null,
          createdAt: at(orderDate, 11),
          lines: {
            create: quotation.lines.map((line, lineIndex) => ({
              id: `${DEMO}pol-${chainIndex + 1}-${lineIndex + 1}`,
              description: line.description,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              lineTotal: line.lineTotal,
              sortOrder: lineIndex,
            })),
          },
        },
      });
      const poLines = await prisma.purchaseOrderLine.findMany({ where: { poId } });

      if (spec.receipt) {
        const receivedAt = new Date(orderDate.getTime() + 5 * 86_400_000);
        const receiptId = `${DEMO}grn-${chainIndex + 1}`;
        await prisma.goodsReceipt.create({
          data: {
            id: receiptId,
            poId,
            receivedAt,
            deliveryNoteRef: `DN-DEMO-${String(700 + chainIndex)}`,
            status: spec.receipt,
            inspectionNote: spec.receipt === "POSTED" ? "Goods inspected and accepted." : null,
            notes: "Delivery received at central stores.",
            createdById: ids.procurement,
            inspectedById: spec.receipt === "POSTED" ? ids.manager : null,
            inspectedAt: spec.receipt === "POSTED" ? at(receivedAt, 14) : null,
            createdAt: at(receivedAt, 10),
            lines: {
              create: poLines.map((line, lineIndex) => ({
                id: `${DEMO}grnl-${chainIndex + 1}-${lineIndex + 1}`,
                poLineId: line.id,
                quantity: line.quantity,
              })),
            },
          },
        });
      }

      if (spec.invoice) {
        invoiceSeq += 1;
        const invoiceDate = new Date(orderDate.getTime() + 7 * 86_400_000);
        await prisma.supplierInvoice.create({
          data: {
            id: `${DEMO}inv-${chainIndex + 1}`,
            poId,
            supplierId: quotation.supplierId,
            invoiceNumber: `INV-DEMO-${String(900 + invoiceSeq)}`,
            invoiceDate,
            amount: quotation.total,
            status: spec.invoice,
            notes: "Supplier invoice for delivered goods.",
            submittedById: ids.procurement,
            approvedById: spec.invoice === "APPROVED" || spec.invoice === "PAID" ? ids.manager : null,
            approvedAt: spec.invoice === "APPROVED" || spec.invoice === "PAID" ? at(invoiceDate, 16) : null,
            paidById: spec.invoice === "PAID" ? ids.finance : null,
            paidAt: spec.invoice === "PAID" ? at(new Date(invoiceDate.getTime() + 3 * 86_400_000), 12) : null,
            paymentMethod: spec.invoice === "PAID" ? "BANK_TRANSFER" : null,
            paymentReference: spec.invoice === "PAID" ? "CRDB-PAY-DEMO" : null,
            createdAt: at(invoiceDate, 9),
          },
        });
      }

      if (chainIndex === 3) {
        for (const extra of [1, 2]) {
          invoiceSeq += 1;
          const invoiceDate = new Date(orderDate.getTime() + 8 + extra * 2 * 86_400_000);
          await prisma.supplierInvoice.create({
            data: {
              id: `${DEMO}inv-${chainIndex + 1}-x${extra}`,
              poId,
              supplierId: quotation.supplierId,
              invoiceNumber: `INV-DEMO-${String(900 + invoiceSeq)}`,
              invoiceDate,
              amount: round2(Number(quotation.total) * 0.4),
              status: "APPROVED",
              notes: "Supplementary invoice — freight and handling.",
              submittedById: ids.procurement,
              approvedById: ids.manager,
              approvedAt: at(invoiceDate, 16),
              createdAt: at(invoiceDate, 9),
            },
          });
        }
      }
    }
  }

  // ─── Finance ───────────────────────────────────────────────────────────
  const customers: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const id = `${DEMO}cust-${i + 1}`;
    await prisma.customer.create({
      data: {
        id,
        name: SUPPLIER_NAMES[(i + 1) % SUPPLIER_NAMES.length],
        phone: `+255717${String(700000 + i * 313).padStart(6, "0")}`,
        email: `accounts${i + 1}@customer-demo.co.tz`,
        tin: `TIN-CUST-${String(3100 + i)}`,
        address: "Mwanza, Tanzania",
        isActive: true,
        createdById: ids.finance,
      },
    });
    customers.push(id);
  }

  const saleStatuses = ["POSTED", "POSTED", "POSTED", "POSTED", "POSTED", "POSTED"] as const;
  for (let i = 0; i < 28; i += 1) {
    const status = i < 24 ? saleStatuses[i % 6] : i < 27 ? "SUBMITTED" : "REJECTED";
    const offset = i < 8 ? -(i % 4) : -(8 + (i - 8) * 2);
    const saleDate = day(offset);
    const customer = customers[i % customers.length];
    const lineA = SALES_LINES[i % SALES_LINES.length];
    const lineB = SALES_LINES[(i + 2) % SALES_LINES.length];
    const lineSpecs = [
      { description: lineA.description, quantity: lineA.quantity, unitPrice: lineA.unitPrice },
      { description: lineB.description, quantity: lineB.quantity, unitPrice: lineB.unitPrice },
    ];
    const lines = lineSpecs.map((line, index) => ({
      id: `${DEMO}salel-${i + 1}-${index + 1}`,
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discount: 0,
      lineTotal: round2(line.unitPrice * line.quantity),
      sortOrder: index,
    }));
    const subtotal = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
    const taxAmount = round2(subtotal * 0.18);
    const total = round2(subtotal + taxAmount);
    const saleId = `${DEMO}sale-${String(i + 1).padStart(2, "0")}`;

    let paidAmount = 0;
    let payment: { amount: number; paidAt: Date } | null = null;
    if (status === "POSTED") {
      if (i % 5 === 0) {
        paidAmount = round2(total * 0.5);
        payment = { amount: paidAmount, paidAt: day(Math.min(0, offset + 2)) };
      } else if (i % 7 !== 0) {
        paidAmount = total;
        payment = { amount: paidAmount, paidAt: day(Math.min(0, offset + 1)) };
      }
    }

    await prisma.financeSale.create({
      data: {
        id: saleId,
        customerId: customer,
        customerName: SUPPLIER_NAMES[(i + 1) % SUPPLIER_NAMES.length],
        customerPhone: `+255717${String(700000 + (i % 6) * 313).padStart(6, "0")}`,
        saleDate,
        status,
        taxTreatment: "STANDARD",
        taxRate: 0.18,
        subtotal,
        discountTotal: 0,
        taxAmount,
        total,
        paidAmount,
        notes: "Sales invoice raised from service delivery.",
        createdById: ids.finance,
        approvedById: status === "POSTED" ? ids.manager : null,
        approvedAt: status === "POSTED" ? at(saleDate, 16) : null,
        rejectionNote: status === "REJECTED" ? "Duplicate invoice — cancelled." : null,
        createdAt: at(saleDate, 12),
        lines: { create: lines },
      },
    });

    if (payment) {
      await prisma.salePayment.create({
        data: {
          id: `${DEMO}pay-${String(i + 1).padStart(2, "0")}`,
          saleId,
          amount: payment.amount,
          paidAt: payment.paidAt,
          method: (["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const)[i % 4],
          reference: `RCT-DEMO-${String(4100 + i)}`,
          notes: "Customer payment received.",
          receivedById: ids.finance,
          createdAt: at(payment.paidAt, 13),
        },
      });
    }
  }

  const payees = ["Puma Energy Tanzania", "Nyakato Hardware Ltd", "TANESCO", "Lake Zone Logistics Co.", "Msasa Safety Equipment", "Vodacom Tanzania", "CRDB Bank"];
  for (let i = 0; i < 22; i += 1) {
    const expenseDate = day(-(i * 2));
    const status = i < 12 ? "PAID" : i < 18 ? "APPROVED" : i < 21 ? "SUBMITTED" : "REJECTED";
    const amount = 180_000 + (i * 97_000) % 2_300_000;
    await prisma.expense.create({
      data: {
        id: `${DEMO}exp-${String(i + 1).padStart(2, "0")}`,
        expenseDate,
        category: EXPENSE_CATEGORIES[i % EXPENSE_CATEGORIES.length],
        departmentId: deptIds[(i % 5) + 1],
        payee: payees[i % payees.length],
        description: pick([
          "Diesel supply for plant generators",
          "Replacement pump seals and bearings",
          "Monthly electricity bill",
          "Transport of ore from satellite pits",
          "PPE replenishment for field crews",
          "Mobile airtime and data bundles",
          "Bank charges and transfer fees",
        ]),
        amount,
        supportingRef: `EFD-DEMO-${String(3100 + i)}`,
        status,
        createdById: ids.finance,
        approvedById: status === "APPROVED" || status === "PAID" ? ids.manager : null,
        approvedAt: status === "APPROVED" || status === "PAID" ? at(expenseDate, 14) : null,
        paidById: status === "PAID" ? ids.finance : null,
        paidAt: status === "PAID" ? at(new Date(expenseDate.getTime() + 86_400_000), 11) : null,
        paymentMethod: status === "PAID" ? "BANK_TRANSFER" : null,
        paymentReference: status === "PAID" ? `PAY-DEMO-${String(2800 + i)}` : null,
        decisionNote: status === "REJECTED" ? "Not supported by budget line." : null,
        createdAt: at(expenseDate, 10),
      },
    });
  }

  const debtorNames = [
    "Mwanza Small Miners Group",
    "Geita Artisanal Miners",
    "Kahama Gold Miners Co-op",
    "Nyarugusu Miners Association",
    "Sengerema Miners Network",
    "Mwanza Jewellers Ltd",
    "Kigoma Gold Traders",
    "Mbeya Ore Processors",
    "Nyakato Drilling Ltd",
    "Lake Victoria Mining Services",
  ] as const;
  const debtorTypes = ["MINER", "MINER", "MINER", "MINER", "MINER", "CUSTOMER", "CUSTOMER", "SUPPLIER", "SUPPLIER", "OTHER"] as const;
  const oldestOffsets = [0, 0, 18, 25, 29, 38, 54, 68, 84, 140];
  for (let i = 0; i < 10; i += 1) {
    const id = `${DEMO}debt-${i + 1}`;
    const advanced = 1_200_000 + i * 530_000;
    await prisma.debtorAccount.create({
      data: {
        id,
        name: debtorNames[i],
        type: debtorTypes[i],
        phone: `+255715${String(800000 + i * 271).padStart(6, "0")}`,
        email: `account${i + 1}@debtor-demo.co.tz`,
        notes: "Credit account opened after due diligence.",
        isActive: true,
        createdById: ids.finance,
      },
    });
    const advanceId = `${DEMO}dtx-${i + 1}-adv`;
    await prisma.debtTransaction.create({
      data: {
        id: advanceId,
        accountId: id,
        type: "ADVANCE",
        amount: advanced,
        transactionDate: day(-oldestOffsets[i]),
        reference: `ADV-DEMO-${String(610 + i)}`,
        notes: "Cash advance against ore deliveries.",
        status: "APPROVED",
        createdById: ids.finance,
        decidedById: ids.manager,
        decidedAt: at(day(-oldestOffsets[i]), 13),
        createdAt: at(day(-oldestOffsets[i]), 12),
      },
    });
    if (i < 4) {
      const repaymentDays = i % 2 === 0 ? day(-(1 + i)) : day(-(3 + i));
      await prisma.debtTransaction.create({
        data: {
          id: `${DEMO}dtx-${i + 1}-rep`,
          accountId: id,
          type: "REPAYMENT",
          amount: round2(advanced * 0.3),
          transactionDate: repaymentDays,
          reference: `RCP-DEMO-${String(620 + i)}`,
          notes: "Partial repayment received.",
          status: "APPROVED",
          createdById: ids.finance,
          decidedById: ids.manager,
          decidedAt: at(repaymentDays, 14),
          createdAt: at(repaymentDays, 13),
        },
      });
    }
    if (i >= 8) {
      await prisma.debtTransaction.create({
        data: {
          id: `${DEMO}dtx-${i + 1}-pend`,
          accountId: id,
          type: i === 8 ? "ADVANCE" : "CHARGE",
          amount: 450_000 + i * 90_000,
          transactionDate: day(-(1 + (i % 3))),
          reference: `ADV-DEMO-${String(660 + i)}`,
          notes: "Awaiting finance committee approval.",
          status: "PENDING",
          createdById: ids.finance,
          createdAt: at(day(-(1 + (i % 3))), 10),
        },
      });
    }
  }

  const advanceStatuses = ["PAID", "PAID", "PAID", "PAID", "CLOSED", "APPROVED", "PENDING", "PENDING"] as const;
  for (let i = 0; i < 8; i += 1) {
    const status = advanceStatuses[i];
    const requestDate = day(-(5 + i * 3));
    const paid = status === "PAID" || status === "CLOSED";
    await prisma.salaryAdvance.create({
      data: {
        id: `${DEMO}sadv-${i + 1}`,
        employeeId: employees[i].id,
        amount: 350_000 + i * 110_000,
        recoveryMonths: 1 + (i % 3),
        purpose: "Family emergency and school fees.",
        requestDate,
        status,
        createdById: ids.hr,
        decidedById: status === "PENDING" ? null : ids.manager,
        decidedAt: status === "PENDING" ? null : at(new Date(requestDate.getTime() + 86_400_000), 11),
        decisionNote: status === "PENDING" ? null : "Approved against salary.",
        paidById: paid ? ids.finance : null,
        paidAt: paid ? at(new Date(requestDate.getTime() + 2 * 86_400_000), 12) : null,
        paymentReference: paid ? `ADVPAY-DEMO-${String(120 + i)}` : null,
        createdAt: at(requestDate, 9),
      },
    });
  }

  const currentMonth = TODAY.getUTCMonth() + 1;
  const currentYear = TODAY.getUTCFullYear();
  const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
  const prevYear = currentMonth === 1 ? currentYear - 1 : currentYear;

  const activeEmployees = employees.filter((employee) => employee.status === "ACTIVE");
  const payrollSpecs = [
    { id: `${DEMO}payrun-prev`, year: prevYear, month: prevMonth, status: "APPROVED" as const },
    { id: `${DEMO}payrun-cur`, year: currentYear, month: currentMonth, status: "SUBMITTED" as const },
  ];
  for (const spec of payrollSpecs) {
    await prisma.payrollRun.create({
      data: {
        id: spec.id,
        year: spec.year,
        month: spec.month,
        status: spec.status,
        notes: "Monthly payroll processed from confirmed attendance.",
        createdById: ids.hr,
        submittedAt: spec.status === "SUBMITTED" ? day(-1) : day(-12),
        approvedById: spec.status === "APPROVED" ? ids.manager : null,
        approvedAt: spec.status === "APPROVED" ? day(-8) : null,
        createdAt: at(day(-12), 9),
      },
    });
    for (const [index, employee] of activeEmployees.entries()) {
      const taxableAllowances = index % 3 === 0 ? 30_000 : 0;
      const gross = employee.basic + taxableAllowances;
      const nssfEmployee = round2(gross * 0.1);
      const paye = round2((gross - nssfEmployee) * 0.08);
      const net = round2(gross - nssfEmployee - paye);
      await prisma.payrollItem.create({
        data: {
          id: `${DEMO}payitem-${spec.id.split("-").pop()}-${String(index + 1).padStart(2, "0")}`,
          runId: spec.id,
          employeeId: employee.id,
          basicSalary: employee.basic,
          taxableAllowances,
          nonTaxableAllowances: 0,
          overtime: 0,
          bonus: 0,
          otherEarnings: 0,
          grossSalary: gross,
          paye,
          nssfEmployee,
          nssfEmployer: nssfEmployee,
          advanceRecovery: 0,
          otherDeductions: 0,
          netSalary: net,
          employerCost: round2(gross + nssfEmployee),
        },
      });
    }
  }

  const ledgerSpecs = [
    { offset: 0, direction: "INFLOW" as const, category: "GOLD_SALE" as const, amount: 48_600_000, description: "Gold sale settlement — MMTC Tanzania." },
    { offset: 0, direction: "INFLOW" as const, category: "COLLECTION" as const, amount: 12_400_000, description: "Customer collections — toll processing." },
    { offset: 1, direction: "OUTFLOW" as const, category: "GOLD_PURCHASE" as const, amount: 39_200_000, description: "Gold purchase settlements." },
    { offset: 2, direction: "INFLOW" as const, category: "SALES" as const, amount: 18_900_000, description: "Sales invoiced — processing services." },
    { offset: 3, direction: "OUTFLOW" as const, category: "EXPENSE" as const, amount: 7_450_000, description: "Fuel and plant consumables." },
    { offset: 4, direction: "INFLOW" as const, category: "COLLECTION" as const, amount: 9_800_000, description: "Debtor repayments received." },
    { offset: 5, direction: "OUTFLOW" as const, category: "PROCUREMENT" as const, amount: 14_300_000, description: "Supplier invoice payments." },
    { offset: 6, direction: "OUTFLOW" as const, category: "PAYROLL" as const, amount: 22_600_000, description: "Monthly payroll disbursement." },
  ];
  for (const [index, spec] of ledgerSpecs.entries()) {
    const entryDate = day(-spec.offset);
    await prisma.financeLedgerEntry.create({
      data: {
        id: `${DEMO}led-${index + 1}`,
        entryDate,
        direction: spec.direction,
        category: spec.category,
        amount: spec.amount,
        description: spec.description,
        sourceType: "demo_seed",
        sourceId: `${DEMO}ledger-${index + 1}`,
        createdById: ids.finance,
        createdAt: at(entryDate, 17),
      },
    });
  }

  // ─── Gold ──────────────────────────────────────────────────────────────
  const kycNames = [
    "Joseph Magesa",
    "Halima Nyanda",
    "Golden Mbeya Ltd",
    "Rashid Kileo",
    "Anna Mwakipesile",
    "Kanyala Mining Co-op",
    "Peter Shija",
    "Veronica Mwita",
    "Juma Kapuya",
    "Sumbawanga Gold Traders",
  ] as const;
  const idTypes = ["NIDA", "PASSPORT", "LICENCE", "DRIVER_LICENCE", "NIDA"] as const;
  const kycIds: string[] = [];
  for (let i = 0; i < kycNames.length; i += 1) {
    const id = `${DEMO}kyc-${String(i + 1).padStart(2, "0")}`;
    const verified = i < 8;
    await prisma.sellerKyc.create({
      data: {
        id,
        legalName: kycNames[i],
        sellerType: i % 4 === 0 ? "COMPANY" : "INDIVIDUAL",
        idType: idTypes[i % idTypes.length],
        idNumber: `DEMO-ID-${String(4200 + i)}`,
        phone: `+255718${String(900000 + i * 337).padStart(6, "0")}`,
        email: i % 3 === 0 ? `seller${i + 1}@gold-demo.co.tz` : null,
        address: "Mwanza, Tanzania",
        beneficialOwner: i % 4 === 0 ? kycNames[(i + 1) % kycNames.length] : null,
        licenceRef: i % 4 === 0 ? `PML-DEMO-${String(70 + i)}` : null,
        sourceNotes: "Gold sourced from licensed artisanal mining operations.",
        riskRating: i % 5 === 0 ? "LOW" : i % 3 === 0 ? "HIGH" : "MEDIUM",
        pepStatus: false,
        sanctionsChecked: true,
        status: verified ? "VERIFIED" : "PENDING",
        notes: "KYC file retained per Bank of Tanzania requirements.",
        createdById: ids.gold,
        reviewedById: verified ? ids.manager : null,
        reviewedAt: verified ? day(-25 + i) : null,
        reviewNote: verified ? "Documents verified, sanctions screening clear." : null,
        createdAt: at(day(-30 + i), 10),
      },
    });
    kycIds.push(id);
  }

  let lotSeq = 0;
  for (let i = 0; i < 16; i += 1) {
    const purchaseDate = day(-(i % 8));
    const gross = round4(150 + ((i * 37) % 550) + (i % 3) * 0.42);
    const purity = round4(0.82 + (i % 7) * 0.015);
    const fine = round4(gross * purity);
    const unitPrice = 149_000 + (i % 5) * 350;
    const grossValue = round2(fine * unitPrice);
    const deductions = round2(grossValue * 0.012);
    const netPayable = round2(grossValue - deductions);
    const status = i < 13 ? "RECEIVED" : i === 13 ? "APPROVED" : i === 14 ? "REJECTED" : "SUBMITTED";
    const custodyLocationId = status === "RECEIVED" ? (i % 4 === 0 ? locGold2 : locGold) : null;
    const purchaseId = `${DEMO}gp-${String(i + 1).padStart(2, "0")}`;
    await prisma.goldPurchase.create({
      data: {
        id: purchaseId,
        purchaseDate,
        kycId: kycIds[i % 8],
        grossWeight: gross,
        purity,
        fineWeight: fine,
        unitPriceTzs: unitPrice,
        grossValue,
        deductions,
        netPayable,
        paymentMethod: (["BANK_TRANSFER", "MOBILE_MONEY", "CASH"] as const)[i % 3],
        paymentReference: `GPAY-DEMO-${String(9100 + i)}`,
        status,
        notes: "Purchase weighed and assayed at the vault.",
        createdById: ids.gold,
        approvedById: status === "RECEIVED" || status === "APPROVED" ? ids.manager : null,
        approvedAt: status === "RECEIVED" || status === "APPROVED" ? at(purchaseDate, 14) : null,
        rejectionNote: status === "REJECTED" ? "KYC documentation expired." : null,
        custodyLocationId,
        receivedById: status === "RECEIVED" ? ids.gold : null,
        receivedAt: status === "RECEIVED" ? at(purchaseDate, 15) : null,
        custodyNote: status === "RECEIVED" ? "Sealed and logged into custody register." : null,
        createdAt: at(purchaseDate, 11),
      },
    });

    if (status === "RECEIVED" && custodyLocationId) {
      lotSeq += 1;
      const lotId = `${DEMO}lot-${lotSeq}`;
      await prisma.goldLot.create({
        data: {
          id: lotId,
          purchaseId,
          locationId: custodyLocationId,
          grossWeight: gross,
          fineWeight: fine,
          purity,
          receivedAt: purchaseDate,
          status: "AVAILABLE",
          createdAt: at(purchaseDate, 15),
        },
      });
      await prisma.goldMovement.create({
        data: {
          id: `${DEMO}gm-${String(lotSeq).padStart(2, "0")}-rec`,
          movedAt: purchaseDate,
          type: "RECEIPT",
          locationId: custodyLocationId,
          lotId,
          purchaseId,
          grossWeight: gross,
          fineWeight: fine,
          purity,
          note: "Gold received into custody.",
          createdById: ids.gold,
          createdAt: at(purchaseDate, 15),
        },
      });
    }
  }

  for (let i = 0; i < 5; i += 1) {
    const saleDate = day(-(3 + i * 4));
    const fine = round4(120 + i * 18 + 0.5);
    const purity = 0.92;
    const gross = round4(fine / purity);
    const unitPrice = 156_000 + i * 500;
    const total = round2(fine * unitPrice);
    const approved = i < 3;
    const saleId = `${DEMO}gsale-${i + 1}`;
    await prisma.goldSale.create({
      data: {
        id: saleId,
        saleDate,
        buyerName: GOLD_BUYERS[i % GOLD_BUYERS.length],
        buyerContact: `+255719${String(150000 + i * 431).padStart(6, "0")}`,
        locationId: locGold,
        grossWeight: gross,
        purity,
        fineWeight: fine,
        unitPriceTzs: unitPrice,
        totalTzs: total,
        paymentMethod: "BANK_TRANSFER",
        paymentReference: `GSL-DEMO-${String(3600 + i)}`,
        status: approved ? "APPROVED" : "SUBMITTED",
        notes: "Bullion sale against confirmed settlement.",
        createdById: ids.gold,
        approvedById: approved ? ids.manager : null,
        approvedAt: approved ? at(saleDate, 15) : null,
        createdAt: at(saleDate, 12),
      },
    });
    if (approved) {
      await prisma.goldMovement.create({
        data: {
          id: `${DEMO}gm-${String(i + 1).padStart(2, "0")}-sale`,
          movedAt: saleDate,
          type: "SALE",
          locationId: locGold,
          saleId,
          grossWeight: gross,
          fineWeight: fine,
          purity,
          note: "Bullion released to buyer.",
          createdById: ids.gold,
          createdAt: at(saleDate, 15),
        },
      });
    }
  }

  const transferSpecs = [
    { daysAgo: 1, fine: 180, purity: 0.9, status: "IN_TRANSIT" as const },
    { daysAgo: 8, fine: 260, purity: 0.88, status: "RECEIVED" as const },
    { daysAgo: 16, fine: 150, purity: 0.9, status: "RECEIVED" as const },
  ];
  for (const [index, spec] of transferSpecs.entries()) {
    const transferDate = day(-spec.daysAgo);
    const gross = round4(spec.fine / spec.purity);
    const transferId = `${DEMO}gt-${index + 1}`;
    await prisma.goldTransfer.create({
      data: {
        id: transferId,
        transferDate,
        fromLocationId: locGold,
        toLocationId: locGold2,
        grossWeight: gross,
        purity: spec.purity,
        fineWeight: spec.fine,
        status: spec.status,
        notes: "Vault-to-vault security transfer.",
        createdById: ids.gold,
        receivedById: spec.status === "RECEIVED" ? ids.gold : null,
        receivedAt: spec.status === "RECEIVED" ? at(transferDate, 16) : null,
        receiveNote: spec.status === "RECEIVED" ? "Seals verified on receipt." : null,
        createdAt: at(transferDate, 9),
      },
    });
    await prisma.goldMovement.create({
      data: {
        id: `${DEMO}gm-${String(index + 1).padStart(2, "0")}-tout`,
        movedAt: transferDate,
        type: "TRANSFER_OUT",
        locationId: locGold,
        transferId,
        grossWeight: gross,
        fineWeight: spec.fine,
        purity: spec.purity,
        note: "Released for transfer.",
        createdById: ids.gold,
        createdAt: at(transferDate, 9),
      },
    });
    if (spec.status === "RECEIVED") {
      await prisma.goldMovement.create({
        data: {
          id: `${DEMO}gm-${String(index + 1).padStart(2, "0")}-tin`,
          movedAt: transferDate,
          type: "TRANSFER_IN",
          locationId: locGold2,
          transferId,
          grossWeight: gross,
          fineWeight: spec.fine,
          purity: spec.purity,
          note: "Received into annex vault.",
          createdById: ids.gold,
          createdAt: at(transferDate, 16),
        },
      });
    }
  }
}

async function main() {
  const users = await prisma.user.findMany({ select: { id: true, email: true, fullName: true } });
  const byEmail = new Map(users.map((u) => [u.email, u.id]));
  const need = {
    hr: "hr@kazisaba.co.tz",
    manager: "manager@kazisaba.co.tz",
    md: "md@kazisaba.co.tz",
    engineering: "engineering@kazisaba.co.tz",
    finance: "finance@kazisaba.co.tz",
    chemicals: "chemicals@kazisaba.co.tz",
    procurement: "procurement@kazisaba.co.tz",
    gold: "gold@kazisaba.co.tz",
  };
  const ids = {} as Record<keyof typeof need, string>;
  for (const [key, email] of Object.entries(need)) {
    const id = byEmail.get(email);
    if (!id) throw new Error(`Missing demo account ${email} (password ${PASSWORD})`);
    ids[key as keyof typeof need] = id;
  }

  const before = await prisma.user.count();
  console.log(`Users before seeding: ${before}`);
  console.log("Purging previous demo rows...");
  await cleanup();
  console.log("Seeding operational data...");
  await seed(ids);
  const after = await prisma.user.count();
  if (after !== before) throw new Error(`User count changed: ${before} -> ${after}`);

  const counts = {
    employees: await prisma.employee.count(),
    casuals: await prisma.casualWorker.count(),
    reports: await prisma.dailyPerformanceReport.count(),
    machine: await prisma.machine.count(),
    production: await prisma.productionReport.count(),
    chemicals: await prisma.chemical.count(),
    batches: await prisma.chemicalBatch.count(),
    movements: await prisma.chemicalMovement.count(),
    requisitions: await prisma.requisition.count(),
    purchaseOrders: await prisma.purchaseOrder.count(),
    sales: await prisma.financeSale.count(),
    payments: await prisma.salePayment.count(),
    expenses: await prisma.expense.count(),
    debtors: await prisma.debtorAccount.count(),
    goldPurchases: await prisma.goldPurchase.count(),
    goldLots: await prisma.goldLot.count(),
    goldMovements: await prisma.goldMovement.count(),
  };
  console.log("Counts:", JSON.stringify(counts, null, 2));
  console.log(`Users after seeding: ${after}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
