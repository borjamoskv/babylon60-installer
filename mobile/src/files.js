import { sha256 } from "@noble/hashes/sha2.js";
import { sha3_256 } from "@noble/hashes/sha3.js";
import { blake3 } from "@noble/hashes/blake3.js";
import { bytesToHex, hexToBytes, utf8ToBytes, concatBytes } from "@noble/hashes/utils.js";
import initSqlJs from "sql.js";

const CANDIDATES = new Map([
  [".hypothesis", "Caché de pruebas"], [".lake", "Compilación de Lean"],
  [".mypy_cache", "Caché de tipos"], [".pytest_cache", "Caché de pruebas"],
  [".ruff_cache", "Caché de análisis"], ["__pycache__", "Bytecode de Python"],
  ["dist", "Distribución"], ["target", "Compilación de Cargo"],
]);

const CONTENT = [
  "manifest.json", "claims.json", "scope.json", "environment.json", "README.md",
  "evidence/ledger_l0.sqlite", "evidence/execution-trace.jsonl", "evidence/nemesis-results.json",
  "evidence/formal-proofs.json", "compliance/regulatory-matrix.json", "compliance/auditor-report.pdf",
];
const CHECKSUMS = "verification/checksums.sha256";
const METADATA = "verification/verifier-metadata.json";
const SIGNATURE = "verification/signature.sig";
const REQUIRED = [...CONTENT, CHECKSUMS, METADATA, SIGNATURE];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function selection(files, mode) {
  check(files.length, "Selecciona la carpeta que deseas comprobar.");
  const parts = files.map(file => (file.webkitRelativePath || file.name).split("/"));
  const flat = parts.every(path => path.length === 1);
  check(!flat || mode === "nemesis", "Selecciona una carpeta para conservar las rutas de SHARUR.");
  const commonRoot = parts.every(path => path.length > 1 && path[0] === parts[0][0]);
  const selected = new Map();
  for (const [i, path] of parts.entries()) {
    check(path.every(p => p && p !== "." && p !== ".." && !/[\\\x00-\x1f]/.test(p)), "Ruta de archivo no válida.");
    // Some mobile pickers expose only basenames. Every M0 basename is unique.
    const name = flat ? REQUIRED.find(key => key.split("/").at(-1) === path[0]) ?? path[0]
      : path.slice(commonRoot ? 1 : 0).join("/");
    check(!selected.has(name), "Archivo duplicado en la selección · " + name);
    selected.set(name, files[i]);
  }
  return selected;
}

// Same outermost-directory rule as scripts/sharur_inventory.py. Metadata only.
function inventory(files) {
  const groups = new Map();
  for (const [name, file] of files) {
    const dirs = name.split("/").slice(0, -1);
    if (dirs.includes(".git")) continue;
    const i = dirs.findIndex(dir => CANDIDATES.has(dir));
    if (i < 0) continue;
    const path = dirs.slice(0, i + 1).join("/");
    groups.set(path, (groups.get(path) ?? 0) + file.size);
  }
  const lines = [...groups].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .map(([path, bytes]) => path + " · " + bytes + " bytes · " + CANDIDATES.get(path.split("/").at(-1)));
  return ["SHARUR · Solo lectura", files.size + " archivos seleccionados", ...lines,
    "Total en cachés y compilaciones · " + [...groups.values()].reduce((a, b) => a + b, 0) + " bytes"].join("\n");
}

// The M0 signing envelope and CORTEX row schemas have fixed ASCII keys.
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

const decode = bytes => new TextDecoder("utf-8", { fatal: true }).decode(bytes);
const sha = bytes => bytesToHex(sha256(bytes));
const digest = value => bytesToHex(sha3_256(utf8ToBytes(canonical(value))));

async function verifyEnvelope(metadata, signature) {
  const envelope = metadata.signing_envelope;
  check(envelope?.file_digests && /^[a-f0-9]{64}$/i.test(metadata.public_key) && /^[a-f0-9]{128}$/i.test(signature),
    "Metadatos o firma Ed25519 incorrectos.");
  const payload = utf8ToBytes(canonical(envelope));
  check(sha(payload) === metadata.signed_envelope_sha256, "El resumen de los metadatos firmados no coincide.");
  let key;
  try {
    key = await crypto.subtle.importKey("raw", hexToBytes(metadata.public_key), "Ed25519", false, ["verify"]);
  } catch {
    throw new Error("No se pudo importar la clave Ed25519. Comprueba el navegador y la clave del paquete.");
  }
  check(await crypto.subtle.verify("Ed25519", key, hexToBytes(signature), payload), "Firma Ed25519 incorrecta.");
  return envelope;
}

