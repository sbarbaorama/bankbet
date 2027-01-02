// Scheda Segnali: pronostici di betting_max (Betwin, TotalCorner, BasketBet, VolleyBet, bolletta mista) e stato della VM.
//
// Il progetto pingpong, sulla stessa VM, scrive i suoi in pingpong.json, con il formato di una sezione di pronostici.json.
//
// La VM scrive pronostici.json e stato.json nello stesso repository privato della sincronizzazione
// (stesso utente, repository, branch e token): qui si leggono soltanto, mai si scrivono.
// Con la scheda aperta si ricontrollano ogni minuto; GitHub risponde "non cambiato" (304) senza
// riscaricare il file finché la VM non pubblica qualcosa di nuovo.

import { gruppo } from './loghi.js';
import * as sync from './sync.js';
import * as SG from './signals.js';
import { fmtOdds } from './calc.js';
import * as LAB from './laboratorio.js';
import { raggruppa, senzaMercati } from './mercati.js';
import { elenco } from './diretta.js';

const CACHE_KEY = 'bankbet.segnali.v1';
const SEEN_KEY = 'bankbet.segnali.visti';
const POLL_MS = 60000;
const FILES = { pronostici: 'pronostici.json', stato: 'stato.json', laboratorio: 'laboratorio.json', pingpong: 'pingpong.json' };
export const PROJECTS = {
  betwin: { label: 'Betwin', short: 'Betwin', color: 'var(--s1)', desc: 'calcio pre-partita' },
  totalcorner: { label: 'TotalCorner', short: 'TotalCorner', color: 'var(--s2)', desc: 'calcio live' },
  basketbet: { label: 'BasketBet', short: 'Basket', color: 'var(--s4)', desc: 'NBA' },
  volleybet: { label: 'VolleyBet', short: 'Volley', color: 'var(--s5)', desc: 'pallavolo' },
  pingpong: { label: 'Ping pong', short: 'Ping pong', color: 'var(--s3)', desc: 'Setka Cup' },
  mista: { label: 'Bolletta mista', short: 'Mista', color: 'var(--s7)', desc: 'calcio + basket + volley' },
  mercati: { label: 'Mercati', short: 'Mercati', color: 'var(--s6)', desc: 'tutte le scelte calcolate' },
};
const ESITO = { won: ['✓', 'pos', 'centrato'], lost: ['✗', 'neg', 'sbagliato'], void: ['–', 'muted', 'nullo'] };
const PERIODS = [['7', '7 gg'], ['30', '30 gg'], ['90', '3 mesi'], ['tutto', 'Tutto']];
const JOB_LABEL = {
  'betwin-previsioni': 'Betwin previsioni', 'betwin-prepartita': 'Betwin pre-partita', 'betwin-risultati': 'Betwin risultati',
  'basket-previsioni': 'Basket previsioni', 'basket-prepartita': 'Basket pre-partita', 'basket-verifica': 'Basket verifica',
  'volley-previsioni': 'Volley previsioni', 'volley-verifica': 'Volley verifica',
  'basket-risultati': 'Basket risultati notte', 'bolletta-mista': 'Bolletta mista',
  'bankbet-esiti': 'Esiti BankBet', laboratorio: 'Laboratorio', richieste: 'Richieste dalle app', monitor: 'Monitoraggio', backup: 'Backup', manutenzione: 'Manutenzione',
};
const PART_LABEL = { totalcorner: 'TotalCorner', 'bot-betwin': 'Bot Betwin', 'bot-basketbet': 'Bot BasketBet' };

let deps = null;        // { esc, fmtOdds, openSignal, getBets, rerender, isActive, setNavDot }
let state = { pronostici: null, stato: null, laboratorio: null, pingpong: null, etag: {}, loaded: 0, error: null, loading: false };
let timer = null;
export const ui = { sub: 'piano', filter: 'all', period: '30', days: 3, aperte: new Set() };   // aperte: partite della sezione Mercati con le scelte in vista
const SUBS = [['piano', 'Piano'], ['feed', 'Feed'], ['mercati', 'Mercati'], ['rend', 'Rendimento'], ['lega', 'Lega'], ['cal', 'Calibrazione'], ['vm', 'VM']];

try {
  const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
  if (c) state = { ...state, pronostici: c.pronostici || null, stato: c.stato || null, laboratorio: c.laboratorio || null, pingpong: c.pingpong || null, loaded: c.loaded || 0 };
} catch { /* cache illeggibile: si riparte da zero */ }

export function init(d) { deps = d; }

export const lab = () => state.laboratorio;

// I progetti di pronostici.json più il ping pong, che ha il suo file.
const progetti = () => ({ ...state.pronostici?.progetti, ...(state.pingpong ? { pingpong: state.pingpong } : {}) });

// ---------- dati ----------
export async function load() {
  const cfg = sync.getConfig();
  if (!sync.isConfigured(cfg) || state.loading) return;
  state.loading = true;
  let changed = false;
  try {
    for (const [key, path] of Object.entries(FILES)) {
      const r = await sync.fetchFile(cfg, path, state[key] ? state.etag[key] : null);
      if (r.same) continue;
      state[key] = r.missing ? null : r.data;
      state.etag[key] = r.etag || null;
      changed = true;
    }
    state.error = null;
    state.loaded = Date.now();
    if (changed) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ pronostici: senzaMercati(state.pronostici), stato: state.stato, laboratorio: state.laboratorio, pingpong: state.pingpong, loaded: state.loaded })); } catch { /* spazio pieno: pazienza */ }
    }
  } catch (e) {
    state.error = navigator.onLine === false ? 'Sei offline: dati dell\'ultimo aggiornamento' : e.message;
  } finally {
    state.loading = false;
  }
  updateDot();
  if (deps?.isActive()) deps.rerender();
}

