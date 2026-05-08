// ==UserScript==
// @name         Evolution Session Bridge for Roleta IA Multi-Table
// @namespace    roleta-ia
// @version      2.1.0
// @description  Envia sessão ativa, recentResults e winSpots para a ferramenta local, com suporte a páginas-host como maxima.bet.br e frames internos
// @match        https://skylinewgrows.evo-games.com/*
// @match        https://*.evo-games.com/*
// @match        https://maxima.bet.br/*
// @match        https://*.maxima.bet.br/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      127.0.0.1
// @connect      localhost
// @connect      maxima.bet.br
// @connect      *.maxima.bet.br
// @connect      *.evo-games.com
// ==/UserScript==

(function(){
  'use strict';

  const BASE = 'http://127.0.0.1:17333';
  const HOST = typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window;
  const bootstrapHashes = new Map();
  const seenRounds = new Set();
  const announcedSessions = new Map();
  const DEBUG = /(?:[?#&])bridgeDebug=1(?:&|$)/.test(location.href) || localStorage.getItem('evo_bridge_debug') === '1';
  const HEARTBEAT_MS = 15000;

  function safeText(value) {
    const text = String(value || '').trim();
    return text || null;
  }

  function slugify(value){
    const raw = safeText(value);
    if(!raw) return null;
    return raw
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || null;
  }

  function currentUrls(){
    const urls = [location.href, document.referrer || ''];
    try{
      if(window.top && window.top.location && window.top.location.href) urls.push(window.top.location.href);
    }catch(_){ }
    return urls.filter(Boolean);
  }

  function parseHouseRoute(rawUrl){
    try{
      const url = new URL(rawUrl, location.href);
      const host = String(url.hostname || '').toLowerCase();
      const parts = (url.pathname || '').split('/').filter(Boolean);
      const jogoIdx = parts.findIndex(part => String(part).toLowerCase() === 'jogo');
      if(!/(^|\.)maxima\.bet\.br$/i.test(host) || jogoIdx < 0) return null;
      return {
        host,
        gameId: safeText(parts[jogoIdx + 1]),
        provider: slugify(parts[jogoIdx + 2]),
        slug: slugify(parts[jogoIdx + 3])
      };
    }catch(_){
      return null;
    }
  }

  function getPageHints(){
    const hints = { gameId:null, provider:null, slug:null };
    for(const url of currentUrls()){
      const route = parseHouseRoute(url);
      if(!route) continue;
      if(route.gameId && !hints.gameId) hints.gameId = route.gameId;
      if(route.provider && !hints.provider) hints.provider = route.provider;
      if(route.slug && !hints.slug) hints.slug = route.slug;
    }
    return hints;
  }

  const pageHints = getPageHints();

  function getTableIdFromPage() {
    try {
      const hash = window.location.hash || '';
      const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
      const searchParams = new URLSearchParams(window.location.search || '');
      const fromPath = (window.location.pathname || '').match(/\/(?:table|tables)\/([a-z0-9_-]+)/i)?.[1] || null;
      const direct = safeText(
        hashParams.get('table_id') ||
        hashParams.get('tableId') ||
        searchParams.get('table_id') ||
        searchParams.get('tableId') ||
        fromPath
      );
      if(direct) return direct;
      if(pageHints.slug && pageHints.gameId) return `${pageHints.gameId}:${pageHints.slug}`;
      if(pageHints.slug) return pageHints.slug;
      return null;
    } catch (_) {
      return null;
    }
  }

  function getFallbackTableId() {
    const pageTableId = getTableIdFromPage();
    if (pageTableId) return pageTableId;
    if(pageHints.slug || pageHints.gameId){
      return ['maxima', pageHints.provider || 'game', pageHints.gameId || 'unknown', pageHints.slug || 'table'].filter(Boolean).join(':');
    }
    const seed = [window.location.origin, window.location.pathname, window.location.search].join('');
    return 'page:' + btoa(unescape(encodeURIComponent(seed))).replace(/=+$/,'').slice(0, 24);
  }

  function getDetectedTableId(raw) {
    return safeText(
      raw?.args?.tableId ||
      raw?.args?.table_id ||
      raw?.tableId ||
      raw?.table_id ||
      raw?.args?.result?.[0]?.tableId ||
      raw?.args?.result?.[0]?.table_id ||
      getTableIdFromPage() ||
      getFallbackTableId()
    );
  }

  function post(path, payload, label){
    const body = JSON.stringify(payload);
    return new Promise((resolve) => {
      const finish = (ok, meta = {}) => {
        if(DEBUG) console.log('[Evolution Bridge ' + label + ']', ok ? 'OK' : 'FAIL', meta);
        resolve({ ok, ...meta });
      };

      if(typeof GM_xmlhttpRequest === 'function'){
        try{
          GM_xmlhttpRequest({
            method: 'POST',
            url: BASE + path,
            headers: { 'Content-Type': 'application/json' },
            data: body,
            timeout: 8000,
            onload: (response) => finish(response.status >= 200 && response.status < 300, { status: response.status }),
            onerror: (error) => finish(false, { error: error && (error.error || error.statusText || error.message) || 'gm-error' }),
            ontimeout: () => finish(false, { error: 'gm-timeout' })
          });
          return;
        }catch(err){
          if(DEBUG) console.warn('[Evolution Bridge post fallback]', err);
        }
      }

      try {
        fetch(BASE + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
          mode: 'cors'
        }).then(async (res) => {
          await res.text().catch(() => '');
          finish(res.ok, { status: res.status });
        }).catch((err) => finish(false, { error: err && err.message || 'fetch-error' }));
      } catch (err) {
        finish(false, { error: err && err.message || 'post-error' });
      }
    });
  }

  function normalizeRecentResults(arr){
    if(!Array.isArray(arr)) return [];
    return arr
      .map(item => Array.isArray(item) ? item[0] : item)
      .map(v => Number(v))
      .filter(n => Number.isInteger(n) && n >= 0 && n <= 36);
  }

  function isRelevantSocketUrl(rawUrl){
    const url = String(rawUrl || '');
    if(/evo-games\.com/i.test(url)) return true;
    if(/maxima\.bet\.br/i.test(url)) return true;
    if(/(^|\.)maxima\.bet\.br$/i.test(location.hostname || '') && /^wss?:/i.test(url)) return true;
    return false;
  }

  function announceSession(wss, tableId, source = 'userscript'){
    const finalTableId = tableId || getFallbackTableId();
    const dedupeKey = `${wss || ''}|${location.href}|${source}`;
    if(announcedSessions.get(finalTableId) === dedupeKey) return finalTableId;
    announcedSessions.set(finalTableId, dedupeKey);
    post('/session', {
      wss,
      tableId: finalTableId,
      pageUrl: location.href,
      source,
      provider: 'evo'
    }, 'SESSION ' + finalTableId);
    return finalTableId;
  }

  function heartbeat(){
    announceSession('', getFallbackTableId(), 'userscript-heartbeat');
  }

  function maybePostBootstrap(tableId, recentResults, parsed){
    if(!recentResults.length) return;
    const hash = recentResults.join(',');
    if(hash === bootstrapHashes.get(tableId)) return;
    bootstrapHashes.set(tableId, hash);
    post('/bootstrap', {
      tableId,
      lastGameId: parsed?.args?.lastGameId || parsed?.args?.gameId || null,
      recentResults,
      source: 'bridge-bootstrap',
      provider: 'evo'
    }, 'BOOTSTRAP ' + tableId + ' • ' + recentResults.length);
  }

  function maybePostSpin(tableId, parsed){
    const number = Number(parsed?.args?.result?.[0]?.number ?? parsed?.args?.code);
    const gameId = parsed?.args?.gameId || null;
    if(!Number.isInteger(number) || number < 0 || number > 36) return;
    const spinStamp = parsed?.args?.timestamp || parsed?.timestamp || null;
    const key = String(tableId) + ':' + String(gameId || spinStamp || 'nogame') + ':' + number;
    if(seenRounds.has(key)) return;
    seenRounds.add(key);
    if(seenRounds.size > 3000){
      const first = seenRounds.values().next().value;
      if(first) seenRounds.delete(first);
    }
    post('/spin', {
      tableId,
      gameId,
      number,
      timestamp: parsed?.args?.timestamp || new Date().toISOString(),
      source: 'bridge-live',
      provider: 'evo'
    }, 'SPIN ' + tableId + ' • ' + number);
  }

  function maybeHandlePayload(rawData, channel, contextUrl){
    try {
      const parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      if(!parsed || typeof parsed !== 'object') return;
      const tableId = getDetectedTableId(parsed);
      announceSession(contextUrl || '', tableId, `userscript-${channel}`);

      if(parsed?.type === 'roulette.recentResults'){
        const recentResults = normalizeRecentResults(parsed?.args?.recentResults);
        if(DEBUG) console.log('[Evolution Bridge] recentResults', channel, recentResults, tableId, parsed);
        maybePostBootstrap(tableId, recentResults, parsed);
        return;
      }

      if(parsed?.type === 'roulette.winSpots'){
        if(DEBUG) console.log('[Evolution Bridge] winSpots', channel, tableId, parsed);
        maybePostSpin(tableId, parsed);
      }
    } catch (_) {
      // ignore non-json payloads
    }
  }

  function patchWebSocket(){
    const NativeWS = HOST.WebSocket;
    if(!NativeWS) {
      console.warn('[Evolution Bridge] WebSocket nativo não encontrado.');
      return;
    }

    const PatchedWS = new Proxy(NativeWS, {
      construct(Target, args){
        const ws = Reflect.construct(Target, args);
        const wsUrl = String(args[0] || '');
        if(!isRelevantSocketUrl(wsUrl)) return ws;

        try {
          const tableId = getFallbackTableId();
          if(DEBUG) console.log('[Evolution Bridge] WS aberta:', wsUrl, 'table:', tableId, 'pageHints:', pageHints);
          announceSession(wsUrl, tableId, 'userscript');
        } catch (_) {}

        ws.addEventListener('message', (event) => {
          maybeHandlePayload(event.data, 'ws', wsUrl);
        });

        return ws;
      }
    });

    HOST.WebSocket = PatchedWS;
  }

  function patchPostMessage(){
    HOST.addEventListener('message', (event) => {
      maybeHandlePayload(event.data, 'postMessage', event.origin || location.href);
    }, true);
  }

  patchWebSocket();
  patchPostMessage();
  heartbeat();
  setInterval(heartbeat, HEARTBEAT_MS);
  console.log('[Evolution Bridge] ativo em', location.href, 'table:', getTableIdFromPage() || getFallbackTableId(), 'pageHints:', pageHints);
})();
