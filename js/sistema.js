// Scommessa a sistema (doppie integrali): piu' pronostici per ogni partita e una colonna per ogni combinazione, tutte con la
// stessa puntata. Funzioni pure, usate da calc.js e app.js.
//
// Nella scommessa: bet.sistema = { colonna: euro a colonna, partite: [{ event, quando, score, esiti: [{ market, selection, odds, stimata, status }] }] }.
// Con bet.sistema.taglia = 2 (o 3...) ogni colonna prende solo 2 (3...) delle partite: 4 pareggi a coppie = 6 colonne. Senza taglia le prende tutte.
// "legs" resta vuoto: la VM (betting_max, core/esiti.py) lo legge come una multipla e chiuderebbe tutto al primo pronostico perso.

const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(',', '.').replace(/\s+/g, ' ').trim();
const righe = (text) => String(text).split('/').map((x) => x.trim()).filter(Boolean);
const RISULTATI = /^(\d+-\d+|altro)( ?\/ ?(\d+-\d+|altro))*$/;

// Quante partite entrano in ogni colonna.
export const taglia = (s) => { const n = s?.partite?.length || 0, t = Math.trunc(+s?.taglia || 0); return t >= 1 && t < n ? t : n; };
// Somma, su tutti i gruppi di k partite, del prodotto dei loro valori. Con k = tutte e' il prodotto semplice.
function somma(valori, k) {
  const t = [1, ...Array(k).fill(0)];
  for (const v of valori) for (let i = k; i > 0; i--) t[i] += t[i - 1] * v;
  return t[k];
}
export const colonne = (s) => (s?.partite?.length ? somma(s.partite.map((p) => p.esiti.length), taglia(s)) : 0);
export const spesa = (s) => Math.round(colonne(s) * (+s?.colonna || 0) * 100) / 100;

// "2-1" -> [2, 1]; null se non e' un risultato intero.
export function punteggio(text) {
  const m = /^\s*(\d{1,2})\s*[-–:]\s*(\d{1,2})\s*$/.exec(String(text ?? ''));
  return m ? [+m[1], +m[2]] : null;
}

// Il pronostico esce con il risultato i-j e c corner? null se non si puo' dire (corner sconosciuti, mercato scritto a parole sue).
export function esce(e, event, i, j, c = null) {
  const s = norm(e.selection), m = norm(e.market);
  const linea = /^(over|under|o|u) ?(\d+(?:\.\d+)?)( corner)?$/.exec(s);
  if (linea) {
    const angoli = !!linea[3] || m === 'corner';
    if (!angoli && m && !/^(over\/under|gol|goal|over|under|sistema)$/.test(m)) return null; // cartellini, primo tempo e simili
    const tot = angoli ? c : i + j;
    return tot === null ? null : linea[1][0] === 'o' ? tot > +linea[2] : tot < +linea[2];
  }
  if (m && !/^(1x2|esito|doppia chance|goal\/no goal|gol|goal|multigol|multi ?esiti.*|risultato esatto.*|sistema)$/.test(m)) return null;
  const mg = /^multigol (\d+)-(\d+)$/.exec(s) || (m === 'multigol' && /^(\d+)-(\d+)$/.exec(s));
  if (mg) return i + j >= +mg[1] && i + j <= +mg[2];
  if (RISULTATI.test(s)) return righe(s).some((x) => (x === 'altro' ? Math.max(i, j) >= 5 : x === `${i}-${j}`));
  const [casa, ospite] = String(event ?? '').split(/\s+[-–]\s+/).map(norm);
  const segno = s === 'pareggio' ? 'x' : s && s === casa ? '1' : s && s === ospite ? '2' : s;
  const r = { 1: i > j, x: i === j, 2: i < j, '1x': i >= j, x1: i >= j, x2: i <= j, '2x': i <= j, 12: i !== j, goal: i > 0 && j > 0, gg: i > 0 && j > 0, 'no goal': !(i && j), ng: !(i && j) };
  return Object.hasOwn(r, segno) ? r[segno] : null;
}

