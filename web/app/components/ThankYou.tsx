'use client';

import { FC } from 'react';

type Props = {
  sol: number;
  seconds: string;
  signature?: string;
  explorer?: string;
  onAgain: () => void;
  loading?: boolean;
};

const ThankYou: FC<Props> = ({ sol, seconds, signature, explorer, onAgain, loading }) => {
  return (
    <div
      className="thankyou-card"
      style={{
        textAlign: 'center',
        padding: '2rem 1.25rem',
        borderRadius: 20,
        background:
          'linear-gradient(160deg, rgba(34,197,94,0.18) 0%, rgba(14,165,233,0.12) 50%, rgba(255,255,255,0.04) 100%)',
        border: '1px solid rgba(134,239,172,0.35)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
      }}
    >
      <div className="thankyou-emoji" style={{ fontSize: '4rem', lineHeight: 1 }}>
        🍹
      </div>
      <h2
        style={{
          margin: '1rem 0 0.4rem',
          fontSize: '1.85rem',
          letterSpacing: '-0.02em',
          color: '#f0fdf4',
        }}
      >
        Thank you for paying!
      </h2>
      <p style={{ margin: 0, fontSize: '1.35rem', fontWeight: 600, color: '#86efac' }}>
        Enjoy your drink
      </p>
      <p style={{ margin: '1rem 0 0', color: '#cbd5e1', fontSize: 14, lineHeight: 1.5 }}>
        We received <strong style={{ color: '#7dd3fc' }}>{sol.toFixed(4)} SOL</strong>.
        <br />
        Your pour / LED runs for about <strong>{seconds}s</strong>.
      </p>

      {signature && (
        <p
          style={{
            margin: '1rem 0 0',
            fontSize: 11,
            color: '#64748b',
            wordBreak: 'break-all',
            fontFamily: 'ui-monospace, monospace',
          }}
        >
          {explorer ? (
            <a href={explorer} target="_blank" rel="noreferrer" style={{ color: '#38bdf8' }}>
              View on explorer
            </a>
          ) : (
            signature.slice(0, 20) + '…'
          )}
        </p>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!loading) onAgain();
        }}
        disabled={!!loading}
        style={{
          marginTop: '1.5rem',
          padding: '0.85rem 1.4rem',
          borderRadius: 12,
          border: 'none',
          background: loading
            ? 'rgba(148,163,184,0.5)'
            : 'linear-gradient(90deg, #0ea5e9, #22c55e)',
          color: '#fff',
          fontWeight: 700,
          fontSize: 15,
          width: '100%',
          opacity: loading ? 0.8 : 1,
          cursor: loading ? 'wait' : 'pointer',
        }}
      >
        {loading ? 'Starting new order…' : 'Pay again / next customer'}
      </button>
    </div>
  );
};

export default ThankYou;
