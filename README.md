# BankBet

Web app (PWA) per registrare scommesse e gestire il bankroll. Funziona su PC e su Android (installabile come app), anche offline.

## Funzioni

- **Registro scommesse (schedine)**: modulo con in alto evento, mercato, quota e puntata (data, sport, competizione, tag e note in *Dettagli*); menù a tendina per sport, mercato e bookmaker modificabili in Impostazioni. Elenco con le scommesse in corso in cima e quelle chiuse su una riga compatta, raggruppate per giorno con il profitto della giornata. Campi: evento, sport, competizione, mercato, selezione, bookmaker, quota, puntata, esito (vinta, persa, rimborsata, mezza vinta/persa, cashout), tag e note. Chiusura rapida dell'esito con un tocco o con uno swipe su telefono (destra = vinta, sinistra = persa), con **Annulla** subito dopo. Ricerca, filtri, duplicazione.
- **Multiple**: ogni selezione con la sua quota ed esito; quota totale ed esito della multipla calcolati in automatico. In Statistiche, la % di selezioni vinte per mercato confrontata con quella implicita nelle quote.
- **Sistemi** (doppie integrali): per ogni partita uno o più pronostici, una colonna per ogni combinazione, la stessa puntata su ogni colonna. Con «Partite in ogni colonna» si gioca a coppie (4 pareggi a coppie = 6 colonne da 2 partite) o a gruppi di 3, 4 o 5. Spesa e incasso massimo si calcolano da soli; scrivendo il risultato finale si segnano gli esiti (i corner a mano) e, a partite finite, l'incasso è la somma delle colonne vinte. Una partita annullata vale quota 1. «Colonna migliore» è la colonna che paga di più da sola, cioè la vincita massima che indica Sisal; «Fino a» somma anche le altre colonne che possono vincere insieme. Nelle statistiche i sistemi restano fuori dalla quota media e hanno una voce propria nella fascia di quota.
- **Freebet e bonus**: la freebet perde zero e incassa solo la vincita netta; i bonus accreditati sono un movimento a parte. Lo yield considera solo le giocate con denaro reale.
- **Bankroll e conti**: depositi, prelievi, bonus e trasferimenti tra conti; saldo e disponibile per ogni bookmaker, con avviso se la puntata supera il saldo del conto.
- **Conti separati** (es. Bet365 e Sisal): con almeno due conti compare un selettore con i saldi in Home, Schedine, Statistiche e Bankroll; scelto un conto, tutta la schermata mostra solo quello. In Statistiche, con *Tutti i conti*, la scheda *Conti a confronto* mette fianco a fianco profitto, yield, win rate e drawdown. Le puntate suggerite usano il saldo del conto su cui scommetti (se ha dei movimenti, altrimenti il totale); il Piano si gioca su un conto alla volta, ognuno con unità e budget suoi; limiti e obiettivi si impostano sulla somma e su ogni conto.
- **Home**: bankroll con grafico interattivo (linea attesa EV, drawdown massimo), "fortuna vs EV", KPI, limiti e obiettivi, calendario del profitto giornaliero, schedine in corso, cicli attivi, promemoria per le giocate rimaste in corso da giorni.
- **Staking**: puntata suggerita in base alla strategia scelta:
  - *Flat*: percentuale fissa del bankroll;
  - *Kelly*: frazione configurabile con tetto massimo; opzionale *Kelly con incertezza*, che avvicina la tua probabilità a quella della quota in base a quanto le tue stime hanno funzionato finora;
  - *Unità a fiducia*: 1–10 unità, con l'unità ricalcolata a inizio mese o quando il bankroll varia di una soglia;
  - *Profitto fisso*: puntata = obiettivo ÷ (quota − 1);
  - *Masaniello*: cicli con N eventi / K vincenti / quota media, puntate ricalcolate dopo ogni esito e sulla quota reale;
  - *Cicli progressivi*: scalata, Fibonacci, D'Alembert, Labouchère, sempre con budget, tetto alla puntata e arresto automatico;
  - *Piani di Pronos* (`js/piani.js`): i Masaniello e i cicli con soldi veri creati in Pronos arrivano da soli, con le loro scommesse. Le puntate le decide Pronos, qui restano cassa e risultati; correggere o eliminare una scommessa aggiorna anche il piano in Pronos;
  - *Esposizione massima*: limite opzionale alla somma delle puntate in corso.