// Orario e sport di una partita dai pronostici della VM, il primo dal giorno della scommessa; '' se non ci sono (js/diretta.js, elenco).
let note = { doc: null, pp: null, l: elenco() };
function conosciute() {
  if (note.doc !== state.pronostici || note.pp !== state.pingpong) {
    note = { doc: state.pronostici, pp: state.pingpong, l: elenco() };
    for (const pr of Object.values(progetti())) for (const it of pr?.pronostici || []) { note.l.metti(it.evento, it.quando, it.sport, it.comp); for (const s of it.selezioni || []) note.l.metti(s.evento, s.quando, it.sport); }
  }
  return note.l;
}
export const orario = (evento, giorno, sport) => conosciute().orario(evento, giorno, sport);
export const sport = (evento, giorno) => conosciute().sport(evento, giorno);
export const comp = (evento, giorno, s) => conosciute().comp(evento, giorno, s);

export function startPolling() {
  if (timer) return;
  if (Date.now() - state.loaded > 15000) load();
  timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
}

export function stopPolling() {
  clearInterval(timer);
  timer = null;
}

// Pallino sulla scheda quando è arrivato un segnale TotalCorner che non hai ancora visto.
function newestSignal() {
  const list = state.pronostici?.progetti?.totalcorner?.pronostici || [];
  return list.reduce((m, p) => (p.quando > m ? p.quando : m), '');
}

function updateDot() {
  if (!deps) return;
  const newest = newestSignal();
  if (deps.isActive()) {
    if (newest) localStorage.setItem(SEEN_KEY, newest);
    deps.setNavDot(false);
  } else {
    deps.setNavDot(!!newest && newest > (localStorage.getItem(SEEN_KEY) || ''));
  }
}

export function onShow() {
  updateDot();
  startPolling();
  LAB.pollRichieste();
}

