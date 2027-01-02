// Partite in diretta e come stanno andando le scommesse. Funzioni pure, usate da js/live.js.
//
// Fonti: ESPN (calcio e NBA, letta dal browser senza chiave: punteggio, minuto, corner, marcatori), live.json, che la VM
// scrive ogni 5 minuti (betting_max/core/live.py) e copre campionati che ESPN non ha, e live_volley.json per la pallavolo
// (betting_max/volleybet/live.py, ogni 5 minuti). Tutte diventano "partite":
//   { id, sport, casa, osp, comp, inizio: ms, fase: 'pre'|'gioco'|'fine'|'stop', momento, punti: [casa, osp], corner, cartellini (giallo 1, rosso 2, come Bet365), tempo: gol del 1° tempo,
//     primo: true finche' il primo tempo non e' finito, novanta: false se dopo i supplementari non si conosce il punteggio al 90', eventi, fonte }
// Nella pallavolo punti = set vinti e parziali = punti di ogni set, l'ultimo e' quello in corso.
//
// Lo stesso file, con sistema.js, calc.js e live.js, sta in pronos_code/js/bankbet/: si cambia qui e si ricopia la'.
import * as SIS from './sistema.js';
import { legsStatus, isSettled, standardPayout } from './calc.js';

const GIORNO = 864e5;
const LETTERE = { ı: 'i', ß: 'ss', ø: 'o', æ: 'ae', đ: 'd', ł: 'l', œ: 'oe' };
const norm = (s) => String(s ?? '').toLowerCase().replace(/[ıßøæđłœ]/g, (c) => LETTERE[c]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- nomi delle squadre ----------
// Nomi che ESPN scrive in un altro modo rispetto a Betwin (API-Football).
const ALTRI = { utd: 'united', internazionale: 'inter', munich: 'munchen', cologne: 'koln', caykur: '', olympiakos: 'olympiacos', qpr: 'queens park rangers', wolves: 'wolverhampton', psg: 'paris saint germain', rennais: 'rennes', st: 'saint', sint: 'saint', truiden: 'truidense', trond: 'truidense' };
const GENERICHE = new Set('fc cf sc ac as afc ssc club cd ca sv fk sk nk us ss kv kaa calcio de the real sporting saint united city town athletic atletico deportivo union olympique racing county rovers wanderers dynamo dinamo al el la'.split(' '));
// Distinguono due squadre della stessa citta': Manchester City e Manchester United.
const DISTINTIVE = new Set('united city town county rovers wanderers athletic atletico real sporting wednesday albion'.split(' '));
const SPECIALI = /\b(w|women|femminile|ladies|u ?\d{2}|ii|b|res|reserves|primavera|youth)\b/g;
const DONNE = /women|vrouwen|femin|reina|frauen|femenin/i;

const parole = (s) => norm(s).split(' ').flatMap((x) => (Object.hasOwn(ALTRI, x) ? ALTRI[x].split(' ') : [x])).filter(Boolean);
const speciali = (s) => [...new Set((norm(s).match(SPECIALI) || []).map((x) => (/^(w|women|femminile|ladies)$/.test(x) ? 'w' : x.replace(' ', ''))))].sort().join();

// Quanto si somigliano due nomi: 4 uguali, 3 uno dentro l'altro, 2 una parola in comune, 1 quasi, 0 diversi.
export function somiglia(a, b) {
  if (speciali(a) !== speciali(b)) return 0;
  const pa = parole(a), pb = parole(b), na = pa.join(''), nb = pb.join('');
  if (!na || !nb) return 0;
  if (na === nb) return 4;
  const da = pa.filter((x) => DISTINTIVE.has(x)), db = pb.filter((x) => DISTINTIVE.has(x));
  if (da.length && db.length && !da.some((x) => db.includes(x))) return 0;
  const ta = pa.filter((x) => x.length > 2 && !GENERICHE.has(x)), tb = pb.filter((x) => x.length > 2 && !GENERICHE.has(x));
  const dentro = (x, y) => x.length > 0 && x.every((t) => y.includes(t));
  if (dentro(ta, tb) || dentro(tb, ta) || (Math.min(na.length, nb.length) > 4 && (na.includes(nb) || nb.includes(na)))) return 3;
  if (ta.some((x) => x.length > 3 && tb.includes(x))) return 2;
  const sigla = (p) => p.map((x) => x[0]).join('');
  if ((pa.length === 1 && na.length > 2 && sigla(pb) === na) || (pb.length === 1 && nb.length > 2 && sigla(pa) === nb)) return 1;
  return ta.some((x) => tb.some((y) => x.slice(0, 4) === y.slice(0, 4))) ? 1 : 0;
}

export function squadre(evento) {
  const s = String(evento ?? '').trim();
  for (const re of [/\s+[-–—]\s+/, /\s+vs?\.?\s+/i, /[-–—]/]) {
    const p = s.split(re);
    if (p.length === 2 && p[0].trim() && p[1].trim()) return p.map((x) => x.trim());
  }
  return null;
}

const giornoMs = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d))?/.exec(String(iso ?? '')); return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : NaN; };
export const inizioMs = giornoMs;

