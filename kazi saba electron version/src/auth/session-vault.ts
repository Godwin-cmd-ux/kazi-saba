import fs from "node:fs";
import path from "node:path";
import { parseCachedSession, type CachedDesktopSession } from "./policy.js";

/**
 * Encryption is supplied by the host (Electron `safeStorage`, i.e. DPAPI on
 * Windows). The vault refuses to persist when encryption is unavailable: an
 * identity cache is never written in plaintext.
 */
export type SessionVaultCodec = {
  available(): boolean;
  encrypt(plaintext: string): Buffer;
  decrypt(payload: Buffer): string;
};

const MAX_CACHE_BYTES = 1024 * 1024;

export class SessionVault {
  constructor(
    private readonly filePath: string,
    private readonly codec: SessionVaultCodec,
    private readonly onError: (error: unknown) => void = () => {},
  ) {}

  get path(): string {
    return this.filePath;
  }

  load(): CachedDesktopSession | null {
    try {
      if (!this.codec.available() || !fs.existsSync(this.filePath)) return null;
      const stat = fs.statSync(this.filePath);
      if (!stat.isFile() || stat.size === 0 || stat.size > MAX_CACHE_BYTES) return null;
      const decrypted = this.codec.decrypt(fs.readFileSync(this.filePath));
      return parseCachedSession(JSON.parse(decrypted) as unknown);
    } catch (error) {
      this.onError(error);
      return null;
    }
  }

  save(session: CachedDesktopSession): boolean {
    if (!this.codec.available()) return false;
    const temporary = `${this.filePath}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(temporary, this.codec.encrypt(JSON.stringify(session)), { mode: 0o600 });
      fs.renameSync(temporary, this.filePath);
      return true;
    } catch (error) {
      this.onError(error);
      try {
        fs.rmSync(temporary, { force: true });
      } catch {
        // Best effort cleanup only.
      }
      return false;
    }
  }

  clear(): void {
    try {
      fs.rmSync(this.filePath, { force: true });
      fs.rmSync(`${this.filePath}.tmp`, { force: true });
    } catch (error) {
      this.onError(error);
    }
  }
}
