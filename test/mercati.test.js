import test from 'node:test';
import assert from 'node:assert/strict';
import { raggruppa, senzaMercati } from '../js/mercati.js';
import { mercato } from './aiuto.js';

test('raggruppa: le scelte della stessa partita finiscono in un solo gruppo, divise per mercato', () => {
  const g = raggruppa([
    mercato('over25', 'Over/Under', 'Over 2.5'),
    mercato('gg', 'Goal/No Goal', 'Goal'),
    mercato('under25', 'Over/Under', 'Under 2.5'),
  ]);
  assert.equal(g.length, 1);
  assert.equal(g[0].evento, 'Inter - Milan');
  assert.equal(g[0].n, 3);
  assert.deepEqual(g[0].mercati.map((m) => [m.nome, m.scelte.map((c) => c.selezione)]),
    [['Over/Under', ['Over 2.5', 'Under 2.5']], ['Goal/No Goal', ['Goal']]]);
});

test('raggruppa: stesse squadre in giorni diversi restano due partite', () => {
  const g = raggruppa([
    mercato('gg', 'Goal/No Goal', 'Goal'),
    mercato('gg', 'Goal/No Goal', 'Goal', { quando: '2030-02-01T20:45' }),
  ]);
  assert.equal(g.length, 2);
});

test('raggruppa: il risultato della partita non è quello dei corner o del primo tempo', () => {
  const [g] = raggruppa([
    mercato('corner_o', 'Corner', 'Over 9.5 corner', { risultato: '11 corner', esito: 'won' }),
    mercato('pt_o05', 'Primo tempo', 'Over 0.5 1T', { risultato: '2-1 (1T 1-0)', esito: 'won' }),
    mercato('gg', 'Goal/No Goal', 'Goal', { risultato: '2-1', esito: 'won' }),
  ]);
  assert.equal(g.risultato, '2-1');
});

test('senzaMercati: toglie solo i mercati e non tocca il documento originale', () => {
  const doc = { versione: 1, progetti: { betwin: { pronostici: [1] }, mercati: { pronostici: [2] } } };
  assert.deepEqual(senzaMercati(doc), { versione: 1, progetti: { betwin: { pronostici: [1] } } });
  assert.ok(doc.progetti.mercati);
  assert.equal(senzaMercati(null), null);
});
