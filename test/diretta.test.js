process.env.TZ = 'Europe/Rome';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/diretta.js';

const gol = (t, min, extra = {}) => ({ type: { text: 'Goal' }, clock: { displayValue: min }, team: { id: t }, scoringPlay: true, athletesInvolved: [{ shortName: 'Rossi' }], ...extra });
const ev = (id, casa, osp, date, nome, stato, clock, period, punti, { corner = [0, 0], details = [], comp = '' } = {}) => ({
  id, date, competitions: [{ altGameNote: comp, details, status: { displayClock: clock, period, type: { name: nome, state: stato } },
    competitors: [['home', casa, '1', 0], ['away', osp, '2', 1]].map(([homeAway, displayName, tid, k]) => ({ homeAway, score: String(punti[k]), team: { id: tid, displayName }, statistics: [{ name: 'wonCorners', displayValue: String(corner[k]) }] })) }],
});
const calcio = (...l) => D.daEspn({ events: l }, 'Calcio');
const sera = '2026-12-29T19:45Z';
const live = (punti, extra = {}, nome = 'STATUS_SECOND_HALF', clock = "60'", period = 2) => calcio(ev('9', 'Inter', 'Milan', sera, nome, 'in', clock, period, punti, extra))[0];
const come = (selection, p, market = '') => { const a = D.andamento({ market, selection, status: 'pending' }, 'Inter - Milan', 'Calcio', p); return [a.stato, a.serve].filter(Boolean).join(' | '); };

test('nomi: stessa squadra scritta in modi diversi, squadre diverse della stessa citta\'', () => {
  for (const [a, b] of [['Inter', 'Internazionale'], ['Bayern München', 'Bayern Munich'], ['Sheffield Utd', 'Sheffield United'], ['QPR', 'Queens Park Rangers'], ['Beşiktaş', 'Besiktas'], ['Arsenal W', 'Arsenal Women']]) assert.ok(D.somiglia(a, b) >= 2, `${a} = ${b}`);
  for (const [a, b] of [['Manchester City', 'Manchester United'], ['Arsenal', 'Arsenal W'], ['Barcelona', 'Barcelona II'], ['Sheffield Wednesday', 'Sheffield Utd']]) assert.equal(D.somiglia(a, b), 0, `${a} diverso da ${b}`);
  assert.deepEqual(D.squadre('Inter – Milan'), ['Inter', 'Milan']); assert.deepEqual(D.squadre('Inter vs Milan'), ['Inter', 'Milan']); assert.equal(D.squadre('Multipla'), null);
});

test('trova: donne, giorno, orario e nomi lontani', () => {
  const l = calcio(ev('1', 'Arsenal', 'Everton', sera, 'STATUS_SCHEDULED', 'pre', "0'", 0, [0, 0], { comp: "Women's Super League" }), ev('2', 'Arsenal', 'Everton', sera, 'STATUS_SCHEDULED', 'pre', "0'", 0, [0, 0]),
    ev('3', 'Vitória de Guimaraes', 'Santa Clara', '2026-12-29T17:00Z', 'STATUS_SCHEDULED', 'pre', "0'", 0, [0, 0]));
  const t = (x) => D.trova(l, { sport: 'Calcio', data: '2026-12-29', ...x })?.id;
  assert.equal(t({ evento: 'Arsenal - Everton' }), 'espn:2'); assert.equal(t({ evento: 'Arsenal W - Everton W' }), 'espn:1');
  assert.equal(t({ evento: 'Arsenal - Everton', data: '2026-12-27' }), undefined); assert.equal(t({ evento: 'Arsenal - Everton', data: '2026-12-30' }), undefined);
  assert.equal(t({ evento: 'Arsenal - Everton', data: '2026-12-27', giorni: 3 }), 'espn:2');
  assert.equal(t({ evento: 'Guimarães SC - Santa Clara', quando: '2026-12-29 18:00' }), 'espn:3');
  assert.equal(t({ evento: 'Arsenal - Everton', sport: 'Basket' }), undefined);
});

