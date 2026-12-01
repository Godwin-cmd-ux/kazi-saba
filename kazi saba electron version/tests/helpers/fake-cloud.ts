import http from "node:http";
import type { AddressInfo } from "node:net";
import type { RecordRow } from "../../src/db/store.js";
import type { OperationInput, OperationResult } from "../../src/sync/client.js";

/**
 * In-memory implementation of the desktop synchronization protocol used to
 * exercise the engine end-to-end over real HTTP. It is deliberately strict:
 * only whitelisted resources exist, version checks are enforced, and creates
 * are idempotent by client-supplied record id.
 */
export class FakeCloud {
  readonly resources: string[];
  readonly data = new Map<string, Map<string, RecordRow>>();
  readonly batches: OperationInput[][] = [];
  readonly retryOperationIds = new Set<string>();
  readonly rejectOperationIds = new Set<string>();
  dropNextResponseAfterApply = false;
  failNextBatchStatus: number | null = null;
  seedCount = 0;

  private server: http.Server | null = null;
  private port = 0;

  constructor(resources: string[] = ["Machine"]) {
    this.resources = resources;
    for (const resource of resources) this.data.set(resource, new Map());
  }

  get url(): string {
    if (!this.server) throw new Error("FakeCloud is not running");
    return `http://127.0.0.1:${this.port}`;
  }

  seed(resource: string, records: RecordRow[]): void {
    const table = this.data.get(resource);
    if (!table) throw new Error(`Unknown fake resource ${resource}`);
    for (const record of records) {
      const id = String(record.id);
      table.set(id, { ...record });
      const seq = Number(record.seq ?? 0);
      if (Number.isFinite(seq) && seq > this.seedCount) this.seedCount = seq;
    }
  }

  rows(resource: string): RecordRow[] {
    const table = this.data.get(resource);
    if (!table) throw new Error(`Unknown fake resource ${resource}`);
    return [...table.values()];
  }

  appliedOperationCount(): number {
    return this.batches.reduce((sum, batch) => sum + batch.length, 0);
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.server = http.createServer((request, response) => {
      void this.handle(request, response);
    });
    const port = this.port; // reuse the port after a simulated outage
    await new Promise<void>((resolve) => {
      this.server!.listen(port, "127.0.0.1", () => resolve());
    });
    this.port = (this.server.address() as AddressInfo).port;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async readBody(request: http.IncomingMessage): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString("utf8");
  }

  private json(response: http.ServerResponse, status: number, body: unknown): void {
    const text = JSON.stringify(body);
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(text);
  }

  private async handle(request: http.IncomingMessage, response: http.ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${this.port}`);

    if (url.pathname === "/api/desktop-sync/health") {
      this.json(response, 200, { status: "ok", protocolVersion: 1 });
      return;
    }

    if (url.pathname === "/api/desktop-sync" && request.method === "GET") {
      const resource = url.searchParams.get("resource");
      if (!resource) {
        this.json(response, 200, {
          protocolVersion: 1,
          serverTime: new Date().toISOString(),
          supportsIncremental: true,
          resources: this.resources.map((name) => ({ name })),
        });
        return;
      }
      const table = this.data.get(resource);
      if (!table) {
        this.json(response, 404, { error: `Unknown resource ${resource}` });
        return;
      }
      const since = url.searchParams.get("since");
      const cursor = url.searchParams.get("cursor");
      const limit = Math.min(500, Number(url.searchParams.get("limit")) || 500);

      let rows = [...table.values()];
      if (since) rows = rows.filter((row) => String(row.updatedAt ?? "") > since);
      rows.sort((left, right) => String(left.id).localeCompare(String(right.id)));
      if (cursor) rows = rows.filter((row) => String(row.id) > cursor);

      const page = rows.slice(0, limit);
      const nextCursor = rows.length > limit ? String(page[page.length - 1].id) : null;
      this.json(response, 200, {
        resource,
        rows: page,
        nextCursor,
        serverTime: new Date().toISOString(),
        full: !since,
      });
      return;
    }

    if (url.pathname === "/api/desktop-sync/operations" && request.method === "POST") {
      const body = JSON.parse(await this.readBody(request)) as { operations?: OperationInput[] };
      const operations = Array.isArray(body.operations) ? body.operations : [];
      this.batches.push(operations);

      if (this.failNextBatchStatus !== null) {
        const status = this.failNextBatchStatus;
        this.failNextBatchStatus = null;
        this.json(response, status, { error: "Simulated backend failure" });
        return;
      }

      const results = operations.map((operation) => this.apply(operation));

      if (this.dropNextResponseAfterApply) {
        this.dropNextResponseAfterApply = false;
        response.destroy();
        return;
      }

      this.json(response, 200, { serverTime: new Date().toISOString(), results });
      return;
    }

    this.json(response, 404, { error: "not found" });
  }

  private apply(operation: OperationInput): OperationResult {
    if (this.retryOperationIds.has(operation.id)) {
      return { id: operation.id, status: "retry", error: "Simulated transient failure" };
    }
    if (this.rejectOperationIds.has(operation.id)) {
      return { id: operation.id, status: "rejected", error: "Simulated business rule rejection" };
    }
    const table = this.data.get(operation.resource);
    if (!table) {
      return { id: operation.id, status: "rejected", error: `Unknown resource ${operation.resource}` };
    }

    const existing = table.get(operation.recordId);
    const now = new Date().toISOString();

    if (operation.type === "CREATE") {
      if (existing) {
        return { id: operation.id, status: "duplicate", record: existing };
      }
      this.seedCount += 1;
      const row: RecordRow = {
        ...(operation.payload ?? {}),
        id: operation.recordId,
        seq: this.seedCount,
        createdAt: operation.payload?.createdAt ?? now,
        updatedAt: now,
      };
      table.set(operation.recordId, row);
      return { id: operation.id, status: "applied", record: row };
    }

    if (!existing) {
      return { id: operation.id, status: "rejected", error: `${operation.resource} ${operation.recordId} not found` };
    }

    if (operation.baseVersion && String(existing.updatedAt ?? "") !== operation.baseVersion) {
      return { id: operation.id, status: "conflict", record: existing, error: "Version mismatch" };
    }

    if (operation.type === "DELETE") {
      table.delete(operation.recordId);
      return { id: operation.id, status: "applied", record: null };
    }

    const row: RecordRow = { ...existing, ...(operation.payload ?? {}), id: operation.recordId, updatedAt: now };
    table.set(operation.recordId, row);
    return { id: operation.id, status: "applied", record: row };
  }
}
