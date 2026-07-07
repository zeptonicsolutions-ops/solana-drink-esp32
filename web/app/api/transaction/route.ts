import { NextRequest, NextResponse } from 'next/server';
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import path from 'path';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(process.cwd(), '../.env') });
loadEnv({ path: path.resolve(process.cwd(), '.env') });

function getMerchant(): PublicKey {
  const raw = process.env.MERCHANT_WALLET;
  if (!raw || raw.includes('YourSolana')) {
    throw new Error('MERCHANT_WALLET is not set in .env');
  }
  return new PublicKey(raw);
}

function getRpc(): string {
  return process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
}

function getCluster(): string {
  return process.env.SOLANA_CLUSTER || 'devnet';
}

/** Solana Pay transaction-request: wallet POSTs { account } and gets a tx to sign */
export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const amount = searchParams.get('amount') || process.env.BASE_SOL || '0.001';
    const instruction = searchParams.get('instruction') || 'Drink dispense payment';

    const body = await request.json();
    const account = body?.account as string | undefined;
    if (!account) {
      return NextResponse.json({ error: 'Missing account' }, { status: 400 });
    }

    const merchant = getMerchant();
    const connection = new Connection(getRpc(), 'confirmed');
    const sender = new PublicKey(account);
    const lamports = Math.round(parseFloat(amount) * LAMPORTS_PER_SOL);

    if (!Number.isFinite(lamports) || lamports <= 0) {
      return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
    }

    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: sender,
        toPubkey: merchant,
        lamports,
      })
    );

    const { blockhash } = await connection.getLatestBlockhash();
    transaction.recentBlockhash = blockhash;
    transaction.feePayer = sender;

    const serialized = transaction.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });

    return NextResponse.json({
      transaction: serialized.toString('base64'),
      message: `${instruction} — ${amount} SOL`,
      cluster: getCluster(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to build transaction';
    console.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** Solana Pay label/icon metadata */
export async function GET() {
  try {
    const amount = process.env.BASE_SOL || '0.001';
    return NextResponse.json({
      label: 'Solana Drink 💧',
      icon: 'https://solana.com/src/img/branding/solanaLogoMark.svg',
      amount,
      cluster: getCluster(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
