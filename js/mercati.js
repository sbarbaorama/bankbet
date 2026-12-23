// Mercati calcolati da betting_max (core/mercati.py): fino a 24 scelte per partita, registrate per misurare quanto
// ci prendono i modelli e non come consigli di giocata. Stanno in pronostici.json sotto progetti.mercati, un
// pronostico per scelta: qui si raccolgono per partita, separati dagli altri segnali.

const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Questi mercati hanno un risultato proprio ("11 corner", "2-1 (1T 1-0)"), non quello della partita.
const RISULTATO_PROPRIO = new Set(['Corner', 'Primo tempo']);

// Da un pronostico per scelta a un gruppo per partita: { id, sport, quando, giorno, evento, comp, risultato, n, mercati: [{ nome, scelte }] }.
export function raggruppa(items) {
  const partite = new Map();
  for (const p of items) {
    const id = `${p.giorno}|${norm(p.sport)}|${norm(p.evento)}`;
    let g = partite.get(id);
    if (!g) {
      g = { id, sport: p.sport, quando: p.quando, giorno: p.giorno, evento: p.evento, comp: p.comp, risultato: null, n: 0, mercati: [] };
      partite.set(id, g);
    }
    for (const c of p.scelte || []) {
      let m = g.mercati.find((x) => x.nome === c.mercato);
      if (!m) g.mercati.push(m = { nome: c.mercato, scelte: [] });
      m.scelte.push(c);
      g.n += 1;
      if (!g.risultato && !RISULTATO_PROPRIO.has(c.mercato)) g.risultato = p.risultato || null;
    }
  }
  return [...partite.values()];
}

// pronostici.json senza i mercati, per la copia nel browser: sono migliaia di scelte e occuperebbero lo spazio
// (pochi MB in tutto) dove stanno anche le scommesse.
export function senzaMercati(doc) {
  if (!doc?.progetti?.mercati) return doc;
  const { mercati, ...progetti } = doc.progetti;
  return { ...doc, progetti };
}
