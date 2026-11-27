export const EMPLOYEE_DEPARTMENT_CODES = [
  "MGMT",
  "ENG",
  "FIN",
  "CHEM",
  "PMU",
  "GOLD",
  "OTHER",
] as const;

export type EmployeeDepartmentCode = (typeof EMPLOYEE_DEPARTMENT_CODES)[number];
export const OTHER_DEPARTMENT_CODE: EmployeeDepartmentCode = "OTHER";

export function isEmployeeDepartmentCode(code: string): code is EmployeeDepartmentCode {
  return EMPLOYEE_DEPARTMENT_CODES.includes(code as EmployeeDepartmentCode);
}

export function isDepartmentalEmployee(code: string): boolean {
  return isEmployeeDepartmentCode(code) && code !== OTHER_DEPARTMENT_CODE;
}
