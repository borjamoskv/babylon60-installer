import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import initSqlJs from "sql.js";
import { inspectFiles } from "../src/files.js";

function pick(path, data) {
  const file = new File([data], path.split("/").at(-1));
  Object.defineProperty(file, "webkitRelativePath", { value: "project/" + path });
  return file;
}

test("SHARUR counts each selected cache once, skips .git, and reads only sizes", async () => {
  const files = [
    pick("main.txt", "ignored"), pick("target/a", "1234"), pick("target/dist/b", "56"),
    pick("lib/__pycache__/c", "78"), pick("lib/.pytest_cache/log", "90"),
    pick(".git/dist/build", "ignored"), pick("target/.git/internal", "ignored"),
  ];
  for (const file of files) file.arrayBuffer = () => assert.fail("inventory must not read contents");
  const result = await inspectFiles(files, "sharur");
  assert.match(result, /target · 6 bytes/);
  assert.match(result, /lib\/\.pytest_cache · 2 bytes/);
  assert.match(result, /lib\/__pycache__ · 2 bytes/);
  assert.match(result, /10 bytes$/);
  assert.doesNotMatch(result, /dist|\.git/);
  await assert.rejects(inspectFiles([pick("../dist/x", "a")], "sharur"), /Ruta/);
  await assert.rejects(inspectFiles([], "sharur"), /carpeta/);
});

const sha = data => createHash("sha256").update(data).digest("hex");
const seal = obj => createHash("sha3-256").update(JSON.stringify(obj)).digest("hex");
const { privateKey, publicKey } = generateKeyPairSync("ed25519");

// Independently sign a one-entry v3 ledger with Node crypto. Re-sign changes
// to distinguish content checks from ledger, trace and scope checks.
async function pack({ invalidTime, invalidTrace, overclaim, contradiction } = {}) {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  const body = {
    agent_id: "agent", cortex_taint: "local:test", domain: "babylon60.local",
    event_id: "test-id", event_type: "test", hash_version: 3, logical_tick: 1,
    payload_json: "{}", prev_hash: "0".repeat(64), seq: 1,
  };
  const entry_hash = seal(body);
  const timestamp = "2026-01-01T00:00:00+00:00";
  const observation = seal({ agent_id: "agent", entry_hash, schema: "babylon60:cortex-observation:v3", timestamp });
  db.run("CREATE TABLE cortex_ledger (agent_id,cortex_taint,domain,event_id,event_type,hash_version,lamport_t,payload_json,prev_hash,seq,entry_hash,timestamp,observation_hash)");
  db.run("INSERT INTO cortex_ledger VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", [
    ...Object.values(body), entry_hash, invalidTime ? "changed" : timestamp, observation,
  ]);
  const global_merkle_root = createHash("sha3-256").update(Buffer.from("02" + entry_hash + "0100000000000000", "hex")).digest("hex");
  const files = {
    "README.md": "Test",
    "claims.json": JSON.stringify({ claims: { one: { status: "TEST_PASSED" } } }),
    "compliance/auditor-report.pdf": "%PDF",
    "compliance/regulatory-matrix.json": JSON.stringify({ mappings: [{ automated_compliance_verdict_permitted: !!overclaim }] }),
    "environment.json": "{}",
    "evidence/execution-trace.jsonl": JSON.stringify({ entry_hash: invalidTrace ? "wrong" : entry_hash }),
    "evidence/formal-proofs.json": "{}",
    "evidence/ledger_l0.sqlite": db.export(),
    "evidence/nemesis-results.json": JSON.stringify({ campaigns: contradiction ? { check: { outcome: "FALSIFIED", target_claims: ["one"] } } : {} }),
    "manifest.json": JSON.stringify({ ledger_summary: { global_merkle_root } }),
    "scope.json": JSON.stringify({ enforcement_boundaries: { BROKER_MEDIATED: [], OS_ENFORCED: [] } }),
  };
  db.close();
  const file_digests = Object.fromEntries(Object.entries(files).map(([key, data]) => [key, sha(data)]));
  const sums = Object.entries(file_digests).map(([key, digest]) => digest + "  " + key).join("\n");
  const signing_envelope = { checksums_sha256_digest: sha(sums), file_digests, global_merkle_root };
  const payload = Buffer.from(JSON.stringify(signing_envelope));
  files["verification/checksums.sha256"] = sums;
  files["verification/signature.sig"] = sign(null, payload, privateKey).toString("hex");
  files["verification/verifier-metadata.json"] = JSON.stringify({
    public_key: Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex"),
    signed_envelope_sha256: sha(payload), signing_envelope,
  });
  return Object.entries(files).map(([name, data]) => pick(name, data));
}

test("NEMESIS verifies a signed M0 pack from a folder or a flat mobile picker", async () => {
  const files = await pack();
  assert.match(await inspectFiles(files, "nemesis"), /Traza verificada/);
  const flat = files.map(file => new File([file], file.name));
  assert.match(await inspectFiles(flat, "nemesis"), /Paquete M0 verificado/);
  await assert.rejects(inspectFiles([...flat, flat[0]], "nemesis"), /duplicado/);
  await assert.rejects(inspectFiles(files.slice(1), "nemesis"), /README/);
  await assert.rejects(inspectFiles([pick("README.md", "other"), ...files.slice(1)], "nemesis"), /SHA-256/);
  const changed = files.map(file => file.name === "signature.sig" ? pick("verification/signature.sig", "0".repeat(128)) : file);
  await assert.rejects(inspectFiles(changed, "nemesis"), /Firma Ed25519 incorrecta/);
});

test("NEMESIS rejects signed inconsistencies even with valid file checksums", async () => {
  await assert.rejects(inspectFiles(await pack({ invalidTime: true }), "nemesis"), /observación/);
  await assert.rejects(inspectFiles(await pack({ invalidTrace: true }), "nemesis"), /traza/);
  await assert.rejects(inspectFiles(await pack({ overclaim: true }), "nemesis"), /conformidad/);
  await assert.rejects(inspectFiles(await pack({ contradiction: true }), "nemesis"), /contradictoria/);
});
