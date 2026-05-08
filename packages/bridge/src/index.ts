import type { BridgeBootstrapPayload, BridgeSessionPayload, BridgeSpinPayload } from '@qra/shared';

export interface NormalizedResultEvent {
  provider: string;
  tableId: string;
  number: number;
  gameId?: string | null;
  timestamp: string;
}

export function dedupeResults(events: NormalizedResultEvent[]) {
  const seen = new Set<string>();
  return events.filter(event => {
    const key = `${event.provider}:${event.tableId}:${event.gameId || 'nogame'}:${event.number}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function createBridgeClient(baseUrl = 'http://localhost:3333') {
  async function post<T>(path: string, body: unknown) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`Bridge API error ${res.status}`);
    return res.json() as Promise<T>;
  }

  return {
    postSession(payload: BridgeSessionPayload) {
      return post('/bridge/session', payload);
    },
    postBootstrap(payload: BridgeBootstrapPayload) {
      return post('/bridge/bootstrap', payload);
    },
    postSpin(payload: BridgeSpinPayload) {
      return post('/bridge/spin', payload);
    }
  };
}
