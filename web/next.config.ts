import type { NextConfig } from 'next';
import path from 'path';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(__dirname, '../.env') });

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BASE_SOL: process.env.BASE_SOL || '0.001',
    NEXT_PUBLIC_BASE_SECONDS: process.env.BASE_SECONDS || '5',
    NEXT_PUBLIC_SOLANA_CLUSTER: process.env.SOLANA_CLUSTER || 'devnet',
    // Public receive address only — required for transfer QR (safe to expose)
    NEXT_PUBLIC_MERCHANT_WALLET: process.env.MERCHANT_WALLET || '',
  },
};

export default nextConfig;