test('andamento: per ora, sicuro e quanti gol servono', () => {
  const p = live([1, 0], { corner: [4, 3] });
  assert.equal(come('Over 0.5', p), 'won'); assert.equal(come('Over 2.5', p), 'no | servono 2 gol'); assert.equal(come('Under 2.5', p), 'si | cade con 2 gol'); assert.equal(come('Under 0.5', p), 'lost');
  assert.equal(come('1', p), 'si | cade con 1 gol di Milan'); assert.equal(come('X', p, '1X2'), 'no | serve 1 gol di Milan'); assert.equal(come('2', p, 'Testa a testa'), 'no | servono 2 gol di Milan');
  assert.equal(come('Goal', p), 'no | serve 1 gol di Milan'); assert.equal(come('Goal', live([0, 0])), 'no | serve un gol per parte'); assert.equal(come('Multigol 2-4', p), 'no | serve 1 gol');
  assert.equal(come('2-1/3-1', live([3, 2])), 'lost'); assert.equal(come('Casa segna', p), 'won'); assert.equal(come('1 rimborso se pari', live([1, 1])), 'pari | cade con 1 gol'.replace('cade con', 'serve'));
  assert.equal(come('Over 9.5', p, 'Corner'), 'no | mancano 3 corner'); assert.equal(come('Under 9.5 corner', p), 'si | cade con altri 3 corner'); assert.equal(come('Over 6.5', p, 'Corner'), 'won');
  assert.equal(come('Over 4.5', p, 'Cartellini'), 'ignoto'); assert.equal(come('Inter', p, 'Prossimo gol'), 'ignoto');
  assert.equal(come('Over 2.5', undefined), 'attesa');
});

test('primo tempo, fine partita e supplementari', () => {
  assert.equal(come('Over 0.5 1T', live([0, 0], {}, 'STATUS_FIRST_HALF', "20'", 1)), 'no | serve 1 gol'); assert.equal(come('Over 0.5 1T', live([1, 0], {}, 'STATUS_FIRST_HALF', "20'", 1)), 'won');
  assert.equal(come('Over 0.5 1T', live([1, 0], { details: [gol('1', "50'")] })), 'lost'); assert.equal(come('Over 0.5', live([1, 0], { details: [gol('1', "45'+2'")] }), 'Primo tempo'), 'won'); assert.equal(come('Over 0.5 1T', live([1, 0])), 'ignoto');
  const fine = calcio(ev('9', 'Inter', 'Milan', sera, 'STATUS_FULL_TIME', 'post', "90'", 2, [1, 1]))[0];
  assert.equal(come('X', fine), 'won'); assert.equal(come('Over 2.5', fine), 'lost');
  const sup = (details) => calcio(ev('9', 'Inter', 'Milan', sera, 'STATUS_FINAL_AET', 'post', "120'", 4, [2, 1], { details }))[0];
  const p = sup([gol('1', "10'"), gol('2', "80'"), gol('1', "105'")]);
  assert.deepEqual([p.punti, p.finale], [[1, 1], [2, 1]]); assert.equal(come('X', p), 'won'); assert.equal(come('X', sup([])), 'ignoto');
  assert.equal(come('1', calcio(ev('9', 'Inter', 'Milan', sera, 'STATUS_POSTPONED', 'post', "0'", 0, [0, 0]))[0]), 'stop');
});

