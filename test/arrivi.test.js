import test from 'node:test';
import assert from 'node:assert/strict';
import { init, ripetuto } from '../js/arrivi.js';

const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
function finestra({ href = 'https://x.it/bankbet/', ls = memoria(), ss = memoria(), ms = 100, name = '', opener = null } = {}) {
  const f = { location: new URL(href), localStorage: ls, sessionStorage: ss, performance: { now: () => f.ms }, ms, name, opener,
    launchQueue: { setConsumer: (fn) => { f.lancia = (targetURL) => fn({ targetURL }); } },
    BroadcastChannel: class { constructor() { f.canale = this; this.mandati = []; } postMessage(d) { this.mandati.push(d); } } };
  return f;
}
const L = 'https://x.it/bankbet/#new?ev=Inter', DOVE = 'bankbet.apertura';

test('link con l\'app aperta: eseguito una volta, non di nuovo quando si ricarica', () => {
  const visti = [], f = finestra();
  init({ apri: (u) => visti.push(u), app: true, finestra: f });
  f.lancia(L);
  assert.deepEqual(visti, [L]);
  const g = finestra({ ss: f.sessionStorage, ls: f.localStorage });
  init({ apri: (u) => visti.push(u), app: true, finestra: g });
  g.lancia(L);
  assert.equal(visti.length, 1);
  g.ms = 60000; g.lancia(L); // la stessa scommessa rimandata piu' tardi si apre
  assert.equal(visti.length, 2);
  assert.ok(!ripetuto(L, null, 10));
});

test('app aperta proprio dal link: il link sta gia\' nell\'indirizzo e non si esegue due volte', () => {
  const visti = [], f = finestra({ href: L });
  init({ apri: (u) => visti.push(u), app: true, finestra: f });
  f.lancia(L);
  assert.deepEqual(visti, []);
});

test('ricorda dove si aprono i link', () => {
  const ls = memoria(), apri = () => {};
  init({ apri, app: false, finestra: finestra({ ls }) });
  assert.equal(ls.getItem(DOVE), null);
  init({ apri, app: true, finestra: finestra({ ls }) });
  assert.equal(ls.getItem(DOVE), 'app');
  init({ apri, app: false, finestra: finestra({ ls, href: L }) });
  assert.equal(ls.getItem(DOVE), 'scheda');
  init({ apri, app: true, finestra: finestra({ ls }) }); // l'app aperta dall'icona non dice dove vanno i link
  assert.equal(ls.getItem(DOVE), 'scheda');
});

test('risponde a Pronos e riceve solo i link per questa finestra', () => {
  const visti = [], f = finestra({ name: 'bankbet', opener: { closed: false } });
  init({ apri: (u) => visti.push(u), app: false, finestra: f });
  f.canale.onmessage({ data: { tipo: 'chi', da: 'p' } });
  const [io] = f.canale.mandati;
  assert.equal(io.a, 'p'); assert.equal(io.davanti, true);
  f.canale.onmessage({ data: { tipo: 'apri', a: 'altra', url: L } });
  f.canale.onmessage({ data: { tipo: 'apri', a: io.id, url: L } });
  assert.deepEqual(visti, [L]);
  f.opener.closed = true;
  f.canale.onmessage({ data: { tipo: 'chi', da: 'p' } });
  assert.equal(f.canale.mandati[1].davanti, false);
});
