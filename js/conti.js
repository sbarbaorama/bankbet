// Conti separati (uno per bookmaker): saldo, scommesse e movimenti di un conto solo, e il confronto tra conti.
// Funzioni pure: i dati restano quelli di store.js, qui si leggono soltanto.

import * as C from './calc.js';

export const NO_ACCOUNT = 'Non assegnato';

// "sisal", "Sisal " e "Sisal" sono lo stesso conto.
export const chiave = (nome) => (String(nome ?? '').trim() || NO_ACCOUNT).toLowerCase();
export const stesso = (a, b) => chiave(a) === chiave(b);

export const txDelta = (t) => (t.type === 'transfer' ? 0 : t.type === 'withdrawal' ? -t.amount : +t.amount);

// Un saldo per conto: movimenti, trasferimenti e scommesse con quel bookmaker.
export function conti(d) {
  const map = new Map();
  const acc = (nome) => {
    const k = chiave(nome);
    if (!map.has(k)) map.set(k, { name: String(nome ?? '').trim() || NO_ACCOUNT, cash: 0, profit: 0, pending: 0, bets: 0 });
    return map.get(k);
  };
  for (const t of d.transactions) {
    if (t.type === 'transfer') { acc(t.from).cash -= +t.amount; acc(t.to).cash += +t.amount; }
    else acc(t.bookmaker).cash += txDelta(t);
  }
  for (const b of d.bets) {
    const a = acc(b.bookmaker);
    a.bets++;
    a.profit += C.betProfit(b);
    if (!C.isSettled(b)) a.pending += C.realStake(b);
  }
  return [...map.values()].map((a) => ({ ...a, balance: a.cash + a.profit, available: a.cash + a.profit - a.pending }))
    .sort((a, b) => stesso(a.name, NO_ACCOUNT) - stesso(b.name, NO_ACCOUNT) || b.balance - a.balance);
}

// Conti con qualcosa dentro: soldi, puntate in corso o scommesse.
export const contiUsati = (d) => conti(d).filter((a) => Math.abs(a.balance) > 0.004 || a.pending > 0 || a.bets);

// I dati visti da un conto solo; nome vuoto = tutti. Un trasferimento, che sul totale non conta,
// qui è un'entrata o un'uscita: diventa un movimento 'giro' con il segno (solo in lettura, non si salva).
export function soloConto(d, nome) {
  if (!nome) return d;
  const transactions = [];
  for (const t of d.transactions) {
    if (t.type !== 'transfer') { if (stesso(t.bookmaker, nome)) transactions.push(t); continue; }
    const segno = stesso(t.to, nome) - stesso(t.from, nome);
    if (segno) transactions.push({ ...t, type: 'giro', amount: segno * t.amount });
  }
  return { ...d, bets: d.bets.filter((b) => stesso(b.bookmaker, nome)), transactions };
}

// Un gruppo di statistiche per conto, sulle scommesse chiuse da una certa data ('' = tutte).
export function confronto(d, da = '') {
  return contiUsati(d).filter((a) => a.bets).map((a) => {
    const bets = soloConto(d, a.name).bets.filter((b) => C.isSettled(b) && (!da || (b.settledDate || b.date) >= da));
    return { conto: a, bets, ...C.summarize(bets), maxDrawdown: C.bankrollSeries(bets, []).maxDrawdown, serie: C.streaks(bets).current };
  });
}

// Profitto cumulato di ogni conto, un punto al giorno sulle stesse date (il grafico le confronta punto per punto).
export function lineeProfitto(gruppi) {
  const giorno = (b) => b.settledDate || b.date;
  const date = [...new Set(gruppi.flatMap((g) => g.bets.map(giorno)))].sort();
  if (!date.length) return [];
  const t = (s) => Date.parse(s + 'T12:00');
  return gruppi.map((g) => {
    const perGiorno = new Map();
    for (const b of g.bets) perGiorno.set(giorno(b), (perGiorno.get(giorno(b)) || 0) + C.betProfit(b));
    let tot = 0;
    return { name: g.conto.name, points: [{ x: t(date[0]) - 864e5, y: 0 }, ...date.map((s) => ({ x: t(s), y: tot += perGiorno.get(s) || 0 }))] };
  });
}

// Conti con soldi propri: almeno un movimento registrato su quel bookmaker. Solo questi hanno un bankroll su cui
// calcolare le puntate; per gli altri (scommesse senza un deposito sul conto) vale il totale.
export function contiPropri(d) {
  const con = new Set(d.transactions.flatMap((t) => (t.type === 'transfer' ? [t.from, t.to] : [t.bookmaker])).map(chiave));
  return conti(d).filter((a) => con.has(chiave(a.name)) && !stesso(a.name, NO_ACCOUNT));
}
export const contoProprio = (d, nome) => contiPropri(d).find((a) => stesso(a.name, nome))?.name || '';

// Impostazioni di un conto (piano, limiti) in settings.perConto[chiave].
export const LIMITI = { dailyStopLoss: 'Stop-loss giornaliero', weeklyStopLoss: 'Stop-loss settimanale', dailyStopWin: 'Stop-win giornaliero', monthlyGoal: 'Obiettivo mensile' };
// I limiti non si ereditano: quelli comuni valgono sulla somma dei conti, e restano attivi insieme a questi.
export const limitiDi = (settings, nome) => (nome ? settings.perConto?.[chiave(nome)] || {} : settings);
// Il piano invece parte da quello comune finché non lo si cambia sul conto.
export const conPiano = (settings, nome) => ({ ...settings, piano: (nome && settings.perConto?.[chiave(nome)]?.piano) || settings.piano });
export function salvaConto(settings, nome, patch) {
  if (!nome) return patch;
  const k = chiave(nome);
  return { perConto: { ...settings.perConto, [k]: { ...settings.perConto?.[k], ...patch } } };
}
