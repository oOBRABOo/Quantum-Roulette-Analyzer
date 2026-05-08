const http = require('http');
const { URL } = require('url');

const PORT = process.env.ROULETTE_BRIDGE_PORT || 17333;
const MAX_EVENTS = 8000;
const MAX_PROBES_PER_TABLE = 60;
const MAX_PROBE_PREVIEW = 1800;

let eventId = 0;
const events = [];
const sessionsByTable = Object.create(null);
const bootstrapsByTable = Object.create(null);
const lastSpinByTable = Object.create(null);
const probesByTable = Object.create(null);
const learningByTable = Object.create(null);

function nowIso() {
  return new Date().toISOString();
}

function safeNum(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 4e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function normalizedTableId(value) {
  const text = String(value || '').trim();
  return text || null;
}

function clipText(value, max = MAX_PROBE_PREVIEW) {
  const text = String(value || '');
  return text.length > max ? text.slice(0, max) : text;
}

function getAgeMs(lastSeenAt) {
  return lastSeenAt ? Date.now() - new Date(lastSeenAt).getTime() : Infinity;
}

function sessionStatus(tableId) {
  const session = sessionsByTable[tableId] || null;
  if (!session) return null;
  const ageMs = getAgeMs(session.lastSeenAt);
  return {
    ...session,
    online: ageMs < 45000,
    ageMs
  };
}

function upsertSession(tableId, patch) {
  const current = sessionsByTable[tableId] || {
    tableId,
    wss: '',
    pageUrl: '',
    source: 'session-bridge',
    provider: 'generic',
    lastSeenAt: null
  };
  sessionsByTable[tableId] = {
    ...current,
    ...patch,
    tableId,
    lastSeenAt: nowIso()
  };
  return sessionStatus(tableId);
}

function pushEvent(evt) {
  eventId += 1;
  events.push({ id: eventId, receivedAt: nowIso(), ...evt });
  if (events.length > MAX_EVENTS) {
    events.splice(0, events.length - MAX_EVENTS);
  }
}

function ensureLearningProfile(tableId) {
  if (!learningByTable[tableId]) {
    learningByTable[tableId] = {
      tableId,
      updatedAt: null,
      samples: 0,
      messageTypes: Object.create(null),
      numberPaths: Object.create(null),
      historyPaths: Object.create(null),
      signatures: Object.create(null),
      lastExtractedNumber: null,
      lastHistoryCount: 0
    };
  }
  return learningByTable[tableId];
}

function mergeLearningBucket(bucket, items, kind) {
  if (!Array.isArray(items)) return;
  items.forEach((item, index) => {
    const path = normalizedTableId(item?.path);
    if (!path) return;
    const current = bucket[path] || {
      path,
      hits: 0,
      score: 0,
      bestRank: Infinity,
      lastSeenAt: null,
      lastValue: null,
      lastCount: 0,
      kind
    };
    current.hits += Math.max(1, safeNum(item?.hits, 0));
    current.score += safeNum(item?.score, 0);
    current.bestRank = Math.min(current.bestRank, index + 1);
    current.lastSeenAt = nowIso();
    if (item?.lastValue != null) current.lastValue = item.lastValue;
    if (item?.count != null) current.lastCount = safeNum(item.count, 0);
    bucket[path] = current;
  });
}

function normalizeLearningProfile(tableId) {
  const profile = learningByTable[tableId] || null;
  if (!profile) {
    return {
      ok: true,
      tableId,
      updatedAt: null,
      samples: 0,
      lastExtractedNumber: null,
      lastHistoryCount: 0,
      messageTypes: [],
      numberPaths: [],
      historyPaths: [],
      signatures: []
    };
  }
  const sortEntries = bucket => Object.values(bucket || {}).sort((a, b) => {
    const scoreDelta = safeNum(b.score) - safeNum(a.score);
    if (scoreDelta) return scoreDelta;
    const hitsDelta = safeNum(b.hits) - safeNum(a.hits);
    if (hitsDelta) return hitsDelta;
    return safeNum(a.bestRank, 9999) - safeNum(b.bestRank, 9999);
  });
  return {
    ok: true,
    tableId,
    updatedAt: profile.updatedAt,
    samples: profile.samples,
    lastExtractedNumber: profile.lastExtractedNumber,
    lastHistoryCount: profile.lastHistoryCount,
    messageTypes: sortEntries(profile.messageTypes).slice(0, 8),
    numberPaths: sortEntries(profile.numberPaths).slice(0, 8),
    historyPaths: sortEntries(profile.historyPaths).slice(0, 8),
    signatures: sortEntries(profile.signatures).slice(0, 8)
  };
}

function registerProbe(tableId, body = {}) {
  const preview = clipText(body.rawPreview || '');
  const probe = {
    ok: true,
    tableId,
    provider: body.provider || sessionStatus(tableId)?.provider || 'generic',
    wss: body.wss || sessionStatus(tableId)?.wss || '',
    reason: body.reason || 'sample',
    messageType: body.messageType || body.type || 'unknown',
    topic: body.topic || '',
    signature: clipText(body.signature || '', 300),
    timestamp: body.timestamp || nowIso(),
    gameId: body.gameId || null,
    extractedNumber: Number.isInteger(Number(body.extractedNumber)) ? Number(body.extractedNumber) : null,
    recentResultsCount: safeNum(body.recentResultsCount, 0),
    numberCandidates: Array.isArray(body.numberCandidates) ? body.numberCandidates.slice(0, 6) : [],
    historyCandidates: Array.isArray(body.historyCandidates) ? body.historyCandidates.slice(0, 6) : [],
    rawPreview: preview
  };
  if (!probesByTable[tableId]) probesByTable[tableId] = [];
  probesByTable[tableId].unshift(probe);
  if (probesByTable[tableId].length > MAX_PROBES_PER_TABLE) {
    probesByTable[tableId].splice(MAX_PROBES_PER_TABLE);
  }

  const learning = ensureLearningProfile(tableId);
  learning.samples += 1;
  learning.updatedAt = nowIso();
  if (probe.extractedNumber != null) learning.lastExtractedNumber = probe.extractedNumber;
  if (probe.recentResultsCount) learning.lastHistoryCount = probe.recentResultsCount;

  if (probe.messageType) {
    mergeLearningBucket(learning.messageTypes, [{
      path: probe.messageType,
      hits: 1,
      score: 20,
      lastValue: probe.topic || null
    }], 'messageType');
  }
  if (probe.signature) {
    mergeLearningBucket(learning.signatures, [{
      path: probe.signature,
      hits: 1,
      score: probe.reason === 'hit' ? 16 : probe.reason === 'new-signature' ? 10 : 4,
      lastValue: probe.messageType || null
    }], 'signature');
  }
  mergeLearningBucket(learning.numberPaths, body.learning?.numberPaths || probe.numberCandidates, 'numberPath');
  mergeLearningBucket(learning.historyPaths, body.learning?.historyPaths || probe.historyCandidates, 'historyPath');

  upsertSession(tableId, {
    provider: probe.provider,
    wss: body.wss || sessionStatus(tableId)?.wss || '',
    pageUrl: body.pageUrl || sessionStatus(tableId)?.pageUrl || '',
    source: body.source || 'bridge-probe'
  });

  return probe;
}

function getKnownTableIds() {
  return new Set([
    ...Object.keys(sessionsByTable),
    ...Object.keys(bootstrapsByTable),
    ...Object.keys(lastSpinByTable),
    ...Object.keys(probesByTable),
    ...Object.keys(learningByTable)
  ]);
}

function listTables() {
  const tableIds = getKnownTableIds();

  return [...tableIds].map(tableId => {
    const session = sessionStatus(tableId) || {
      tableId,
      wss: '',
      pageUrl: '',
      source: 'bridge',
      provider: 'generic',
      lastSeenAt: null,
      online: false,
      ageMs: Infinity
    };
    const bootstrap = bootstrapsByTable[tableId] || null;
    const spin = lastSpinByTable[tableId] || null;
    const probes = probesByTable[tableId] || [];
    const learning = learningByTable[tableId] || null;
    return {
      tableId,
      online: session.online,
      lastSeenAt: session.lastSeenAt,
      ageMs: session.ageMs,
      pageUrl: session.pageUrl || '',
      wss: session.wss || '',
      source: session.source || 'bridge',
      provider: session.provider || 'generic',
      bootstrapCount: Array.isArray(bootstrap?.recentResults) ? bootstrap.recentResults.length : 0,
      bootstrapLastGameId: bootstrap?.lastGameId || null,
      lastSpinNumber: spin?.number ?? null,
      lastSpinAt: spin?.timestamp || null,
      probeCount: probes.length,
      lastProbeAt: probes[0]?.timestamp || null,
      learningSamples: safeNum(learning?.samples, 0)
    };
  }).sort((a, b) => {
    const onlineDelta = Number(b.online) - Number(a.online);
    if (onlineDelta) return onlineDelta;
    return (new Date(b.lastSeenAt || 0)).getTime() - (new Date(a.lastSeenAt || 0)).getTime();
  });
}

function buildSnapshot() {
  const tableMeta = listTables();
  const metaByTable = Object.create(null);
  tableMeta.forEach(item => {
    metaByTable[item.tableId] = item;
  });

  const tables = [...getKnownTableIds()].map(tableId => ({
    tableId,
    meta: metaByTable[tableId] || null,
    session: sessionStatus(tableId) || null,
    bootstrap: bootstrapsByTable[tableId] || null,
    spin: lastSpinByTable[tableId] || null,
    probe: {
      count: (probesByTable[tableId] || []).length,
      latest: (probesByTable[tableId] || [])[0] || null,
      learning: normalizeLearningProfile(tableId)
    }
  }));

  return {
    ok: true,
    generatedAt: nowIso(),
    lastEventId: eventId,
    tables
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, { ok: true });

  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const tableId = normalizedTableId(url.searchParams.get('tableId'));

  if (req.method === 'GET' && url.pathname === '/health') {
    if (tableId) {
      const session = sessionStatus(tableId);
      return send(res, 200, {
        ok: true,
        port: PORT,
        tableId,
        online: !!session?.online,
        lastSeenAt: session?.lastSeenAt || null,
        activeTables: listTables().length
      });
    }

    const tables = listTables();
    const onlineTables = tables.filter(item => item.online);
    const lastSeenAt = tables.length ? tables[0].lastSeenAt : null;
    return send(res, 200, {
      ok: true,
      port: PORT,
      online: onlineTables.length > 0,
      onlineTables: onlineTables.length,
      activeTables: tables.length,
      lastSeenAt
    });
  }

  if (req.method === 'GET' && url.pathname === '/tables') {
    return send(res, 200, { ok: true, tables: listTables() });
  }

  if (req.method === 'GET' && url.pathname === '/snapshot') {
    return send(res, 200, buildSnapshot());
  }

  if (req.method === 'GET' && url.pathname === '/session') {
    if (tableId) {
      return send(res, 200, sessionStatus(tableId) || {
        tableId,
        online: false,
        wss: '',
        pageUrl: '',
        source: 'bridge',
        provider: 'generic',
        lastSeenAt: null,
        ageMs: Infinity
      });
    }
    return send(res, 200, { ok: true, tables: listTables() });
  }

  if (req.method === 'GET' && url.pathname === '/bootstrap') {
    if (tableId) {
      const bootstrap = bootstrapsByTable[tableId] || null;
      return send(res, 200, bootstrap || {
        ok: true,
        tableId,
        recentResults: [],
        count: 0,
        updatedAt: null,
        lastGameId: null
      });
    }
    return send(res, 200, { ok: true, tables: Object.values(bootstrapsByTable) });
  }

  if (req.method === 'GET' && url.pathname === '/spin') {
    if (tableId) {
      return send(res, 200, lastSpinByTable[tableId] || { ok: true, tableId, number: null, gameId: null, timestamp: null });
    }
    return send(res, 200, { ok: true, tables: Object.values(lastSpinByTable) });
  }

  if (req.method === 'GET' && url.pathname === '/events') {
    const since = Number(url.searchParams.get('since') || 0);
    const filtered = events.filter(evt => evt.id > since && (!tableId || evt.tableId === tableId));
    return send(res, 200, { ok: true, events: filtered });
  }

  if (req.method === 'GET' && url.pathname === '/probe') {
    const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit') || 8)));
    if (tableId) {
      return send(res, 200, {
        ok: true,
        tableId,
        probeCount: (probesByTable[tableId] || []).length,
        probes: (probesByTable[tableId] || []).slice(0, limit),
        learning: normalizeLearningProfile(tableId)
      });
    }
    const tables = listTables().map(meta => ({
      tableId: meta.tableId,
      provider: meta.provider,
      probeCount: meta.probeCount,
      lastProbeAt: meta.lastProbeAt,
      learningSamples: meta.learningSamples,
      learning: normalizeLearningProfile(meta.tableId)
    }));
    return send(res, 200, { ok: true, tables });
  }

  if (req.method === 'POST' && url.pathname === '/session') {
    try {
      const body = await readJson(req);
      const bodyTableId = normalizedTableId(body.tableId) || tableId;
      if (!bodyTableId) return send(res, 400, { ok: false, error: 'tableId ausente' });
      const session = upsertSession(bodyTableId, {
        wss: body.wss || '',
        pageUrl: body.pageUrl || '',
        source: body.source || 'userscript',
        provider: body.provider || 'generic'
      });
      pushEvent({ type: 'session', tableId: bodyTableId, source: session.source, wss: session.wss, pageUrl: session.pageUrl, provider: session.provider });
      return send(res, 200, { ok: true, session });
    } catch (error) {
      return send(res, 400, { ok: false, error: error.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/bootstrap') {
    try {
      const body = await readJson(req);
      const bodyTableId = normalizedTableId(body.tableId) || tableId;
      if (!bodyTableId) return send(res, 400, { ok: false, error: 'tableId ausente' });
      const recentResults = Array.isArray(body.recentResults) ? body.recentResults : [];
      const payload = {
        ok: true,
        tableId: bodyTableId,
        lastGameId: body.lastGameId || null,
        recentResults,
        count: recentResults.length,
        updatedAt: nowIso(),
        source: body.source || 'bridge-bootstrap'
      };
      bootstrapsByTable[bodyTableId] = payload;
      upsertSession(bodyTableId, { source: body.source || 'bridge-bootstrap' });
      pushEvent({ type: 'bootstrap', ...payload, provider: sessionStatus(bodyTableId)?.provider || 'generic' });
      return send(res, 200, { ok: true, inserted: recentResults.length, tableId: bodyTableId });
    } catch (error) {
      return send(res, 400, { ok: false, error: error.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/spin') {
    try {
      const body = await readJson(req);
      const bodyTableId = normalizedTableId(body.tableId) || tableId;
      if (!bodyTableId) return send(res, 400, { ok: false, error: 'tableId ausente' });
      const number = Number(body.number);
      if (!Number.isInteger(number) || number < 0 || number > 36) {
        return send(res, 400, { ok: false, error: 'number inválido' });
      }
      const payload = {
        ok: true,
        tableId: bodyTableId,
        gameId: body.gameId || null,
        number,
        timestamp: body.timestamp || nowIso(),
        source: body.source || 'bridge-live',
        updatedAt: nowIso()
      };
      lastSpinByTable[bodyTableId] = payload;
      upsertSession(bodyTableId, { source: payload.source });
      pushEvent({ type: 'spin', ...payload, provider: sessionStatus(bodyTableId)?.provider || body.provider || 'generic' });
      return send(res, 200, { ok: true, tableId: bodyTableId });
    } catch (error) {
      return send(res, 400, { ok: false, error: error.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/probe') {
    try {
      const body = await readJson(req);
      const bodyTableId = normalizedTableId(body.tableId) || tableId;
      if (!bodyTableId) return send(res, 400, { ok: false, error: 'tableId ausente' });
      const probe = registerProbe(bodyTableId, body);
      return send(res, 200, {
        ok: true,
        tableId: bodyTableId,
        probeCount: (probesByTable[bodyTableId] || []).length,
        learning: normalizeLearningProfile(bodyTableId),
        probe
      });
    } catch (error) {
      return send(res, 400, { ok: false, error: error.message });
    }
  }

  return send(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[roulette-session-bridge] multi-table ouvindo em http://127.0.0.1:${PORT}`);
});