// ---------- sport e orario di ogni partita giocata ----------
// Orari e sport delle partite conosciute (i pronostici della VM). La stessa sfida puo' esserci in due sport: Benfica - Sporting CP
// e' una partita di calcio e una di pallavolo.
export function elenco() {
  const per = new Map();
  const dal = (evento, giorno) => (per.get(norm(evento)) || []).filter((x) => x.quando.slice(0, 10) >= giorno).sort((a, b) => a.quando.localeCompare(b.quando));
  return {
    metti(evento, quando, sport = '', comp = '') {
      if (!evento || !/\d\d:\d\d/.test(quando || '')) return;
      const k = norm(evento);
      if (!per.has(k)) per.set(k, []);
      per.get(k).push({ quando: String(quando).slice(0, 16).replace('T', ' '), sport: /misto/i.test(sport || '') ? '' : norm(sport), comp });
    },
    // "AAAA-MM-GG HH:MM" della prima dal giorno della scommessa, '' se non si conosce
    orario: (evento, giorno, sport = '') => dal(evento, giorno).find((x) => !sport || !x.sport || x.sport === norm(sport))?.quando || '',
    comp: (evento, giorno, sport) => dal(evento, giorno).find((x) => x.comp && x.sport === norm(sport))?.comp || '',
    // '' se non si conosce o se quel giorno la stessa sfida c'e' in due sport
    sport(evento, giorno) {
      const l = dal(evento, giorno), s = new Set(l.filter((x) => x.quando.slice(0, 10) === l[0].quando.slice(0, 10) && x.sport).map((x) => x.sport));
      return s.size === 1 ? SPORT[[...s][0]] || '' : '';
    },
  };
}

const SPORT = { calcio: 'Calcio', basket: 'Basket', pallavolo: 'Pallavolo' };
const DA_REF = { bw: 'Calcio', tc: 'Calcio', bb: 'Basket', vb: 'Pallavolo' };
// Lo sport di una partita della schedina: in una multipla mista ogni selezione ha il suo. '' se non si riesce a sapere.
export function sportDi(g, b, conosciuto = '') {
  const certo = g.sport || DA_REF[/^(\w\w):/.exec(g.ref || '')?.[1]] || (/misto/i.test(b.sport || '') ? '' : b.sport) || conosciuto;
  if (certo) return SPORT[norm(certo)] || certo;
  const t = g.picks.map((p) => `${p.market} ${p.selection}`).join(' ');
  if (/\bset\b/i.test(t)) return 'Pallavolo';
  if (/suppl/i.test(t)) return 'Basket';
  return /1x2|doppia chance|corner|\bgoal\b|\bgol\b|multi ?esit|pareggi/i.test(t) ? 'Calcio' : '';
}

// La partita di una scommessa. data = giorno della scommessa, quando = orario se si conosce (entrambi ora locale), giorni = quanti giorni dopo la
// data puo' essere (le selezioni di una multipla non hanno la loro). null se non c'e' o se due partite vanno bene allo stesso modo.
export function trova(partite, { evento, sport = '', data = '', quando = '', ref = '', giorni = 1 }) {
  const espn = /^bb:espn-(\d+)$/.exec(ref);
  if (espn) return partite.find((p) => p.id === `espn:${espn[1]}`) || null;
  const volley = /^vb:(\w+)$/.exec(ref);
  if (volley) return partite.find((p) => p.id === `vb:${volley[1]}`) || null;
  const nomi = squadre(evento);
  if (!nomi) return null;
  const ora = /\d\d:\d\d/.test(quando) ? giornoMs(quando) : NaN, da = giornoMs(data || quando);
  const voti = [], noto = !!sport && !/misto/i.test(sport);
  for (const p of partite) {
    if (noto && norm(sport) !== norm(p.sport)) continue;
    if (Number.isFinite(da) && (p.inizio < da || p.inizio >= da + giorni * GIORNO + GIORNO / 2)) continue;
    // senza sapere lo sport servono i nomi di tutte e due le squadre: allo stesso orario il club puo' giocare in due sport
    const vicina = noto && Math.abs(p.inizio - ora) <= 20 * 6e4;
    if (Number.isFinite(ora) && Math.abs(p.inizio - ora) > 6 * 36e5) continue;
    const c = somiglia(nomi[0], p.casa), o = somiglia(nomi[1], p.osp);
    // con lo stesso orario basta una squadra sicura, se l'altra somiglia almeno un po'
    if (vicina ? c + o < 3 || Math.max(c, o) < 2 || !Math.min(c, o) : Math.min(c, o) < 2 || c + o < 5) continue;
    voti.push([c + o + (vicina ? 1 : 0), p]);
  }
  voti.sort((a, b) => b[0] - a[0]);
  if (!voti.length) return null;
  const pari = voti.filter((v) => v[0] === voti[0][0]);
  if (pari.length === 1) return pari[0][1];
  const casa = norm(evento);
  return pari.find((v) => norm(`${v[1].casa} ${v[1].osp}`) === casa)?.[1] || null;
}

