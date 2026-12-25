# Bottega Tech Siena · Interfaccia clienti

Il tema Studio è applicato al progetto Expo in `apps/mobile`. Le 36 schermate usano il contenitore `Screen`. La testata resta antracite. I contenuti e il dock seguono il tema di sistema oppure la scelta Giorno o Notte. Il profilo consente anche di attivare il testo grande.

## Componenti

- `src/theme/tokens.ts` definisce i colori semantici, la tipografia, le dimensioni minime e i raggi. `brand` contiene le combinazioni per le superfici antracite.
- `src/ui/Cornice.tsx` contiene il marchio, la testata illustrata e il profilo di Siena. Il telefono è decorativo e viene nascosto quando il testo richiede più spazio.
- `src/ui/Screen.tsx` gestisce le aree sicure, i contenuti e le azioni fisse. `src/app/(app)/(tabs)/_layout.tsx` gestisce la barra e il profilo.
- `scripts/render-icons.mjs` rigenera le icone native, splash e web. Utilizza Playwright con Chromium già disponibili. Per indicare un eseguibile locale è possibile impostare `CHROMIUM_PATH`.

## Dock in vetro

Nelle quattro sezioni e nel profilo il dock si riduce mentre scorri verso il basso. Le etichette tornano quando risali. Ogni scheda conserva la sua modalità automatica. Se usi il comando manuale, la scelta resta attiva anche cambiando scheda fino al prossimo scorrimento significativo.

Il componente `DockScrollView` osserva solo lo scorrimento verticale della pagina attiva. In discesa richiede 24 punti di movimento e almeno 32 punti di distanza dalla cima. In risalita bastano 12 punti o il ritorno in cima. I rimbalzi oltre il contenuto e il trascinamento orizzontale delle schede dei dispositivi non cambiano la dimensione del dock.

Il pulsante con la freccia a destra passa dalla barra con etichette a quella compatta, con le quattro icone ancora attive. Si può anche scorrere sulla barra verso il basso per ridurla e verso l’alto per espanderla.

Quando tocchi una scheda, anche quella già aperta, la lente si solleva e ingrandisce l’icona. Se mantieni il dito sullo schermo la lente resta sollevata. Puoi trascinarla in entrambe le direzioni. Le etichette restano ferme e quella in grassetto indica la destinazione. Al rilascio si apre la scheda più vicina. Se il gesto viene annullato resta aperta la schermata iniziale. Il pulsante del profilo rimane separato.

- Sul web, usa Tab per raggiungere il dock. Le frecce orizzontali cambiano scheda, Home ed End vanno agli estremi. Un altro Tab raggiunge il comando di riduzione.
- La lente ingrandisce una copia delle icone esclusa dalla lettura vocale. Sul web `Refraction.web.tsx` crea localmente una mappa SVG che curva i contorni e separa i colori vicino al bordo. Se il filtro è disattivato rimangono i riflessi e l’ingrandimento. Su iOS e Android i riflessi sono disegnati con gradienti SVG. Con movimento ridotto la selezione è immediata e la lente resta a riposo.
- In `src/ui/dock` il file `model.ts` contiene le misure e le coordinate condivise. `GlassDock.web.tsx` e `glass.module.css` gestiscono il vetro e il puntatore. `GlassDock.tsx` usa Animated, PanResponder e SVG su iOS e Android. Il movimento segue la preferenza di sistema per la riduzione delle animazioni.

## Verifiche

Con Node 22.6 o successivo, dalla radice del repository, si possono eseguire senza backend o dipendenze aggiuntive i controlli seguenti.

```sh
node --experimental-strip-types apps/mobile/scripts/check-studio.mjs
node --experimental-strip-types apps/mobile/scripts/check-dock.mjs
node apps/mobile/scripts/check-no-prices.mjs
```

Per lint e verifica TypeScript servono le dipendenze del monorepo definite in `package-lock.json`, incluse [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/) e [TypeScript](https://www.npmjs.com/package/typescript). In un ambiente già predisposto eseguire i comandi seguenti.

```sh
npm run typecheck -w @bottega/mobile
npm run lint -w @bottega/mobile
```

Per la prova visiva seguire il README di progetto in un ambiente demo isolato. Impostare solo l'API di test prima di avviare `npm run dev:mobile`. Verificare che siano visibili il badge Demo e l'avviso sui dati di prova. Il ramo mantiene le integrazioni dell'app originale. Il cambio di tema da solo non abilita la modalità demo.

- Controllare l'accesso, la Home, le quattro sezioni della barra e il profilo con entrambi i temi e testo grande.
- Toccare due volte la stessa scheda, tenere premuto, trascinare sulle quattro icone e annullare il gesto. Verificare che la lente segua il dito fino al rilascio, senza anticipare la navigazione. Ripetere sul dock compatto.
- Scorrere in entrambe le direzioni, anche senza tornare in cima. Controllare che la bolla resti allineata all’icona selezionata e che con movimento ridotto il cambio sia immediato. Ripetere dopo un cambio di scheda.
- Provare il collegamento da ricevuta e da link QR di prova, gli errori, la cronologia e il QR di ritiro se fornito dall'API. Il QR di ritiro rimane scuro su fondo chiaro.
- Controllare i piani mensili e annuali, i documenti e le schermate di assistenza senza inviare messaggi o eseguire pagamenti. Importi, disponibilità e stati rimangono dati del backend.
- Verificare le etichette con VoiceOver e TalkBack e il focus da tastiera sul web.

## Pubblicazione

Il ramo `codex/studio-area-clienti` è escluso dai deploy automatici di Vercel tramite una regola mirata in `vercel.json`. Le impostazioni degli altri rami restano invariate.
