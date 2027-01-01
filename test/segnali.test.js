// La scheda Segnali vera (js/segnali.js), con il browser ridotto al minimo e pronostici.json finto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mercato, betwin } from './aiuto.js';

const memoria = new Map([['bankbet.sync.v1', JSON.stringify({ owner: 'o', repo: 'r', token: 't' })]]);
globalThis.localStorage = {
  getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, String(v)), removeItem: (k) => memoria.delete(k),
};
let feed = null;
let ping = null;
globalThis.fetch = async (url) => (String(url).includes('/pronostici.json')
  ? { ok: true, status: 200, headers: new Map([['ETag', '1']]), json: async () => feed }
  : ping && String(url).includes('/pingpong.json') ? { ok: true, status: 200, headers: new Map(), json: async () => ping } : { ok: false, status: 404 });

const SGN = await import('../js/segnali.js');
SGN.init({
  esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), fmtOdds: (x) => x.toFixed(2).replace('.', ','),
  openSignal() {}, getBets: () => [], rerender() {}, isActive: () => false, setNavDot() {}, testata: () => '',
});

async function mostra(sub, progetti) {
  feed = { progetti };
  await SGN.load();
  SGN.ui.sub = sub;
  const view = { innerHTML: '', querySelectorAll: () => [] };
  SGN.render(view);
  return view.innerHTML;
}

const partita = [
  mercato('over25', 'Over/Under', 'Over 2.5', { quota: 1.9 }),
  mercato('under25', 'Over/Under', 'Under 2.5'),
  mercato('gg', 'Goal/No Goal', 'Goal'),
];
const progetti = { betwin: { pronostici: [betwin()] }, mercati: { pronostici: partita } };

test('Feed: i mercati non compaiono tra gli altri segnali e non contano in "Tutti"', async () => {
  const html = await mostra('feed', progetti);
  assert.match(html, /Roma - Lazio/);
  assert.doesNotMatch(html, /Inter - Milan/);
  assert.match(html, />Tutti 1</);
  assert.doesNotMatch(html, /data-f="mercati"/);
});

test('Mercati: una riga per partita, senza gli altri segnali', async () => {
  const html = await mostra('mercati', progetti);
  assert.equal(html.match(/Inter - Milan/g).length, 1);
  assert.match(html, /3 scelte/);
  assert.doesNotMatch(html, /Roma - Lazio/);
});

test('Mercati: toccando la partita si aprono le scelte, senza il pulsante Registra', async () => {
  await mostra('mercati', progetti);
  const id = '2030-01-01|calcio|inter milan';
  SGN.actions['sg-match']({ dataset: { id } });
  const html = await mostra('mercati', progetti);
  assert.match(html, /Over 2\.5/);
  assert.match(html, /@1,90/);
  assert.match(html, /quota equa 1,67/);
  assert.doesNotMatch(html, /sg-reg/);
  SGN.actions['sg-match']({ dataset: { id } });
  assert.doesNotMatch(await mostra('mercati', progetti), /Over 2\.5/);
});

test('Mercati: le partite già iniziate passano tra quelle dei giorni passati', async () => {
  const ieri = new Date(Date.now() - 864e5);
  const quando = `${new Date(ieri - ieri.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}T15:00`;
  const html = await mostra('mercati', { mercati: { pronostici: [
    mercato('gg', 'Goal/No Goal', 'Goal', { quando, evento: 'Napoli - Torino', esito: 'won', risultato: '2-1' }), ...partita] } });
  assert.ok(html.indexOf('In arrivo') < html.indexOf('Inter - Milan'));
  assert.ok(html.indexOf('Inter - Milan') < html.indexOf('ieri'));
  assert.ok(html.indexOf('ieri') < html.indexOf('Napoli - Torino'));
  assert.match(html, /2-1/);
});

test('Mercati: senza dati lo dice', async () => {
  assert.match(await mostra('mercati', { betwin: { pronostici: [betwin()] } }), /Nessun mercato/);
});

test('Rendimento: i mercati hanno la loro scheda, con centrate, previste e ROI per mercato', async () => {
  const rendimento = { 30: { pronostici: 40, chiusi: 20, centrati: 10, previsti: 55, roi: -3, serie: [1, 2], mercati: {
    'Over/Under': { etichetta: 'Over/Under', chiusi: 20, centrati: 10, previsti: 55, profitto: -0.6, roi: -3, con_quota: 18 },
    Multigol: { etichetta: 'Multigol', chiusi: 8, centrati: 4, previsti: 52, profitto: null, roi: null, con_quota: 0 } } } };
  const html = await mostra('rend', { mercati: { pronostici: partita, rendimento } });
  assert.match(html, /Mercati/);
  assert.match(html, /10\/20 · prev\. 55%/);
  assert.match(html, /ROI −3,0% su 18/);
  assert.match(html, /senza quota/);
});