// ---------- ESPN ----------
const statEspn = (c, nome) => { const s = (c?.statistics || []).find((x) => x.name === nome); return s ? parseInt(s.displayValue, 10) : NaN; };

export function daEspn(doc, sport) {
  const out = [];
  for (const e of doc?.events || []) {
    const c = e.competitions?.[0], h = c?.competitors?.find((x) => x.homeAway === 'home'), a = c?.competitors?.find((x) => x.homeAway === 'away');
    if (!h || !a) continue;
    const st = c.status || e.status || {}, nome = st.type?.name || '', stato = st.type?.state;
    const ferma = /POSTPONED|CANCEL|ABANDON|SUSPEND|FORFEIT|DELAY/.test(nome);
    const p = {
      id: `espn:${e.id}`, sport, casa: h.team?.displayName || '', osp: a.team?.displayName || '', comp: c.altGameNote || (sport === 'Basket' ? 'NBA' : ''), inizio: Date.parse(e.date),
      fase: ferma ? 'stop' : stato === 'post' ? 'fine' : stato === 'in' ? 'gioco' : 'pre', momento: '', punti: null, corner: null, cartellini: null, tempo: null, primo: false, novanta: true, eventi: [], fonte: 'espn',
    };
    if (DONNE.test(p.comp)) { p.casa += ' W'; p.osp += ' W'; }
    if (p.fase === 'stop') p.momento = /POSTPONED/.test(nome) ? 'rinviata' : /CANCEL/.test(nome) ? 'annullata' : /ABANDON/.test(nome) ? 'interrotta' : 'sospesa';
    if (p.fase === 'gioco' || p.fase === 'fine') {
      p.punti = [parseInt(h.score, 10) || 0, parseInt(a.score, 10) || 0];
      if (sport === 'Basket') {
        const q = +st.period || 0;
        p.momento = p.fase === 'fine' ? 'finita' : /HALFTIME/.test(nome) ? 'intervallo' : `${q > 4 ? `suppl. ${q - 4}` : `${q}° quarto`}${/END_PERIOD/.test(nome) ? ', fine' : ` ${st.displayClock || ''}`}`.trim();
      } else calcioEspn(p, st, nome, c.details || [], h, a);
    }
    out.push(p);
  }
  return out;
}

function calcioEspn(p, st, nome, dettagli, h, a) {
  const lato = (d) => (String(d.team?.id) === String(h.team?.id) ? 0 : String(d.team?.id) === String(a.team?.id) ? 1 : -1);
  const gol = dettagli.filter((d) => d.scoringPlay && !d.shootout);
  const conta = (l) => [l.filter((d) => lato(d) === 0).length, l.filter((d) => lato(d) === 1).length];
  const tutti = conta(gol), completi = tutti[0] === p.punti[0] && tutti[1] === p.punti[1];
  p.primo = p.fase === 'gioco' && !/HALFTIME|SECOND|EXTRA|OVERTIME|SHOOTOUT|PEN|END_OF/.test(nome) && (+st.period || 1) < 2;
  const minuto = (d) => parseInt(d.clock?.displayValue, 10); // "45'+2'" -> 45
  if (/HALFTIME$/.test(nome) && !/EXTRA/.test(nome)) p.tempo = [...p.punti];
  else if (!p.primo && completi) p.tempo = conta(gol.filter((d) => minuto(d) <= 45));
  const oltre = (+st.period || 0) > 2 || /EXTRA|OVERTIME|SHOOTOUT|PEN$|AET/.test(nome);
  if (oltre) { // le scommesse contano i 90 minuti
    p.finale = [...p.punti];
    if (completi) p.punti = conta(gol.filter((d) => minuto(d) <= 90));
    else p.novanta = false;
  }
  p.oltre = oltre;
  const k = [statEspn(h, 'wonCorners'), statEspn(a, 'wonCorners')];
  // dopo il 90' i corner comprendono i supplementari
  if (k.every(Number.isFinite) && !oltre) p.corner = k[0] + k[1];
  // il secondo giallo di chi viene espulso non c'e' fra i dettagli, come nella regola di Bet365. Senza dettagli dei gol, o a fine partita senza
  // nessun cartellino, il campionato non li ha: non si giudica
  const cart = dettagli.reduce((n, d) => n + (d.redCard ? 2 : d.yellowCard ? 1 : 0), 0);
  if (completi && !oltre && (cart || p.fase === 'gioco')) p.cartellini = cart;
  p.momento = p.fase === 'fine' ? (oltre ? 'finita ai suppl.' : 'finita') : oltre ? (/SHOOTOUT|PEN/.test(nome) ? 'rigori' : 'suppl.') : /HALFTIME/.test(nome) ? 'intervallo' : st.displayClock || 'in gioco';
  p.eventi = dettagli.filter((d) => (d.scoringPlay && !d.shootout) || d.redCard).map((d) => ({
    min: d.clock?.displayValue || '', lato: lato(d), rosso: !!d.redCard, nome: d.athletesInvolved?.[0]?.shortName || '', nota: d.ownGoal ? 'autogol' : d.penaltyKick ? 'rigore' : '',
  }));
}

