import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';

export function AdminPlansPage() {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => { api('/plans').then((r) => setItems(r.items)).catch(() => {}); }, []);
  return (
    <div className="container">
      <div className="hero"><div><div className="eyebrow">Monetização</div><h1 className="h1">Planos comerciais</h1></div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        {items.map(p => (
          <div key={p.id} className="card">
            <div className="h2">{p.name}</div>
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-.03em' }}>R$ {p.price}</div>
            <div className="muted" style={{ marginTop: 6 }}>{p.billingCycle}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
