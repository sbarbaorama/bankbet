// I loghi delle squadre: dal nome della squadra al posto nel foglio dei loghi. Le immagini stanno solo nel repository
// privato dei dati (loghi.json, creato da pronos_code/strumenti/loghi.py): questo codice è pubblico e i loghi sono dei club.
// Chi non ha il logo ha una maglia neutra; un evento che non è una partita («Multipla 30/12») ha il pallone del suo sport.

export const FILE_LOGHI = 'loghi.json';
const VUOTE = { colonne: 1, calcio: {}, basket: {}, volley: {} };
let LOGHI = VUOTE;
let foglio = '';

const semplice = (t) => String(t ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ı/g, 'i').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/\s+/g, ' ');
// «🇮🇹 Serie A (IT)» → «serie a»
const lega = (t) => semplice(String(t ?? '')
  .replace(/^[\p{Extended_Pictographic}\p{Regional_Indicator}\u{E0020}-\u{E007F}\uFE0F\s]+/u, '')
  .replace(/\s*\((?:[A-Z]{2,3}-)?[A-Z]{2,5}\)\s*$/, ''));
// «Trento Women» usa il logo di «Trento» se il suo non c'è.
const senzaSesso = (t) => t.replace(/ (women|w|f|\(f\)|\(w\)|femminile|men|m)$/, '');

// 'calcio', 'basket', 'volley', 'pingpong' (senza loghi, ha la racchetta) oppure '' (tennis, misto, sconosciuto).
export const codice = (sport) => ({ calcio: 'calcio', basket: 'basket', volley: 'volley', pallavolo: 'volley', 'ping pong': 'pingpong', 'ping-pong': 'pingpong', pingpong: 'pingpong', tennistavolo: 'pingpong', 'tennis tavolo': 'pingpong' })[semplice(sport)] || '';

// Mette in uso il documento { aggiornate, colonne, calcio, basket, volley, foglio }: il foglio è un webp in base64 con tutti i loghi.
export function imposta(doc, radice = globalThis.document?.documentElement) {
  if (foglio) URL.revokeObjectURL(foglio);
  foglio = '';
  LOGHI = doc?.foglio ? { ...VUOTE, ...doc, foglio: '' } : VUOTE;
  if (!doc?.foglio) { radice?.style.removeProperty('--foglio'); return; }
  foglio = URL.createObjectURL(new Blob([Uint8Array.from(atob(doc.foglio), (c) => c.charCodeAt(0))], { type: 'image/webp' }));
  radice?.style.setProperty('--foglio', `url("${foglio}")`);
  radice?.style.setProperty('--colonne', LOGHI.colonne);
}

// Il numero del logo di una squadra, o null: prima quello del suo campionato (lo stesso nome può esserci in due paesi).
export function numero(sport, squadra, comp = '', dati = LOGHI) {
  const d = dati[codice(sport)] || {}, k = semplice(squadra);
  return d[`${k}|${lega(comp)}`] ?? d[k] ?? d[senzaSesso(k)] ?? null;
}

// Le due squadre di «Casa - Ospite», o null se l'evento non è una partita.
export function squadre(evento) {
  const [casa, ...osp] = String(evento ?? '').split(/\s+(?:[-–—]|vs\.?)\s+/i).map((x) => x.trim());
  return casa && osp.length ? [casa, osp.join(' - ')] : null;
}

// ---------- HTML ----------
// Maniche corte per calcio e pallavolo, canotta per il basket, racchetta per il ping pong.
const SAGOMA = {
  calcio: 'M8.2 3 3 5.8l1.8 5.4L7 10.4V21h10V10.4l2.2.8L21 5.8 15.8 3c-1.4 1.9-6.2 1.9-7.6 0Z',
  basket: 'M7.2 3c.3 3.8-.5 5.8-2.2 7.8V21h14V10.8C17.3 8.8 16.5 6.8 16.8 3h-2.6c0 4.4-4.4 4.4-4.4 0Z',
  pingpong: 'M15.6 3.6a6.6 6.6 0 0 1 2.2 9.9c-1.6 1.9-3.6 2.4-5.4 2.2L7.6 20.6a1.7 1.7 0 0 1-2.5-2.4l4.6-5C9 11 9 8.5 10.4 6.3a6.6 6.6 0 0 1 5.2-2.7Z',
};
const segno = (n) => `<i class="logo vero" style="--x:${n % LOGHI.colonne};--y:${Math.floor(n / LOGHI.colonne)}" aria-hidden="true"></i>`;

// altro = un secondo nome della stessa squadra (ESPN e Betwin scrivono i nomi in modo diverso).
export function logo(sport, squadra, comp, altro = '') {
  const n = numero(sport, squadra, comp) ?? (altro ? numero(sport, altro, comp) : null);
  return n === null ? `<svg class="logo" viewBox="2 2 20 20" aria-hidden="true"><path d="${SAGOMA[codice(sport)] || SAGOMA.calcio}"/></svg>` : segno(n);
}

const TONDO = '<svg class="pallone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6z"/><path d="M14 5.5v2.2M14 11v2.2M14 16.5v2"/></svg>';
export const pallone = (sport) => (codice(sport) ? `<img class="pallone" src="img/pallone-${codice(sport)}.webp" alt="" width="28" height="28">` : TONDO);

// I loghi di un elenco di partite [{ sport, evento, comp }] in una riga: al massimo due partite (quattro loghi).
// Se di nessuna squadra c'è il logo basta il pallone dello sport: due maglie uguali non dicono niente.
export function gruppo(partite, sport = partite[0]?.sport) {
  const con = partite.map((p) => ({ ...p, due: squadre(p.evento) }))
    .filter((p) => p.due && p.due.some((s) => numero(p.sport, s, p.comp) !== null)).slice(0, 2);
  if (!con.length) return `<span class="loghi solo">${pallone(sport)}</span>`;
  return `<span class="loghi${con.length > 1 ? ' quattro' : ''}">${con.map((p) => p.due.map((s) => logo(p.sport, s, p.comp)).join('')).join('')}</span>`;
}
