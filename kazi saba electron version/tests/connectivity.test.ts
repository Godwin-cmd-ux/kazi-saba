import assert from "node:assert/strict";
import test from "node:test";
import { ConnectivityMonitor } from "../src/connectivity.js";
import { SyncClient } from "../src/sync/client.js";
import { FakeCloud } from "./helpers/fake-cloud.js";

test("connectivity reflects backend availability, not just internet access", async () => {
  const cloud = new FakeCloud(["Machine"]);
  await cloud.start();
  const client = new SyncClient({ apiBaseUrl: cloud.url, requestTimeoutMs: 2_000 });
  const monitor = new ConnectivityMonitor({ client, intervalMs: 60_000, probeTimeoutMs: 2_000 });

  assert.equal(await monitor.probe(), "online");
  assert.equal(monitor.isOnline, true);
  await cloud.stop();

  assert.equal(await monitor.probe(), "offline");
  assert.equal(monitor.isOnline, false);
  monitor.stop();
});

test("connectivity changes are broadcast once per transition", async () => {
  const cloud = new FakeCloud(["Machine"]);
  await cloud.start();
  const client = new SyncClient({ apiBaseUrl: cloud.url, requestTimeoutMs: 2_000 });
  const monitor = new ConnectivityMonitor({ client, intervalMs: 60_000, probeTimeoutMs: 2_000 });
  const transitions: string[] = [];
  monitor.subscribe((state, previous) => transitions.push(`${previous}->${state}`));

  await monitor.probe();
  await monitor.probe();
  assert.deepEqual(transitions, ["offline->online"]);

  await cloud.stop();
  await monitor.probe();
  assert.deepEqual(transitions, ["offline->online", "online->offline"]);

  await cloud.start();
  await monitor.probe();
  assert.deepEqual(transitions, ["offline->online", "online->offline", "offline->online"]);
  monitor.stop();
  await cloud.stop();
});

test("an unauthenticated backend is distinguished from an offline one", async () => {
  const client = new SyncClient({
    apiBaseUrl: "https://kazisaba.invalid",
    requestTimeoutMs: 500,
    fetchImpl: (async () =>
      new Response(JSON.stringify({ error: "unauthenticated" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
  });
  assert.equal(await client.health(), "unauthenticated");

  const unsupported = new SyncClient({
    apiBaseUrl: "https://kazisaba.invalid",
    requestTimeoutMs: 500,
    fetchImpl: (async () => new Response("Not found", { status: 404 })) as typeof fetch,
  });
  assert.equal(await unsupported.health(), "unsupported");
});
