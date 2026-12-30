// Scheda Live: le partite delle scommesse in corso, con punteggio, minuto e come sta andando ogni pronostico (js/diretta.js).
// Legge soltanto: gli esiti li chiudono la VM (ogni ora) o l'utente. Si aggiorna ogni 20 secondi con la scheda aperta.
// Lo stesso file sta in pronos_code/js/bankbet/: tutto quello che cambia fra le due app arriva da init().
import * as D from './diretta.js';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
const OGNI = 20000, LENTO = 120000, VM_OGNI = 60000;
let deps = null;                 // { esc, money, fmtOdds, getBets, orario, sport, rerender, isActive, statuses, contoSeg, leggiFile, chiusura }
let timer = null, corre = false;
const fonti = new Map();         // chiave -> { partite, letto, errore }
const vm = { 'live.json': { doc: null, letto: 0 }, 'live_volley.json': { doc: null, letto: 0 } };
let ultimo = 0, visti = new Map(), nuovi = new Map();
export const ui = { vista: 'partite' };

export function init(d) { deps = d; }

const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

// ESPN raggruppa le partite per giorno americano: quelle fra mezzanotte e le 6 in Italia stanno nel giorno prima.
function daLeggere(bets, adesso) {
  const ieri = new Date(adesso.getFullYear(), adesso.getMonth(), adesso.getDate() - 1), out = [];
  const sport = (re) => bets.some((b) => re.test(b.sport || 'Calcio'));
  for (const [nome, percorso, serve] of [['Calcio', 'soccer/all', sport(/calcio|misto/i)], ['Basket', 'basketball/nba', sport(/basket|misto/i)]]) {
    if (!serve) continue;
    out.push({ sport: nome, percorso, giorno: ymd(adesso), ogni: 0 });
    out.push({ sport: nome, percorso, giorno: ymd(ieri), ogni: adesso.getHours() < 9 ? 0 : 600000 });
  }
  return out;
}

