import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as LAB from '../js/laboratorio.js';

const opt = (o = {}) => ({ ...LAB.DEFAULT_PIANO, ...o });
const g = (id, o = {}) => ({
  id, progetto: 'betwin', tipo: 'singola', evento: `Partita ${id}`, mercato: '1X2', selezione: '1', inizio: '2026-12-08T20:45',
  quota: 2, stimata: false, prob: 60, prob_cal: 60, valore: 1.2, quota_min: 1.67, unita: 2, senza_valore: false, motivi: [], ...o,
});
const NEGATIVA = g('neg', { quota: 1.4, valore: 0.84, unita: 0.5, senza_valore: true });
// come la pubblica il motore di prima: 1 unità con la quota ricavata dal modello
const VOLLEY = g('vol', { progetto: 'volleybet', quota: 1.15, stimata: true, valore: 0.977, unita: 1, quota_min: 1.18 });
const ids = (list) => list.map((x) => (x.g || x).id);

test('nessuna puntata con valore atteso negativo, senza quota o con quota stimata', () => {
  const senzaQuota = g('noq', { quota: null, valore: null, unita: 0.5, senza_valore: true });
  const p = LAB.pianoPuntate([g('ok'), NEGATIVA, VOLLEY, senzaQuota], opt(), 100);
  assert.deepEqual(ids(p.rows), ['ok']);
  assert.deepEqual(ids(p.escluse), ['neg', 'vol', 'noq']);
  assert.equal(p.total, 6);
});

test('valore sotto 1 escluso anche se il motore assegna ancora 1 unità', () => {
  const p = LAB.pianoPuntate([g('a', { valore: 0.97, unita: 1 }), g('b', { valore: 1, unita: 1.5 })], opt(), 100);
  assert.deepEqual(ids(p.rows), ['b']);
});

test('quota stimata esclusa anche con valore alto', () => {
  assert.equal(LAB.pianoPuntate([{ ...VOLLEY, valore: 1.2, unita: 2 }], opt(), 100).rows.length, 0);
});

test('0 unità non diventano la puntata minima', () => {
  const p = LAB.pianoPuntate([g('a', { valore: 1, unita: 0 })], opt(), 100);
  assert.equal(p.rows.length, 0);
  assert.equal(p.total, 0);
});

test('la vecchia impostazione "includi senza valore" salvata non riapre le puntate', () => {
  const o = LAB.pianoOpts({ piano: { includeNoValue: true, budget: 18, live: 6 } });
  assert.equal(LAB.pianoPuntate([NEGATIVA], o, 100).rows.length, 0);
});

test('le escluse non consumano il numero massimo di giocate', () => {
  const p = LAB.pianoPuntate([NEGATIVA, VOLLEY, g('a'), g('b')], opt({ maxBets: 1 }), 100);
  assert.deepEqual(ids(p.rows), ['a']);
  assert.equal(p.tagliate, 1);
});

function avvia(giocate) {
  const salvate = [];
  const lab = { piano: { giorno: '2026-12-08', fasce: { fascia_2: 1.05, fascia_15: 1, fascia_1: 0.95 }, giocate } };
  LAB.init({
    lab: () => lab, settings: () => ({}), bankroll: () => 100, getBets: () => [], isRegistered: () => false,
    esc: (s) => String(s ?? ''), money: (v) => `${v.toFixed(2)} €`, fmtOdds: (q) => q.toFixed(2),
    project: (p) => ({ label: p, color: '#000' }), fromParams: (q) => ({ stake: q.get('stake') }),
    saveBet: (b) => salvate.push(b), openSignal: (b) => salvate.push(b), toast: () => {},
  });
  return { lab, salvate };
}

test('la pagina mostra le escluse a parte, con la quota minima e senza pulsante', () => {
  const { lab } = avvia([g('ok'), NEGATIVA, VOLLEY]);
  const html = LAB.renderPiano(lab);
  assert.match(html, /2 giocate senza puntata/);
  assert.match(html, /da quota <b>1\.18<\/b>/);
  assert.match(html, /data-id="ok"/);
  assert.doesNotMatch(html, /data-id="(neg|vol)"/);
  assert.doesNotMatch(html, /includeNoValue/);
});

test('"Registra" e "Registra tutte" saltano le escluse', () => {
  const { salvate } = avvia([g('ok'), NEGATIVA, VOLLEY]);
  globalThis.confirm = () => true;
  LAB.actions['lab-reg-all']();
  assert.deepEqual(salvate.map((b) => b.stake), ['6']);
  LAB.actions['lab-reg']({ dataset: { id: 'neg' } });
  assert.equal(salvate.length, 1);
});