// ---------- utilità ----------
const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const pct = (x, d = 0) => (x == null ? '–' : `${x.toLocaleString('it-IT', { maximumFractionDigits: d, minimumFractionDigits: d })}%`);
const sgn = (x, d = 1) => (x == null ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toLocaleString('it-IT', { maximumFractionDigits: d, minimumFractionDigits: d })}`);
const cls = (x) => (x == null ? '' : x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const localIso = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const hhmm = (s) => String(s || '').slice(11, 16);
const ggmm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '');
// Giorno e ora di un segnale: sempre tutti e due, perché dopo mezzanotte la sola ora non basta.
const quandoTesto = (item) => [ggmm(startTime(item) || item.giorno), hhmm(startTime(item))].filter(Boolean).join(' ');
const dayLabel = (iso) => {
  const t = localIso().slice(0, 10);
  const y = localIso(new Date(Date.now() - 864e5)).slice(0, 10);
  if (iso === t) return 'Oggi';
  if (iso === y) return 'Ieri';
  return new Date(iso + 'T12:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
};
const ago = (iso) => {
  if (!iso) return 'mai';
  const t = new Date(String(iso).replace(' ', 'T'));
  const m = Math.round((Date.now() - t.getTime()) / 6e4);
  if (!Number.isFinite(m)) return '';
  if (m < 1) return 'adesso';
  if (m < 90) return `${m} min fa`;
  if (m < 48 * 60) return `${Math.round(m / 60)} ore fa`;
  return `${Math.round(m / 1440)} giorni fa`;
};

// I segnali da giocare: i mercati hanno la loro sezione (renderMercati).
function allItems() {
  const out = [];
  for (const [k, sec] of Object.entries(progetti())) {
    if (k === 'mercati') continue;
    for (const p of sec?.pronostici || []) out.push({ ...p, progetto: p.progetto || k });
  }
  return unisciRiaccesi(out);
}

// Un segnale TotalCorner spento e poi riacceso arriva dalla VM come due pronostici della stessa
// partita: resta solo l'ultimo (ha il minuto e lo stato attuali), con tutte le accensioni in ordine.
export function unisciRiaccesi(items) {
  const per = new Map();
  for (const p of items) {
    if (p.progetto !== 'totalcorner' || !p.ref) continue;
    if (!per.has(p.ref)) per.set(p.ref, []);
    per.get(p.ref).push(p);
  }
  const ultimo = new Map();
  for (const [ref, l] of per) {
    if (l.length < 2) continue;
    l.sort((a, b) => (a.quando || '').localeCompare(b.quando || ''));
    ultimo.set(ref, { ...l.at(-1), accensioni: l.map((p) => ({ quando: p.quando, minuto: p.minuto })) });
  }
  return items.flatMap((p) => {
    const u = p.progetto === 'totalcorner' && ultimo.get(p.ref);
    return !u ? [p] : u.id === p.id ? [u] : [];
  });
}

// "riacceso al 69'" (niente se il segnale si è acceso una volta sola).
export function riaccesoTesto(item) {
  const m = (item.accensioni || []).slice(1).map((a) => a.minuto).filter((x) => x != null);
  return m.length ? `riacceso al ${m.map((x) => `${x}'`).join(' e ')}` : '';
}

// Una scelta è "registrata" se in BankBet c'è già una scommessa con lo stesso riferimento e la stessa
// scelta (per le multiple: le stesse selezioni).
export function isRegistered(choice, bets) {
  const p = choice.bankbet || {};
  if (p.legs) {
    let key;
    try { key = JSON.parse(p.legs).map((l) => `${l.r || norm(l.e)}|${norm(l.s)}`).sort().join(','); } catch { return false; }
    return bets.some((b) => b.legs?.length && b.legs.map((l) => `${l.ref || norm(l.event)}|${norm(l.selection)}`).sort().join(',') === key);
  }
  if (p.ref) return bets.some((b) => b.ref === p.ref && norm(b.market) === norm(p.mkt) && norm(b.selection) === norm(p.sel));
  return bets.some((b) => norm(b.event) === norm(p.ev) && norm(b.selection) === norm(p.sel) && (b.date || '') >= (p.date || ''));
}

// Inizio del pronostico: l'orario della partita o, per una bolletta, della prima selezione ('' se ignoto).
function startTime(item) {
  return [item.quando, ...(item.selezioni || []).map((s) => s.quando)].filter(Boolean).sort()[0] || '';
}

function decided(item) {
  if (item.progetto === 'totalcorner') return item.finita || item.scelte.every((c) => c.esito);
  return item.scelte.every((c) => c.esito);
}

// ---------- azioni ----------
export const actions = {
  ...LAB.actions,
  'sg-sub'(el) { ui.sub = el.dataset.sub; deps.rerender(); },
  'sg-filter'(el) { ui.filter = el.dataset.f; deps.rerender(); },
  'sg-period'(el) { ui.period = el.dataset.p; deps.rerender(); },
  'sg-more'() { ui.days += 7; deps.rerender(); },
  'sg-refresh'() { load(); },
  'sg-match'(el) {
    const { id } = el.dataset;
    if (!ui.aperte.delete(id)) ui.aperte.add(id);
    deps.rerender();
  },
  'sg-reg'(el) {
    const item = allItems().find((p) => p.id === el.dataset.id);
    const choice = item?.scelte?.[+el.dataset.k];
    if (!choice?.bankbet) return;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(choice.bankbet)) if (v != null && v !== '') params.set(k, String(v));
    const preset = SG.fromParams(params);
    if (item.progetto === 'totalcorner') {
      preset.strategy = 'live';
      preset.live = LAB.liveCtx(item, choice.chiave);
    }
    deps.openSignal(preset);
  },
};

// ---------- vista ----------
export function render(view) {
  const { esc } = deps;
  const cfg = sync.getConfig();
  const st = state.stato;
  const vmBad = st && (!st.ok || stale(st));
  const head = `
    <div class="seg sg-tabs" role="tablist" aria-label="Sezione">
      ${SUBS.map(([k, l]) => `<button role="tab" aria-selected="${ui.sub === k}" class="${ui.sub === k ? 'on' : ''}" data-action="sg-sub" data-sub="${k}">${l}${k === 'vm' && vmBad ? ' <i class="sg-alert-dot" aria-label="problemi"></i>' : ''}</button>`).join('')}
    </div>`;
  const foot = `<div class="sg-foot hint">${state.loading ? 'Aggiorno…' : state.loaded ? `Controllato ${ago(new Date(state.loaded).toISOString())}` : ''}
    <button class="btn small ghost" data-action="sg-refresh">Aggiorna ora</button></div>`;
  let body;
  if (!sync.isConfigured(cfg)) {
    body = `<div class="card stack"><h3>Collega la VM</h3><p class="hint" style="margin:0">I pronostici arrivano dallo stesso repository GitHub privato della sincronizzazione. Configurala in <a href="#settings">Impostazioni → Sincronizzazione GitHub</a> e poi torna qui.</p></div>`;
  } else if (['piano', 'lega', 'cal'].includes(ui.sub)) {
    body = (state.error ? `<div class="alert">${esc(state.error)}</div>` : '') + (state.laboratorio
      ? (ui.sub === 'piano' ? LAB.renderPiano(state.laboratorio) : ui.sub === 'lega' ? LAB.renderLega(state.laboratorio) : LAB.renderCal(state.laboratorio))
      : `<div class="card hint">${state.loading || !state.loaded ? 'Carico il laboratorio…' : 'La VM non ha ancora pubblicato laboratorio.json: arriva con il lavoro "laboratorio" (8:05, 12:05, 17:05, 20:05) oppure lanciandolo a mano con python -m core.job laboratorio.'}</div>`);
  } else if (!state.pronostici && !state.stato && !state.pingpong) {
    body = state.error ? `<div class="alert danger">${esc(state.error)}</div>`
      : `<div class="card hint">${state.loading || !state.loaded ? 'Carico i pronostici…' : 'Nessun pronostico pubblicato dalla VM: controlla la sezione [pronostici] del config.ini e che il lavoro core.pronostici sia girato almeno una volta.'}</div>`;
  } else {
    body = (state.error ? `<div class="alert">${esc(state.error)}</div>` : '') +
      (ui.sub === 'rend' ? renderRend() : ui.sub === 'vm' ? renderVm() : ui.sub === 'mercati' ? renderMercati() : renderFeed());
  }
  view.innerHTML = `<div class="stack sg">${deps.testata('I segnali', 'I pronostici della VM, pronti da registrare', 'lavagna')}${head}${body}${sync.isConfigured(cfg) ? foot : ''}</div>`;
  LAB.bind(view);
  updateDot();
}

function projDot(k) {
  return `<i class="sg-dot" style="background:${PROJECTS[k]?.color || 'var(--muted)'}" aria-hidden="true"></i>`;
}

// Scelta di un segnale TotalCorner: da registrare (la vittoria, quella che giochi di solito, in
// evidenza), già registrata (verde) o chiusa con l'esito.
function choiceButton(item, c, k, bets) {
  const { esc } = deps;
  const reg = isRegistered(c, bets);
  const e = ESITO[c.esito];
  if (e) {
    return `<span class="sg-choice done ${e[1]}"><span>${esc(c.etichetta)}</span><small>${e[0]} ${e[2]}${reg ? ' · registrata' : ''}</small></span>`;
  }
  if (reg) return `<span class="sg-choice reg"><span>${esc(c.etichetta)}</span><small>✓ Registrata</small></span>`;
  const main = c.chiave === 'vittoria' || (c.chiave === 'over' && !item.scelte.some((x) => x.chiave === 'vittoria'));
  const r = LAB.liveRate(state.laboratorio, item.info, c.chiave, item.minuto);
  const q = r ? LAB.liveQuote(state.laboratorio, r) : null;
  const f2 = fmtOdds;
  const da = q ? `da ${f2(q.da)}` : 'Registra';
  return `<button class="sg-choice${main ? ' main' : ''}" data-action="sg-reg" data-id="${esc(item.id)}" data-k="${k}"${q ? ` title="Centra ${Math.round(r.p_min)}% (prudente, su ${r.n} segnali): si gioca con quota da ${f2(q.da)} (1 unità), da ${f2(q.due)} 2 unità"` : ''}><span>${esc(c.etichetta)}</span><small>${da}</small></button>`;
}

function itemHead(item, right, rightCls = '') {
  const { esc } = deps;
  const proj = PROJECTS[item.progetto] || { label: item.progetto };
  const left = [proj.label, item.progetto === 'totalcorner' ? item.info : null, item.comp].filter(Boolean).map(esc).join(' · ');
  return `<div class="sg-head"><span>${projDot(item.progetto)}${left}</span><span class="${rightCls}">${right}</span></div>`;
}

// Card di un pronostico ancora da giocare o in corso (live, in attesa).
function itemCard(item, bets) {
  const { esc, fmtOdds } = deps;
  if (item.progetto === 'totalcorner') {
    const live = item.acceso;
    const score = item.risultato || (item.gol ? 'gol' : '0-0');
    const right = `${ggmm(item.giorno)} · ${esc(item.minuto ?? '–')}' ${esc(item.tempo || '')} · ${esc(score)}`;
    const bits = [];
    if (riaccesoTesto(item)) bits.push(`segnale ${esc(riaccesoTesto(item))}`);
    if (!live && item.chiusura) bits.push(`segnale ${esc(item.chiusura)}`);
    if (item.gol) bits.push(`gol ${esc(item.gol.squadra)} al ${esc(item.gol.minuto)}'`);
    return `<article class="sg-card${live ? ' live' : ''}">
      ${itemHead(item, right, 'sg-score')}
      <div class="sg-title">${loghiDi(item)}${esc(item.evento)}</div>
      ${bits.length ? `<div class="sg-sub">${bits.join(' · ')}</div>` : ''}
      <div class="sg-choices">${item.scelte.map((c, k) => choiceButton(item, c, k, bets)).join('')}</div></article>`;
  }
  const c = item.scelte[0];
  const right = [quandoTesto(item), c.quota_agg_ora ? `quota agg. ${hhmm(c.quota_agg_ora)}` : ''].filter(Boolean).join(' · ');
  const odds = c.quota ? `<b class="sg-odds"${item.con_volley ? ' title="quota stimata: il volley non ha quota"' : ''}>@${item.con_volley ? '≈' : ''}${fmtOdds(c.quota_agg || c.quota)}</b>${c.quota_agg ? ` <s class="sg-old" title="quota del mattino">${fmtOdds(c.quota)}</s>` : ''}`
    : c.quota_equa ? `<span class="sg-old" title="1/probabilità del modello: conviene solo una quota più alta">quota equa ${fmtOdds(c.quota_equa)}</span>`
      : '<span class="sg-old">quota da inserire</span>';
  const what = item.tipo === 'bolletta' ? esc(c.etichetta) : `${esc(c.mercato)} · ${esc(c.selezione)}`;
  const prob = c.prob ? ` · prob ${Math.round(c.prob)}%` : '';
  const reg = isRegistered(c, bets);
  const action = reg
    ? '<span class="sg-reg-badge"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>Registrata</span>'
    : `<button class="sg-reg-btn" data-action="sg-reg" data-id="${esc(item.id)}" data-k="0">Registra</button>`;
  const legs = item.selezioni ? `<ul class="sg-legs">${item.selezioni.map((s) => {
    const e = ESITO[s.esito];
    return `<li><span>${esc(hhmm(s.quando))}</span><span>${esc(s.evento)} · <b>${esc(s.selezione)}</b>${s.quota ? ` @${fmtOdds(s.quota)}` : ''}</span><span class="${e ? e[1] : 'muted'}">${e ? e[0] : '·'}${s.risultato ? ` ${esc(s.risultato)}` : ''}</span></li>`;
  }).join('')}</ul>` : '';
  return `<article class="sg-card">
    ${itemHead(item, right)}
    <div class="sg-line"><div class="sg-main"><div class="sg-title">${loghiDi(item)}${esc(item.evento)}</div>
      <div class="sg-what">${what} ${odds}${prob}</div></div>${action}</div>${legs}</article>`;
}

