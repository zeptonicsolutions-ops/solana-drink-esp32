import path from 'path';
import { fileURLToPath } from 'url';
import { execFile } from 'child_process';
import { promisify } from 'util';
import dotenv from 'dotenv';
import mqtt from 'mqtt';
import {
  markSessionPaid,
  getSessionByReference,
  readSessions,
  writeSessions,
} from '../../shared/sessions.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const MERCHANT = process.env.MERCHANT_WALLET;
const BASE_SOL = Number(process.env.BASE_SOL || '0.001');
const BASE_SECONDS = Number(process.env.BASE_SECONDS || '5');
const MAX_SECONDS = Number(process.env.MAX_SECONDS || '30');
const MIN_SOL = Number(process.env.MIN_SOL || '0.001');
const TOPIC = process.env.MQTT_TOPIC_DISPENSE || 'thirst/device1/dispense';
const LAMPORTS = 1_000_000_000;
const POLL_MS = 12_000; // slow — avoid public RPC 429
const handled = new Set();

function must(n, v) {
  if (!v || /YourSolana|xxxx|your_/.test(v)) {
    console.error('Missing', n);
    process.exit(1);
  }
}
must('MERCHANT_WALLET', MERCHANT);
must('MQTT_SERVER', process.env.MQTT_SERVER);

async function rpc(method, params = []) {
  const urls = [process.env.SOLANA_RPC_URL, 'https://api.devnet.solana.com'].filter(Boolean);
  let last;
  for (const url of [...new Set(urls)]) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
        const { stdout } = await execFileAsync(
          'curl',
          ['-sS', '-m', '30', '-X', 'POST', url, '-H', 'Content-Type: application/json', '-d', body],
          { maxBuffer: 8 * 1024 * 1024 }
        );
        const parsed = JSON.parse(stdout);
        if (parsed.error) {
          last = new Error(parsed.error.message || JSON.stringify(parsed.error));
          if (/429|Too many|rate/i.test(last.message)) {
            await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
            continue;
          }
          throw last;
        }
        return parsed.result;
      } catch (e) {
        last = e;
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }
  throw last || new Error('rpc failed');
}

function credit(tx) {
  if (!tx?.meta || tx.meta.err) return null;
  const keys = (tx.transaction.message.accountKeys || []).map((k) =>
    typeof k === 'string' ? k : k.pubkey
  );
  const idx = keys.indexOf(MERCHANT);
  if (idx < 0) return null;
  const delta = (tx.meta.postBalances[idx] ?? 0) - (tx.meta.preBalances[idx] ?? 0);
  if (delta <= 0) return null;
  const sol = delta / LAMPORTS;
  if (sol + 1e-12 < MIN_SOL) return null;
  return sol;
}

function latestPending() {
  const data = readSessions();
  const now = Date.now();
  const pending = data.sessions
    .filter((s) => s.status === 'pending' && s.expiresAt > now)
    .sort((a, b) => b.createdAt - a.createdAt);
  const paid = data.sessions.filter((s) => s.status === 'paid').slice(-20);
  data.sessions = pending.length ? [pending[0], ...paid] : paid;
  writeSessions(data);
  return pending[0] || null;
}

function secondsFor(sol) {
  return Math.min(MAX_SECONDS, Math.max(1, Math.round((sol / BASE_SOL) * BASE_SECONDS)));
}

async function main() {
  const url = `mqtts://${process.env.MQTT_SERVER}:${process.env.MQTT_PORT || 8883}`;
  console.log('MQTT', url);
  const client = mqtt.connect(url, {
    username: process.env.MQTT_USER,
    password: process.env.MQTT_PASS,
    clientId: 'drink-' + Math.random().toString(16).slice(2, 8),
  });
  client.on('connect', () => console.log('MQTT connected'));
  client.on('error', (e) => console.error('MQTT', e.message));

  console.log('Watcher merchant', MERCHANT, 'poll every', POLL_MS / 1000, 's');

  // seed with retries
  for (let i = 0; i < 5; i++) {
    try {
      const recent = await rpc('getSignaturesForAddress', [MERCHANT, { limit: 25 }]);
      for (const s of recent || []) handled.add(s.signature);
      console.log('Seeded', handled.size, 'old signatures');
      break;
    } catch (e) {
      console.warn('seed retry', e.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }

  async function poll() {
    const session = latestPending();
    if (!session) return;
    try {
      const data = readSessions();
      for (const s of data.sessions || []) {
        if (s.status === 'paid' && s.signature) handled.add(s.signature); // used by paid session
      }
      const sigs = await rpc('getSignaturesForAddress', [MERCHANT, { limit: 6 }]);
      for (const item of (sigs || []).filter((s) => !s.err && !handled.has(s.signature)).reverse()) {
        handled.add(item.signature);
        await new Promise((r) => setTimeout(r, 800));
        const tx = await rpc('getTransaction', [
          item.signature,
          { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 },
        ]);
        const sol = credit(tx);
        if (sol == null) continue;
        if (item.blockTime != null && item.blockTime * 1000 < session.createdAt - 120000) continue;

        const cur = getSessionByReference(session.reference);
        if (!cur || cur.status !== 'pending') continue;

        markSessionPaid(session.reference, { signature: item.signature, solReceived: sol });
        const seconds = secondsFor(sol);
        const payload = JSON.stringify({
          seconds,
          sol,
          tx: item.signature,
          reference: session.reference,
          at: new Date().toISOString(),
        });
        console.log('PAID', sol, 'SOL → LED', seconds, 's');
        client.publish(TOPIC, payload, { qos: 1 });
        break;
      }
    } catch (e) {
      console.error('poll', e.message);
    }
  }

  setInterval(poll, POLL_MS);
  setTimeout(poll, 3000);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