test('basket: vincente, over e riferimento della partita', () => {
  const l = D.daEspn({ events: [ev('77', 'Dallas Mavericks', 'Miami Heat', '2026-12-30T01:00Z', 'STATUS_IN_PROGRESS', 'in', '5:12', 3, [80, 75])] }, 'Basket');
  assert.equal(l[0].momento, '3° quarto 5:12');
  const p = D.trova(l, { evento: 'Dallas Mavericks - Miami Heat', sport: 'Basket', data: '2026-12-29' }); assert.equal(p.id, 'espn:77'); assert.equal(D.trova(l, { evento: 'x', ref: 'bb:espn-77' }).id, 'espn:77');
  const c = (selection, market = 'Over/Under') => { const a = D.andamento({ market, selection }, 'Dallas Mavericks - Miami Heat', 'Basket', p); return `${a.stato} | ${a.serve}`; };
  assert.equal(c('Miami Heat vincente (incl. suppl.)', 'Testa a testa'), 'no | sotto di 5'); assert.equal(c('Over 220.5'), 'no | mancano 66 punti'); assert.equal(c('Over 150.5'), 'won | '); assert.equal(c('Under 220.5'), 'si | regge altri 65 punti');
});

test('dati della VM: minuto, primo tempo, dato vecchio', () => {
  const doc = { giorno: '2026-12-29', aggiornato: '2026-12-29 21:00', partite: [{ id: 5, quando: '2026-12-29 20:00', partita: 'Masr - Smouha SC', stato: '2T', minuto: 52, gol: [1, 0], pt: [1, 0], letta: '21:00' }] };
  const [p] = D.daVm(doc, new Date(2026, 11, 29, 21, 5).getTime());
  assert.deepEqual([p.momento, p.fase, p.vecchia, p.tempo], ["52'", 'gioco', false, [1, 0]]); assert.equal(D.daVm(doc, new Date(2026, 11, 29, 21, 30).getTime())[0].vecchia, true); assert.deepEqual(D.daVm(null), []);
});

const due = calcio(ev('1', 'Inter', 'Milan', sera, 'STATUS_SECOND_HALF', 'in', "60'", 2, [2, 0]), ev('2', 'Roma', 'Lazio', sera, 'STATUS_SECOND_HALF', 'in', "60'", 2, [0, 0]), ev('3', 'Napoli', 'Torino', '2026-12-29T21:00Z', 'STATUS_SCHEDULED', 'pre', "0'", 0, [0, 0]));
const base = { id: 'b', date: '2026-12-29', sport: 'Calcio', status: 'pending', stake: 2 };
const leg = (event, selection, odds) => ({ event, market: '', selection, odds, status: 'pending' });

test('valuta: singola, multipla e quanto torna se finisse adesso', () => {
  const v = (b) => { const r = D.valuta({ ...base, ...b }, due); return [r.stato, r.incasso]; };
  assert.deepEqual(v({ event: 'Inter - Milan', selection: '1', market: '1X2', odds: 1.8 }), ['si', 3.6]); assert.deepEqual(v({ event: 'Inter - Milan', selection: 'Over 1.5', odds: 1.5 }), ['won', 3]);
  assert.deepEqual(v({ odds: 3, legs: [leg('Inter - Milan', '1', 1.5), leg('Roma - Lazio', 'X', 2)] }), ['si', 6]); assert.deepEqual(v({ odds: 3, legs: [leg('Inter - Milan', '1', 1.5), leg('Roma - Lazio', '1', 2)] }), ['no', 0]);
  assert.deepEqual(v({ odds: 3, legs: [leg('Inter - Milan', '1', 1.5), leg('Napoli - Torino', '1', 2)] }), ['corso', null]); assert.deepEqual(v({ odds: 3, legs: [leg('Inter - Milan', 'Under 1.5', 1.5), leg('Napoli - Torino', '1', 2)] }), ['lost', 0]);
  assert.deepEqual(v({ event: 'Napoli - Torino', selection: '1', odds: 2 }), ['attesa', null]); assert.deepEqual(v({ event: 'Inter - Milan', selection: '1', odds: 1.8, freebet: true }).map((x) => (typeof x === 'number' ? Math.round(x * 100) : x)), ['si', 160]);
});