test('Copia locale: i mercati non vengono salvati nel browser, gli altri sì', async () => {
  await mostra('feed', progetti);
  const copia = JSON.parse(memoria.get('bankbet.segnali.v1'));
  assert.ok(copia.pronostici.progetti.betwin);
  assert.equal(copia.pronostici.progetti.mercati, undefined);
});

test('Ping pong: i segnali di pingpong.json stanno nel Feed e nel Rendimento con gli altri', async () => {
  const voce = betwin({ evento: 'Krol - Blu' });
  Object.assign(voce, { id: 'pp:1:c', progetto: 'pingpong', ref: 'pp:1', sport: 'Ping pong', comp: 'Setka Cup' });
  const r = { pronostici: 3, chiusi: 2, centrati: 1, profitto: -0.6, roi: -30, clv: null, clv_n: 0, serie: [0.4, -0.6] };
  ping = { v: 1, pronostici: [voce], rendimento: { 7: r, 30: r, 90: r, tutto: r } };
  const html = await mostra('feed', progetti);
  assert.match(html, /Krol - Blu/);
  assert.match(html, /Roma - Lazio/);
  assert.match(html, />Tutti 2</);
  assert.match(html, /data-id="pp&#58;1&#58;c"|data-id="pp:1:c"/);
  assert.match(await mostra('rend', progetti), /Ping pong[\s\S]*profitto −0,60 u/);
  ping = null;
});

test('Feed: ogni segnale ha giorno e ora, prima e dopo la partita', async () => {
  const ieri = new Date(Date.now() - 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const html = await mostra('feed', { betwin: { pronostici: [betwin(), betwin({ quando: `${ieri}T21:15`, evento: 'Bari - Pisa' })] } });
  assert.match(html, /01\/01 18:00/);
  assert.match(html, /In arrivo · 1 in attesa/);
  assert.ok(html.includes(`${ieri.slice(8)}/${ieri.slice(5, 7)} 21:15`));
});

const tc = (id, ref, quando, minuto, extra = {}) => ({ id, ref, progetto: 'totalcorner', tipo: 'segnale', sport: 'Calcio', quando, giorno: quando.slice(0, 10),
  evento: `Casa ${ref} - Fuori`, comp: 'Serie B', info: 'Favorita che spinge', minuto, tempo: '2T', acceso: false, chiusura: 'spento', risultato: '1-1', finita: true,
  scelte: [{ chiave: 'over', etichetta: 'Over 0.5', esito: 'won' }, { chiave: 'vittoria', etichetta: 'Vince', esito: 'lost' }], ...extra });

test('un segnale TotalCorner riacceso è una riga sola e si conta una volta', async () => {
  const g = new Date().toLocaleDateString('sv-SE');
  // ordine sparso: vale l'ora, non la posizione
  const html = await mostra('feed', { totalcorner: { pronostici: [tc('tc2', 'tc:1', `${g}T21:27`, 69), tc('tc3', 'tc:2', `${g}T18:00`, 50), tc('tc1', 'tc:1', `${g}T21:05`, 47)] } });
  assert.equal(html.split('Casa tc:1 - Fuori').length - 1, 1);
  assert.match(html, /riacceso al 69&#39;/);
  assert.match(html, /21:05/);
  assert.match(html, /2 su 4 centrati/);
  assert.match(html, /TotalCorner 2</);
});

test('mentre è riacceso resta la card live con il minuto di adesso', async () => {
  const g = new Date().toLocaleDateString('sv-SE');
  const aperto = [{ chiave: 'over', etichetta: 'Over 0.5', esito: null }];
  const html = await mostra('feed', { totalcorner: { pronostici: [
    tc('tc1', 'tc:1', `${g}T21:05`, 47, { scelte: aperto, risultato: null, finita: false }),
    tc('tc2', 'tc:1', `${g}T21:27`, 69, { scelte: aperto, risultato: null, finita: false, acceso: true, chiusura: null })] } });
  assert.equal(html.split('Casa tc:1 - Fuori').length - 1, 1);
  assert.match(html, /Live ora/);
  assert.match(html, /69' 2T/);
  assert.match(html, /data-id="tc2"/);
});