// ---------- live.json della VM ----------
const IN_GIOCO = { '1T': 45, '2T': 90, SUPP: 120 };
export function daVm(doc, ora = Date.now()) {
  return (doc?.partite || []).flatMap((v) => {
    const nomi = String(v.partita || '').split(' - '), inizio = giornoMs(v.quando);
    if (nomi.length < 2 || !Number.isFinite(inizio)) return [];
    const st = v.stato, gioco = ['1T', 'INT', '2T', 'SUPP', 'RIG'].includes(st), letta = giornoMs(`${doc.giorno} ${v.letta || String(doc.aggiornato).slice(11)}`);
    const lim = IN_GIOCO[st];
    const p = {
      id: `vm:${v.id}`, sport: 'Calcio', casa: nomi[0], osp: nomi.slice(1).join(' - '), comp: '', inizio, fase: st === 'FIN' ? 'fine' : gioco ? 'gioco' : 'stop',
      momento: lim ? (v.minuto ? (v.minuto > lim ? `${lim}+'` : `${v.minuto}'`) : { '1T': '1° tempo', '2T': '2° tempo', SUPP: 'suppl.' }[st]) : { INT: 'intervallo', RIG: 'rigori', FIN: v.oltre ? 'finita ai suppl.' : 'finita', RINV: 'rinviata', SOSP: 'sospesa' }[st] || '',
      punti: v.gol ? [...v.gol] : null, corner: null, tempo: v.pt || (st === 'INT' ? v.gol : null) || null, primo: st === '1T', oltre: !!v.oltre || st === 'SUPP' || st === 'RIG', eventi: [], fonte: 'vm', letta: v.letta || '',
      vecchia: gioco && ora - letta > 15 * 6e4,
    };
    return [{ ...p, novanta: !p.oltre }];
  });
}

// ---------- live_volley.json della VM ----------
const SET = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];
export function daVolley(doc, ora = Date.now()) {
  const minuti = (v) => Math.max(10, 3 * (+v.ogni || +doc?.ogni || 0)); // la VM puo' leggere piu' di rado, per far bastare le chiamate
  return (doc?.partite || []).flatMap((v) => {
    const nomi = String(v.partita || '').split(' - '), inizio = giornoMs(v.quando);
    if (nomi.length < 2 || !Number.isFinite(inizio)) return [];
    const n = SET.findIndex((x) => v.stato === `${x} set`), fine = v.stato === 'Finished', punti = v.set ? [...v.set] : null, parziali = v.punti || [];
    // col golden set i parziali non tornano: non si giudica niente
    const torna = !fine || (punti && Math.max(...punti) === 3 && parziali.length === punti[0] + punti[1]);
    const letta = giornoMs(`${String(doc.aggiornato).slice(0, 10)} ${v.letta}`), gioco = n >= 0;
    return [{
      id: `vb:${v.id}`, sport: 'Pallavolo', casa: nomi[0], osp: nomi.slice(1).join(' - '), comp: '', inizio, fase: fine ? 'fine' : gioco ? 'gioco' : 'stop',
      momento: gioco ? `${n + 1}° set` : { Finished: 'finita', Postponed: 'rinviata', Cancelled: 'annullata', Abandoned: 'interrotta', Interrupted: 'sospesa', Awarded: 'a tavolino' }[v.stato] || 'da controllare',
      punti, parziali, corner: null, tempo: null, primo: false, novanta: torna, eventi: [], fonte: 'vm', letta: v.letta || '', vecchia: gioco && ora - letta > minuti(v) * 6e4,
    }];
  });
}

// Il pronostico di pallavolo come regola: { punti: linea, over } per i punti totali, oppure (set casa, set ospite) -> esito a partita finita.
// Gli stessi mercati di betting_max/volleybet/risultati.py.
function regolaVolley({ market, selection }, [casa, osp]) {
  const s = String(selection ?? '').replace(',', '.').trim(), m = norm(market);
  const es = /^([0-3])\s*[-:]\s*([0-3])$/.exec(s);
  if (es) return !m || /esatto|risultato|set/.test(m) ? (a, b) => dice(a === +es[1] && b === +es[2]) : null;
  const ou = /\b(over|under)\s*(\d+(?:\.\d+)?)/i.exec(s);
  if (ou) {
    const linea = +ou[2], over = /over/i.test(ou[1]);
    return /punt/i.test(`${m} ${s}`) || linea >= 6 ? { punti: linea, over } : (a, b) => (a + b === linea ? 'void' : dice(a + b > linea === over));
  }
  const lato = (x) => {
    const n = norm(x), c = norm(casa), o = norm(osp);
    return n === c || ['1', 'casa'].includes(n) ? 1 : n === o || ['2', 'ospite', 'trasferta'].includes(n) ? -1 : n.startsWith(`${c} `) ? 1 : n.startsWith(`${o} `) ? -1 : 0;
  };
  const h = /^(.*?)\s*([+-]\d+(?:\.\d+)?)\s*(set)?$/i.exec(s);
  if (h && (/handicap/.test(m) || h[3])) {
    const l = lato(h[1]);
    return l ? (a, b) => { const v = l * (a - b) + +h[2]; return v === 0 ? 'void' : dice(v > 0); } : null;
  }
  const l = /^(|testa a testa|vincente|vincente partita|1x2|12|moneyline)$/.test(m) ? lato(s) : 0;
  return l ? (a, b) => dice((a > b) === (l > 0)) : null;
}

