import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';

export function AdminUsersPage() {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => { api('/admin/users').then((r) => setItems(r.items)).catch(() => {}); }, []);
  return (
    <div className="container">
      <div className="hero"><div><div className="eyebrow">Clientes</div><h1 className="h1">Usuários e acesso</h1></div></div>
      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nome</th><th>Email</th><th>Status</th><th>Plano</th></tr></thead>
            <tbody>{items.map(i => <tr key={i.id}><td>{i.name}</td><td>{i.email}</td><td>{i.status}</td><td>{i.plan}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