// Riga compatta di un pronostico chiuso (elenco "Chiusi").
// I loghi delle squadre; per una bolletta quelli delle prime due selezioni.
const loghiDi = (item) => gruppo(item.selezioni?.length ? item.selezioni.map((s) => ({ ...s, sport: s.sport || sportRef(s.ref) || item.sport })) : [item], item.sport);
const sportRef = (ref) => ({ bw: 'Calcio', tc: 'Calcio', bb: 'Basket', vb: 'Pallavolo', pp: 'Ping pong' })[String(ref || '').slice(0, 2)];

function closedRow(item, bets) {
  const { esc, fmtOdds } = deps;
  const c = item.scelte[0];
  let detail;
  let right;
  if (item.progetto === 'totalcorner') {
    detail = `TC ${item.scelte.length === 1 ? esc(item.scelte[0].etichetta) : `${item.scelte.length} scelte`}${riaccesoTesto(item) ? ` · ${esc(riaccesoTesto(item))}` : ''}`;
    right = `${item.scelte.map((x) => { const e = ESITO[x.esito]; return `<span class="${e ? e[1] : 'muted'}" title="${esc(x.etichetta)}">${e ? e[0] : '·'}</span>`; }).join(' ')}${item.risultato ? ` <span class="muted">${esc(item.risultato)}</span>` : ''}`;
  } else {
    const q = c.quota_agg || c.quota;
    detail = `${item.tipo === 'bolletta' ? esc(c.etichetta) : esc(c.selezione)}${q ? ` @${fmtOdds(q)}` : ''}`;
    const e = ESITO[c.esito];
    right = e ? `<span class="${e[1]}">${e[0]}${item.risultato ? ` ${esc(item.risultato)}` : ` ${e[2]}`}</span>` : '<span class="muted">in corso</span>';
  }
  const reg = item.scelte.some((x) => isRegistered(x, bets));
  return `<div class="sg-row"><span class="sg-row-l">${projDot(item.progetto)}<span class="mono muted">${esc(quandoTesto(item.accensioni ? { ...item, quando: item.accensioni[0].quando } : item))}</span>${loghiDi(item)}<b>${esc(item.evento)}</b> <span class="muted">· ${detail}</span>${reg ? ' <span class="sg-mine" title="registrata in BankBet">●</span>' : ''}</span><span class="sg-row-r">${right}</span></div>`;
}

