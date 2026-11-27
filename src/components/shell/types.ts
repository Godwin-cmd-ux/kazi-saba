export type ShellUser = {
  fullName: string;
  email: string;
  initials: string;
  department: string | null;
  roles: { name: string; nameSw: string }[];
  permissionCount: number;
};

export type ShellNotification = {
  id: string;
  title: string;
  body: string | null;
  type: string;
  createdAt: string;
  readAt: string | null;
};

export type ShellNavigationProps = {
  permissions: string[];
  roleKeys: string[];
  employeeWorkflows: boolean;
};
