import test from 'node:test';
import assert from 'node:assert/strict';
import * as SIS from '../js/sistema.js';
import * as C from '../js/calc.js';
import { fromParams } from '../js/signals.js';

const e = (selection, odds, status = 'pending', market = '') => ({ market, selection, odds, status });
const p = (event, ...esiti) => ({ event, score: '', esiti });
const vicino = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} diverso da ${b}`);
const M4 = '2-2/2-3/3-2/3-3';

test('colonne, spesa e fisse', () => {
  const s = { colonna: 0.05, partite: [p('A - B', e('1', 2), e('X', 3), e('Goal', 1.8)), p('C - D', e('1', 2), e('2', 3)), p('E - F', e('1X', 1.3))] };
  assert.equal(SIS.colonne(s), 6);
  assert.equal(SIS.spesa(s), 0.3);
  assert.equal(SIS.descrizione(s), '3 partite · 6 colonne · 1 fissa');
});

test('esce: mercati riconosciuti, corner e nomi sconosciuti', () => {
  const x = (selection, i, j, market = '', c = null) => SIS.esce({ selection, market }, 'Inter - Milan', i, j, c);
  assert.equal(x('Over 2.5', 2, 1), true); assert.equal(x('Under 2,5', 2, 1), false);
  assert.equal(x('1X', 1, 1), true); assert.equal(x('Milan', 0, 1), true); assert.equal(x('Inter', 0, 1, '1X2'), false);
  assert.equal(x('No Goal', 2, 0), true); assert.equal(x('Goal', 2, 0, 'Goal/No goal'), false);
  assert.equal(x(M4, 3, 2, 'Multi esiti 4'), true); assert.equal(x('4-4/Altro', 5, 0), true); assert.equal(x('2-1', 1, 2), false);
  assert.equal(x('Multigol 2-4', 3, 1), true); assert.equal(x('1-3', 1, 1, 'Multigol'), true); assert.equal(x('1-3', 1, 1), false);
  assert.equal(x('Over 9.5 corner', 5, 5), null); assert.equal(x('Over 9.5 corner', 0, 0, 'Corner', 11), true);
  assert.equal(x('Over 1.5', 3, 0, 'Primo tempo'), null); assert.equal(x('Segna Lautaro', 1, 0), null); assert.equal(x('constructor', 1, 0), null);
});

test('il risultato segna gli esiti e lascia stare i corner', () => {
  const r = SIS.daRisultato(p('A - B', e('Over 2.5', 1.8), e(M4, 6), e('Over 9.5 corner', 1.9)), '2-2');
  assert.deepEqual(r.map((x) => x.status), ['won', 'won', 'pending']);
  assert.deepEqual(SIS.daRisultato(p('A - B', e('1', 2)), '2-').map((x) => x.status), ['pending']);
  assert.deepEqual(SIS.daRisultato(p('A - B', e('1', 2, 'won'), e('Over 9.5 corner', 2, 'won')), '').map((x) => x.status), ['pending', 'won']);
});

test('incasso: somma delle quote uscite per partita, uguale al conto colonna per colonna', () => {
  const s = { colonna: 0.5, partite: [p('A - B', e('Goal', 1.8, 'won'), e(M4, 6, 'won'), e('No Goal', 2, 'lost')), p('C - D', e('1', 2, 'won'), e('X', 3, 'lost'))] };
  assert.equal(SIS.stato(s), 'won');
  assert.equal(SIS.colonneVinte(s), 2);
  vicino(SIS.incasso(s), 0.5 * 1.8 * 2 + 0.5 * 6 * 2);
  vicino(SIS.incasso(s, true), 0.5 * (1.8 * 2 - 1) + 0.5 * (6 * 2 - 1));
});

test('partita annullata: tutte le sue colonne valgono quota 1; tutto annullato e\' un rimborso', () => {
  const s = { colonna: 1, partite: [p('A - B', e('1', 2, 'void'), e('X', 3, 'void')), p('C - D', e('1', 2, 'won'), e('X', 3, 'lost'))] };
  assert.equal(SIS.incasso(s), 4); // due colonne da 1 euro a quota 2
  const v = { colonna: 1, partite: [p('A - B', e('1', 2, 'void'), e('X', 3, 'void')), p('C - D', e('1', 2, 'void'))] };
  assert.equal(SIS.stato(v), 'void');
  assert.equal(SIS.incasso(v), SIS.spesa(v));
});

test('stato: perso appena una partita non ha piu\' pronostici, anche con altre da giocare', () => {
  const aperta = p('C - D', e('1', 2));
  assert.equal(SIS.stato({ colonna: 1, partite: [p('A - B', e('1', 2, 'lost'), e('X', 3, 'lost')), aperta] }), 'lost');
  assert.equal(SIS.stato({ colonna: 1, partite: [p('A - B', e('1', 2, 'won'), e('X', 3, 'lost')), aperta] }), 'pending');
});

test('incasso massimo: i pronostici che si escludono non si sommano, e scende con gli esiti', () => {
  const s = { colonna: 1, partite: [p('A - B', e('Goal', 1.8), e(M4, 6), e('No Goal', 2)), p('C - D', e('1', 2), e('X', 3))] };
  vicino(SIS.incassoMassimo(s), 7.8 * 3);
  vicino(SIS.incassoMassimo(s, true), 7.8 * 3 - 2);
  s.partite[1].esiti[0].status = 'won'; s.partite[1].esiti[1].status = 'lost';
  vicino(SIS.incassoMassimo(s), 7.8 * 2);
  vicino(SIS.incassoMassimo({ colonna: 1, partite: [p('A - B', e('Over 9.5 corner', 2), e('Under 9.5 corner', 1.8))] }), 2);
});

test('colonna migliore: il biglietto che paga di piu\' da solo, come la vincita massima di Sisal', () => {
  // sistema vero del 27/12/2026: Sisal indica 10,06 euro
  const s = { colonna: 0.05, partite: [
    p('A - B', e('Multigol 3-5', 1.8), e('Under 2.5', 2.25)), p('C - D', e('Multigol 3-5', 1.75), e('1-0/2-0/2-1', 3.4), e('3-1/3-2/4-1/4-2', 4.8)),
    p('E - F', e('Multigol 3-6', 1.65), e('0-0/1-1/0-1/1-0', 3), e('1-1/2-1/1-2/2-2', 2.75)), p('G - H', e('Multigol 2-4', 1.52), e('2-0/3-0/4-0', 4.5), e('Under 1.5', 3.75)), p('I - L', e('2', 1.38))] };
  assert.equal(SIS.colonnaMigliore(s).toFixed(2), '10.06');
  assert.equal(SIS.incassoMassimo(s).toFixed(2), '35.20');
  s.partite[0].esiti[1].status = 'lost';
  vicino(SIS.colonnaMigliore(s), 0.05 * 1.8 * 4.8 * 3 * 4.5 * 1.38);
});

test('betProfit: colonne vinte meno la spesa, vincita scritta a mano, bonus e statistiche', () => {
  const sistema = { colonna: 1, partite: [p('A - B', e('1', 1.5, 'won'), e('X', 3, 'lost')), p('C - D', e('1', 1.2, 'won'), e('X', 3, 'lost'))] };
  const b = { status: 'won', stake: 4, odds: 9, sistema, payout: '' };
  vicino(C.betProfit(b), 1.8 - 4); // vinta, ma in perdita
  vicino(C.betProfit({ ...b, payout: 1.8 }), 1.8 - 4);
  vicino(C.betBonus({ ...b, payout: 2 }), 0.2);
  vicino(C.betProfit({ ...b, freebet: true }), 0.8);
  assert.equal(C.betProfit({ ...b, status: 'lost' }), -4);
  const r = C.summarize([b, { status: 'won', stake: 1, odds: 2 }]);
  assert.equal(r.avgOdds, 2);
  vicino(r.profit, -2.2 + 1);
});

test('link: il sistema arriva con partite, pronostici, quote stimate e puntata a colonna', () => {
  const sis = [{ e: 'A - B', q: '2026-12-27 15:00', p: [{ m: 'Over/Under', s: 'Over 2.5', o: 1.8 }, { m: 'Multi esiti 4', s: M4, o: 6, x: 1 }] }, { e: 'C - D', p: [{ m: '1X2', s: '1', o: 0 }] }];
  const x = fromParams(new URLSearchParams({ src: 'pronos', col: '0.05', sis: JSON.stringify(sis) }));
  assert.equal(x.sistema.colonna, 0.05);
  assert.equal(x.sistema.partite.length, 2);
  assert.deepEqual(x.sistema.partite[0].esiti[1], { market: 'Multi esiti 4', selection: M4, odds: 6, stimata: true, status: 'pending' });
  assert.equal(x.sistema.partite[1].esiti[0].odds, '');
  assert.equal(fromParams(new URLSearchParams({ sis: '[{"e":"A - B","p":[]}]' })).sistema, undefined);
  assert.equal(fromParams(new URLSearchParams({ sis: 'boh' })).sistema, undefined);
});

test('8 pareggi a gruppi di 4: 70 colonne, persa solo con 5 pareggi mancati', () => {
  const s = (vinti, persi) => ({ colonna: 0.1, taglia: 4, partite: Array.from({ length: 8 }, (_, k) => p(`P${k} - Q`, e('X', 3, k < vinti ? 'won' : k < vinti + persi ? 'lost' : 'pending', '1X2'))) });
  assert.deepEqual([SIS.colonne(s(0, 0)), SIS.spesa(s(0, 0)), SIS.descrizione(s(0, 0))], [70, 7, '8 partite · a gruppi di 4 · 70 colonne']);
  assert.deepEqual([s(3, 4), s(3, 5), s(5, 3)].map(SIS.stato), ['pending', 'lost', 'won']);
  assert.equal(SIS.colonneVinte(s(5, 3)), 5);
  vicino(SIS.incasso(s(5, 3)), 0.1 * 5 * 81);
});

test('a coppie: colonne, stato e incasso uguali al conto coppia per coppia', () => {
  const s = (...stati) => ({ colonna: 0.5, taglia: 2, partite: stati.map((x, k) => p(`P${k} - Q`, e('X', [3, 3.2, 3.4, 3.5][k], x, '1X2'))) });
  const aperto = s('pending', 'pending', 'pending', 'pending');
  assert.deepEqual([SIS.colonne(aperto), SIS.spesa(aperto), SIS.descrizione(aperto)], [6, 3, '4 partite · a coppie · 6 colonne']);
  vicino(SIS.colonnaMigliore(aperto), 0.5 * 3.4 * 3.5);
  vicino(SIS.incassoMassimo(aperto), 0.5 * (3 * 3.2 + 3 * 3.4 + 3 * 3.5 + 3.2 * 3.4 + 3.2 * 3.5 + 3.4 * 3.5));
  // un pareggio mancato non chiude niente; tre si'
  assert.deepEqual([['lost', 'pending', 'pending', 'pending'], ['lost', 'lost', 'won', 'pending'], ['lost', 'lost', 'lost', 'pending'], ['won', 'won', 'lost', 'lost'], ['lost', 'lost', 'lost', 'won'], ['void', 'void', 'void', 'void']]
    .map((x) => SIS.stato(s(...x))), ['pending', 'pending', 'lost', 'won', 'lost', 'void']);
  const due = s('won', 'won', 'lost', 'lost'), tre = s('won', 'won', 'won', 'lost');
  assert.deepEqual([SIS.colonneVinte(due), SIS.colonneVinte(tre)], [1, 3]);
  vicino(SIS.incasso(due), 4.8);
  vicino(SIS.incasso(due, true), 4.3);
  vicino(SIS.incasso(tre), 0.5 * (3 * 3.2 + 3 * 3.4 + 3.2 * 3.4));
  vicino(SIS.incasso(s('won', 'void', 'lost', 'lost')), 1.5); // annullata = quota 1
  vicino(C.betProfit({ status: 'won', stake: 3, odds: 9, sistema: due }), 1.8);
});

test('a coppie dal link: su=2, ignorato se non e\' minore delle partite', () => {
  const sis = JSON.stringify(['A - B', 'C - D', 'E - F'].map((x) => ({ e: x, p: [{ m: '1X2', s: 'X', o: 3.2 }] })));
  const leggi = (su) => fromParams(new URLSearchParams({ sis, col: '0.5', ...(su ? { su } : {}) })).sistema;
  assert.equal(SIS.colonne(leggi('2')), 3);
  for (const su of ['', '3', '9', 'x']) assert.deepEqual([leggi(su).taglia, SIS.colonne(leggi(su))], [undefined, 1]);
});
