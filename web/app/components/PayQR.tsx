'use client';

import { encodeURL, createQR } from '@solana/pay';
import { PublicKey } from '@solana/web3.js';
import BigNumber from 'bignumber.js';
import { FC, useEffect, useRef, useState } from 'react';

type Props = {
  amount: string;
  instruction: string;
  /** Solana Pay reference — ties this QR to one drink order only */
  reference: string;
  merchant: string;
  onStatus?: (msg: string) => void;
};

/**
 * Solana Pay transfer QR with unique `reference`.
 * Only a wallet payment that includes this reference counts for the LED.
 * Plain manual Send (paste address only) will NOT trigger the drink.
 */
const PayQR: FC<Props> = ({ amount, instruction, reference, merchant, onStatus }) => {
  const qrRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [payLink, setPayLink] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER || 'devnet';

  useEffect(() => {
    if (!merchant || !reference) {
      setError('Missing merchant or session reference');
      return;
    }

    try {
      const recipient = new PublicKey(merchant);
      const refKey = new PublicKey(reference);

      const url = encodeURL({
        recipient,
        amount: new BigNumber(amount),
        reference: refKey,
        label: 'Solana Drink',
        message: instruction,
        memo: 'solana-drink-order',
      });

      const link = url.toString();
      setPayLink(link);
      console.log('Solana Pay URL (with order reference):', link);

      const qr = createQR(url, 300, 'white', '#0f172a');
      qr.update({ type: 'canvas' });

      if (qrRef.current) {
        qrRef.current.innerHTML = '';
        qr.append(qrRef.current);
      }

      setError(null);
      onStatus?.(`Order QR ready on ${cluster} — only this QR triggers the drink`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to build QR';
      setError(msg);
      onStatus?.(msg);
    }
  }, [amount, instruction, reference, merchant, cluster, onStatus]);

  const copyLink = async () => {
    if (!payLink) return;
    try {
      await navigator.clipboard.writeText(payLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      /* ignore */
    }
  };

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
      <p style={{ margin: '0 0 0.75rem', color: '#cbd5e1', fontSize: 14 }}>{instruction}</p>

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

      <p style={{ margin: '0.75rem 0 0', fontSize: 13, color: '#e2e8f0', fontWeight: 600 }}>
        {amount} SOL · {cluster}
      </p>

      <div
        style={{
          marginTop: '1rem',
          padding: '0.85rem',
          background: 'rgba(251,191,36,0.1)',
          border: '1px solid rgba(251,191,36,0.35)',
          borderRadius: 12,
          textAlign: 'left',
          fontSize: 12,
          color: '#fde68a',
          lineHeight: 1.5,
        }}
      >
        <strong style={{ color: '#fff' }}>Important</strong>
        <p style={{ margin: '0.4rem 0 0' }}>
          This QR is a <strong>unique order</strong>. Random SOL sent to your merchant wallet will{' '}
          <strong>not</strong> turn on the LED.
        </p>
        <p style={{ margin: '0.4rem 0 0' }}>
          Phantom: open the <strong>solana:</strong> link (copy below) or scan with a wallet that
          supports Solana Pay. Plain &quot;Send&quot; to the address alone is ignored on purpose.
        </p>
      </div>

      <button
        type="button"
        onClick={copyLink}
        style={{
          marginTop: '0.85rem',
          width: '100%',
          padding: '0.7rem',
          borderRadius: 10,
          border: '1px solid rgba(56,189,248,0.4)',
          background: 'rgba(14,165,233,0.15)',
          color: '#e0f2fe',
          fontWeight: 600,
          fontSize: 13,
        }}
      >
        {copiedLink ? 'Pay link copied!' : 'Copy Solana Pay link'}
      </button>

      <p
        style={{
          marginTop: '0.65rem',
          fontSize: 10,
          color: '#64748b',
          wordBreak: 'break-all',
          fontFamily: 'ui-monospace, monospace',
        }}
      >
        Order ref: {reference.slice(0, 8)}…{reference.slice(-6)}
      </p>
    </div>
  );
};

export default PayQR;