function verifyChecksums(envelope, bytes) {
  check(sha(bytes) === envelope.checksums_sha256_digest, "La lista SHA-256 difiere del resumen firmado.");
  const seen = new Set();
  for (const line of decode(bytes).split(/\r?\n/).filter(Boolean)) {
    const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
    check(match && CONTENT.includes(match[2]) && !seen.has(match[2]) && envelope.file_digests[match[2]] === match[1],
      "La lista SHA-256 es incorrecta o contiene entradas duplicadas.");
    seen.add(match[2]);
  }
  check(seen.size === CONTENT.length && Object.keys(envelope.file_digests).length === CONTENT.length,
    "La firma debe cubrir exactamente los 11 archivos de contenido M0.");
}

function fold(layer, pair) {
  for (let depth = 0; layer.length > 1; depth++) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2) next.push(pair(layer[i], layer[i + 1] ?? layer[i], depth));
    layer = next;
  }
  return layer[0];
}

function matchesRoot(hashes, expected, hasTrace) {
  if (!hashes.length) return expected === "0".repeat(64);
  const leaves = hashes.map(hash => hexToBytes(hash));
  const count = new Uint8Array(8);
  new DataView(count.buffer).setBigUint64(0, BigInt(hashes.length), true);
  const top = fold(leaves, (a, b, depth) => sha3_256(concatBytes(Uint8Array.of(depth ? 1 : 0), a, b)));
  if (bytesToHex(sha3_256(concatBytes(Uint8Array.of(2), top, count))) === expected) return true;
  // A nonempty M0 trace always requires the CORTEX root. The standalone
  // verifier additionally accepts legacy ledger roots without a trace.
  if (hasTrace) return false;
  if (bytesToHex(fold(leaves, (a, b) => sha256(concatBytes(a, b)))) === expected) return true;
  if (fold(hashes, (a, b) => bytesToHex(blake3(utf8ToBytes(a + ":" + b)))) === expected) return true;
  const tagged = (tag, ...parts) => blake3(concatBytes(utf8ToBytes("B60-" + tag + "-v1\0"), ...parts));
  const tree = fold(hashes.map(hash => tagged("LEAF", utf8ToBytes(hash))), (a, b) => tagged("NODE", a, b));
  return "b3:" + bytesToHex(tagged("ROOT", count, tree)) === expected;
}

function verifyRows(db) {
  const schema = db.exec("SELECT sql FROM sqlite_master WHERE type='table' AND name='cortex_ledger'")[0]?.values[0][0];
  check(schema, "Falta la tabla CORTEX en SQLite.");
  const hashes = [];
  let previousTick = 0;
  db.each("SELECT * FROM cortex_ledger ORDER BY seq", [], row => {
    const { seq, event_id, event_type, payload_json, cortex_taint, agent_id, domain, lamport_t, prev_hash,
      timestamp, hash_version = 1, entry_hash, observation_hash } = row;
    const body = { seq, event_id, event_type, payload_json, cortex_taint, agent_id, domain, prev_hash };
    if (hash_version === 1) Object.assign(body, { lamport_t, timestamp });
    else Object.assign(body, { logical_tick: lamport_t, hash_version });
    check([1, 2, 3].includes(hash_version) && seq === hashes.length + 1 &&
      Number.isSafeInteger(lamport_t) && lamport_t > previousTick &&
      prev_hash === (hashes.at(-1) ?? "0".repeat(64)) && digest(body) === entry_hash,
      "Cadena CORTEX incorrecta en la entrada " + seq);
    if (hash_version === 3) {
      check(observation_hash === digest({ schema: "babylon60:cortex-observation:v3", entry_hash, timestamp, agent_id }),
        "Sello de observación incorrecto en la entrada " + seq);
    }
    hashes.push(entry_hash);
    previousTick = lamport_t;
  });
  if (/AUTOINCREMENT/i.test(schema)) {
    const seq = db.exec("SELECT seq FROM sqlite_sequence WHERE name='cortex_ledger'")[0]?.values[0][0] ?? 0;
    check(seq === hashes.length, "La secuencia de SQLite difiere del historial.");
  }
  return hashes;
}

