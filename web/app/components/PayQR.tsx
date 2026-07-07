'use client';

import { encodeURL, createQR } from '@solana/pay';
import { PublicKey } from '@solana/web3.js';
import BigNumber from 'bignumber.js';
import { FC, useEffect, useMemo, useRef, useState } from 'react';

type Props = {
  amount: string;
  instruction: string;
  reference: string;
  merchant: string;
  onStatus?: (msg: string) => void;
};

/** phantom = Solana Pay link (amount + Solana Drink label). address = plain Send fallback */
type PayMode = 'phantom' | 'address';

const PayQR: FC<Props> = ({ amount, instruction, reference, merchant, onStatus }) => {
  const qrRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'link' | 'addr' | null>(null);
  const [mode, setMode] = useState<PayMode>('phantom');

  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER || 'devnet';

  const solanaPayUrl = useMemo(() => {
    try {
      if (!merchant || !reference) return '';
      return encodeURL({
        recipient: new PublicKey(merchant),
        amount: new BigNumber(amount),
        reference: new PublicKey(reference),
        label: 'Solana Drink',
        message: instruction || 'Pay this order for your drink',
      }).toString();
    } catch {
      return '';
    }
  }, [merchant, reference, amount, instruction]);

  useEffect(() => {
    if (!merchant) {
      setError('Missing merchant address');
      return;
    }

    try {
      new PublicKey(merchant);

      const payload =
        mode === 'address'
          ? merchant
          : solanaPayUrl ||
            (() => {
              throw new Error('Could not build Solana Pay link');
            })();

      const qr = createQR(payload, 300, 'white', '#0f172a');
      qr.update({ type: 'canvas' });
      if (qrRef.current) {
        qrRef.current.innerHTML = '';
        qr.append(qrRef.current);
      }

      setError(null);
      onStatus?.(
        mode === 'phantom'
          ? 'Phantom: scan this Solana Pay QR — should show Solana Drink + amount'
          : 'Address QR — type amount manually (Solflare-style Send)'
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to build QR';
      setError(msg);
      onStatus?.(msg);
    }
  }, [mode, merchant, solanaPayUrl, amount, cluster, onStatus]);

  const copy = async (which: 'link' | 'addr') => {
    const text = which === 'addr' ? merchant : solanaPayUrl;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* ignore */
    }
  };

  const tab = (active: boolean): React.CSSProperties => ({
    flex: 1,
    padding: '0.55rem 0.4rem',
    borderRadius: 8,
    border: active ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.12)',
    background: active ? 'rgba(14,165,233,0.2)' : 'transparent',
    color: active ? '#e0f2fe' : '#94a3b8',
    fontSize: 12,
    fontWeight: 600,
  });

  return (
    <div
      style={{
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 16,
        padding: '1rem',
        textAlign: 'center',
      }}
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button type="button" style={tab(mode === 'phantom')} onClick={() => setMode('phantom')}>
          Phantom (drink pay)
        </button>
        <button type="button" style={tab(mode === 'address')} onClick={() => setMode('address')}>
          Address only
        </button>
      </div>

      <div
        style={{
          marginBottom: '0.85rem',
          padding: '0.85rem',
          borderRadius: 12,
          background: 'linear-gradient(145deg, rgba(14,165,233,0.18), rgba(34,197,94,0.12))',
          border: '1px solid rgba(125,211,252,0.3)',
        }}
      >
        <div style={{ fontSize: '1.75rem' }}>🍹</div>
        <p style={{ margin: '0.35rem 0 0', fontWeight: 800, fontSize: '1.25rem', color: '#f0fdf4' }}>
          Solana Drink
        </p>
        <p style={{ margin: '0.25rem 0 0', color: '#bbf7d0', fontSize: 13 }}>{instruction}</p>
        <p style={{ margin: '0.5rem 0 0', fontWeight: 800, fontSize: '1.5rem', color: '#7dd3fc' }}>
          {amount} SOL
        </p>
        <p style={{ margin: '0.2rem 0 0', fontSize: 11, color: '#94a3b8' }}>Network: {cluster}</p>
      </div>

      {error ? (
        <p style={{ color: '#fca5a5', fontSize: 13 }}>{error}</p>
      ) : (
        <div
          ref={qrRef}
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            background: '#fff',
            borderRadius: 12,
            padding: 12,
            minHeight: 320,
          }}
        />
      )}

      <div
        style={{
          marginTop: '1rem',
          padding: '0.85rem',
          background: 'rgba(167,139,250,0.12)',
          border: '1px solid rgba(167,139,250,0.35)',
          borderRadius: 12,
          textAlign: 'left',
          fontSize: 12,
          color: '#ddd6fe',
          lineHeight: 1.55,
        }}
      >
        <strong style={{ color: '#fff' }}>Phantom steps</strong>
        <ol style={{ margin: '0.4rem 0 0', paddingLeft: '1.15rem' }}>
          <li>
            Leave tab on <strong>Phantom (drink pay)</strong>
          </li>
          <li>
            Phantom → <strong>customer</strong> account → network <strong>{cluster}</strong>
          </li>
          <li>Need SOL on Devnet (faucet if empty)</li>
          <li>
            Scan this QR with Phantom’s <strong>camera / QR / Solana Pay</strong> flow — not always
            the same as plain “Send”
          </li>
          <li>
            You want a summary like <strong>Solana Drink</strong> + <strong>{amount} SOL</strong> →
            approve
          </li>
        </ol>
        <p style={{ margin: '0.5rem 0 0', color: '#fde68a', fontSize: 11 }}>
          If Phantom says “invalid address”, it’s using Send-as-address mode — try the purple scan /
          pay flow, or open the pay page on your phone and tap the button below.
        </p>
      </div>

      {solanaPayUrl && (
        <a
          href={solanaPayUrl}
          style={{
            display: 'block',
            marginTop: '0.85rem',
            padding: '0.9rem',
            borderRadius: 12,
            background: 'linear-gradient(90deg, #8b5cf6, #0ea5e9)',
            color: '#fff',
            fontWeight: 800,
            fontSize: 15,
            textDecoration: 'none',
          }}
        >
          Open drink payment in wallet
        </a>
      )}
      <p style={{ margin: '0.4rem 0 0', fontSize: 11, color: '#94a3b8' }}>
        Best on phone: open this page in the browser, tap the button (prefills amount + label).
      </p>

      <div style={{ display: 'flex', gap: 8, marginTop: '0.75rem' }}>
        <button
          type="button"
          onClick={() => copy('link')}
          style={{
            flex: 1,
            padding: '0.65rem',
            borderRadius: 10,
            border: '1px solid rgba(139,92,246,0.45)',
            background: 'rgba(139,92,246,0.15)',
            color: '#e9d5ff',
            fontWeight: 600,
            fontSize: 12,
          }}
        >
          {copied === 'link' ? 'Link copied!' : 'Copy pay link'}
        </button>
        <button
          type="button"
          onClick={() => copy('addr')}
          style={{
            flex: 1,
            padding: '0.65rem',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(0,0,0,0.25)',
            color: '#cbd5e1',
            fontWeight: 600,
            fontSize: 12,
          }}
        >
          {copied === 'addr' ? 'Address copied!' : 'Copy address'}
        </button>
      </div>
    </div>
  );
};

export default PayQR;
