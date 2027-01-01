// Scommesse che arrivano da fuori (Pronos, Telegram) con BankBet già aperto: si usa la finestra aperta invece di aprirne un'altra.
// App installata: launch_handler del manifest porta davanti la finestra aperta e le passa il link (launchQueue).
// Scheda del browser: Pronos, che sta sullo stesso dominio, chiede qui chi è aperto e consegna il link (pronos_code/js/apri.js).
export const CANALE = 'bankbet';
export const NOME = 'bankbet';              // nome della finestra aperta da Pronos: con quello la ritrova e la porta davanti
const DOVE = 'bankbet.apertura';            // dove si aprono i link: "app" o "scheda". Lo legge Pronos
const ULTIMO = 'bankbet.lancio';

// Un link da eseguire: una scommessa nuova o una pagina dell'app. L'icona dell'app (nessun #) porta solo davanti la finestra.
export const hashDi = (url) => { try { return new URL(url).hash; } catch { return ''; } };

// Quando si ricarica la pagina il browser ripassa l'ultimo link: senza questo controllo la scommessa si riaprirebbe.
export const ripetuto = (url, ultimo, daMs) => url === ultimo && daMs < 5000;

// Da chiamare prima che l'app tolga il link dall'indirizzo. apri(url) esegue il link; app = true se è l'app installata.
export function init({ apri, app, finestra = window }) {
  const { location, localStorage: ls, sessionStorage: ss } = finestra;
  const ricorda = (st, k, v) => { try { st.setItem(k, v); } catch { /* memoria non disponibile */ } };
  const leggi = (st, k) => { try { return st.getItem(k); } catch { return null; } };
  const dove = () => ricorda(ls, DOVE, app ? 'app' : 'scheda');
  if (location.hash.startsWith('#new?')) { dove(); ricorda(ss, ULTIMO, location.href); }
  else if (app && !leggi(ls, DOVE)) dove();

  finestra.launchQueue?.setConsumer(({ targetURL: url }) => {
    if (!url || ripetuto(url, leggi(ss, ULTIMO), finestra.performance.now())) return;
    ricorda(ss, ULTIMO, url);
    if (hashDi(url).startsWith('#new?')) dove();
    apri(url);
  });

  if (!finestra.BroadcastChannel) return null;
  const id = Math.random().toString(36).slice(2), canale = new finestra.BroadcastChannel(CANALE);
  canale.onmessage = ({ data: d }) => {
    // "davanti": Pronos può portare questa finestra davanti da solo, perché l'ha aperta lui ed è ancora aperto
    if (d?.tipo === 'chi') canale.postMessage({ tipo: 'io', a: d.da, id, davanti: finestra.name === NOME && !!finestra.opener && !finestra.opener.closed });
    if (d?.tipo === 'apri' && d.a === id) apri(String(d.url));
  };
  return canale;
}
