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

const unita = (p) => Object.fromEntries(p.rows.map((r) => [r.g.id, r.u]));

test('le giocate poco convenienti restano nel piano con la puntata minima', () => {
  const senzaQuota = g('noq', { quota: null, valore: null, unita: 0.5, senza_valore: true });
  const p = LAB.pianoPuntate([g('ok'), NEGATIVA, VOLLEY, senzaQuota], opt({ budget: 0 }), 100);
  assert.deepEqual(unita(p), { ok: 2, neg: 0.5, vol: 0.5, noq: 0.5 });
  assert.deepEqual(p.rows.map((r) => r.stake), [6, 1.5, 1.5, 1.5]);
});

test('valore sotto 1: puntata minima anche se il motore assegna ancora 1 unità', () => {
  const p = LAB.pianoPuntate([g('a', { valore: 0.97, unita: 1 }), g('b', { valore: 1, unita: 1.5 })], opt(), 100);
  assert.deepEqual(unita(p), { a: 0.5, b: 1.5 });
});

test('quota stimata: puntata minima anche con valore alto', () => {
  assert.deepEqual(unita(LAB.pianoPuntate([{ ...VOLLEY, valore: 1.2, unita: 2 }], opt(), 100)), { vol: 0.5 });
});

test('chi spegne "Includi le giocate poco convenienti" le toglie tutte dal piano', () => {
  const p = LAB.pianoPuntate([g('ok'), NEGATIVA, VOLLEY], opt({ includeNoValue: false }), 100);
  assert.deepEqual(unita(p), { ok: 2 });
  assert.equal(p.escluse, 2);
});

function avvia(giocate, deps = {}) {
  const salvate = [];
  const lab = { piano: { giorno: '2026-12-08', fasce: { fascia_2: 1.05, fascia_15: 1, fascia_1: 0.95 }, giocate } };
  LAB.init({
    lab: () => lab, settings: () => ({}), bankroll: () => 100, getBets: () => [], isRegistered: () => false, conto: () => '', contoSeg: () => '',
    esc: (s) => String(s ?? ''), money: (v) => `${v.toFixed(2)} €`, fmtOdds: (q) => q.toFixed(2),
    project: (p) => ({ label: p, color: '#000' }), fromParams: (q) => ({ stake: q.get('stake') }),
    saveBet: (b) => salvate.push(b), openSignal: (b) => salvate.push(b), toast: () => {}, ...deps,
  });
  return { lab, salvate };
}

test('la pagina segnala le poco convenienti, con la quota da cui conviene e il pulsante', () => {
  const { lab } = avvia([g('ok'), NEGATIVA, VOLLEY]);
  const html = LAB.renderPiano(lab);
  assert.match(html, /2 giocate poco convenienti/);
  assert.match(html, /class="lab-tag">poco conveniente</);
  assert.match(html, /class="lab-tag">quota stimata</);
  assert.match(html, /conviene da quota <b>1\.18<\/b>/);
  for (const id of ['ok', 'neg', 'vol']) assert.match(html, new RegExp(`data-id="${id}"`));
  assert.equal(html.match(/lab-row novalue/g).length, 2);
});

test('senza giocate poco convenienti non c\'è nessun avviso', () => {
  const { lab } = avvia([g('ok')]);
  assert.doesNotMatch(LAB.renderPiano(lab), /giocat[ae] poco convenient[ei] con/);
});

test('"Registra tutte" avvisa delle poco convenienti e lascia a mano le quote stimate', () => {
  const { salvate } = avvia([g('ok'), NEGATIVA, VOLLEY]);
  let testo = '';
  globalThis.confirm = (t) => { testo = t; return true; };
  LAB.actions['lab-reg-all']();
  assert.match(testo, /1 è poco conveniente/);
  assert.deepEqual(salvate.map((b) => [b.stake, b.tags]), [['6', 'piano 2 u'], ['1.5', 'piano 0,5 u']]);
  LAB.actions['lab-reg']({ dataset: { id: 'vol' } });
  assert.deepEqual([salvate[2].stake, salvate[2].tags], ['1.5', 'piano 0,5 u']);
});

test('piano su un conto: bankroll e unità suoi, senza le giocate registrate altrove', () => {
  const reg = { Sisal: ['a'], Bet365: ['b'] };
  const { lab, salvate } = avvia([g('a'), g('b'), g('c')], {
    conto: () => 'Sisal', bankroll: (c) => (c === 'Sisal' ? 50 : 1000), settings: () => ({ piano: { unitMode: 'pct', unit: 2, budget: 0, live: 0 } }),
    getBets: (c) => (c ? reg[c] : [...reg.Sisal, ...reg.Bet365]), isRegistered: (x, bets) => bets.includes(x.id),
  });
  const html = LAB.renderPiano(lab);
  assert.match(html, /1 giocata del piano già registrata su un altro conto/);
  assert.doesNotMatch(html, /Partita b/);
  globalThis.confirm = () => true;
  LAB.actions['lab-reg-all']();
  assert.deepEqual(salvate.map((b) => [b.bookmaker, b.stake]), [['Sisal', '2']]);
});

test('segnale live: riserva e puntate live contate sul conto della scommessa', () => {
  const oggi = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const live = { strategy: 'live', date: oggi, stake: 6 };
  const { lab } = avvia([], { getBets: (c) => (c === 'Sisal' ? [] : [live]) });
  lab.live = { min_n: 1, tassi: [{ info: null, chiave: 'over', da: null, n: 50, p_min: 60 }] };
  const ctx = { info: 'x', chiave: 'over', minuto: 50 };
  assert.equal(LAB.liveStake(ctx, 2, 0, 'Sisal').amount, 6);
  assert.equal(LAB.liveStake(ctx, 2, 0, 'Bet365').amount, 0);
});
