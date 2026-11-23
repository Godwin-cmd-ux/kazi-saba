import { createHash } from "node:crypto";

export type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  uploadPreset: string;
};

export function cloudinaryConfig(): CloudinaryConfig {
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || "loulrbd5",
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() ?? "",
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() ?? "",
    uploadPreset: process.env.CLOUDINARY_UPLOAD_PRESET?.trim() ?? "",
  };
}

export function cloudinaryReady(config: CloudinaryConfig = cloudinaryConfig()): boolean {
  if (!config.cloudName) return false;
  return Boolean((config.apiKey && config.apiSecret) || config.uploadPreset);
}

export function cloudinaryConfigHint(): string {
  const config = cloudinaryConfig();
  if (!config.cloudName) return "CLOUDINARY_CLOUD_NAME is not configured.";
  if (!config.apiKey || !config.apiSecret) {
    return config.uploadPreset
      ? ""
      : "Cloudinary uploads need CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET, or an unsigned CLOUDINARY_UPLOAD_PRESET.";
  }
  return "";
}

type RawUploadInput = {
  file: Buffer;
  publicId: string;
  config: CloudinaryConfig;
};

type CloudinaryResponse = {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
};

export async function uploadRaw({ file, publicId, config }: RawUploadInput): Promise<{
  url: string;
  publicId: string;
}> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(file)]), "artifact.sql");
  form.append("public_id", publicId);

  if (config.apiKey && config.apiSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash("sha1")
      .update(`public_id=${publicId}&timestamp=${timestamp}${config.apiSecret}`)
      .digest("hex");
    form.append("timestamp", String(timestamp));
    form.append("api_key", config.apiKey);
    form.append("signature", signature);
  } else {
    form.append("upload_preset", config.uploadPreset);
  }

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/raw/upload`,
    { method: "POST", body: form },
  );
  const payload = (await response.json().catch(() => null)) as CloudinaryResponse | null;
  if (!response.ok || !payload?.secure_url) {
    throw new Error(payload?.error?.message ?? `Cloudinary upload failed (${response.status}).`);
  }
  return { url: payload.secure_url, publicId: payload.public_id ?? publicId };
}