test('valuta: sistema a coppie, la scommessa salvata non cambia', () => {
  const X = (event) => ({ event, quando: '2026-12-29 20:45', score: '', esiti: [{ market: '1X2', selection: 'X', odds: 3, status: 'pending' }] });
  const b = { ...base, sistema: { colonna: 1, taglia: 2, partite: [X('Inter - Milan'), X('Roma - Lazio'), { ...X('Napoli - Torino'), quando: '2026-12-29 22:00' }] } }, prima = JSON.stringify(b);
  assert.deepEqual([D.valuta(b, due).stato, D.valuta(b, due).incasso], ['corso', null]);
  const tre = [...due.slice(0, 2), ...calcio(ev('3', 'Napoli', 'Torino', '2026-12-29T21:00Z', 'STATUS_FULL_TIME', 'post', "90'", 2, [1, 1]))];
  assert.deepEqual([D.valuta(b, tre).stato, D.valuta(b, tre).incasso], ['si', 9]); assert.equal(JSON.stringify(b), prima);
});

test('daSeguire e perPartita: la stessa partita una volta sola', () => {
  const adesso = new Date(2026, 11, 29, 21, 0);
  const l = D.daSeguire([base, { ...base, id: 'vecchia', date: '2026-12-20' }, { ...base, id: 'chiusa', status: 'won', settledDate: '2026-12-29' }, { ...base, id: 'ieri', status: 'won', settledDate: '2026-12-28' }, { ...base, id: 'domani', date: '2026-12-30' }], adesso);
  assert.deepEqual(l.map((x) => [x.b.id, x.domani]), [['b', false], ['chiusa', false], ['domani', true]]);
  const v = [{ ...base, id: '1', event: 'Inter - Milan', selection: 'Over 2.5', market: 'Over/Under', odds: 2 }, { ...base, id: '2', odds: 4, legs: [leg('Inter - Milan', '1', 1.5), leg('Napoli - Torino', '1', 2)] }, { ...base, id: '3', event: 'Inter - Milan', selection: 'Over 2,5', market: 'Over/Under', odds: 2 }].map((b) => D.valuta(b, due));
  const p = D.perPartita(v);
  assert.deepEqual(p.map((e) => [e.evento, e.peso, e.picks.map((x) => x.bets.size)]), [['Inter - Milan', 0, [2, 1]], ['Napoli - Torino', 1, [1]]]);
});

test('perPartita: in gioco ma con tutto gia\' preso o perso va sotto quelle aperte, prima delle finite', () => {
  const g = (id, casa, punti, fine) => ev(id, casa, 'Ospite', sera, fine ? 'STATUS_FULL_TIME' : 'STATUS_SECOND_HALF', fine ? 'post' : 'in', "60'", 2, punti);
  const l = calcio(g('1', 'Lecce', [2, 0]), g('2', 'Cagliari', [1, 0]), g('3', 'Verona', [1, 1]), g('4', 'Udinese', [0, 0], true));
  const s = (id, casa, market, selection) => D.valuta({ ...base, id, event: `${casa} - Ospite`, market, selection, odds: 2 }, l);
  const p = (...v) => D.perPartita(v).map((e) => [e.evento.split(' - ')[0], e.peso]);
  const o = 'Over/Under', gg = 'Goal/No Goal';
  assert.deepEqual(p(s('a', 'Udinese', o, 'Over 1.5'), s('b', 'Lecce', o, 'Over 1.5'), s('c', 'Verona', gg, 'No Goal'), s('d', 'Cagliari', o, 'Over 1.5')), [['Cagliari', 0], ['Lecce', 3], ['Verona', 3], ['Udinese', 4]]);
  assert.deepEqual(p(s('b', 'Lecce', o, 'Over 1.5'), s('e', 'Lecce', gg, 'Goal')), [['Lecce', 0]]); // un pronostico ancora aperto la tiene in alto
});