const quantiSet = (n, chi) => `${n} set${chi ? ` di ${chi}` : ''}`;
// Come sta andando: "per ora" = se chi e' avanti (nei set, poi nei punti del set in corso) vincesse i set che restano.
function andamentoVolley(pick, nomi, p) {
  const fermo = (stato, serve = '') => ({ stato, certo: false, serve }), fine = p.fase === 'fine', [i, j] = p.punti;
  const regola = regolaVolley(pick, nomi);
  if (!regola) return fermo('ignoto');
  if (typeof regola !== 'function') {
    const tot = p.parziali.flat().reduce((a, x) => a + x, 0), { punti: linea, over } = regola;
    if (tot > linea) return { stato: dice(over), certo: true, serve: '' };
    if (fine) return { stato: tot === linea ? 'void' : dice(!over), certo: true, serve: '' };
    const n = Math.floor(linea - tot) + 1;
    return over ? fermo('no', n === 1 ? 'manca 1 punto' : `mancano ${n} punti`) : fermo('si', `regge altri ${n - 1} punti`);
  }
  if (fine) return { stato: regola(i, j), certo: true, serve: '' };
  // tutte le strade fino alla fine: [set di casa, set ospite] ancora da vincere, per ogni esito
  const finali = [];
  for (let a = i; a <= 3; a++) finali.push(...(a === 3 ? [0, 1, 2].filter((b) => b >= j).map((b) => [3, b]) : j <= 3 ? [[a, 3]] : []));
  const esiti = new Set(finali.map(([a, b]) => regola(a, b)));
  if (esiti.size === 1) return { stato: [...esiti][0], certo: true, serve: '' };
  // certo appena nessuna strada lo cambia: quanti set mancano perche' lo diventi
  const deciso = (a, b, v) => (a === 3 || b === 3 ? regola(a, b) === v : finali.filter(([x, y]) => x >= a && y >= b).every(([x, y]) => regola(x, y) === v));
  const strada = (v) => {
    for (let n = 1; n <= 5; n++) {
      const vie = [];
      for (let x = 0; x <= n; x++) if (i + x <= 3 && j + n - x <= 3 && !(i + x === 3 && j + n - x === 3) && deciso(i + x, j + n - x, v)) vie.push(x);
      if (vie.length) return [n, vie.length > 1 ? quantiSet(n) : vie[0] === 0 || vie[0] === n ? quantiSet(n, nomi[vie[0] ? 0 : 1]) : `${quantiSet(vie[0], nomi[0])} e ${n - vie[0]} di ${nomi[1]}`];
    }
    return null;
  };
  const [x, y] = p.parziali[i + j] || [0, 0], avanti = Math.sign(i - j) || Math.sign(x - y);
  const verso = (v) => { const t = strada(v); return !t ? '' : v === 'won' ? `${t[0] === 1 ? 'serve' : 'servono'} ${t[1]}` : `cade con ${t[1]}`; };
  if (!avanti) return fermo('bilico', verso('won'));
  const v = avanti > 0 ? regola(3, j) : regola(i, 3);
  return v === 'won' ? fermo('si', verso('lost')) : v === 'void' ? fermo('pari', verso('won')) : fermo('no', verso('won'));
}

// ---------- un pronostico ----------
const chiuso = (s) => s && s !== 'pending';
const dice = (x) => (x ? 'won' : 'lost');

