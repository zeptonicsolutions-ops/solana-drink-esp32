import { NextRequest, NextResponse } from 'next/server';
import { Keypair } from '@solana/web3.js';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import mqtt from 'mqtt';
import { config as loadEnv } from 'dotenv';

const execFileAsync = promisify(execFile);

loadEnv({ path: path.resolve(process.cwd(), '../.env') });
loadEnv({ path: path.resolve(process.cwd(), '.env') });

const SESSIONS_PATH = path.resolve(process.cwd(), '../data/sessions.json');
const LAMPORTS = 1_000_000_000;

/** Avoid double MQTT if UI poll + watcher both see the same payment */
const mqttSentForTx = new Set<string>();

type Session = {
  id: string;
  reference: string;
  amountSol: number;
  seconds: number;
  status: 'pending' | 'paid';
  signature: string | null;
  solReceived: number | null;
  createdAt: number;
  expiresAt: number;
  paidAt?: number;
};

function readData(): { sessions: Session[] } {
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_PATH, 'utf8'));
  } catch {
    return { sessions: [] };
  }
}

function writeData(data: { sessions: Session[] }) {
  fs.mkdirSync(path.dirname(SESSIONS_PATH), { recursive: true });
  fs.writeFileSync(SESSIONS_PATH, JSON.stringify(data, null, 2));
}

