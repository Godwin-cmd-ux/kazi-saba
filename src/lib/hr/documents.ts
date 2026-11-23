import path from "node:path";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import type { Dictionary } from "@/i18n";

export const MAX_HR_FILE_BYTES = 10 * 1024 * 1024;

const allowedTypes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export type HrUpload = {
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
};

function storageDirectory(): string {
  return path.join(process.cwd(), "storage", "hr");
}

export function resolveStoredPath(storageKey: string): string {
  const base = path.resolve(storageDirectory());
  const full = path.resolve(base, storageKey);
  if (!full.startsWith(`${base}${path.sep}`)) {
    throw new Error("Invalid storage key");
  }
  return full;
}

export async function storeHrFile(
  file: File | null,
  t: Dictionary,
): Promise<{ ok: true; upload?: HrUpload } | { ok: false; error: string }> {
  if (!file || file.size === 0) return { ok: true };

  if (file.size > MAX_HR_FILE_BYTES) {
    return { ok: false, error: t.management.documents.tooLarge };
  }

  const extension = path.extname(file.name).toLowerCase();
  const mimeType = allowedTypes[extension];
  if (!mimeType) {
    return { ok: false, error: t.management.documents.invalidType };
  }

  const directory = storageDirectory();
  await mkdir(directory, { recursive: true });
  const storageKey = `${randomUUID()}${extension}`;
  await writeFile(path.join(directory, storageKey), Buffer.from(await file.arrayBuffer()));

  return {
    ok: true,
    upload: {
      fileName: file.name,
      mimeType,
      size: file.size,
      storageKey,
    },
  };
}

export function fileFromFormData(formData: FormData, key: string): File | null {
  const value = formData.get(key);
  if (value && typeof value === "object" && "arrayBuffer" in value && "size" in value) {
    const file = value as File;
    return file.size > 0 ? file : null;
  }
  return null;
}
