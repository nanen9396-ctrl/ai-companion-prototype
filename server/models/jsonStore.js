import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const storePath = process.env.AI_COMPANION_STORE_PATH || join(tmpdir(), "ai-companion-prototype-db.json");

const emptyStore = {
  users: [],
  profiles: [],
  devices: [],
  userStates: [],
  reports: [],
  sessions: [],
  apiEvents: [],
  moderationEvents: [],
  productEvents: [],
  privacyJobs: [],
  reminderJobs: [],
  userNotifications: [],
  activationCodes: [],
  paymentOrders: [],
  userShopItems: [],
};

export async function readStore() {
  try {
    const raw = await readFile(storePath, "utf8");
    return { ...emptyStore, ...JSON.parse(raw) };
  } catch {
    return { ...emptyStore };
  }
}

export async function writeStore(store) {
  await mkdir(dirname(storePath), { recursive: true });
  await writeFile(storePath, JSON.stringify({ ...emptyStore, ...store }, null, 2));
}

export function nowIso() {
  return new Date().toISOString();
}

export function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// Serialize read/modify/write operations in the local fixture process.
// Hosted requests use database constraints and transactions instead.
let tail = Promise.resolve();
export function withLocalLock(operation) {
  const result = tail.then(operation);
  tail = result.catch(() => {});
  return result;
}
