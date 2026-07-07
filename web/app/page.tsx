'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [loadingOrder, setLoadingOrder] = useState(true);

  // Ignore poll results for any order other than the active one
  const activeRef = useRef<string | null>(null);
  const paidSigRef = useRef<string | null>(null);

  const startOrder = useCallback(async () => {
    // Clear BOTH first — otherwise the old paid session is polled again
    // and the Thank You screen comes back (feels like a double-click).
    setPaid(null);
    setSession(null);
    activeRef.current = null;
    paidSigRef.current = null;
    setError(null);
    setLoadingOrder(true);
    setStatus('Creating unique order…');

    try {
      const res = await fetch('/api/pay-session', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create order');
      if (!data.merchant) throw new Error('Merchant wallet not configured on server');

      const next: SessionInfo = {
        reference: data.reference,
        amountSol: data.amountSol,
        seconds: data.seconds,
        merchant: data.merchant,
      };
      activeRef.current = next.reference;
      setSession(next);
      setStatus('Waiting for payment…');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start order');
      setStatus('Error starting order');
    } finally {
      setLoadingOrder(false);
    }
  }, []);

  useEffect(() => {
    startOrder();
  }, [startOrder]);

  useEffect(() => {
    if (!session || paid || loadingOrder) return;

    const watching = session.reference;
    let cancelled = false;

    const poll = async () => {
      // Stale poll after "Pay again" started a new order
      if (activeRef.current !== watching) return;

      try {
        const res = await fetch(
          `/api/pay-session?reference=${encodeURIComponent(watching)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (cancelled || activeRef.current !== watching) return;

        if (data.status === 'paid' && data.signature) {
          // Only transition to Thank You once per payment signature
          if (paidSigRef.current === data.signature) return;
          paidSigRef.current = data.signature;
          setPaid({
            sol: Number(data.solReceived || session.amountSol),
            signature: data.signature,
            explorer: data.explorer,
            seconds: String(data.seconds || session.seconds || BASE_SECONDS),
          });
          setStatus('Payment received!');
        } else if (data.status !== 'paid') {
          setStatus('Listening for payment…');
        }
      } catch {
        if (!cancelled && activeRef.current === watching) {
          setStatus('Checking payment…');
        }
      }
    };

    poll();
    const id = setInterval(poll, 1500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [session, paid, loadingOrder]);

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
          Pay · thank you · LED pour
        </p>
      </header>

      {paid ? (
        <ThankYou
          key={paid.signature || 'paid'}
          sol={paid.sol}
          seconds={paid.seconds}
          signature={paid.signature}
          explorer={paid.explorer || undefined}
          onAgain={startOrder}
          loading={loadingOrder}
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
          </section>

          {error && (
            <p style={{ color: '#fca5a5', fontSize: 13, textAlign: 'center' }}>{error}</p>
          )}

          {loadingOrder || !session ? (
            <p style={{ textAlign: 'center', color: '#94a3b8' }}>Preparing order…</p>
          ) : (
            <PayQR
              amount={String(session.amountSol)}
              instruction="Pay this order for your drink"
              reference={session.reference}
              merchant={session.merchant}
              onStatus={setStatus}
            />
          )}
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