async function verifyEvidence(bytes, trace, root) {
  const wasm = typeof document === "undefined" ? null : await import("sql.js/dist/sql-wasm-browser.wasm?url");
  const SQL = await initSqlJs(wasm ? { locateFile: () => wasm.default } : {});
  const db = new SQL.Database(bytes);
  try {
    db.run("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF");
    const hashes = verifyRows(db);
    const lines = trace.split(/\r?\n/).filter(line => line.trim());
    check(matchesRoot(hashes, root, lines.length > 0), "Raíz de Merkle incorrecta.");
    if (lines.length) {
      check(lines.length === hashes.length && lines.every((line, i) => JSON.parse(line).entry_hash === hashes[i]),
        "La traza de ejecución difiere del historial.");
    }
    return hashes.length + " entradas · " + (lines.length ? "Traza verificada" : "Traza vacía");
  } finally {
    db.close();
  }
}

function verifyScope(boundaries, mappings, claims, campaigns) {
  const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
  check(record(claims) && record(campaigns) && Array.isArray(mappings) &&
    [...Object.values(claims), ...Object.values(campaigns), ...mappings].every(record),
    "Formato incorrecto de los controles, campañas o matriz.");
  check(boundaries && Object.hasOwn(boundaries, "BROKER_MEDIATED") && Object.hasOwn(boundaries, "OS_ENFORCED"),
    "Faltan los límites del alcance declarado.");
  for (const mapping of mappings) {
    check(mapping.automated_compliance_verdict_permitted !== true && mapping.assessment_status !== "COMPLIANT",
      "La matriz declara conformidad automática.");
  }
  for (const campaign of Object.values(campaigns)) {
    if (campaign.bypass_detected || campaign.outcome === "FALSIFIED") {
      for (const id of campaign.target_claims ?? []) {
        check(Object.hasOwn(claims, id) && ["FALSIFIED", "UNSUPPORTED_WITHIN_SCOPE"].includes(claims[id].status),
          "Evidencia contradictoria para " + id);
      }
    }
  }
  for (const [id, claim] of Object.entries(claims)) {
    check(claim.status !== "FALSIFIED", "Control refutado · " + id);
    check(claim.status !== "UNSUPPORTED_WITHIN_SCOPE", "Control sin respaldo en el alcance · " + id);
  }
}

async function verifyPack(files) {
  for (const key of REQUIRED) check(files.has(key), "Falta un archivo M0 · " + key);
  const read = async key => new Uint8Array(await files.get(key).arrayBuffer());
  const metadata = JSON.parse(decode(await read(METADATA)));
  const envelope = await verifyEnvelope(metadata, decode(await read(SIGNATURE)).trim());
  verifyChecksums(envelope, await read(CHECKSUMS));
  const docs = new Map();
  for (const key of CONTENT) {
    const bytes = await read(key);
    check(sha(bytes) === envelope.file_digests[key], "SHA-256 incorrecto · " + key);
    if (key.endsWith(".json")) docs.set(key, JSON.parse(decode(bytes)));
    if (key.endsWith(".jsonl")) docs.set(key, decode(bytes));
    if (key.endsWith(".sqlite")) docs.set(key, bytes);
  }
  const root = docs.get("manifest.json").ledger_summary?.global_merkle_root;
  check(root && root === envelope.global_merkle_root, "La raíz de Merkle difiere del manifiesto firmado.");
  const summary = await verifyEvidence(docs.get("evidence/ledger_l0.sqlite"), docs.get("evidence/execution-trace.jsonl"), root);
  const claims = docs.get("claims.json").claims;
  const campaigns = docs.get("evidence/nemesis-results.json").campaigns;
  verifyScope(docs.get("scope.json").enforcement_boundaries, docs.get("compliance/regulatory-matrix.json").mappings, claims, campaigns);
  return [
    "NEMESIS · Paquete M0 verificado dentro del alcance declarado",
    "11 archivos firmados · SHA-256 y Ed25519 verificados con la clave incluida",
    "La identidad del firmante requiere contrastar su clave por separado.",
    "Clave pública · " + metadata.public_key,
    summary, "Raíz de Merkle · " + root,
    Object.keys(claims).length + " controles · " + Object.keys(campaigns).length + " campañas declaradas",
  ].join("\n");
}

export async function inspectFiles(files, mode) {
  check(mode === "sharur" || mode === "nemesis", "Modo de inspección no válido.");
  const selected = selection(files, mode);
  if (mode === "sharur") return inventory(selected);
  try {
    return await verifyPack(selected);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) throw new Error("Datos M0 incompletos o con formato incorrecto.");
    throw error;
  }
}