// Esito con quel risultato: won, lost, void o null se il pronostico non si puo' giudicare da qui.
export function decidi({ market, selection }, sport, [casa, osp], { punti: [i, j], corner = null, tempo = null }) {
  const s = String(selection ?? '').replace(/\s*vincente \(incl\. suppl\.\)/i, '').replace(',', '.').trim(), ns = norm(s), m = norm(market), d = i - j;
  if (/basket/i.test(sport)) {
    const l = /^(over|under)\s*(\d+(?:\.\d+)?)$/i.exec(s);
    if (l) return m && !/^(over under|totale punti|punti)$/.test(m) ? null : i + j === +l[2] ? 'void' : dice(i + j > +l[2] === /over/i.test(l[1]));
    const h = /^(.*\S)\s+([+-]\d+(?:\.\d+)?)$/.exec(s), chi = norm(h ? h[1] : s), lato = ['1', norm(casa)].includes(chi) ? 1 : ['2', norm(osp)].includes(chi) ? -1 : 0;
    if (!lato) return null;
    const v = lato * d + (h ? +h[2] : 0);
    return v === 0 ? 'void' : dice(v > 0);
  }
  if (sport && !/calcio|misto/i.test(sport)) return null;
  const pt = /^(over|under)\s*(\d+(?:\.\d+)?)(\s*1t)?$/i.exec(s);
  if (pt && (pt[3] || m === 'primo tempo')) return tempo ? dice(tempo[0] + tempo[1] > +pt[2] === /over/i.test(pt[1])) : null;
  if (m === 'primo tempo') return tempo && /^[1x2]$/.test(ns) ? dice({ 1: tempo[0] > tempo[1], x: tempo[0] === tempo[1], 2: tempo[0] < tempo[1] }[ns]) : null;
  const sq = /^(casa|ospite) (segna|over 1\.5)$/i.exec(s);
  if (sq) return dice((/casa/i.test(sq[1]) ? i : j) > (/segna/i.test(sq[2]) ? 0 : 1));
  const co = /^(1x|x2|1|2) (\+ over 1\.5|vince di 2\+|rimborso se pari)$/i.exec(s);
  if (co) {
    const v = co[1].includes('1') ? d : -d;
    if (co[2][0] === '+') return dice((co[1].length > 1 ? v >= 0 : v > 0) && i + j > 1);
    return /^vince/i.test(co[2]) ? dice(v > 1) : v === 0 ? 'void' : dice(v > 0);
  }
  if (ns === 'pari' || ns === 'dispari') return dice(((i + j) % 2 === 0) === (ns === 'pari'));
  const intero = /^(over|under)\s*(\d+)(?:\.0+)?( corner)?$/i.exec(s);
  if (intero && (intero[3] || m === 'corner' ? corner : i + j) === +intero[2] && (m === 'corner' || intero[3] || /^(over under)?$/.test(m))) return 'void';
  // norm toglie il punto: a esce va la scelta com'e'. "Testa a testa" scritto a mano nel calcio vale 1X2
  const v = SIS.esce({ market: /^(testa a testa|esito finale|risultato finale)$/.test(m) ? '1X2' : market, selection: s }, `${casa} - ${osp}`, i, j, corner);
  return v === null ? null : dice(v);
}

const cosa = (pick) => (norm(pick.market) === 'corner' || /corner/i.test(pick.selection) ? 'corner' : norm(pick.market) === 'primo tempo' || /\b1t$/i.test(pick.selection) ? 'tempo' : 'gol');

// Come sta andando un pronostico: { stato, certo, serve }. stato: won, lost, void (certi), si, no (con il risultato di adesso), bilico (pallavolo in parita'), attesa (non iniziata),
// stop (rinviata o sospesa), ignoto (da qui non si puo' dire).
export function andamento(pick, evento, sport, p) {
  // i cartellini si contano come i corner: cambia solo il numero da guardare
  if (/cartellin/i.test(`${pick.market} ${pick.selection}`) && p?.sport === 'Calcio' && !chiuso(pick.status)) {
    const s = String(pick.selection || '').replace(/\s*cartellini$/i, '');
    if (!/^(over|under)\s*\d+(?:[.,]\d+)?$/i.test(s)) return { stato: p.fase === 'pre' ? 'attesa' : p.fase === 'stop' ? 'stop' : 'ignoto', certo: false, serve: '' };
    const v = andamento({ ...pick, market: 'Corner', selection: s }, evento, sport, { ...p, corner: p.cartellini ?? null });
    return { ...v, serve: v.serve.replace(/\b(1|un altro) corner/, '$1 cartellino').replace('corner', 'cartellini') };
  }
  if (chiuso(pick.status)) return { stato: pick.status, certo: true, serve: '' };
  const fermo = (stato) => ({ stato, certo: false, serve: '' });
  if (!p || p.fase === 'pre') return fermo('attesa');
  if (p.fase === 'stop') return fermo('stop');
  if (!p.punti || !p.novanta) return fermo('ignoto');
  if (p.sport === 'Pallavolo') return andamentoVolley(pick, squadre(evento) || [p.casa, p.osp], p);
  const nomi = squadre(evento) || [p.casa, p.osp], sp = p.sport, che = sp === 'Calcio' ? cosa(pick) : 'gol';
  const [i, j] = p.punti, tempo = p.primo ? [i, j] : p.tempo;
  const r = { punti: [i, j], corner: p.corner, tempo };
  const v = decidi(pick, sp, nomi, r);
  if (v === null) return fermo('ignoto');
  if (p.fase === 'fine' || p.oltre || (che === 'tempo' && !p.primo)) return { stato: v, certo: true, serve: '' };
  const piu = (x, y, c = 0) => decidi(pick, sp, nomi, { punti: [i + x, j + y], corner: p.corner === null ? null : p.corner + c, tempo: p.primo ? [i + x, j + y] : tempo });
  let serve = '';
  if (sp === 'Basket') {
    if (piu(300, 0) === v && piu(0, 300) === v && piu(301, 0) === v) return { stato: v, certo: true, serve };
    const l = /^(over|under)\s*(\d+(?:[.,]\d+)?)$/i.exec(pick.selection || ''), manca = l ? Math.floor(+l[2].replace(',', '.') - i - j) + 1 : 0;
    serve = l ? (v === 'won' ? `regge altri ${manca - 1} punti` : `mancano ${manca} punti`) : i === j ? 'pari' : `${v === 'won' ? 'avanti' : 'sotto'} di ${Math.abs(i - j)}`;
  } else if (che === 'corner') {
    const k = Array.from({ length: 31 }, (_, c) => c).find((c) => piu(0, 0, c) !== v);
    if (k === undefined) return { stato: v, certo: true, serve };
    serve = v === 'won' ? `cade con ${k === 1 ? 'un altro corner' : `altri ${k} corner`}` : k === 1 ? 'manca 1 corner' : `mancano ${k} corner`;
  } else {
    let k = 0, vie = [];
    while (!vie.length && k < 9) { k++; for (let x = 0; x <= k; x++) if (piu(x, k - x) !== v) vie.push(x); }
    if (!vie.length) return { stato: v, certo: true, serve };
    const di = vie.length === 1 && (vie[0] === k || vie[0] === 0) ? ` di ${nomi[vie[0] ? 0 : 1]}` : '';
    const quanti = k === 1 ? '1 gol' : `${k} gol`;
    if (v === 'won') serve = `cade con ${quanti}${di}`;
    else serve = k === 2 && vie.length === 1 && vie[0] === 1 ? 'serve un gol per parte' : k === 1 ? `serve ${quanti}${di}` : `servono ${quanti}${di}`;
  }
  return { stato: v === 'won' ? 'si' : v === 'lost' ? 'no' : 'pari', certo: false, serve };
}

