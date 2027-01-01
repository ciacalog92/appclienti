# Bottega Tech — app clienti

App per i clienti di Bottega Tech, negozio indipendente di riparazioni Mac,
iPhone e iPad a Siena. **Bottega Tech non è un centro di assistenza autorizzato
Apple**: l'app non usa loghi o nomi che possano farlo credere.

Questa è la **Fase 1** con **dati dimostrativi** e **pagamenti simulati**: nessun
addebito reale finché i pagamenti non vengono approvati e attivati.

- Progetto completo (architettura, dati, schermate, flussi, notifiche, rischi, fasi): [`docs/PROGETTO.md`](docs/PROGETTO.md)
- Contratto API e integrazione con il gestionale: [`docs/API.md`](docs/API.md)

## Struttura

```
apps/mobile      App iOS e Android (React Native, Expo SDK 58, Expo Router, TypeScript)
apps/api         API REST (Hono, Node 22): logica, permessi, push, pagamenti, gestionale
packages/shared  Contratto comune: tipi, schemi di validazione, stati, deep link
```

L'app non contiene logica di business né prezzi: mostra ciò che restituisce
l'API. L'API usa un archivio intercambiabile (`STORE_DRIVER`): in memoria per la
demo, **Supabase** o **PocketBase** in produzione, con lo stesso codice.

## Avvio in locale

Servono Node 22 o successivo.

```bash
npx npm@11 install          # dalla cartella principale
npm run dev:api             # API demo su http://localhost:4000
npm run dev:mobile          # Expo: premi i per iOS, a per Android, w per il web
```

Senza configurazione l'API parte in **modalità demo**: dati di prova in memoria,
codici OTP mostrati a schermo, nessun SMS, push o pagamento reale.

Account di prova:

| Email | Password | Contenuto |
|---|---|---|
| `demo@bottegatech.example` | `Bottega2026` | iPhone in attesa di approvazione preventivo, Mac e iPad, piano Plus, storico. Titolare della "Famiglia Rossi (demo)" con una richiesta di approvazione da Marco |
| `marco@bottegatech.example` | `Bottega2026` | Riparazione pronta per il ritiro; familiare con limite di 100 € e l'iPad di casa in riparazione (preventivo in attesa del titolare) |

Nella schermata di accesso il pulsante "Usa l'account di prova" compila i campi
(solo quando il server è in modalità demo). In Profilo, "Strumenti demo"
simula il gestionale: fa avanzare una riparazione, accetta una prenotazione in
negozio, risponde in chat, invia i promemoria.

**Telefono reale:** imposta l'indirizzo del computer, ad esempio
`EXPO_PUBLIC_API_URL=http://192.168.1.20:4000 npm run dev:mobile`.
Sull'emulatore Android usa `http://10.0.2.2:4000`.

**Build di sviluppo:** Apple, notifiche push e portachiavi richiedono moduli
nativi. Usa una development build (`npx expo run:ios`, `npx expo run:android`
oppure `npx eas-cli@latest build --profile development`). L'anteprima web va
bene per vedere schermate e flussi, ma senza push e senza accesso con Apple.

## Test e controlli

```bash
npm test                    # shared + API + controllo "nessun prezzo fisso nell'app"
npm run typecheck           # shared, API e app
npm run test:supabase -w @bottega/api     # stessa suite sull'adattatore Supabase (simulatore PostgREST)
npm run test:pocketbase -w @bottega/api   # stessa suite sull'adattatore PocketBase (simulatore)
```

I test coprono autenticazione, permessi tra clienti, prenotazione, preventivo,
pagamento e idempotenza, push (contenuti, deep link, revoca token, SMS di
riserva), integrazione firmata con il gestionale, piani, assistenza,
esportazione ed eliminazione account.

## Database

Lo schema nasce da un'unica definizione (`apps/api/src/infra/store/schema.ts`):

```bash
npm run schema:generate -w @bottega/api
```

genera `apps/api/supabase/migrations/0001_init.sql` e `0002_fase2.sql` (tabelle, vincoli, chiavi
esterne, indici, RLS attiva con accesso negato ai client) e
`apps/api/pocketbase/collections.json` (regole tutte chiuse). In entrambi i
casi solo l'API, con la chiave di servizio, legge e scrive: l'app non parla mai
direttamente con il database.

Configurazione: copia `apps/api/.env.example` in `apps/api/.env`.

## Prima del lancio

Da attivare e verificare, in quest'ordine:

1. **Account sviluppatore** Apple e Google Play; `bundleIdentifier` e `package` in `apps/mobile/app.json`.
2. **Push**: `npx eas-cli@latest init` (scrive `extra.eas.projectId`), chiave APNs e credenziali FCM su EAS, `PUSH_DRIVER=expo` sull'API.
3. **Accesso con Apple e Google**: `APPLE_AUDIENCES` e `GOOGLE_CLIENT_IDS` sull'API, `extra.googleClientIds` nell'app.
4. **Email** per i codici: `EMAIL_DRIVER=brevo` (funziona senza dominio, con un mittente verificato) o `resend` (serve un dominio), `EMAIL_API_KEY`, `EMAIL_FROM`. Gli SMS non sono ancora collegati.
5. **Gestionale**: oggi `GESTIONALE_DRIVER=db` con `GESTIONALE_DB_URL`, `GESTIONALE_DB_ANON_KEY`, `GESTIONALE_APP_KEY`, `GESTIONALE_WEBHOOK_TOKEN` (vedi `docs/API.md`); in futuro `http` con un'API del gestionale firmata HMAC.
6. **Stripe** (dopo la tua approvazione): verifica dell'account, Apple Pay e Google Pay, `@stripe/stripe-react-native` nell'app per il PaymentSheet, webhook firmato. Oggi il driver Stripe è uno scheletro che rifiuta ogni operazione.
7. **Documenti legali**: privacy policy, termini, contratto dei piani di assistenza con recesso e rinnovo, registro dei consensi.
8. **Assicurazione** (danni, furto, smarrimento): solo tramite compagnia o intermediario autorizzato, con contratto e IPID del partner. Il piano di assistenza del negozio resta un prodotto separato e non si chiama assicurazione.
9. Segreti di produzione (`JWT_SECRET`, `DATA_ENCRYPTION_KEY`, ...) e `DEMO_MODE=false`: l'API rifiuta di partire in produzione senza, e rifiuta i motori demo (`PAYMENTS_DRIVER`, `AI_DRIVER`, `GESTIONALE_DRIVER`). Al lancio: `PAYMENTS_DRIVER=off`, `AI_DRIVER=off`.
10. **App dal web**: lo stesso build (`scripts/build-vercel.mjs`) serve app e API; il manifest permette "Aggiungi alla schermata Home" su iPhone e Android.

Rigenera le icone dal monogramma con `npm run icons -w @bottega/mobile`.
