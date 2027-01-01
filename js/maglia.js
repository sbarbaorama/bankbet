// La maglia disegnata nell'editor di Pronos: dalla ricetta {modello, collo, disegno, c1..c5, sigla, sponsor, dove} al disegno SVG.
// Copia di pronos_code/js/maglia.js (senza i nomi dei colori, che servono solo all'editor): se cambia là va ricopiata.

const COLLI_D = { tondo: "Q50 24 66 11", v: "L50 29 66 11", polo: "L50 27 66 11" };
export const COLLI = { tondo: "Girocollo", v: "A V", polo: "Polo" };
// nome, manica sinistra, manica destra, polsini
const MODELLI_D = {
  corte: ["Maniche corte", "M30 12.7 18 18 3 42 17 50 24 41Z", "M70 12.7 82 18 97 42 83 50 76 41Z", "M3 42 17 50M97 42 83 50"],
  lunghe: ["Maniche lunghe", "M30 12.7 18 18 4 79 17 82 24 41Z", "M70 12.7 82 18 96 79 83 82 76 41Z", "M4 79 17 82M96 79 83 82"],
  canotta: ["Canotta", "", "", "M27 8Q28 34 18 42M73 8Q72 34 82 42"],
};
const r = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const serie = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const DISEGNI_D = {
  unita: ["Tinta unita", ""],
  righe: ["Righe larghe", serie(3, (i) => r(29.5 + i * 17, 0, 8.5, 100))],
  sottili: ["Righe sottili", serie(8, (i) => r((25 + i * 6.6).toFixed(1), 0, 2.2, 100))],
  orizzontali: ["Righe orizzontali", serie(5, (i) => r(0, 20 + i * 16, 100, 8))],
  meta: ["Metà e metà", r(50, 0, 50, 100)],
  quarti: ["Quarti", r(50, 0, 50, 52) + r(0, 52, 50, 50)],
  fascia: ["Fascia", r(0, 42, 100, 18)],
  banda: ["Banda diagonale", '<path d="M16 22 32 8 86 78 70 94Z"/>'],
  palo: ["Striscia centrale", r(40, 0, 20, 100)],
  v: ["V sul petto", '<path d="M20 30 50 56 80 30V43L50 69 20 43Z"/>'],
  croce: ["Croce", r(44, 0, 12, 100) + r(0, 44, 100, 12)],
  scacchi: ["Scacchi", serie(25, (i) => r(12.5 + (i % 5) * 15 + (Math.floor(i / 5) % 2) * 7.5, 8 + Math.floor(i / 5) * 17, 7.5, 17))],
  spalle: ["Spalle", r(0, 0, 100, 31)],
  sfumata: ["Sfumata", null],
};
const nomi = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v[0]]));
export const MODELLI = nomi(MODELLI_D), DISEGNI = nomi(DISEGNI_D);
export const DOVE = { petto: "Sopra il numero", sotto: "Sotto il numero" };
export const MAX_SIGLA = 3, MAX_SPONSOR = 16;

export const magliaVuota = (sport) => ({ modello: sport === "basket" ? "canotta" : "corte", collo: "tondo", disegno: "righe", c1: "#ffffff", c2: "#c4122f", c3: "#ffffff", c4: "#c4122f", c5: "#16120f", sigla: "", sponsor: "", dove: "petto" });

// La ricetta arriva da un file: si tengono solo valori conosciuti, il resto torna a quello di partenza.
export function magliaValida(x, sport) {
  const b = magliaVuota(sport), uno = (k, o) => (Object.hasOwn(o, x?.[k]) ? x[k] : b[k]);
  const s = { modello: uno("modello", MODELLI), collo: uno("collo", COLLI), disegno: uno("disegno", DISEGNI), dove: uno("dove", DOVE) };
  if (s.modello === "canotta" && s.collo === "polo") s.collo = "v";
  for (const k of ["c1", "c2", "c3", "c4", "c5"]) s[k] = /^#[0-9a-f]{6}$/i.test(x?.[k]) ? x[k].toLowerCase() : b[k];
  const testo = (v, n) => [...String(v ?? "").replace(/\s+/g, " ").trim()].slice(0, n).join("");
  s.sigla = testo(x?.sigla, MAX_SIGLA).toUpperCase();
  s.sponsor = testo(x?.sponsor, MAX_SPONSOR);
  return s;
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const scritta = (t, y, px, colore, bordo) => (t ? `<text x="50" y="${y}" text-anchor="middle" font-weight="800" font-size="${px.toFixed(1)}" fill="${colore}" stroke="${bordo}" stroke-width="${(px / 9).toFixed(1)}" paint-order="stroke">${esc(t)}</text>` : "");
// Altezza delle due scritte: con lo sponsor il numero gli lascia il posto.
const altezze = (s) => (!s.sponsor ? [66, 0] : s.dove === "sotto" ? [57, s.sigla ? 75 : 72] : [77, s.sigla ? 49 : 53]);

let conta = 0;
export function magliaSvg(ricetta, classe = "logo maglia") {
  const s = magliaValida(ricetta), id = `mg${++conta}`, can = s.modello === "canotta", tondo = s.collo === "tondo";
  const [, sin, des, polsi] = MODELLI_D[s.modello], disegno = DISEGNI_D[s.disegno][1];
  const giro = can ? (tondo ? "M34 8Q50 42 66 8" : "M34 8 50 36 66 8") : `M34 11 ${COLLI_D[s.collo]}`;
  const corpo = can ? `${giro} L73 8Q72 34 82 42V92H18V42Q28 34 27 8Z` : `${giro} L70 12.7 76 41V92H24V41L30 12.7Z`;
  const [yNumero, ySponsor] = altezze(s);
  const collo = s.collo === "polo" ? `<path d="M33 9 50 27 42 35 29 14ZM67 9 50 27 58 35 71 14Z" fill="${s.c4}" stroke="#1a1410" stroke-width="1.4" stroke-linejoin="round"/>` : `<path d="${giro}" fill="none" stroke="${s.c4}" stroke-width="4.5"/>`;
  return `<svg class="${classe}" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="${id}"><path d="${corpo}"/></clipPath>
<linearGradient id="${id}o"><stop offset="0" stop-color="#000" stop-opacity=".26"/><stop offset=".3" stop-color="#fff" stop-opacity=".1"/><stop offset=".72" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".24"/></linearGradient>
${disegno === null ? `<linearGradient id="${id}s" x2="0" y2="1"><stop offset=".15" stop-color="${s.c2}" stop-opacity="0"/><stop offset=".9" stop-color="${s.c2}"/></linearGradient>` : ""}</defs>
${sin ? `<path d="${sin}${des}" fill="${s.c3}"/>` : ""}<path d="${corpo}" fill="${s.c1}"/><g clip-path="url(#${id})" fill="${s.c2}">${disegno === null ? `<rect width="100" height="100" fill="url(#${id}s)"/>` : disegno}</g>
<path d="${corpo}" fill="url(#${id}o)"/>${sin ? `<path d="${sin}${des}" fill="#000" opacity=".07"/>` : ""}
${scritta(s.sigla, yNumero, [...s.sigla].length > 2 ? 19 : s.sponsor ? 23 : 26, s.c4, s.c1)}${scritta(s.sponsor, ySponsor, Math.min(12, 46 / ([...s.sponsor].length * 0.66)), s.c5, s.c1)}
<path d="${polsi}" stroke="${s.c4}" stroke-width="5" fill="none"/><path d="${sin}${des}${corpo}" fill="none" stroke="#1a1410" stroke-width="1.8" stroke-linejoin="round"/>${collo}</svg>`;
}