const label = (l, r = '') => `<div class="sg-label"><span>${l}</span>${r ? `<span>${r}</span>` : ''}</div>`;

function renderFeed() {
  const bets = deps.getBets();
  const items = allItems();
  const counts = { all: items.length };
  for (const p of items) counts[p.progetto] = (counts[p.progetto] || 0) + 1;
  const sel = items.filter((p) => ui.filter === 'all' || p.progetto === ui.filter);
  const today = localIso().slice(0, 10);
  const minDay = localIso(new Date(Date.now() - (ui.days - 1) * 864e5)).slice(0, 10);
  // In evidenza solo TotalCorner live e i pronostici non ancora cominciati: una partita (o la prima
  // selezione di una bolletta) già iniziata passa nell'elenco compatto del giorno, in attesa dell'esito.
  const now = localIso();
  const live = sel.filter((p) => p.progetto === 'totalcorner' && p.acceso);
  const open = sel.filter((p) => p.progetto !== 'totalcorner' && !decided(p) && (startTime(p) ? startTime(p) > now : p.giorno >= today))
    .sort((a, b) => (a.quando || '').localeCompare(b.quando || ''));
  const closed = sel.filter((p) => !live.includes(p) && !open.includes(p) && p.giorno >= minDay)
    .sort((a, b) => (b.quando || '').localeCompare(a.quando || ''));
  const byDay = new Map();
  for (const p of closed) {
    if (!byDay.has(p.giorno)) byDay.set(p.giorno, []);
    byDay.get(p.giorno).push(p);
  }
  const chips = [['all', 'Tutti'], ...Object.entries(PROJECTS).filter(([k]) => k !== 'mercati').map(([k, v]) => [k, v.short])]
    .map(([k, l]) => `<button class="sg-chip${ui.filter === k ? ' on' : ''}" data-action="sg-filter" data-f="${k}" aria-pressed="${ui.filter === k}">${l}${counts[k] ? ` ${counts[k]}` : ''}</button>`).join('');
  let html = `<div class="sg-chips">${chips}</div>`;
  if (live.length) html += label('Live ora') + live.map((p) => itemCard(p, bets)).join('');
  if (open.length) html += label(`${open.every((p) => p.giorno === today) ? 'Oggi' : 'In arrivo'} · ${open.length} in attesa`) + open.map((p) => itemCard(p, bets)).join('');
  for (const [day, list] of byDay) {
    const choices = list.flatMap((p) => p.scelte).filter((c) => c.esito === 'won' || c.esito === 'lost');
    const ok = choices.filter((c) => c.esito === 'won').length;
    html += label(`Chiusi ${deps.esc(dayLabel(day).toLowerCase())}`, choices.length ? `${ok} su ${choices.length} centrati` : '') +
      `<div class="sg-closed">${list.map((p) => closedRow(p, bets)).join('')}</div>`;
  }
  if (!live.length && !open.length && !byDay.size) html += '<div class="card hint">Nessun pronostico in questo periodo.</div>';
  if (items.some((p) => p.giorno < minDay)) html += '<button class="btn" data-action="sg-more">Mostra altri giorni</button>';
  return `<div class="sg-feed">${html}</div>`;
}

