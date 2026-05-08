import React, { useEffect, useState } from 'react';
import { MetricCard } from '@qra/ui';
import { api } from '../lib/api';

export function AdminDashboardPage() {
  const [data, setData] = useState<any>(null);
  useEffect(() => { api('/admin/overview').then((r) => setData(r.data)).catch(() => {}); }, []);

  return (
    <div className="container">
      <div className="hero">
        <div>
          <div className="eyebrow">Administração comercial</div>
          <h1 className="h1">Painel premium de gestão</h1>
          <p className="muted">Controle usuários, planos, assinaturas e visão executiva do produto comercial.</p>
        </div>
        <span className="badge">Modo admin ativo</span>
      </div>
      {!data ? (
        <div className="card">Carregando...</div>
      ) : (
        <>
          <div className="grid grid-3">
            <MetricCard label="Usuários" value={data.users} />
            <MetricCard label="Assinaturas" value={data.activeSubscriptions} />
            <MetricCard label="Receita" value={`R$ ${data.monthlyRevenue}`} />
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="h2">Resumo executivo</div>
            <p className="muted">A plataforma já está estruturada para usuários, planos, legado integrado e evolução do produto para monetização real.</p>
          </div>
        </>
      )}
    </div>
  );
}
