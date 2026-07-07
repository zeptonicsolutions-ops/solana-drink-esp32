'use client';

import { useCallback, useEffect, useState } from 'react';
import PayQR from './components/PayQR';
import ThankYou from './components/ThankYou';

const BASE_SOL = process.env.NEXT_PUBLIC_BASE_SOL || '0.001';
const BASE_SECONDS = process.env.NEXT_PUBLIC_BASE_SECONDS || '5';
const CLUSTER = process.env.NEXT_PUBLIC_SOLANA_CLUSTER || 'devnet';

type SessionInfo = {
  reference: string;
  amountSol: number;
  seconds: number;
  merchant: string;
};

type PaidInfo = {
  sol: number;
  signature: string;
  explorer?: string | null;
  seconds: string;
};

export default function Home() {
  const [status, setStatus] = useState('Starting order…');
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [paid, setPaid] = useState<PaidInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startOrder = useCallback(async () => {
    setPaid(null);
    setError(null);
    setStatus('Creating unique order…');
    try {
      const res = await fetch('/api/pay-session', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create order');
      if (!data.merchant) throw new Error('Merchant wallet not configured on server');

      setSession({
        reference: data.reference,
        amountSol: data.amountSol,
        seconds: data.seconds,
        merchant: data.merchant,
      });
      setStatus('Waiting for this order’s payment only…');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start order');
      setStatus('Error starting order');
    }
  }, []);

  useEffect(() => {
    startOrder();
  }, [startOrder]);

  // Poll only THIS order session (not all wallet activity)
  useEffect(() => {
    if (!session || paid) return;

    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/pay-session?reference=${encodeURIComponent(session.reference)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (cancelled) return;

        if (data.status === 'paid') {
          setPaid({
            sol: Number(data.solReceived || session.amountSol),
            signature: data.signature,
            explorer: data.explorer,
            seconds: String(data.seconds || session.seconds || BASE_SECONDS),
          });
          setStatus('Payment received for this order!');
        } else {
          setStatus('Listening for this order only (not random wallet transfers)…');
        }
      } catch {
        if (!cancelled) setStatus('Checking order status…');
      }
    };

    poll();
    const id = setInterval(poll, 2500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [session, paid]);

  return (
    <main
      style={{
        maxWidth: 440,
        margin: '0 auto',
        padding: '2.5rem 1.25rem 4rem',
      }}
    >
      <header style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
        <div style={{ fontSize: '3rem', lineHeight: 1 }}>💧</div>
        <h1 style={{ margin: '0.75rem 0 0.35rem', fontSize: '1.85rem', letterSpacing: '-0.02em' }}>
          Solana Drink
        </h1>
        <p style={{ margin: 0, color: '#9fb0c7', fontSize: '0.95rem' }}>
          One QR = one order = one pour
        </p>
      </header>

      {paid ? (
        <ThankYou
          sol={paid.sol}
          seconds={paid.seconds}
          signature={paid.signature}
          explorer={paid.explorer || undefined}
          onAgain={startOrder}
        />
      ) : (
        <>
          <section
            style={{
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 16,
              padding: '1.25rem',
              marginBottom: '1.25rem',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 12,
                textAlign: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#7dd3fc' }}>
                  {BASE_SOL} SOL
                </div>
                <div style={{ fontSize: 12, color: '#8b9cb3' }}>Price</div>
              </div>
              <div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#86efac' }}>
                  {BASE_SECONDS}s
                </div>
                <div style={{ fontSize: 12, color: '#8b9cb3' }}>Pour time</div>
              </div>
            </div>
            <p style={{ margin: '1rem 0 0', fontSize: 12, color: '#7a8ca3', textAlign: 'center' }}>
              Network: <strong style={{ color: '#cbd5e1' }}>{CLUSTER}</strong>
            </p>
            <p
              style={{
                margin: '0.75rem 0 0',
                fontSize: 12,
                color: '#fbbf24',
                textAlign: 'center',
              }}
            >
              ● Order-locked listening (not whole wallet)
            </p>
          </section>

          {error && (
            <p style={{ color: '#fca5a5', fontSize: 13, textAlign: 'center' }}>{error}</p>
          )}

          {session ? (
            <PayQR
              amount={String(session.amountSol)}
              instruction="Pay this order for your drink"
              reference={session.reference}
              merchant={session.merchant}
              onStatus={setStatus}
            />
          ) : (
            <p style={{ textAlign: 'center', color: '#94a3b8' }}>Preparing order…</p>
          )}

          <ol
            style={{
              marginTop: '1.5rem',
              padding: '1rem 1rem 1rem 2rem',
              background: 'rgba(255,255,255,0.03)',
              borderRadius: 12,
              color: '#b6c4d6',
              fontSize: 14,
              lineHeight: 1.6,
            }}
          >
            <li>Page creates a unique order (reference)</li>
            <li>Pay with Solana Pay QR / pay link only</li>
            <li>Thank you + LED only if that order is paid</li>
            <li>Other money to merchant wallet is ignored</li>
          </ol>
        </>
      )}

      {!paid && (
        <p
          style={{
            marginTop: '1rem',
            textAlign: 'center',
            fontSize: 13,
            color: '#8b9cb3',
          }}
        >
          {status}
        </p>
      )}
    </main>
  );
}