// Partita della sezione Mercati: una riga che si apre sulle scelte, divise per mercato.
function matchRow(g) {
  const { esc, fmtOdds } = deps;
  const open = ui.aperte.has(g.id);
  const choice = (c) => {
    const e = ESITO[c.esito];
    const odds = c.quota ? `<b class="sg-odds">@${fmtOdds(c.quota)}</b>` : c.quota_equa ? `<span class="sg-old" title="1/probabilità del modello: non è la quota di un bookmaker">quota equa ${fmtOdds(c.quota_equa)}</span>` : '';
    return `<li><span>${esc(c.selezione)}</span><span>${odds}</span><span>${c.prob == null ? '–' : `${Math.round(c.prob)}%`}</span><span class="${e ? e[1] : 'muted'}"${e ? ` title="${e[2]}"` : ''}>${e ? e[0] : '·'}</span></li>`;
  };
  const body = open ? `<div class="sg-mk">${g.mercati.map((m) => `<div><h4>${esc(m.nome)}</h4><ul>${m.scelte.map(choice).join('')}</ul></div>`).join('')}</div>` : '';
  return `<div class="sg-match"><button class="sg-row" data-action="sg-match" data-id="${esc(g.id)}" aria-expanded="${open}">
    <span class="sg-row-l"><span class="mono muted">${esc(hhmm(g.quando))}</span>${gruppo([g])}<b>${esc(g.evento)}</b> <span class="muted">· ${esc(g.comp || g.sport)}</span></span>
    <span class="sg-row-r">${g.risultato ? `${esc(g.risultato)} · ` : ''}<span class="muted">${g.n} ${g.n === 1 ? 'scelta' : 'scelte'}</span></span></button>${body}</div>`;
}

function renderMercati() {
  const { esc } = deps;
  const sec = state.pronostici?.progetti?.mercati;
  const partite = raggruppa(sec?.pronostici || []);
  if (!partite.length) return '<div class="card hint">Nessun mercato da mostrare: arrivano con i pronostici della VM e, per non riempire la memoria del dispositivo, si vedono solo con la rete.</div>';
  const now = localIso();
  const minDay = localIso(new Date(Date.now() - (ui.days - 1) * 864e5)).slice(0, 10);
  const next = partite.filter((g) => g.quando > now).sort((a, b) => a.quando.localeCompare(b.quando));
  const past = partite.filter((g) => !(g.quando > now) && g.giorno >= minDay).sort((a, b) => (b.quando || '').localeCompare(a.quando || ''));
  const byDay = (list) => {
    const days = new Map();
    for (const g of list) days.set(g.giorno, [...(days.get(g.giorno) || []), g]);
    return [...days];
  };
  const block = (title, list) => label(title, `${list.length} partit${list.length === 1 ? 'a' : 'e'}`) + `<div class="sg-closed">${list.map(matchRow).join('')}</div>`;
  let html = '<div class="hint">Tutte le scelte calcolate per ogni partita, anche quelle opposte (Over e Under): servono a misurare i modelli, non sono consigli di giocata.</div>';
  for (const [day, list] of byDay(next)) html += block(`In arrivo · ${esc(dayLabel(day).toLowerCase())}`, list);
  for (const [day, list] of byDay(past)) html += block(`Iniziate ${esc(dayLabel(day).toLowerCase())}`, list);
  if (partite.some((g) => g.giorno < minDay)) html += '<button class="btn" data-action="sg-more">Mostra altri giorni</button>';
  return `<div class="sg-feed">${html}</div>`;
}

function spark(series, color) {
  if (!series || series.length < 2) return '';
  const min = Math.min(0, ...series);
  const max = Math.max(0, ...series);
  const span = max - min || 1;
  const w = 300;
  const h = 44;
  const x = (i) => (i / (series.length - 1)) * w;
  const y = (v) => h - 3 - ((v - min) / span) * (h - 6);
  const last = series[series.length - 1];
  return `<svg class="sg-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Profitto cumulato: ${sgn(last, 2)} unità">
    <line x1="0" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--grid)" stroke-width="1"/>
    <polyline fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" points="${series.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/></svg>`;
}

function kpi(label, value, extra = '') {
  return `<div><div class="label-caps">${label}</div><div class="big-num sg-kpi ${extra}">${value}</div></div>`;
}

