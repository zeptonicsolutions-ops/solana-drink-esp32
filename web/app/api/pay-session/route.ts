import { NextRequest, NextResponse } from 'next/server';
import { Keypair } from '@solana/web3.js';
import fs from 'fs';
import path from 'path';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(process.cwd(), '../.env') });
loadEnv({ path: path.resolve(process.cwd(), '.env') });

const SESSIONS_PATH = path.resolve(process.cwd(), '../data/sessions.json');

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

/** Create a new pay session — QR must include this reference */
export async function POST() {
  const amountSol = Number(process.env.BASE_SOL || '0.001');
  const baseSeconds = Number(process.env.BASE_SECONDS || '5');
  const maxSeconds = Number(process.env.MAX_SECONDS || '30');

  const reference = Keypair.generate().publicKey.toBase58();
  const now = Date.now();
  const data = readData();

  // prune expired pending
  data.sessions = data.sessions.filter(
    (s) => !(s.status === 'pending' && s.expiresAt <= now)
  );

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

/** Poll session status by reference */
export async function GET(request: NextRequest) {
  const reference = request.nextUrl.searchParams.get('reference');
  if (!reference) {
    return NextResponse.json({ error: 'reference required' }, { status: 400 });
  }
  const data = readData();
  const session = data.sessions.find((s) => s.reference === reference);
  if (!session) {
    return NextResponse.json({ error: 'session not found', status: 'missing' }, { status: 404 });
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