const vb = (stato, set, punti, extra = {}) => D.daVolley({ aggiornato: '2026-12-29 20:00', ogni: 2, partite: [{ id: '10', quando: '2026-12-29 19:00', partita: 'Modena - Trento', stato, set, punti, letta: '20:00', ...extra }] }, new Date(2026, 11, 29, 20, 5).getTime())[0];
test('pallavolo: set, handicap, totali e risultato esatto', () => {
  const v = (selection, p, market = '') => { const a = D.andamento({ market, selection }, 'Modena - Trento', 'Pallavolo', p); return [a.stato, a.serve].filter(Boolean).join(' | '); };
  const p = vb('Second set', [1, 0], [[25, 20], [9, 11]]);
  assert.deepEqual([p.momento, p.fase, p.vecchia, p.punti], ['2° set', 'gioco', false, [1, 0]]);
  assert.equal(v('Modena', p, 'Testa a testa'), 'si | cade con 3 set di Trento'); assert.equal(v('Trento', p, 'Testa a testa'), 'no | servono 3 set di Trento');
  assert.equal(v('Modena -1.5 set', p, 'Handicap set'), 'si | cade con 2 set di Trento'); assert.equal(v('Trento +1.5 set', p, 'Handicap set'), 'no | servono 2 set di Trento');
  assert.equal(v('Trento -1.5 set', p, 'Handicap set'), 'no | servono 3 set di Trento');
  assert.equal(v('Over 3.5 set', p, 'Totale set'), 'no | serve 1 set di Trento'); assert.equal(v('Under 3.5 set', p, 'Totale set'), 'si | cade con 1 set di Trento');
  assert.equal(v('3-0', p, 'Risultato esatto'), 'si | cade con 1 set di Trento'); assert.equal(v('0-3', p, 'Risultato esatto'), 'lost'); assert.equal(v('3-1', p, 'Risultato esatto'), 'no | servono 2 set di Modena e 1 di Trento');
  assert.equal(v('Over 180.5', p, 'Totale punti'), 'no | mancano 116 punti'); assert.equal(v('Under 180.5 punti', p), 'si | regge altri 115 punti'); assert.equal(v('Over 60.5', p, 'Totale punti'), 'won');
  assert.equal(v('Primo set Modena', p, 'Primo set'), 'ignoto');
  // in parita' decide il set in corso; se anche quello e' pari non si dice
  assert.equal(v('Modena', vb('Third set', [1, 1], [[25, 20], [20, 25], [8, 6]])), 'si | cade con 2 set di Trento'); assert.equal(v('Modena', vb('First set', [0, 0], [[4, 4]])), 'bilico | servono 3 set di Modena');
  assert.equal(v('Over 3.5 set', vb('Third set', [1, 1], [[25, 20], [20, 25], [0, 0]])), 'won');
  const fine = vb('Finished', [3, 1], [[25, 20], [20, 25], [25, 10], [25, 22]]);
  assert.equal(v('3-1', fine), 'won'); assert.equal(v('Over 172.5', fine, 'Totale punti'), 'lost'); assert.equal(v('Modena -1.5 set', fine), 'won');
  assert.equal(v('Modena', vb('Finished', [3, 2], [[25, 20]])), 'ignoto'); assert.equal(v('Modena', vb('Postponed', null, [])), 'stop');
  assert.equal(vb('First set', [0, 0], [[4, 4]], { letta: '19:40' }).vecchia, true);
});

test('pallavolo in una schedina: riferimento, incasso e parita\'', () => {
  const b = { id: 'b', date: '2026-12-29', sport: 'Pallavolo', status: 'pending', event: 'Modena - Trento', ref: 'vb:10', market: 'Testa a testa', selection: 'Modena', odds: 1.5, stake: 10 };
  const v = D.valuta(b, [], [vb('Second set', [1, 0], [[25, 20], [9, 11]])]);
  assert.deepEqual([v.stato, v.incasso], ['si', 15]);
  assert.equal(D.valuta({ ...b, ref: '' }, [], [vb('First set', [0, 0], [[4, 4]])]).stato, 'corso');
  assert.equal(D.valuta({ ...b, ref: 'vb:99' }, [], [vb('First set', [0, 0], [[4, 4]])]).stato, 'attesa');
});

