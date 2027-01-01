import * as store from './store.js';
import * as sync from './sync.js';
import * as C from './calc.js';
import * as S from './staking.js';
import * as SIS from './sistema.js';
import * as CO from './conti.js';
import * as PI from './piani.js';
import { NO_ACCOUNT, txDelta } from './conti.js';
import * as SG from './signals.js';
import * as SGN from './segnali.js';
import * as LAB from './laboratorio.js';
import * as LV from './live.js';
import * as LG from './loghi.js';
import * as AR from './arrivi.js';
import { sportDi } from './diretta.js';
import { lineChart, barChart, multiLineChart } from './chart.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const view = $('#view');
const dialog = $('#dialog');
const dlgForm = $('#dialogForm');

// ---------- Utility ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const nf2 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (x) => nf2.format(x || 0);
const money = (x) => `${fmt(x)} ${store.get().settings.currency}`;
const signed = (x) => `${x > 0 ? '+' : ''}${money(x)}`;
const pct = (x, d = 1) => `${(x * 100).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
const cls = (x) => (x > 0.004 ? 'pos' : x < -0.004 ? 'neg' : '');
const isoDate = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4);
  return z.toISOString().slice(0, 10);
};
const today = () => isoDate();
const daysAgo = (n) => isoDate(new Date(Date.now() - n * 864e5));
const fmtDate = (s) => {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};
const dateHead = (s) => new Date(s + 'T12:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Annulla</button>' : ''}`;
  t.classList.toggle('act', !!undo);
  if (undo) t.querySelector('button').onclick = () => { t.classList.remove('show', 'act'); undo(); toast('Operazione annullata'); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show', 'act'), undo ? 6000 : 2600);
}

