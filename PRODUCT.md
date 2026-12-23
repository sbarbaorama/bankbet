# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Una sola persona, il proprietario: scommettitore italiano con un bankroll piccolo (circa 100 €, puntate di 3 €) che segue i pronostici dei propri progetti (Betwin, TotalCorner, BasketBet, VolleyBet, bolletta mista). Usa BankBet allo stesso modo sul PC (analisi, statistiche, calibrazione) e sul telefono Android come PWA installata (registrare giocate, chiudere esiti, guardare il piano del giorno).

## Product Purpose

Registro delle scommesse e gestione del bankroll, collegato alla VM betting_max: riceve segnali e pronostici, li trasforma in giocate con la puntata decisa da un metodo esplicito, misura come vanno (proprie giocate, pronostici, strategie) e permette di regolare le soglie dei modelli. Successo: sapere ogni giorno cosa giocare e quanto, e vedere con onestà se il metodo funziona.

## Positioning

Non è un tipster né un'app del bookmaker: è il quaderno di controllo di chi i pronostici se li fa da sé. Mette sullo stesso tavolo i propri modelli, la loro calibrazione contro gli esiti reali e il proprio bankroll, e dice anche quando una giocata non ha valore.

## Operating Context

- Mattina: piano del giorno pubblicato dalla VM (8:05), registrazione delle giocate, poi durante il giorno segnali TotalCorner live.
- Sera/mattina dopo: esiti chiusi in automatico dalla VM o a mano con uno swipe; controllo di saldo e statistiche.
- Settimanale: lega delle strategie e calibrazione, eventuale modifica delle soglie sul config.ini della VM.
- Dati sincronizzati tramite un repository GitHub privato (token solo sul dispositivo); funziona offline.

## Capabilities and Constraints

- Pagina statica senza build: HTML, CSS e moduli ES; service worker con cache versionata (`sw.js`).
- Schede: Home (bankroll, KPI, calendario), Schedine, Segnali (Piano, Feed, Mercati, Rendimento, Lega, Calibrazione, VM), Statistiche, Bankroll, Impostazioni (con Strumenti).
- Staking: flat, Kelly, unità a fiducia, profitto fisso, Masaniello, cicli progressivi, piano del giorno a fasce; simulatore Monte Carlo.
- Chiusura rapida degli esiti con swipe sul telefono (destra vinta, sinistra persa) e Annulla.
- Lingua: italiano; numeri e valute in formato italiano (virgola decimale, €).
- Nessun dato inventato: quote stimate e campioni piccoli vanno sempre segnalati come tali.

## Brand Commitments

- Tema scuro predefinito, con chiaro e automatico tra le opzioni (confermato dall'utente).
- Nome BankBet. Logo, struttura delle schede e aspetto attuale non sono vincolanti: l'utente trova l'aspetto attuale generico.

## Evidence on Hand

- Dati reali solo dalla VM (pronostici.json, stato.json, laboratorio.json) e dal file bankbet.json dell'utente; nessuna testimonianza o dato di marketing.

## Product Principles

1. La decisione del giorno prima di tutto: cosa giocare e quanto, in un colpo d'occhio.
2. Onestà sui numeri: intervalli, campioni piccoli e quote stimate sempre visibili.
3. Veloce sul telefono, profonda sul PC: le stesse informazioni, densità diversa.
4. Il denaro reale si distingue sempre da unità, stime e simulazioni.

## Accessibility & Inclusion

Contrasti verificati WCAG AA già richiesti dal progetto (tema scuro e chiaro); comandi utilizzabili con il pollice su Android.
