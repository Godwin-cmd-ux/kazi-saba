#!/usr/bin/env node
/**
 * Publishes a desktop build to the update feed.
 *
 *   npm run release:publish -- --file "kazi saba electron version/release/KAZISABA-IMS-Desktop-Setup-1.1.0.exe" --version 1.1.0 --notes "In-app updates"
 *
 * The installer is stored inside the database, in 4 MB chunks, and streamed by
 * /api/desktop/release/file: durable across deployments, no object storage
 * needed, and no 10 MB upload limit to work around. Cloudinary raw storage is
 * tried first when it is configured and can accept the file; `--url` registers
 * an installer that is already hosted somewhere else.
 */
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function loadDotEnv() {
  for (const name of [".env.local", ".env"]) {
    try {
      const text = readFileSync(path.join(process.cwd(), name), "utf8");
      for (const line of text.split(/\r?\n/)) {
        const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
        if (!match) continue;
        const key = match[1];
        if (process.env[key] !== undefined) continue;
        let value = match[2].trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        process.env[key] = value;
      }
    } catch {
      // A missing env file is normal in production, where variables are set.
    }
  }
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    if (key === "mandatory" || key === "help") {
      args[key] = true;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`--${key} needs a value.`);
    args[key] = value;
    index += 1;
  }
  return args;
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });
}

async function uploadToCloudinary(file, fileName, version) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "loulrbd5";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() ?? "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() ?? "";
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET?.trim() ?? "";
  if (!(apiKey && apiSecret) && !uploadPreset) return null;

  const publicId = `kazi-saba-desktop/${version}/${fileName.replace(/\.[^.]+$/, "")}`;
  const form = new FormData();
  form.append("file", new Blob([readFileSync(file)], { type: "application/octet-stream" }), fileName);
  form.append("public_id", publicId);
  form.append("resource_type", "raw");
  if (apiKey && apiSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash("sha1")
      .update(`public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
      .digest("hex");
    form.append("timestamp", String(timestamp));
    form.append("api_key", apiKey);
    form.append("signature", signature);
  } else {
    form.append("upload_preset", uploadPreset);
  }

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/raw/upload`,
    { method: "POST", body: form },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.secure_url) {
    throw new Error(payload?.error?.message ?? `Cloudinary upload failed (${response.status}).`);
  }
  return payload.secure_url;
}

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.file || !args.version) {
    console.log(
      [
        "Usage: npm run release:publish -- --file <installer.exe> --version <x.y.z> [options]",
        "",
        "  --notes \"...\"      release notes shown in the update dialog",
        "  --mandatory        the client must install it (Later is not offered)",
        "  --url <https://…>  use an already-hosted installer instead of uploading",
        "  --channel stable   stable (default) or beta",
        "  --platform win32-x64",
        "  --dry-run          print the manifest without touching the database",
      ].join("\n"),
    );
    process.exit(args.help ? 0 : 1);
  }

  const version = String(args.version).trim().replace(/^v/i, "");
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)) {
    throw new Error(`--version must look like 1.2.3 (received ${args.version}).`);
  }
  const channel = args.channel === "beta" ? "beta" : "stable";
  const platform = args.platform ?? "win32-x64";

  const absoluteFile = path.resolve(process.cwd(), String(args.file));
  const info = await stat(absoluteFile);
  if (!info.isFile() || info.size < 1024) throw new Error(`${absoluteFile} is not an installer file.`);
  const fileName = path.basename(absoluteFile);
  const sha256 = await sha256File(absoluteFile);

  let downloadUrl = typeof args.url === "string" ? args.url.trim() : "";
  let storage = "URL";
  if (downloadUrl) {
    if (!/^https?:\/\//i.test(downloadUrl)) throw new Error("--url must be an absolute http(s) URL.");
  } else {
    let uploaded = null;
    try {
      uploaded = await uploadToCloudinary(absoluteFile, fileName, version);
    } catch (error) {
      // Cloudinary's free tier rejects raw files over 10 MB; the database path
      // below has no such limit.
      console.warn(
        `Cloudinary refused the installer (${error instanceof Error ? error.message : String(error)}); storing it in the database instead.`,
      );
    }
    if (uploaded) {
      downloadUrl = uploaded;
      storage = "CLOUDINARY";
    } else {
      downloadUrl = `/api/desktop/release/file?version=${version}`;
      storage = "DATABASE";
    }
  }

  const manifest = {
    version,
    channel,
    platform,
    fileName,
    bytes: info.size,
    sha256,
    notes: typeof args.notes === "string" ? args.notes.trim() || null : null,
    mandatory: args.mandatory === true,
    downloadUrl,
    publishedAt: new Date().toISOString(),
  };

  if (args["dry-run"]) {
    console.log(JSON.stringify({ storage, manifest }, null, 2));
    return;
  }

  const prisma = new PrismaClient();
  try {
    const row = await prisma.desktopRelease.upsert({
      where: { version },
      create: { ...manifest, publishedAt: new Date() },
      update: { ...manifest, publishedAt: new Date() },
    });

    if (storage === "DATABASE") {
      const file = readFileSync(absoluteFile);
      const chunkSize = 4 * 1024 * 1024;
      const chunks = [];
      for (let offset = 0, index = 0; offset < file.length; offset += chunkSize, index += 1) {
        const slice = file.subarray(offset, Math.min(offset + chunkSize, file.length));
        chunks.push({ version, chunk: index, bytes: slice, size: slice.length });
      }
      await prisma.desktopReleaseAsset.deleteMany({ where: { version } });
      for (let start = 0; start < chunks.length; start += 4) {
        await prisma.desktopReleaseAsset.createMany({ data: chunks.slice(start, start + 4) });
      }
      // Only the newest installer is kept: one 130 MB build at a time, so the
      // database does not accumulate every release ever made.
      await prisma.desktopReleaseAsset.deleteMany({ where: { version: { not: version } } });
      console.log(`Stored ${chunks.length} chunk(s) for ${version}.`);
    }
    console.log(
      JSON.stringify(
        {
          published: row.version,
          storage,
          bytes: row.bytes,
          sha256: row.sha256,
          url: row.downloadUrl,
          channel: row.channel,
          mandatory: row.mandatory,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(`release:publish failed — ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
