# API Bottega Tech — v1

L'API è l'unico punto in cui vive la logica: prezzi, sconti, stati, permessi,
notifiche. L'app mostra ciò che riceve. Tutti gli importi sono **interi in
centesimi di euro, IVA inclusa**. Date in ISO 8601 con fuso.

- Base: `https://<host>/v1`
- Formato: JSON (`content-type: application/json`), tranne i documenti (PDF) e il calendario (`.ics`).
- Errori: `{ "error": { "code": "...", "message": "testo in italiano", "details"?: ... } }`
  con `code` tra `bad_request`, `validation`, `unauthorized`, `forbidden`, `not_found`,
  `conflict`, `rate_limited`, `not_enabled`, `internal`.
- Risorse di altri clienti rispondono sempre `404`, mai `403`: non si rivela che esistono.

Contratto in codice: tipi delle risposte in `packages/shared/src/dto.ts`, schemi
delle richieste in `packages/shared/src/schemas.ts` (gli stessi usati dall'API
per validare e dall'app per i moduli).

## 1. Autenticazione e sessioni

| Metodo | Percorso | Note |
|---|---|---|
| POST | `/auth/register` | `RegisterSchema`. Richiede `acceptedTermsVersion` uguale a `/meta.termsVersion`. |
| POST | `/auth/login` | Email e password. Le rotte di accesso hanno un limite di 20 richieste ogni 15 minuti per indirizzo IP. |
| POST | `/auth/otp/request` | Codice di 6 cifre via `email` o `sms` (solo numeri verificati). In demo la risposta contiene `demoCode`. |
| POST | `/auth/otp/verify` | `{ challengeId, code, device }`. Il codice scade dopo 10 minuti; massimo 5 tentativi. |
| POST | `/auth/oauth` | `{ provider: apple\|google, idToken, nonce?, fullName?, device }`. L'id token viene verificato con le chiavi pubbliche del provider; serve configurare `APPLE_AUDIENCES` / `GOOGLE_CLIENT_IDS`, altrimenti `not_enabled`. |
| POST | `/auth/refresh` | Rotazione: ogni refresh token vale una volta. Il riuso di un token già usato chiude la sessione. |
| POST | `/auth/logout` | Chiude la sessione corrente. |
| POST | `/auth/logout-all` | Chiude tutte le sessioni dell'account. |
| GET | `/auth/sessions` | Sessioni attive (modello del dispositivo, piattaforma, ultimo uso). |
| DELETE | `/auth/sessions/:id` | Chiude un'altra sessione. |

Risposta di accesso (`AuthResultDTO`): `accessToken` (JWT, 15 minuti),
`refreshToken` (opaco, 30 giorni), `expiresIn`, `user`. L'app conserva i token
nel portachiavi del telefono (Keychain/Keystore) e li invia come
`Authorization: Bearer <accessToken>`.

## 2. Profilo, consensi, privacy

| Metodo | Percorso | Note |
|---|---|---|
| GET | `/meta` | Pubblico. Modalità demo, modalità pagamenti, testo "non centro autorizzato", telefono, versione termini. Solo in demo: `demoAccount`. |
| GET / PATCH | `/me` | `PATCH` accetta `fullName`, `seniorMode`. |
| POST | `/me/phone` → `/me/phone/verify` | Verifica del numero con codice SMS. |
| POST | `/me/reauth-code` | Codice via email per confermare operazioni delicate senza password (es. account Apple/Google). |
| GET / PUT | `/me/consents` | Consensi separati: `service_notifications`, `marketing`, `ai_processing`, `remote_assistance`. Ogni modifica è registrata. |
| GET | `/me/export` | Esportazione dei dati personali in JSON. |
| DELETE | `/me` | `{ confirm: "ELIMINA", password }` oppure `{ confirm, otpChallengeId, otpCode }`. Annulla prenotazioni future, disdice i piani, cancella i dati non fiscali; ricevute e fatture restano per gli obblighi di legge. |

## 3. Dispositivi, prenotazioni, riparazioni

| Metodo | Percorso | Note |
|---|---|---|
| GET | `/home` | Riepilogo per la Home. |
| GET / POST | `/devices` | Seriale e IMEI si inviano in chiaro una sola volta, vengono cifrati (AES-256-GCM) e tornano sempre mascherati. |
| GET / PATCH / DELETE | `/devices/:id` | `GET` restituisce il passaporto: garanzie, batteria nel tempo, riparazioni, documenti, totale speso. |
| GET | `/locations` | Sedi e modalità (in negozio, ritiro a domicilio, corriere). |
| GET | `/slots?locationId&serviceMode&from&days` | Orari liberi, letti dal gestionale. |
| GET | `/estimate?deviceId&problemCategory` | Stima dal listino del negozio: livelli Economy, Premium, Originale; i downgrade (LCD al posto di OLED) sono marcati. |
| GET / POST | `/bookings` | La creazione chiede lo slot al gestionale; conflitto `409` se lo slot non è più libero o se il dispositivo è già in laboratorio. |
| GET / PATCH | `/bookings/:id` | `PATCH { slotId }` per spostare. Non si modifica a meno di 2 ore dall'appuntamento. |
| POST | `/bookings/:id/cancel` | |
| POST | `/bookings/:id/calendar-link` | Link firmato a un file `.ics`, valido 15 minuti. |
| GET | `/repairs`, `/repairs/:id` | Timeline, preventivo corrente, pagamenti, documenti, importo dovuto, codice di ritiro (solo quando è pronta). Con il gestionale su database rilegge prima le schede collegate (al massimo una volta al minuto). |
| POST | `/repairs/link` | `{ code }`: collega la scheda del gestionale con il codice della ricevuta (`ABCD-2345`). `404` codice sconosciuto, `409` scheda già di un altro account, `429` dopo 10 codici sbagliati in un'ora. Solo se `features.linkRepairByCode`. |
| POST | `/repairs/:id/quote/decision` | `{ quoteVersion, decision: approve\|reject, reason? }`. Se il negozio ha emesso una versione nuova risponde `409` con `currentVersion`. |
| PUT / DELETE | `/repairs/:id/delegate` | Delega il ritiro a un'altra persona (`{ name }`). |

## 4. Piani, pagamenti, documenti

| Metodo | Percorso | Note |
|---|---|---|
| GET | `/plans` | Pubblico. Prezzi mensili e annuali, benefici, limiti, nota legale "non è una polizza". I prezzi stanno nella tabella `plans` e si cambiano da lì. |
| GET / POST | `/subscriptions` | `POST { planCode, interval, deviceIds, acceptedTermsVersion }` crea il piano "in attivazione" e restituisce anche l'intento di pagamento. |
| POST | `/subscriptions/:id/cancel` | Entro 14 giorni e senza benefici usati: recesso con rimborso; altrimenti termina a fine periodo. |
| POST | `/subscriptions/:id/replace-device` | Trasferisce la copertura su un altro dispositivo. |
| POST | `/payments/intents` | `{ purpose: repair\|subscription\|deposit, referenceId, idempotencyKey }`. L'importo lo calcola il server. Stessa chiave, stesso pagamento. |
| GET | `/payments/:id` | Stato del pagamento. |
| POST | `/payments/:id/demo-confirm` | **Solo demo**: simula l'esito (`success` / `failure`). |
| GET | `/documents` | Ricevute, garanzie, fatture, contratti dei piani. |
| POST | `/documents/:id/link` | Link firmato al file, valido 5 minuti. |

Con Stripe attivo (`PAYMENTS_DRIVER=stripe`, dopo l'approvazione) l'intento
restituisce `clientSecret` per il PaymentSheet (carta, Apple Pay, Google Pay):
i dati della carta restano a Stripe. L'esito arriverà al webhook
`POST /webhooks/stripe`, oggi disattivato; l'elaborazione dell'esito è già
protetta contro i doppioni (un pagamento riuscito si registra una volta sola).

## 5. Notifiche e assistenza

| Metodo | Percorso | Note |
|---|---|---|
| POST / DELETE | `/push-tokens` | `{ token, platform }`. Il token Expo è legato all'utente; all'uscita viene revocato. |
| GET | `/notifications?cursor=` | Centro notifiche, a pagine. Ogni push esiste anche qui. |
| GET | `/notifications/unread-count` | |
| POST | `/notifications/:id/read`, `/notifications/read-all` | |
| GET / POST | `/tickets` | Conversazioni con il negozio. |
| GET | `/tickets/:id` | Messaggi. |
| POST | `/tickets/:id/messages`, `/tickets/:id/rating` | |

### Diagnosi guidata con AI (Fase 2)

| Metodo | Percorso | Note |
|---|---|---|
| GET | `/diagnosis` | Ultime 20 diagnosi del cliente. |
| POST | `/diagnosis` | `{ deviceId, description }`. Serve il consenso `ai_processing` (altrimenti 403 con `details.consent`). Classifica col modello economico e restituisce 3 test guidati scritti dal negozio. Massimo 10 al giorno. |
| GET | `/diagnosis/:id` | |
| POST | `/diagnosis/:id/answers` | `{ answers: [{ questionId, answer: yes/no/unsure }] }`, tutte le domande. Restituisce `result` con cause, prove sicure, confidenza, avviso di sicurezza, stima **dal listino** e `nextStep` (`book` o `handoff` sotto soglia). |
| POST | `/diagnosis/:id/handoff` | Apre una chat con il negozio con il riepilogo; idempotente. |

`disclosure` va mostrato sempre accanto al risultato ("Risposta generata con
AI", AI Act art. 50); `simulated: true` indica il motore di prova della demo.

### Famiglia e azienda (Fase 2)

Fuori dal gruppo ogni percorso risponde 404. Un familiare o dipendente vede solo
i dispositivi che gli sono assegnati; titolare e amministratori vedono tutto il gruppo.

| Metodo | Percorso | Note |
|---|---|---|
| GET | `/orgs` | Gruppi di cui fai parte, con ruolo e richieste in attesa (solo per chi le decide). |
| POST | `/orgs` | `{ kind: family/business, name }`. Una famiglia per titolare, al massimo tre aziende. |
| GET | `/orgs/:id` | Persone, inviti aperti, dispositivi, approvazioni, budget e spesa del mese (ora di Roma). |
| PATCH | `/orgs/:id` | Titolare/admin: `{ name?, monthlyBudgetCents? }` (`null` = nessun budget). |
| DELETE | `/orgs/:id` | Solo il titolare: tutti escono, i dispositivi tornano ai proprietari. |
| POST | `/orgs/:id/invites` | `{ label, role: admin/member/employee, canApproveQuotes, spendingLimitCents }`. Restituisce **una sola volta** `code` (XXXX-XXXX, 7 giorni, monouso, salvato come HMAC) e `link`. Nessuna email o telefono di terzi. |
| DELETE | `/orgs/:id/invites/:inviteId` | Annulla l'invito. |
| POST | `/invites/accept` | `{ code }`. Avvisa chi ha invitato (`org.member_joined`). |
| PATCH | `/orgs/:id/members/:memberId` | `{ role?, canApproveQuotes?, spendingLimitCents? }`. Solo il titolare gestisce gli amministratori. |
| DELETE | `/orgs/:id/members/:memberId` | Rimuove (o esci tu): accesso tolto subito, i suoi dispositivi escono con lui, le sue richieste vengono annullate. |
| POST | `/orgs/:id/devices` | `{ deviceId, assignedMemberId? }`: solo dispositivi tuoi. Le riparazioni aperte seguono il dispositivo. |
| PATCH | `/orgs/:id/devices/:deviceId` | `{ assignedMemberId }` (`null` = nessuno). |
| DELETE | `/orgs/:id/devices/:deviceId` | Il proprietario del dispositivo o il titolare. |
| POST | `/approvals/:id/decision` | Titolare/admin: `{ decision: approve/reject, note? }`. Se il preventivo è cambiato o scaduto la richiesta si annulla (409). |

**Approvazione dei preventivi.** `POST /repairs/:id/quote/decision` con
`approve` da parte di un membro non amministratore diventa una richiesta al
responsabile se il membro non ha il permesso, se il totale supera il suo
limite per preventivo o se sfora il budget mensile del gruppo. La risposta è la
riparazione con `quote.status = pending` e `quote.approval` (`status`,
`reasonLabel`, `note`); i responsabili ricevono `approval.requested`, il
membro riceve `approval.decided`. Dopo un "non approvato" il membro può solo
rifiutare. Rifiutare è sempre possibile. Le notifiche non contengono importi né nomi.

Payload delle push: titolo e testo già ripuliti dal server (mai seriale,
IMEI, codici di ritiro o di sblocco) e `data = { notificationId, type, deepLink }`.
L'app apre `deepLink` solo se corrisponde a un percorso in elenco
(`packages/shared/src/deeplinks.ts`).

## 6. Strumenti demo

Attivi solo con `DEMO_MODE=true`, rifiutati altrimenti. Simulano il gestionale
per provare l'app da soli:

- `POST /demo/repairs/:id/advance` — porta la riparazione allo stato successivo (con preventivo, ricambio, collaudo).
- `POST /demo/bookings/:id/check-in` — accetta in negozio una prenotazione: nasce la riparazione.
- `POST /demo/tickets/:id/reply` — risposta del tecnico in chat.
- `POST /demo/jobs/run` — esegue subito i promemoria pianificati.

---

# Integrazione con il gestionale

Il gestionale del negozio è la fonte di verità per listino, slot, stati delle
riparazioni, preventivi, pagamenti al banco e documenti fiscali. Il negozio
lavora solo dal gestionale: l'app clienti non ha funzioni di amministrazione.

## Firma delle chiamate (entrambe le direzioni)

```
x-bt-timestamp: <secondi Unix>
x-bt-signature: hex(HMAC-SHA256(GESTIONALE_HMAC_SECRET, "<timestamp>.<METODO>.<percorso con query>.<corpo>"))
```

- Finestra di validità ±5 minuti; firma confrontata a tempo costante.
- Le chiamate in uscita portano anche `Authorization: Bearer <GESTIONALE_API_KEY>`.
- Le firme non valide sono rifiutate con `401` e registrate nel log di audit.

## Dal gestionale all'API — `POST|PUT /v1/integrations/gestionale/...`

Ogni chiamata in scrittura deve avere `Idempotency-Key`: lo stesso tentativo
ripetuto restituisce la stessa risposta senza duplicare nulla.

| Metodo | Percorso | Corpo | Effetto |
|---|---|---|---|
| PUT | `/repairs/:ref` | `GestionaleRepairUpsertSchema` | Crea o aggiorna la pratica. Push "dispositivo ricevuto". |
| POST | `/repairs/:ref/events` | `GestionaleRepairEventSchema` (`eventId` univoco) | Nuovo stato in timeline, note, foto. Push dello stato (pronta, ritardo, ricambio arrivato...). Eventi già visti vengono ignorati. |
| POST | `/repairs/:ref/quotes` | `GestionaleQuoteSchema` | Nuova versione del preventivo; la precedente viene superata. Push "preventivo da approvare". |
| POST | `/repairs/:ref/verify-pickup` | `{ code }` | Verifica il codice di ritiro mostrato dal cliente. |
| POST | `/repairs/:ref/payments` | `GestionaleInStorePaymentSchema` | Pagamento al banco; genera la ricevuta. |
| PUT | `/price-list` | `GestionalePriceListSchema` | Sostituisce il listino usato per stime e preventivi. |
| POST | `/documents` | `GestionaleDocumentSchema` (PDF in base64) | Fatture e altri documenti; il dispositivo e la pratica devono appartenere al cliente. |
| POST | `/tickets/:id/messages` | `GestionaleTicketMessageSchema` | Risposta del tecnico in chat. Push. |
| POST | `/battery-readings` | `GestionaleBatteryReadingSchema` | Misura della batteria fatta in negozio. |

Gli aggiornamenti concorrenti sulla stessa pratica usano un numero di versione:
in caso di conflitto l'API rilegge la pratica e riprova.

## Gestionale su database (`GESTIONALE_DRIVER=db`)

Il gestionale attuale è un sito statico che scrive nel suo progetto Supabase.
L'API non ne usa la chiave service_role:

- legge le schede con `POST <GESTIONALE_DB_URL>/rest/v1/rpc/app_riparazioni`
  (chiave pubblica anon + `GESTIONALE_APP_KEY`, di cui il gestionale conserva
  solo l'impronta SHA-256). La funzione restituisce id, numero, codice, tipo,
  modello, stato, difetto, consegna prevista e la storia degli stati (stato e
  data, senza email dello staff). Mai seriale, codice di sblocco, firma, note
  interne o dati di cassa;
- riceve `POST /v1/integrations/gestionale-db/schede` con
  `Authorization: Bearer <GESTIONALE_WEBHOOK_TOKEN>` e corpo `{ "id": "<uuid scheda>" }`
  dal trigger del gestionale (pg_net) quando una scheda cambia stato. L'avviso
  porta solo l'id: l'API rilegge la scheda, quindi un avviso falso non cambia nulla.

Stati: accettata → ricevuta, diagnosi → diagnosi, attesa_ricambi → attesa
ricambio, in_lavorazione → in riparazione, pronta e non_riparabile → pronta
(ritiro con la ricevuta, senza codice in app), consegnata → consegnata,
annullata → annullata. Prenotazioni, chat e pagamenti in app risultano spenti
(`GET /v1/meta` → `features`).

## Dall'API al gestionale — `<GESTIONALE_BASE_URL>/api/app/v1/...`

| Metodo | Percorso | Quando | Modo |
|---|---|---|---|
| GET | `/slots?locationId&serviceMode&from&days` | Il cliente sceglie l'orario | sincrono |
| POST | `/bookings` | Nuova prenotazione | sincrono; `409` se lo slot è stato preso |
| POST | `/bookings/:ref/reschedule` | Cambio orario | sincrono |
| POST | `/bookings/:ref/cancel` | Annullamento | sincrono |
| POST | `/quotes/decisions` | Risposta al preventivo | outbox |
| POST | `/payments` | Pagamento riuscito in app | outbox |
| POST | `/tickets/messages` | Messaggio del cliente | outbox |
| POST | `/messages/fallback` | Push "pronta" non consegnata entro 15 minuti: il gestionale manda SMS o WhatsApp | outbox |

L'outbox ritenta a ogni giro dei job pianificati (ogni `JOBS_INTERVAL_SECONDS`,
predefinito 60 secondi), fino a 8 tentativi; poi il messaggio resta `failed` e
segnalato nei log per un intervento manuale.
