import React from 'react';

function resolveTone(score: number) {
  if (score >= 80) return { fill: 'linear-gradient(90deg, #34d399, #6ef3d6)', label: 'Alta confiança' };
  if (score >= 60) return { fill: 'linear-gradient(90deg, #60a5fa, #5fa8ff)', label: 'Confiança moderada' };
  if (score >= 40) return { fill: 'linear-gradient(90deg, #fbbf24, #f59e0b)', label: 'Confiança observada' };
  return { fill: 'linear-gradient(90deg, #fb7185, #f43f5e)', label: 'Baixa confiança' };
}

export function ConfidenceBar({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(score)));
  const tone = resolveTone(pct);
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 13, color: '#9aa5b9' }}>Confiança do sinal</span>
        <strong style={{ color: 'white', fontSize: 14 }}>{pct}% • {tone.label}</strong>
      </div>
      <div style={{ height: 12, borderRadius: 999, overflow: 'hidden', background: 'rgba(255,255,255,.06)', border: '1px solid rgba(125,147,196,.12)' }}>
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: tone.fill, boxShadow: '0 8px 20px rgba(0,0,0,.2)' }} />
      </div>
    </div>
  );
}