// Gli esiti che il risultato decide da solo; gli altri (corner, mercati non riconosciuti) restano come sono.
// Cancellando il risultato tornano in corso.
export function daRisultato(partita, score) {
  const r = punteggio(score), vuoto = !String(score ?? '').trim();
  if (!r && !vuoto) return partita.esiti;
  return partita.esiti.map((e) => {
    const v = esce(e, partita.event, r?.[0] ?? 0, r?.[1] ?? 0);
    return v === null ? e : { ...e, status: vuoto ? 'pending' : v ? 'won' : 'lost' };
  });
}

// Quanto rende una partita per ogni euro a colonna: la somma delle quote uscite; un rimborso vale quota 1.
const resa = (p) => p.esiti.reduce((a, e) => a + (e.status === 'won' ? +e.odds || 0 : e.status === 'void' ? 1 : 0), 0);
const uscite = (p) => p.esiti.filter((e) => e.status === 'won' || e.status === 'void').length;
const aperta = (p) => p.esiti.some((e) => !e.status || e.status === 'pending');

// Il massimo che una partita puo' ancora rendere, [somma delle quote, pronostici usciti]: due pronostici che si escludono (Over 2.5 e No Goal con l'1-0...) non si sommano.
function resaMassima(p) {
  if (!aperta(p)) return [resa(p), uscite(p)];
  const angoli = p.esiti.some((e) => /corner/.test(norm(`${e.market} ${e.selection}`))) ? 31 : 1;
  let max = [0, 0];
  for (let i = 0; i <= 9; i++) for (let j = 0; j <= 9; j++) for (let c = 0; c < angoli; c++) {
    let t = 0, n = 0;
    for (const e of p.esiti) {
      if (e.status === 'lost' || ((!e.status || e.status === 'pending') && esce(e, p.event, i, j, c) === false)) continue;
      t += e.status === 'void' ? 1 : +e.odds || 0;
      n++;
    }
    if (t > max[0]) max = [t, n];
  }
  return max;
}

export function stato(s) {
  if (!s?.partite?.length) return 'pending';
  if (s.partite.filter((p) => !p.esiti.every((e) => e.status === 'lost')).length < taglia(s)) return 'lost'; // nessuna colonna puo' piu' vincere
  if (s.partite.some(aperta)) return 'pending';
  return s.partite.every((p) => p.esiti.every((e) => e.status === 'void')) ? 'void' : 'won';
}

export const colonneVinte = (s) => (stato(s) === 'pending' ? 0 : somma(s.partite.map(uscite), taglia(s)));

// Incasso delle colonne vinte. Con una freebet la puntata di ogni colonna vinta non torna.
const netto = (s, lordo, vinte, freebet) => (+s.colonna || 0) * (freebet ? Math.max(0, lordo - vinte) : lordo);
export function incasso(s, freebet = false) {
  if (stato(s) === 'pending') return 0;
  return netto(s, somma(s.partite.map(resa), taglia(s)), colonneVinte(s), freebet);
}
// Incasso massimo ancora possibile.
export function incassoMassimo(s, freebet = false) {
  if (!s?.partite?.length) return 0;
  const l = s.partite.map(resaMassima);
  return netto(s, somma(l.map(([t]) => t), taglia(s)), somma(l.map(([, n]) => n), taglia(s)), freebet);
}

// La colonna che paga di piu', da sola: e' la «vincita massima» che mostra Sisal, che non somma le colonne che possono vincere insieme.
// Contano solo i pronostici ancora vivi.
export function colonnaMigliore(s, freebet = false) {
  if (!s?.partite?.length) return 0;
  const quota = (e) => (e.status === 'lost' ? 0 : e.status === 'void' ? 1 : +e.odds || 0);
  return netto(s, s.partite.map((p) => Math.max(0, ...p.esiti.map(quota))).sort((a, b) => b - a).slice(0, taglia(s)).reduce((a, q) => a * q, 1), 1, freebet);
}

export const descrizione = (s) => {
  const n = s.partite.length, c = colonne(s), k = taglia(s), fisse = k < n ? 0 : s.partite.filter((p) => p.esiti.length === 1).length;
  return `${n} ${n === 1 ? 'partita' : 'partite'}${k < n ? ` · ${k === 2 ? 'a coppie' : `a gruppi di ${k}`}` : ''} · ${c} ${c === 1 ? 'colonna' : 'colonne'}${fisse ? ` · ${fisse} ${fisse === 1 ? 'fissa' : 'fisse'}` : ''}`;
};
