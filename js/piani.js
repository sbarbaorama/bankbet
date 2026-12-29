// Piani creati in Pronos (Masaniello e cicli, pronos_code/js/registro.js): record con da: 'pronos' in "masaniello" o "cycles" e scommesse collegate.
// Le regole e la prossima puntata stanno in Pronos; qui si tengono la cassa e i risultati, calcolati dalle scommesse. Funzioni pure.
import { betProfit, isSettled, realStake } from './calc.js';

export const URL_PRONOS = 'https://sbarbaorama.github.io/pronos_code/?vista=masaniello';
export const daPronos = (x) => x?.da === 'pronos';
export const STATI = { active: 'Attivo', won: 'Obiettivo raggiunto', lost: 'Non riuscito', stopped: 'Finito', closed: 'Chiuso' };
export const CHIP = { active: 'pending', won: 'won', lost: 'lost', stopped: 'void', closed: 'void' };
const DA = { preso: 'won', salvo: 'won', perso: 'lost', fermo: 'stopped', finito: 'stopped' };

export function statoPiano(p, linked) {
  const chiuse = linked.filter(isSettled), pending = linked.filter((b) => !isSettled(b));
  const profit = chiuse.reduce((a, b) => a + betProfit(b), 0);
  return {
    profit, capital: (+p.capital || 0) + profit, pending, inGioco: pending.reduce((a, b) => a + realStake(b), 0),
    history: chiuse.map((b) => { const v = betProfit(b); return v > 0.004 ? 'W' : v < -0.004 ? 'L' : 'V'; }),
    status: p.closed ? 'closed' : DA[p.stato] || 'active',
  };
}
