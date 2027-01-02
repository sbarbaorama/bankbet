// Laboratorio di betting_max: piano del giorno, lega delle strategie, calibrazione.
//
// La VM pubblica laboratorio.json nello stesso repository dei pronostici (lo legge segnali.js insieme agli
// altri file). Qui:
//   - Piano: le puntate in euro le calcola l'app (fascia × unità, poi in proporzione se si supera il budget),
//     così unità e budget si cambiano subito, senza aspettare la VM;
//   - Lega: classifica delle strategie con tre metodi di puntata;
//   - Calibrazione: probabilità previste contro centrate e soglie del config.ini. Una modifica diventa una
//     richiesta richieste/cfg-<id>.json: la VM la applica entro 2 minuti e ripubblica il laboratorio.

import { fmtOdds } from './calc.js';
import { gruppo } from './loghi.js';
import * as sync from './sync.js';

const REQ_KEY = 'bankbet.lab.richieste';
const REQ_POLL_MS = 20000;
// Budget del giorno: una parte (live) resta per i segnali TotalCorner, il resto è del piano.
export const DEFAULT_PIANO = { unitMode: 'eur', unit: 3, budgetMode: 'eur', budget: 18, live: 6, round: 0.5, maxBets: 0, includeNoValue: true };
const DEFAULT_FASCE = { fascia_2: 1.05, fascia_15: 1.0, fascia_1: 0.95 };
const METODI = [['flat', 'Flat'], ['fasce', 'Fasce'], ['kelly', '¼ Kelly']];
const GIUDIZIO = { ottimista: 'neg', prudente: 'ev', 'in linea': 'pos', 'pochi dati': 'muted' };

let deps = null;
export const ui = { metodo: 'fasce', gruppo: null, bozza: {}, invio: false };
let reqTimer = null;

export function init(d) { deps = d; }

