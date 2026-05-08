// ==UserScript==
// @name         Pragmatic Session Bridge for Roleta IA Multi-Table
// @namespace    roleta-ia
// @version      1.3.4
// @description  Envia sessão ativa, histórico, últimos resultados e sondas de aprendizado da Pragmatic Play Live para a ferramenta local
// @match        https://*.pragmaticplaylive.net/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      127.0.0.1
// @connect      localhost
// @connect      *.pragmaticplaylive.net
// @connect      games.pragmaticplaylive.net
// @connect      gs6.pragmaticplaylive.net
// @connect      ws1.pragmaticplaylive.net
// @connect      client.pragmaticplaylive.net
// ==/UserScript==

(function(){
  'use strict';

  const BASE = 'http://127.0.0.1:17333';
  const HOST = typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window;
  const bootstrapHashes = new Map();
  const seenRounds = new Set();
  const announcedSessions = new Map();
  const learningByTable = new Map();
  const postedSignaturesByTable = new Map();
  const lastProbeAtByTable = new Map();
  const spinStateByTable = new Map();
  const historyTruthByTable = new Map();
  const historyPollersByTable = new Map();
  const historySeedsByTable = new Map();
  const lastHistoryFetchAtByTable = new Map();
  const recentPayloadSignatures = new Set();
  const MAX_DEPTH = 6;
  const MAX_TRACKED_SIGNATURES = 120;
  const MAX_RAW_PREVIEW = 1600;
  const MAX_PAYLOAD_SIGNATURES = 180;
  const PROBE_INTERVAL_MS = 1800;
  const PROBE_INTERVAL_HIT_MS = 500;
  const PROBE_TOP_CANDIDATES = 6;
  const HEARTBEAT_MS = 15000;
  const DOM_SCAN_MS = 1800;
  const HISTORY_POLL_MS = 4500;
  const HISTORY_FETCH_DEBOUNCE_MS = 2200;
  const FETCH_TEXT_LIMIT = 700000;
  const ARRAY_HINTS = ['recentresults','recent_numbers','recentnumbers','winningnumbers','lastwinningnumbers','lastresults','last20results','last20result','history','lasthistory','statistics'];
  const NUMBER_HINTS = ['lastwonnumber','lastwinningnumber','winningnumber','winning_number','winnumber','resultnumber','ballnumber','number'];
  const TABLE_HINTS = ['tableid','table_id','gameid','game_id','gamename','game_name'];
  const CASINO_HINTS = ['casinoid','casino_id','operatorid','operator_id','clientid','client_id','casinocode','operatorcode'];
  const DEBUG_MODE = /(?:[?#&])bridgeDebug=1(?:&|$)/.test(location.href) || localStorage.getItem('pragmatic_bridge_debug') === '1';

  const pageContext = getPageIds();
  const pageGameSlug = getSpecificPageGameSlug(location.href, document.referrer || '', (function(){ try { return window.top && window.top.location ? window.top.location.href : ''; } catch(_) { return ''; } })());
  const canonicalContext = { tableId: pageContext.tableId || pageGameSlug || null, casinoId: pageContext.casinoId || null, jsessionId: pageContext.jsessionId || null };
  const rawTableAliases = new Map();

  function refreshCanonicalIds(tableId, casinoId, meta = {}){
    const nextTableId = safeTableId(tableId);
    const nextCasinoId = safeTableId(casinoId);
    if(nextTableId && !isEphemeralTableValue(nextTableId)) canonicalContext.tableId = nextTableId;
    if(nextCasinoId && !isEphemeralTableValue(nextCasinoId) && !looksLikeNumericNoise(nextCasinoId)) canonicalContext.casinoId = nextCasinoId;
    const ids = parseIdsFromUrl(meta.wss || meta.url || '');
    if(ids.jsessionId) canonicalContext.jsessionId = ids.jsessionId;
  }

  function resolveStableIds(rawTableId, rawCasinoId, meta = {}){
    const idsFromMeta = parseIdsFromUrl(meta.wss || meta.url || '');
    refreshCanonicalIds(idsFromMeta.tableId, idsFromMeta.casinoId, meta);
    refreshCanonicalIds(rawTableId, rawCasinoId, meta);
    let tableId = chooseStableTableId(rawTableId, idsFromMeta.tableId, canonicalContext.tableId || pageContext.tableId);
    let casinoId = chooseStableCasinoId(rawCasinoId, idsFromMeta.casinoId, canonicalContext.casinoId || pageContext.casinoId);
    if(isEphemeralTableValue(tableId) && canonicalContext.tableId && !isEphemeralTableValue(canonicalContext.tableId)) tableId = canonicalContext.tableId;
    if(isEphemeralTableValue(casinoId) && canonicalContext.casinoId && !isEphemeralTableValue(canonicalContext.casinoId)) casinoId = canonicalContext.casinoId;
    const jsessionId = idsFromMeta.jsessionId || canonicalContext.jsessionId || null;
    return { tableId, casinoId, jsessionId };
  }

  function normalizeKey(value){
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function safeScalar(value){
    if(value == null) return null;
    if(typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value).trim() || null;
    return null;
  }

  function safeRouletteNumber(value){
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= 36 ? n : null;
  }

  function safeTableId(value){
    const text = safeScalar(value);
    return text ? text.replace(/\s+/g, '') : null;
  }

  function slugifyTableName(value){
    const raw = safeScalar(value);
    if(!raw) return null;
    const normalized = raw
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if(!normalized) return null;
    const compact = normalized.replace(/\s+/g, '');
    if(compact.length < 8) return null;
    if(/roulette/.test(compact)) return compact;
    if(/olympus/.test(compact)) return compact;
    return null;
  }

  function looksLikeNumericNoise(value){
    const text = safeTableId(value);
    return !!text && /^\d{8,}$/.test(text);
  }

  function looksLikeSlugTable(value){
    const key = normalizeKey(value);
    return !!key && /(roulette|roleta|olympus|gates)/.test(key) && key.length >= 8;
  }

  function hasLetters(value){
    return /[a-z]/i.test(String(value || ''));
  }

  function looksLikeStableTableSlug(value){
    const text = safeTableId(value);
    if(!text) return false;
    if(isEphemeralTableValue(text) || looksLikeNumericNoise(text)) return false;
    return looksLikeSlugTable(text) || hasLetters(text);
  }

  function chooseStableTableId(rawTableId, metaTableId, canonicalTableId){
    const raw = safeTableId(rawTableId);
    const meta = safeTableId(metaTableId);
    const canonical = safeTableId(canonicalTableId);
    const rawAlias = aliasForRawTableId(raw);
    const metaAlias = aliasForRawTableId(meta);
    for(const candidate of [metaAlias, rawAlias, meta, canonical, raw]){
      if(looksLikeStableTableSlug(candidate)) return candidate;
    }
    for(const candidate of [metaAlias, rawAlias, meta, canonical, raw]){
      if(candidate && !isEphemeralTableValue(candidate)) return candidate;
    }
    return meta || canonical || raw || null;
  }

  function chooseStableCasinoId(rawCasinoId, metaCasinoId, canonicalCasinoId){
    const raw = safeTableId(rawCasinoId);
    const meta = safeTableId(metaCasinoId);
    const canonical = safeTableId(canonicalCasinoId);
    for(const candidate of [meta, canonical, raw]){
      if(candidate && !isEphemeralTableValue(candidate) && !looksLikeNumericNoise(candidate)) return candidate;
    }
    return null;
  }

  function isEphemeralTableValue(value){
    const key = normalizeKey(value);
    return !key || [
      'chat','settings','balance','getall','casino','preferences','fetchinstantpoints','roulettedotjson','roulettejson',
      'corejson','tablenamejson','gormanifestjson','releasejson','casinojson','indexhtml','index','desktop','video','apps','embed','launcher',
      'game','roulette','html5','client','audio','promo','stats','quality','versions'
    ].includes(key) || /^\d{8,}$/.test(String(value || '')) || /(?:^|[-_.])pgm$/i.test(String(value || '')) || /^\d+\.\d+\.\d+(?:[-a-z0-9]+)?$/i.test(String(value || '')) || /\.json$/i.test(String(value || ''));
  }

  function isGenericSegment(value){
    const key = normalizeKey(value);
    return !key || ['indexhtml','index','desktop','video','apps','embed','launcher','game','roulette','html5','client'].includes(key);
  }

  function parseIdsFromUrl(rawUrl){
    if(!rawUrl) return { tableId:null, casinoId:null, jsessionId:null, explicitTableId:false, explicitCasinoId:false };
    try{
      const url = new URL(rawUrl, location.href);
      const hashParams = new URLSearchParams((url.hash || '').replace(/^#/, ''));
      const searchParams = url.searchParams;
      const host = String(url.hostname || '').toLowerCase();
      const lookup = (keys) => {
        for(const key of keys){
          const value = hashParams.get(key) || searchParams.get(key);
          if(value && !isGenericSegment(value)) return value;
        }
        return null;
      };
      const explicitTable = safeTableId(lookup(['tableId','table_id','table','gameId','game_id','game','gameType','gametype','gamename','gameName','slug','lobby']));
      const explicitCasino = safeTableId(lookup(['casinoId','casino_id','operatorId','operator_id','clientId','client_id','agent','agentId','agent_id']));
      const jsessionId = safeTableId(lookup(['JSESSIONID','jsessionid']));
      let tableId = explicitTable;
      if(!tableId){
        const pathParts = (url.pathname || '').split('/').filter(Boolean).filter(part => !isGenericSegment(part));
        const pathTail = safeTableId(pathParts[pathParts.length - 1] || null);
        const isDesktopPage = /client\.pragmaticplaylive\.net$/i.test(host) && /\/desktop\//i.test(url.pathname);
        if(isDesktopPage && pathTail && looksLikeSlugTable(pathTail)) tableId = pathTail;
      }
      let casinoId = explicitCasino;
      if(!casinoId){
        const operatorCode = safeTableId(lookup(['operatorCode','operator_code','casinoCode','casino_code']));
        if(operatorCode && !looksLikeNumericNoise(operatorCode)) casinoId = operatorCode;
      }
      return { tableId, casinoId, jsessionId: jsessionId || null, explicitTableId: !!explicitTable, explicitCasinoId: !!explicitCasino };
    }catch(_){
      return { tableId:null, casinoId:null, jsessionId:null, explicitTableId:false, explicitCasinoId:false };
    }
  }

  function isLobbyLikeUrl(rawUrl){
    const url = String(rawUrl || '').toLowerCase();
    return /\/desktop\/lobby\d*\//.test(url) || /@pp\/lobby/.test(url) || /\blobby\b/.test(url);
  }

  function getSpecificPageGameSlug(...sources){
    for(const source of sources){
      if(!source || isLobbyLikeUrl(source)) continue;
      const ids = parseIdsFromUrl(source);
      if(ids.tableId && looksLikeSlugTable(ids.tableId)) return ids.tableId;
      const slug = slugifyTableName(source);
      if(slug && looksLikeSlugTable(slug)) return slug;
    }
    return null;
  }

  function learnRawTableAlias(rawTableId, slug){
    const raw = safeTableId(rawTableId);
    const normalizedSlug = safeTableId(slug);
    if(!raw || !normalizedSlug || isEphemeralTableValue(raw) || !looksLikeSlugTable(normalizedSlug)) return;
    rawTableAliases.set(raw, normalizedSlug);
  }

  function aliasForRawTableId(rawTableId){
    const raw = safeTableId(rawTableId);
    return raw ? rawTableAliases.get(raw) || null : null;
  }

  function currentSpecificPageSlug(meta = {}){
    return getSpecificPageGameSlug(meta.pageUrl || '', meta.url || '', meta.wss || '', location.href, document.referrer || '') || pageGameSlug || null;
  }

  function shouldIgnoreSourceForSpecificPage(meta = {}, hintedSlug = null, rawTableId = null){
    const currentSlug = currentSpecificPageSlug(meta);
    if(!currentSlug) return false;
    const url = String(meta.url || meta.wss || '').toLowerCase();
    const hinted = safeTableId(hintedSlug);
    const raw = safeTableId(rawTableId);
    const rawAlias = aliasForRawTableId(raw);
    if(/api\/lobby\/tables/.test(url)) return true;
    if(/wss:\/\/dga\./.test(url) && !hinted && !rawAlias) return true;
    if(hinted && looksLikeSlugTable(hinted) && hinted !== currentSlug) return true;
    if(rawAlias && rawAlias !== currentSlug) return true;
    return false;
  }

  function getPageIds(){
    const sources = [
      location.href,
      document.referrer || '',
      (function(){ try { return window.top && window.top.location ? window.top.location.href : ''; } catch(_) { return ''; } })()
    ].filter(Boolean);
    const merged = { tableId:null, casinoId:null, jsessionId:null };
    sources.forEach(source => {
      const ids = parseIdsFromUrl(source);
      if(!merged.tableId && ids.tableId) merged.tableId = ids.tableId;
      if(!merged.casinoId && ids.casinoId) merged.casinoId = ids.casinoId;
      if(!merged.jsessionId && ids.jsessionId) merged.jsessionId = ids.jsessionId;
    });
    return merged;
  }

  function walk(node, visit, path = '', depth = 0){
    if(depth > MAX_DEPTH || node == null) return;
    visit(node, path, depth);
    if(Array.isArray(node)){
      node.forEach((item, index) => walk(item, visit, `${path}[${index}]`, depth + 1));
      return;
    }
    if(typeof node === 'object'){
      Object.entries(node).forEach(([key, value]) => {
        const nextPath = path ? `${path}.${key}` : key;
        visit(value, nextPath, depth + 1, key, node);
        walk(value, visit, nextPath, depth + 1);
      });
    }
  }

  function extractFirstId(payload, hints){
    let found = null;
    walk(payload, (value, path, depth, key) => {
      if(found || key == null) return;
      const normalizedKey = normalizeKey(key);
      const normalizedPath = normalizeKey(path);
      const matches = hints.some(hint => normalizedKey === hint || normalizedPath.endsWith(hint) || normalizedPath.includes(hint));
      const looksLikeTableId = key === 'id' && /table|game/.test(normalizedPath);
      if(!matches && !looksLikeTableId) return;
      const scalar = safeTableId(value);
      if(scalar && !isGenericSegment(scalar)) found = scalar;
    });
    return found;
  }

  function normalizeRouletteScalar(value){
    if(value == null) return null;
    if(typeof value === 'number' || typeof value === 'boolean') return safeRouletteNumber(value);
    if(typeof value === 'string'){
      const text = value.trim();
      if(!text) return null;
      if(/^\d{1,2}$/.test(text)) return safeRouletteNumber(text);
      const match = text.match(/(?:^|[^\d])([0-9]|[12][0-9]|3[0-6])(?:[^\d]|$)/);
      return match ? safeRouletteNumber(match[1]) : null;
    }
    if(typeof value === 'object'){
      const priorityKeys = ['number','result','value','winningNumber','winning_number','lastWonNumber','lastWinningNumber','ballNumber','winNumber','outcome','rouletteNumber','roulette_number','slot','spot'];
      for(const key of priorityKeys){
        if(value[key] != null){
          const nested = normalizeRouletteScalar(value[key]);
          if(nested != null) return nested;
        }
      }
    }
    return null;
  }

  function normalizeResultArray(input){
    if(!Array.isArray(input)) return [];
    const out = [];
    input.forEach(item => {
      let candidate = item;
      if(Array.isArray(candidate)) candidate = candidate[0];
      const n = normalizeRouletteScalar(candidate);
      if(n != null) out.push(n);
    });
    return out;
  }

  function collapseAdjacentDuplicates(numbers){
    const out = [];
    numbers.forEach((value) => {
      const n = safeRouletteNumber(value);
      if(n == null) return;
      if(!out.length || out[out.length - 1] !== n) out.push(n);
    });
    return out;
  }


  function isNoisyAssetPath(normalizedPath){
    return /(^|\.)(animations|frames|sprite|sprites|theme|asset|assets|translation|translations|language|lang|promo|promotion|winnerslist|winners|bulb|chip|glow|poster|manifest|release|settings|preferences|tableimage|dealer|limits|currency|screenname|userid|nickname|latency|quality|videoplayer|videoloaded|videoiframe|eventcapture|config|lobby)(\.|$)/.test(String(normalizedPath || ''));
  }

  function extractStatisticHistoryEntryNumber(item){
    if(item == null) return null;
    if(typeof item === 'string') return normalizeRouletteScalar(item);
    if(typeof item !== 'object') return normalizeRouletteScalar(item);
    return normalizeRouletteScalar(
      item.gameResult ??
      item.result ??
      item.winningNumber ??
      item.winning_number ??
      item.number ??
      item.ballNumber ??
      item.winNumber ??
      item.outcome
    );
  }

  function extractExplicitHistoryArrays(payload){
    const candidates = [];
    walk(payload, (value, path) => {
      const normalizedPath = normalizeKey(path);
      if(!Array.isArray(value) || value.length < 5) return;
      const hinted = /(history|result|recent|last20results|lastresults|statistichistory|gamehistory|winningnumbers|games|rounds|spins)/.test(normalizedPath);
      const numbers = collapseAdjacentDuplicates(value.map(extractStatisticHistoryEntryNumber).filter(n => n != null));
      const hasStructuredEntries = value.some(v => v && typeof v === 'object' && (
        Object.prototype.hasOwnProperty.call(v, 'gameResult') ||
        Object.prototype.hasOwnProperty.call(v, 'result') ||
        Object.prototype.hasOwnProperty.call(v, 'winningNumber') ||
        Object.prototype.hasOwnProperty.call(v, 'winning_number') ||
        Object.prototype.hasOwnProperty.call(v, 'number')
      ));
      if(numbers.length >= 5 && (hinted || hasStructuredEntries)){
        candidates.push({ path: normalizedPath || 'root', numbers, score: (hinted ? 500 : 200) + numbers.length * 4 });
      }
    });
    candidates.sort((a, b) => b.score - a.score || b.numbers.length - a.numbers.length);
    return candidates;
  }

  function tryParsePayloadText(text){
    if(typeof text !== 'string') return null;
    const trimmed = text.trim();
    if(!trimmed) return null;
    try { return JSON.parse(trimmed); } catch(_) {}
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if(firstBrace >= 0 && lastBrace > firstBrace){
      try { return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)); } catch(_) {}
    }
    const firstBracket = trimmed.indexOf('[');
    const lastBracket = trimmed.lastIndexOf(']');
    if(firstBracket >= 0 && lastBracket > firstBracket){
      try { return JSON.parse(trimmed.slice(firstBracket, lastBracket + 1)); } catch(_) {}
    }
    return null;
  }

  function extractLargeHistoryFromPayload(payload, url = ''){
    const candidates = [];
    const urlKey = normalizeKey(url);
    const urlIsStatisticHistory = /statistichistory/.test(urlKey);
    const urlIsStats = /apiuistats/.test(urlKey);

    if(urlIsStatisticHistory){
      const explicit = extractExplicitHistoryArrays(payload);
      if(explicit.length){
        return explicit[0].numbers.slice(0, 500);
      }
    }

    walk(payload, (value, path) => {
      const normalizedPath = normalizeKey(path);
      const isHotCold = /(hot|cold)/.test(normalizedPath);
      const noisy = isNoisyAssetPath(normalizedPath);
      if(Array.isArray(value)){
        const numbers = collapseAdjacentDuplicates(normalizeResultArray(value));
        if(numbers.length >= 5){
          if((urlIsStats && isHotCold && numbers.length <= 20) || noisy) return;
          const hinted = /(history|result|recent|statistichistory|gamehistory|statisticshistory|lastresults|winningnumbers|game|round|last|spin)/.test(normalizedPath);
          if(!hinted && numbers.length < 50) return;
          const score = numbers.length * 3
            + (hinted ? 160 : 0)
            + (urlIsStatisticHistory ? 320 : 0)
            + ((/numberofgames500|noofgames500/.test(urlKey) || /statistichistory|numberofgames|noofgames/.test(normalizedPath)) ? 220 : 0)
            - (isHotCold ? 120 : 0)
            - (noisy ? 500 : 0);
          candidates.push({ path: normalizedPath || 'root', numbers, score });
        }
        return;
      }
      if(value && typeof value === 'object'){
        if(noisy) return;
        const objectValues = Object.values(value);
        if(objectValues.length >= 5){
          const numbers = collapseAdjacentDuplicates(normalizeResultArray(objectValues));
          if(numbers.length >= 20){
            if(urlIsStats && isHotCold && numbers.length <= 20) return;
            const hinted = /(history|result|recent|statistichistory|gamehistory|statisticshistory|lastresults|winningnumbers|game|round|last|spin)/.test(normalizedPath);
            if(!hinted && numbers.length < 50) return;
            const score = numbers.length * 2
              + (hinted ? 140 : 0)
              + (urlIsStatisticHistory ? 260 : 0)
              + ((/numberofgames500|noofgames500/.test(urlKey) || /statistichistory|numberofgames|noofgames/.test(normalizedPath)) ? 180 : 0)
              - (isHotCold ? 100 : 0);
            candidates.push({ path: normalizedPath || 'root-object', numbers, score });
          }
        }
        return;
      }
      if(typeof value === 'string'){
        if(noisy) return;
        const numbers = collapseAdjacentDuplicates(value.split(/[^0-9]+/).map(token => safeRouletteNumber(token)).filter(n => n != null));
        if(numbers.length >= 20){
          const hinted = /(history|result|recent|statistichistory|gamehistory|statisticshistory|lastresults|winningnumbers|game|round|last|spin)/.test(normalizedPath);
          if(!hinted && numbers.length < 50) return;
          const score = numbers.length
            + (hinted ? 110 : 0)
            + (urlIsStatisticHistory ? 220 : 0)
            + (/numberofgames500|noofgames500/.test(urlKey) ? 160 : 0)
            - (isHotCold ? 80 : 0);
          candidates.push({ path: normalizedPath || 'root-string', numbers, score });
        }
      }
    });
    candidates.sort((a, b) => b.score - a.score || b.numbers.length - a.numbers.length);
    return candidates[0] ? candidates[0].numbers.slice(0, 500) : [];
  }

  function safeJsonPreview(payload){
    try{
      return JSON.stringify(payload).slice(0, MAX_RAW_PREVIEW);
    }catch(_){
      return '[payload não serializável]';
    }
  }

  function ensureLearning(tableId){
    if(!learningByTable.has(tableId)){
      learningByTable.set(tableId, {
        samples:0,
        numberPaths:new Map(),
        historyPaths:new Map(),
        messageTypes:new Map()
      });
    }
    return learningByTable.get(tableId);
  }

  function addPathScore(bucket, path, score, extra = {}){
    if(!path) return;
    const current = bucket.get(path) || {
      path,
      hits:0,
      score:0,
      lastSeenAt:null,
      lastValue:null,
      count:0,
      bestRank:Infinity
    };
    current.hits += 1;
    current.score += score;
    current.lastSeenAt = new Date().toISOString();
    if(extra.lastValue != null) current.lastValue = extra.lastValue;
    if(extra.count != null) current.count = extra.count;
    if(extra.rank != null) current.bestRank = Math.min(current.bestRank, extra.rank);
    bucket.set(path, current);
  }

  function sortedMapEntries(map, limit){
    return [...(map instanceof Map ? map.entries() : [])]
      .map(([, value]) => value)
      .sort((a, b) => Number(b.score || 0) - Number(a.score || 0) || Number(b.hits || 0) - Number(a.hits || 0) || Number(a.bestRank || 9999) - Number(b.bestRank || 9999))
      .slice(0, limit);
  }

  function learningBonus(tableId, kind, path){
    if(!path) return 0;
    const learning = learningByTable.get(tableId);
    if(!learning) return 0;
    const bucket = kind === 'history' ? learning.historyPaths : learning.numberPaths;
    const entry = bucket.get(path);
    return entry ? Math.min(320, Number(entry.score || 0)) : 0;
  }

  function analyzePayload(payload, tableId){
    const numberCandidates = [];
    const historyCandidates = [];
    walk(payload, (value, path, depth, key) => {
      const normalizedPath = normalizeKey(path);
      const noisy = isNoisyAssetPath(normalizedPath);
      if(Array.isArray(value)){
        const hinted = ARRAY_HINTS.some(hint => normalizedPath.includes(hint));
        const numbers = normalizeResultArray(value);
        if(!noisy && (numbers.length >= 5 || (hinted && numbers.length >= 1))){
          historyCandidates.push({
            path: normalizedPath,
            count: numbers.length,
            numbers: numbers.slice(0, 500),
            head: numbers.slice(0, 12),
            score: (hinted ? 1000 : 0) + numbers.length + learningBonus(tableId, 'history', normalizedPath),
            hinted
          });
        }
      }
      if(key == null || noisy) return;
      const number = safeRouletteNumber(value);
      if(number == null) return;
      const normalizedKey = normalizeKey(key);
      const hinted = NUMBER_HINTS.some(hint => normalizedKey === hint || normalizedPath.endsWith(hint) || normalizedPath.includes(hint));
      const genericNumberInResult = normalizedKey === 'number' && /(win|result|ball|roulette|gameResult)/i.test(normalizedPath);
      if(hinted || genericNumberInResult){
        numberCandidates.push({
          path: normalizedPath,
          number,
          score: (hinted ? 1000 : 700) - depth + learningBonus(tableId, 'number', normalizedPath)
        });
      }
    });
    numberCandidates.sort((a, b) => b.score - a.score);
    historyCandidates.sort((a, b) => b.score - a.score || b.count - a.count);
    return {
      numberCandidates: numberCandidates.slice(0, PROBE_TOP_CANDIDATES),
      historyCandidates: historyCandidates.slice(0, PROBE_TOP_CANDIDATES)
    };
  }

  function learnFromAnalysis(tableId, analysis, frameMeta){
    const learning = ensureLearning(tableId);
    learning.samples += 1;
    if(frameMeta?.messageType){
      addPathScore(learning.messageTypes, frameMeta.messageType, 12, {lastValue: frameMeta.topic || null});
    }
    analysis.numberCandidates.forEach((item, index) => addPathScore(learning.numberPaths, item.path, Math.max(6, item.score / 50), {lastValue:item.number, rank:index + 1}));
    analysis.historyCandidates.forEach((item, index) => addPathScore(learning.historyPaths, item.path, Math.max(6, item.score / 60), {count:item.count, lastValue:(item.head || []).slice(0, 6).join(','), rank:index + 1}));
  }

  function serializeLearning(tableId){
    const learning = ensureLearning(tableId);
    return {
      samples: learning.samples,
      messageTypes: sortedMapEntries(learning.messageTypes, 6),
      numberPaths: sortedMapEntries(learning.numberPaths, 6),
      historyPaths: sortedMapEntries(learning.historyPaths, 6)
    };
  }

  function extractRecentResults(payload, analysis){
    const best = analysis?.historyCandidates?.[0];
    if(Array.isArray(best?.numbers) && best.numbers.length) return best.numbers.slice(0, 500);
    if(best?.head?.length) return best.head.slice();
    return [];
  }

  function extractSpinNumber(payload, analysis){
    const best = analysis?.numberCandidates?.[0];
    return best ? best.number : null;
  }

  function extractGameId(payload){
    return safeTableId(
      payload?.gameId ||
      payload?.game_id ||
      payload?.roundId ||
      payload?.round_id ||
      payload?.args?.gameId ||
      payload?.args?.game_id ||
      extractFirstId(payload, ['roundid','round_id','gameid','game_id'])
    );
  }

  function extractTimestamp(payload){
    return safeScalar(
      payload?.timestamp ||
      payload?.updatedAt ||
      payload?.createdAt ||
      payload?.args?.timestamp ||
      payload?.args?.updatedAt ||
      payload?.args?.createdAt
    ) || new Date().toISOString();
  }

  function extractFrameMeta(payload, meta){
    const messageType = safeScalar(
      payload?.type ||
      payload?.event ||
      payload?.action ||
      payload?.method ||
      payload?.name ||
      payload?.command ||
      payload?.kind ||
      payload?.msgType ||
      meta?.channel
    ) || 'unknown';
    const topic = safeScalar(
      payload?.topic ||
      payload?.channel ||
      payload?.subscription ||
      payload?.table ||
      payload?.tableName ||
      payload?.tableId ||
      payload?.table_id ||
      meta?.url
    ) || '';
    return { messageType, topic };
  }

  function composeTableId(tableId, casinoId){
    const finalTableId = safeTableId(tableId) || canonicalContext.tableId || pageContext.tableId || null;
    const finalCasinoId = safeTableId(casinoId) || canonicalContext.casinoId || pageContext.casinoId || null;
    if(finalTableId && looksLikeStableTableSlug(finalTableId)) return `pragmatic:${finalTableId}`;
    if(finalCasinoId && finalTableId && !looksLikeNumericNoise(finalCasinoId)) return `pragmatic:${finalCasinoId}:${finalTableId}`;
    if(finalTableId) return `pragmatic:${finalTableId}`;
    const seed = [document.referrer || '', location.origin, location.pathname, location.search].join('|');
    return 'pragmatic:page:' + btoa(unescape(encodeURIComponent(seed))).replace(/=+$/,'').slice(0, 24);
  }

  function post(path, payload, label){
    const body = JSON.stringify(payload);
    return new Promise((resolve) => {
      const finalize = (ok, meta = {}) => {
        if(DEBUG_MODE) console.log('[Pragmatic Bridge ' + label + ']', ok ? 'OK' : 'FAIL', meta);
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
            onload: (response) => finalize(response.status >= 200 && response.status < 300, { status: response.status, responseText: String(response.responseText || '').slice(0, 300) }),
            onerror: (error) => {
              console.error('[Pragmatic Bridge ' + label + ' erro GM]', error);
              finalize(false, { error: error && (error.error || error.statusText || error.message) || 'gm-error' });
            },
            ontimeout: () => {
              console.error('[Pragmatic Bridge ' + label + ' timeout GM]');
              finalize(false, { error: 'gm-timeout' });
            }
          });
          return;
        }catch(err){
          console.error('[Pragmatic Bridge ' + label + ' erro GM init]', err);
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
          const text = await res.text().catch(() => '');
          finalize(res.ok, { status: res.status, responseText: String(text || '').slice(0, 300) });
        }).catch((err) => {
          console.error('[Pragmatic Bridge ' + label + ' erro fetch]', err);
          finalize(false, { error: err && err.message || 'fetch-error' });
        });
      } catch (err) {
        console.error('[Pragmatic Bridge ' + label + ' erro]', err);
        finalize(false, { error: err && err.message || 'post-error' });
      }
    });
  }

  function gmGetText(url, label){
    return new Promise((resolve, reject) => {
      if(typeof GM_xmlhttpRequest !== 'function') return reject(new Error('GM_xmlhttpRequest indisponível'));
      try{
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          timeout: 9000,
          onload: (response) => {
            if(response.status >= 200 && response.status < 300) return resolve(String(response.responseText || ''));
            reject(new Error((label || 'GET') + ' HTTP ' + response.status));
          },
          onerror: (error) => reject(new Error(error && (error.error || error.statusText || error.message) || (label || 'GET') + ' erro GM')),
          ontimeout: () => reject(new Error((label || 'GET') + ' timeout'))
        });
      }catch(error){
        reject(error);
      }
    });
  }

  function maybeEnsureHistoryPolling(composedTableId, stableIds, seedUrl){
    const currentSlug = currentSpecificPageSlug({ url: seedUrl, pageUrl: location.href });
    const rawTableId = safeTableId(stableIds?.tableId);
    const casinoId = safeTableId(stableIds?.casinoId) || null;
    const jsessionId = safeTableId(stableIds?.jsessionId) || null;
    if(!composedTableId || !rawTableId || isEphemeralTableValue(rawTableId) || !jsessionId) return;
    if(currentSlug && /api\/lobby\/tables/i.test(String(seedUrl || ''))) return;
    const rawAlias = aliasForRawTableId(rawTableId);
    if(currentSlug && rawAlias && rawAlias !== currentSlug) return;
    const previous = historySeedsByTable.get(composedTableId) || null;
    if(previous && previous.rawTableId === rawTableId && previous.jsessionId === jsessionId) return;
    historySeedsByTable.set(composedTableId, { rawTableId, casinoId, jsessionId, seedUrl: seedUrl || location.href });
    requestHistorySnapshot(composedTableId, true).catch((error) => { if(DEBUG_MODE) console.warn('[Pragmatic Bridge history poll init]', composedTableId, error && error.message || error); });
    if(!historyPollersByTable.has(composedTableId)){
      const timer = setInterval(() => {
        requestHistorySnapshot(composedTableId, false).catch((error) => { if(DEBUG_MODE) console.warn('[Pragmatic Bridge history poll]', composedTableId, error && error.message || error); });
      }, HISTORY_POLL_MS);
      historyPollersByTable.set(composedTableId, timer);
    }
  }

  function maybeAnnounceSession(wss, tableId, casinoId, pageUrl){
    const stableIds = resolveStableIds(tableId, casinoId, { wss, url: wss || pageUrl || location.href });
    const forcedSlug = currentSpecificPageSlug({ url: wss || pageUrl || location.href, pageUrl: pageUrl || location.href });
    if(forcedSlug && !isLobbyLikeUrl(pageUrl || location.href) && !/api\/lobby\/tables/i.test(String(wss || pageUrl || '').toLowerCase())){
      learnRawTableAlias(stableIds.tableId, forcedSlug);
    }
    const composedTableId = composeTableId(forcedSlug || stableIds.tableId, stableIds.casinoId);
    const dedupeKey = `${wss || ''}|${composedTableId}|${pageUrl || location.href}`;
    if(announcedSessions.get(composedTableId) === dedupeKey){
      maybeEnsureHistoryPolling(composedTableId, stableIds, wss || pageUrl || location.href);
      return composedTableId;
    }
    announcedSessions.set(composedTableId, dedupeKey);
    post('/session', {
      wss: wss || '',
      tableId: composedTableId,
      casinoId: stableIds.casinoId || null,
      rawTableId: stableIds.tableId || null,
      pageUrl: pageUrl || location.href,
      source: 'userscript',
      provider: 'pragmatic'
    }, 'SESSION ' + composedTableId);
    maybeEnsureHistoryPolling(composedTableId, stableIds, wss || pageUrl || location.href);
    return composedTableId;
  }

  function heartbeat(){
    const hinted = currentSpecificPageSlug({ pageUrl: location.href }) || slugifyTableName(document.title || location.pathname || '') || pageContext.tableId;
    maybeAnnounceSession('', hinted, pageContext.casinoId, location.href);
  }
  function buildHistoryUrls(seed){
    const rawTableId = encodeURIComponent(seed.rawTableId);
    const jsessionId = encodeURIComponent(seed.jsessionId);
    return [
      `https://games.pragmaticplaylive.net/api/ui/statisticHistory?JSESSIONID=${jsessionId}&tableId=${rawTableId}&numberOfGames=500`,
      `https://games.pragmaticplaylive.net/api/ui/statisticHistory?JSESSIONID=${jsessionId}&tableId=${rawTableId}&noOfGames=500`,
      `https://games.pragmaticplaylive.net/api/ui/stats?JSESSIONID=${jsessionId}&noOfGames=500&tableId=${rawTableId}`
    ];
  }

  function isHistoryEndpoint(url){
    return /api\/ui\/statisticHistory/i.test(String(url || '')) && /(numberOfGames=500|noOfGames=500)/i.test(String(url || ''));
  }

  function findHistoryShift(previous, next){
    if(!Array.isArray(previous) || !Array.isArray(next) || !previous.length || !next.length) return -1;
    const maxShift = Math.min(12, next.length);
    const probeLen = Math.min(6, previous.length);
    for(let shift = 0; shift < maxShift; shift += 1){
      let matches = 0;
      for(let idx = 0; idx < probeLen && (shift + idx) < next.length; idx += 1){
        if(next[shift + idx] !== previous[idx]) break;
        matches += 1;
      }
      if(matches >= Math.min(3, probeLen)) return shift;
    }
    return -1;
  }

  function applyHistorySnapshot(tableId, numbers, source, meta = {}){
    const normalized = Array.isArray(numbers) ? numbers.map(v => safeRouletteNumber(v)).filter(n => n != null).slice(0, 500) : [];
    if(normalized.length < 50) return false;
    const previous = historyTruthByTable.get(tableId)?.numbers || [];
    if(!bootstrapHashes.get(tableId)) maybePostBootstrap(tableId, normalized, meta.gameId || null, source);
    const shift = previous.length ? findHistoryShift(previous, normalized) : -1;
    if(previous.length && shift > 0){
      normalized.slice(0, shift).reverse().forEach(number => {
        maybePostSpin(tableId, number, null, new Date().toISOString(), source, normalized);
      });
    } else if(previous.length && previous[0] !== normalized[0]) {
      maybePostSpin(tableId, normalized[0], null, new Date().toISOString(), source, normalized);
    }
    historyTruthByTable.set(tableId, {
      numbers: normalized,
      headSignature: normalized.slice(0, 12).join(','),
      updatedAt: Date.now()
    });
    return true;
  }

  async function requestHistorySnapshot(tableId, initial = false){
    const seed = historySeedsByTable.get(tableId);
    if(!seed) return false;
    const now = Date.now();
    const lastAt = lastHistoryFetchAtByTable.get(tableId) || 0;
    if(!initial && (now - lastAt) < HISTORY_FETCH_DEBOUNCE_MS) return false;
    lastHistoryFetchAtByTable.set(tableId, now);
    const urls = buildHistoryUrls(seed);
    for(const url of urls){
      try{
        const text = await gmGetText(url, 'history500');
        const payload = tryParsePayloadText(text);
        if(!payload) continue;
        const numbers = extractLargeHistoryFromPayload(payload, url);
        if(numbers.length >= 50){
          const sessionTableId = maybeAnnounceSession(url, seed.rawTableId, seed.casinoId, location.href);
          return applyHistorySnapshot(sessionTableId, numbers, 'bridge-history500', { sourceUrl:url });
        }
      }catch(error){
        if(DEBUG_MODE) console.warn('[Pragmatic Bridge history500]', tableId, url, error && error.message || error);
      }
    }
    return false;
  }

  function maybeHandleHistoryResponse(text, meta = {}){
    const url = meta.url || '';
    if(!isHistoryEndpoint(url)) return false;
    const payload = tryParsePayloadText(text);
    if(!payload) return false;
    const forcedSlug = currentSpecificPageSlug(meta);
    const stableIds = resolveStableIds(meta.rawTableId || null, meta.casinoId || null, meta);
    if(forcedSlug && stableIds.tableId) learnRawTableAlias(stableIds.tableId, forcedSlug);
    const numbers = extractLargeHistoryFromPayload(payload, url);
    if(numbers.length < 50) return false;
    const tableId = maybeAnnounceSession(url, forcedSlug || stableIds.tableId, stableIds.casinoId, location.href);
    applyHistorySnapshot(tableId, numbers, 'bridge-history500', { sourceUrl:url });
    return true;
  }


  function buildSignature(meta, analysis){
    return [
      meta.messageType || 'unknown',
      meta.topic || '-',
      analysis.numberCandidates[0]?.path || '-',
      analysis.historyCandidates[0]?.path || '-'
    ].join('|').slice(0, 280);
  }

  function shouldPostProbe(tableId, signature, hasHit){
    const now = Date.now();
    const seen = postedSignaturesByTable.get(tableId) || new Set();
    postedSignaturesByTable.set(tableId, seen);
    const lastAt = lastProbeAtByTable.get(tableId) || 0;
    const minGap = hasHit ? PROBE_INTERVAL_HIT_MS : PROBE_INTERVAL_MS;
    if(!hasHit && seen.has(signature) && !DEBUG_MODE) return {ok:false, reason:''};
    if(now - lastAt < minGap) return {ok:false, reason:''};
    const wasSeen = seen.has(signature);
    if(!wasSeen){
      seen.add(signature);
      if(seen.size > MAX_TRACKED_SIGNATURES){
        const first = seen.values().next().value;
        if(first) seen.delete(first);
      }
    }
    lastProbeAtByTable.set(tableId, now);
    return {ok:true, reason:hasHit ? 'hit' : (wasSeen && DEBUG_MODE ? 'debug' : 'new-signature')};
  }

  function maybeSendProbe(tableId, meta, payload, analysis, extractedNumber, recentResults, gameId, timestamp, frameMeta, rawTableId, casinoId){
    const hasHit = extractedNumber != null || (recentResults && recentResults.length >= 5);
    const signature = buildSignature(frameMeta, analysis);
    const decision = shouldPostProbe(tableId, signature, hasHit);
    if(!decision.ok) return;
    post('/probe', {
      tableId,
      rawTableId: safeTableId(rawTableId) || pageContext.tableId || null,
      casinoId: safeTableId(casinoId) || pageContext.casinoId || null,
      provider: 'pragmatic',
      wss: meta?.wss || meta?.url || '',
      pageUrl: location.href,
      source: `userscript-probe:${meta?.channel || 'unknown'}`,
      reason: decision.reason,
      messageType: frameMeta.messageType,
      topic: frameMeta.topic,
      signature,
      timestamp,
      gameId,
      extractedNumber,
      recentResultsCount: recentResults.length,
      numberCandidates: analysis.numberCandidates,
      historyCandidates: analysis.historyCandidates,
      learning: serializeLearning(tableId),
      rawPreview: safeJsonPreview(payload)
    }, 'PROBE ' + tableId);
  }


  function getSpinState(tableId){
    if(!spinStateByTable.has(tableId)){
      spinStateByTable.set(tableId, {
        lastGameId:null,
        lastNumber:null,
        lastHeadSignature:'',
        lastPostedAt:0,
        lastSource:''
      });
    }
    return spinStateByTable.get(tableId);
  }

  function buildHeadSignature(recentResults){
    const normalized = normalizeResultArray(recentResults).slice(0, 3);
    return normalized.length ? normalized.join(',') : '';
  }

  function shouldEmitSpin(tableId, number, gameId, recentResults, source){
    if(number == null) return false;
    const state = getSpinState(tableId);
    const now = Date.now();
    const headSignature = buildHeadSignature(recentResults);
    if(gameId){
      if(state.lastGameId && state.lastGameId === gameId) return false;
      state.lastGameId = gameId;
      state.lastNumber = number;
      state.lastHeadSignature = headSignature || state.lastHeadSignature;
      state.lastPostedAt = now;
      state.lastSource = source || '';
      return true;
    }
    if(headSignature){
      if(state.lastHeadSignature && state.lastHeadSignature === headSignature) return false;
      state.lastHeadSignature = headSignature;
      state.lastNumber = number;
      state.lastPostedAt = now;
      state.lastSource = source || '';
      return true;
    }
    const sameNumber = state.lastNumber === number;
    const elapsed = now - Number(state.lastPostedAt || 0);
    if(sameNumber && elapsed < 12000) return false;
    state.lastNumber = number;
    state.lastPostedAt = now;
    state.lastSource = source || '';
    return true;
  }

  function registerPayloadSignature(signature){
    if(!signature) return false;
    if(recentPayloadSignatures.has(signature) && !DEBUG_MODE) return false;
    recentPayloadSignatures.add(signature);
    if(recentPayloadSignatures.size > MAX_PAYLOAD_SIGNATURES){
      const first = recentPayloadSignatures.values().next().value;
      if(first) recentPayloadSignatures.delete(first);
    }
    return true;
  }

  function maybePostBootstrap(tableId, recentResults, gameId, source){
    if(!recentResults || recentResults.length < 12) return;
    const hash = recentResults.join(',');
    if(hash === bootstrapHashes.get(tableId)) return;
    bootstrapHashes.set(tableId, hash);
    const state = getSpinState(tableId);
    state.lastHeadSignature = buildHeadSignature(recentResults);
    state.lastNumber = safeRouletteNumber(recentResults[0]);
    if(gameId) state.lastGameId = gameId;
    post('/bootstrap', {
      tableId,
      lastGameId: gameId || null,
      recentResults,
      source,
      provider: 'pragmatic'
    }, 'BOOTSTRAP ' + tableId + ' • ' + recentResults.length);
  }

  function maybePostSpin(tableId, number, gameId, timestamp, source, recentResults = []){
    if(number == null) return;
    if(!shouldEmitSpin(tableId, number, gameId, recentResults, source)) return;
    const headSignature = buildHeadSignature(recentResults);
    const key = `${tableId}:${gameId || headSignature || Math.floor(Date.now() / 12000)}:${number}`;
    if(seenRounds.has(key)) return;
    seenRounds.add(key);
    if(seenRounds.size > 3000){
      const first = seenRounds.values().next().value;
      seenRounds.delete(first);
    }
    post('/spin', {
      tableId,
      gameId: gameId || null,
      number,
      timestamp: timestamp || new Date().toISOString(),
      source,
      provider: 'pragmatic'
    }, 'SPIN ' + tableId + ' • ' + number);
  }

  function inspectPayload(input, meta = {}){
    let payload = input;
    if(typeof payload === 'string'){
      payload = tryParsePayloadText(payload);
      if(!payload) return;
    }
    if(!payload || typeof payload !== 'object') return;
    const payloadSignature = `${meta.channel || 'unknown'}|${safeJsonPreview(payload).slice(0, 300)}`;
    if(!registerPayloadSignature(payloadSignature)) return;

    const hintedTableName = slugifyTableName(payload?.tableName || payload?.table_name || payload?.topic || payload?.subscription || payload?.gameName || payload?.game_name || null);
    const rawTableId = extractFirstId(payload, TABLE_HINTS) || hintedTableName || null;
    if(currentSpecificPageSlug(meta)) {
      const tableNameHint = hintedTableName || slugifyTableName(payload?.title?.key || payload?.content || null);
      if(shouldIgnoreSourceForSpecificPage(meta, tableNameHint, rawTableId)) return;
      const learnedSlug = tableNameHint || currentSpecificPageSlug(meta);
      if(rawTableId && learnedSlug) learnRawTableAlias(rawTableId, learnedSlug);
    }
    const explicitIds = resolveStableIds(rawTableId, extractFirstId(payload, CASINO_HINTS) || null, meta);
    const tableId = maybeAnnounceSession(meta.wss || meta.url || '', currentSpecificPageSlug(meta) || explicitIds.tableId, explicitIds.casinoId, location.href);
    const frameMeta = extractFrameMeta(payload, meta);
    const analysis = analyzePayload(payload, tableId);
    learnFromAnalysis(tableId, analysis, frameMeta);
    const recentResults = extractRecentResults(payload, analysis);
    const gameId = extractGameId(payload);
    const timestamp = extractTimestamp(payload);
    const number = extractSpinNumber(payload, analysis);

    maybeSendProbe(tableId, meta, payload, analysis, number, recentResults, gameId, timestamp, frameMeta, explicitIds.tableId, explicitIds.casinoId);
    if(recentResults.length >= 50) applyHistorySnapshot(tableId, recentResults, `bridge-${meta.channel || 'payload'}`, { gameId, sourceUrl: meta.url || meta.wss || '' });
    else maybePostBootstrap(tableId, recentResults, gameId, `bridge-${meta.channel || 'payload'}`);
    const historyLocked = historyTruthByTable.has(tableId) && historyTruthByTable.get(tableId)?.numbers?.length >= 50;
    const noisyAutoSource = ['dom-scan','fetch','xhr','postMessage-in','postMessage-out','messagePort-out','broadcast-out'].includes(meta.channel || '');
    if(!(historyLocked && noisyAutoSource && !gameId)) maybePostSpin(tableId, number, gameId, timestamp, `bridge-${meta.channel || 'payload'}`, recentResults);
  }

  function isPragmaticRelevantUrl(rawUrl){
    return /pragmaticplaylive\.net/i.test(String(rawUrl || ''));
  }

  function patchWebSocket(){
    const NativeWS = HOST.WebSocket;
    if(!NativeWS){
      console.warn('[Pragmatic Bridge] WebSocket nativo não encontrado.');
      return;
    }
    const PatchedWS = new Proxy(NativeWS, {
      construct(Target, args){
        const ws = Reflect.construct(Target, args);
        const wsUrl = String(args[0] || '');
        if(!isPragmaticRelevantUrl(wsUrl) && !(location.hostname || '').includes('pragmaticplaylive.net')) return ws;
        maybeAnnounceSession(wsUrl, pageContext.tableId, pageContext.casinoId, location.href);
        ws.addEventListener('message', (event) => {
          try {
            if(!(currentSpecificPageSlug({ wss: wsUrl, pageUrl: location.href }) && /wss:\/\/dga\./i.test(wsUrl))) inspectPayload(event.data, { channel:'ws', wss:wsUrl, url:wsUrl });
          } catch (error) {
            console.error('[Pragmatic Bridge ws parse erro]', error);
          }
        });
        console.log('[Pragmatic Bridge] WS detectada:', wsUrl, 'pageIds:', pageContext, 'debug:', DEBUG_MODE);
        return ws;
      }
    });
    HOST.WebSocket = PatchedWS;
  }

  function patchFetch(){
    const nativeFetch = HOST.fetch;
    if(typeof nativeFetch !== 'function') return;
    HOST.fetch = function(resource, init){
      const reqUrl = typeof resource === 'string' ? resource : (resource && resource.url) || '';
      return nativeFetch.apply(this, arguments).then((response) => {
        try{
          const url = reqUrl || response.url || '';
          const type = String(response.headers?.get('content-type') || '');
          if(!isPragmaticRelevantUrl(url) && !/json|text/i.test(type)) return response;
          const clone = response.clone();
          clone.text().then((text) => {
            if(!text || text.length > FETCH_TEXT_LIMIT) return;
            const ids = resolveStableIds(null, null, { url });
            maybeHandleHistoryResponse(text, { channel:'fetch', url, rawTableId: ids.tableId, casinoId: ids.casinoId });
            inspectPayload(text, { channel:'fetch', url });
          }).catch(() => {});
        }catch(_){ }
        return response;
      });
    };
  }

  function patchXHR(){
    const open = XMLHttpRequest.prototype.open;
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url){
      this.__bridgeUrl = url;
      return open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function(){
      this.addEventListener('load', () => {
        try{
          const url = this.__bridgeUrl || this.responseURL || '';
          const type = String(this.getResponseHeader('content-type') || '');
          if(!isPragmaticRelevantUrl(url) && !/json|text/i.test(type)) return;
          const text = typeof this.responseText === 'string' ? this.responseText : '';
          if(!text || text.length > FETCH_TEXT_LIMIT) return;
          const ids = resolveStableIds(null, null, { url });
          maybeHandleHistoryResponse(text, { channel:'xhr', url, rawTableId: ids.tableId, casinoId: ids.casinoId });
          if(!(currentSpecificPageSlug({ url, pageUrl: location.href }) && /api\/lobby\/tables/i.test(String(url || '').toLowerCase()))) inspectPayload(text, { channel:'xhr', url });
        }catch(_){ }
      });
      return send.apply(this, arguments);
    };
  }

  function patchWorker(){
    const NativeWorker = HOST.Worker;
    if(typeof NativeWorker !== 'function') return;
    HOST.Worker = new Proxy(NativeWorker, {
      construct(Target, args){
        const worker = Reflect.construct(Target, args);
        try{
          worker.addEventListener('message', (event) => {
            inspectPayload(event.data, { channel:'worker', url: String(args[0] || '') });
          });
        }catch(_){ }
        return worker;
      }
    });
  }

  function patchPostMessage(){
    const nativeWindowPostMessage = HOST.postMessage;
    if(typeof nativeWindowPostMessage === 'function'){
      HOST.postMessage = function(message){
        try { inspectPayload(message, { channel:'postMessage-out', url: location.href }); } catch(_){ }
        return nativeWindowPostMessage.apply(this, arguments);
      };
    }
    HOST.addEventListener('message', (event) => {
      try { inspectPayload(event.data, { channel:'postMessage-in', url: event.origin || location.href }); } catch(_){ }
    }, true);
    if(HOST.MessagePort && HOST.MessagePort.prototype && typeof HOST.MessagePort.prototype.postMessage === 'function'){
      const nativePortPostMessage = HOST.MessagePort.prototype.postMessage;
      HOST.MessagePort.prototype.postMessage = function(message){
        try { inspectPayload(message, { channel:'messagePort-out', url: location.href }); } catch(_){ }
        return nativePortPostMessage.apply(this, arguments);
      };
    }
    if(HOST.BroadcastChannel && HOST.BroadcastChannel.prototype && typeof HOST.BroadcastChannel.prototype.postMessage === 'function'){
      const nativeBroadcastPostMessage = HOST.BroadcastChannel.prototype.postMessage;
      HOST.BroadcastChannel.prototype.postMessage = function(message){
        try { inspectPayload(message, { channel:'broadcast-out', url: this.name || location.href }); } catch(_){ }
        return nativeBroadcastPostMessage.apply(this, arguments);
      };
    }
  }

  function parseNumbersFromElementList(elements){
    const numbers = [];
    elements.forEach(el => {
      const text = String(el.textContent || '').trim();
      if(!/^\d{1,2}$/.test(text)) return;
      const n = safeRouletteNumber(text);
      if(n != null) numbers.push(n);
    });
    return numbers;
  }

  function findDomRecentResults(){
    if(!document.documentElement) return [];
    const selectors = [
      '[class*="history"]',
      '[class*="recent-results"]',
      '[data-testid*="result-history"]',
      '[data-testid*="result"]',
      '[data-role*="result"]'
    ];
    const seen = new Set();
    let best = [];
    selectors.forEach(selector => {
      document.querySelectorAll(selector).forEach(node => {
        if(seen.has(node)) return;
        seen.add(node);
        const children = Array.from(node.querySelectorAll('*')).filter(child => {
          const text = String(child.textContent || '').trim();
          return /^\d{1,2}$/.test(text);
        });
        const numbers = collapseAdjacentDuplicates(parseNumbersFromElementList(children.length ? children : [node]));
        if(numbers.length >= 5 && numbers.length > best.length) best = numbers.slice(0, 24);
      });
    });
    return best;
  }

  function findDomWinningNumber(){
    const selectors = [
      '[class*="winning-number"]',
      '[data-testid*="winning-number"]',
      '[data-testid*="winning"]',
      '[data-role*="winning"]'
    ];
    for(const selector of selectors){
      const nodes = Array.from(document.querySelectorAll(selector));
      for(const node of nodes){
        const text = String(node.textContent || '').trim();
        const match = text.match(/\b([0-9]|[12][0-9]|3[0-6])\b/);
        if(match){
          const n = safeRouletteNumber(match[1]);
          if(n != null) return n;
        }
      }
    }
    return null;
  }

  function setupDomFallback(){
    let lastDomHash = '';
    const scan = () => {
      try{
        const tableId = maybeAnnounceSession('', pageContext.tableId, pageContext.casinoId, location.href);
        const recentResults = findDomRecentResults();
        const winningNumber = findDomWinningNumber();
        const hash = `${recentResults.join(',')}|${winningNumber ?? '-'}`;
        if(!recentResults.length && winningNumber == null) return;
        if(hash === lastDomHash && !DEBUG_MODE) return;
        lastDomHash = hash;
        if(recentResults.length >= 5){
          maybePostBootstrap(tableId, recentResults, null, 'bridge-dom');
          post('/probe', {
            tableId,
            provider: 'pragmatic',
            pageUrl: location.href,
            source: 'userscript-probe:dom',
            reason: 'dom-fallback',
            messageType: 'dom-scan',
            topic: location.pathname,
            signature: `dom|${hash}`,
            timestamp: new Date().toISOString(),
            extractedNumber: winningNumber,
            recentResultsCount: recentResults.length,
            numberCandidates: winningNumber != null ? [{path:'dom.winning', number:winningNumber, score:900}] : [],
            historyCandidates: [{path:'dom.recentResults', count:recentResults.length, head:recentResults.slice(0, 12), score:950}],
            learning: { samples:1, numberPaths: winningNumber != null ? [{path:'dom.winning', hits:1, score:24, lastValue:winningNumber}] : [], historyPaths: [{path:'dom.recentResults', hits:1, score:24, count:recentResults.length, lastValue:recentResults.slice(0,6).join(',')}] },
            rawPreview: JSON.stringify({ recentResults, winningNumber }).slice(0, MAX_RAW_PREVIEW)
          }, 'PROBE ' + tableId + ' DOM');
        }
        if(winningNumber != null) maybePostSpin(tableId, winningNumber, null, new Date().toISOString(), 'bridge-dom', recentResults);
      }catch(error){
        if(DEBUG_MODE) console.warn('[Pragmatic Bridge dom fallback erro]', error);
      }
    };
    setInterval(scan, DOM_SCAN_MS);
    document.addEventListener('readystatechange', scan, true);
    window.addEventListener('load', scan, { once:false });
    const observer = new MutationObserver(() => scan());
    const attachObserver = () => {
      if(document.documentElement) observer.observe(document.documentElement, { childList:true, subtree:true, characterData:true });
    };
    attachObserver();
  }

  patchWebSocket();
  patchFetch();
  patchXHR();
  patchWorker();
  patchPostMessage();
  setupDomFallback();
  heartbeat();
  setInterval(heartbeat, HEARTBEAT_MS);
  console.log('[Pragmatic Bridge] ativo em', location.href, 'pageIds:', pageContext, 'referrer:', document.referrer || '-');
})();
