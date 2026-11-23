import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="flex items-center gap-1 text-[13px] font-medium text-ink">
        {label}
        {required && <span className="text-orange-600">*</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-hint font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-hint text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export const inputClasses =
  "block h-10 w-full rounded-lg border border-line bg-white px-3 text-body text-ink shadow-[0_1px_2px_rgba(16,24,40,0.03)] outline-none transition placeholder:text-muted/60 focus:border-orange-600 focus:ring-4 focus:ring-orange-600/10 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted";

export function Input({
  className,
  invalid,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(inputClasses, invalid && "border-danger focus:border-danger focus:ring-danger/10", className)}
    />
  );
}

export function Select({
  className,
  invalid,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        inputClasses,
        "appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%23748091%22%20stroke-width%3D%221.8%22%3E%3Cpath%20d%3D%22m4%206%204%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-[right_0.75rem_center] bg-no-repeat pr-9",
        invalid && "border-danger focus:border-danger focus:ring-danger/10",
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  invalid,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        "block w-full rounded-lg border border-line bg-white px-3 py-2.5 text-body text-ink shadow-[0_1px_2px_rgba(16,24,40,0.03)] outline-none transition placeholder:text-muted/60 focus:border-orange-600 focus:ring-4 focus:ring-orange-600/10 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted",
        invalid && "border-danger focus:border-danger focus:ring-danger/10",
        className,
      )}
    />
  );
}
