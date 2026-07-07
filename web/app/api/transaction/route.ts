import { NextRequest, NextResponse } from 'next/server';
import {
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  LAMPORTS_PER_SOL,
  ComputeBudgetProgram,
} from '@solana/web3.js';
import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { config as loadEnv } from 'dotenv';

const execFileAsync = promisify(execFile);

loadEnv({ path: path.resolve(process.cwd(), '../.env') });
loadEnv({ path: path.resolve(process.cwd(), '.env') });

async function rpcCall(method: string, params: unknown[] = []): Promise<unknown> {
  const urls = [
    process.env.SOLANA_RPC_URL,
    'https://solana-devnet.api.onfinality.io/public',
    'https://api.devnet.solana.com',
  ].filter(Boolean) as string[];

  let lastErr: Error | null = null;

  for (const url of urls) {
    try {
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
      const { stdout } = await execFileAsync(
        'curl',
        ['-sS', '-m', '20', '-X', 'POST', url, '-H', 'Content-Type: application/json', '-d', body],
        { maxBuffer: 4 * 1024 * 1024 }
      );
      const parsed = JSON.parse(stdout);
      if (parsed.error) {
        const msg = parsed.error.message || JSON.stringify(parsed.error);
        lastErr = new Error(`${url}: ${msg}`);
        if (/429|rate|limit/i.test(msg)) continue;
        throw lastErr;
      }
      return parsed.result;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
      console.warn('RPC failed', url, lastErr.message);
    }
  }
  throw lastErr || new Error('All RPC endpoints failed');
}

function withCors(res: NextResponse) {
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.headers.set(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, Origin, solana-client, ngrok-skip-browser-warning'
  );
  res.headers.set('Access-Control-Max-Age', '86400');
  return res;
}

function json(data: unknown, status = 200) {
  return withCors(NextResponse.json(data, { status }));
}

function getMerchant(): PublicKey {
  const raw = process.env.MERCHANT_WALLET;
  if (!raw || raw.includes('YourSolana')) throw new Error('MERCHANT_WALLET is not set in .env');
  return new PublicKey(raw);
}

export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}

export async function GET() {
  // Keep response minimal — some wallets are picky
  return json({
    label: 'Solana Drink',
    icon: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png',
  });
}

export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const amountStr = searchParams.get('amount') || process.env.BASE_SOL || '0.001';
    const instruction =
      searchParams.get('instruction') || 'Pay this order for your drink';
    const referenceStr = searchParams.get('reference');

    let body: { account?: string } = {};
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }

    const account = body?.account;
    if (!account) return json({ error: 'Missing account' }, 400);

    const merchant = getMerchant();
    const sender = new PublicKey(account);
    const amountSol = Number(amountStr);
    if (!Number.isFinite(amountSol) || amountSol <= 0) {
      return json({ error: 'Invalid amount' }, 400);
    }
    const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);

    // Balance check — fee estimation fails hard if customer has no SOL
    try {
      const balRes = (await rpcCall('getBalance', [sender.toBase58()])) as {
        value?: number;
      };
      const bal = typeof balRes === 'number' ? balRes : balRes?.value;
      if (typeof bal === 'number' && bal < lamports + 10_000) {
        return json(
          {
            error: `Not enough Devnet SOL to pay. Need at least ${amountSol} SOL + fee. Your balance: ${(
              bal / LAMPORTS_PER_SOL
            ).toFixed(6)} SOL. Get free Devnet SOL: https://faucet.solana.com/ — and set Phantom network to Devnet.`,
          },
          400
        );
      }
    } catch (e) {
      console.warn('balance check skipped', e instanceof Error ? e.message : e);
    }

    // Compute budget first (helps some wallets estimate fees)
    const ixs: TransactionInstruction[] = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 50_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 }),
    ];

    const transferIx = SystemProgram.transfer({
      fromPubkey: sender,
      toPubkey: merchant,
      lamports,
    });

    if (referenceStr) {
      transferIx.keys.push({
        pubkey: new PublicKey(referenceStr),
        isSigner: false,
        isWritable: false,
      });
    }
    ixs.push(transferIx);

    const bhRes = (await rpcCall('getLatestBlockhash', [
      { commitment: 'confirmed' },
    ])) as { value?: { blockhash: string; lastValidBlockHeight: number } };

    const blockhash = bhRes?.value?.blockhash;
    const lastValidBlockHeight = bhRes?.value?.lastValidBlockHeight;
    if (!blockhash || lastValidBlockHeight == null) {
      throw new Error('RPC returned no blockhash — Devnet RPC busy, retry');
    }

    const transaction = new Transaction({
      feePayer: sender,
      blockhash,
      lastValidBlockHeight,
    }).add(...ixs);

    const serialized = transaction.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });
    const b64 = serialized.toString('base64');

    // Pre-simulate so Phantom is less likely to fail fee estimation on a bad tx
    try {
      const sim = (await rpcCall('simulateTransaction', [
        b64,
        {
          encoding: 'base64',
          sigVerify: false,
          replaceRecentBlockhash: true,
          commitment: 'confirmed',
        },
      ])) as { value?: { err?: unknown; fee?: number } };

      if (sim?.value?.err) {
        console.error('simulate err', sim.value.err);
        return json(
          {
            error: `Transaction would fail on Devnet: ${JSON.stringify(
              sim.value.err
            )}. Check Phantom is on Devnet and the paying wallet has enough SOL.`,
          },
          400
        );
      }
    } catch (e) {
      console.warn('simulate skipped', e instanceof Error ? e.message : e);
    }

    // Solana Pay: only these fields
    return json({
      transaction: b64,
      message: `${instruction} — ${amountStr} SOL (Devnet)`,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to build transaction';
    console.error('transaction POST error:', message);
    return json({ error: message }, 500);
  }
}