async function leggiEspn({ sport, percorso, giorno, ogni }) {
  const k = `${percorso}|${giorno}`, prima = fonti.get(k);
  if (prima && !prima.errore && ogni && Date.now() - prima.letto < ogni) return;
  try {
    const res = await fetch(`${ESPN}${percorso}/scoreboard?limit=500&dates=${giorno}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(res.status);
    fonti.set(k, { partite: D.daEspn(await res.json(), sport), letto: Date.now(), errore: false });
  } catch { fonti.set(k, { partite: prima?.partite || [], letto: prima?.letto || 0, errore: true }); }
}

// I file della VM si rileggono una volta al minuto; leggiFile torna undefined se non si puo' leggere.
async function leggiVm(nome) {
  const f = vm[nome];
  if (Date.now() - f.letto < VM_OGNI - 5000) return;
  try {
    const doc = await deps.leggiFile(nome);
    if (doc !== undefined) vm[nome] = { doc, letto: Date.now() };
  } catch { /* al prossimo giro: restano i dati di prima */ }
}

const partite = () => {
  const m = new Map();
  for (const f of fonti.values()) for (const p of f.partite) m.set(p.id, p);
  return [...m.values()];
};

// Tutte le scommesse da mostrare. Prima ESPN; per le partite che non ha, i risultati della VM.
export function calcola(bets = deps.getBets(), adesso = new Date()) {
  const espn = partite(), dallaVm = [...D.daVm(vm['live.json'].doc, adesso.getTime()), ...D.daVolley(vm['live_volley.json'].doc, adesso.getTime())];
  return D.daSeguire(bets, adesso).map(({ b, domani }) => ({ v: D.valuta(b, espn, dallaVm, deps.orario, deps.sport), domani }))
    .filter(({ v, domani }) => !domani || v.gambe.some((g) => g.partita)).map(({ v }) => v);
}

export async function aggiorna() {
  if (corre) return;
  corre = true;
  try {
    const adesso = new Date(), bets = D.daSeguire(deps.getBets(), adesso).map(({ b }) => b);
    if (bets.length) await Promise.all([...daLeggere(bets, adesso).map(leggiEspn), leggiVm('live.json'), bets.some((b) => /volo|volley|misto/i.test(b.sport || '')) && leggiVm('live_volley.json')]);
    ultimo = Date.now();
    segnaNovita();
  } finally { corre = false; }
  if (deps.isActive()) deps.rerender();
}

// I gol dall'ultima lettura: la riga resta evidenziata per un minuto.
function segnaNovita() {
  const ora = Date.now(), prossimi = new Map();
  for (const v of calcola()) for (const { partita: p } of v.gambe) {
    if (!p?.punti || p.sport !== 'Calcio') continue;
    const s = p.punti.join('-');
    if (visti.has(p.id) && visti.get(p.id) !== s && p.fase === 'gioco') nuovi.set(p.id, ora);
    prossimi.set(p.id, s);
  }
  visti = prossimi;
  for (const [k, t] of nuovi) if (ora - t > 60000) nuovi.delete(k);
}

// Si legge spesso solo se c'e' una partita in gioco o che inizia entro 10 minuti.
const vivo = () => calcola().some((v) => v.gambe.some(({ partita: p }) => p && (p.fase === 'gioco' || (p.fase === 'pre' && p.inizio - Date.now() < 600000))));
function giro() {
  if (document.visibilityState === 'visible' && (Date.now() - ultimo > LENTO || vivo())) aggiorna();
}
export function onShow() {
  if (timer) return;
  timer = setInterval(giro, OGNI);
  if (Date.now() - ultimo > 5000) aggiorna();
}
export function onHide() { clearInterval(timer); timer = null; }
document.addEventListener('visibilitychange', () => { if (timer && document.visibilityState === 'visible') aggiorna(); });

// ---------- disegno ----------
const PICK = { won: ['✓', 'presa'], lost: ['✕', 'persa'], void: ['↺', 'rimborsata'], si: ['●', 'per ora sì'], no: ['●', 'per ora no'], pari: ['●', 'per ora rimborso'], bilico: ['●', 'in equilibrio'], attesa: ['○', 'da giocare'], stop: ['!', 'ferma'], ignoto: ['?', 'da controllare'] };
const BET = { won: ['won', 'Vinta'], lost: ['lost', 'Persa'], void: ['void', 'Rimborsata'], si: ['si', 'Per ora vinta'], no: ['no', 'Per ora persa'], corso: ['pending', 'In gioco'], attesa: ['void', 'Da giocare'] };
const ora = (ms) => new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const quando = (ms) => {
  if (!Number.isFinite(ms)) return '–';
  const d = new Date(ms), o = new Date();
  return d.toDateString() === o.toDateString() ? ora(ms) : `${d.toLocaleDateString('it-IT', { weekday: 'short' })} ${ora(ms)}`;
};

function nomePick(pick) {
  const m = String(pick.market || ''), s = String(pick.selection || '') || m;
  if (/^corner$/i.test(m) && !/corner/i.test(s)) return `${s} corner`;
  if (/^primo tempo$/i.test(m) && !/1t$/i.test(s)) return `${s} 1° tempo`;
  return /^(1|x|2)$/i.test(s) ? `Segno ${s.toUpperCase()}` : s;
}

function rigaPick({ pick, live, bets, prova }) {
  const { esc, fmtOdds } = deps, [segno, testo] = PICK[live.stato] || PICK.ignoto;
  return `<li class="lv-pick ${live.stato}"><span class="segno" aria-hidden="true">${segno}</span><span class="nome">${esc(nomePick(pick))}${+pick.odds > 1 ? ` <i>${fmtOdds(pick.odds)}</i>` : ''}${bets?.size > 1 ? ` <small>in ${bets.size} schedine</small>` : ''}${prova ? ' <small>di prova</small>' : ''}</span><span class="come">${testo}${live.serve ? `<small>${esc(live.serve)}</small>` : ''}</span></li>`;
}

function cartaPartita(e) {
  const { esc } = deps, p = e.partita, gioco = p?.fase === 'gioco', nomi = p ? [p.casa, p.osp] : D.squadre(e.evento) || [e.evento, ''];
  const stato = !p ? quando(e.inizio) : p.fase === 'pre' ? quando(p.inizio) : p.momento;
  const punti = p?.finale || p?.punti;
  const eventi = (lato) => (p?.eventi || []).filter((x) => x.lato === lato).map((x) => `${x.rosso ? '<i class="rosso" title="Espulsione"></i>' : ''}${esc([x.nome, x.min].filter(Boolean).join(' '))}${x.nota ? ` (${x.nota})` : ''}`).join(', ');
  const [ec, eo] = [eventi(0), eventi(1)];
  // pallavolo: i punti di ogni set accanto ai set vinti, l'ultimo e' quello che si gioca
  const parziali = (lato) => (p?.parziali?.length ? `<i class="lv-par">${p.parziali.map((x, k) => `<span class="${gioco && k === p.parziali.length - 1 ? 'ora' : x[lato] > x[1 - lato] ? 'su' : ''}">${x[lato]}</span>`).join('')}</i>` : '');
  const note = [
    p?.corner != null && p.fase !== 'pre' ? `${p.corner} corner` : '',
    p?.finale && p.novanta ? `al 90': ${p.punti.join('-')}` : '',
    p && !p.novanta ? 'andata ai supplementari: controlla il risultato al 90\'' : '',
    p?.fonte === 'vm' && gioco ? (p.vecchia ? `ultimo dato delle ${p.letta}` : `dalla VM, letto alle ${p.letta}`) : '',
    p ? '' : /pallavolo|volley/i.test(e.sport || '') ? (e.inizio < Date.now() ? 'la VM non ha ancora letto i punti' : 'i punti arrivano dalla VM quando la partita inizia') : !Number.isFinite(e.inizio) ? 'partita non trovata: controlla i nomi delle squadre' : e.inizio < Date.now() ? 'diretta non trovata: l\'esito arriva dalla VM' : '',
  ].filter(Boolean);
  return `<article class="lv-match ${gioco ? 'gioco' : ''} ${nuovi.has(p?.id) ? 'gol' : ''}">
    <div class="lv-stato"><b>${esc(stato || '–')}</b>${nuovi.has(p?.id) ? '<span class="lv-gol">GOL</span>' : ''}</div>
    <div class="lv-squadre">
      <div><span>${esc(nomi[0])}</span>${parziali(0)}<b>${punti ? punti[0] : ''}</b></div>${ec ? `<small>${ec}</small>` : ''}
      <div><span>${esc(nomi[1])}</span>${parziali(1)}<b>${punti ? punti[1] : ''}</b></div>${eo ? `<small>${eo}</small>` : ''}
      ${note.length ? `<p>${esc(note.join(' · '))}</p>` : ''}
    </div>
    <ul class="lv-picks">${e.picks.map(rigaPick).join('')}</ul>
  </article>`;
}

function cartaBet(v) {
  const { esc, money } = deps, b = v.bet, [classe, testo] = BET[v.stato] || ['pending', deps.statuses[v.stato] || 'In corso'];
  const multipla = b.sistema || b.legs?.length;
  const righe = v.gambe.map((g) => {
    const p = g.partita, corso = p?.fase === 'gioco' && p.parziali?.at(-1), punti = p?.punti ? ` <b>${p.punti.join('-')}${corso ? ` (${corso.join('-')})` : ''}</b>` : '';
    return `<li><span class="lv-ev">${esc(g.evento)}${punti}${p?.fase === 'gioco' ? ` <em>${esc(p.momento)}</em>` : ''}</span><span class="lv-seg">${g.picks.map(({ pick, live }) => `<span class="${live.stato}" title="${PICK[live.stato]?.[1] || ''}"><span aria-hidden="true">${PICK[live.stato]?.[0] || '○'}</span> ${esc(nomePick(pick))}</span>`).join('')}</span></li>`;
  }).join('');
  const soldi = v.incasso != null && ['si', 'no'].includes(v.stato) ? `Se finisse adesso <b>${money(v.incasso)}</b>` : v.stato === 'won' && v.incasso != null ? `Incasso <b>${money(v.incasso)}</b>` : '';
  return `<article class="lv-bet" data-action="edit-bet" data-id="${esc(b.id)}">
    <header><span class="t">${esc(multipla ? b.event || 'Multipla' : b.bookmaker || 'Singola')}</span><span class="chip ${classe}">${testo}</span></header>
    <ul>${righe}</ul>
    <footer><span>Puntata <b>${money(b.stake)}</b></span>${soldi ? `<span>${soldi}</span>` : ''}</footer>
  </article>`;
}

export function render(view) {
  const lista = calcola(), { money } = deps;
  // le schedine di prova (bet.prova, i piani di Pronos) si seguono ma non contano nei soldi
  const vere = lista.filter((v) => !v.bet.prova), prove = lista.filter((v) => v.bet.prova);
  const attive = vere.filter((v) => !v.bet.status || v.bet.status === 'pending'), eventi = D.perPartita(lista);
  const inGioco = eventi.filter((e) => e.partita?.fase === 'gioco').length;
  const puntata = attive.reduce((a, v) => a + (v.bet.freebet ? 0 : +v.bet.stake || 0), 0);
  const chiare = attive.filter((v) => v.incasso != null), seFinisse = chiare.reduce((a, v) => a + v.incasso, 0);
  const errore = [...fonti.values()].some((f) => f.errore);
  const quandoLetto = ultimo ? `Aggiornato alle ${new Date(ultimo).toLocaleTimeString('it-IT')}` : 'Sto leggendo i risultati…';
  const gruppo = (titolo, l, fn) => (l.length ? `<section class="stack" style="gap:8px"><div class="sec-head"><h3>${titolo} · ${l.length}</h3></div>${l.map(fn).join('')}</section>` : '');
  const ordine = { no: 0, si: 1, corso: 2, attesa: 3 };
  const aperte = attive.filter((v) => !['won', 'lost', 'void'].includes(v.stato)).sort((a, b) => ordine[a.stato] - ordine[b.stato]);
  const decise = vere.filter((v) => !aperte.includes(v));
  view.innerHTML = `<div class="stack lv">
    <div class="spread"><h1>Le tue partite in diretta</h1><span class="hint" role="status">${errore ? 'Risultati non raggiungibili, riprovo' : quandoLetto} <button type="button" class="btn small" data-action="live-aggiorna">Aggiorna</button></span></div>
    ${deps.contoSeg()}
    ${lista.length ? `<div class="kpis lv-kpi">
      <div class="kpi"><div class="label">In gioco ora</div><div class="value">${inGioco} <small>${inGioco === 1 ? 'partita' : 'partite'} su ${eventi.length}</small></div></div>
      <div class="kpi"><div class="label">Puntato</div><div class="value">${money(puntata)}</div></div>
      <div class="kpi"><div class="label">Se finisse adesso</div><div class="value">${chiare.length ? money(seFinisse) : '–'}</div><div class="sub">${chiare.length === attive.length ? 'incasso di tutte le schedine' : `incasso di ${chiare.length} ${chiare.length === 1 ? 'schedina' : 'schedine'} su ${attive.length}, le altre aspettano partite`}</div></div>
    </div>
    <div class="seg lv-vista" role="group" aria-label="Cosa mostrare">${[['partite', 'Partite'], ['schedine', 'Schedine']].map(([k, l]) => `<button type="button" class="${ui.vista === k ? 'on' : ''}" data-action="live-vista" data-vista="${k}" aria-pressed="${ui.vista === k}">${l}</button>`).join('')}</div>
    <div class="lv-cols" data-vista="${ui.vista}">
      <div class="lv-partite stack">${gruppo('In gioco', eventi.filter((e) => e.peso === 0), cartaPartita)}${gruppo('Da giocare', eventi.filter((e) => e.peso === 1), cartaPartita)}${gruppo('Rinviate o sospese', eventi.filter((e) => e.peso === 2), cartaPartita)}${gruppo('Finite', eventi.filter((e) => e.peso === 3), cartaPartita)}</div>
      <div class="lv-schedine stack">${gruppo('Schedine aperte', aperte, cartaBet)}${gruppo('Schedine decise', decise, cartaBet)}${gruppo('Di prova, senza soldi veri', prove, cartaBet)}</div>
    </div>
    <p class="hint">${deps.chiusura}</p>`
    : '<div class="empty">Nessuna scommessa in corso per oggi. Quando ne registri una, qui trovi la partita con il punteggio e come sta andando il tuo pronostico.</div>'}
  </div>`;
}
