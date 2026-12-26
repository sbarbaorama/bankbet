import test from 'node:test';
import assert from 'node:assert/strict';
import * as CO from '../js/conti.js';
import * as C from '../js/calc.js';

const vicino = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} diverso da ${b}`);
const bet = (bookmaker, status, date, stake = 10, odds = 2) => ({ bookmaker, status, date, stake, odds });
const dati = () => ({
  settings: {}, transactions: [
    { type: 'deposit', amount: 100, bookmaker: 'Bet365', date: '2026-12-01' },
    { type: 'deposit', amount: 50, bookmaker: 'Sisal', date: '2026-12-01' },
    { type: 'transfer', amount: 20, from: 'Bet365', to: 'Sisal', date: '2026-12-02' },
    { type: 'withdrawal', amount: 5, bookmaker: 'Sisal', date: '2026-12-03' },
  ],
  bets: [bet('Bet365', 'won', '2026-12-04'), bet('Sisal', 'lost', '2026-12-05'), bet('sisal ', 'pending', '2026-12-06', 3), bet('Bet365', 'lost', '2026-12-06')],
});

test('conti: saldo e disponibile separati, il nome non distingue maiuscole e spazi', () => {
  const [a, b, ...altri] = CO.conti(dati());
  assert.equal(altri.length, 0);
  assert.deepEqual([a.name, a.balance, a.available], ['Bet365', 80, 80]);
  assert.deepEqual([b.name, b.balance, b.available, b.bets], ['Sisal', 55, 52, 2]);
});

test('soloConto: la serie del bankroll finisce sul saldo del conto, trasferimenti compresi', () => {
  const d = dati();
  for (const a of CO.conti(d)) {
    const s = CO.soloConto(d, a.name);
    vicino(C.bankrollSeries(s.bets, s.transactions).points.at(-1).value, a.balance);
    vicino(s.transactions.reduce((x, t) => x + CO.txDelta(t), 0), a.cash);
  }
  assert.equal(CO.soloConto(d, ''), d);
  assert.equal(d.transactions[2].type, 'transfer'); // l'originale non cambia
});

test('soloConto: scommesse e movimenti senza conto stanno in Non assegnato', () => {
  const d = { bets: [bet('', 'won', '2026-12-04')], transactions: [{ type: 'deposit', amount: 30, date: '2026-12-01' }] };
  const s = CO.soloConto(d, CO.NO_ACCOUNT);
  assert.equal(s.bets.length + s.transactions.length, 2);
  assert.equal(CO.conti(d)[0].balance, 40);
});

test('confronto e linee: periodo, somma uguale al totale, stesse date per tutti', () => {
  const d = dati();
  const g = CO.confronto(d);
  vicino(g.reduce((a, x) => a + x.profit, 0), C.summarize(d.bets).profit);
  assert.deepEqual(CO.confronto(d, '2026-12-05').map((x) => x.profit), [-10, -10]);
  const l = CO.lineeProfitto(g);
  assert.deepEqual(l.map((x) => x.points.map((p) => p.y)), [[0, 10, 10, 0], [0, 0, -10, -10]]);
  assert.deepEqual(l[0].points.map((p) => p.x), l[1].points.map((p) => p.x));
  assert.deepEqual(CO.lineeProfitto([]), []);
});

test('contiPropri: serve un movimento sul conto, altrimenti vale il totale', () => {
  const d = dati();
  d.bets.push(bet('Betflag', 'won', '2026-12-07'));
  d.transactions.push({ type: 'deposit', amount: 10, date: '2026-12-07' });
  assert.deepEqual(CO.contiPropri(d).map((a) => a.name), ['Bet365', 'Sisal']);
  assert.equal(CO.contoProprio(d, 'SISAL'), 'Sisal');
  assert.equal(CO.contoProprio(d, 'Betflag') + CO.contoProprio(d, '') + CO.contoProprio(d, CO.NO_ACCOUNT), '');
});

test('impostazioni per conto: il piano parte da quello comune, i limiti no', () => {
  let s = { dailyStopLoss: 20, piano: { unit: 3 } };
  assert.equal(CO.conPiano(s, 'Sisal').piano.unit, 3);
  assert.equal(CO.limitiDi(s, 'Sisal').dailyStopLoss, undefined);
  s = { ...s, ...CO.salvaConto(s, 'Sisal', { piano: { unit: 1 } }) };
  s = { ...s, ...CO.salvaConto(s, 'sisal', { dailyStopLoss: 5 }) };
  s = { ...s, ...CO.salvaConto(s, 'Bet365', { monthlyGoal: 9 }) };
  assert.deepEqual([CO.conPiano(s, 'SISAL').piano.unit, CO.conPiano(s, 'Bet365').piano.unit, CO.conPiano(s, '').piano.unit], [1, 3, 3]);
  assert.deepEqual([CO.limitiDi(s, 'Sisal').dailyStopLoss, CO.limitiDi(s, '').dailyStopLoss], [5, 20]);
});