function renderRend() {
  const { esc } = deps;
  const sezioni = progetti();
  const seg = `<div class="seg" role="group" aria-label="Periodo">${PERIODS.map(([k, l]) => `<button class="${ui.period === k ? 'on' : ''}" data-action="sg-period" data-p="${k}" aria-pressed="${ui.period === k}">${l}</button>`).join('')}</div>`;
  const cards = Object.entries(PROJECTS).map(([k, meta]) => {
    const sec = sezioni[k];
    const head = `<div class="spread"><span class="sg-proj-title">${projDot(k)}${esc(meta.label)}</span><span class="hint">${esc(meta.desc)}${sec?.aggiornato ? ` · agg. ${hhmm(sec.aggiornato)}` : ''}</span></div>`;
    const r = sec?.rendimento?.[ui.period];
    if (!r) return `<div class="card stack">${head}<div class="hint">Nessun dato.</div></div>`;
    if (k === 'totalcorner') {
      const rows = Object.values(r.scelte || {}).map((s) => {
        const p = s.chiusi ? Math.round((s.centrati / s.chiusi) * 100) : null;
        return `<div class="sg-bar"><span>${esc(s.etichetta)}</span><span class="bar" role="img" aria-label="${p ?? 0}% centrati"><span style="width:${p ?? 0}%;background:${meta.color}"></span></span><b class="big-num">${pct(p)}</b><small class="muted">${s.centrati}/${s.chiusi}</small></div>`;
      }).join('');
      return `<div class="card stack">${head}<div class="hint"><b>${r.partite ?? r.segnali}</b> ${r.partite == null ? 'segnali' : 'partite'} · % centrati per scelta (i segnali non hanno quota live)</div>${rows || '<div class="hint">Nessun segnale chiuso.</div>'}</div>`;
    }
    if (k === 'volleybet') {
      const hitV = r.chiusi ? Math.round((r.centrati / r.chiusi) * 100) : null;
      const rows = Object.values(r.mercati || {}).map((s) => {
        const p = s.chiusi ? Math.round((s.centrati / s.chiusi) * 100) : null;
        return `<div class="sg-bar"><span>${esc(s.etichetta)}</span><span class="bar" role="img" aria-label="${p ?? 0}% centrate"><span style="width:${p ?? 0}%;background:${meta.color}"></span></span><b class="big-num">${pct(p)}</b><small class="muted">${s.centrati}/${s.chiusi} · prev. ${Math.round(s.previsti)}%</small></div>`;
      }).join('');
      return `<div class="card stack">${head}
        <div class="sg-kpis">${kpi('Giocate', r.pronostici)}${kpi('Centrate', pct(hitV))}${kpi('Previste', r.previsti == null ? '–' : `${Math.round(r.previsti)}%`)}${kpi('Chiuse', r.chiusi)}</div>
        <div class="hint">Senza quote: % di giocate centrate contro la probabilità media del modello. Se le centrate restano sotto le previste, il modello è troppo ottimista.</div>
        ${rows || '<div class="hint">Nessuna giocata chiusa.</div>'}</div>`;
    }
    if (k === 'mercati') {
      const rows = Object.values(r.mercati || {}).map((s) => {
        const p = s.chiusi ? Math.round((s.centrati / s.chiusi) * 100) : null;
        const roi = s.con_quota && s.roi != null ? `<span class="${cls(s.roi)}">ROI ${sgn(s.roi)}% su ${s.con_quota}</span>` : 'senza quota';
        return `<div class="sg-bar sg-bar-mk"><span>${esc(s.etichetta)}</span><span class="bar" role="img" aria-label="${p ?? 0}% centrate"><span style="width:${p ?? 0}%;background:${meta.color}"></span></span><b class="big-num">${pct(p)}</b><small class="muted">${s.centrati}/${s.chiusi} · prev. ${Math.round(s.previsti)}% · ${roi}</small></div>`;
      }).join('');
      return `<div class="card stack">${head}<div class="hint"><b>${r.chiusi}</b> scelte chiuse · % centrate contro quella prevista. Dove si registrano entrambi i lati (Over e Under, Goal e No Goal) gli errori opposti si compensano: la % da sola non dice se il modello è buono.</div>${rows || '<div class="hint">Nessuna scelta chiusa.</div>'}</div>`;
    }
    const hit = r.chiusi ? Math.round((r.centrati / r.chiusi) * 100) : null;
    const split = k === 'mista' ? ['con_volley', 'senza_volley'].filter((x) => r[x]?.chiusi)
      .map((x) => `${x === 'con_volley' ? 'con volley' : 'senza volley'} ${r[x].centrati}/${r[x].chiusi}`).join(' · ') : '';
    return `<div class="card stack">${head}
      <div class="sg-kpis">${kpi('Pronostici', r.pronostici)}${kpi('Centrati', pct(hit))}${kpi('ROI', r.roi == null ? '–' : `${sgn(r.roi)}%`, cls(r.roi))}${kpi('CLV', r.clv == null ? '–' : `${sgn(r.clv)}%`, 'ev')}</div>
      ${spark(r.serie, meta.color)}
      <div class="hint">${r.chiusi} chiusi · profitto ${sgn(r.profitto, 2)} u${r.clv_n ? ` · CLV su ${r.clv_n}` : ''}${split ? `<br>Vinte ${split}${k === 'mista' ? ' · con il volley la quota è stimata' : ''}` : ''}</div></div>`;
  }).join('');
  return `<div class="spread">${seg}</div>
    <div class="hint">Rendimento dei pronostici, 1 unità sulla quota segnalata. Le tue giocate sono in <a href="#stats">Statistiche</a>.</div>
    <div class="grid sg-rend">${cards}</div>`;
}

function stale(st) {
  const t = new Date(String(st.generato || '').replace(' ', 'T'));
  return !Number.isFinite(t.getTime()) || Date.now() - t.getTime() > 75 * 6e4;
}

function meter(label, value, warn) {
  const v = value ?? 0;
  return `<div class="meter${warn ? ' over' : ''}"><div class="top"><span>${label}</span><span class="big-num">${value == null ? '–' : `${v}%`}</span></div><div class="bar"><div style="width:${Math.min(100, v)}%"></div></div></div>`;
}

