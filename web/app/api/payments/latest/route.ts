import { NextRequest, NextResponse } from 'next/server';
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import path from 'path';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(process.cwd(), '../.env') });
loadEnv({ path: path.resolve(process.cwd(), '.env') });

/**
 * Poll for a new incoming SOL transfer to the merchant wallet.
 * Query: ?since=<unix_seconds>  — only payments with blockTime >= since
 *         (client passes time when pay screen opened so old txs are ignored)
 */
export async function GET(request: NextRequest) {
  try {
    const merchantRaw = process.env.MERCHANT_WALLET;
    if (!merchantRaw || merchantRaw.includes('YourSolana')) {
      return NextResponse.json({ error: 'MERCHANT_WALLET not set' }, { status: 500 });
    }

    const minSol = Number(process.env.MIN_SOL || process.env.BASE_SOL || '0.001');
    const rpc = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const sinceParam = request.nextUrl.searchParams.get('since');
    const since = sinceParam ? Number(sinceParam) : 0;

    const merchant = new PublicKey(merchantRaw);
    const connection = new Connection(rpc, 'confirmed');

    const sigs = await connection.getSignaturesForAddress(merchant, { limit: 15 });

    for (const item of sigs) {
      if (item.err) continue;
      if (since > 0 && item.blockTime != null && item.blockTime < since) continue;

      const tx = await connection.getParsedTransaction(item.signature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      });
      if (!tx?.meta) continue;

      const keys = tx.transaction.message.accountKeys.map((k) =>
        typeof k === 'string' ? k : k.pubkey.toBase58()
      );
      const idx = keys.indexOf(merchantRaw);
      if (idx < 0) continue;

      const delta = (tx.meta.postBalances[idx] ?? 0) - (tx.meta.preBalances[idx] ?? 0);
      if (delta <= 0) continue;

      const sol = delta / LAMPORTS_PER_SOL;
      if (sol + 1e-12 < minSol) continue;

      return NextResponse.json({
        found: true,
        signature: item.signature,
        sol,
        blockTime: item.blockTime,
        explorer: `https://explorer.solana.com/tx/${item.signature}?cluster=${
          process.env.SOLANA_CLUSTER || 'devnet'
        }`,
      });
    }

    return NextResponse.json({ found: false });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'payment poll failed';
    console.error(message);
    return NextResponse.json({ error: message, found: false }, { status: 500 });
  }
}
