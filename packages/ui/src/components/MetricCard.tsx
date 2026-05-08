import React from 'react';

export function MetricCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div
      style={{
        borderRadius: 24,
        border: '1px solid rgba(125,147,196,.14)',
        background: 'linear-gradient(180deg, rgba(21,29,47,.88), rgba(13,18,31,.82))',
        padding: 20,
        boxShadow: '0 20px 70px rgba(0,0,0,.24), inset 0 1px 0 rgba(255,255,255,.04)'
      }}
    >
      <div style={{ fontSize: 13, color: '#9aa5b9' }}>{label}</div>
      <div style={{ marginTop: 10, fontSize: 30, fontWeight: 800, letterSpacing: '-.03em', color: 'white' }}>{value}</div>
    </div>
  );
}
