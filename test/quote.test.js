// Le quote con 3 decimali: quelle mandate da Pronos e il totale della multipla.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtOdds, round3, legsOdds, standardPayout } from '../js/calc.js';
import { fromParams } from '../js/signals.js';

const legs = [{ e: 'A - B', m: '1X2', s: '1', o: 1.255 }, { e: 'C - D', m: '1X2', s: '1', o: 1.333 }, { e: 'E - F', m: '1X2', s: '2', o: 1.855 }];

test('una quota si scrive con 2 decimali, o 3 quando il terzo serve', () => {
  assert.deepEqual([1.855, 1.85, 2, 1.005, '3.1', 12.3456].map(fmtOdds), ['1,855', '1,85', '2,00', '1,005', '3,10', '12,346']);
});

test('la multipla arriva con 3 decimali, anche quando il totale si calcola qui', () => {
  for (const odds of ['3.103', '']) {
    const p = fromParams(new URLSearchParams({ src: 'pronos', ev: 'Multipla', odds, legs: JSON.stringify(legs) }));
    assert.equal(p.odds, 3.103);
    assert.deepEqual(p.legs.map((l) => l.odds), [1.255, 1.333, 1.855]);
    assert.equal(round3(legsOdds(p.legs)), 3.103);
  }
  assert.equal(standardPayout({ status: 'won', stake: 10, odds: 3.103 }), 31.03);
});