test('perPartita: un pronostico e\' di prova solo se non sta in nessuna scommessa vera', () => {
  const b = (id, prova) => D.valuta({ id, prova, date: '2026-12-29', sport: 'Calcio', status: 'pending', event: 'Inter - Milan', market: '1X2', selection: '1', odds: 2, stake: 1 }, [live([1, 0])]);
  const p = (...l) => D.perPartita(l)[0].picks[0].prova;
  assert.deepEqual([p(b('a', true)), p(b('a', true), b('b')), p(b('b'), b('a', true))], [true, false, false]);
});

// 29/12/2026: in una multipla mista la pallavolo Madalena - Sporting CP (ore 22) mostrava il punteggio del calcio Benfica - Sporting CP.
test('multipla mista: la pallavolo non prende il punteggio del calcio', () => {
  const partite = calcio(ev('5', 'Benfica', 'Sporting CP', '2026-12-29T21:00Z', 'STATUS_FIRST_HALF', 'in', "30'", 1, [0, 1]), ev('6', 'Wrexham', 'Blackburn Rovers', '2026-12-29T19:45Z', 'STATUS_FULL_TIME', 'post', "90'", 2, [0, 1]));
  const leg = (event, market, selection, extra = {}) => ({ event, market, selection, odds: 1.2, status: 'pending', ref: '', ...extra });
  const bet = (...legs) => ({ id: 'm', date: '2026-12-29', sport: 'Misto', odds: 1.46, stake: 5, status: 'lost', settledDate: '2026-12-29', legs });
  const e = D.elenco();
  e.metti('Madalena - Sporting CP', '2026-12-29T22:00', 'Pallavolo');
  e.metti('Benfica - Sporting CP', '2026-12-29T22:00', 'Calcio'); e.metti('Benfica - Sporting CP', '2026-12-29T19:00', 'Pallavolo');
  const volley = [{ id: 'vb:1', sport: 'Pallavolo', casa: 'Madalena', osp: 'Sporting CP', inizio: Date.parse('2026-12-29T21:00Z'), fase: 'gioco', punti: [0, 1], parziali: [[19, 25], [3, 5]], oltre: false }];
  const mia = [leg('Wrexham - Blackburn', 'Doppia chance', '1X'), leg('Madalena - Sporting CP', 'Testa a testa', 'Sporting CP')];
  const v = D.valuta(bet(...mia), partite, [], e.orario, e.sport);
  assert.deepEqual(v.gambe.map((g) => [g.partita?.id, g.sport]), [['espn:6', 'Calcio'], [undefined, 'Pallavolo']]);
  assert.equal(D.perPartita([v]).find((x) => /Madalena/.test(x.evento)).sport, 'Pallavolo');
  assert.equal(D.valuta(bet(...mia), partite, volley, e.orario, e.sport).gambe[1].partita.id, 'vb:1');
  // l'orario si conosce ma lo sport no, o la stessa sfida c'e' in tutti e due gli sport
  assert.equal(D.valuta(bet(...mia), partite, [], e.orario).gambe[1].partita, null);
  const derby = (x) => D.valuta(bet(mia[0], leg('Benfica - Sporting CP', ...x)), partite, [], e.orario, e.sport).gambe[1];
  assert.equal(derby(['Testa a testa', 'Sporting CP']).partita, null);
  assert.equal(derby(['1X2', 'Sporting CP']).partita.id, 'espn:5');
  assert.equal(derby(['Totale set', 'Under 3.5 set']).partita, null);
  assert.equal(derby(['Testa a testa', 'Sporting CP', { sport: 'Pallavolo' }]).quando, '2026-12-29 19:00');
  // anche nello stesso sport, l'altra squadra deve somigliare
  assert.equal(D.trova(partite, { evento: 'Madalena - Sporting CP', sport: 'Calcio', data: '2026-12-29', quando: '2026-12-29 22:00' }), null);
});

