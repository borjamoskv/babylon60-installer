import initSqlJs from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm-browser.wasm?url";
import { sha1 } from "@noble/hashes/legacy.js";
import { sha3_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { version } from "../package.json";

const GENESIS = "installation.genesis";
const ZERO = "0".repeat(64);
const NAMESPACE = hexToBytes("a291bb1879ad4fc794e6e6060ffd51f1");
const SCHEMA = `
  CREATE TABLE cortex_ledger (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    cortex_taint TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    domain TEXT NOT NULL DEFAULT 'babylon60.com',
    lamport_t INTEGER NOT NULL,
    prev_hash TEXT NOT NULL,
    entry_hash TEXT NOT NULL UNIQUE,
    timestamp TEXT NOT NULL,
    hash_version INTEGER NOT NULL DEFAULT 1,
    observation_hash TEXT
  );
  CREATE INDEX idx_cortex_event_type_seq ON cortex_ledger (event_type, seq DESC);
  CREATE TRIGGER trg_cortex_no_update BEFORE UPDATE ON cortex_ledger
  BEGIN SELECT RAISE(ABORT, 'C5 BFT: CortexPersistLedger es estrictamente inmutable'); END;
  CREATE TRIGGER trg_cortex_no_delete BEFORE DELETE ON cortex_ledger
  BEGIN SELECT RAISE(ABORT, 'C5 BFT: CortexPersistLedger prohibe purgas de registros'); END;
`;

// Match the public Python CORTEX v3 encoding, including Unicode key order.
function canonical(value) {
  if (Array.isArray(value)) return "[" + Array.from(value, canonical).join(",") + "]";
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const keys = Object.keys(value).sort((a, b) => {
      const left = Array.from(a), right = Array.from(b);
      for (let i = 0; i < Math.min(left.length, right.length); i++) {
        if (left[i] !== right[i]) return left[i].codePointAt(0) - right[i].codePointAt(0);
      }
      return left.length - right.length;
    });
    return "{" + keys.map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  }
  if (Number.isFinite(value) && value && Math.abs(value) < 0.0001) {
    return value.toExponential().replace(/e-(\d)$/, "e-0$1");
  }
  if (value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value)) {
    return JSON.stringify(value);
  }
  throw new TypeError("Expected a JSON value");
}

const digest = value => bytesToHex(sha3_256(utf8ToBytes(canonical(value))));

