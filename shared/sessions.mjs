/**
 * Active pay sessions — only payments that include the session `reference`
 * public key in the transaction will trigger the drink / LED.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SESSIONS_PATH = path.resolve(__dirname, '../data/sessions.json');

const DEFAULT = { sessions: [] };

function ensureFile() {
  const dir = path.dirname(SESSIONS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(SESSIONS_PATH)) {
    fs.writeFileSync(SESSIONS_PATH, JSON.stringify(DEFAULT, null, 2));
  }
}

export function readSessions() {
  ensureFile();
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_PATH, 'utf8'));
  } catch {
    return { ...DEFAULT, sessions: [] };
  }
}

export function writeSessions(data) {
  ensureFile();
  fs.writeFileSync(SESSIONS_PATH, JSON.stringify(data, null, 2));
}

export function createSession({ reference, amountSol, seconds, ttlMs = 15 * 60 * 1000 }) {
  const data = readSessions();
  const now = Date.now();
  // Drop expired / old paid sessions (keep last 50)
  data.sessions = data.sessions.filter(
    (s) => s.status === 'pending' && s.expiresAt > now
  ).concat(data.sessions.filter((s) => s.status === 'paid').slice(-20));

  const session = {
    id: reference.slice(0, 12),
    reference,
    amountSol: Number(amountSol),
    seconds: Number(seconds),
    status: 'pending',
    signature: null,
    solReceived: null,
    createdAt: now,
    expiresAt: now + ttlMs,
  };
  data.sessions.push(session);
  writeSessions(data);
  return session;
}

export function getSessionByReference(reference) {
  const data = readSessions();
  return data.sessions.find((s) => s.reference === reference) || null;
}

export function listPendingSessions() {
  const now = Date.now();
  const data = readSessions();
  return data.sessions.filter((s) => s.status === 'pending' && s.expiresAt > now);
}

export function markSessionPaid(reference, { signature, solReceived }) {
  const data = readSessions();
  const s = data.sessions.find((x) => x.reference === reference && x.status === 'pending');
  if (!s) return null;
  s.status = 'paid';
  s.signature = signature;
  s.solReceived = solReceived;
  s.paidAt = Date.now();
  writeSessions(data);
  return s;
}