test('tutte le partite: senza doppioni, per campionato', () => {
  const l = calcio(ev('1', 'Inter', 'Milan', sera, 'STATUS_FIRST_HALF', 'in', "30'", 1, [0, 1], { comp: 'Italian Serie A' }), ev('2', 'Ajax', 'PSV', sera, 'STATUS_FIRST_HALF', 'in', "30'", 1, [0, 0], { comp: 'Club Friendly' }),
    ev('3', 'Celtic', 'Hibernian', sera, 'STATUS_FIRST_HALF', 'in', "30'", 1, [0, 0], { comp: 'SPFL Premiership' }), ev('4', 'Lazio', 'Roma', '2026-12-28T19:45Z', 'STATUS_FULL_TIME', 'post', "90'", 2, [2, 0], { comp: 'Italian Serie A' }), ev('5', 'Como', 'Genoa', '2026-12-29T14:00Z', 'STATUS_FULL_TIME', 'post', "90'", 2, [2, 0]));
  const vm = D.daVm({ giorno: '2026-12-29', aggiornato: '2026-12-29 21:00', partite: [{ id: 1, quando: '2026-12-29 20:45', partita: 'Inter - AC Milan', stato: '1T', minuto: 29, gol: [0, 1] }, { id: 2, quando: '2026-12-29 20:00', partita: 'Farul - Rapid', stato: '2T', minuto: 60, gol: [1, 1] }] });
  const t = D.tutte(l, vm), ora = new Date('2026-12-29T20:20Z'), come = (fase, ids) => D.perCampionato(t, fase, ids, ora).map((g) => g.partite.map((p) => p.id).join());
  assert.equal(t.length, 6);
  assert.deepEqual(come('gioco'), ['espn:1', 'espn:3', 'vm:2', 'espn:2']);
  assert.deepEqual(come('gioco', new Set(['espn:2']))[0], 'espn:2');
  assert.deepEqual(come('fine'), ['espn:5']);
  const e = D.elenco(); e.metti('Farul - Rapid', '2026-12-29T20:00', 'Calcio', 'Liga I (RO)');
  assert.equal(e.comp('Farul - Rapid', '2026-12-29', 'Calcio'), 'Liga I (RO)'); assert.equal(e.comp('Farul - Rapid', '2026-12-29', 'Pallavolo'), '');
});

test('cartellini: giallo 1, rosso 2, in gioco e a fine partita; senza dettagli non si giudicano', () => {
  const g = (tid) => ({ team: { id: tid }, clock: { displayValue: "30'" }, yellowCard: true }), r = { team: { id: '1' }, clock: { displayValue: "50'" }, redCard: true };
  const di = (stato, punti, details) => D.daEspn({ events: [ev(9, 'Inter', 'Lecce', '2026-12-29T19:45Z', stato === 'in' ? 'STATUS_SECOND_HALF' : 'STATUS_FULL_TIME', stato, "60'", 2, punti, { corner: [1, 1], details })] }, 'Calcio')[0];
  const va = (selection, p) => { const v = D.andamento({ market: 'Cartellini', selection }, 'Inter - Lecce', 'Calcio', p); return `${v.stato} | ${v.serve}`; };
  const p = di('in', [0, 0], [g('1'), g('2'), r]);
  assert.equal(p.cartellini, 4);
  assert.equal(va('Over 3.5', p), 'won | '); assert.equal(va('Over 4.5 cartellini', p), 'no | manca 1 cartellino'); assert.equal(va('Over 5.5', p), 'no | mancano 2 cartellini');
  assert.equal(va('Under 4.5', p), 'si | cade con un altro cartellino'); assert.equal(va('Under 3.5', p), 'lost | ');
  assert.equal(va('Under 4.5', di('post', [0, 0], [g('1'), g('2'), r])), 'won | ');
  assert.equal(va('Under 4.5', di('in', [0, 0], [])), 'si | cade con altri 5 cartellini');
  // gol senza dettagli, o finita senza nessun cartellino: il campionato non li ha
  assert.equal(va('Under 4.5', di('in', [1, 0], [])), 'ignoto | '); assert.equal(va('Under 4.5', di('post', [0, 0], [])), 'ignoto | ');
});