// ---------- utilità ----------
const nf = (x, d = 1) => (x == null ? '–' : x.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }));
const sgn = (x, d = 1) => (x == null ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${nf(Math.abs(x), d)}`);
const cls = (x) => (x == null ? '' : x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const hhmm = (s) => String(s || '').slice(11, 16);
const units = (u) => `${nf(u, u % 1 ? 1 : 0)} u`;

export function pianoOpts(settings) {
  const saved = settings?.piano || {};
  // Impostazioni salvate prima della riserva live: 15 € diventano 18 €, 6 dei quali per i live.
  if (saved.live == null && saved.budgetMode !== 'pct' && +saved.budget === 15) return { ...DEFAULT_PIANO, ...saved, budget: 18, live: 6 };
  return { ...DEFAULT_PIANO, ...saved };
}

const eur = (v, mode, bankroll) => (mode === 'pct' ? (bankroll * v) / 100 : +v || 0);

// Poco conveniente: ritorno atteso (probabilità × quota) sotto 1, oppure nessuna quota reale. Resta nel piano
// con la puntata minima e un avviso. Il controllo c'è anche qui perché laboratorio.json può venire da un motore
// che a queste giocate dava 1 unità o più.
const MINIMA = 0.5;
const pocoConveniente = (g) => !!(g.senza_valore || g.stimata || !g.quota || !(g.valore >= 1));
const unitaDi = (g) => (pocoConveniente(g) ? Math.min(MINIMA, g.unita) : g.unita);

// Puntate del piano. bankroll serve solo per unità e budget in percentuale.
export function pianoPuntate(giocate, opt, bankroll) {
  const unit = opt.unitMode === 'pct' ? (bankroll * opt.unit) / 100 : +opt.unit;
  const budgetTot = eur(opt.budget, opt.budgetMode, bankroll);
  const live = budgetTot > 0 ? Math.min(budgetTot, eur(opt.live, opt.budgetMode, bankroll)) : 0;
  const budget = budgetTot > 0 ? budgetTot - live : 0;
  let list = (giocate || []).filter((g) => opt.includeNoValue || !pocoConveniente(g));
  const escluse = (giocate || []).length - list.length;
  const tagliate = opt.maxBets > 0 ? Math.max(0, list.length - opt.maxBets) : 0;
  if (opt.maxBets > 0) list = list.slice(0, opt.maxBets);
  const raw = list.map((g) => unitaDi(g) * unit);
  const tot = raw.reduce((a, x) => a + x, 0);
  const scale = budget > 0 && tot > budget ? budget / tot : 1;
  const step = opt.round > 0 ? +opt.round : 0.01;
  // arrotondamento al passo più vicino; se così si sfora il budget, si toglie un passo alle puntate
  // arrotondate di più (mai sotto un passo)
  const want = raw.map((x) => x * scale);
  const stakes = want.map((x) => Math.max(step, Math.round(x / step) * step));
  let total = stakes.reduce((a, x) => a + x, 0);
  if (budget > 0) {
    for (let guard = 0; total > budget + 1e-9 && guard < 1000; guard++) {
      let best = -1;
      for (let i = 0; i < stakes.length; i++) {
        if (stakes[i] - step >= step - 1e-9 && (best < 0 || stakes[i] - want[i] > stakes[best] - want[best])) best = i;
      }
      if (best < 0) break;
      stakes[best] -= step;
      total -= step;
    }
  }
  const rows = list.map((g, i) => ({ g, u: unitaDi(g), stake: Math.round(stakes[i] * 100) / 100 }));
  total = Math.round(total * 100) / 100;
  return { unit, budget, budgetTot, live, rows, total, scaled: scale < 1, escluse, tagliate };
}

// Il piano sul conto scelto: unità, budget e bankroll suoi. Le giocate già registrate su un altro conto non
// si contano: ogni giocata si fa su un conto solo.
function pianoDi(lab) {
  const conto = deps.conto();
  const bets = deps.getBets(), sue = conto ? deps.getBets(conto) : bets;
  const tutte = lab?.piano?.giocate || [];
  const giocate = conto ? tutte.filter((g) => deps.isRegistered(g, sue) || !deps.isRegistered(g, bets)) : tutte;
  const opt = pianoOpts(deps.settings(conto));
  return { conto, opt, bets: sue, altrove: tutte.length - giocate.length, p: pianoPuntate(giocate, opt, deps.bankroll(conto)) };
}

function presetOf(g, stake, conto) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(g.bankbet || {})) if (v != null && v !== '') params.set(k, String(v));
  params.set('stake', String(Math.round(stake * 100) / 100));
  const preset = deps.fromParams(params);
  preset.strategy = 'piano';
  if (conto) preset.bookmaker = conto;
  preset.tags = [preset.tags, `piano ${units(unitaDi(g))}`].filter(Boolean).join(', ');
  return preset;
}

// ---------- segnali live (TotalCorner) ----------
// La VM pubblica in laboratorio.json le centrate per tipo di segnale, scelta e minuto; si usa la riga più
// specifica con abbastanza segnali chiusi e il limite basso dell'intervallo al 90% (p_min).
export function liveRate(lab, info, chiave, minuto) {
  const lv = lab?.live;
  if (!lv?.tassi) return null;
  const m = +minuto || 0;
  const da = m < 60 ? 0 : m < 70 ? 60 : 70;
  for (const [i, d] of [[info, da], [info, null], [null, null]]) {
    const r = lv.tassi.find((x) => x.info === i && x.chiave === chiave && x.da === d && x.n >= lv.min_n);
    if (r) return { ...r, recente: lv.recenti?.[chiave] || null };
  }
  return null;
}

// Quote da cui un segnale live si gioca: 1 unità (valore 0,95) e 2 unità (valore 1,05), come il piano.
export function liveQuote(lab, r) {
  const f = { ...DEFAULT_FASCE, ...(lab?.piano?.fasce || {}) };
  const p = r.p_min / 100;
  return { da: f.fascia_1 / p, due: f.fascia_2 / p };
}

// Puntate live già registrate oggi (strategia "live").
export function liveUsed(bets, day) {
  return (bets || []).filter((b) => b.strategy === 'live' && b.date === day && !b.freebet).reduce((a, b) => a + (+b.stake || 0), 0);
}

// Puntata suggerita per un segnale live alla quota vista sul bookmaker: valore = p_min × quota, le stesse
// fasce del piano (2 / 1,5 / 1 unità), niente sotto la fascia più bassa, mai oltre la riserva live rimasta.
export function liveStake(ctx, odds, existingStake = 0, conto = '') {
  const { money } = deps;
  const lab = deps.lab();
  const r = liveRate(lab, ctx.info, ctx.chiave, ctx.minuto);
  if (!r) return { amount: null, text: 'Pochi segnali chiusi per questa scelta: puntata a mano' };
  const opt = pianoOpts(deps.settings(conto));
  const p = pianoPuntate([], opt, deps.bankroll(conto));
  const f = { ...DEFAULT_FASCE, ...(lab?.piano?.fasce || {}) };
  const day = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const used = Math.max(0, liveUsed(deps.getBets(conto), day) - existingStake);
  const room = p.live > 0 ? Math.max(0, p.live - used) : Infinity;
  const base = `centra ${nf(r.p_min, 0)}% (prudente, su ${r.n})`;
  // Over, prossimo gol e vittoria dipendono dallo stesso gol: una seconda scelta raddoppia il rischio.
  const altra = ctx.evento && (deps.getBets() || []).some((b) => b.strategy === 'live' && b.event === ctx.evento && b.date === day && +b.stake !== existingStake);
  const calo = r.recente && r.recente.n >= 10 && r.recente.p < r.p_min ? ` · ultima settimana ${nf(r.recente.p, 0)}%: in calo` : '';
  const warn = (altra ? ' · hai già una scelta su questo segnale: dipende dallo stesso gol' : '') + calo;
  const q = liveQuote(lab, r);
  if (!(odds > 1)) return { amount: null, text: `Inserisci la quota: ${base}. Si gioca da ${fmtOdds(q.da)} (1 u), da ${fmtOdds(q.due)} 2 u${warn}` };
  const valore = (r.p_min / 100) * odds;
  const u = valore >= f.fascia_2 ? 2 : valore >= f.fascia_15 ? 1.5 : valore >= f.fascia_1 ? 1 : 0;
  if (!u) return { amount: null, text: `Valore ${nf(valore, 2)}: non giocare (${base}, serve quota ${fmtOdds(q.da)} o più)${warn}` };
  const step = opt.round > 0 ? +opt.round : 0.01;
  let amount = Math.max(step, Math.round((u * p.unit) / step) * step);
  let note = '';
  if (amount > room) { amount = Math.floor(room / step) * step; note = room > 0 ? ` · ridotta alla riserva live rimasta (${money(room)})` : ' · riserva live di oggi finita'; }
  return { amount: Math.round(amount * 100) / 100, text: `Valore ${nf(valore, 2)} → ${units(u)} (${base})${conto ? ` su ${conto}` : ''}${note}${warn}` };
}

// Dati del modulo per registrare una scelta di un segnale TotalCorner con la strategia "live".
export function liveCtx(item, chiave) {
  return { info: item.info, chiave, minuto: item.minuto, evento: item.evento };
}

// ---------- richieste di modifica delle soglie ----------
function richieste() {
  try { return JSON.parse(localStorage.getItem(REQ_KEY) || '[]'); } catch { return []; }
}
function salvaRichieste(list) { localStorage.setItem(REQ_KEY, JSON.stringify(list.slice(-10))); }

async function inviaModifiche(modifiche) {
  const id = `cfg-${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;
  const req = { id, tipo: 'config', stato: 'in_attesa', creata: new Date().toISOString().slice(0, 16), origine: 'BankBet', modifiche };
  await sync.putJson(`richieste/${id}.json`, req, `bankbet: soglie ${modifiche.map((m) => m.chiave).join(', ')}`);
  salvaRichieste([...richieste(), { id, path: `richieste/${id}.json`, creata: req.creata, modifiche, stato: 'in_attesa' }]);
  pollRichieste();
}

export function pollRichieste() {
  clearTimeout(reqTimer);
  const aperte = richieste().filter((r) => r.stato === 'in_attesa');
  if (!aperte.length || !sync.isConfigured()) return;
  reqTimer = setTimeout(async () => {
    let cambiate = false;
    const list = richieste();
    for (const r of list.filter((x) => x.stato === 'in_attesa')) {
      try {
        const res = await sync.getJson(r.path);
        if (res?.data && res.data.stato !== 'in_attesa') {
          Object.assign(r, { stato: res.data.stato, risposta: res.data.risposta, evasa: res.data.evasa });
          cambiate = true;
        }
      } catch { /* rete: si riprova al giro dopo */ }
    }
    if (cambiate) {
      salvaRichieste(list);
      deps.reload();
      if (list.some((r) => r.stato === 'pronta')) deps.toast('Soglie aggiornate sulla VM');
      deps.rerender();
    }
    pollRichieste();
  }, REQ_POLL_MS);
}

// ---------- azioni ----------
export const actions = {
  'lab-reg'(el) {
    const lab = deps.lab();
    const { p: { rows }, conto } = pianoDi(lab);
    const r = rows.find((x) => x.g.id === el.dataset.id);
    if (r) deps.openSignal(presetOf(r.g, r.stake, conto));
  },
  'lab-reg-all'() {
    const lab = deps.lab();
    const { p: { rows }, conto, bets } = pianoDi(lab);
    const todo = rows.filter((r) => !deps.isRegistered(r.g, bets));
    const pronte = todo.filter((r) => r.g.quota && !r.g.stimata);
    const amano = todo.length - pronte.length;
    if (!pronte.length) { deps.toast(amano ? 'Le giocate rimaste hanno la quota da inserire: registrale una per una' : 'Niente da registrare'); return; }
    const tot = pronte.reduce((a, r) => a + r.stake, 0);
    const poco = pronte.filter((r) => pocoConveniente(r.g)).length;
    if (!confirm(`Registrare ${pronte.length} giocate per ${deps.money(tot)} in totale${conto ? ` su ${conto}` : ''}, con la quota del piano?${poco ? `\n${poco} ${poco === 1 ? 'è poco conveniente' : 'sono poco convenienti'}: in media in perdita.` : ''}${amano ? `\n${amano} con la quota stimata restano da registrare a mano.` : ''}`)) return;
    for (const r of pronte) deps.saveBet(presetOf(r.g, r.stake, conto));
    deps.toast(`${pronte.length} giocate registrate${amano ? ` · ${amano} da completare a mano` : ''}`);
  },
  'lab-metodo'(el) { ui.metodo = el.dataset.m; deps.rerender(); },
  'lab-gruppo'(el) { ui.gruppo = ui.gruppo === el.dataset.g ? null : el.dataset.g; deps.rerender(); },
  'lab-usa'(el) { ui.bozza[el.dataset.k] = el.dataset.v; deps.rerender(); },
  'lab-annulla'() { ui.bozza = {}; deps.rerender(); },
  async 'lab-invia'() {
    const soglie = deps.lab()?.calibrazione?.soglie || [];
    const modifiche = [];
    for (const s of soglie) {
      const k = `${s.sezione}.${s.chiave}`;
      if (!(k in ui.bozza)) continue;
      const v = parseFloat(String(ui.bozza[k]).replace(',', '.'));
      if (!Number.isFinite(v) || v < s.min || v > s.max) { alert(`${s.etichetta}: valore tra ${s.min} e ${s.max}`); return; }
      if (Math.abs(v - s.valore) > 1e-9) modifiche.push({ sezione: s.sezione, chiave: s.chiave, valore: v });
    }
    if (!modifiche.length) { ui.bozza = {}; deps.rerender(); return; }
    ui.invio = true; deps.rerender();
    try {
      await inviaModifiche(modifiche);
      ui.bozza = {};
      deps.toast('Richiesta inviata: la VM la applica entro 2 minuti');
    } catch (e) {
      alert(`Richiesta non inviata: ${e.message}`);
    } finally {
      ui.invio = false; deps.rerender();
    }
  },
};

// Le modifiche ai campi delle soglie restano in bozza finché non si invia.
export function bind(view) {
  for (const inp of view.querySelectorAll('[data-soglia]')) {
    inp.addEventListener('change', () => { ui.bozza[inp.dataset.soglia] = inp.value; deps.rerender(); });
  }
  for (const inp of view.querySelectorAll('[data-piano]')) {
    inp.addEventListener('change', () => {
      const k = inp.dataset.piano;
      const conto = deps.conto();
      const cur = pianoOpts(deps.settings(conto));
      let v = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' && !/^\d/.test(inp.value) ? inp.value : parseFloat(String(inp.value).replace(',', '.'));
      if (typeof v === 'number' && !(v >= 0)) v = DEFAULT_PIANO[k];
      deps.salvaPiano({ ...cur, [k]: v }, conto);
      deps.rerender();
    });
  }
}

// ---------- Piano ----------
export function pianoControls(opt) {
  const { esc } = deps;
  const cur = deps.settings().currency || '€';
  const mode = (k, v) => `<select data-piano="${k}" aria-label="Unità di misura">${[['eur', cur], ['pct', '% bankroll']].map(([x, l]) => `<option value="${x}" ${v === x ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="lab-controls">
    <label class="field">Unità<span class="lab-in"><input data-piano="unit" inputmode="decimal" value="${nf(+opt.unit, opt.unit % 1 ? 2 : 0)}">${mode('unitMode', opt.unitMode)}</span></label>
    <label class="field">Budget del giorno<span class="lab-in"><input data-piano="budget" inputmode="decimal" value="${nf(+opt.budget, opt.budget % 1 ? 2 : 0)}" placeholder="0 = nessuno">${mode('budgetMode', opt.budgetMode)}</span></label>
    <label class="field">di cui per i live<span class="lab-in"><input data-piano="live" inputmode="decimal" value="${nf(+opt.live, opt.live % 1 ? 2 : 0)}" placeholder="0"><span class="lab-unit">${opt.budgetMode === 'pct' ? '%' : esc(cur)}</span></span></label>
    <label class="field">Arrotonda a<select data-piano="round">${[0.01, 0.1, 0.5, 1].map((x) => `<option value="${x}" ${+opt.round === x ? 'selected' : ''}>${nf(x, 2)} ${esc(cur)}</option>`).join('')}</select></label>
    <label class="field">Giocate al massimo<input data-piano="maxBets" inputmode="numeric" value="${opt.maxBets || ''}" placeholder="tutte"></label>
    <label class="lab-check"><input type="checkbox" data-piano="includeNoValue" ${opt.includeNoValue ? 'checked' : ''}> Includi le giocate poco convenienti (0,5 u)</label>
  </div>`;
}

function giocataRow(r, bets) {
  const { esc, fmtOdds, money } = deps;
  const g = r.g;
  const poco = pocoConveniente(g);
  const reg = deps.isRegistered(g, bets);
  const proj = deps.project(g.progetto);
  const what = g.tipo === 'bolletta' ? esc(g.etichetta || 'Multipla') : `${esc(g.mercato || '')} · <b>${esc(g.selezione || '')}</b>`;
  const quota = g.quota ? `${g.stimata ? '≈' : ''}${fmtOdds(g.quota)}` : '–';
  const valore = g.valore == null ? 'senza quota' : `valore ${nf(g.valore, 2)}`;
  const legs = g.selezioni?.length ? `<details class="lab-legs"><summary>${g.selezioni.length} selezioni</summary><ul>${g.selezioni.map((s) => `<li><span class="mono">${esc(hhmm(s.quando))}</span> ${esc(s.evento)} · <b>${esc(s.selezione)}</b>${s.quota ? ` @${fmtOdds(s.quota)}` : ''}</li>`).join('')}</ul></details>` : '';
  const note = [poco && g.quota_min ? `conviene da quota <b>${fmtOdds(g.quota_min)}</b> in su` : '', ...g.motivi.map(esc)].filter(Boolean);
  return `<article class="lab-row${poco ? ' novalue' : ''}${reg ? ' done' : ''}">
    <div class="lab-time"><span class="mono">${esc(hhmm(g.inizio)) || '—'}</span><i class="sg-dot" style="background:${proj.color}" title="${esc(proj.label)}"></i></div>
    <div class="lab-main">
      <div class="lab-meta">${esc(proj.label)}${g.comp ? ` · ${esc(g.comp)}` : ''}</div>
      <div class="lab-title">${gruppo(g.selezioni?.length ? g.selezioni.map((s) => ({ sport: g.sport, ...s })) : [g], g.sport)}${esc(g.evento)}</div>
      <div class="lab-what">${what} <span class="lab-q">@${quota}</span></div>
      <div class="lab-nums"><span title="probabilità del modello → corretta con la calibrazione">prob ${nf(g.prob, 0)}% → <b>${nf(g.prob_cal, 0)}%</b></span><span class="${poco ? 'muted' : 'pos'}">${valore}</span>${poco ? `<span class="lab-tag">${!g.quota ? 'senza quota' : g.stimata ? 'quota stimata' : 'poco conveniente'}</span>` : ''}</div>
      ${note.length ? `<div class="lab-note">${note.join(' · ')}</div>` : ''}
      ${legs}
    </div>
    <div class="lab-stake">
      <div class="lab-eur">${money(r.stake)}</div>
      <div class="lab-u">${units(r.u)}</div>
      ${reg ? '<span class="lab-reg-done">Registrata</span>' : `<button class="btn small outline" data-action="lab-reg" data-id="${esc(g.id)}">Registra</button>`}
    </div></article>`;
}

// Il budget come capienza: verde la parte già registrata, blu il resto del piano, mai oltre il bordo.
// Il budget del giorno come capienza: piano (verde registrato, blu da registrare) poi la riserva live
// (ambra quella già giocata), mai oltre il bordo.
function capienza(p, bets) {
  const { money } = deps;
  const tot = p.budgetTot || p.budget;
  const reg = p.rows.filter((r) => deps.isRegistered(r.g, bets)).reduce((a, r) => a + r.stake, 0);
  const day = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const liveUsati = Math.min(p.live, liveUsed(bets, day));
  const pct = (v) => Math.max(0, Math.min(100, (v / tot) * 100)).toFixed(1);
  const libero = Math.max(0, p.budget - p.total);
  const liveTxt = p.live > 0 ? ` · live ${money(liveUsati)} su ${money(p.live)}` : '';
  return `<div class="lab-cap"><span>piano ${money(p.total)} su ${money(p.budget)}${liveTxt}</span><span class="mono">${libero > 0 ? `liberi ${money(libero)}` : 'piano pieno'}</span>
    <div class="bar" role="img" aria-label="Budget ${money(tot)}: piano ${money(p.total)} di ${money(p.budget)}, registrati ${money(reg)}; live ${money(liveUsati)} di ${money(p.live)}"><i class="reg" style="width:${pct(reg)}%"></i><i style="width:${pct(p.total - reg)}%"></i><i class="gap" style="width:${pct(p.budget - p.total)}%"></i>${p.live > 0 ? `<i class="live" style="width:${pct(liveUsati)}%"></i><i class="live-free" style="width:${pct(p.live - liveUsati)}%"></i>` : ''}</div></div>`;
}

export function renderPiano(lab) {
  const { esc, money } = deps;
  const pn = lab.piano || { giocate: [] };
  const { conto, opt, bets, altrove, p } = pianoDi(lab);
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const vecchio = pn.giorno && pn.giorno < today;
  const regCount = p.rows.filter((r) => deps.isRegistered(r.g, bets)).length;
  const head = `${deps.contoSeg()}<section class="lab-hero">
    <div class="lab-hero-l">
      <div class="label-caps">Piano ${pn.giorno === today ? 'di oggi' : pn.giorno ? `del ${esc(pn.giorno.split('-').reverse().join('/'))}` : ''}${conto ? ` · ${esc(conto)}` : ''}</div>
      <div class="lab-total">${money(p.total)}</div>
      <div class="hint">${p.rows.length} giocat${p.rows.length === 1 ? 'a' : 'e'} · unità ${money(p.unit)}${p.budget > 0 ? ` · budget ${money(p.budgetTot)}${p.live > 0 ? `, ${money(p.live)} per i live` : ''}` : ''}${p.scaled ? ' · ridotte in proporzione al budget' : ''}</div>
    </div>
    <div class="lab-hero-r">
      ${p.rows.length && regCount < p.rows.length ? '<button class="btn primary" data-action="lab-reg-all">Registra tutte</button>' : ''}
      ${regCount ? `<div class="hint">${regCount} già registrat${regCount === 1 ? 'a' : 'e'}</div>` : ''}
    </div>
    ${p.budgetTot > 0 ? capienza(p, bets) : ''}</section>`;
  const nPoco = p.rows.filter((r) => pocoConveniente(r.g)).length;
  const info = [
    altrove ? `<div class="hint">${altrove} giocat${altrove === 1 ? 'a' : 'e'} del piano già registrat${altrove === 1 ? 'a' : 'e'} su un altro conto.</div>` : '',
    nPoco ? `<div class="hint">${nPoco} giocat${nPoco === 1 ? 'a' : 'e'} poco convenient${nPoco === 1 ? 'e' : 'i'} con la puntata minima: in media in perdita, o senza una quota reale. Decidi tu se giocarle.</div>` : '',
    vecchio ? `<div class="alert">Piano del ${esc(pn.giorno)}: la VM non l'ha ancora rifatto oggi (gira alle 8:05, 12:05, 17:05 e 20:05).</div>` : '',
    p.escluse ? `<div class="hint">${p.escluse} giocat${p.escluse === 1 ? 'a' : 'e'} poco convenient${p.escluse === 1 ? 'e' : 'i'} esclus${p.escluse === 1 ? 'a' : 'e'} (vedi le impostazioni del piano).</div>` : '',
    p.tagliate ? `<div class="hint">${p.tagliate} giocate oltre il massimo che hai scelto.</div>` : '',
  ].join('');
  const list = p.rows.length ? `<div class="lab-list">${p.rows.map((r) => giocataRow(r, bets)).join('')}</div>`
    : `<div class="card hint">Nessuna giocata nel piano${pn.fino ? ` fino alle ${hhmm(pn.fino)} di domani` : ''}. Il piano si rifà dopo la bolletta mista del mattino e più volte al giorno.</div>`;
  return `${head}${info}${list}
    <details class="card lab-settings"><summary><b>Unità e budget${conto ? ` · ${esc(conto)}` : ''}</b> <span class="hint">${money(p.unit)} a unità${p.budgetTot > 0 ? ` · ${money(p.budgetTot)} al giorno${p.live > 0 ? `, ${money(p.live)} live` : ''}` : ''}</span></summary>${pianoControls(opt)}
      <div class="hint">Fascia × unità: 2 u con valore ≥ ${nf(pn.fasce?.fascia_2, 2)}, 1,5 u da ${nf(pn.fasce?.fascia_15, 2)}, 1 u da ${nf(pn.fasce?.fascia_1, 2)}, sotto 0,5 u. Con valore sotto 1 o senza una quota reale sempre 0,5 u, con un avviso. Valore = probabilità corretta dalla calibrazione × quota: 80% a quota 1,30 fa 1,04 e conviene, 70% fa 0,91 e in media perde. Se la somma supera il budget (meno la parte per i live), tutte le puntate scendono in proporzione. Live: valore = centrate prudenti del segnale × quota che vedi, stesse fasce; sotto la fascia da 1 unità non si gioca.</div></details>`;
}

// ---------- Lega ----------
function rangeBar(m) {
  if (m.roi_min == null || m.roi_max == null) return '';
  const lim = 40;
  const pos = (v) => ((Math.max(-lim, Math.min(lim, v)) + lim) / (2 * lim)) * 100;
  return `<div class="lab-range" role="img" aria-label="ROI tra ${sgn(m.roi_min)}% e ${sgn(m.roi_max)}% (90%)">
    <span class="zero" style="left:50%"></span>
    <span class="band ${m.roi_min > 0 ? 'pos' : m.roi_max < 0 ? 'neg' : ''}" style="left:${pos(m.roi_min)}%;width:${Math.max(1, pos(m.roi_max) - pos(m.roi_min))}%"></span>
    <span class="dot" style="left:${pos(m.roi)}%"></span></div>`;
}

function spark(series) {
  if (!series || series.length < 2) return '';
  const min = Math.min(...series), max = Math.max(...series), span = max - min || 1;
  const w = 120, h = 32;
  const y = (v) => h - 2 - ((v - min) / span) * (h - 4);
  const base = series[0];
  const up = series[series.length - 1] >= base;
  return `<svg class="lab-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <line x1="0" x2="${w}" y1="${y(base)}" y2="${y(base)}" stroke="var(--grid)" stroke-dasharray="2 3"/>
    <polyline fill="none" stroke="${up ? 'var(--pos)' : 'var(--neg)'}" stroke-width="1.6" vector-effect="non-scaling-stroke" points="${series.map((v, i) => `${((i / (series.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/></svg>`;
}

export function renderLega(lab) {
  const { esc } = deps;
  const lg = lab.lega || { strategie: [] };
  const par = lg.parametri || {};
  const seg = `<div class="seg" role="group" aria-label="Metodo di puntata">${METODI.map(([k, l]) => `<button class="${ui.metodo === k ? 'on' : ''}" aria-pressed="${ui.metodo === k}" data-action="lab-metodo" data-m="${k}">${l}</button>`).join('')}</div>`;
  const rows = lg.strategie.map((s, i) => {
    const m = s.metodi[ui.metodo] || {};
    const flat = s.metodi.flat || {};
    const tags = [!flat.affidabile ? '<span class="lab-tag">poche partite</span>' : '', s.stimata ? '<span class="lab-tag" title="volley senza quote: quota stimata 1/(p+margine)">quote stimate</span>' : ''].join('');
    const fw = m.avanti?.chiuse ? `<span>dal ${esc((lg.dal || '').split('-').reverse().join('/'))}: ${m.avanti.chiuse} chiuse, ROI <b class="${cls(m.avanti.roi)}">${sgn(m.avanti.roi)}%</b></span>` : '';
    return `<article class="lab-league${!flat.affidabile ? ' thin' : ''}">
      <div class="lab-rank">${i + 1}</div>
      <div class="lab-main">
        <div class="lab-title">${esc(s.titolo)} ${tags}</div>
        <div class="lab-meta">${esc(s.descrizione)}</div>
        <div class="lab-nums">
          <span>${m.chiuse ?? 0} chiuse · centrate ${m.centrate == null ? '–' : `${nf(m.centrate, 0)}%`}</span>
          <span>profitto <b class="${cls(m.profitto)}">${sgn(m.profitto, 2)}</b></span>
          <span>max calo ${nf(m.max_drawdown, 0)}%</span>
          ${m.clv != null ? `<span>CLV ${sgn(m.clv)}%</span>` : ''}
          ${fw}
        </div>
        ${rangeBar(m)}
      </div>
      <div class="lab-side">
        <div class="lab-roi ${cls(m.roi)}">${m.roi == null ? '–' : `${sgn(m.roi)}%`}</div>
        <div class="hint">ROI</div>
        ${spark(m.serie)}
        <div class="hint">${m.bankroll != null ? `bankroll ${nf(m.bankroll, 0)}` : ''}</div>
      </div></article>`;
  }).join('');
  return `<div class="spread lab-head">${seg}<span class="hint">bankroll virtuale ${nf(par.bankroll, 0)} · unità ${nf(par.unita, 0)} · budget ${nf(par.budget, 0)}</span></div>
    <div class="hint">Le stesse giocate, con tre modi di puntare. La barra è il ROI con l'intervallo al 90%: finché attraversa lo zero, la strategia non si distingue dal caso. In alto quelle con almeno 30 partite chiuse, di cui almeno 5 in utile e 5 in perdita.</div>
    <div class="lab-list">${rows || '<div class="card hint">Nessuna strategia con giocate chiuse.</div>'}</div>
    <div class="hint">Flat = sempre 1 unità · Fasce = il metodo del piano · ¼ Kelly = un quarto di Kelly sulla probabilità calibrata, al massimo il 5% del bankroll (0 quando la quota non ha valore).</div>`;
}

// ---------- Calibrazione ----------
function reliability(g) {
  const W = 260, H = 200, pad = 28;
  const x = (v) => pad + ((v - 40) / 60) * (W - pad - 8);
  const y = (v) => H - pad - ((v - 40) / 60) * (H - pad - 8);
  const clamp = (v) => Math.max(40, Math.min(100, v));
  const pts = g.fasce.filter((f) => f.prevista >= 40);
  const maxN = Math.max(1, ...pts.map((f) => f.n));
  return `<svg class="lab-rel" viewBox="0 0 ${W} ${H}" role="img" aria-label="Probabilità prevista contro centrate per fascia">
    ${[40, 60, 80, 100].map((v) => `<line x1="${x(40)}" x2="${x(100)}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${pad - 4}" y="${y(v) + 3}" text-anchor="end">${v}</text><text x="${x(v)}" y="${H - pad + 14}" text-anchor="middle">${v}</text>`).join('')}
    <line x1="${x(40)}" y1="${y(40)}" x2="${x(100)}" y2="${y(100)}" stroke="var(--muted)" stroke-dasharray="3 3"/>
    ${pts.map((f) => `<line x1="${x(clamp(f.prevista))}" x2="${x(clamp(f.prevista))}" y1="${y(clamp(f.min))}" y2="${y(clamp(f.max))}" class="whisk ${GIUDIZIO[f.giudizio]}"/>
      <circle cx="${x(clamp(f.prevista))}" cy="${y(clamp(f.osservata))}" r="${3 + 5 * Math.sqrt(f.n / maxN)}" class="pt ${GIUDIZIO[f.giudizio]}"><title>${f.da}-${f.a}%: ${f.vinte}/${f.n} centrate (${nf(f.osservata, 0)}%) su ${nf(f.prevista, 0)}% previste</title></circle>`).join('')}
    <text x="${x(70)}" y="${H - 2}" text-anchor="middle" class="ax">prevista %</text>
  </svg>`;
}

function sogliaRow(s) {
  const { esc } = deps;
  const k = `${s.sezione}.${s.chiave}`;
  const draft = k in ui.bozza;
  const val = draft ? ui.bozza[k] : String(s.valore).replace('.', ',');
  const fmtV = (v) => `${nf(v, s.passo < 1 ? 2 : 0)}${s.unita === '%' ? '%' : s.unita === 'punti' ? ' pt' : ''}`;
  const prop = s.proposta != null && Math.abs(s.proposta - s.valore) > 1e-9
    ? `<button class="lab-prop" data-action="lab-usa" data-k="${esc(k)}" data-v="${s.proposta}">Proposta ${fmtV(s.proposta)} · usa</button>` : '';
  return `<div class="lab-soglia${draft ? ' draft' : ''}">
    <div class="lab-main"><div class="lab-title">${esc(s.etichetta)}</div>
      <div class="lab-meta mono">[${esc(s.sezione)}] ${esc(s.chiave)} · ora ${fmtV(s.valore)}${Math.abs(s.valore - s.default) > 1e-9 ? ` · predefinito ${fmtV(s.default)}` : ''}</div>
      ${s.motivo ? `<div class="lab-note">${esc(s.motivo)}</div>` : ''}${prop}</div>
    <label class="lab-val"><span class="sr-only">${esc(s.etichetta)}</span><input data-soglia="${esc(k)}" inputmode="decimal" value="${esc(val)}" aria-describedby="lim-${esc(s.chiave)}"><small id="lim-${esc(s.chiave)}">${nf(s.min, s.passo < 1 ? 2 : 0)}–${nf(s.max, s.passo < 1 ? 2 : 0)}</small></label>
  </div>`;
}

export function renderCal(lab) {
  const { esc } = deps;
  const cb = lab.calibrazione || { gruppi: [], soglie: [] };
  const gruppi = cb.gruppi.map((g) => {
    const open = ui.gruppo === g.id;
    const scarto = g.osservata != null && g.prevista != null ? g.osservata - g.prevista : null;
    return `<article class="lab-group${open ? ' open' : ''}">
      <button class="lab-group-h" data-action="lab-gruppo" data-g="${esc(g.id)}" aria-expanded="${open}">
        <span class="lab-title">${esc(g.titolo)}</span>
        <span class="lab-chip ${GIUDIZIO[g.giudizio]}">${esc(g.giudizio)}</span>
        <span class="lab-nums"><span>${g.n} chiuse</span><span>previste ${nf(g.prevista, 0)}%</span><span>centrate <b>${nf(g.osservata, 0)}%</b></span>${scarto != null ? `<span class="${scarto < -2 ? 'neg' : scarto > 2 ? 'pos' : ''}">${sgn(scarto)} pt</span>` : ''}</span>
      </button>
      ${open ? `<div class="lab-group-b">${reliability(g)}
        <table class="lab-bins"><thead><tr><th>Fascia</th><th>Giocate</th><th>Previste</th><th>Centrate</th><th>Al 90%</th><th></th></tr></thead><tbody>
        ${g.fasce.map((f) => `<tr><td>${f.da}–${f.a}%</td><td>${f.vinte}/${f.n}</td><td>${nf(f.prevista, 0)}%</td><td><b>${nf(f.osservata, 0)}%</b></td><td>${nf(f.min, 0)}–${nf(f.max, 0)}%</td><td class="${GIUDIZIO[f.giudizio]}">${esc(f.giudizio)}</td></tr>`).join('')}</tbody></table>
        <div class="hint">Brier ${nf(g.brier, 3)} (chi dice sempre ${nf(g.osservata, 0)}%: ${nf(g.brier_base, 3)}; più basso è meglio)${g.roi != null ? ` · ROI a quota reale ${sgn(g.roi)}% su ${g.roi_n}` : ''}${g.aperte ? ` · ${g.aperte} ancora aperte` : ''}</div></div>` : ''}
    </article>`;
  }).join('');
  const nDraft = Object.keys(ui.bozza).length;
  const reqs = richieste().slice().reverse();
  const stato = { in_attesa: ['in attesa della VM', 'ev'], pronta: ['applicata', 'pos'], errore: ['rifiutata', 'neg'] };
  const reqHtml = reqs.length ? `<ul class="lab-reqs">${reqs.slice(0, 5).map((r) => `<li><span class="mono">${esc(r.creata.slice(5, 16).replace('T', ' '))}</span><span>${r.modifiche.map((m) => `${esc(m.chiave)} → ${nf(m.valore, m.valore % 1 ? 2 : 0)}`).join(', ')}</span><span class="${stato[r.stato]?.[1] || ''}">${stato[r.stato]?.[0] || esc(r.stato)}${r.stato === 'errore' && r.risposta ? `: ${esc(r.risposta)}` : ''}</span></li>`).join('')}</ul>` : '';
  const log = (cb.modifiche || []).length ? `<details class="hint"><summary>Registro delle modifiche sulla VM</summary><ul class="lab-reqs">${cb.modifiche.map((m) => `<li><span class="mono">${esc(String(m.ora).slice(5).replace('T', ' '))}</span><span>${esc(m.chiave)} ${nf(m.da, m.da % 1 ? 2 : 0)} → ${nf(m.a, m.a % 1 ? 2 : 0)}</span><span class="muted">${esc(m.origine || '')}</span></li>`).join('')}</ul></details>` : '';
  return `<div class="hint">Per ogni gruppo di pronostici: quante ne prevede il modello e quante ne centra davvero. Ottimista = centra meno del previsto (anche contando il caso), prudente = di più. Tocca un gruppo per il grafico.</div>
    <div class="lab-list">${gruppi || '<div class="card hint">Ancora nessun pronostico chiuso.</div>'}</div>
    <section class="card stack lab-soglie">
      <div class="spread"><h3>Soglie sulla VM</h3></div>
      <div class="hint">Cambiano il <span class="mono">config.ini</span> della VM: valgono dal giro successivo di ogni programma. Prima di scrivere, la VM salva una copia del file.</div>
      ${cb.soglie.map(sogliaRow).join('')}
      <div class="row lab-commit${nDraft ? ' on' : ''}">
        ${nDraft ? `<span class="hint">${nDraft} modific${nDraft === 1 ? 'a' : 'he'} da inviare</span>` : ''}
        <button class="btn primary" data-action="lab-invia" ${!nDraft || ui.invio ? 'disabled' : ''}>${ui.invio ? 'Invio…' : 'Invia alla VM'}</button>
        ${nDraft ? '<button class="btn ghost" data-action="lab-annulla">Annulla</button>' : ''}
      </div>
      ${reqHtml}${log}
    </section>`;
}
