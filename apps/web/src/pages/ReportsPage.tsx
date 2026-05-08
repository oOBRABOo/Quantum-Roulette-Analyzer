import React from 'react';

export function ReportsPage() {
  return (
    <div className="container">
      <div className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Relatórios</div>
          <h1 className="h1">Operação, desempenho e leitura histórica</h1>
          <p className="lead">Área preparada para consolidar sinais, resultados, sessões, mesas mais produtivas e performance operacional por estratégia.</p>
        </div>
      </div>
      <div className="grid grid-3">
        <div className="card"><div className="label">Win rate</div><div className="value-strong">31.9%</div><div className="muted">Exemplo de card premium.</div></div>
        <div className="card"><div className="label">Melhor estratégia</div><div className="value-medium">Fusion Compacta 5</div><div className="muted">Baseada na leitura viva atual.</div></div>
        <div className="card"><div className="label">Mesas analisadas</div><div className="value-strong">3</div><div className="muted">Painel preparado para expansão.</div></div>
      </div>
    </div>
  );
}
