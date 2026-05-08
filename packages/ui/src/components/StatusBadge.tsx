import React from 'react';

type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

const toneStyles: Record<Tone, { background: string; border: string; dot: string; color: string }> = {
  success: {
    background: 'rgba(52,211,153,.08)',
    border: 'rgba(52,211,153,.2)',
    dot: '#34d399',
    color: '#d8fff1'
  },
  info: {
    background: 'rgba(96,165,250,.08)',
    border: 'rgba(96,165,250,.2)',
    dot: '#60a5fa',
    color: '#e3f2ff'
  },
  warning: {
    background: 'rgba(251,191,36,.08)',
    border: 'rgba(251,191,36,.2)',
    dot: '#fbbf24',
    color: '#fff6da'
  },
  danger: {
    background: 'rgba(244,63,94,.08)',
    border: 'rgba(244,63,94,.2)',
    dot: '#f43f5e',
    color: '#ffe3e8'
  },
  neutral: {
    background: 'rgba(255,255,255,.04)',
    border: 'rgba(125,147,196,.14)',
    dot: '#94a3b8',
    color: '#dce7f8'
  }
};

export function StatusBadge({ label, tone = 'neutral', pulse = false }: { label: string; tone?: Tone; pulse?: boolean }) {
  const style = toneStyles[tone];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        borderRadius: 999,
        padding: '8px 12px',
        background: style.background,
        border: `1px solid ${style.border}`,
        color: style.color,
        fontSize: 13,
        whiteSpace: 'nowrap'
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: 999,
          background: style.dot,
          boxShadow: pulse ? `0 0 0 0 ${style.dot}66` : undefined,
          animation: pulse ? 'qraPulse 1.8s infinite' : undefined
        }}
      />
      {label}
    </span>
  );
}
