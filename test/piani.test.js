import test from 'node:test';
import assert from 'node:assert/strict';
import { statoPiano, daPronos } from '../js/piani.js';

const b = (status, stake = 10, odds = 2, x = {}) => ({ status, stake, odds, ...x });

test('piano di Pronos: cassa, utile e storia vengono dalle scommesse collegate', () => {
  const p = { da: 'pronos', capital: 100 };
  const s = statoPiano(p, [b('won'), b('lost', 5), b('void'), b('pending', 7), b('cashout', 10, 2, { payout: 4 })]);
  assert.deepEqual([s.profit, s.capital, s.inGioco, s.history.join(''), s.status], [-1, 99, 7, 'WLVL', 'active']);
  assert.ok(daPronos(p) && !daPronos({}) && !daPronos(null));
});

test('piano di Pronos: stato', () => {
  assert.deepEqual(['', 'preso', 'salvo', 'perso', 'fermo', 'finito'].map((stato) => statoPiano({ stato }, []).status), ['active', 'won', 'won', 'lost', 'stopped', 'stopped']);
  assert.equal(statoPiano({ stato: 'preso', closed: true }, []).status, 'closed');
});