// ---------- tutte le partite ----------
// Tutte le partite lette, una volta sola: della VM restano quelle che ESPN non ha.
export function tutte(espn, dallaVm) {
  const giorno = (ms) => { const d = new Date(ms), n = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())} ${n(d.getHours())}:${n(d.getMinutes())}`; };
  return [...espn, ...dallaVm.filter((p) => { const q = giorno(p.inizio); return !trova(espn, { evento: `${p.casa} - ${p.osp}`, sport: p.sport, data: q.slice(0, 10), quando: q }); })];
}

const PRIMI = /serie a|premier league|la ?liga|bundesliga|ligue 1|champions|europa league|conference league|coppa italia|serie b|nba/i;
// Le partite di una fase ('gioco', 'pre', 'fine') per campionato: prima quelli con una partita giocata (ids), poi i principali; le amichevoli in fondo.
// Delle finite, quelle di oggi (dopo mezzanotte anche quelle della sera prima).
export function perCampionato(partite, fase, ids = new Set(), adesso = new Date()) {
  const oggi = new Date(adesso.getFullYear(), adesso.getMonth(), adesso.getDate()).getTime(), da = Math.min(oggi, adesso.getTime() - 6 * 36e5), m = new Map();
  for (const p of partite) {
    if (p.fase !== fase || (fase === 'fine' && p.inizio < da)) continue;
    const k = `${p.sport}|${p.comp}`;
    if (!m.has(k)) m.set(k, { sport: p.sport, comp: p.comp, partite: [] });
    m.get(k).partite.push(p);
  }
  const peso = (g) => (g.partite.some((p) => ids.has(p.id)) ? 0 : /friendly|amichevol/i.test(g.comp) ? 4 : !g.comp ? 3 : PRIMI.test(g.comp) && !DONNE.test(g.comp) ? 1 : 2);
  const verso = fase === 'fine' ? -1 : 1;
  return [...m.values()].map((g) => ({ ...g, peso: peso(g), partite: g.partite.sort((a, b) => verso * (a.inizio - b.inizio) || a.casa.localeCompare(b.casa)) }))
    .sort((a, b) => a.peso - b.peso || a.comp.localeCompare(b.comp));
}

// ---------- una scommessa ----------
// Le partite di una scommessa nella stessa forma per singole, multiple e sistemi.
export function gambe(b) {
  if (b.sistema) return b.sistema.partite.map((p) => ({ evento: p.event, quando: p.quando || '', ref: '', sport: p.sport || '', picks: p.esiti }));
  if (b.legs?.length) return b.legs.map((l) => ({ evento: l.event, quando: '', ref: l.ref || '', sport: l.sport || '', picks: [l] }));
  return [{ evento: b.event, quando: '', ref: b.ref || '', sport: '', picks: [{ market: b.market, selection: b.selection, odds: b.odds, status: b.status }] }];
}

const ADESSO = { si: 'won', no: 'lost', pari: 'void', bilico: 'pending', attesa: 'pending', stop: 'pending', ignoto: 'pending' };

// { bet, gambe: [{ evento, partita, quando, picks: [{ pick, live }] }], stato, incasso }.
// stato: won, lost, void (gia' decisa), si, no (se finisse adesso), corso (qualcosa deve ancora iniziare, per ora regge), attesa.
// incasso = quanto torna se finisse adesso; null se manca ancora qualche partita. dallaVm = le partite della VM, per quelle che ESPN non ha.
export function valuta(b, partite, dallaVm = [], orario = () => '', sportNoto = () => '') {
  const multipla = !!(b.legs?.length || b.sistema);
  const lista = gambe(b).map((g) => {
    const sport = sportDi(g, b, sportNoto(g.evento, b.date)), quando = g.quando || orario(g.evento, b.date, sport) || '';
    // "Testa a testa" non esiste nel calcio
    const va = !sport && g.picks.some((p) => /testa a testa/i.test(p.market || '')) ? (p) => p.sport !== 'Calcio' : () => true;
    const chi = { evento: g.evento, sport, data: b.date, quando, ref: g.ref, giorni: multipla ? 3 : 1 };
    const partita = trova(partite.filter(va), chi) || trova(dallaVm.filter(va), chi);
    return { evento: g.evento, sport: partita?.sport || sport, quando, partita, picks: g.picks.map((pick) => ({ pick, live: andamento(pick, g.evento, partita?.sport || sport || b.sport, partita) })) };
  });
  if (isSettled(b)) return { bet: b, gambe: lista, stato: b.status, incasso: null };
  const con = (adesso) => {
    const st = lista.map((g) => g.picks.map(({ live }) => (live.certo ? live.stato : adesso ? ADESSO[live.stato] : 'pending')));
    if (b.sistema) {
      const s = { ...b.sistema, partite: b.sistema.partite.map((p, k) => ({ ...p, esiti: p.esiti.map((e, n) => ({ ...e, status: st[k][n] })) })) };
      return { stato: SIS.stato(s), incasso: SIS.incasso(s, b.freebet) };
    }
    const stato = legsStatus(st.map(([status]) => ({ status })));
    // le selezioni annullate valgono quota 1
    const odds = b.legs?.length ? b.legs.reduce((q, l, k) => (st[k][0] === 'void' && +l.odds > 1 ? q / +l.odds : q), +b.odds || 0) : b.odds;
    return { stato, incasso: stato === 'won' ? standardPayout({ ...b, sistema: null, status: 'won', odds }) : stato === 'void' && !b.freebet ? +b.stake || 0 : 0 };
  };
  const certo = con(false);
  if (certo.stato !== 'pending') return { bet: b, gambe: lista, ...certo };
  const ora = con(true), iniziata = lista.some((g) => g.picks.some(({ live }) => live.certo || ['si', 'no', 'pari', 'bilico'].includes(live.stato)));
  if (ora.stato === 'pending') return { bet: b, gambe: lista, stato: iniziata ? 'corso' : 'attesa', incasso: null };
  return { bet: b, gambe: lista, stato: ora.stato === 'lost' ? 'no' : 'si', incasso: ora.incasso };
}

// Le scommesse da seguire: in corso di questi giorni e chiuse oggi. Quelle di domani entrano solo se la partita e' gia' in programma stanotte.
export function daSeguire(bets, adesso = new Date()) {
  const iso = (n) => { const d = new Date(adesso.getFullYear(), adesso.getMonth(), adesso.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const oggi = iso(0), notte = adesso.getHours() < 6 ? iso(-1) : oggi;
  return bets.filter((b) => (isSettled(b) ? (b.settledDate || b.date) >= notte && (b.settledDate || b.date) <= oggi : b.date >= iso(-3) && b.date <= iso(1)))
    .map((b) => ({ b, domani: !isSettled(b) && b.date > oggi }));
}

// Dalle scommesse alle partite: ognuna una volta sola, con i pronostici giocati e in quante schedine stanno.
// peso = il gruppo, dall'alto in basso: 0 in gioco, 1 da giocare, 2 rinviata o sospesa, 3 in gioco ma con ogni pronostico gia' preso o perso, 4 finita.
export function perPartita(valutate) {
  const m = new Map();
  for (const v of valutate) for (const g of v.gambe) {
    const k = g.partita?.id || `${norm(g.evento)}|${v.bet.date}|${g.sport}`;
    if (!m.has(k)) m.set(k, { id: k, evento: g.evento, sport: g.sport || v.bet.sport, partita: g.partita, inizio: g.partita?.inizio ?? inizioMs(/\d\d:\d\d/.test(g.quando) ? g.quando : ''), picks: new Map() });
    const e = m.get(k);
    for (const { pick, live } of g.picks) {
      const c = `${norm(pick.market)}|${norm(String(pick.selection).replace(/[.,]/g, 'p'))}`, x = e.picks.get(c);
      if (!x) e.picks.set(c, { pick, live, bets: new Set([v.bet.id]), prova: !!v.bet.prova });
      else { x.bets.add(v.bet.id); x.prova &&= !!v.bet.prova; if (live.certo && !x.live.certo) x.live = live; }
    }
  }
  const decisa = (e) => [...e.picks.values()].every((x) => x.live.certo);
  const peso = (e) => (e.partita?.fase === 'gioco' ? (decisa(e) ? 3 : 0) : !e.partita || e.partita.fase === 'pre' ? (decisa(e) ? 4 : 1) : e.partita.fase === 'stop' ? 2 : 4);
  return [...m.values()].map((e) => ({ ...e, peso: peso(e), picks: [...e.picks.values()] }))
    .sort((a, b) => a.peso - b.peso || (a.peso === 4 ? -1 : 1) * ((a.inizio || Infinity) - (b.inizio || Infinity) || 0) || a.evento.localeCompare(b.evento));
}