function renderVm() {
  const { esc } = deps;
  const st = state.stato;
  if (!st) return '<div class="card hint">La VM non ha ancora pubblicato stato.json: arriva al prossimo giro del monitoraggio (ogni 10 minuti).</div>';
  const old = stale(st);
  const banner = st.ok && !old
    ? `<div class="card sg-ok"><div class="big-num">TUTTO OK</div><div class="hint">ultimo controllo ${esc(ago(st.generato))} · nessun problema aperto</div></div>`
    : `<div class="card sg-bad stack"><div class="big-num">${old ? 'STATO VECCHIO' : `${st.problemi.length} PROBLEM${st.problemi.length === 1 ? 'A' : 'I'}`}</div>
        ${old ? `<div>La VM non aggiorna lo stato da ${esc(ago(st.generato))}: potrebbe essere ferma o senza rete.</div>` : ''}
        ${st.problemi.map((p) => `<div>• ${esc(p.testo)} <span class="hint">dal ${esc(hhmm(p.dal))}</span></div>`).join('')}</div>`;
  const parts = st.servizio?.parti || {};
  // ok: true = verde, false = rosso, null = nessun dato (grigio)
  const tile = (label, ok, text) => `<div class="kpi"><div class="label">${label}</div><div class="sg-tile ${ok == null ? 'na' : ok ? 'pos' : 'neg'}">● <span>${esc(text)}</span></div></div>`;
  const tiles = [
    tile('Servizio', st.servizio?.avvio ? !st.problemi.some((p) => p.chiave.startsWith('servizio')) : null, st.servizio?.avvio ? `attivo dal ${String(st.servizio.avvio).slice(8, 10)}/${String(st.servizio.avvio).slice(5, 7)} ${hhmm(st.servizio.avvio)}` : 'stato sconosciuto'),
    ...Object.entries(PART_LABEL).map(([k, l]) => tile(l, parts[k]?.ok || st.problemi.some((p) => p.chiave === k) ? !st.problemi.some((p) => p.chiave === k) : null, parts[k]?.ok ? `ok ${ago(parts[k].ok)}` : 'nessun dato')),
  ];
  const q = st.quota_api || {};
  const qLow = st.problemi.some((p) => p.chiave === 'quota-api');
  tiles.push(`<div class="kpi"><div class="label">API-Football oggi</div><div class="sg-tile ${qLow ? 'neg' : ''}">${q.rimaste == null ? '–' : `${q.rimaste} / ${q.limite} rimaste`}</div></div>`);
  const hq = st.quota_highlightly;
  if (hq && hq.rimaste != null) {
    const hLow = st.problemi.some((p) => p.chiave === 'quota-highlightly');
    tiles.push(`<div class="kpi"><div class="label">Highlightly ${hq.oggi ? 'oggi' : 'ultimo giro'}</div><div class="sg-tile ${hLow ? 'neg' : ''}">${hq.rimaste} / ${hq.limite} rimaste</div></div>`);
  }
  const r = st.risorse || {};
  const res = `<div class="card stack"><h3>Risorse</h3>
    ${meter('Disco', r.disco_pct, st.problemi.some((p) => p.chiave === 'disco'))}
    ${meter('RAM', r.ram_pct, false)}
    ${meter('Swap', r.swap_pct, st.problemi.some((p) => p.chiave === 'swap'))}
    <div class="hint">Libero ${r.disco_libero_gb ?? '–'} GB · database ${Object.entries(st.database_mb || {}).map(([k, v]) => `${esc(k)} ${v.toLocaleString('it-IT')} MB`).join(' · ') || '–'}<br>
    Ultimo backup ${st.backup?.ora ? `${esc(ago(st.backup.ora))} (${esc(st.backup.mb)} MB)` : 'mai'} · pronostici pubblicati ${esc(ago(st.pronostici?.ora))}</div></div>`;
  const last = (j) => [j.fine, j.controllo, j.inizio].filter(Boolean).sort().pop() || '';
  const jobs = [...(st.lavori || [])].sort((a, b) => last(b).localeCompare(last(a))).map((j) => {
    let txt; let c = '';
    const running = j.inizio && (!j.fine || j.inizio > j.fine);
    if (running) { txt = 'in corso'; c = 'ev'; } else if (j.fine && j.esito !== 0 && j.esito != null && (!j.controllo || j.fine >= j.controllo)) { txt = `errore (${j.esito})`; c = 'neg'; } else if (j.saltato && j.controllo && (!j.fine || j.controllo > j.fine)) { txt = 'niente da fare'; c = 'muted'; } else if (j.fine) { txt = `ok${j.durata_s != null ? ` ${j.durata_s < 90 ? `${j.durata_s}s` : `${Math.round(j.durata_s / 60)}m`}` : ''}`; c = 'pos'; } else { txt = 'mai eseguito'; c = 'muted'; }
    const t = last(j);
    return `<li><span class="mono">${t ? `${t.slice(8, 10)}/${t.slice(5, 7)} ${hhmm(t)}` : '–'}</span><span title="${esc(j.descrizione)}">${esc(JOB_LABEL[j.nome] || j.nome)}</span><span class="${c}">${esc(txt)}</span></li>`;
  }).join('');
  return `${banner}<div class="kpis sg-tiles">${tiles.join('')}</div>
    <div class="grid grid-2">${res}<div class="card stack"><h3>Lavori</h3><ul class="sg-jobs">${jobs}</ul></div></div>
    <div class="hint">Stato pubblicato dalla VM ${esc(ago(st.generato))}: si aggiorna quando un problema nasce o si risolve, e comunque ogni ora.</div>`;
}