// SHA-1 is used only for the desktop UUIDv5 idempotency key.
function eventId({ event_type, payload_json, cortex_taint, agent_id, domain }) {
  const name = [event_type, payload_json, cortex_taint, agent_id, domain].map(field => {
    const bytes = utf8ToBytes(field);
    return bytes.length.toString(16).padStart(8, "0") + bytesToHex(bytes);
  }).join("");
  const id = sha1(concatBytes(NAMESPACE, utf8ToBytes(name))).slice(0, 16);
  id[6] = (id[6] & 15) | 0x50;
  id[8] = (id[8] & 63) | 0x80;
  const hex = bytesToHex(id);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function entryHash(row) {
  const { seq, event_id, event_type, payload_json, cortex_taint, agent_id, domain, lamport_t, prev_hash, hash_version } = row;
  return digest({ seq, event_id, event_type, payload_json, cortex_taint, agent_id, domain, logical_tick: lamport_t, prev_hash, hash_version });
}

const observation = ({ entry_hash, timestamp, agent_id }) =>
  digest({ schema: "babylon60:cortex-observation:v3", entry_hash, timestamp, agent_id });

function event(event_type, payload, cortex_taint, agent_id) {
  const fields = { event_type, payload_json: canonical(payload), cortex_taint, agent_id, domain: "babylon60.local" };
  return { event_id: eventId(fields), ...fields };
}

function extend({ count = 0, lastHash = ZERO, fold = ZERO }, row) {
  if (row.seq !== count + 1 || row.lamport_t !== row.seq || row.hash_version !== 3 ||
      row.prev_hash !== lastHash || row.event_id !== eventId(row) || row.entry_hash !== entryHash(row) ||
      row.observation_hash !== observation(row) || (row.event_type === GENESIS) !== (count === 0)) {
    throw new Error("Invalid CORTEX chain at entry " + row.seq);
  }
  const next = digest({ schema: "babylon60:cortex-observation-fold:v3", prev: fold, observation_hash: row.observation_hash });
  return { count: row.seq, lastHash: row.entry_hash, fold: next };
}

const checkpoint = ({ lastHash, fold }) =>
  digest({ schema: "babylon60:cortex-checkpoint:v3", chain_head: lastHash, observation_fold: fold });

function insert(db, state, fields) {
  const seq = (state.count ?? 0) + 1;
  const row = {
    ...fields, seq, lamport_t: seq, hash_version: 3, prev_hash: state.lastHash ?? ZERO,
    timestamp: new Date().toISOString().replace("Z", "+00:00"),
  };
  row.entry_hash = entryHash(row);
  row.observation_hash = observation(row);
  const keys = Object.keys(row);
  db.run(`INSERT INTO cortex_ledger (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`, Object.values(row));
  const next = extend(state, row);
  return { bytes: db.export(), count: seq, headHash: checkpoint(next) };
}

function verify(db, snapshot) {
  if (db.exec("PRAGMA quick_check")[0]?.values[0][0] !== "ok") throw new Error("Damaged CORTEX database");
  let state = {}, first;
  const rows = db.prepare("SELECT * FROM cortex_ledger ORDER BY seq");
  try {
    while (rows.step()) {
      const row = rows.getAsObject();
      state = extend(state, row);
      first ??= row;
    }
  } finally {
    rows.free();
  }
  const seq = db.exec("SELECT seq FROM sqlite_sequence WHERE name='cortex_ledger'")[0]?.values[0][0];
  if (!first || seq !== state.count || state.count !== snapshot.count || checkpoint(state) !== snapshot.headHash) {
    throw new Error("Invalid CORTEX checkpoint");
  }
  return { ...state, hash: first.entry_hash, timestamp: first.timestamp, headHash: snapshot.headHash };
}

let engine;
async function connect(create) {
  const SQL = await (engine ??= initSqlJs({ locateFile: () => wasmUrl }).catch(error => {
    engine = undefined;
    throw error;
  }));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("babylon60-cortex", 1);
    let created = false;
    request.onupgradeneeded = () => {
      // The first SQLite image and store are committed together, even across tabs.
      try {
        if (!create) throw new Error("CORTEX has not been initialized");
        const store = request.result.createObjectStore("ledger");
        const db = new SQL.Database();
        try {
          db.run(SCHEMA);
          const genesis = event(GENESIS, { installation_id: crypto.randomUUID(), version }, "local:installation", "babylon60-installer");
          store.put(insert(db, {}, genesis), "current");
          created = true;
        } finally {
          db.close();
        }
      } catch (error) {
        request.transaction.abort();
        reject(error);
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve({ idb: request.result, SQL, created });
  });
}

// Keep read, verification and replacement in one serialized transaction.
// No awaits within the request callback: WebKit may otherwise commit early.
function transact({ idb, SQL }, mode, operation) {
  return new Promise((resolve, reject) => {
    const tx = idb.transaction("ledger", mode, { durability: "strict" });
    const store = tx.objectStore("ledger");
    const request = store.get("current");
    let result;
    tx.onabort = () => reject(tx.error ?? new Error("CORTEX transaction aborted"));
    tx.oncomplete = () => resolve(result);
    request.onsuccess = () => {
      try {
        const snapshot = request.result;
        if (!snapshot?.bytes?.length) throw new Error("Missing CORTEX ledger");
        const db = new SQL.Database(snapshot.bytes);
        try {
          result = operation(db, verify(db, snapshot), snapshot, store);
        } finally {
          db.close();
        }
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
  });
}

function contains(db, fields) {
  return db.exec("SELECT 1 FROM cortex_ledger WHERE event_id=?", [fields.event_id]).length > 0;
}

async function access({ create = false, append, read } = {}) {
  const connection = await connect(create);
  try {
    if (append) {
      await transact(connection, "readwrite", (db, state, _, store) => {
        if (!contains(db, append)) store.put(insert(db, state, append), "current");
      });
    }
    // Always reopen and verify the committed bytes before showing a receipt.
    return await transact(connection, "readonly", (db, state, snapshot) => {
      if (read) return read(db, snapshot);
      if (append && !contains(db, append)) throw new Error("CORTEX event not persisted");
      const { hash, timestamp, count, headHash } = state;
      return { created: connection.created, hash, timestamp, count, headHash };
    });
  } finally {
    connection.idb.close();
  }
}

export const openLedger = () => access({ create: true });
export const verifyLedger = () => access();
export const exportLedger = () => access({ read: (_, snapshot) => snapshot.bytes });

export async function appendEvent(type, payload) {
  if (typeof type !== "string" || !type.trim() || type.includes("\0") || type === GENESIS ||
      !payload || Object.getPrototypeOf(payload) !== Object.prototype) throw new TypeError("Invalid CORTEX event");
  return access({ append: event(type, payload, "local:mobile", "babylon60-mobile") });
}

export async function recentEvents(limit = 20) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError("Invalid event limit");
  return access({ read(db) {
    const events = [];
    db.each("SELECT * FROM cortex_ledger ORDER BY seq DESC LIMIT ?", [limit], row => {
      events.push({ ...row, payload: JSON.parse(row.payload_json) });
    });
    return events;
  } });
}