async function rpc(method: string, params: unknown[] = []): Promise<unknown> {
  const urls = [
    process.env.SOLANA_RPC_URL,
    'https://api.devnet.solana.com',
  ].filter(Boolean) as string[];

  let last: Error | null = null;
  for (const url of urls) {
    try {
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
      const { stdout } = await execFileAsync(
        'curl',
        ['-sS', '-m', '20', '-X', 'POST', url, '-H', 'Content-Type: application/json', '-d', body],
        { maxBuffer: 8 * 1024 * 1024 }
      );
      const parsed = JSON.parse(stdout);
      if (parsed.error) {
        last = new Error(parsed.error.message || JSON.stringify(parsed.error));
        if (/429|rate|Too many/i.test(last.message)) continue;
        throw last;
      }
      return parsed.result;
    } catch (e) {
      last = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw last || new Error('rpc failed');
}

function keysOf(tx: {
  transaction?: { message?: { accountKeys?: Array<string | { pubkey: string }> } };
}): string[] {
  const keys = tx?.transaction?.message?.accountKeys || [];
  return keys.map((k) => (typeof k === 'string' ? k : k.pubkey));
}

/** Fire LED as soon as payment is confirmed — same moment as Thank You UI */
function publishDispenseNow(opts: {
  seconds: number;
  sol: number;
  signature: string;
  reference: string;
}): Promise<void> {
  if (mqttSentForTx.has(opts.signature)) return Promise.resolve();
  mqttSentForTx.add(opts.signature);

  const host = process.env.MQTT_SERVER;
  const user = process.env.MQTT_USER;
  const pass = process.env.MQTT_PASS;
  const topic = process.env.MQTT_TOPIC_DISPENSE || 'thirst/device1/dispense';
  const port = Number(process.env.MQTT_PORT || '8883');

  if (!host || !user || !pass) {
    console.warn('MQTT not configured — LED will not fire from API');
    return Promise.resolve();
  }

  const payload = JSON.stringify({
    seconds: opts.seconds,
    sol: opts.sol,
    tx: opts.signature,
    reference: opts.reference,
    at: new Date().toISOString(),
    source: 'pay-api',
  });

  return new Promise((resolve) => {
    const client = mqtt.connect(`mqtts://${host}:${port}`, {
      username: user,
      password: pass,
      clientId: `pay-api-${Math.random().toString(16).slice(2, 8)}`,
      connectTimeout: 8000,
    });

    const done = (msg?: string) => {
      if (msg) console.warn(msg);
      try {
        client.end(true);
      } catch {
        /* ignore */
      }
      resolve();
    };

    const t = setTimeout(() => done('MQTT publish timeout'), 10000);

    client.on('connect', () => {
      client.publish(topic, payload, { qos: 1 }, (err) => {
        clearTimeout(t);
        if (err) done('MQTT publish error: ' + err.message);
        else {
          console.log('💡 MQTT dispense (instant with UI):', payload);
          done();
        }
      });
    });
    client.on('error', (e) => {
      clearTimeout(t);
      done('MQTT error: ' + e.message);
    });
  });
}

async function tryDetectPayment(session: Session, allSessions: Session[]): Promise<Session> {
  if (session.status !== 'pending') return session;

  const merchant = process.env.MERCHANT_WALLET;
  if (!merchant) return session;

  const minSol = Number(process.env.MIN_SOL || process.env.BASE_SOL || '0.001');
  // Only txs AFTER this order started (5s clock skew). Do NOT re-use older payments.
  const sinceSec = Math.floor(session.createdAt / 1000) - 5;
  const usedSigs = new Set(
    allSessions.filter((s) => s.status === 'paid' && s.signature).map((s) => s.signature as string)
  );

  // Single merchant poll (fast path — plain transfer or pay with/without reference)
  try {
    const sigs = (await rpc('getSignaturesForAddress', [
      merchant,
      { limit: 8 },
    ])) as Array<{ signature: string; err: unknown; blockTime?: number }>;

    for (const s of sigs || []) {
      if (s.err) continue;
      if (usedSigs.has(s.signature)) continue; // already counted for another order
      if (s.blockTime != null && s.blockTime < sinceSec) continue;

      const tx = (await rpc('getTransaction', [
        s.signature,
        { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 },
      ])) as {
        meta?: { err?: unknown; preBalances: number[]; postBalances: number[] };
        transaction?: { message?: { accountKeys?: Array<string | { pubkey: string }> } };
      };
      if (!tx?.meta || tx.meta.err) continue;

      const keys = keysOf(tx);
      const idx = keys.indexOf(merchant);
      if (idx < 0) continue;

      const delta = (tx.meta.postBalances[idx] ?? 0) - (tx.meta.preBalances[idx] ?? 0);
      if (delta <= 0) continue;

      const sol = delta / LAMPORTS;
      if (sol + 1e-12 < minSol) continue;
      if (sol + 1e-9 < session.amountSol * 0.5) continue;

      session.status = 'paid';
      session.signature = s.signature;
      session.solReceived = sol;
      session.paidAt = Date.now();

      const seconds = Math.min(
        Number(process.env.MAX_SECONDS || 30),
        Math.max(
          1,
          Math.round(
            (sol / Number(process.env.BASE_SOL || 0.001)) *
              Number(process.env.BASE_SECONDS || 5)
          )
        )
      );
      session.seconds = seconds;

      // LED immediately — do not wait for the slow background watcher
      await publishDispenseNow({
        seconds,
        sol,
        signature: s.signature,
        reference: session.reference,
      });

      return session;
    }
  } catch (e) {
    console.warn('detect payment', e instanceof Error ? e.message : e);
  }

  return session;
}

export async function POST() {
  const amountSol = Number(process.env.BASE_SOL || '0.001');
  const baseSeconds = Number(process.env.BASE_SECONDS || '5');
  const maxSeconds = Number(process.env.MAX_SECONDS || '30');

  const reference = Keypair.generate().publicKey.toBase58();
  const now = Date.now();
  const data = readData();

  // One open order only
  data.sessions = data.sessions.filter((s) => s.status === 'paid').slice(-30);

  const session: Session = {
    id: reference.slice(0, 12),
    reference,
    amountSol,
    seconds: Math.min(maxSeconds, baseSeconds),
    status: 'pending',
    signature: null,
    solReceived: null,
    createdAt: now,
    expiresAt: now + 15 * 60 * 1000,
  };
  data.sessions.push(session);
  writeData(data);

  return NextResponse.json({
    reference: session.reference,
    amountSol: session.amountSol,
    seconds: session.seconds,
    expiresAt: session.expiresAt,
    merchant: process.env.MERCHANT_WALLET,
    cluster: process.env.SOLANA_CLUSTER || 'devnet',
  });
}

export async function GET(request: NextRequest) {
  const reference = request.nextUrl.searchParams.get('reference');
  if (!reference) {
    return NextResponse.json({ error: 'reference required' }, { status: 400 });
  }

  const data = readData();
  let session = data.sessions.find((s) => s.reference === reference);
  if (!session) {
    return NextResponse.json({ error: 'session not found', status: 'missing' }, { status: 404 });
  }

  if (session.status === 'pending') {
    const updated = await tryDetectPayment({ ...session }, data.sessions);
    if (updated.status === 'paid') {
      const idx = data.sessions.findIndex((s) => s.reference === reference);
      if (idx >= 0) {
        data.sessions[idx] = updated;
        writeData(data);
      }
      session = updated;
    }
  }

  return NextResponse.json({
    status: session.status,
    reference: session.reference,
    amountSol: session.amountSol,
    seconds: session.seconds,
    signature: session.signature,
    solReceived: session.solReceived,
    expiresAt: session.expiresAt,
    explorer: session.signature
      ? `https://explorer.solana.com/tx/${session.signature}?cluster=${
          process.env.SOLANA_CLUSTER || 'devnet'
        }`
      : null,
  });
}
