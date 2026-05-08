import React from 'react';

export function BillingPage() {
  return (
    <div className="container">
      <div className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Plano e assinatura</div>
          <h1 className="h1">Camada comercial pronta para monetização</h1>
          <p className="lead">Área preparada para planos, assinatura, licenciamento, dispositivos e evolução futura do faturamento do produto.</p>
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        {[
          ['Start', 'Acesso inicial ao painel e sincronização básica.'],
          ['Pro', 'Leitura avançada, mesas e estratégias operacionais.'],
          ['Premium', 'Legacy integrado, leitura premium e expansão futura.']
        ].map(([name, text], idx) => (
          <div key={name} className="card card-highlight">
            <div className="row space-between">
              <div className="h2">{name}</div>
              <span className={`badge ${idx === 2 ? 'success' : 'info'}`}>{idx === 2 ? 'Mais vendido' : 'Plano'}</span>
            </div>
            <p className="muted">{text}</p>
            <button className="button primary" style={{ marginTop: 12 }}>Selecionar</button>
          </div>
        ))}
      </div>
    </div>
  );
}