function settleBet(id, status) {
  const b = store.get().bets.find((x) => x.id === id);
  if (!b) return;
  const prev = { ...b };
  store.upsert('bets', { ...b, status, settledDate: today() });
  toast(`Esito: ${C.STATUSES[status]}`, () => store.upsert('bets', prev));
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- Derivati ----------
const TX_TYPES = { deposit: 'Deposito', withdrawal: 'Prelievo', bonus: 'Bonus accreditato', transfer: 'Trasferimento', adjust: 'Rettifica saldo' };

// Dati della vista: tutto, o solo il conto scelto con il selettore (Home, Schedine, Statistiche, Bankroll).
// Puntate e Piano non dipendono dal selettore: usano il conto della scommessa (vedi scopo).
function contoScelto() {
  if (!ui.conto) return '';
  return CO.contiUsati(store.get()).find((a) => CO.stesso(a.name, ui.conto))?.name || '';
}
const viewData = () => CO.soloConto(store.get(), contoScelto());

// Dati su cui calcolare una puntata: il conto del bookmaker se ha soldi suoi, altrimenti tutto.
function scopo(book) {
  const conto = CO.contoProprio(store.get(), book);
  return { conto, d: CO.soloConto(store.get(), conto) };
}

// Conto su cui si gioca il Piano; '' finché non ci sono almeno due conti con soldi propri.
function pianoConto() {
  const list = CO.contiPropri(store.get());
  if (list.length < 2) return '';
  const { lastBookmaker } = store.get().settings;
  for (const n of [ui.pianoConto, lastBookmaker, defaultOf('bookmakers')]) {
    const a = n && list.find((x) => CO.stesso(x.name, n));
    if (a) return a.name;
  }
  return list[0].name;
}

function pianoContoSeg() {
  const sel = pianoConto();
  if (!sel) return '';
  return `<div class="conto-seg" role="group" aria-label="Conto su cui giocare il piano">${CO.contiPropri(store.get()).map((a) => `<button class="${a.name === sel ? 'on' : ''}" data-action="piano-conto" data-conto="${esc(a.name)}" aria-pressed="${a.name === sel}"><span>Gioca su ${esc(a.name)}</span><b>${money(a.balance)}</b></button>`).join('')}</div>`;
}

function contoSeg() {
  const list = CO.contiUsati(store.get());
  if (list.length < 2) return '';
  const sel = contoScelto();
  const item = (name, label, balance) => `<button class="${name === sel ? 'on' : ''}" data-action="conto" data-conto="${esc(name)}" aria-pressed="${name === sel}"><span>${esc(label)}</span><b>${money(balance)}</b></button>`;
  return `<div class="conto-seg" role="group" aria-label="Conto da mostrare">${item('', 'Tutti i conti', balances().balance)}${list.map((a) => item(a.name, a.name, a.balance)).join('')}</div>`;
}

function balances(d = store.get()) {
  const tx = d.transactions.reduce((a, t) => a + txDelta(t), 0);
  const bonus = d.transactions.filter((t) => t.type === 'bonus').reduce((a, t) => a + +t.amount, 0);
  const moved = d.transactions.filter((t) => t.type === 'giro').reduce((a, t) => a + t.amount, 0); // trasferimenti, solo su un conto
  const profit = d.bets.reduce((a, b) => a + C.betProfit(b), 0);
  const pendingStake = d.bets.filter((b) => !C.isSettled(b)).reduce((a, b) => a + C.realStake(b), 0);
  const balance = tx + profit;
  const adjust = d.transactions.filter((t) => t.type === 'adjust').reduce((a, t) => a + +t.amount, 0);
  return { balance, available: balance - pendingStake, pendingStake, deposited: tx - bonus - adjust - moved, moved, bonus, adjust, profit };
}

const accounts = () => CO.conti(store.get());

function usesAccounts() {
  return store.get().transactions.some((t) => t.type === 'transfer' || (t.bookmaker || '').trim());
}

function lossSince(fromDate, bets = store.get().bets) {
  const p = profitBetween(fromDate, bets);
  return p < 0 ? -p : 0;
}

// Limiti da controllare: quelli comuni sulla somma dei conti e quelli di ogni conto.
function limiti() {
  const d = store.get();
  return ['', ...CO.contiUsati(d).map((a) => a.name)].map((conto) => ({ conto, l: CO.limitiDi(d.settings, conto), bets: CO.soloConto(d, conto).bets }));
}

function stopLossAlerts() {
  const out = [];
  for (const { conto, l, bets } of limiti()) {
    const su = conto ? ` su ${conto}` : '';
    const day = lossSince(today(), bets);
    const week = lossSince(daysAgo(6), bets);
    if (l.dailyStopLoss > 0 && day >= l.dailyStopLoss) out.push(`Stop-loss giornaliero${su} raggiunto: perdita oggi ${money(day)} (limite ${money(l.dailyStopLoss)}). Fermati per oggi${su}.`);
    else if (l.dailyStopLoss > 0 && day >= l.dailyStopLoss * 0.75) out.push(`Attenzione: perdita oggi${su} ${money(day)}, vicina al limite di ${money(l.dailyStopLoss)}.`);
    if (l.weeklyStopLoss > 0 && week >= l.weeklyStopLoss) out.push(`Stop-loss settimanale${su} raggiunto: perdita ultimi 7 giorni ${money(week)} (limite ${money(l.weeklyStopLoss)}).`);
  }
  return out;
}

function infoAlerts() {
  const d = store.get();
  const out = [];
  for (const { conto, l, bets } of limiti()) {
    const todayP = profitBetween(today(), bets);
    if (l.dailyStopWin > 0 && todayP >= l.dailyStopWin) out.push(`Obiettivo di giornata${conto ? ` su ${esc(conto)}` : ''} raggiunto (${signed(todayP)}): è un buon momento per fermarti.`);
  }
  const stale = d.bets.filter((b) => !C.isSettled(b) && b.date < daysAgo(2)).length;
  if (stale) out.push(`<span>${stale === 1 ? 'Una scommessa è' : `${stale} scommesse sono`} ancora "in corso" da più di due giorni: aggiorna l'esito.</span> <a href="#bets" data-action="show-pending" data-tutti="1">Aggiorna</a>`);
  return out;
}

function masanielloInfo(m) {
  const linked = store.get().bets
    .filter((b) => b.masanielloId === m.id)
    .sort((a, b) => ((a.settledDate || a.date) + (a.createdAt || 0) < (b.settledDate || b.date) + (b.createdAt || 0) ? -1 : 1));
  if (PI.daPronos(m)) return { state: PI.statoPiano(m, linked), linked };
  const state = C.masanielloState(m, linked);
  if (state && m.closed && state.status === 'active') state.status = 'closed';
  return { state, linked };
}

const MSTATUS = { active: 'Attivo', won: 'Completato ✓', lost: 'Fallito', closed: 'Chiuso' };

function currentUnit(d = store.get()) {
  const { points } = C.bankrollSeries(d.bets, d.transactions);
  return S.unitValue(d.settings, points, balances(d).balance, today().slice(0, 8) + '01');
}

// Limite all'esposizione (puntate in corso + nuova) come % del saldo, sul conto della scommessa.
function exposureCap(amount, existingId, d) {
  const s = d.settings;
  if (!(s.maxExposurePct > 0) || !(amount > 0)) return { amount, capped: false };
  const b = balances(d);
  const own = existingId ? +(d.bets.find((x) => x.id === existingId && !C.isSettled(x) && !x.freebet)?.stake || 0) : 0;
  const room = Math.max(0, (b.balance * s.maxExposurePct) / 100 - (b.pendingStake - own));
  return amount > room ? { amount: room, capped: true } : { amount, capped: false };
}

function suggestStake(v, existingId) {
  const d = store.get();
  const s = d.settings;
  const { conto, d: dc } = scopo(choiceValue(v, 'bookmaker'));
  const su = conto ? ` su ${conto}` : '';
  const available = Math.max(0, balances(dc).available);
  const odds = num(v.odds);
  const capped = (r) => {
    const c = exposureCap(r.amount, existingId, dc);
    return c.capped ? { amount: c.amount, text: `${r.text} · ridotta per l'esposizione massima (${s.maxExposurePct}% del saldo${su})` } : r;
  };
  if (v.strategy === 'live') {
    if (!liveCtx) return { amount: null, text: 'Puntata live: registra la scelta dal segnale TotalCorner in Segnali' };
    const own = existingId ? +(dc.bets.find((x) => x.id === existingId)?.stake || 0) : 0;
    return LAB.liveStake(liveCtx, odds, own, conto);
  }
  if (v.strategy === 'flat') {
    return capped({ amount: (available * s.flatPct) / 100, text: `Flat ${s.flatPct}% del disponibile${su}` });
  }
  if (v.strategy === 'kelly') {
    let p = num(v.prob) / 100;
    if (!(odds > 1) || !(p > 0)) return { amount: null, text: 'Inserisci quota e probabilità stimata' };
    let note = '';
    if (s.kellyAdaptive) {
      const r = S.estimateReliability(d.bets);
      p = S.shrinkProb(p, odds, r.w);
      note = ` · stima corretta a ${pct(p)} (affidabilità ${Math.round(r.w * 100)}%)`;
    }
    const k = C.kelly(p, odds, s.kellyFraction, s.kellyCap);
    if (k.full <= 0) return { amount: 0, text: `Nessun valore (EV ${pct(k.edge)}): Kelly consiglia di non giocare${note}` };
    return capped({ amount: (available * k.pct) / 100, text: `Kelly ${({ 1: 'pieno', 0.5: '½', 0.25: '¼', 0.1: '1/10' })[+s.kellyFraction] || '×' + s.kellyFraction}: ${pct(k.pct / 100, 2)} del disponibile${su}${k.capped ? ' (limitato dal tetto)' : ''}${note}` });
  }
  if (v.strategy === 'units') {
    const conf = num(v.confidence);
    const u = currentUnit(dc);
    if (!(conf > 0)) return { amount: null, text: `1 unità${su} = ${money(u.unit)}: scegli la fiducia` };
    return capped({ amount: conf * u.unit, text: `${conf} ${conf === 1 ? 'unità' : 'unità'} × ${money(u.unit)}${su}` });
  }
  if (v.strategy === 'target') {
    if (!(odds > 1)) return { amount: null, text: `Inserisci la quota (obiettivo ${money(s.targetWin)})` };
    return capped({ amount: S.targetStake(+s.targetWin, odds), text: `Per vincere ${money(s.targetWin)} a quota ${fmtOdds(odds)}` });
  }
  if (v.strategy === 'masaniello') {
    const m = d.masaniello.find((x) => x.id === v.masanielloId);
    if (!m) return { amount: null, text: 'Seleziona un Masaniello' };
    if (PI.daPronos(m)) return { amount: null, text: 'La puntata la calcola il piano in Pronos' };
    const { state } = masanielloInfo(m);
    if (!state || state.status !== 'active') return { amount: 0, text: `Masaniello ${MSTATUS[state?.status] || ''}` };
    const amt = C.masanielloStake(state, odds);
    return { amount: amt, text: `Masaniello evento ${state.i + 1}/${state.plan.N} (${state.w}/${state.plan.K} vinte) a quota ${odds > 1 ? odds : state.plan.q}` };
  }
  if (v.strategy === 'cycle') {
    const c = d.cycles.find((x) => x.id === v.cycleId);
    if (!c) return { amount: null, text: 'Seleziona un ciclo' };
    if (PI.daPronos(c)) return { amount: null, text: 'La puntata la calcola il ciclo in Pronos' };
    const { state } = cycleInfo(c);
    if (state.status !== 'active') return { amount: 0, text: `Ciclo ${CSTATUS[state.status]}` };
    const other = state.pending.filter((b) => b.id !== existingId).length;
    return { amount: state.next, text: `${S.CYCLE_TYPES[c.type].name}, passo ${state.played + 1}${other ? ' (attenzione: c\'è già una giocata in corso nel ciclo)' : ''}` };
  }
  return { amount: null, text: '' };
}

// ---------- Grafica: testata delle pagine, icone, loghi ----------
const segnoSvg = (d) => `<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = {
  won: segnoSvg('M5 12l5 5 9-10'), lost: segnoSvg('M6 6l12 12M18 6L6 18'), void: segnoSvg('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3'),
  piu: segnoSvg('M12 5v14M5 12h14'), incolla: segnoSvg('M8 5H6v16h12V5h-2M9 3h6v4H9z'),
};
// Titolo grande, una riga di spiegazione, l'immagine della pagina e i suoi comandi.
function testata(titolo, sotto, immagine, azioni = '') {
  return `<header class="testata"><div class="testata-t"><h1>${titolo}</h1>${sotto ? `<p>${sotto}</p>` : ''}</div>${azioni ? `<div class="testata-az">${azioni}</div>` : ''}<img src="img/${immagine}.webp" alt=""></header>`;
}
// Le partite di una scommessa con il loro sport: servono per i loghi e per le righe della schedina.
const partiteDi = (b) => (b.sistema ? b.sistema.partite.map((p) => ({ ...p, evento: p.event, picks: p.esiti }))
  : b.legs?.length ? b.legs.map((l) => ({ ...l, evento: l.event, picks: [l] }))
  : [{ evento: b.event, picks: [b], sport: b.sport, comp: b.competition }]).map((p) => {
  const sport = sportDi(p, b, SGN.sport(p.evento, b.date));
  return { ...p, sport, comp: p.comp || SGN.comp(p.evento, b.date, sport) };
});
const sportDella = (b) => (LG.codice(b.sport) ? b.sport : '');

// ---------- Router ----------
const ui = {
  betFilter: { q: '', status: '', sport: '', period: '' },
  betLimit: 100,
  toolTab: 'masaniello',
  statPeriod: 'all',
  statGroup: 'sport',
  openMasaniello: null,
  openCycle: null,
  sim: null,
  simResult: null,
  homePeriod: '30',
  homeMode: (() => { try { return localStorage.getItem('bankbet.homeMode') || 'profit'; } catch { return 'profit'; } })(),
  conto: (() => { try { return localStorage.getItem('bankbet.conto') || ''; } catch { return ''; } })(),
  pianoConto: (() => { try { return localStorage.getItem('bankbet.pianoConto') || ''; } catch { return ''; } })(),
  txType: 'deposit',
  txBook: '',
  focusTx: false,
  calMonth: null,
};

const views = { home: renderHome, bets: renderBets, live: renderLive, signals: renderSignals, tools: renderTools, stats: renderStats, bankroll: renderBankroll, settings: renderSettings };

// Scheda Segnali (js/segnali.js): pronostici e stato della VM betting_max.
function renderSignals() { SGN.render(view); }
// Scheda Live (js/live.js): le partite delle scommesse in corso.
function renderLive() { LV.render(view); }

function current() {
  const v = location.hash.slice(1);
  return views[v] ? v : 'home';
}

function render() {
  const name = current();
  // Strumenti stanno nelle Impostazioni: sulla barra resta acceso Impostazioni
  const tab = name === 'tools' ? 'settings' : name;
  for (const a of $$('#tabs a')) a.classList.toggle('active', a.dataset.view === tab);
  if (name === 'signals') SGN.onShow(); else SGN.stopPolling();
  if (name === 'live') LV.onShow(); else LV.onHide();
  document.body.classList.toggle('on-home', name === 'home');
  document.body.classList.toggle('on-signals', name === 'signals');
  document.body.classList.toggle('on-live', name === 'live');
  const scroll = window.scrollY;
  const focusId = document.activeElement?.id;
  views[name]();
  if (ui.storeError) view.insertAdjacentHTML('afterbegin', `<div class="alert danger" style="margin-bottom:16px">${esc(ui.storeError)}</div>`);
  renderTop();
  if (focusId && document.getElementById(focusId)) {
    const el = document.getElementById(focusId);
    el.focus();
    if (el.setSelectionRange && el.type === 'text') el.setSelectionRange(el.value.length, el.value.length);
  }
  window.scrollTo(0, scroll);
}

function renderTop() {
  $('#crumb').textContent = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  const b = balances();
  $('#topBalance').innerHTML = `${money(b.balance)}<small>${contoScelto() ? 'tutti i conti, ' : ''}disponibile ${money(b.available)}</small>`;
}

window.addEventListener('hashchange', () => { if (handleIncoming()) return; render(); window.scrollTo(0, 0); });

// ---------- HOME ----------
const PERIODS = [['7', '7G', 7], ['30', '30G', 30], ['90', '3M', 90], ['365', 'Anno', 365], ['all', 'Tutto', 0]];
const fmtOdds = (o) => (+o || 0).toFixed(2).replace('.', ',');
const STRAT_LABEL = { flat: 'Flat', kelly: 'Kelly', units: 'Unità', target: 'Profitto fisso', masaniello: 'Masaniello', cycle: 'Ciclo', piano: 'Piano', live: 'Live' };

function profitBetween(from, bets = store.get().bets) {
  return bets
    .filter((b) => C.isSettled(b) && (b.settledDate || b.date) >= from)
    .reduce((a, b) => a + C.betProfit(b), 0);
}

function renderHome() {
  let d = store.get();
  if (!d.transactions.length && !d.bets.length) {
    view.innerHTML = `
      <div class="card stack benvenuto">
        <img src="img/monete.webp" alt="">
        <h1>Benvenuto in BankBet</h1>
        <p class="muted" style="margin:0">Per iniziare imposta il bankroll iniziale: è la cifra che dedichi alle scommesse, separata dal resto delle tue finanze.</p>
        <label class="field">Bankroll iniziale (${esc(d.settings.currency)})
          <input id="initBank" inputmode="decimal" placeholder="es. 500">
        </label>
        <button class="btn primary" data-action="init-bank">Inizia</button>
        <p class="hint" style="margin:0">Hai già dei dati su un altro dispositivo? Vai su <a href="#settings">Impostazioni → Sincronizzazione</a> o importa un backup.</p>
      </div>`;
    return;
  }
  d = viewData();
  const conto = contoScelto();
  const b = balances(d);
  const sum = C.summarize(d.bets);
  const st = C.streaks(d.bets);
  const alerts = stopLossAlerts();
  const series = C.bankrollSeries(d.bets, d.transactions);
  const per = PERIODS.find((p) => p[0] === ui.homePeriod) || PERIODS[1];
  const from = per[2] ? daysAgo(per[2] - 1) : '';

  // Vista "Profitto" (predefinita): solo le scommesse, i depositi non muovono la linea.
  // Vista "Bankroll": il saldo, con depositi e prelievi disegnati come gradini tratteggiati.
  const mode = ui.homeMode === 'bank' ? 'bank' : 'profit';
  let base = series.points;
  if (mode === 'profit') {
    base = base.filter((p) => p.kind !== 'tx').map((p) => ({ ...p, value: p.profit, ev: p.evProfit, tx: null }));
    if (series.points.length) base = [{ ...series.points[0], value: 0, ev: 0, profit: 0, tx: null, t: series.points[0].t - 1 }, ...base];
  }
  // Serie nel periodo, con la linea attesa riallineata all'inizio del periodo.
  let pts = base;
  if (from) {
    const before = pts.filter((p) => p.date < from);
    const start = before[before.length - 1];
    pts = (start ? [{ ...start, tx: null, date: from, t: Date.parse(from + 'T00:00:00') }] : []).concat(pts.filter((p) => p.date >= from));
  }
  if (pts.length) {
    if (mode === 'profit') {
      // il profitto del periodo parte da zero
      const v0 = pts[0].value, e0 = pts[0].ev;
      pts = pts.map((p) => ({ ...p, value: p.value - v0, ev: p.ev - e0, profit: p.profit - v0 }));
    } else {
      const off = pts[0].value - pts[0].ev;
      pts = pts.map((p) => ({ ...p, ev: p.ev + off }));
    }
    const last = pts[pts.length - 1];
    if (last.t < Date.now()) pts.push({ ...last, tx: null, date: today(), t: Date.now() });
  }
  const txCount = mode === 'bank' ? pts.filter((p) => p.tx).length : 0;
  const dd = C.maxDrawdownRange(pts);
  const windowBets = d.bets.filter((x) => C.isSettled(x) && (!from || (x.settledDate || x.date) >= from));
  const lk = C.luck(windowBets);
  const hasEst = d.bets.some((x) => C.betExpected(x) != null);
  const todayP = profitBetween(today(), d.bets);
  const todayN = d.bets.filter((x) => C.isSettled(x) && (x.settledDate || x.date) === today()).length;
  const periodP = profitBetween(from || '0000-00-00', d.bets);
  const monthStart = today().slice(0, 8) + '01';
  const monthP = profitBetween(monthStart, d.bets);
  const monthN = d.bets.filter((x) => C.isSettled(x) && (x.settledDate || x.date) >= monthStart).length;
  const pending = d.bets.filter((x) => !C.isSettled(x)).sort((a, z) => (a.date < z.date ? -1 : 1));
  const activeM = d.masaniello.map((m) => ({ m, ...masanielloInfo(m) })).filter((x) => x.state?.status === 'active');
  const activeC = d.cycles.map((c) => ({ c, ...cycleInfo(c) })).filter((x) => x.state.status === 'active');
  const chiuse = d.bets.filter(C.isSettled).sort((a, z) => ((a.settledDate || a.date) === (z.settledDate || z.date) ? (z.updatedAt || 0) - (a.updatedAt || 0) : (a.settledDate || a.date) < (z.settledDate || z.date) ? 1 : -1)).slice(0, 4);
  const inPer = per[2] ? (per[2] === 365 ? 'nell\'ultimo anno' : `negli ultimi ${per[2]} giorni`) : 'in totale';

  view.innerHTML = `
    <div class="home">
      ${alerts.map((a) => `<div class="alert danger">${esc(a)}</div>`).join('')}
      ${infoAlerts().map((a) => `<div class="alert">${a}</div>`).join('')}
      <section class="prima">
        <div>
          <h1>Il tuo bankroll${conto ? ` su ${esc(conto)}` : ''}</h1>
          <div class="hero-value">${money(b.balance)}</div>
          <p>${todayN ? `<b class="${cls(todayP)}">${signed(todayP)} oggi</b>` : 'Nessun esito oggi'}, <b class="${cls(periodP)}">${signed(periodP)}</b> ${inPer}.</p>
        </div>
        <img src="img/monete.webp" alt="" width="760" height="322">
      </section>
      ${contoSeg()}
      <div class="barra">
        <dl>
          <div><dt>Disponibile${info('available')}</dt><dd>${money(b.available)}</dd></div>
          <div><dt>In gioco${info('pending')}</dt><dd>${money(b.pendingStake)}</dd></div>
          ${lk.n ? `<div title="Profitto reale meno profitto atteso, sulle ${lk.n} scommesse del periodo con probabilità stimata o quota di chiusura"><dt>Fortuna vs EV${info('luck')}</dt><dd class="${cls(lk.luck)}">${signed(lk.luck)}</dd></div>` : ''}
        </dl>
        <div class="actions">
          <button class="btn" data-action="paste-signal">${IC.incolla}Incolla segnale</button>
          <button class="btn primary" data-action="new-bet">${IC.piu}Nuova scommessa</button>
        </div>
      </div>
      <div class="griglia">
        <div class="home-main">
          <section>
            <div class="testa">
              <h2>${mode === 'profit' ? 'Il profitto' : 'Il saldo'}</h2>
              <div class="legend">
                <span><i></i>${mode === 'profit' ? 'Profitto' : 'Bankroll'}</span>
                ${txCount ? '<span><i class="tx"></i>Depositi e prelievi</span>' : ''}
                ${hasEst ? '<span><i class="ev"></i>Atteso (EV)</span>' : ''}
                ${dd.range ? '<span><i class="dd"></i>Drawdown max</span>' : ''}
              </div>
              <div class="comandi">
                <div class="seg mode-seg" role="group" aria-label="Cosa mostra il grafico">${[['profit', 'Profitto'], ['bank', 'Bankroll']].map(([k, l]) => `<button class="${k === mode ? 'on' : ''}" data-action="home-mode" data-mode="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>
                <div class="seg" role="group" aria-label="Periodo">${PERIODS.map(([k, l]) => `<button class="${k === per[0] ? 'on' : ''}" data-action="home-period" data-period="${k}" aria-pressed="${k === per[0]}">${l}</button>`).join('')}</div>
              </div>
            </div>
            <div class="chart-wrap"><canvas class="chart" id="chBank" role="img" aria-label="${mode === 'profit' ? 'Profitto delle scommesse nel periodo selezionato, senza depositi e prelievi' : 'Andamento del bankroll nel periodo selezionato, con depositi e prelievi evidenziati'}"></canvas></div>
          </section>
          <div class="kpis quattro">
            ${kpi('Yield', `<span class="${cls(sum.yield)}">${sum.yield > 0 ? '+' : ''}${pct(sum.yield)}</span>`, sum.freebetN ? `su ${money(sum.staked)}, freebet escluse` : `su ${money(sum.staked)} giocati`, 'yield')}
            ${kpi('Win rate', pct(sum.winRate, 0), `${sum.settled} chiuse, quota media ${sum.avgOdds ? fmtOdds(sum.avgOdds) : '—'}`, 'winrate')}
            ${kpi('Profitto del mese', `<span class="${cls(monthP)}">${signed(monthP)}</span>`, `${monthN} ${monthN === 1 ? 'chiusa' : 'chiuse'} da inizio mese`, 'month')}
            ${kpi('Max drawdown', `<span class="${series.maxDrawdown > 0 ? 'neg' : ''}">${series.maxDrawdown > 0 ? '−' : ''}${money(series.maxDrawdown)}</span>`, `serie attuale ${st.current}`, 'drawdown')}
          </div>
          <section>
            <div class="testa"><h2>In corso${pending.length ? `, ${pending.length} ${pending.length === 1 ? 'schedina' : 'schedine'}` : ''}</h2>${pending.length ? `<span class="link">${pending.length > 6 ? '<a href="#bets" data-action="show-pending">Tutte</a>' : ''}<a href="#live" data-action="live">Segui in diretta</a></span>` : ''}</div>
            ${pending.some((x) => !x.legs?.length && !x.sistema) ? '<div class="hint swipe-hint">Scorri una schedina singola: a destra vinta, a sinistra persa.</div>' : ''}
            ${pending.length ? `<div class="bet-list">${pending.slice(0, 6).map(betItem).join('')}</div>`
              : `<div class="vuoto"><img src="img/schedina.webp" alt=""><p>Nessuna scommessa in corso.</p><button class="btn primary" data-action="new-bet">${IC.piu}Nuova scommessa</button></div>`}
          </section>
        </div>
        <aside class="home-side">
          ${calendarCard(d.bets)}
          ${chiuse.length ? `<section><div class="testa"><h2>Ultime chiuse</h2><span class="link"><a href="#bets">Tutte</a></span></div><div class="ultime">${chiuse.map(betRow).join('')}</div></section>` : ''}
          ${limitsCard()}
          ${activeM.length || activeC.length ? `<section><div class="testa"><h2>Cicli attivi</h2><span class="link"><a href="#tools" data-action="tool-tab" data-tab="${activeM.length ? 'masaniello' : 'cycles'}">Gestisci</a></span></div>
            ${activeM.map(masanielloMini).join('') + activeC.map(cycleMini).join('')}</section>` : ''}
        </aside>
      </div>
    </div>`;

  lineChart($('#chBank'), pts, {
    emptyText: mode === 'profit' ? 'Nessuna scommessa chiusa nel periodo' : 'Nessun movimento nel periodo',
    fmtValue: mode === 'profit' ? signed : money,
    fmtTx: (tx) => {
      const name = { deposit: 'Deposito', withdrawal: 'Prelievo', bonus: 'Bonus', adjust: 'Rettifica', giro: 'Trasferimento' }[tx.type] || 'Movimento';
      return `${tx.delta >= 0 ? '⬆' : '⬇'} ${name} ${signed(tx.delta)}`;
    },
    ddRange: dd.maxDrawdown > 0 ? dd.range : null,
    fmtDate: (t) => new Date(t).toLocaleDateString('it-IT', per[2] > 90 || !per[2] ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }),
  });
}

function limitsCard() {
  const sel = contoScelto();
  const gruppi = limiti().filter((g) => (!sel || g.conto === sel) && (g.l.dailyStopLoss > 0 || g.l.weeklyStopLoss > 0 || g.l.monthlyGoal > 0));
  const titolo = `Limiti e obiettivi${sel ? ` · ${esc(sel)}` : ''}`;
  if (!gruppi.length) {
    return `<section class="limiti-vuoti"><img src="img/podio.webp" alt="" width="760" height="563"><h2>${titolo}</h2>
      <p>Uno stop giornaliero${sel ? ` su ${esc(sel)}` : ''} ti aiuta a fermarti nelle giornate storte.</p><a class="btn" href="#settings">Imposta un limite</a></section>`;
  }
  const meter = (label, used, limit) => {
    const w = Math.min(100, (used / limit) * 100);
    return `<div class="meter ${used >= limit ? 'over' : ''}">
      <div class="top"><span>${label}</span><span class="big-num">${fmt(used)} / ${money(limit)}</span></div>
      <div class="bar" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(w)}"><div style="width:${w}%"></div></div></div>`;
  };
  const goal = (label, monthP, target) => {
    const w = Math.max(0, Math.min(100, (monthP / target) * 100));
    return `<div class="meter goal ${monthP >= target ? 'done' : ''}">
      <div class="top"><span>${label}</span><span class="big-num ${cls(monthP)}">${signed(monthP)} / ${money(target)}</span></div>
      <div class="bar" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(w)}"><div style="width:${w}%"></div></div></div>`;
  };
  return `<section><div class="testa"><h2>${titolo}</h2><span class="link"><a href="#settings">Modifica</a></span></div>
    ${gruppi.map(({ conto, l, bets }) => {
      const su = conto && !sel ? ` · ${esc(conto)}` : '';
      return `${l.dailyStopLoss > 0 ? meter(`Perdita oggi${su}`, lossSince(today(), bets), l.dailyStopLoss) : ''}
    ${l.weeklyStopLoss > 0 ? meter(`Perdita ultimi 7 giorni${su}`, lossSince(daysAgo(6), bets), l.weeklyStopLoss) : ''}
    ${l.monthlyGoal > 0 ? goal(`Obiettivo del mese${su}`, profitBetween(today().slice(0, 8) + '01', bets), l.monthlyGoal) : ''}`;
    }).join('')}</section>`;
}

function calendarCard(bets) {
  const nowMonth = today().slice(0, 7);
  const base = ui.calMonth || nowMonth;
  const [Y, M] = base.split('-').map(Number);
  const first = new Date(Y, M - 1, 1);
  const days = new Date(Y, M, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const daily = new Map();
  for (const x of bets) {
    if (!C.isSettled(x)) continue;
    const k = x.settledDate || x.date;
    if (k.slice(0, 7) === base) daily.set(k, (daily.get(k) || 0) + C.betProfit(x));
  }
  const maxAbs = Math.max(0, ...[...daily.values()].map(Math.abs));
  const total = [...daily.values()].reduce((a, v) => a + v, 0);
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="day out" aria-hidden="true"></div>');
  for (let dd = 1; dd <= days; dd++) {
    const iso = `${base}-${String(dd).padStart(2, '0')}`;
    const v = daily.get(iso);
    let c = '', tip = 'Nessuna giocata chiusa';
    if (iso > today()) { c = 'future'; tip = ''; }
    else if (v != null) {
      const strong = maxAbs > 0 && Math.abs(v) >= maxAbs / 2 ? 2 : 1;
      c = v > 0.004 ? `p${strong}` : v < -0.004 ? `n${strong}` : '';
      tip = signed(v);
    }
    if (iso === today()) c += ' today';
    cells.push(`<div class="day ${c}" title="${esc(fmtDate(iso) + (tip ? ' · ' + tip : ''))}">${dd}</div>`);
  }
  while (cells.length % 7) cells.push('<div class="day out" aria-hidden="true"></div>');
  const label = first.toLocaleDateString('it-IT', { month: 'long', year: base.slice(0, 4) === nowMonth.slice(0, 4) ? undefined : 'numeric' });
  return `<section>
    <div class="testa">
      <h2 class="mese">${esc(label)}</h2><strong class="mese-tot ${cls(total)}">${signed(total)}</strong>
      <div class="cal-nav">
        <button data-action="cal-move" data-step="-1" aria-label="Mese precedente">‹</button>
        <button data-action="cal-move" data-step="1" aria-label="Mese successivo" ${base >= nowMonth ? 'disabled' : ''}>›</button>
      </div>
    </div>
    <div class="cal">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((x) => `<div class="dow">${x}</div>`).join('')}${cells.join('')}</div>
    <div class="cal-legend"><span>perdita</span><i style="background:var(--heat-neg2)"></i><i style="background:var(--heat-neg1)"></i><i style="background:var(--heat-0)"></i><i style="background:var(--heat-pos1)"></i><i style="background:var(--heat-pos2)"></i><span>vincita</span></div>
  </section>`;
}

const pianoMini = (x, state) => `<div class="mcard">
    <div class="spread"><strong>${esc(x.name)}</strong><span class="big-num" style="font-size:1.25rem;font-weight:600">${money(state.capital)}</span></div>
    <div class="mpath" aria-label="Esiti del piano">${state.history.filter((h) => h !== 'V').slice(-11).map((h) => `<span class="${h}">${h === 'W' ? 'V' : 'P'}</span>`).join('')}</div>
    <div class="spread hint"><span>da Pronos · <span class="${cls(state.profit)}">${signed(state.profit)}</span></span>${state.pending.length ? `<span>In corso ${money(state.inGioco)}</span>` : ''}</div>
  </div>`;

function masanielloMini({ m, state }) {
  if (PI.daPronos(m)) return pianoMini(m, state);
  const { plan } = state;
  const seq = state.history.filter((h) => h !== 'V');
  const cells = [];
  for (let i = 0; i < plan.N; i++) {
    if (i < seq.length) cells.push(`<span class="${seq[i]}">${seq[i] === 'W' ? 'V' : 'P'}</span>`);
    else if (i === seq.length) cells.push(`<span class="cur">${i + 1}</span>`);
    else cells.push(`<span class="next">${i + 1}</span>`);
  }
  return `<div class="mcard">
    <div class="spread"><strong>${esc(m.name)}</strong><span class="big-num" style="font-size:1.25rem;font-weight:600">${money(state.capital)}</span></div>
    <div class="mpath" aria-label="Esiti del ciclo">${cells.join('')}</div>
    <div class="spread hint"><span>${state.w}/${plan.K} vinte · ${state.losses}/${plan.N - plan.K} errori</span>
    <span>Prossima <strong class="big-num" style="font-size:1.05rem;color:var(--text)">${money(C.masanielloStake(state))}</strong> @${fmtOdds(plan.q)}</span></div>
  </div>`;
}

function cycleMini({ c, state }) {
  if (PI.daPronos(c)) return pianoMini(c, state);
  const seq = state.history.filter((h) => h !== 'V').slice(-11);
  const cells = seq.map((h) => `<span class="${h}">${h === 'W' ? 'V' : 'P'}</span>`).concat(`<span class="cur">${state.played + 1}</span>`);
  return `<div class="mcard">
    <div class="spread"><strong>${esc(c.name)}</strong><span class="big-num" style="font-size:1.25rem;font-weight:600">${money(state.capital)}</span></div>
    <div class="mpath" aria-label="Esiti del ciclo">${cells.join('')}</div>
    <div class="spread hint"><span>${S.CYCLE_TYPES[c.type].name} · <span class="${cls(state.profit)}">${signed(state.profit)}</span></span>
    <span>Prossima <strong class="big-num" style="font-size:1.05rem;color:var(--text)">${money(state.next)}</strong></span></div>
  </div>`;
}

// Spiegazioni brevi dei termini (pulsante "i").
const GLOSSARY = {
  yield: ['Yield', 'Profitto diviso per il totale giocato. +5% vuol dire che, in media, ogni 100 € puntati ne hai guadagnati 5. Le freebet sono escluse perché la puntata non è denaro tuo.'],
  winrate: ['Win rate', 'Percentuale di scommesse vinte sul totale di quelle chiuse (le rimborsate non contano). Da sola non dice se guadagni: dipende anche dalle quote.'],
  profit: ['Profitto', 'Somma di vincite e perdite delle scommesse chiuse nel periodo, freebet comprese.'],
  month: ['Profitto del mese', 'Profitto delle scommesse chiuse dal primo giorno del mese corrente.'],
  drawdown: ['Max drawdown', 'La perdita più grande accumulata da un picco di profitto al punto più basso successivo. Misura quanto è stata dura la fase peggiore.'],
  streak: ['Serie', 'Vinte (V) o perse (P) consecutive in corso, con le serie più lunghe registrate.'],
  clv: ['CLV', 'Closing line value: quanto la tua quota era migliore di quella alla chiusura del mercato. Positivo in modo costante è il segnale più affidabile di un vantaggio reale.'],
  luck: ['Fortuna vs EV', 'Profitto reale meno profitto atteso, calcolato sulle scommesse con probabilità stimata. Positivo: sei stato più fortunato del previsto; negativo: meno.'],
  available: ['Disponibile', 'Saldo meno le puntate delle scommesse ancora in corso: è la cifra su cui si calcolano le puntate suggerite.'],
  pending: ['In gioco', 'Somma delle puntate delle scommesse non ancora chiuse (le freebet non contano).'],
};

function info(key) {
  const g = GLOSSARY[key];
  return g ? `<button type="button" class="info" data-action="info" data-k="${key}" aria-label="Cos'è ${esc(g[0])}?">i</button>` : '';
}

function kpi(label, value, sub, infoKey) {
  return `<div class="kpi"><div class="label">${label}${infoKey ? info(infoKey) : ''}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

const vinteTesto = (s) => { const n = SIS.colonneVinte(s); return n === 1 ? '1 colonna vinta' : `${n} colonne vinte`; };

// Una schedina: la testata con il tipo, una riga per partita con ora, loghi, pronostico e quota, poi puntata e vincita.
function betItem(b) {
  const settled = C.isSettled(b);
  const p = C.betProfit(b);
  const multi = !!b.legs?.length;
  const partite = partiteDi(b);
  const tipo = b.sistema ? 'Sistema' : multi ? `Multipla di ${partite.length}` : 'Singola';
  const meta = [(multi || b.sistema) && !/^(multipla|sistema)\b/i.test(b.event || '') ? b.event : '', b.sport, b.competition, b.sistema ? SIS.descrizione(b.sistema) : '', STRAT_LABEL[b.strategy]].filter(Boolean).join(', ');
  const pick = (l) => {
    const st = l === b ? '' : l.status || 'pending';
    return `<span class="pick ${st}" title="${esc(l.market || '')}">${IC[st] || ''}<span>${esc(LV.nomePick(l))}</span></span><span class="odds">${fmtOdds(l.odds)}</span>`;
  };
  const riga = (x) => {
    const due = LG.squadre(x.evento), inizio = SGN.orario(x.evento, b.date, x.sport), ora = inizio.slice(11, 16);
    const quando = fmtDate(inizio.slice(0, 10) || b.date).slice(0, 5);   // il giorno sempre: di notte la sola ora non basta
    return `<li><span class="ora">${ora || quando}${ora && quando ? `<small>${quando}</small>` : ''}</span>
      <span class="sqs">${due ? due.map((n) => `<span>${LG.logo(x.sport, n, x.comp)}<b>${esc(n)}</b></span>`).join('') : `<span><b>${esc(x.evento || x.selection || 'Scommessa')}</b></span>`}${x.score ? `<small>${esc(x.score)}</small>` : ''}</span>
      <span class="esiti">${x.picks.map(pick).join('')}</span></li>`;
  };
  return `
    <article class="bet ${settled ? 'settled' : ''}" data-action="edit-bet" data-id="${b.id}"${!settled && !multi && !b.sistema ? ' data-swipe' : ''}>
      <header>${LG.pallone(sportDella(b))}<h3>${tipo}</h3><span class="meta">${esc(meta)}</span>${b.freebet ? '<span class="chip strat">Freebet</span>' : ''}${settled ? `<span class="chip ${b.status}">${C.STATUSES[b.status]}</span>` : ''}</header>
      <ul class="partite">${partite.map(riga).join('')}</ul>
      <footer>${b.bookmaker ? `<span>${esc(b.bookmaker)}</span>` : ''}<span>Puntata <b>${money(b.stake)}</b></span>${multi ? `<span>Quota <b>${fmtOdds(b.odds)}</b></span>` : ''}${settled
        ? `<span>Esito <b class="${cls(p)}">${signed(p)}</b>${C.betBonus(b) > 0.004 ? ` <span class="bonus-tag">bonus ${signed(C.betBonus(b))}</span>` : ''}</span>`
        : b.sistema ? `<span>Colonna migliore <b>${money(SIS.colonnaMigliore(b.sistema, b.freebet))}</b></span><span>Fino a <b class="pos">${money(SIS.incassoMassimo(b.sistema, b.freebet))}</b></span>`
        : `<span>Vincita <b class="pos">${money((+b.stake || 0) * ((+b.odds || 0) - (b.freebet ? 1 : 0)))}</b></span>`}</footer>
      ${!settled && !multi && !b.sistema ? `<div class="quick">
        <button class="btn ok" data-action="settle" data-id="${b.id}" data-status="won">${IC.won}Vinta</button>
        <button class="btn ko" data-action="settle" data-id="${b.id}" data-status="lost">${IC.lost}Persa</button>
        <button class="btn vd" data-action="settle" data-id="${b.id}" data-status="void">${IC.void}Rimb.</button>
      </div>` : ''}
    </article>`;
}

// Riga compatta per una scommessa chiusa: si tocca per aprirla.
function betRow(b) {
  const p = C.betProfit(b);
  const isMulti = !!(b.legs && b.legs.length);
  const pick = b.sistema ? `Sistema · ${vinteTesto(b.sistema)} su ${SIS.colonne(b.sistema)}` : isMulti ? `Multipla ×${b.legs.length}` : [b.market, b.selection].filter(Boolean).join(': ');
  const bonus = C.betBonus(b);
  const meta = [pick, b.bookmaker, b.freebet ? 'Freebet' : '', bonus > 0.004 ? `bonus ${signed(bonus)}` : ''].filter(Boolean).join(' · ');
  const res = b.status === 'void' ? 'Rimborsata' : b.status === 'cashout' ? `Cashout ${signed(p)}` : signed(p);
  return `<button type="button" class="bet-row" data-action="edit-bet" data-id="${b.id}" aria-label="${esc(`${b.event || 'Scommessa'}, ${C.STATUSES[b.status]}, ${signed(p)}`)}">
    ${LG.gruppo(partiteDi(b), sportDella(b))}
    <span class="r-main"><span class="r-title">${esc(b.event || b.selection || 'Scommessa')}</span><span class="r-meta">${esc(meta)}</span></span>
    <span class="r-side"><span class="r-odds">${b.sistema ? '' : `@${fmtOdds(b.odds)}`}</span><span class="r-res ${b.status === 'void' ? '' : cls(p)}">${res}</span></span>
  </button>`;
}

// ---------- SCOMMESSE ----------
function filteredBets() {
  const f = ui.betFilter;
  const q = f.q.trim().toLowerCase();
  let from = '';
  if (f.period === '7') from = daysAgo(6);
  if (f.period === '30') from = daysAgo(29);
  if (f.period === 'month') from = today().slice(0, 8) + '01';
  if (f.period === 'year') from = today().slice(0, 5) + '01-01';
  return viewData().bets
    .filter((b) => !f.status || (f.status === 'settled' ? C.isSettled(b) : b.status === f.status))
    .filter((b) => !f.sport || b.sport === f.sport)
    .filter((b) => !from || b.date >= from)
    .filter((b) => !q || [b.event, b.selection, b.market, b.competition, b.bookmaker, b.tags, b.notes, b.sport, ...(b.sistema?.partite || []).map((p) => p.event)]
      .join(' ').toLowerCase().includes(q))
    .sort((a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1));
}

function distinct(field) {
  return [...new Set(store.get().bets.map((b) => b[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function renderBets() {
  const f = ui.betFilter;
  const list = filteredBets();
  const s = C.summarize(list);
  const pend = list.filter((b) => !C.isSettled(b)).sort((a, z) => (a.date < z.date ? -1 : a.date > z.date ? 1 : 0));
  const settledDay = (b) => b.settledDate || b.date;
  const closed = list.filter(C.isSettled)
    .sort((a, z) => (settledDay(a) === settledDay(z) ? (z.updatedAt || 0) - (a.updatedAt || 0) : settledDay(a) < settledDay(z) ? 1 : -1));
  const dayTot = new Map();
  for (const b of closed) dayTot.set(settledDay(b), (dayTot.get(settledDay(b)) || 0) + C.betProfit(b));
  const shown = closed.slice(0, ui.betLimit);
  let lastDate = '';
  const rows = shown.map((b) => {
    const k = settledDay(b);
    const head = k !== lastDate
      ? `<div class="date-head"><span>${esc(dateHead(k))}</span><span class="big-num ${cls(dayTot.get(k))}">${signed(dayTot.get(k))}</span></div>` : '';
    lastDate = k;
    return head + betRow(b);
  }).join('');
  const pendStake = pend.reduce((a, b) => a + C.realStake(b), 0);
  view.innerHTML = `
    <div class="stack">
      ${testata('Le tue schedine', `${pend.length} in corso, ${closed.length} chiuse`, 'schedina', `<button class="btn" data-action="paste-signal">${IC.incolla}Incolla segnale</button>`)}
      ${contoSeg()}
      <div class="filters">
        <input class="search" id="fQ" type="search" aria-label="Cerca nelle schedine" placeholder="Cerca evento, selezione, tag…" value="${esc(f.q)}">
        <select id="fStatus" aria-label="Filtra per esito">
          <option value="">Tutti gli esiti</option>
          <option value="pending" ${f.status === 'pending' ? 'selected' : ''}>In corso</option>
          <option value="settled" ${f.status === 'settled' ? 'selected' : ''}>Chiuse</option>
          ${Object.entries(C.STATUSES).filter(([k]) => k !== 'pending').map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
        <select id="fSport" aria-label="Filtra per sport"><option value="">Tutti gli sport</option>${distinct('sport').map((x) => `<option ${f.sport === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <select id="fPeriod" aria-label="Filtra per periodo">
          ${[['', 'Sempre'], ['7', 'Ultimi 7 giorni'], ['30', 'Ultimi 30 giorni'], ['month', 'Questo mese'], ['year', "Quest'anno"]]
            .map(([k, v]) => `<option value="${k}" ${f.period === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      <div class="kpis quattro">
        ${kpi('Scommesse', s.count, '')}
        ${kpi('Giocato', money(s.staked), '')}
        ${kpi('Profitto', `<span class="${cls(s.profit)}">${signed(s.profit)}</span>`, '')}
        ${kpi(`Yield${s.freebetN ? '*' : ''}`, `<span class="${cls(s.yield)}">${pct(s.yield)}</span>`, '')}
      </div>
      ${!list.length ? '<div class="empty">Nessuna scommessa. Tocca + per aggiungerne una.</div>' : ''}
      ${pend.length ? `<section class="stack" style="gap:10px">
        <div class="sec-head"><h2>In corso, ${pend.length}</h2><span class="hint">${money(pendStake)} in gioco</span></div>
        <div class="bet-list">${pend.map(betItem).join('')}</div></section>` : ''}
      ${closed.length ? `<section class="stack" style="gap:6px">
        <div class="sec-head"><h2>Chiuse, ${closed.length}</h2>${s.freebetN ? '<span class="hint">* yield senza freebet</span>' : ''}</div>
        <div class="row-list">${rows}</div></section>` : ''}
      ${closed.length > shown.length ? `<button class="btn" data-action="more-bets">Mostra altre (${closed.length - shown.length})</button>` : ''}
    </div>`;
  const bind = (id, key) => $(id).addEventListener(id === '#fQ' ? 'input' : 'change', (e) => {
    ui.betFilter[key] = e.target.value;
    ui.betLimit = 100;
    render();
  });
  bind('#fQ', 'q'); bind('#fStatus', 'status'); bind('#fSport', 'sport'); bind('#fPeriod', 'period');
}

function exportCSV(list = filteredBets()) {
  const rows = [['Data', 'Data esito', 'Sport', 'Competizione', 'Evento', 'Mercato', 'Selezione', 'Bookmaker', 'Quota', 'Quota chiusura', 'Puntata', 'Esito', 'Incasso', 'Profitto', 'Strategia', 'Prob. stimata %', 'Freebet', 'Selezioni multipla o sistema', 'Tag', 'Note']];
  const n = (x) => (x === '' || x == null || Number.isNaN(+x) ? '' : String(+x).replace('.', ','));
  for (const b of list) {
    rows.push([b.date, b.settledDate || '', b.sport, b.competition, b.event, b.market, b.selection, b.bookmaker,
      b.sistema ? '' : n(b.odds), n(b.closingOdds), n(b.stake), C.STATUSES[b.status], n(b.payout), n(C.round2(C.betProfit(b))), b.strategy, n(b.prob), b.freebet ? 'sì' : '',
      b.sistema ? b.sistema.partite.map((p) => `${p.event}: ${p.esiti.map((l) => `${l.market} ${l.selection} @${String(l.odds).replace('.', ',')} (${C.LEG_STATUSES[l.status] || ''})`).join(' / ')}`).join(' | ')
      : (b.legs || []).map((l) => `${l.event} ${l.market} ${l.selection} @${String(l.odds).replace('.', ',')} (${C.LEG_STATUSES[l.status] || ''})`).join(' | '), b.tags, b.notes]);
  }
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download(`bankbet-scommesse-${today()}.csv`, '﻿' + csv, 'text/csv');
}

// ---------- Dialog scommessa ----------
let dlgSubmit = null;
// I listener dei singoli dialoghi vengono rimossi all'apertura del successivo (il form è sempre lo stesso).
let dlgCtl = new AbortController();
const dlgOn = () => ({ signal: dlgCtl.signal });

function openDialog(title, body, foot, onSubmit) {
  dlgForm.innerHTML = `
    <div class="dlg-head"><h2>${title}</h2><button type="button" class="icon-btn" data-close aria-label="Chiudi">✕</button></div>
    <div class="dlg-body">${body}</div>
    <div class="dlg-foot">${foot}</div>`;
  dlgSubmit = onSubmit;
  dlgCtl.abort();
  dlgCtl = new AbortController();
  if (!dialog.open) dialog.showModal();
}

dlgForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (dlgSubmit && dlgSubmit(e.submitter?.value || 'save') !== false) dialog.close();
});
dlgForm.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) dialog.close();
});
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

function datalist(id, field) {
  return `<datalist id="${id}">${distinct(field).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
}

// ---------- Menù a tendina con "Altro" (sport, bookmaker) ----------
const OTHER = '__altro';
const LISTS = {
  sports: { def: 'defaultSport', title: 'Sport' },
  markets: { def: 'defaultMarket', title: 'Mercato' },
  bookmakers: { def: 'defaultBookmaker', title: 'Bookmaker' },
};

function listOf(key) {
  const l = store.get().settings[key];
  return Array.isArray(l) && l.length ? l : store.emptyData().settings[key];
}

function defaultOf(key) {
  const l = listOf(key);
  const d = store.get().settings[LISTS[key].def];
  return l.includes(d) ? d : l[0];
}

// Menù con le voci della lista più "Altro"; un valore non in elenco apre "Altro" già compilato.
function choiceField(label, name, list, value, placeholder, cls = '') {
  const isOther = value != null && !list.includes(value);
  return `<div class="field-stack ${cls}">
    <label class="field">${label}
      <select name="${name}Sel" data-choice="${name}">${list.map((x) => `<option ${x === value ? 'selected' : ''}>${esc(x)}</option>`).join('')}
        <option value="${OTHER}" ${isOther ? 'selected' : ''}>Altro</option></select></label>
    <input name="${name}Other" value="${isOther ? esc(value) : ''}" placeholder="${placeholder}" aria-label="${label}: altro" ${isOther ? '' : 'hidden'}>
  </div>`;
}

const choiceValue = (fd, name) => (fd[`${name}Sel`] === OTHER ? fd[`${name}Other`] || '' : fd[`${name}Sel`] || '').trim();

function legRow(l = {}) {
  return `<div class="leg">
    <input data-leg="event" value="${esc(l.event || '')}" placeholder="Evento" aria-label="Evento">
    <input data-leg="market" value="${esc(l.market || '')}" placeholder="Mercato" list="dlMarket" aria-label="Mercato">
    <input data-leg="selection" value="${esc(l.selection || '')}" placeholder="Selezione" aria-label="Selezione">
    <input data-leg="odds" value="${l.odds ? String(l.odds).replace('.', ',') : ''}" inputmode="decimal" placeholder="Quota" aria-label="Quota">
    <input type="hidden" data-leg="ref" value="${esc(l.ref || '')}">
    <input type="hidden" data-leg="sport" value="${esc(l.sport || '')}">
    <select data-leg="status" aria-label="Esito">${Object.entries(C.LEG_STATUSES).map(([k, t]) => `<option value="${k}" ${(l.status || 'pending') === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <button type="button" class="btn small ghost" data-leg-del aria-label="Rimuovi selezione">✕</button>
  </div>`;
}

function readLegs(f) {
  return $$('.leg', f).map((row) => ({
    event: row.querySelector('[data-leg="event"]').value.trim(),
    market: row.querySelector('[data-leg="market"]').value.trim(),
    selection: row.querySelector('[data-leg="selection"]').value.trim(),
    odds: num(row.querySelector('[data-leg="odds"]').value),
    status: row.querySelector('[data-leg="status"]').value,
    ref: row.querySelector('[data-leg="ref"]')?.value || '',
    ...(row.querySelector('[data-leg="sport"]')?.value ? { sport: row.querySelector('[data-leg="sport"]').value } : {}),
  })).filter((l) => l.event || l.selection || l.odds > 0);
}

// ---------- Sistema nel modulo ----------
function sisEsito(l = {}) {
  return `<div class="sis-es" data-market="${esc(l.market || '')}"${l.stimata ? ' data-stimata' : ''}>
    <input data-sis="selection" value="${esc(l.selection || '')}" placeholder="Pronostico" aria-label="Pronostico">
    <input data-sis="odds" value="${l.odds ? String(l.odds).replace('.', ',') : ''}" inputmode="decimal" placeholder="Quota" aria-label="Quota"${l.stimata ? ' title="Quota stimata: scrivi quella vera"' : ''}>
    <select data-sis="status" aria-label="Esito del pronostico">${Object.entries(C.LEG_STATUSES).map(([k, t]) => `<option value="${k}" ${(l.status || 'pending') === k ? 'selected' : ''}>${k === 'void' ? 'Rimb.' : t}</option>`).join('')}</select>
    <button type="button" class="btn small ghost" data-sis-del aria-label="Togli pronostico">✕</button>
    ${/^multi esiti/i.test(l.market || '') ? `<small>${esc(l.market)}</small>` : ''}
  </div>`;
}

function sisPartita(p = {}) {
  return `<div class="sis-p" data-quando="${esc(p.quando || '')}">
    <div class="sis-h">
      <input data-sis="event" value="${esc(p.event || '')}" placeholder="Inter - Milan" aria-label="Partita">
      <input data-sis="score" value="${esc(p.score || '')}" placeholder="Risultato" autocomplete="off" aria-label="Risultato finale, per esempio 2-1">
    </div>
    <div class="sis-e">${(p.esiti?.length ? p.esiti : [{}]).map(sisEsito).join('')}</div>
    <div class="sis-a"><button type="button" class="btn small ghost" data-sis-add>+ Pronostico</button>
      <button type="button" class="btn small ghost" data-sis-void>Annullata</button>
      <button type="button" class="btn small ghost" data-sis-togli>Togli partita</button></div>
  </div>`;
}

function readSistema(f) {
  const val = (el, k) => el.querySelector(`[data-sis="${k}"]`).value.trim();
  return {
    colonna: num(f.colonna.value) || 0, ...(+f.taglia.value ? { taglia: +f.taglia.value } : {}),
    partite: $$('.sis-p', f).map((p) => ({
      event: val(p, 'event'), quando: p.dataset.quando, score: val(p, 'score'),
      esiti: $$('.sis-es', p).map((e) => ({
        market: e.dataset.market, selection: val(e, 'selection'), odds: num(val(e, 'odds')) || '', stimata: 'stimata' in e.dataset, status: val(e, 'status'),
      })).filter((e) => e.selection || e.odds),
    })).filter((p) => p.event || p.esiti.length),
  };
}

// Segnale live in registrazione (tipo, scelta, minuto): serve a suggerire la puntata per fascia.
let liveCtx = null;
function openBet(id, preset = {}) {
  const d = store.get();
  liveCtx = preset.live || null;
  const existing = id ? d.bets.find((b) => b.id === id) : null;
  const b = existing || {
    date: today(), status: 'pending', strategy: d.settings.lastStrategy || 'flat',
    sport: defaultOf('sports'), market: defaultOf('markets'), bookmaker: defaultOf('bookmakers'), ...preset,
  };
  const activeM = d.masaniello.filter((m) => (!PI.daPronos(m) && masanielloInfo(m).state?.status === 'active') || m.id === b.masanielloId);
  const activeC = d.cycles.filter((c) => (!PI.daPronos(c) && cycleInfo(c).state.status === 'active') || c.id === b.cycleId);
  const v = (k) => esc(b[k] ?? '');
  // numeri nei campi con la virgola, come nel resto dell'app
  const dv = (k) => (b[k] === '' || b[k] == null ? '' : esc(String(b[k]).replace('.', ',')));
  const isMulti = !!(b.legs && b.legs.length);
  const isSis = !!b.sistema;
  // l'incasso calcolato dalle colonne non si riscrive nel campo: resterebbe fermo correggendo un esito
  const payoutAuto = isSis && b.status === 'won' && Math.abs(C.betBonus(b)) < 0.006;
  const legsInit = isMulti ? b.legs : [{}, {}];
  const detailsSummary = [fmtDate(b.date), b.sport, b.competition].filter(Boolean).join(' · ');
  const body = `
    <div class="row checks">
      <label class="check"><input type="checkbox" name="isMulti" value="1" ${isMulti ? 'checked' : ''}> Multipla</label>
      <label class="check"><input type="checkbox" name="isSis" value="1" ${isSis ? 'checked' : ''}> Sistema</label>
      <label class="check"><input type="checkbox" name="freebet" value="1" ${b.freebet ? 'checked' : ''}> Freebet (puntata non tua)</label>
    </div>
    <div class="form-grid">
      <label class="field full">Evento<input name="event" value="${v('event')}" placeholder="Inter – Milan" autocomplete="off"></label>
      <div class="full" id="legsBox" ${isMulti ? '' : 'hidden'}>
        <div class="legs">${legsInit.map(legRow).join('')}</div>
        <button type="button" class="btn small" data-leg-add>+ Selezione</button>
      </div>
      <div class="full" id="sisBox" ${isSis ? '' : 'hidden'}>
        <div class="sis">${(isSis ? b.sistema.partite : [{}, {}]).map(sisPartita).join('')}</div>
        <button type="button" class="btn small" data-sis-partita>+ Partita</button>
        <label class="field sis-t">Partite in ogni colonna<select name="taglia">${[...new Set(['', 2, 3, 4, 5, b.sistema?.taglia || ''])].map((t) => `<option value="${t}" ${(b.sistema?.taglia || '') === t ? 'selected' : ''}>${t === '' ? 'Tutte' : t === 2 ? '2 (a coppie)' : t}</option>`).join('')}</select></label>
        <p class="hint">Scrivi il risultato finale e gli esiti si segnano da soli; i corner si segnano a mano.</p>
      </div>
      ${choiceField('Mercato', 'market', listOf('markets'), isMulti || isSis ? defaultOf('markets') : b.market ?? '', 'Scrivi il mercato', 'single')}
      <label class="field single">Selezione<input name="selection" value="${isMulti || isSis ? '' : v('selection')}" placeholder="1"></label>
      <label class="field" id="colF">A colonna (${esc(d.settings.currency)})<input name="colonna" inputmode="decimal" value="${b.sistema?.colonna ? String(b.sistema.colonna).replace('.', ',') : ''}" placeholder="0,05"></label>
      <label class="field" id="oddsF">Quota<input name="odds" inputmode="decimal" value="${dv('odds')}" required placeholder="1,85"></label>
      <label class="field">Puntata (${esc(d.settings.currency)})<input name="stake" inputmode="decimal" value="${dv('stake')}" required placeholder="0,00"></label>
    </div>
    <div class="suggest" id="suggest"></div>
    <div id="evLine" class="hint"></div>
    <div class="form-grid">
      <label class="field" id="stratF">Strategia
        <select name="strategy">
          ${[['flat', 'Flat (% fissa)'], ['kelly', 'Kelly'], ['units', 'Unità a fiducia'], ['target', 'Profitto fisso'], ['masaniello', 'Masaniello'], ['cycle', 'Ciclo progressivo'], ['piano', 'Piano del giorno'], ['live', 'Segnale live'], ['manual', 'Manuale']]
            .map(([k, l]) => `<option value="${k}" ${b.strategy === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label>
      <label class="field" id="mSel">Masaniello
        <select name="masanielloId"><option value="">—</option>
          ${activeM.map((m) => `<option value="${m.id}" ${b.masanielloId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
        </select></label>
      <label class="field" id="cSel">Ciclo
        <select name="cycleId"><option value="">—</option>
          ${activeC.map((c) => `<option value="${c.id}" ${b.cycleId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select></label>
      <label class="field" id="confF">Fiducia
        <select name="confidence">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option value="${n}" ${(+b.confidence || 1) === n ? 'selected' : ''}>${n} ${n === 1 ? 'unità' : 'unità'}</option>`).join('')}</select></label>
      <label class="field" id="probF">Prob. stimata %<input name="prob" inputmode="decimal" value="${dv('prob')}" placeholder="per Kelly"></label>
      ${choiceField('Bookmaker', 'bookmaker', listOf('bookmakers'), b.bookmaker ?? '', 'Scrivi il bookmaker')}
      <label class="field">Esito
        <select name="status">${Object.entries(C.STATUSES).map(([k, l]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field" id="payoutF"><span id="payoutLbl">Vincita incassata</span><input name="payout" inputmode="decimal" value="${payoutAuto ? '' : dv('payout')}"></label>
      <label class="field" id="settledF">Data esito<input type="date" name="settledDate" value="${v('settledDate')}"></label>
    </div>
    <div id="retLine" class="hint"></div>
    <details class="more" id="betDetails">
      <summary>Dettagli <span class="hint" id="detSum">${esc(detailsSummary)}</span></summary>
      <div class="form-grid">
        <label class="field">Data<input type="date" name="date" value="${v('date')}" required></label>
        ${choiceField('Sport', 'sport', listOf('sports'), b.sport ?? '', 'Scrivi lo sport')}
        <label class="field full">Competizione<input name="competition" list="dlComp" value="${v('competition')}" placeholder="Serie A"></label>
        <label class="field full">Tag<input name="tags" value="${v('tags')}" placeholder="es. live, multipla, tipster X"></label>
        <label class="field full">Note<textarea name="notes">${v('notes')}</textarea></label>
      </div>
    </details>
    ${datalist('dlComp', 'competition')}<datalist id="dlMarket">${listOf('markets').map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
  const foot = `
    ${existing ? `<button type="submit" value="delete" class="btn danger left" formnovalidate>Elimina</button>
      <button type="submit" value="dup" class="btn">Duplica</button>` : ''}
    <button type="button" class="btn" data-close>Annulla</button>
    <button type="submit" value="save" class="btn primary">Salva</button>`;

  openDialog(existing ? 'Modifica scommessa' : 'Nuova scommessa', body, foot, (action) => {
    const fd = Object.fromEntries(new FormData(dlgForm));
    if (action === 'delete') {
      if (!confirm('Eliminare questa scommessa?')) return false;
      const copy = { ...existing };
      store.remove('bets', existing.id);
      toast('Scommessa eliminata', () => store.restore('bets', copy));
      return;
    }
    const sistema = fd.isSis ? readSistema(dlgForm) : null;
    if (sistema) {
      if (sistema.partite.length < 2) { alert('Un sistema ha bisogno di almeno 2 partite'); return false; }
      const no = sistema.partite.find((p) => !p.event || !p.esiti.length || p.esiti.some((e) => !e.selection || !(e.odds > 1)));
      if (no) { alert(`${no.event || 'Una partita senza nome'}: servono nome, almeno un pronostico e una quota maggiore di 1 per ognuno`); return false; }
      if (!(sistema.colonna > 0)) { alert('Scrivi quanto giochi su ogni colonna'); return false; }
      fd.stake = String(SIS.spesa(sistema)); // al centesimo
      if (!(num(fd.stake) > 0)) { alert('La spesa totale è zero: alza la puntata a colonna'); return false; }
      fd.odds = String(SIS.incassoMassimo(sistema) / num(fd.stake)); // incasso massimo per ogni euro speso
      fd.strategy = 'manual';
      fd.prob = '';
    }
    // i campi scritti dalla VM sulle selezioni (quota di chiusura, risultato) restano dopo una modifica
    const legs = (fd.isMulti ? readLegs(dlgForm) : []).map((l) => {
      const old = (existing?.legs || []).find((o) => o.event === l.event && o.selection === l.selection);
      return old ? { ...old, ...l, ref: l.ref || old.ref || '' } : l;
    });
    if (fd.isMulti && (legs.length < 2 || legs.some((l) => !(l.odds > 1)))) { alert('Una multipla ha bisogno di almeno 2 selezioni, ognuna con quota > 1'); return false; }
    const odds = num(fd.odds), stake = num(fd.stake);
    if (!sistema && !(odds > 1)) { alert('Inserisci una quota valida (> 1)'); return false; }
    if (!(stake > 0)) { alert('Inserisci una puntata valida'); return false; }
    if (fd.strategy === 'masaniello' && !fd.masanielloId) { alert('Seleziona il Masaniello a cui collegare la scommessa'); return false; }
    if (fd.strategy === 'cycle' && !fd.cycleId) { alert('Seleziona il ciclo a cui collegare la scommessa'); return false; }
    const item = {
      ...(existing || {}),
      date: fd.date || today(), sport: choiceValue(fd, 'sport'), competition: fd.competition.trim(),
      event: fd.event.trim() || (legs.length ? legs.map((l) => l.event || l.selection).filter(Boolean).join(' + ') : sistema ? `Sistema (${sistema.partite.length} partite)` : ''),
      market: sistema ? 'Sistema' : legs.length ? 'Multipla' : choiceValue(fd, 'market'), selection: sistema ? SIS.descrizione(sistema) : legs.length ? `${legs.length} selezioni` : fd.selection.trim(), bookmaker: choiceValue(fd, 'bookmaker'),
      odds: sistema ? C.round2(odds) : legs.length ? C.round2(C.legsOdds(legs)) : odds, stake: C.round2(stake), prob: num(fd.prob) || '', closingOdds: sistema ? '' : existing?.closingOdds ?? '',
      strategy: fd.strategy, masanielloId: fd.strategy === 'masaniello' ? fd.masanielloId : '',
      cycleId: fd.strategy === 'cycle' ? fd.cycleId : '', confidence: fd.strategy === 'units' ? +fd.confidence || 1 : '',
      status: fd.status,
      payout: fd.status === 'cashout' ? num(fd.payout) || 0
        : (fd.status === 'won' || fd.status === 'half_won') && String(fd.payout || '').trim() !== '' && num(fd.payout) >= 0 ? C.round2(num(fd.payout)) : '',
      settledDate: fd.status === 'pending' ? '' : fd.settledDate || today(),
      tags: fd.tags.trim(), notes: fd.notes.trim(),
      freebet: !!fd.freebet, legs, sistema, source: b.source || '', ref: b.ref || '',
    };
    // l'incasso delle colonne si salva: lo leggono anche le versioni dell'app che non conoscono i sistemi
    if (sistema && item.status === 'won' && item.payout === '') item.payout = C.round2(C.standardPayout(item));
    if (action === 'dup') {
      delete item.id; delete item.createdAt;
      // una copia non fa parte del piano di Pronos: li' ci sono solo le giocate scelte in Pronos
      if ([...d.masaniello, ...d.cycles].some((x) => PI.daPronos(x) && (x.id === item.masanielloId || x.id === item.cycleId))) Object.assign(item, { strategy: 'manual', masanielloId: '', cycleId: '' });
      Object.assign(item, { status: 'pending', settledDate: '', payout: '', closingOdds: '', date: today(), freebet: false,
        legs: item.legs.map((l) => ({ ...l, status: 'pending' })),
        sistema: sistema && { ...sistema, partite: sistema.partite.map((p) => ({ ...p, score: '', esiti: p.esiti.map((e) => ({ ...e, status: 'pending' })) })) } });
    }
    store.upsert('bets', item);
    // Il Masaniello si sceglie dalla sua scheda: non diventa la strategia predefinita.
    const lastStrategy = sistema || ['masaniello', 'cycle', 'piano', 'live'].includes(item.strategy) ? d.settings.lastStrategy : item.strategy;
    if (d.settings.lastStrategy !== lastStrategy || d.settings.lastBookmaker !== item.bookmaker) {
      store.updateSettings({ lastStrategy, lastBookmaker: item.bookmaker });
    }
    toast(action === 'dup' ? 'Scommessa duplicata' : 'Scommessa salvata');
  });

  const f = dlgForm;
  const hadProb = !!b.prob;
  let prevPayKind = null;
  const update = (ev) => {
    // Multipla e Sistema si escludono
    if (ev?.target?.name === 'isMulti' && f.isMulti.checked) f.isSis.checked = false;
    if (ev?.target?.name === 'isSis' && f.isSis.checked) f.isMulti.checked = false;
    const sis = f.isSis.checked ? readSistema(f) : null;
    if (sis) {
      const tot = SIS.spesa(sis);
      f.stake.value = tot > 0 ? tot.toFixed(2).replace('.', ',') : '';
      if (f.status.value !== 'cashout') f.status.value = SIS.stato(sis);
    }
    const fd = Object.fromEntries(new FormData(f));
    for (const sel of $$('select[data-choice]', f)) {
      const other = f[`${sel.dataset.choice}Other`];
      const show = sel.value === OTHER;
      if (show && other.hidden) setTimeout(() => other.focus(), 0);
      other.hidden = !show;
    }
    $('#probF').style.display = sis ? 'none' : fd.strategy === 'kelly' || hadProb || num(fd.prob) > 0 ? '' : 'none';
    const multi = !!fd.isMulti;
    $('#legsBox').hidden = !multi;
    $('#sisBox').hidden = !sis;
    $('#colF').style.display = sis ? '' : 'none';
    for (const el of [$('#oddsF'), $('#stratF')]) el.style.display = sis ? 'none' : '';
    f.stake.readOnly = !!sis;
    for (const el of $$('.single', f)) el.style.display = multi || sis ? 'none' : '';
    f.odds.readOnly = multi;
    f.event.placeholder = sis ? 'Nome del sistema (opz.)' : multi ? 'Nome della multipla (opz.)' : 'Inter – Milan';
    if (multi) {
      const legs = readLegs(f);
      if (legs.length) {
        const tot = C.legsOdds(legs);
        if (tot > 1) f.odds.value = String(C.round2(tot)).replace('.', ',');
        if (fd.status !== 'cashout') f.status.value = C.legsStatus(legs);
      }
    }
    $('#mSel').style.display = !sis && fd.strategy === 'masaniello' ? '' : 'none';
    $('#cSel').style.display = !sis && fd.strategy === 'cycle' ? '' : 'none';
    $('#confF').style.display = !sis && fd.strategy === 'units' ? '' : 'none';
    // Vincita incassata: per vinte/mezze vinte è facoltativa (vuota = puntata × quota), per il cashout obbligatoria.
    const payKind = fd.status === 'cashout' ? 'cashout' : fd.status === 'won' || fd.status === 'half_won' ? 'win' : '';
    if (prevPayKind !== null && payKind !== prevPayKind) f.payout.value = '';
    prevPayKind = payKind;
    $('#payoutF').style.display = payKind ? '' : 'none';
    $('#payoutLbl').textContent = payKind === 'cashout' ? 'Incasso cashout' : 'Vincita incassata (con bonus)';
    const stdPay = C.standardPayout({ status: fd.status, stake: num(fd.stake), odds: num(fd.odds), freebet: !!fd.freebet, sistema: sis });
    f.payout.placeholder = payKind === 'win' && stdPay > 0 ? fmt(stdPay) : '';
    $('#settledF').style.display = fd.status === 'pending' ? 'none' : '';
    const sg = suggestStake(fd, existing?.id);
    lastSuggest = sg.amount;
    const box = $('#suggest');
    if (sis || fd.strategy === 'manual' || fd.strategy === 'piano' || !sg.text) box.style.display = 'none';
    else {
      box.style.display = '';
      const html = `<span>${esc(sg.text)}${sg.amount != null ? `: <strong>${money(sg.amount)}</strong>` : ''}</span>
        ${sg.amount > 0 ? `<button type="button" class="btn small" data-use-suggest>Usa</button>` : ''}`;
      // Non ridisegnare se invariato: altrimenti il click su "Usa" si perde dopo il blur di un campo.
      if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
    }
    const odds = num(fd.odds), p = num(fd.prob) / 100, stake = num(fd.stake);
    $('#evLine').textContent = !sis && odds > 1
      ? `Prob. implicita ${pct(1 / odds)}${p > 0 ? ` · EV ${pct(p * odds - 1)} ${p * odds > 1 ? '✓ value bet' : '✗ senza valore'}` : ''}`
      : '';
    let ret = sis ? sisRiepilogo(sis, fd) : odds > 1 && stake > 0
      ? (fd.freebet ? `Freebet: se vince incassi ${money(stake * (odds - 1))}, se perde non perdi nulla` : `Vincita potenziale ${money(stake * odds)} (netto ${signed(stake * (odds - 1))})`)
      : '';
    const book = choiceValue(fd, 'bookmaker');
    if (book && usesAccounts()) {
      const a = accounts().find((x) => CO.stesso(x.name, book));
      const own = existing && !C.isSettled(existing) && CO.stesso(existing.bookmaker, book) ? C.realStake(existing) : 0;
      const avail = (a ? a.available : 0) + own;
      ret += `${ret ? ' · ' : ''}Disponibile su ${book}: ${money(avail)}${!fd.freebet && stake > avail + 0.005 ? ' ⚠ saldo del conto insufficiente' : ''}`;
    }
    if ((fd.status === 'won' || fd.status === 'half_won') && String(fd.payout || '').trim() !== '' && num(fd.payout) >= 0) {
      const bonus = num(fd.payout) - stdPay;
      ret += `${ret ? ' · ' : ''}${Math.abs(bonus) < 0.005 ? 'Nessun bonus' : bonus > 0 ? `Bonus incluso ${signed(bonus)}` : `Incassato ${money(-bonus)} in meno della quota`}`;
    }
    $('#retLine').textContent = ret;
    $('#detSum').textContent = [fmtDate(fd.date), choiceValue(fd, 'sport'), fd.competition.trim()].filter(Boolean).join(' · ');
  };
  // Cosa succede con gli esiti segnati finora.
  function sisRiepilogo(s, fd) {
    if (!SIS.colonne(s)) return '';
    const st = fd.status, stimate = s.partite.some((p) => p.esiti.some((e) => e.stimata));
    return [SIS.descrizione(s),
      st === 'pending' ? `incasso massimo ${money(SIS.incassoMassimo(s, !!fd.freebet))}, sommando le colonne che possono vincere insieme · colonna migliore ${money(SIS.colonnaMigliore(s, !!fd.freebet))} (la vincita massima che indica Sisal)`
        : st === 'won' ? `${vinteTesto(s)}, incasso ${money(SIS.incasso(s, !!fd.freebet))}`
          : st === 'lost' ? 'troppe partite senza un pronostico vinto: nessuna colonna vinta' : '',
      stimate ? 'alcune quote sono stimate (bordo giallo): scrivi quelle vere' : ''].filter(Boolean).join(' · ');
  }
  let lastSuggest = null;
  $('#suggest').addEventListener('click', (e) => {
    if (!e.target.closest('[data-use-suggest]') || !(lastSuggest > 0)) return;
    f.stake.value = String(C.round2(lastSuggest)).replace('.', ',');
    update();
  });
  f.addEventListener('input', update, dlgOn());
  f.addEventListener('change', update, dlgOn());
  // Il risultato scritto segna gli esiti; prima di update(), che rilegge il modulo.
  const segna = (p, esiti) => $$('.sis-es [data-sis="status"]', p).forEach((s, i) => { s.value = esiti[i].status; });
  const leggiPartita = (p) => ({
    event: p.querySelector('[data-sis="event"]').value,
    esiti: $$('.sis-es', p).map((e) => ({ market: e.dataset.market, selection: e.querySelector('[data-sis="selection"]').value, status: e.querySelector('[data-sis="status"]').value })),
  });
  $('#sisBox').addEventListener('input', (e) => {
    const p = e.target.closest('.sis-p');
    if (e.target.dataset.sis === 'odds') { delete e.target.closest('.sis-es').dataset.stimata; e.target.removeAttribute('title'); }
    if (e.target.dataset.sis === 'selection') { // pronostico riscritto: il mercato di prima non vale piu'
      const r = e.target.closest('.sis-es');
      r.dataset.market = '';
      r.querySelector('small')?.remove();
    }
    if (e.target.dataset.sis === 'score') segna(p, SIS.daRisultato(leggiPartita(p), e.target.value));
  });
  $('#sisBox').addEventListener('click', (e) => {
    const p = e.target.closest('.sis-p'), t = (s) => e.target.closest(s);
    if (t('[data-sis-partita]')) $('.sis', f).insertAdjacentHTML('beforeend', sisPartita());
    else if (t('[data-sis-add]')) p.querySelector('.sis-e').insertAdjacentHTML('beforeend', sisEsito());
    else if (t('[data-sis-del]')) t('.sis-es').remove();
    else if (t('[data-sis-togli]')) p.remove();
    else if (t('[data-sis-void]')) { p.querySelector('[data-sis="score"]').value = ''; segna(p, leggiPartita(p).esiti.map(() => ({ status: 'void' }))); }
    else return;
    update();
  });
  $('#legsBox').addEventListener('click', (e) => {
    if (e.target.closest('[data-leg-add]')) { $('.legs', f).insertAdjacentHTML('beforeend', legRow()); update(); }
    const del = e.target.closest('[data-leg-del]');
    if (del) { del.closest('.leg').remove(); update(); }
  });
  update();
  if (!existing && !isSis) setTimeout(() => (b.event ? f.odds : f.event).focus(), 50);
}

// Registrazione diretta (Piano del giorno → "Registra tutte"): stessi campi del modulo, quota e puntata dal piano.
function quickSaveBet(p) {
  const d = store.get();
  const legs = (p.legs || []).map((l) => ({ ...l, status: 'pending' }));
  const item = {
    date: today(), sport: p.sport || defaultOf('sports'), competition: p.competition || '',
    event: p.event || legs.map((l) => l.event || l.selection).filter(Boolean).join(' + '),
    market: legs.length ? 'Multipla' : p.market || '', selection: legs.length ? `${legs.length} selezioni` : p.selection || '',
    bookmaker: p.bookmaker || d.settings.lastBookmaker || defaultOf('bookmakers'),
    odds: C.round2(p.odds), stake: C.round2(p.stake), prob: p.prob || '', closingOdds: '',
    strategy: p.strategy || 'piano', masanielloId: '', cycleId: '', confidence: '', status: 'pending', payout: '', settledDate: '',
    tags: p.tags || '', notes: p.notes || '', freebet: false, legs, source: p.source || '', ref: p.ref || '',
  };
  return store.upsert('bets', item);
}

// ---------- Segnali dai bot (link e testo incollato) ----------
function openSignal(preset) {
  const d = store.get();
  const dup = preset.event && d.bets.find((b) => b.event === preset.event && (b.market || '') === (preset.market || '')
    && b.date >= (preset.date || today()).slice(0, 10) && !C.isSettled(b));
  openBet(null, { strategy: d.settings.lastStrategy || 'flat', ...preset });
  const src = SG.SOURCES[preset.source] || 'segnale';
  toast(dup ? `Attenzione: hai già una scommessa in corso su ${preset.event}` : `Dati da ${src}: controlla quota e puntata, poi salva`);
}

function openPaste(initial = '') {
  const body = `
    <label class="field">Testo del messaggio
      <textarea id="pasteText" style="min-height:160px" placeholder="Incolla qui il messaggio di Telegram (TotalCorner, Betwin o un testo con partita e quota)">${esc(initial)}</textarea></label>
    <div id="pasteOut" class="stack" style="gap:8px"></div>`;
  openDialog('Incolla segnale', body, '<button type="button" class="btn" data-close>Chiudi</button>', () => false);
  let found = [];
  const parse = () => {
    found = SG.parseText($('#pasteText').value);
    const out = $('#pasteOut');
    if (!$('#pasteText').value.trim()) { out.innerHTML = '<div class="hint">In Telegram tieni premuto il messaggio → Copia, poi incollalo qui.</div>'; return; }
    if (!found.length) { out.innerHTML = '<div class="hint">Non ho riconosciuto partita o quota in questo testo.</div>'; return; }
    out.innerHTML = `<div class="hint">${found.length === 1 ? 'Trovato un segnale' : `Trovati ${found.length} segnali: scegli quale registrare`}</div>` +
      found.map((p, i) => `<div class="suggest"><span><strong>${esc(p.event || 'Partita non riconosciuta')}</strong><br>
        <span class="hint">${esc([SG.SOURCES[p.source], p.sistema ? `Sistema: ${SIS.descrizione(p.sistema)}` : '', p.legs ? `Multipla ×${p.legs.length}: ${p.legs.map((l) => l.selection).join(' + ')}` : '', p.competition, [p.market, p.selection].filter(Boolean).join(': '), p.prob ? `prob. ${String(p.prob).replace('.', ',')}%` : '', p.odds ? `@${fmtOdds(p.odds)}` : '', p.date ? fmtDate(p.date) : ''].filter(Boolean).join(' · '))}</span></span>
        <button type="button" class="btn small primary" data-use-signal="${i}">Registra</button></div>`).join('');
  };
  $('#pasteText').addEventListener('input', parse, dlgOn());
  $('#pasteOut').addEventListener('click', (e) => {
    const b = e.target.closest('[data-use-signal]');
    if (b) openSignal(found[+b.dataset.useSignal]);
  }, dlgOn());
  parse();
  if (!initial && navigator.clipboard?.readText) {
    navigator.clipboard.readText().then((t) => {
      if (t && !$('#pasteText')?.value && SG.parseText(t).length) { $('#pasteText').value = t; parse(); }
    }).catch(() => {});
  }
  setTimeout(() => $('#pasteText')?.focus(), 50);
}

// Link "#new?..." dai bot e testo condiviso da Android (share target): apre il modulo già compilato.
// Con un modulo già aperto la scommessa aspetta, così non si perde quello che si sta scrivendo.
const inAttesa = [];
const moduloAperto = () => dialog.open && !!dlgForm.querySelector('input, select, textarea');
function arrivata(apri) {
  if (!moduloAperto()) { apri(); return; }
  inAttesa.push(apri);
  avvisoAttesa();
}
function avvisoAttesa() {
  dlgForm.querySelector('#inAttesa')?.remove();
  if (!inAttesa.length || !moduloAperto()) return;
  dlgForm.querySelector('.dlg-head').insertAdjacentHTML('afterend', `<div class="alert" id="inAttesa" role="status">${inAttesa.length === 1 ? "Un'altra scommessa è in attesa" : `Altre ${inAttesa.length} scommesse sono in attesa`}: ${inAttesa.length === 1 ? 'si apre' : 'si aprono'} quando salvi o chiudi questa.</div>`);
}
dialog.addEventListener('close', () => {
  if (dialog.open || !inAttesa.length) return;
  inAttesa.shift()();
  avvisoAttesa();
});
// Link ricevuto mentre l'app è già aperta (js/arrivi.js).
function apriLink(url) {
  const h = AR.hashDi(url);
  if (h.startsWith('#new?')) { arrivata(() => openSignal(SG.fromParams(new URLSearchParams(h.slice(5))))); return; }
  const q = new URL(url).search;
  if (q) { if (!handleIncoming(q)) render(); } else if (h && h !== location.hash) location.hash = h;
}
function handleIncoming(cerca = location.search) {
  const h = location.hash;
  const q = new URLSearchParams(cerca);
  if (h.startsWith('#new?')) {
    const preset = SG.fromParams(new URLSearchParams(h.slice(5)));
    history.replaceState(null, '', location.pathname + '#home');
    render();
    arrivata(() => openSignal(preset));
    return true;
  }
  const shared = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n');
  if (shared) {
    history.replaceState(null, '', location.pathname + (h || '#home'));
    render();
    const found = SG.parseText(shared);
    arrivata(() => (found.length === 1 ? openSignal(found[0]) : openPaste(shared)));
    return true;
  }
  return false;
}

// ---------- STRUMENTI ----------
function renderTools() {
  const groups = [
    ['methods', 'Metodi', [['masaniello', 'Masaniello'], ['cycles', 'Cicli'], ['sim', 'Simulatore']]],
    ['calc', 'Calcolatori', [['kelly', 'Kelly'], ['value', 'Valore'], ['surebet', 'Surebet']]],
  ];
  const group = groups.find((g) => g[2].some(([k]) => k === ui.toolTab)) || groups[0];
  view.innerHTML = `
    <div class="stack">
      <a href="#settings" class="hint indietro">Torna a Impostazioni</a>
      ${testata('Strumenti', 'Metodi di puntata e calcolatori', 'lavagna', `<div class="seg" role="group" aria-label="Gruppo di strumenti">${groups.map(([k, l, items]) => `<button class="${group[0] === k ? 'on' : ''}" data-action="tool-tab" data-tab="${group[0] === k ? ui.toolTab : items[0][0]}" aria-pressed="${group[0] === k}">${l}</button>`).join('')}</div>`)}
      <div class="tool-tabs" role="tablist">${group[2].map(([k, l]) => `<button role="tab" aria-selected="${ui.toolTab === k}" class="${ui.toolTab === k ? 'on' : ''}" data-action="tool-tab" data-tab="${k}">${l}</button>`).join('')}</div>
      <div id="toolBody"></div>
    </div>`;
  ({ kelly: toolKelly, masaniello: toolMasaniello, cycles: toolCycles, sim: toolSim, value: toolValue, surebet: toolSurebet })[ui.toolTab]($('#toolBody'));
}

function toolKelly(el) {
  const s = store.get().settings;
  const { available } = balances();
  el.innerHTML = `
    <div class="grid grid-2">
      <div class="card stack">
        <h3>Criterio di Kelly</h3>
        <div class="form-grid">
          <label class="field">Probabilità stimata %<input id="kP" inputmode="decimal" placeholder="55"></label>
          <label class="field">Quota<input id="kO" inputmode="decimal" placeholder="2,00"></label>
          <label class="field">Bankroll<input id="kB" inputmode="decimal" value="${String(C.round2(available)).replace('.', ',')}"></label>
          <label class="field">Frazione
            <select id="kF">${[[1, 'Kelly pieno'], [0.5, '½ Kelly'], [0.25, '¼ Kelly'], [0.1, '1/10 Kelly']].map(([v, l]) => `<option value="${v}" ${+s.kellyFraction === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field">Tetto massimo %<input id="kC" inputmode="decimal" value="${s.kellyCap}"></label>
        </div>
        <div id="kOut"></div>
      </div>
      <div class="card stack hint">
        <h3 style="color:var(--text)">Come funziona</h3>
        <p style="margin:0">Kelly calcola la frazione di bankroll che massimizza la crescita nel lungo periodo: <strong>f = (b·p − q) / b</strong>, con <em>b</em> = quota − 1, <em>p</em> la tua probabilità stimata e <em>q</em> = 1 − p.</p>
        <p style="margin:0">Se la tua stima è sbagliata, Kelly pieno è molto aggressivo: per questo si usa quasi sempre una frazione (½ o ¼) e un tetto massimo per singola puntata.</p>
        <p style="margin:0">Kelly ha senso solo se <em>p</em> è maggiore della probabilità implicita della quota (1/quota): altrimenti la puntata consigliata è zero.</p>
      </div>
    </div>`;
  const calc = () => {
    const p = num($('#kP').value) / 100, o = num($('#kO').value), bank = num($('#kB').value);
    const out = $('#kOut');
    if (!(o > 1) || !(p > 0 && p < 1)) { out.innerHTML = '<div class="hint">Inserisci probabilità e quota.</div>'; return; }
    const k = C.kelly(p, o, +$('#kF').value, num($('#kC').value) || 100);
    const stake = bank > 0 ? (bank * k.pct) / 100 : 0;
    out.innerHTML = `
      <table>
        <tr><td>Probabilità implicita</td><td>${pct(1 / o)}</td></tr>
        <tr><td>Valore atteso (EV)</td><td class="${cls(k.edge)}">${pct(k.edge)}</td></tr>
        <tr><td>Kelly pieno</td><td>${(Math.max(0, k.full) * 100).toFixed(2)}%</td></tr>
        <tr><td>Puntata consigliata</td><td><strong>${k.pct.toFixed(2)}%${k.capped ? ' (tetto)' : ''}</strong></td></tr>
        <tr><td>Importo</td><td><strong style="font-size:1.2rem">${money(stake)}</strong></td></tr>
      </table>
      ${k.full <= 0 ? '<div class="alert">Nessun valore: con questa stima Kelly consiglia di non giocare.</div>' : ''}`;
  };
  el.addEventListener('input', calc);
  el.addEventListener('change', calc);
  calc();
}

function toolMasaniello(el) {
  const d = store.get();
  const list = d.masaniello.map((m) => ({ m, ...masanielloInfo(m) }))
    .sort((a, b) => (a.state?.status === 'active' ? -1 : 0) - (b.state?.status === 'active' ? -1 : 0) || (b.m.createdAt || 0) - (a.m.createdAt || 0));
  el.innerHTML = `
    <div class="stack">
      <div class="spread">
        <p class="hint" style="margin:0;max-width:640px">Il Masaniello distribuisce un capitale su <strong>N</strong> eventi puntando a vincerne almeno <strong>K</strong> a una quota media. Le puntate si ricalcolano dopo ogni esito; se gli errori superano N−K il capitale del ciclo è perso.</p>
        <button class="btn primary" data-action="new-masaniello">+ Nuovo Masaniello</button>
      </div>
      ${list.length ? list.map(masanielloCard).join('') : '<div class="card empty">Nessun Masaniello. Creane uno per iniziare.</div>'}
    </div>`;
}

// Piano deciso in Pronos: qui ci sono la cassa e i risultati, le giocate nuove si scelgono la'.
function pianoCard(x, state, linked, open, toggle) {
  const n = state.history.filter((h) => h !== 'V').length, w = state.history.filter((h) => h === 'W').length;
  return `
    <div class="card stack" style="gap:10px">
      <div class="spread">
        <div><strong>${esc(x.name)}</strong> <span class="chip strat">Pronos</span> <span class="chip ${PI.CHIP[state.status]}">${PI.STATI[state.status]}</span>
        <div class="hint">${esc([x.descr, x.conto && `conto ${x.conto}`].filter(Boolean).join(' · '))}</div></div>
        <button class="btn small ghost" data-action="${toggle}" data-id="${x.id}">${open ? 'Chiudi dettagli' : 'Dettagli'}</button>
      </div>
      <div class="spread">
        <div class="hist">${state.history.map((h) => `<span class="${h}">${h === 'W' ? 'V' : h === 'L' ? 'P' : 'R'}</span>`).join('') || '<span class="hint" style="width:auto;color:var(--muted)">Nessun esito</span>'}</div>
        <div class="num">Cassa del piano <strong>${money(state.capital)}</strong> <span class="${cls(state.profit)}">(${signed(state.profit)})</span></div>
      </div>
      <div class="suggest">
        <span>${n ? `${w} ${w === 1 ? 'vinta' : 'vinte'} su ${n}` : 'Nessuna giocata chiusa'}${state.pending.length ? ` · in corso ${state.pending.length}, ${money(state.inGioco)}` : ''}<br>Le giocate nuove si scelgono in Pronos e arrivano qui da sole.</span>
        <a class="btn small" href="${PI.URL_PRONOS}" target="_blank" rel="noopener">Apri Pronos</a>
      </div>
      ${open ? `<h3>Scommesse del piano (${linked.length})</h3>${linked.length ? `<div class="bet-list">${linked.slice().reverse().map((b) => (C.isSettled(b) ? betRow(b) : betItem(b))).join('')}</div>` : '<div class="hint">Nessuna scommessa.</div>'}` : ''}
    </div>`;
}

function masanielloCard({ m, state, linked }) {
  if (PI.daPronos(m)) return pianoCard(m, state, linked, ui.openMasaniello === m.id, 'm-toggle');
  if (!state) return '';
  const { plan } = state;
  const open = ui.openMasaniello === m.id;
  const next = C.masanielloStake(state);
  const profit = state.capital - m.capital;
  let grid = '';
  if (open) {
    const rows = C.masanielloGrid(plan);
    grid = `
      <div class="table-wrap" tabindex="0" role="region" aria-label="Tabella scorrevole"><table>
        <tr><th>Vinte \\ Errori</th>${rows[0].map((_, l) => `<th>${l}</th>`).join('')}</tr>
        ${rows.map((r, w) => `<tr><td>${w}</td>${r.map((c, l) => `<td class="${state.status === 'active' && w === state.w && l === state.losses ? 'cur' : ''}">${fmt(c.stake)}</td>`).join('')}</tr>`).join('')}
      </table></div>
      <div class="hint">Puntate teoriche a quota ${plan.q} per ogni combinazione vinte/errori. Se giochi a quote diverse, la puntata reale viene ricalcolata in base al capitale effettivo.</div>
      <h3>Scommesse collegate (${linked.length})</h3>
      ${linked.length ? `<div class="bet-list">${linked.slice().reverse().map((x) => (C.isSettled(x) ? betRow(x) : betItem(x))).join("")}</div>` : '<div class="hint">Nessuna scommessa collegata.</div>'}
      <div class="row">
        ${state.status === 'active' ? `<button class="btn" data-action="m-close" data-id="${m.id}">Chiudi ciclo</button>` : ''}
        ${m.closed ? `<button class="btn" data-action="m-reopen" data-id="${m.id}">Riapri</button>` : ''}
        <button class="btn danger" data-action="m-delete" data-id="${m.id}">Elimina</button>
      </div>`;
  }
  return `
    <div class="card stack" style="gap:10px">
      <div class="spread">
        <div><strong>${esc(m.name)}</strong> <span class="chip ${state.status === 'won' ? 'won' : state.status === 'lost' ? 'lost' : state.status === 'active' ? 'pending' : 'void'}">${MSTATUS[state.status]}</span>
        <div class="hint">${plan.N} eventi · ${plan.K} vincenti · quota ${plan.q} · capitale ${money(m.capital)} → obiettivo ${money(plan.target)} (×${plan.multiplier.toFixed(2)})</div></div>
        <button class="btn small ghost" data-action="m-toggle" data-id="${m.id}">${open ? 'Chiudi dettagli' : 'Dettagli'}</button>
      </div>
      <div class="progress"><div style="width:${(Math.min(state.w, plan.K) / plan.K) * 100}%"></div></div>
      <div class="spread">
        <div class="hist">${state.history.map((h) => `<span class="${h}">${h === 'W' ? 'V' : h === 'L' ? 'P' : 'R'}</span>`).join('') || '<span class="hint" style="width:auto;color:var(--muted)">Nessun esito</span>'}</div>
        <div class="num">Capitale <strong>${money(state.capital)}</strong> <span class="${cls(profit)}">(${signed(profit)})</span></div>
      </div>
      ${state.status === 'active' ? `<div class="suggest">
        <span>Evento ${state.i + 1}/${plan.N} · ${state.w}/${plan.K} vinte · ${state.losses}/${plan.N - plan.K} errori${state.pending.length ? ` · ${state.pending.length} in corso` : ''}<br>
        Prossima puntata a quota ${plan.q}: <strong>${money(next)}</strong></span>
        <button class="btn small primary" data-action="m-bet" data-id="${m.id}">+ Scommessa</button>
      </div>` : ''}
      ${grid}
    </div>`;
}

function openMasanielloForm() {
  const { available } = balances();
  const body = `
    <div class="form-grid">
      <label class="field full">Nome<input name="name" value="Masaniello ${store.get().masaniello.length + 1}" required></label>
      <label class="field">Capitale<input name="capital" inputmode="decimal" value="${String(C.round2(Math.max(0, available * 0.1))).replace('.', ',')}" required></label>
      <label class="field">Quota media<input name="odds" inputmode="decimal" value="1,80" required></label>
      <label class="field">Eventi totali (N)<input name="events" inputmode="numeric" value="10" required></label>
      <label class="field">Vincenti richiesti (K)<input name="wins" inputmode="numeric" value="6" required></label>
    </div>
    <div id="mPrev"></div>`;
  const foot = `<button type="button" class="btn" data-close>Annulla</button><button type="submit" class="btn primary">Crea</button>`;
  const read = () => {
    const fd = Object.fromEntries(new FormData(dlgForm));
    return { name: fd.name.trim(), capital: num(fd.capital), odds: num(fd.odds), events: parseInt(fd.events, 10), wins: parseInt(fd.wins, 10) };
  };
  openDialog('Nuovo Masaniello', body, foot, () => {
    const m = read();
    const plan = C.masanielloPlan(m);
    if (!plan) { alert('Parametri non validi: servono capitale > 0, quota > 1 e 1 ≤ K ≤ N.'); return false; }
    if (m.events > 60) { alert('Massimo 60 eventi.'); return false; }
    const saved = store.upsert('masaniello', { ...m, name: m.name || 'Masaniello' });
    ui.openMasaniello = saved.id;
    toast('Masaniello creato');
  });
  const prev = () => {
    const m = read();
    const plan = m.events <= 60 ? C.masanielloPlan(m) : null;
    const el = $('#mPrev');
    if (!plan) { el.innerHTML = '<div class="hint">Parametri non validi (capitale > 0, quota > 1, 1 ≤ K ≤ N ≤ 60).</div>'; return; }
    const first = (m.capital * (plan.f[1][1] / plan.f0) - m.capital) / (plan.q - 1);
    el.innerHTML = `
      <table>
        <tr><td>Obiettivo finale</td><td><strong>${money(plan.target)}</strong></td></tr>
        <tr><td>Profitto se riesce</td><td class="pos">${signed(plan.target - m.capital)} (×${plan.multiplier.toFixed(3)})</td></tr>
        <tr><td>Prima puntata</td><td>${money(first)} (${pct(first / m.capital)})</td></tr>
        <tr><td>Errori concessi</td><td>${plan.N - plan.K}</td></tr>
        <tr><td>% vincenti richiesta</td><td>${pct(plan.K / plan.N, 0)} (implicita quota ${pct(1 / plan.q, 0)})</td></tr>
      </table>
      <div class="hint">Il Masaniello non crea valore: il risultato atteso dipende solo da quanto la tua % di successo reale supera quella implicita nelle quote.</div>`;
  };
  dlgForm.addEventListener('input', prev, dlgOn());
  prev();
}

function toolValue(el) {
  el.innerHTML = `
    <div class="grid grid-2">
      <div class="card stack">
        <h3>Margine del bookmaker e quote eque</h3>
        <div class="form-grid three">
          <label class="field">Quota 1<input class="vo" inputmode="decimal" placeholder="2,10"></label>
          <label class="field">Quota X<input class="vo" inputmode="decimal" placeholder="3,30"></label>
          <label class="field">Quota 2<input class="vo" inputmode="decimal" placeholder="3,60"></label>
        </div>
        <div class="hint">Lascia vuota la terza per mercati a due esiti.</div>
        <div id="vOut"></div>
      </div>
      <div class="card stack">
        <h3>Valore atteso di una giocata</h3>
        <div class="form-grid">
          <label class="field">Quota offerta<input id="eO" inputmode="decimal"></label>
          <label class="field">Tua probabilità %<input id="eP" inputmode="decimal"></label>
          <label class="field">Puntata<input id="eS" inputmode="decimal" value="10"></label>
        </div>
        <div id="eOut"></div>
      </div>
    </div>`;
  const calc = () => {
    const odds = $$('.vo', el).map((i) => num(i.value)).filter((o) => o > 1);
    const out = $('#vOut');
    if (odds.length >= 2) {
      const r = C.overround(odds);
      out.innerHTML = `<table><tr><th>Esito</th><th>Quota</th><th>Prob. equa</th><th>Quota equa</th></tr>
        ${odds.map((o, i) => `<tr><td>${i + 1}</td><td>${o.toFixed(2)}</td><td>${pct(r.fair[i])}</td><td>${(1 / r.fair[i]).toFixed(2)}</td></tr>`).join('')}
        <tr><td colspan="3">Margine (aggio)</td><td><strong>${pct(r.margin, 2)}</strong></td></tr></table>`;
    } else out.innerHTML = '';
    const o = num($('#eO').value), p = num($('#eP').value) / 100, s = num($('#eS').value);
    const eo = $('#eOut');
    if (o > 1 && p > 0) {
      const ev = p * o - 1;
      eo.innerHTML = `<table>
        <tr><td>Prob. implicita</td><td>${pct(1 / o)}</td></tr>
        <tr><td>Quota equa per te</td><td>${(1 / p).toFixed(2)}</td></tr>
        <tr><td>EV %</td><td class="${cls(ev)}"><strong>${pct(ev)}</strong></td></tr>
        ${s > 0 ? `<tr><td>EV in ${esc(store.get().settings.currency)}</td><td class="${cls(ev)}">${signed(ev * s)}</td></tr>` : ''}
      </table>`;
    } else eo.innerHTML = '';
  };
  el.addEventListener('input', calc);
}

function toolSurebet(el) {
  el.innerHTML = `
    <div class="card stack" style="max-width:640px">
      <h3>Calcolatore surebet / dutching</h3>
      <div class="form-grid three">
        <label class="field">Quota A<input class="so" inputmode="decimal"></label>
        <label class="field">Quota B<input class="so" inputmode="decimal"></label>
        <label class="field">Quota C<input class="so" inputmode="decimal" placeholder="opz."></label>
        <label class="field">Totale da puntare<input id="sT" inputmode="decimal" value="100"></label>
      </div>
      <div id="sOut"></div>
      <div class="hint">Distribuisce l'importo in modo che il ritorno sia uguale qualunque sia l'esito. Se la somma delle probabilità implicite è sotto il 100% c'è un profitto garantito (arbitraggio).</div>
    </div>`;
  el.addEventListener('input', () => {
    const odds = $$('.so', el).map((i) => num(i.value)).filter((o) => o > 1);
    const tot = num($('#sT').value);
    const out = $('#sOut');
    if (odds.length < 2 || !(tot > 0)) { out.innerHTML = ''; return; }
    const r = C.surebet(odds, tot);
    out.innerHTML = `
      <div class="${r.isArb ? 'alert' : 'hint'}" style="${r.isArb ? 'color:var(--pos);border-color:var(--pos)' : ''}">${r.isArb ? 'Surebet trovata ✓' : 'Nessun arbitraggio: il risultato è una perdita certa (dutching).'}</div>
      <table><tr><th>Esito</th><th>Quota</th><th>Puntata</th><th>Ritorno</th></tr>
      ${odds.map((o, i) => `<tr><td>${'ABC'[i]}</td><td>${o.toFixed(2)}</td><td><strong>${money(r.stakes[i])}</strong></td><td>${money(r.stakes[i] * o)}</td></tr>`).join('')}
      <tr><td colspan="3">Profitto</td><td class="${cls(r.profit)}"><strong>${signed(r.profit)} (${pct(r.roi, 2)})</strong></td></tr></table>`;
  });
}

// ---------- Cicli progressivi ----------
const CSTATUS = { active: 'Attivo', won: 'Completato ✓', lost: 'Perso', stopped: 'Fermato', closed: 'Chiuso' };
const CCHIP = { active: 'pending', won: 'won', lost: 'lost', stopped: 'lost', closed: 'void' };

function cycleInfo(c) {
  const linked = store.get().bets
    .filter((b) => b.cycleId === c.id)
    .sort((a, b) => ((a.settledDate || a.date) + (a.createdAt || 0) < (b.settledDate || b.date) + (b.createdAt || 0) ? -1 : 1));
  return { state: PI.daPronos(c) ? PI.statoPiano(c, linked) : S.cycleState(c, linked), linked };
}

function cycleGoal(c, state) {
  if (c.type === 'labouchere') return `sequenza ${esc(c.sequence || '1,2,3')}`;
  if (c.type === 'ladder') return `obiettivo ${money(state.target)} o ${state.steps} vincite`;
  return `obiettivo ${money(state.target)}`;
}

function toolCycles(el) {
  const list = store.get().cycles.map((c) => ({ c, ...cycleInfo(c) }))
    .sort((a, b) => (a.state.status === 'active' ? -1 : 0) - (b.state.status === 'active' ? -1 : 0) || (b.c.createdAt || 0) - (a.c.createdAt || 0));
  el.innerHTML = `
    <div class="stack">
      <div class="spread">
        <p class="hint" style="margin:0;max-width:680px">I cicli progressivi aumentano la puntata dopo le perdite per recuperarle. <strong>Non cambiano il valore atteso</strong>: rendono frequenti i piccoli guadagni e rare ma pesanti le perdite. Usa sempre un budget dedicato e un tetto alla puntata, e prova prima la strategia nel <a href="#tools" data-action="tool-tab" data-tab="sim">simulatore</a>.</p>
        <button class="btn primary" data-action="new-cycle">+ Nuovo ciclo</button>
      </div>
      ${list.length ? list.map(cycleCard).join('') : '<div class="card empty">Nessun ciclo. Creane uno per iniziare.</div>'}
    </div>`;
}

function cycleCard({ c, state, linked }) {
  if (PI.daPronos(c)) return pianoCard(c, state, linked, ui.openCycle === c.id, 'c-toggle');
  const open = ui.openCycle === c.id;
  const T = S.CYCLE_TYPES[c.type] || { name: c.type };
  const hist = state.history.map((h) => `<span class="${h}">${h === 'W' ? 'V' : h === 'L' ? 'P' : 'R'}</span>`).join('');
  let more = '';
  if (open) {
    more = `
      <h3>Scommesse collegate (${linked.length})</h3>
      ${linked.length ? `<div class="bet-list">${linked.slice().reverse().map((x) => (C.isSettled(x) ? betRow(x) : betItem(x))).join("")}</div>` : '<div class="hint">Nessuna scommessa collegata.</div>'}
      <div class="row">
        ${state.status === 'active' ? `<button class="btn" data-action="c-close" data-id="${c.id}">Chiudi ciclo</button>` : ''}
        ${c.closed ? `<button class="btn" data-action="c-reopen" data-id="${c.id}">Riapri</button>` : ''}
        <button class="btn danger" data-action="c-delete" data-id="${c.id}">Elimina</button>
      </div>`;
  }
  return `
    <div class="card stack" style="gap:10px">
      <div class="spread">
        <div><strong>${esc(c.name)}</strong> <span class="chip ${CCHIP[state.status]}">${CSTATUS[state.status]}</span>
        <div class="hint">${T.name} · base ${money(c.base)} · budget ${money(c.budget)} · tetto ${+c.maxStake > 0 ? money(c.maxStake) : 'nessuno'} · ${cycleGoal(c, state)}</div></div>
        <button class="btn small ghost" data-action="c-toggle" data-id="${c.id}">${open ? 'Chiudi dettagli' : 'Dettagli'}</button>
      </div>
      <div class="spread">
        <div class="hist">${hist || '<span class="hint" style="width:auto;color:var(--muted)">Nessun esito</span>'}</div>
        <div class="num">Capitale <strong>${money(state.capital)}</strong> <span class="${cls(state.profit)}">(${signed(state.profit)})</span></div>
      </div>
      ${state.reason ? `<div class="${state.status === 'won' ? 'hint' : 'alert'}">${esc(state.reason)}</div>` : ''}
      ${state.status === 'active' ? `<div class="suggest">
        <span>Passo ${state.played + 1}${state.units ? ` · ${fmt(state.units).replace(',00', '')} unità` : ''}${c.type === 'labouchere' ? ` · sequenza ${state.list.map((x) => fmt(x).replace(',00', '')).join('-')}` : ''}${state.pending.length ? ` · ${state.pending.length} in corso` : ''}<br>
        Prossima puntata: <strong>${money(state.next)}</strong></span>
        <button class="btn small primary" data-action="c-bet" data-id="${c.id}">+ Scommessa</button>
      </div>` : ''}
      ${more}
    </div>`;
}

// Puntate che il ciclo richiederebbe con una serie di perdite consecutive.
function lossRun(c) {
  const fake = [];
  const stakes = [];
  for (let i = 0; i < 40; i++) {
    const st = S.cycleState(c, fake);
    if (st.status !== 'active') break;
    stakes.push(st.next);
    fake.push({ status: 'lost', stake: st.next, odds: 2 });
  }
  return stakes;
}

function openCycleForm() {
  const { available } = balances();
  const base = Math.max(1, C.round2(available * 0.01));
  const dec = (x) => String(C.round2(x)).replace('.', ',');
  const body = `
    <div class="form-grid">
      <label class="field full">Nome<input name="name" value="Ciclo ${store.get().cycles.length + 1}" required></label>
      <label class="field full">Tipo
        <select name="type">${Object.entries(S.CYCLE_TYPES).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join('')}</select></label>
      <div class="hint full" id="cDesc"></div>
      <label class="field">Puntata base / unità<input name="base" inputmode="decimal" value="${dec(base)}" required></label>
      <label class="field">Budget del ciclo<input name="budget" inputmode="decimal" value="${dec(base * 20)}" required></label>
      <label class="field">Tetto puntata<input name="maxStake" inputmode="decimal" value="${dec(base * 8)}" placeholder="0 = nessuno"></label>
      <label class="field" id="cTarget">Profitto obiettivo<input name="target" inputmode="decimal" value="${dec(base)}"></label>
      <label class="field" id="cSeq">Sequenza (unità)<input name="sequence" value="1,2,3"></label>
      <label class="field" id="cSteps">Vincite da concatenare<input name="steps" inputmode="numeric" value="3"></label>
    </div>
    <div id="cPrev"></div>`;
  const foot = `<button type="button" class="btn" data-close>Annulla</button><button type="submit" class="btn primary">Crea</button>`;
  const read = () => {
    const fd = Object.fromEntries(new FormData(dlgForm));
    return { name: fd.name.trim() || 'Ciclo', type: fd.type, base: num(fd.base), budget: num(fd.budget), maxStake: num(fd.maxStake) || 0,
      target: num(fd.target) || 0, sequence: fd.sequence.trim(), steps: parseInt(fd.steps, 10) || 3 };
  };
  openDialog('Nuovo ciclo progressivo', body, foot, () => {
    const c = read();
    if (!(c.base > 0) || !(c.budget >= c.base)) { toast('Servono una puntata base > 0 e un budget almeno pari alla base'); return false; }
    const saved = store.upsert('cycles', { ...c, base: C.round2(c.base), budget: C.round2(c.budget) });
    ui.openCycle = saved.id;
    toast('Ciclo creato');
  });
  const prev = () => {
    const c = read();
    $('#cDesc').textContent = S.CYCLE_TYPES[c.type].desc;
    $('#cTarget').style.display = c.type === 'labouchere' ? 'none' : '';
    $('#cSeq').style.display = c.type === 'labouchere' ? '' : 'none';
    $('#cSteps').style.display = c.type === 'ladder' ? '' : 'none';
    const el = $('#cPrev');
    if (!(c.base > 0) || !(c.budget > 0)) { el.innerHTML = ''; return; }
    if (c.type === 'ladder') {
      el.innerHTML = `<div class="hint">Rischio massimo per ciclo: la puntata iniziale (${money(c.base)}). Con quota 2,00 e ${c.steps} vincite di fila l'incasso sarebbe ${money(c.base * 2 ** c.steps)}, ma la probabilità di centrarle tutte scende rapidamente (al 50% per giocata: ${pct(0.5 ** c.steps)}).</div>`;
      return;
    }
    const run = lossRun(c);
    el.innerHTML = `<div class="suggest" style="display:block">Con perdite consecutive le puntate sarebbero: <strong>${run.slice(0, 10).map((x) => fmt(x)).join(' · ')}${run.length > 10 ? ' …' : ''}</strong><br>
      Il ciclo regge <strong>${run.length}</strong> perdite di fila prima di fermarsi per budget o tetto${run.length ? `, con una perdita massima di ${money(run.reduce((a, x) => a + x, 0))}` : ''}.</div>`;
  };
  dlgForm.addEventListener('input', prev, dlgOn());
  dlgForm.addEventListener('change', prev, dlgOn());
  prev();
}

// ---------- Simulatore ----------
function simDefaults() {
  const d = store.get();
  const s = d.settings;
  const sum = C.summarize(d.bets);
  const odds = sum.avgOdds > 1 ? C.round2(sum.avgOdds) : 2;
  const p = sum.settled >= 50 ? C.round2(sum.winRate * 100) : C.round2(100 / odds + 2);
  return {
    bank: Math.max(100, Math.round(balances().balance)) || 1000, n: 500, odds, p, pEst: p, sims: 1000,
    stakePct: +s.flatPct || 2, kellyFrac: +s.kellyFraction || 0.25, strategies: ['flat', 'kelly', 'fibonacci', 'martingale'],
  };
}

function toolSim(el) {
  const v = ui.sim || (ui.sim = simDefaults());
  const dec = (x) => String(x).replace('.', ',');
  el.innerHTML = `
    <div class="stack">
      <div class="card stack">
        <h3>Simulatore Monte Carlo</h3>
        <p class="hint" style="margin:0">Simula migliaia di sequenze di giocate e confronta le strategie sugli <strong>stessi esiti casuali</strong>. La probabilità reale decide i risultati; quella stimata serve solo a Kelly, così puoi vedere cosa succede se sopravvaluti le tue giocate.</p>
        <div class="form-grid three">
          <label class="field">Bankroll iniziale<input id="simBank" inputmode="decimal" value="${dec(v.bank)}"></label>
          <label class="field">Giocate per simulazione<input id="simN" inputmode="numeric" value="${v.n}"></label>
          <label class="field">Simulazioni<select id="simSims">${[500, 1000, 2000, 5000].map((x) => `<option ${+v.sims === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label class="field">Quota media<input id="simOdds" inputmode="decimal" value="${dec(v.odds)}"></label>
          <label class="field">Probabilità reale %<input id="simP" inputmode="decimal" value="${dec(v.p)}"></label>
          <label class="field">Probabilità stimata % (Kelly)<input id="simPEst" inputmode="decimal" value="${dec(v.pEst)}"></label>
          <label class="field">Puntata / unità base (% bankroll)<input id="simStake" inputmode="decimal" value="${dec(v.stakePct)}"></label>
          <label class="field">Frazione Kelly
            <select id="simKF">${[[1, 'Pieno'], [0.5, '½'], [0.25, '¼'], [0.1, '1/10']].map(([x, l]) => `<option value="${x}" ${+v.kellyFrac === x ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <div class="row" role="group" aria-label="Strategie da confrontare">
          ${S.SIM_STRATEGIES.map(([k, l], i) => `<label class="pill" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;min-height:36px">
            <input type="checkbox" class="simS" value="${k}" ${v.strategies.includes(k) ? 'checked' : ''} style="width:auto;min-height:0">
            <i style="width:12px;height:3px;border-radius:2px;background:var(--s${i + 1})"></i>${l}</label>`).join('')}
        </div>
        <div class="hint" id="simEv"></div>
        <div class="row"><button class="btn primary" data-action="sim-run">Avvia simulazione</button></div>
      </div>
      <div id="simOut"></div>
    </div>`;
  const evLine = () => {
    const o = num($('#simOdds').value), p = num($('#simP').value) / 100;
    $('#simEv').textContent = o > 1 && p > 0 ? `Valore atteso per giocata: ${pct(p * o - 1)} (probabilità implicita della quota ${pct(1 / o)})${p * o < 1 ? ' — con EV negativo nessuna strategia può guadagnare nel lungo periodo.' : ''}` : '';
  };
  el.addEventListener('input', evLine);
  evLine();
  if (ui.simResult) drawSim();
}

function runSim() {
  const v = {
    bank: num($('#simBank').value), n: parseInt($('#simN').value, 10), sims: parseInt($('#simSims').value, 10),
    odds: num($('#simOdds').value), p: num($('#simP').value), pEst: num($('#simPEst').value),
    stakePct: num($('#simStake').value), kellyFrac: +$('#simKF').value,
    strategies: $$('.simS').filter((x) => x.checked).map((x) => x.value),
  };
  if (!(v.bank > 0) || !(v.n >= 10 && v.n <= 5000) || !(v.odds > 1) || !(v.p > 0 && v.p < 100) || !(v.pEst > 0 && v.pEst < 100) || !(v.stakePct > 0 && v.stakePct <= 100)) {
    toast('Controlla i parametri: giocate tra 10 e 5000, quota > 1, probabilità tra 0 e 100');
    return;
  }
  if (!v.strategies.length) { toast('Scegli almeno una strategia'); return; }
  ui.sim = v;
  ui.simResult = S.simulate({ ...v, p: v.p / 100, pEst: v.pEst / 100 });
  render();
}

function drawSim() {
  const r = ui.simResult, v = ui.sim;
  const name = Object.fromEntries(S.SIM_STRATEGIES);
  const slot = (k) => S.SIM_STRATEGIES.findIndex(([x]) => x === k) + 1;
  const css = getComputedStyle(document.documentElement);
  $('#simOut').innerHTML = `
    <div class="card stack">
      <div class="card-head" style="margin:0"><h3>Andamento mediano del bankroll</h3><span class="hint">${v.sims} simulazioni × ${v.n} giocate</span></div>
      <div class="legend">${r.results.map((x) => `<span><i style="background:var(--s${slot(x.key)})"></i>${name[x.key]}</span>`).join('')}</div>
      <div class="chart-wrap"><canvas class="chart" id="chSim" style="height:260px" role="img" aria-label="Bankroll mediano per strategia lungo le giocate"></canvas></div>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Tabella scorrevole"><table>
        <tr><th>Strategia</th><th>Mediana finale</th><th>10% peggiori</th><th>10% migliori</th><th>Chiude in utile</th><th>Rovina</th><th>Drawdown mediano</th></tr>
        ${r.results.map((x) => `<tr><td><i style="display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;background:var(--s${slot(x.key)})"></i>${name[x.key]}</td>
          <td class="${cls(x.median - v.bank)}">${money(x.median)}</td><td>${money(x.p10)}</td><td>${money(x.p90)}</td>
          <td>${pct(x.profitProb, 0)}</td><td class="${x.ruin > 0.05 ? 'neg' : ''}">${pct(x.ruin, 1)}</td><td>${pct(x.medianDD, 0)}</td></tr>`).join('')}
      </table></div>
      <div class="hint">Rovina = bankroll sceso sotto l'1% di quello iniziale. Kelly punta ${pct(r.kellyF, 2)} del bankroll a giocata con la probabilità stimata. Le progressioni usano ${money(r.unit)} come unità e ripartono dopo aver recuperato un'unità di profitto; la martingala raddoppia dopo ogni perdita senza tetto.</div>
    </div>`;
  multiLineChart($('#chSim'), r.results.map((x) => ({ name: name[x.key], color: css.getPropertyValue(`--s${slot(x.key)}`).trim(), points: x.path.map((p) => ({ x: p.i, y: p.v })) })), {
    fmtValue: money, fmtX: (x) => `giocata ${Math.round(x)}`, baseline: v.bank,
  });
}

// ---------- STATISTICHE ----------
const STAT_PERIODS = [['30', '30G', 30], ['90', '3M', 90], ['month', 'Mese', 0], ['year', 'Anno', 0], ['all', 'Tutto', 0]];

function statFrom(k) {
  if (k === 'month') return today().slice(0, 8) + '01';
  if (k === 'year') return today().slice(0, 5) + '01-01';
  const p = STAT_PERIODS.find((x) => x[0] === k);
  return p && p[2] ? daysAgo(p[2] - 1) : '';
}

function renderStats() {
  const d = viewData();
  const per = ui.statPeriod || 'all';
  const from = statFrom(per);
  const bets = from ? d.bets.filter((b) => C.isSettled(b) && (b.settledDate || b.date) >= from) : d.bets;
  const s = C.summarize(bets);
  const st = C.streaks(bets);
  const { maxDrawdown } = C.bankrollSeries(bets, []);
  const periodSeg = `<div class="seg" role="group" aria-label="Periodo delle statistiche">${STAT_PERIODS.map(([k, l]) => `<button class="${k === per ? 'on' : ''}" data-action="stat-period" data-period="${k}" aria-pressed="${k === per}">${l}</button>`).join('')}</div>`;
  if (!s.settled) {
    view.innerHTML = `<div class="stack">${testata('Le tue statistiche', '', 'podio', periodSeg)}
      ${contoSeg()}
      <div class="card empty">${d.bets.some(C.isSettled) ? 'Nessuna scommessa chiusa in questo periodo.' : 'Le statistiche compaiono dopo le prime scommesse chiuse: registra una scommessa e segnane l\'esito.'}</div></div>`;
    return;
  }
  const groups = {
    sport: ['Sport', (b) => b.sport],
    competition: ['Competizione', (b) => b.competition],
    market: ['Mercato', (b) => b.market],
    bookmaker: ['Bookmaker', (b) => b.bookmaker],
    strategy: ['Strategia', (b) => ({ flat: 'Flat', kelly: 'Kelly', units: 'Unità a fiducia', target: 'Profitto fisso', masaniello: 'Masaniello', cycle: 'Ciclo progressivo', piano: 'Piano del giorno', live: 'Segnale live', manual: 'Manuale' }[b.strategy])],
    source: ['Fonte', (b) => SG.SOURCES[b.source] || b.source || 'Manuale'],
    odds: ['Fascia di quota', (b) => (b.sistema ? 'Sistemi' : C.oddsBucket(b.odds))],
    tag: ['Tag', null],
    weekday: ['Giorno', (b) => new Date(b.date + 'T12:00').toLocaleDateString('it-IT', { weekday: 'long' })],
  };
  let rows;
  if (ui.statGroup === 'tag') {
    const expanded = [];
    for (const b of bets) for (const t of String(b.tags || '').split(',').map((x) => x.trim()).filter(Boolean)) expanded.push({ ...b, _tag: t });
    rows = C.groupBy(expanded, (b) => b._tag);
  } else rows = C.groupBy(bets, groups[ui.statGroup][1]);
  const legs = bets.flatMap((b) => (b.sistema ? b.sistema.partite.flatMap((p) => p.esiti) : b.legs || [])).filter((l) => l.status === 'won' || l.status === 'lost');
  const legGroups = [...legs.reduce((m, l) => {
    const k = l.market || '—';
    const g = m.get(k) || { key: k, n: 0, won: 0, odds: 0 };
    g.n++; g.odds += +l.odds || 0; if (l.status === 'won') g.won++;
    return m.set(k, g);
  }, new Map()).values()].sort((a, b) => b.n - a.n);
  const bonusTot = d.transactions.filter((t) => t.type === 'bonus' && (!from || t.date >= from)).reduce((a, t) => a + +t.amount, 0);
  const winBonus = bets.reduce((a, b) => a + C.betBonus(b), 0);
  const winBonusN = bets.filter((b) => C.betBonus(b) > 0.004).length;
  const withProb = bets.filter((b) => C.isSettled(b) && +b.prob > 0 && b.status !== 'void');
  const actualProb = withProb.reduce((a, b) => a + C.betProfit(b), 0);

  const gruppi = contoScelto() ? [] : CO.confronto(d, from);

  view.innerHTML = `
    <div class="stack">
      ${testata('Le tue statistiche', `${s.settled} scommesse chiuse${from ? ' nel periodo' : ' finora'}`, 'podio', periodSeg)}
      ${contoSeg()}
      <div class="kpis">
        ${kpi('Profitto', `<span class="${cls(s.profit)}">${signed(s.profit)}</span>`, s.freebetN ? `di cui freebet ${signed(s.freebetProfit)}` : `${s.settled} scommesse chiuse`, 'profit')}
        ${kpi(s.freebetN ? 'Yield senza freebet' : 'Yield', `<span class="${cls(s.yield)}">${pct(s.yield, 2)}</span>`, `giocato ${money(s.staked)}`, 'yield')}
        ${kpi('Puntata media', money(s.avgStake), `quota media ${s.avgOdds ? fmtOdds(s.avgOdds) : '—'}`)}
        ${kpi('Serie', st.current, `max ${st.maxW} vinte · ${st.maxL} perse`, 'streak')}
        ${s.clvN ? kpi('CLV medio', `<span class="${cls(s.clv)}">${pct(s.clv, 2)}</span>`, `su ${s.clvN} scommesse`, 'clv') : kpi('Win rate', pct(s.winRate, 0), `${s.settled} chiuse`, 'winrate')}
        ${kpi('Max drawdown', `<span class="${maxDrawdown > 0 ? 'neg' : ''}">${maxDrawdown > 0 ? '−' : ''}${money(maxDrawdown)}</span>`, 'dal picco di profitto', 'drawdown')}
      </div>
      ${confrontoCard(gruppi)}
      <div class="card"><h3>Profitto mensile</h3><div class="chart-wrap"><canvas class="chart" id="chMonth" role="img" aria-label="Profitto per mese"></canvas></div></div>
      ${bonusTot || s.freebetN || winBonusN ? `<div class="card"><h3>Bonus e freebet</h3><p class="hint" style="margin:0">${[
        bonusTot ? `Bonus accreditati sul conto <strong>${money(bonusTot)}</strong>` : '',
        winBonusN ? `bonus sulle vincite <strong class="pos">${signed(winBonus)}</strong> (${winBonusN} ${winBonusN === 1 ? 'scommessa' : 'scommesse'})` : '',
        s.freebetN ? `freebet giocate <strong>${s.freebetN}</strong> con profitto <strong class="${cls(s.freebetProfit)}">${signed(s.freebetProfit)}</strong>` : '',
      ].filter(Boolean).join(' · ')}. I bonus sulle vincite sono già compresi nel profitto e nello yield; le freebet sono escluse dallo yield.</p></div>` : ''}
      ${legGroups.length ? `<div class="card"><h3>Selezioni di multiple e sistemi</h3>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Tabella scorrevole"><table><tr><th>Mercato</th><th>Selezioni</th><th>Vinte</th><th>% vinte</th><th>Quota media</th><th>% implicita</th></tr>
        ${legGroups.map((g) => `<tr><td>${esc(g.key)}</td><td>${g.n}</td><td>${g.won}</td><td class="${cls(g.won / g.n - g.n / g.odds)}">${pct(g.won / g.n, 0)}</td><td>${fmtOdds(g.odds / g.n)}</td><td>${pct(g.n / g.odds, 0)}</td></tr>`).join('')}
        </table></div><div class="hint">Confronta la % di selezioni vinte con quella implicita nelle quote: se è più bassa, quel mercato ti fa perdere valore nelle multiple e nei sistemi.</div></div>` : ''}
      ${withProb.length ? `<div class="card"><h3>Le tue stime funzionano?</h3>
        <p class="hint" style="margin:0">Sulle ${withProb.length} scommesse con probabilità stimata, il profitto atteso era <strong>${signed(s.ev)}</strong>, quello reale <strong class="${cls(actualProb)}">${signed(actualProb)}</strong>.
        Con pochi campioni la varianza domina: valuta il dato dopo almeno 200–300 scommesse. Il CLV positivo è l'indicatore più rapido di un vantaggio reale.</p></div>` : ''}
      <div class="card">
        <div class="sub-tabs" style="margin-bottom:12px">${Object.entries(groups).map(([k, [l]]) => `<button class="btn small ${ui.statGroup === k ? 'primary' : ''}" data-action="stat-group" data-group="${k}">${l}</button>`).join('')}</div>
        ${rows.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Tabella scorrevole"><table>
          <tr><th>${groups[ui.statGroup][0]}</th><th>N</th><th>Giocato</th><th>Profitto</th><th>Yield</th><th>Win%</th><th>Quota m.</th></tr>
          ${rows.map((r) => `<tr><td>${esc(r.key)}</td><td>${r.settled}</td><td>${fmt(r.staked)}</td><td class="${cls(r.profit)}">${fmt(r.profit)}</td><td class="${cls(r.yield)}">${pct(r.yield)}</td><td>${pct(r.winRate, 0)}</td><td>${r.avgOdds ? r.avgOdds.toFixed(2) : '—'}</td></tr>`).join('')}
        </table></div>` : '<div class="empty">Nessuna scommessa chiusa</div>'}
      </div>
    </div>`;
  if ($('#chConti')) {
    const css = getComputedStyle(document.documentElement);
    multiLineChart($('#chConti'), CO.lineeProfitto(gruppi).map((l, i) => ({ ...l, name: esc(l.name), color: css.getPropertyValue(contoColor(i)).trim() })), {
      baseline: 0, fmtValue: signed, fmtX: (t) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }),
    });
  }
  const months = new Map();
  for (const x of bets.filter(C.isSettled)) {
    const k = (x.settledDate || x.date).slice(0, 7);
    months.set(k, (months.get(k) || 0) + C.betProfit(x));
  }
  const bars = [...months.entries()].sort().slice(-12).map(([k, v]) => ({ label: k.slice(5) + '/' + k.slice(2, 4), value: v }));
  barChart($('#chMonth'), bars, { emptyText: 'Nessuna scommessa chiusa', fmtValue: signed,
    fmtLabel: (l) => { const [m, y] = l.split('/'); return new Date(2000 + +y, +m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); } });
}

const contoColor = (i) => `--s${(i % 7) + 1}`;
const POCHE = 30; // sotto questo numero di scommesse chiuse il confronto dice poco

// Bet365 contro Sisal: le stesse misure, una colonna per conto.
function confrontoCard(gruppi) {
  if (gruppi.length < 2) return '';
  const val = (x, t) => `<span class="${cls(x)}">${t}</span>`;
  const righe = [
    ['Saldo oggi', (g) => money(g.conto.balance)],
    ['Profitto', (g) => val(g.profit, signed(g.profit))],
    ['Yield', (g) => (g.staked ? val(g.yield, `${g.yield > 0 ? '+' : ''}${pct(g.yield)}`) : '—')],
    ['Giocato', (g) => money(g.staked)],
    ['Scommesse chiuse', (g) => g.settled],
    ['Win rate', (g) => (g.settled ? pct(g.winRate, 0) : '—')],
    ['Quota media', (g) => (g.avgOdds ? fmtOdds(g.avgOdds) : '—')],
    ['Puntata media', (g) => (g.avgStake ? money(g.avgStake) : '—')],
    ['Max drawdown', (g) => (g.maxDrawdown > 0.004 ? `<span class="neg">−${money(g.maxDrawdown)}</span>` : money(0))],
    ['Serie attuale', (g) => g.serie],
  ];
  if (gruppi.some((g) => g.clvN)) righe.push(['CLV medio', (g) => (g.clvN ? val(g.clv, pct(g.clv, 2)) : '—')]);
  const poche = gruppi.filter((g) => g.settled < POCHE).map((g) => `${esc(g.conto.name)} (${g.settled})`);
  return `<div class="card stack">
    <div class="card-head" style="margin:0"><h3>Conti a confronto</h3><span class="hint">profitto cumulato</span></div>
    <div class="legend">${gruppi.map((g, i) => `<span><i style="background:var(${contoColor(i)})"></i>${esc(g.conto.name)}</span>`).join('')}</div>
    <div class="chart-wrap"><canvas class="chart" id="chConti" role="img" aria-label="Profitto cumulato di ogni conto nel periodo"></canvas></div>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Tabella scorrevole"><table class="confronto">
      <tr><th><span class="sr-only">Misura</span></th>${gruppi.map((g) => `<th>${esc(g.conto.name)}</th>`).join('')}</tr>
      ${righe.map(([l, f]) => `<tr><td>${l}</td>${gruppi.map((g) => `<td>${f(g)}</td>`).join('')}</tr>`).join('')}
    </table></div>
    <div class="hint">${poche.length ? `Meno di ${POCHE} scommesse chiuse su ${poche.join(' e ')}: la differenza può essere solo fortuna. ` : ''}Per confrontare conti con puntate diverse guarda lo yield, non il profitto.</div>
  </div>`;
}

// ---------- BANKROLL ----------
function renderBankroll() {
  const d = store.get();
  const conto = contoScelto();
  const v = viewData();
  const b = balances(v);
  const txs = v.transactions.slice().sort((a, z) => (a.date < z.date ? 1 : -1));
  const txDesc = (t) => (t.type === 'transfer' || t.type === 'giro'
    ? `${t.from || NO_ACCOUNT} → ${t.to || NO_ACCOUNT}`
    : [TX_TYPES[t.type], t.bookmaker].filter(Boolean).join(' · '));
  view.innerHTML = `
    <div class="stack">
      ${testata('Il tuo bankroll', 'Conti, depositi, prelievi e rettifiche', 'monete')}
      ${contoSeg()}
      <div class="kpis bank-kpis">
        ${kpi('Saldo', money(b.balance), `disponibile ${money(b.available)}`)}
        ${kpi('Depositato netto', money(b.deposited), b.moved ? `trasferimenti ${signed(b.moved)}` : 'depositi − prelievi')}
        ${kpi('Profitto', `<span class="${cls(b.profit)}">${signed(b.profit)}</span>`, ['dalle scommesse', b.bonus ? `bonus ${money(b.bonus)}` : '', Math.abs(b.adjust) > 0.004 ? `rettifiche ${signed(b.adjust)}` : ''].filter(Boolean).join(' · '))}
      </div>
      ${conto ? '' : accountsCard()}
      <div class="card stack">
        <h3>Nuovo movimento</h3>
        <div class="form-grid">
          <label class="field">Tipo<select id="txType">${Object.entries(TX_TYPES).map(([k, l]) => `<option value="${k}" ${ui.txType === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field">${ui.txType === 'adjust' ? 'Saldo reale del conto' : 'Importo'}<input id="txAmount" inputmode="decimal" placeholder="0,00"></label>
          ${ui.txType === 'transfer' ? `
          <label class="field">Da<input id="txFrom" list="dlAcc" placeholder="${NO_ACCOUNT}"></label>
          <label class="field">A<input id="txTo" list="dlAcc" placeholder="es. Snai"></label>` : `
          <label class="field full">Conto (bookmaker)<input id="txBook" list="dlAcc" value="${esc(ui.txBook || (CO.stesso(conto, NO_ACCOUNT) ? '' : conto))}" placeholder="${ui.txType === 'adjust' ? 'vuoto = saldo totale' : 'opz. es. Bet365'}"></label>`}
          ${ui.txType === 'adjust' ? '<div class="hint full" id="txHint"></div>' : ''}
          <label class="field">Data<input id="txDate" type="date" value="${today()}"></label>
          <label class="field">Nota<input id="txNote" placeholder="opz."></label>
        </div>
        <datalist id="dlAcc">${[...new Set([...listOf('bookmakers'), ...distinct('bookmaker'), ...d.transactions.flatMap((t) => [t.bookmaker, t.from, t.to])].filter(Boolean))].sort().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        <button class="btn primary" data-action="add-tx">Registra movimento</button>
      </div>
      ${txs.length ? `<div class="card">
        <div class="card-head"><h3>Movimenti${conto ? ` · ${esc(conto)}` : ''}</h3><span class="hint">${txs.length}</span></div>
        <div class="tx-list">${txs.map((t) => `<div class="tx">
          <span class="tx-main"><span>${fmtDate(t.date)} · ${esc(txDesc(t))}</span>${t.note ? `<span class="hint">${esc(t.note)}</span>` : ''}</span>
          <span class="tx-amt big-num ${t.type === 'transfer' ? '' : t.type === 'adjust' || t.type === 'giro' ? cls(t.amount) : t.type === 'withdrawal' ? 'neg' : 'pos'}">${t.type === 'transfer' ? '⇄ ' + money(t.amount) : t.type === 'adjust' || t.type === 'giro' ? signed(t.amount) : (t.type === 'withdrawal' ? '−' : '+') + money(t.amount)}</span>
          <button class="icon-btn small-x" data-action="del-tx" data-id="${t.id}" aria-label="Elimina movimento del ${fmtDate(t.date)}">✕</button>
        </div>`).join('')}</div></div>` : ''}
    </div>`;
  $('#txType').addEventListener('change', (e) => { ui.txType = e.target.value; render(); });
  if (ui.txType === 'adjust') {
    // mostra il saldo che BankBet conosce, così si vede subito la differenza
    const hint = () => {
      const book = $('#txBook').value.trim();
      const cur = currentBalanceOf(book);
      const real = num($('#txAmount').value);
      $('#txHint').textContent = `Saldo in BankBet ${book ? `su ${book}` : 'totale'}: ${money(cur)}`
        + (Number.isFinite(real) ? ` · verrà registrata una rettifica di ${signed(real - cur)}` : ' · scrivi il saldo che vedi sul sito del bookmaker');
    };
    $('#txBook').addEventListener('input', hint);
    $('#txAmount').addEventListener('input', hint);
    hint();
    if (ui.focusTx) { ui.focusTx = false; $('#txAmount').focus(); $('#txAmount').scrollIntoView({ block: 'center' }); }
  }
}

// Saldo di un conto (o totale se il nome è vuoto), comprese le puntate in corso.
function currentBalanceOf(book) {
  if (!book) return balances().balance;
  return accounts().find((a) => CO.stesso(a.name, book))?.balance ?? 0;
}

// ---------- IMPOSTAZIONI ----------
function toolsCard() {
  const items = [['masaniello', 'Masaniello'], ['cycles', 'Cicli'], ['sim', 'Simulatore'], ['kelly', 'Kelly'], ['value', 'Valore'], ['surebet', 'Surebet']];
  return `<div class="card stack"><h3>Strumenti</h3>
    <div class="tool-links">${items.map(([k, l]) => `<a class="btn" href="#tools" data-action="tool-tab" data-tab="${k}">${l}</a>`).join('')}</div>
    <div class="hint">Metodi (Masaniello, cicli, simulatore) e calcolatori (Kelly, valore, surebet).</div></div>`;
}

function renderSettings() {
  const d = store.get();
  const s = d.settings;
  const cfg = sync.getConfig();
  const theme = localStorage.getItem('bankbet.theme') || 'light';
  view.innerHTML = `
    <div class="stack">
      ${testata('Impostazioni', 'Piano, rischio, menù, sincronizzazione e aspetto', 'fischietto')}
      ${installCard()}
      ${toolsCard()}
      <div class="card stack">
        <div class="spread"><h3>Piano del giorno</h3><a class="hint" href="#signals" data-action="go-piano">Apri il piano</a></div>
        ${pianoContoSeg()}
        ${LAB.pianoControls(LAB.pianoOpts(CO.conPiano(s, pianoConto())))}
        <div class="hint">Puntata = fascia (0,5–2 unità secondo il valore) × unità. Se la somma del giorno supera il budget, tutte le puntate scendono in proporzione. In % le cifre seguono il bankroll${pianoConto() ? ` di ${esc(pianoConto())}` : ''}: se cala, calano anche le puntate.${pianoConto() ? ' Ogni conto ha la sua unità e il suo budget.' : ''}</div>
      </div>
      <div class="grid grid-2">
        <div class="card stack">
          <h3>Gestione del rischio</h3>
          <div class="form-grid">
            <label class="field">Puntata flat (% bankroll)<input data-setting="flatPct" inputmode="decimal" value="${s.flatPct}"></label>
            <label class="field">Frazione Kelly
              <select data-setting="kellyFraction">${[[1, 'Pieno'], [0.5, '½'], [0.25, '¼'], [0.1, '1/10']].map(([v, l]) => `<option value="${v}" ${+s.kellyFraction === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="field">Tetto Kelly (% bankroll)<input data-setting="kellyCap" inputmode="decimal" value="${s.kellyCap}"></label>
            <label class="field">Valuta<input data-setting="currency" value="${esc(s.currency)}" maxlength="4"></label>
            <label class="field">Esposizione massima (% saldo)<input data-setting="maxExposurePct" inputmode="decimal" value="${s.maxExposurePct || ''}" placeholder="0 = off"></label>
            <label class="field">Kelly con incertezza
              <select data-setting="kellyAdaptive" data-type="bool"><option value="0" ${!s.kellyAdaptive ? 'selected' : ''}>No</option><option value="1" ${s.kellyAdaptive ? 'selected' : ''}>Sì</option></select></label>
          </div>
          <div class="hint">Le percentuali si applicano al disponibile (saldo meno le puntate in corso) del conto su cui scommetti, se il conto ha dei movimenti; altrimenti al totale. L'esposizione massima limita la somma delle puntate in corso più la nuova. Kelly con incertezza avvicina la tua probabilità a quella della quota in base a quanto le tue stime hanno funzionato finora (affidabilità attuale ${Math.round(S.estimateReliability(d.bets).w * 100)}%).</div>
          ${limitiEditor()}
          <h3 style="margin-top:6px">Unità e profitto fisso</h3>
          <div class="form-grid">
            <label class="field">1 unità (% bankroll)<input data-setting="unitPct" inputmode="decimal" value="${s.unitPct}"></label>
            <label class="field">Ricalcolo unità
              <select data-setting="unitRecalc" data-type="text"><option value="month" ${s.unitRecalc !== 'change' ? 'selected' : ''}>A inizio mese</option><option value="change" ${s.unitRecalc === 'change' ? 'selected' : ''}>A variazione del bankroll</option></select></label>
            ${s.unitRecalc === 'change' ? `<label class="field">Soglia di ricalcolo (%)<input data-setting="unitChangePct" inputmode="decimal" value="${s.unitChangePct}"></label>` : ''}
            <label class="field">Profitto fisso per giocata<input data-setting="targetWin" inputmode="decimal" value="${s.targetWin}"></label>
          </div>
          <div class="hint">Oggi 1 unità vale ${(CO.contiPropri(d).length ? CO.contiPropri(d).map((a) => a.name) : ['']).map((n) => { const u = currentUnit(CO.soloConto(d, n)); return `<strong>${money(u.unit)}</strong>${n ? ` su ${esc(n)}` : ''} (riferimento ${money(u.base)})`; }).join(', ')}. Con il profitto fisso la puntata è obiettivo ÷ (quota − 1).</div>
        </div>
        <div class="card stack">
          <h3>Menù della scheda scommessa</h3>
          ${listEditor('sports')}
          ${listEditor('markets')}
          ${listEditor('bookmakers')}
          <div class="hint">★ indica la voce precompilata in una nuova scommessa. "Altro" è sempre disponibile e apre un campo libero. Togliere una voce non cambia le scommesse già registrate.</div>
        </div>
      </div>
      <div class="grid grid-2">
        <div class="card stack">
          <div class="spread"><h3>Sincronizzazione GitHub</h3>${sync.isConfigured(cfg) ? '<span class="chip won">attiva</span>' : '<span class="chip void">non configurata</span>'}</div>
          <div class="hint">I dati vengono salvati in un file JSON in un <strong>repository privato</strong>. Il token resta solo su questo dispositivo.</div>
          <div class="form-grid">
            <label class="field">Utente GitHub<input id="sOwner" value="${esc(cfg.owner || '')}" autocapitalize="off" autocomplete="off"></label>
            <label class="field">Repository privato<input id="sRepo" value="${esc(cfg.repo || '')}" placeholder="bankbet-data" autocapitalize="off" autocomplete="off"></label>
            <label class="field">File<input id="sPath" value="${esc(cfg.path)}"></label>
            <label class="field">Branch<input id="sBranch" value="${esc(cfg.branch)}"></label>
            <label class="field full">Token (fine-grained, Contents: read & write)<input id="sToken" type="password" value="${esc(cfg.token || '')}" autocomplete="off"></label>
            <label class="row full" style="font-size:.9rem"><input id="sAuto" type="checkbox" style="width:auto;min-height:0" ${cfg.auto ? 'checked' : ''}> Sincronizza automaticamente</label>
          </div>
          <div class="row">
            <button class="btn primary" data-action="save-sync">Salva e sincronizza</button>
            ${sync.isConfigured(cfg) ? '<button class="btn danger" data-action="forget-sync">Scollega</button>' : ''}
          </div>
          <div class="hint">${cfg.lastSync ? `Ultima sincronizzazione: ${new Date(cfg.lastSync).toLocaleString('it-IT')}` : ''}
          ${cfg.lastError ? `<br><span class="neg">Errore: ${esc(cfg.lastError)}</span>` : ''}</div>
          <details class="hint"><summary>Come creare il token</summary>
            <ol style="padding-left:18px">
              <li>Crea su GitHub un repository <strong>privato</strong> vuoto (es. <code>bankbet-data</code>), con un README così ha il branch <code>main</code>.</li>
              <li>Vai su Settings → Developer settings → Personal access tokens → <strong>Fine-grained tokens</strong> → Generate new token.</li>
              <li>Repository access: <em>Only select repositories</em> → solo il repo dei dati.</li>
              <li>Permissions → Repository → <strong>Contents: Read and write</strong>. Nient'altro.</li>
              <li>Incolla il token qui, su ogni dispositivo (PC e telefono).</li>
            </ol></details>
        </div>
        <div class="card stack">
          <h3>Backup e aspetto</h3>
          <div class="row">
            <button class="btn" data-action="export-json">Esporta backup JSON</button>
            <button class="btn" data-action="import-json">Importa backup</button>
            <button class="btn" data-action="export-csv-all">Esporta CSV (tutte)</button>
          </div>
          <input type="file" id="importFile" accept="application/json,.json" hidden>
          <label class="field">Tema
            <select id="themeSel">${[['light', 'Chiaro'], ['dark', 'Scuro'], ['auto', 'Automatico (come il sistema)']].map(([k, l]) => `<option value="${k}" ${theme === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <div class="hint">I dati sono salvati nel browser di questo dispositivo. Senza sincronizzazione, esporta periodicamente un backup.</div>
          <button class="btn danger" data-action="reset">Cancella tutti i dati locali</button>
        </div>
      </div>
      <p class="hint" style="text-align:center" id="verLine"></p>
      <p class="hint" style="text-align:center">Gioca responsabilmente. Nessun metodo di staking crea un vantaggio: protegge il bankroll solo se le tue giocate hanno valore. Se il gioco smette di essere un divertimento, chiedi aiuto (Telefono Verde Nazionale per le problematiche legate al Gioco d'Azzardo: 800 558822).</p>
    </div>`;

  for (const inp of $$('[data-setting]')) {
    inp.addEventListener('change', () => {
      const k = inp.dataset.setting;
      const type = inp.dataset.type;
      const val = k === 'currency' ? inp.value.trim() || '€' : type === 'text' ? inp.value : type === 'bool' ? inp.value === '1' : Math.max(0, num(inp.value) || 0);
      store.updateSettings({ [k]: val });
      toast('Impostazione salvata');
    });
  }
  for (const inp of $$('[data-limite]')) {
    inp.addEventListener('change', () => {
      store.updateSettings(CO.salvaConto(store.get().settings, inp.dataset.conto, { [inp.dataset.limite]: Math.max(0, num(inp.value) || 0) }));
      toast('Impostazione salvata');
    });
  }
  appVersion().then((v) => { if (v && $('#verLine')) $('#verLine').textContent = `BankBet ${v} · si aggiorna da sola: quando esce una versione nuova compare il pulsante "Aggiorna"`; });
  for (const inp of $$('input[id^="add-"]')) {
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.nextElementSibling.click(); } });
  }
  $('#themeSel').addEventListener('change', (e) => { localStorage.setItem('bankbet.theme', e.target.value); applyTheme(); render(); });
  $('#importFile').addEventListener('change', importJSON);
  LAB.bind(view);
}

// Limiti in euro: una colonna per la somma dei conti e una per ogni conto.
function limitiEditor() {
  const s = store.get().settings;
  const usati = CO.contiUsati(store.get()).map((a) => a.name);
  const cols = ['', ...(usati.length > 1 ? usati : [])];
  return `<h3 style="margin-top:6px">Limiti e obiettivi (${esc(s.currency)})</h3>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Tabella scorrevole"><table class="limiti">
      <tr><th><span class="sr-only">Limite</span></th>${cols.map((c) => `<th>${c ? esc(c) : cols.length > 1 ? 'Tutti' : 'Importo'}</th>`).join('')}</tr>
      ${Object.entries(CO.LIMITI).map(([k, l]) => `<tr><td>${l}</td>${cols.map((c) => `<td><input data-limite="${k}" data-conto="${esc(c)}" inputmode="decimal" value="${String(CO.limitiDi(s, c)[k] || '').replace('.', ',')}" placeholder="off" aria-label="${l}${c ? ` su ${esc(c)}` : cols.length > 1 ? ' su tutti i conti' : ''}"></td>`).join('')}</tr>`).join('')}
    </table></div>
    ${cols.length > 1 ? '<div class="hint">«Tutti» controlla la somma dei conti; gli altri limiti valgono solo su quel conto. Restano attivi insieme.</div>' : ''}`;
}

function listEditor(key) {
  const list = listOf(key);
  const def = defaultOf(key);
  return `<div class="stack" style="gap:8px">
    <div class="label-caps">${LISTS[key].title}</div>
    <div class="row" style="gap:6px">${list.map((x, i) => `<span class="chip-edit">
      <button type="button" class="star ${x === def ? 'on' : ''}" data-action="list-default" data-list="${key}" data-i="${i}" aria-label="Precompila ${esc(x)}" aria-pressed="${x === def}">${x === def ? '★' : '☆'}</button>
      <span>${esc(x)}</span>
      <button type="button" data-action="list-del" data-list="${key}" data-i="${i}" aria-label="Togli ${esc(x)}" ${list.length < 2 ? 'disabled' : ''}>✕</button></span>`).join('')}
      <span class="chip-edit muted"><span>Altro</span></span></div>
    <div class="row" style="flex-wrap:nowrap"><input id="add-${key}" placeholder="Nuova voce" maxlength="40" style="max-width:240px"><button type="button" class="btn small" data-action="list-add" data-list="${key}">Aggiungi</button></div>
  </div>`;
}

function accountsCard() {
  const list = CO.contiUsati(store.get());
  if (!list.length) return '';
  const unassigned = list.find((a) => a.name === NO_ACCOUNT);
  return `<div class="card">
    <div class="card-head"><h3>Conti per bookmaker</h3><span class="hint">${list.filter((a) => a.name !== NO_ACCOUNT).length} conti</span></div>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Tabella scorrevole"><table>
      <tr><th>Conto</th><th>Saldo</th><th class="opt">In gioco</th><th>Disponibile</th><th class="opt">Profitto scommesse</th><th class="opt">Scommesse</th><th><span class="sr-only">Correggi</span></th></tr>
      ${list.map((a) => `<tr><td>${esc(a.name)}</td><td><strong>${money(a.balance)}</strong></td><td class="opt">${money(a.pending)}</td>
        <td class="${a.available < -0.004 ? 'neg' : ''}">${money(a.available)}</td><td class="opt ${cls(a.profit)}">${signed(a.profit)}</td><td class="opt">${a.bets}</td>
        <td style="width:1%">${a.name === NO_ACCOUNT ? '' : `<button class="icon-btn small-x" data-action="adjust-acc" data-name="${esc(a.name)}" aria-label="Correggi il saldo di ${esc(a.name)}" title="Correggi saldo">✎</button>`}</td></tr>`).join('')}
    </table></div>
    <div class="hint" style="margin-top:8px">Il saldo non torna con quello del bookmaker (bonus accreditati, arrotondamenti)? Tocca ✎ e scrivi il saldo reale: viene registrata una rettifica.${unassigned && list.length > 1 ? ` Se un conto risulta negativo, registra il deposito su quel bookmaker o un trasferimento da "${NO_ACCOUNT}" verso di esso.` : ''}</div>
  </div>`;
}

function importJSON(e) {
  const file = e.target.files[0];
  if (!file) return;
  file.text().then((t) => {
    let incoming;
    try { incoming = JSON.parse(t); } catch { alert('File non valido'); return; }
    if (!incoming || !Array.isArray(incoming.bets)) { alert('Il file non sembra un backup BankBet'); return; }
    if (confirm('Unire il backup ai dati attuali?\nOK = unisci · Annulla = sostituisci tutto')) {
      store.applyMerged(store.merge(store.get(), incoming));
      store.updateSettings({});
    } else if (confirm('Sostituire TUTTI i dati attuali con il backup?')) {
      store.replaceAll(incoming);
    } else return;
    toast('Backup importato');
  });
  e.target.value = '';
}

// ---------- Azioni ----------
const actions = {
  ...SGN.actions,
  'init-bank'() {
    const v = num($('#initBank').value);
    if (!(v > 0)) { alert('Inserisci un importo valido'); return; }
    store.upsert('transactions', { type: 'deposit', amount: C.round2(v), date: today(), note: 'Bankroll iniziale' });
  },
  'new-bet'() { openBet(); },
  'edit-bet'(el) { openBet(el.dataset.id); },
  settle(el) { settleBet(el.dataset.id, el.dataset.status); },
  'more-bets'() { ui.betLimit += 100; render(); },
  conto(el) {
    ui.conto = el.dataset.conto;
    ui.betLimit = 100;
    try { localStorage.setItem('bankbet.conto', ui.conto); } catch { /* niente */ }
    render();
  },
  'piano-conto'(el) {
    ui.pianoConto = el.dataset.conto;
    try { localStorage.setItem('bankbet.pianoConto', ui.pianoConto); } catch { /* niente */ }
    render();
  },
  'home-period'(el) { ui.homePeriod = el.dataset.period; render(); },
  'home-mode'(el) {
    ui.homeMode = el.dataset.mode;
    try { localStorage.setItem('bankbet.homeMode', ui.homeMode); } catch { /* niente */ }
    render();
  },
  'cal-move'(el) {
    const [y, m] = (ui.calMonth || today().slice(0, 7)).split('-').map(Number);
    const d = new Date(y, m - 1 + +el.dataset.step, 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    ui.calMonth = k >= today().slice(0, 7) ? null : k;
    render();
  },
  'show-pending'(el) {
    if (el.dataset.tutti) actions.conto({ dataset: { conto: '' } }); // l'avviso conta le scommesse di tutti i conti
    ui.betFilter = { q: '', status: 'pending', sport: '', period: '' };
    if (current() === 'bets') render(); else location.hash = 'bets';
  },
  'export-csv'() { exportCSV(); },
  'export-csv-all'() { exportCSV(store.get().bets.slice().sort((a, z) => (a.date < z.date ? 1 : -1))); },
  'list-add'(el) {
    const key = el.dataset.list;
    const inp = $(`#add-${key}`);
    const v = inp.value.trim();
    const list = listOf(key);
    if (!v) return;
    if (v.toLowerCase() === 'altro' || list.some((x) => x.toLowerCase() === v.toLowerCase())) { toast('Voce già presente'); return; }
    store.updateSettings({ [key]: [...list, v] });
    toast(`Aggiunto: ${v}`);
  },
  'list-del'(el) {
    const key = el.dataset.list;
    const list = listOf(key);
    if (list.length < 2) return;
    const gone = list[+el.dataset.i];
    const prevDef = defaultOf(key);
    const next = list.filter((_, i) => i !== +el.dataset.i);
    store.updateSettings({ [key]: next, [LISTS[key].def]: prevDef === gone ? next[0] : prevDef });
    toast(`Tolto: ${gone}`, () => store.updateSettings({ [key]: list, [LISTS[key].def]: prevDef }));
  },
  'list-default'(el) {
    const key = el.dataset.list;
    store.updateSettings({ [LISTS[key].def]: listOf(key)[+el.dataset.i] });
  },
  'paste-signal'() { openPaste(); },
  'go-piano'() { SGN.ui.sub = 'piano'; location.hash = 'signals'; },
  'tool-tab'(el) { ui.toolTab = el.dataset.tab; if (current() === 'tools') render(); },
  'stat-group'(el) { ui.statGroup = el.dataset.group; render(); },
  'stat-period'(el) { ui.statPeriod = el.dataset.period; render(); },
  info(el) {
    const [title, text] = GLOSSARY[el.dataset.k] || [];
    if (!title) return;
    openDialog(esc(title), `<p style="margin:0">${esc(text)}</p>`, '<button type="button" class="btn primary" data-close>Ho capito</button>', () => {});
  },
  'new-masaniello': openMasanielloForm,
  'new-cycle': openCycleForm,
  'sim-run': runSim,
  'c-toggle'(el) { ui.openCycle = ui.openCycle === el.dataset.id ? null : el.dataset.id; render(); },
  'c-bet'(el) { openBet(null, { strategy: 'cycle', cycleId: el.dataset.id }); },
  'c-close'(el) {
    const c = store.get().cycles.find((x) => x.id === el.dataset.id);
    store.upsert('cycles', { ...c, closed: true });
  },
  'c-reopen'(el) {
    const c = store.get().cycles.find((x) => x.id === el.dataset.id);
    store.upsert('cycles', { ...c, closed: false });
  },
  'c-delete'(el) {
    if (!confirm('Eliminare il ciclo? Le scommesse collegate restano ma perdono il collegamento.')) return;
    const id = el.dataset.id;
    for (const b of store.get().bets.filter((x) => x.cycleId === id)) store.upsert('bets', { ...b, cycleId: '', strategy: 'manual' });
    store.remove('cycles', id);
  },
  'm-toggle'(el) { ui.openMasaniello = ui.openMasaniello === el.dataset.id ? null : el.dataset.id; render(); },
  'm-bet'(el) { openBet(null, { strategy: 'masaniello', masanielloId: el.dataset.id }); },
  'm-close'(el) {
    if (!confirm('Chiudere questo ciclo Masaniello? Le scommesse collegate restano registrate.')) return;
    const m = store.get().masaniello.find((x) => x.id === el.dataset.id);
    store.upsert('masaniello', { ...m, closed: true });
  },
  'm-reopen'(el) {
    const m = store.get().masaniello.find((x) => x.id === el.dataset.id);
    store.upsert('masaniello', { ...m, closed: false });
  },
  'm-delete'(el) {
    if (!confirm('Eliminare il Masaniello? Le scommesse collegate restano ma perdono il collegamento.')) return;
    const id = el.dataset.id;
    for (const b of store.get().bets.filter((x) => x.masanielloId === id)) store.upsert('bets', { ...b, masanielloId: '', strategy: 'manual' });
    store.remove('masaniello', id);
  },
  'add-tx'() {
    const amount = num($('#txAmount').value);
    const type = $('#txType').value;
    if (type === 'adjust') {
      if (!Number.isFinite(amount)) { alert('Inserisci il saldo reale del conto'); return; }
      const book = $('#txBook').value.trim();
      const diff = C.round2(amount - currentBalanceOf(book));
      if (Math.abs(diff) < 0.005) { toast('Il saldo è già corretto'); return; }
      store.upsert('transactions', { type, amount: diff, bookmaker: book, date: $('#txDate').value || today(),
        note: $('#txNote').value.trim() || `saldo reale ${money(amount)}` });
      ui.txBook = '';
      toast(`Rettifica registrata: ${signed(diff)}`);
      return;
    }
    if (!(amount > 0)) { alert('Inserisci un importo valido'); return; }
    const base = { type, amount: C.round2(amount), date: $('#txDate').value || today(), note: $('#txNote').value.trim() };
    if (type === 'transfer') {
      const from = $('#txFrom').value.trim(), to = $('#txTo').value.trim();
      if (from === to) { alert('Scegli due conti diversi'); return; }
      store.upsert('transactions', { ...base, from, to });
    } else store.upsert('transactions', { ...base, bookmaker: $('#txBook').value.trim() });
    toast('Movimento registrato');
  },
  async install() {
    if (installEvt) {
      const evt = installEvt;
      installEvt = null;
      evt.prompt();
      try {
        const { outcome } = await evt.userChoice;
        if (outcome !== 'accepted') toast('Installazione annullata: puoi riprovare più tardi da qui');
      } catch { /* niente */ }
      render();
    } else {
      toast('Usa il menu del browser: “Installa app” o “Aggiungi a schermata Home”');
    }
  },
  'adjust-acc'(el) {
    ui.txType = 'adjust';
    ui.txBook = el.dataset.name;
    ui.focusTx = true;
    render();
  },
  'del-tx'(el) {
    const t = store.get().transactions.find((x) => x.id === el.dataset.id);
    if (!t || !confirm('Eliminare il movimento?')) return;
    store.remove('transactions', t.id);
    toast('Movimento eliminato', () => store.restore('transactions', { ...t }));
  },
  live() { location.hash = '#live'; },
  'live-aggiorna'() { LV.aggiorna(); },
  'live-scegli'(el) { LV.scegli(el); render(); },
  'live-vista'(el) { LV.ui.vista = el.dataset.vista; render(); },
  'save-sync'() {
    const cfg = sync.setConfig({
      owner: $('#sOwner').value.trim(), repo: $('#sRepo').value.trim(), path: $('#sPath').value.trim() || 'bankbet.json',
      branch: $('#sBranch').value.trim() || 'main', token: $('#sToken').value.trim(), auto: $('#sAuto').checked,
    });
    if (!sync.isConfigured(cfg)) { alert('Compila utente, repository e token'); return; }
    runSync(true);
  },
  'forget-sync'() {
    if (!confirm('Rimuovere la configurazione di sincronizzazione da questo dispositivo? I dati locali restano.')) return;
    sync.setConfig({ token: '', lastSync: null, lastError: null });
    updateSyncBtn();
    render();
  },
  'export-json'() { download(`bankbet-backup-${today()}.json`, store.exportJSON(), 'application/json'); },
  'import-json'() { $('#importFile').click(); },
  reset() {
    if (!confirm('Cancellare tutti i dati su questo dispositivo? (Il file sincronizzato su GitHub non viene toccato, ma alla prossima sincronizzazione i dati verranno riscaricati.)')) return;
    if (!confirm('Sei sicuro? L\'operazione non è reversibile senza backup.')) return;
    store.replaceAll(store.emptyData());
  },
};

let suppressClick = false;
view.addEventListener('click', (e) => {
  if (suppressClick) { e.preventDefault(); return; }
  const el = e.target.closest('[data-action]');
  if (!el || !actions[el.dataset.action]) return;
  if (el.tagName === 'A' && el.dataset.action === 'tool-tab') ui.toolTab = el.dataset.tab;
  else e.preventDefault();
  actions[el.dataset.action](el);
});
dlgForm.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) { e.preventDefault(); actions[el.dataset.action](el); }
});
$('#fab').addEventListener('click', () => openBet());

// Swipe sulle schedine in corso (touch): destra = vinta, sinistra = persa.
let swipe = null;
view.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  const el = e.target.closest('.bet[data-swipe]');
  if (!el || e.target.closest('button')) return;
  swipe = { el, x: e.clientX, y: e.clientY, dx: 0, active: false, id: e.pointerId };
});
view.addEventListener('pointermove', (e) => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (!swipe.active) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { swipe = null; return; }
    if (Math.abs(dx) < 12) return;
    swipe.active = true;
  }
  swipe.dx = dx;
  swipe.el.style.transform = `translateX(${dx}px)`;
  swipe.el.dataset.dir = dx > 0 ? 'won' : 'lost';
  swipe.el.classList.toggle('armed', Math.abs(dx) > 90);
});
const endSwipe = () => {
  if (!swipe) return;
  const { el, dx, active } = swipe;
  swipe = null;
  if (!active) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 60);
  el.style.transition = 'transform .15s';
  if (Math.abs(dx) > 90) {
    el.style.transform = `translateX(${dx > 0 ? 110 : -110}%)`;
    setTimeout(() => settleBet(el.dataset.id, dx > 0 ? 'won' : 'lost'), 150);
  } else {
    el.style.transform = '';
    setTimeout(() => { el.style.transition = ''; delete el.dataset.dir; el.classList.remove('armed'); }, 160);
  }
};
view.addEventListener('pointerup', endSwipe);
view.addEventListener('pointercancel', endSwipe);

// ---------- Sync ----------
const syncBtn = $('#syncBtn');
function updateSyncBtn(state) {
  const cfg = sync.getConfig();
  syncBtn.hidden = !sync.isConfigured(cfg);
  syncBtn.classList.toggle('spin', state === 'run');
  syncBtn.classList.toggle('err', state === 'err' || (!state && !!cfg.lastError));
  $('#topSync').textContent = cfg.lastError ? 'Sincronizzazione non riuscita' : cfg.lastSync ? `Aggiornato alle ${new Date(cfg.lastSync).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : '';
  syncBtn.title = cfg.lastError ? `Errore: ${cfg.lastError}` : cfg.lastSync ? `Sincronizzato ${new Date(cfg.lastSync).toLocaleString('it-IT')}` : 'Sincronizza';
}

async function runSync(verbose = false) {
  if (!sync.isConfigured() || !navigator.onLine) return;
  updateSyncBtn('run');
  try {
    const r = await sync.sync();
    caricaLoghi();
    caricaMiei();
    updateSyncBtn();
    if (verbose) toast(r.pulled || r.pushed ? 'Sincronizzato ✓' : 'Già aggiornato ✓');
  } catch (e) {
    updateSyncBtn('err');
    if (verbose) alert('Sincronizzazione non riuscita: ' + e.message);
  }
  if (current() === 'bankroll') render();
}
syncBtn.addEventListener('click', () => runSync(true));

store.onError((e) => {
  ui.storeError = `Impossibile salvare i dati su questo dispositivo (${e.name === 'QuotaExceededError' ? 'memoria del browser piena' : e.message}). Esporta subito un backup da Impostazioni → Backup.`;
  render();
});

let syncTimer;
store.onChange(({ fromSync }) => {
  if (!dialog.open || fromSync) render();
  if (!fromSync && sync.getConfig().auto) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => runSync(false), 2500);
  }
});
dialog.addEventListener('close', () => render());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && sync.getConfig().auto) runSync(false);
  if (document.visibilityState === 'visible') { caricaLoghi(); caricaMiei(); }
});
window.addEventListener('online', () => sync.getConfig().auto && runSync(false));

// ---------- Loghi delle squadre ----------
// Cambiano di rado: si tengono sul dispositivo e si rileggono dal repository dei dati una volta al giorno.
const CACHE_LOGHI = 'bankbet-loghi-v1';
let loghiDel = '';
async function caricaLoghi() {
  const cfg = sync.getConfig(), oggi = today();
  if (loghiDel === oggi || !sync.isConfigured(cfg)) return;
  const usa = (doc) => { LG.imposta(doc); if (!dialog.open) render(); };
  const cache = await globalThis.caches?.open(CACHE_LOGHI).catch(() => null);
  const nota = await cache?.match(LG.FILE_LOGHI);
  if (nota && !loghiDel) usa(await nota.json());
  if (loghiDel === oggi) return;
  if (nota?.headers.get('X-Giorno') === oggi) { loghiDel = oggi; return; }
  if (!navigator.onLine) return;
  loghiDel = oggi;
  try {
    const r = await sync.fetchFile(cfg, LG.FILE_LOGHI, nota?.headers.get('X-Etag') || null);
    if (r.data) usa(r.data);
    const testo = r.data ? JSON.stringify(r.data) : r.same ? await (await cache.match(LG.FILE_LOGHI)).text() : '';
    if (testo) await cache?.put(LG.FILE_LOGHI, new Response(testo, { headers: { 'X-Giorno': oggi, 'X-Etag': r.etag || nota?.headers.get('X-Etag') || '' } }));
  } catch { loghiDel = nota ? 'prima' : ''; } // senza rete restano quelli di ieri, o le maglie neutre
}

// Quelli fatti a mano in Pronos (e i nomi abbinati) si ricontrollano a ogni sincronizzazione: se un file non è cambiato GitHub non lo rimanda.
const FATTI_A_MANO = [[LG.FILE_MIEI, LG.impostaMiei], [LG.FILE_ALIAS, LG.impostaAlias]];
let mieiPronti = false, mieiInCorso = false;
async function caricaMiei() {
  const cfg = sync.getConfig();
  if (mieiInCorso || !sync.isConfigured(cfg)) return;
  mieiInCorso = true;
  let nuovo = false;
  const cache = await globalThis.caches?.open(CACHE_LOGHI).catch(() => null);
  for (const [file, imposta] of FATTI_A_MANO) {
    try {
      const nota = await cache?.match(file), etag = nota?.headers.get('X-Etag') || null;
      if (nota && !mieiPronti) { imposta(await nota.json()); nuovo = true; }
      if (!navigator.onLine) continue;
      const r = await sync.fetchFile(cfg, file, etag);
      if (r.data) {
        imposta(r.data); nuovo = true;
        await cache?.put(file, new Response(JSON.stringify(r.data), { headers: { 'X-Etag': r.etag || '' } }));
      } else if (r.missing && nota) { imposta(null); nuovo = true; await cache.delete(file); }
    } catch { /* senza rete restano quelli dell'ultima volta */ }
  }
  mieiPronti = true;
  mieiInCorso = false;
  if (nuovo && !dialog.open) render();
}

// ---------- Installazione come app ----------
// Chrome/Edge segnalano con "beforeinstallprompt" che l'app si può installare: lo teniamo da parte
// e lo riproponiamo con il pulsante "Installa l'app" (stesso funzionamento del Ricettario).
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  if (current() === 'settings') render();
});
window.addEventListener('appinstalled', () => {
  installEvt = null;
  try { localStorage.setItem('bankbet.apertura', 'app'); } catch { /* memoria non disponibile */ }
  toast('BankBet installata: la trovi tra le app del dispositivo');
  if (current() === 'settings') render();
});

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function installCard() {
  if (isStandalone()) {
    return '<div class="card"><h3>App</h3><p class="hint" style="margin:6px 0 0">✓ Stai usando BankBet installata come app.</p></div>';
  }
  const how = isIOS()
    ? 'Su iPhone/iPad: apri BankBet in Safari, tocca Condividi (il quadrato con la freccia) → “Aggiungi alla schermata Home”.'
    : 'Se il pulsante non apre la finestra di installazione: su Android menu ⋮ di Chrome → “Installa app” / “Aggiungi a schermata Home”; su PC l’icona di installazione nella barra degli indirizzi.';
  return `<div class="card stack" style="gap:10px">
    <h3>Installa come app</h3>
    <p class="hint" style="margin:0">Con l’app installata BankBet si apre a schermo intero dall’icona, funziona offline e su Android compare nel menu “Condividi” per i segnali.</p>
    <div class="row">
      ${isIOS() ? '' : `<button class="btn primary" data-action="install">Installa l’app</button>`}
      ${installEvt ? '<span class="hint">Pronta per l’installazione</span>' : ''}
    </div>
    <div class="hint">${how}</div>
  </div>`;
}

// ---------- Aggiornamento dell'app ----------
function showUpdateBanner() {
  if ($('#updateBar')) return;
  const bar = document.createElement('div');
  bar.id = 'updateBar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<span>È disponibile una nuova versione di BankBet</span><button type="button" class="btn small primary">Aggiorna</button>';
  bar.querySelector('button').addEventListener('click', () => location.reload());
  document.body.append(bar);
}

async function appVersion() {
  try {
    const k = (await caches.keys()).find((x) => /^bankbet-v\d+$/.test(x));
    return k ? k.replace('bankbet-', '') : '';
  } catch { return ''; }
}

// ---------- Tema / avvio ----------
function applyTheme() {
  const t = localStorage.getItem('bankbet.theme');
  if (t === 'dark' || t === 'auto') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--top').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); render(); });
// Ridisegna i grafici solo quando cambia la larghezza (non per la barra degli indirizzi su mobile).
let resizeT, lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    if (current() === 'home' || current() === 'stats') render();
  }, 150);
});

SGN.init({
  testata,
  esc, fmtOdds, openSignal, getBets: () => { const d = store.get(); return d.bets.filter((b) => !d.deleted?.[b.id]); },
  rerender: () => { if (current() === 'signals') render(); }, isActive: () => current() === 'signals',
  setNavDot: (on) => $('#tabs a[data-view="signals"]')?.classList.toggle('has-new', on),
});
const fileLive = {}; // i file della VM gia' letti, con l'ETag: se non cambiano GitHub risponde 304
LV.init({
  logo: LG.logo, immagine: '<img src="img/tabellone.webp" alt="">',
  esc, money, fmtOdds, contoSeg, statuses: C.STATUSES, orario: SGN.orario, sport: SGN.sport, comp: SGN.comp,
  getBets: () => { const d = viewData(); return d.bets.filter((b) => !d.deleted?.[b.id]); },
  chiusura: "Qui niente viene salvato: l'esito di ogni schedina lo chiude la VM, o tu da Schedine.",
  leggiFile: async (nome) => {
    const cfg = sync.getConfig(), prima = fileLive[nome];
    if (!sync.isConfigured(cfg)) return undefined;
    const r = await sync.fetchFile(cfg, nome, prima?.etag || null);
    if (!r.same) fileLive[nome] = { data: r.missing ? null : r.data, etag: r.etag };
    return fileLive[nome].data;
  },
  rerender: () => { if (current() === 'live' && !dialog.open) render(); }, isActive: () => current() === 'live',
});
LAB.init({
  esc, fmtOdds, money, toast, openSignal, saveBet: quickSaveBet, fromParams: SG.fromParams,
  lab: SGN.lab, reload: () => SGN.load(), project: (k) => SGN.PROJECTS[k] || { label: k, color: 'var(--muted)' },
  getBets: (conto = '') => { const d = store.get(); return CO.soloConto(d, conto).bets.filter((b) => !d.deleted?.[b.id]); },
  conto: pianoConto, contoSeg: pianoContoSeg,
  isRegistered: (g, bets) => SGN.isRegistered({ bankbet: g.bankbet || {} }, bets),
  settings: (conto = '') => CO.conPiano(store.get().settings, conto),
  salvaPiano: (piano, conto) => store.updateSettings(CO.salvaConto(store.get().settings, conto, { piano })),
  bankroll: (conto = '') => Math.max(0, balances(CO.soloConto(store.get(), conto)).balance),
  rerender: () => { if (current() === 'signals' || current() === 'settings') render(); },
});
applyTheme();
AR.init({ apri: apriLink, app: isStandalone() });
if (!handleIncoming()) render();
caricaLoghi();
caricaMiei();
if (current() !== 'signals') SGN.load();     // solo per il pallino dei segnali nuovi
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && current() !== 'signals') SGN.load();
});
updateSyncBtn();
if (sync.getConfig().auto) runSync(false);
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Se mentre l'app è aperta si attiva una versione nuova, si mostra l'avviso "Aggiorna".
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) showUpdateBanner();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // Controlla gli aggiornamenti anche quando l'app torna in primo piano (su telefono resta aperta a lungo).
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}