- **Simulatore Monte Carlo**: confronta le strategie (martingala compresa) sugli stessi esiti casuali: bankroll mediano, scenari peggiori e migliori, probabilità di chiudere in utile, rischio di rovina, drawdown.
- **Segnali da Telegram**: i bot TotalCorner e Betwin aggiungono ai messaggi il link *Registra su BankBet*, che apre la nuova scommessa già compilata (partita, campionato, mercato, selezione, quota, probabilità, note); le bollette di Betwin arrivano come multipla con tutte le selezioni. In alternativa *Incolla segnale* legge il testo copiato da Telegram (anche più partite nello stesso messaggio) e, con l'app installata su Android, BankBet compare nel menu *Condividi*. La fonte resta sulla scommessa ed è analizzabile in Statistiche.
- **Segnali** (scheda in basso): i pronostici di betting_max letti dalla VM, nello stesso repository della sincronizzazione (`pronostici.json` e `stato.json`, scritti dalla VM, mai dall'app). Quelli del ping pong arrivano dal progetto pingpong, sulla stessa VM, in `pingpong.json`.
  - *Feed*: segnali TotalCorner live con le tre scelte (Over 0.5, vittoria, prossimo gol), pronostici Betwin e BasketBet in attesa (con la quota aggiornata dal pre-partita) e quelli chiusi giorno per giorno con l'esito. **Registra** apre la nuova scommessa già compilata; quelle già in BankBet (stesso riferimento e stessa scelta) compaiono come *Registrata*.
  - *Mercati*: tutte le scelte che betting_max calcola per ogni partita (fino a 24: Over/Under, Goal/No Goal, doppia chance, multigol, primo tempo, risultato esatto, corner...), raccolte per partita e tenute fuori dal Feed. Servono a misurare i modelli, non a giocare: non hanno il pulsante *Registra* e non vengono salvate sul dispositivo.
  - *Rendimento*: per progetto e periodo (7, 30, 90 giorni, tutto), a 1 unità sulla quota segnalata: pronostici, centrati, ROI, CLV e grafico del profitto; per TotalCorner la % di centrati per scelta. Non sono le tue giocate: quelle restano in Statistiche.
  - *VM*: problemi aperti, servizio, bot, quota API, risorse, database, backup e ultimi lavori.
  
  Con la scheda aperta si ricontrolla ogni minuto (GitHub risponde "non cambiato" finché la VM non pubblica). Un pallino sulla scheda segnala un segnale TotalCorner nuovo.
- **Live** (scheda in basso, `js/live.js` e `js/diretta.js`): le partite delle scommesse in corso con punteggio, minuto, marcatori e corner, ognuna una volta sola anche se sta in più schedine, e per ogni pronostico se è già preso, perso, o come starebbe se finisse adesso e quanti gol mancano. In alto restano le partite con una scommessa ancora aperta; quelle in gioco ma già decise (ogni pronostico preso o perso) vanno sotto, prima delle finite. Accanto, le schedine con l'incasso «se finisse adesso». Si aggiorna ogni 20 secondi con la scheda aperta. «Tutte le partite» mostra invece ogni partita di oggi, scommessa o no: in gioco, da giocare e finite, per campionato e per sport, con il segno «giocata» su quelle scommesse (calcio e NBA da ESPN, altri campionati e pallavolo dalla VM, la pallavolo solo per le partite giocate).
  - Calcio e NBA vengono da ESPN, letto dal browser (pubblico, senza chiave, non documentato: potrebbe cambiare); i campionati che ESPN non ha da `live.json`, scritto dalla VM ogni 5 minuti. La pallavolo (set e punti di ogni set) viene da `live_volley.json`, che la VM scrive ogni 5 minuti mentre gioca una partita scommessa.
  - `js/diretta.js`, `js/live.js`, `js/calc.js` e `js/sistema.js` sono copiati uguali in `pronos_code/js/bankbet/` per la stessa scheda di Pronos: dopo una modifica vanno ricopiati là.
  - Le partite si riconoscono da nomi delle squadre, giorno e orario. Se due vanno bene allo stesso modo non se ne sceglie nessuna.
  - Legge soltanto: gli esiti li chiudono la VM o l'utente.
- **Strumenti** (in Impostazioni): calcolatore Kelly, margine del bookmaker e quote eque, valore atteso (EV), surebet/dutching.
- **Statistiche**: per periodo (30 giorni, 3 mesi, mese, anno, tutto); yield, ROI, win rate, drawdown massimo, serie, CLV e confronto tra profitto atteso e reale; profitto mensile; analisi per sport, competizione, mercato, bookmaker, strategia, fascia di quota, tag, giorno della settimana.
- **Gestione del rischio**: stop-loss giornaliero e settimanale, stop-win giornaliero, obiettivo mensile.
- **Loghi delle squadre** (`js/loghi.js`): letti una volta al giorno da `loghi.json` nel repository privato dei dati, dove li mette `strumenti/loghi.py` di pronos_code. Restano sul dispositivo e non stanno mai in questo repository, che è pubblico. Chi non ha il logo ha una maglia neutra. I loghi e le maglie fatti a mano in Pronos (`loghi_miei.json`) vincono su quelli; `js/maglia.js` è copiato da pronos_code.
- **Aspetto**: grafica rosa della stessa famiglia di Pronos, chiara (predefinita), scura o automatica, contrasti verificati (WCAG AA); spiegazione dei termini (i) toccando le etichette.
- **Impostazioni** separate dal Bankroll (icona a ingranaggio): staking, limiti, menù, sincronizzazione, backup e tema.
- **Dati**: salvati nel browser; backup/ripristino JSON, esportazione CSV (compatibile con Excel in italiano), sincronizzazione opzionale tra dispositivi tramite un repository GitHub privato.

## Link per i segnali

Qualsiasi script può aprire BankBet con una scommessa precompilata usando un link così (parametri tutti facoltativi, valori codificati per URL):

```
https://sbarbaorama.github.io/bankbet/#new?src=totalcorner&ev=Inter%20-%20Milan&comp=Serie%20A&sport=Calcio&mkt=1X2&sel=1&odds=1.85&prob=58&date=2026-10-19&tags=live&note=...&book=Snai
```

`ref` è il riferimento della partita (`bw:<id>` Betwin, `tc:<id>` TotalCorner, `bb:<id>` BasketBet): BankBet lo conserva nella scommessa e la VM (betting_max, `core/esiti.py`) lo usa per scrivere da sola esito e quota di chiusura.

Per una multipla si aggiunge `legs`, un array JSON di selezioni `{"e": evento, "m": mercato, "s": scelta, "o": quota, "r": riferimento}` (almeno due): BankBet apre il modulo con *Multipla* attiva e la quota totale calcolata.

Per un sistema si usano `sis`, un array JSON di partite `{"e": evento, "q": inizio, "p": [{"m": mercato, "s": scelta, "o": quota, "x": 1 se la quota è stimata}]}` (almeno due), `col`, gli euro a colonna, e `su`, quante partite entrano in ogni colonna (tutte se manca). Lo usa pronos_code dalle schede «Sistema» e «Pareggi». La scommessa salvata tiene le partite in `sistema` e lascia vuoto `legs`, perché la VM leggerebbe le selezioni come una multipla: gli esiti dei sistemi si segnano nell'app o li segna la VM.

## Dove stanno i dati

Il codice dell'app è pubblico, i dati no: vivono nel browser di ogni dispositivo e, se attivi la sincronizzazione, in un file `bankbet.json` dentro un **repository privato** separato. Il token GitHub è salvato solo sul dispositivo e non finisce mai nei dati sincronizzati.

Configurazione della sincronizzazione (in app: *Bankroll → Sincronizzazione GitHub*):

1. Crea un repository **privato** (es. `bankbet-data`) con un README, così esiste il branch `main`.
2. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
3. *Repository access*: solo il repository dei dati. *Permissions → Contents*: **Read and write**. Nient'altro.
4. Inserisci utente, repository e token nell'app, su ogni dispositivo.

Le modifiche fatte su dispositivi diversi vengono unite record per record (vince la modifica più recente); anche le cancellazioni si propagano.

## Installazione

- **PC**: apri l'indirizzo dell'app in Chrome o Edge e usa l'icona "Installa" nella barra degli indirizzi.
- **Android**: apri l'indirizzo in Chrome → menu ⋮ → *Aggiungi a schermata Home* / *Installa app*.

## Sviluppo locale

Nessuna dipendenza né build: sono file statici.

I test usano solo Node: `npm test`.

```bash
python -m http.server 8765
```

Poi apri http://localhost:8765. Dopo aver pubblicato una nuova versione, aggiorna `CACHE` in `sw.js` (es. `bankbet-v9`): alla prima apertura l'app scarica i file nuovi direttamente dal server e mostra l'avviso *È disponibile una nuova versione* con il pulsante **Aggiorna**. La versione in uso è indicata in fondo alla pagina Bankroll.

---

Gioca responsabilmente. Nessun metodo di staking crea un vantaggio: Kelly, Masaniello e i cicli gestiscono il rischio (le progressioni lo aumentano), ma il risultato atteso dipende solo dal valore delle tue giocate. Il simulatore serve proprio a vederlo prima di rischiare denaro vero.
