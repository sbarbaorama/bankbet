// Dati finti nel formato di pronostici.json (betting_max, core/mercati.py e core/pronostici.py).

export function mercato(chiave, nome, selezione, { quando = '2030-01-01T20:45', evento = 'Inter - Milan', quota = null, prob = 60, esito = null, risultato = null } = {}) {
  const giorno = quando.slice(0, 10);
  return {
    id: `mk-${chiave}|${giorno}|${evento}`, progetto: 'mercati', ref: null, tipo: 'singola', sport: 'Calcio', quando, giorno, evento,
    comp: 'Serie A', info: "calcolato dall'app", risultato,
    scelte: [{ chiave, etichetta: selezione, mercato: nome, selezione, quota, quota_equa: 1.67, prob, esito }],
  };
}

export function betwin({ quando = '2030-01-01T18:00', evento = 'Roma - Lazio' } = {}) {
  return {
    id: `bw-${evento}`, progetto: 'betwin', ref: 'bw:1', tipo: 'singola', sport: 'Calcio', quando, giorno: quando.slice(0, 10), evento, comp: 'Serie A',
    scelte: [{ chiave: '1', etichetta: '1', mercato: '1X2', selezione: '1', quota: 1.8, prob: 60, esito: null, bankbet: { ref: 'bw:1', ev: evento, mkt: '1X2', sel: '1' } }],
  };
}
