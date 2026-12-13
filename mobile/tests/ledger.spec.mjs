import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { createServer } from "vite";

// Serve only a blank test page and the real Vite module, with a new browser
// context per test. No application profile or installed service worker is used.
let server, origin;
test.beforeAll(async ({}, info) => {
  server = await createServer({
    appType: "custom",
    configFile: false,
    cacheDir: info.outputPath("vite-cache"),
    server: { host: "127.0.0.1", port: 0, hmr: false },
    optimizeDeps: { include: ["sql.js"] },
    plugins: [{
      name: "blank-page",
      configureServer(vite) {
        vite.middlewares.use("/blank", (_, response) => {
          response.setHeader("Content-Type", "text/html");
          response.end("<!doctype html><title>CORTEX</title>");
        });
      },
    }],
  });
  await server.listen();
  origin = server.resolvedUrls.local[0] + "blank";
});
test.afterAll(async () => { await server?.close(); });

async function load(page) {
  await page.goto(origin);
  await page.evaluate(async () => { window.ledger = await import("/src/ledger.js"); });
}

test("one Genesis across tabs, concurrent commits, durable desktop SQLite", async ({ page, context }, info) => {
  const other = await context.newPage();
  await Promise.all([load(page), load(other)]);
  await expect(page.evaluate(() => window.ledger.verifyLedger())).rejects.toThrow();
  const receipts = await Promise.all([page, other].map(p => p.evaluate(() => window.ledger.openLedger())));
  expect(receipts.filter(receipt => receipt.created)).toHaveLength(1);
  expect(receipts[0].count).toBe(1);
  expect(receipts[0].hash).toBe(receipts[1].hash);
  expect(receipts[0].headHash).toBe(receipts[1].headHash);
  await expect(page.evaluate(() => window.ledger.appendEvent("installation.genesis", {}))).rejects.toThrow();
  await Promise.all([page, other].flatMap((p, index) => [
    p.evaluate(i => window.ledger.appendEvent("local.message", { i, text: "Génesis 𒀭", meta: [null, 1e-6] }), index),
    p.evaluate(i => window.ledger.appendEvent("local.retry", i ? { a: 1, b: false } : { b: false, a: 1 }), index),
  ]));
  await other.close();
  await load(page);
  const reopened = await page.evaluate(() => window.ledger.openLedger());
  expect(reopened).toMatchObject({ created: false, hash: receipts[0].hash, count: 4 });
  expect(reopened.headHash).not.toBe(receipts[0].headHash);
  const rows = await page.evaluate(() => window.ledger.recentEvents());
  expect(rows.map(row => row.seq)).toEqual([4, 3, 2, 1]);
  expect(rows.at(-1)).toMatchObject({ event_type: "installation.genesis", prev_hash: "0".repeat(64), hash_version: 3 });
  expect(rows.filter(row => row.event_type === "local.message").map(row => row.payload.i).sort()).toEqual([0, 1]);
  const bytes = await page.evaluate(async () => Array.from(await window.ledger.exportLedger()));
  const path = info.outputPath("mobile.sqlite");
  await writeFile(path, Buffer.from(bytes));
  if (process.env.B60_PYTHON) {
    execFileSync(process.env.B60_PYTHON, ["tests/check_ledger.py", path, reopened.headHash], { stdio: "inherit" });
  }
});

test("refuse damaged storage without replacing it", async ({ page }) => {
  await load(page);
  await page.evaluate(() => window.ledger.openLedger());
  await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("babylon60-cortex");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("ledger", "readwrite");
      const store = tx.objectStore("ledger");
      const get = store.get("current");
      get.onsuccess = () => store.put({ ...get.result, headHash: "0".repeat(64) }, "current");
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await expect(page.evaluate(() => window.ledger.openLedger())).rejects.toThrow(/checkpoint/);
  await expect(page.evaluate(() => window.ledger.appendEvent("local.message", {}))).rejects.toThrow(/checkpoint/);
  await expect(page.evaluate(() => window.ledger.verifyLedger())).rejects.toThrow(/checkpoint/);
});
