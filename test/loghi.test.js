import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/loghi.js';

const dati = { colonne: 10, calcio: { rangers: 3, 'rangers|premiership': 12, 'atletico madrid': 5 }, basket: { 'phoenix suns': 1 }, volley: { trento: 7 } };
const radice = () => { const v = {}; return { v, style: { setProperty: (k, x) => { v[k] = x; }, removeProperty: (k) => { delete v[k]; } } }; };

test('il logo del campionato vince su quello generico', () => {
  assert.equal(L.numero('Calcio', 'Rangers', '🏴󠁧󠁢󠁳󠁣󠁴󠁿 Premiership (SC)', dati), 12);
  assert.equal(L.numero('Calcio', 'Rangers', 'Primera', dati), 3);
});

test('accenti, sport con due nomi e squadre femminili', () => {
  assert.equal(L.numero('Calcio', ' Atlético  Madrid', '', dati), 5);
  assert.equal(L.numero('Pallavolo', 'Trento Women', '', dati), 7);
  assert.equal(L.numero('Tennis', 'Rangers', '', dati), null);
  assert.equal(L.numero('Ping pong', 'Rangers', '', dati), null);
  assert.match(L.pallone('Ping pong'), /pallone-pingpong/);
  assert.equal(L.numero('Calcio', 'Sconosciuta', '', dati), null);
});

test('le squadre si trovano solo nelle partite', () => {
  assert.deepEqual(L.squadre('Fulham - Arsenal'), ['Fulham', 'Arsenal']);
  assert.deepEqual(L.squadre('Inter vs Milan'), ['Inter', 'Milan']);
  assert.equal(L.squadre('Multipla 30/12 (2 eventi)'), null);
  assert.equal(L.squadre('Al-Hilal'), null);
});

test('in riga: loghi, oppure il pallone se non ce n\'è nessuno', () => {
  const r = radice();
  L.imposta({ ...dati, foglio: 'AAAA' }, r);
  assert.match(r.v['--foglio'], /^url\("blob:/);
  assert.equal(r.v['--colonne'], 10);
  const riga = L.gruppo([{ sport: 'Calcio', evento: 'Rangers - Ignota', comp: 'Premiership' }]);
  assert.match(riga, /--x:2;--y:1/);
  assert.match(riga, /<svg class="logo"/);
  assert.match(L.gruppo([{ sport: 'Pallavolo', evento: 'Uno - Due' }]), /pallone-volley/);
  assert.match(L.gruppo([{ sport: 'Basket', evento: 'Bolletta basket' }]), /pallone-basket/);
  L.imposta(null, r);
  assert.equal(r.v['--foglio'], undefined);
  assert.equal(L.numero('Calcio', 'Rangers'), null);
});

test('i loghi fatti a mano in Pronos vincono, anche nelle coppe, e si tolgono', () => {
  L.impostaMiei({ 'volley|padova|superlega': { maglia: { c1: '#112233', sponsor: '<b>' } }, 'volley|monza|superlega': { img: 'data:image/webp;base64,AAAA' }, 'calcio|rangers|primera': { img: 'data:image/png;base64,AAAA' }, 'volley|falsa|x': { img: '"><script>' } });
  assert.ok(L.scegli('Pallavolo', 'PADOVA', '🇮🇹 SuperLega (IT)', dati).mio);
  assert.ok(L.scegli('Pallavolo', 'Padova', 'CEV Cup', dati).mio);
  assert.deepEqual(L.scegli('Calcio', 'Rangers', 'Premiership', dati), { club: 12 });
  assert.equal(L.scegli('Calcio', 'Padova', '', dati), null);
  assert.equal(L.scegli('Pallavolo', 'Falsa', 'x', dati), null);
  const riga = L.gruppo([{ sport: 'Pallavolo', evento: 'Padova - Monza', comp: 'SuperLega' }]);
  assert.match(riga, /logo maglia/);
  assert.match(riga, /#112233/);
  assert.match(riga, /logo mio/);
  assert.ok(!riga.includes('<b>'));
  assert.equal(L.scegli('Pallavolo', 'Kioene PD', 'SuperLega', dati), null);
  L.impostaAlias({ 'volley|🇮🇹 superlega (it)|kioene pd': { lega: 'SuperLega', squadra: 'Padova' }, 'volley||altra': null });
  assert.ok(L.scegli('Pallavolo', 'Kioene PD', 'SuperLega', dati).mio);
  L.impostaAlias(null);
  L.impostaMiei(null);
  assert.equal(L.scegli('Pallavolo', 'Padova', '', dati), null);
});

test('il simbolo dello sport ha sempre una misura, anche senza sport: altrimenti riempie la scheda', () => {
  for (const s of ['Calcio', 'Tennis', '', undefined]) assert.match(L.pallone(s), /width="28" height="28"/);
});
