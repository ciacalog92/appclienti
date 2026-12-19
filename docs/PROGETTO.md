# Bottega Tech — App clienti · Progetto tecnico

> Documento da leggere **prima del codice**. Descrive architettura, schema dati,
> schermate, flussi, notifiche, rischi e piano a fasi. La Fase 1 (MVP) è
> implementata in questo repository con **dati demo etichettati** e **pagamenti
> simulati**: nessun addebito reale finché non lo approvi.

Bottega Tech è un negozio indipendente di Siena. **Non è un centro autorizzato
Apple** e l'app non usa logo, icone, font o nomi Apple che possano indurre in
errore. I nomi dei prodotti (iPhone, iPad, Mac, Apple Watch) compaiono solo per
indicare i dispositivi su cui si interviene.

---

## 0. Principi guida

1. **Il backend decide, l'app mostra.** Prezzi, sconti, stati, permessi,
   scadenze e importi da pagare arrivano sempre dall'API. L'app non contiene
   listini né regole di business.
2. **Il gestionale è la fonte di verità** per listino, magazzino, slot e stati
   riparazione. L'API dell'app è un livello sicuro davanti al gestionale.
3. **Backend intercambiabile.** Supabase o PocketBase dietro le stesse porte
   (interfacce). Nessuna query diretta dall'app al database.
4. **Privacy per impostazione.** Seriale e IMEI cifrati e sempre mascherati,
   notifiche push senza dati sensibili, consensi separati, log accessi.
5. **Pochi messaggi, tutti utili.** Le push sono transazionali; il marketing
   esiste solo con consenso separato e frequenza limitata.
6. **Leggibile da tutti.** Contrasto alto, target ≥ 44 pt, Dynamic Type,
   VoiceOver/TalkBack, modalità anziani.

---

## 1. Architettura

```mermaid
flowchart LR
  subgraph Cliente
    APP["App Bottega Tech<br/>Expo · React Native · TS"]
  end
  APP -- "HTTPS · REST /v1 · JWT" --> API["API Bottega Tech<br/>Hono · Node 22 · TS"]
  API --> STORE[("Store<br/>Supabase Postgres | PocketBase")]
  API --> FILES[("File<br/>Supabase Storage | PocketBase")]
  API --> PUSH["Expo Push Service"]
  PUSH --> APNS["APNs (iOS)"]
  PUSH --> FCM["FCM (Android)"]
  API --> PAY["Stripe Billing<br/>Apple Pay · Google Pay<br/>(oggi: provider DEMO)"]
  API -. "Fase 2" .-> AI["LLM lato server<br/>economico + superiore"]
  API <-- "API versionate · HMAC · idempotenza" --> GEST["Gestionale negozio"]
  GEST --> SMS["SMS / WhatsApp<br/>(fallback)"]
```

### 1.1 Livelli

| Livello | Responsabilità | Dove nel repo |
|---|---|---|
| **App** (Expo) | Presentazione, navigazione, deep link, registrazione token push, cache dati (React Query), modalità anziani. Nessuna regola di business. | `apps/mobile` |
| **Contratto condiviso** | Schemi zod delle richieste, tipi DTO, enum di stato con etichette italiane, costruttore dei deep link. | `packages/shared` |
| **API** | Autenticazione, autorizzazione (policy per cliente/famiglia/azienda), servizi di dominio, job pianificati, integrazione gestionale, audit. | `apps/api/src/domain`, `apps/api/src/http` |
| **Porte e adapter** | Interfacce verso persistenza, file, push, pagamenti, OTP, gestionale, identità Apple/Google, AI. Ogni porta ha un adapter demo e uno reale. | `apps/api/src/infra` |

### 1.2 Porte (interfacce) e adapter

| Porta | Adapter demo (attivo) | Adapter reale |
|---|---|---|
| `Store` (tabelle) | Memoria | Supabase (Postgres via PostgREST), PocketBase (SDK JS) |
| `FileStorage` | Memoria | Supabase Storage / PocketBase files (Fase 1 go-live) |
| `PushSender` | Console + log | Expo Push API → APNs/FCM, con ricevute di consegna |
| `PaymentProvider` | Demo (nessun addebito) | Stripe PaymentIntents + Billing (da attivare dopo tua approvazione) |
| `OtpSender` | Log + codice mostrato solo in demo | Email transazionale + SMS (es. provider italiano) |
| `IdentityVerifier` | — | Apple e Google: verifica `id_token` su JWKS ufficiali |
| `GestionaleClient` | Simulatore (slot, conferme) | HTTP verso API gestionale |
| `AiProvider` | Motore simulato a regole (etichettato come prova) | Claude via API Anthropic, solo lato server: modello economico per classificazione e casi semplici, superiore per i casi complessi |

### 1.3 Perché un'API propria e non l'app collegata direttamente a Supabase

- Requisito "nessuna logica di business nel frontend" e "backend intercambiabile":
  con un client Supabase nell'app la logica finirebbe in RLS/Edge Functions
  legate al fornitore.
- Le chiavi (Stripe, AI, gestionale, SMS) restano solo sul server.
- Un'unica policy di autorizzazione testabile, uguale su Supabase e PocketBase.
- Il gestionale parla con un solo endpoint stabile e versionato.

Le tabelle Supabase hanno comunque **RLS attivo senza policy pubbliche**
(difesa in profondità): il ruolo `anon` non legge nulla, solo l'API con
`service_role` accede.

### 1.4 Autenticazione e sessioni

- Email/password (scrypt), **Sign in with Apple**, **Google** (verifica
  `id_token` lato server), **OTP** a 6 cifre via email o SMS (scadenza 10 min,
  max 5 tentativi, codice salvato solo come hash).
- Access token JWT 15 minuti + refresh token opaco 30 giorni, **ruotato a ogni
  uso**; il riuso di un refresh token già usato revoca la sessione (furto).
- Ogni sessione = un dispositivo, con nome e ultimo accesso. **Logout da tutti i
  dispositivi** revoca sessioni e token push.
- Verifica numero di telefono via OTP SMS.
- Rate limit su login e OTP, audit log degli accessi.

### 1.5 Integrazione gestionale

- **In ingresso** (gestionale → API): `/v1/integrations/gestionale/*`, firma
  HMAC-SHA256 con timestamp (anti-replay ±5 min), `eventId` per idempotenza.
  Stati riparazione, preventivi, listino, documenti, messaggi tecnico,
  pagamenti in negozio, verifica codice ritiro.
- **In uscita** (API → gestionale): slot disponibili, creazione/modifica/annullo
  prenotazioni, decisioni sui preventivi, richieste di fallback SMS/WhatsApp.
- **Conflitti**: ogni riparazione ha `version`; gli eventi fuori ordine vengono
  inseriti in timeline ma non fanno tornare indietro lo stato; gli stati finali
  (consegnata, annullata) non si riaprono dall'app. Le decisioni sui preventivi
  portano la versione del preventivo: se nel frattempo il negozio l'ha
  sostituito, l'app riceve `409` e mostra quello nuovo.
- **Pagamenti idempotenti**: chiave di idempotenza obbligatoria, importo sempre
  calcolato dal server.

### 1.6 Hosting consigliato

API in container in UE (es. Fly.io Francoforte/Parigi, Railway EU, Render EU o
VPS Aruba/Hetzner); Supabase regione `eu-central`; oppure PocketBase sulla
stessa VPS con backup giornalieri cifrati. Build app con **EAS** (Expo).

---

## 2. Schema dati

Schema completo e commentato: `apps/api/supabase/migrations/0001_init.sql`
(Postgres) e `apps/api/pocketbase/collections.json` (PocketBase, generati dalla
stessa definizione in `apps/api/src/infra/store/schema.ts`). Tutte le chiavi
sono UUID, tutte le date ISO 8601 UTC.

La migrazione `0001` contiene **solo le 29 tabelle della Fase 1**. Le tabelle
indicate qui sotto come Fase 2 o 3 (passaggio di proprietà, certificati di
cancellazione, wallet, coupon, sinistri, assistenza remota, permute) sono
progettate ma arriveranno con migrazioni successive, insieme alle funzioni.
La migrazione `0002_fase2.sql` aggiunge le tabelle della Fase 2 man mano che
le funzioni vengono realizzate (per ora `diagnosis_sessions`).

### 2.1 Identità e organizzazioni

| Tabella | Campi principali | Note |
|---|---|---|
| `users` | email, phone, phone_verified_at, password_hash, full_name, senior_mode, deleted_at | Cancellazione = anonimizzazione |
| `auth_identities` | user_id, provider (apple/google), subject | Unico per provider+subject |
| `sessions` | user_id, refresh_hash, prev_refresh_hash, device_name, platform, expires_at, revoked_at | Rotazione refresh: il riuso dell'hash precedente chiude la sessione |
| `otp_challenges` | channel, destination_hash, purpose, code_hash, attempts, expires_at | Retention 24 h |
| `organizations` | kind (family/business), name, owner_user_id, monthly_budget_cents | Famiglia o azienda |
| `memberships` | org_id, user_id, role (owner/admin/member/employee), status, can_approve_quotes, spending_limit_cents | Permessi; `spending_limit_cents` = limite per singolo preventivo |
| `org_invites` | org_id, invited_by_user_id, label, role, can_approve_quotes, spending_limit_cents, code_hash, expires_at, accepted_*, revoked_at | Fase 2. Codice monouso di 7 giorni salvato come HMAC; nessun dato di contatto di terzi |
| `approval_requests` | org_id, repair_id, quote_id, quote_version, requested_by_user_id, amount_cents, reason (role/member_limit/budget), status, decided_by_user_id, note | Fase 2. Richieste al responsabile quando un membro non può approvare da solo |

### 2.2 Dispositivi e passaporto

| Tabella | Campi principali | Note |
|---|---|---|
| `devices` | owner_user_id, org_id, category, model, capacity_gb, color, serial_enc, serial_last4, imei_enc, imei_last4, purchase_date, apple_warranty_until, shop_warranty_until, is_primary | Seriale/IMEI cifrati AES-256-GCM |
| `battery_readings` | device_id, health_pct, cycle_count, source (shop/customer), measured_at | Andamento salute |
| `passport_transfers` | device_id, from_user_id, to_user_id, token_hash, expires_at, completed_at | Fase 2 (QR) |
| `erasure_certificates` | device_id, method, performed_at, technician, document_id | Fase 2 |

### 2.3 Riparazioni

| Tabella | Campi principali | Note |
|---|---|---|
| `locations` | name, address, phone, opening_hours, services | Sedi |
| `price_list_items` | sku, device_category, model_match, repair_type, part_tier, price_cents, duration_minutes, warranty_months, is_downgrade, active, list_version | Dal gestionale |
| `bookings` | customer_user_id, device_id, location_id, service_mode, starts_at, ends_at, problem_category, problem_description, est_min_cents, est_max_cents, status, gestionale_ref | Prenotazioni |
| `repairs` | code, device_id, customer_user_id, org_id, booking_id, status, technician_name, estimated_ready_at, pickup_code_hash, pickup_delegate_name, version, gestionale_ref | Stato autorevole dal gestionale |
| `repair_events` | repair_id, status, occurred_at, public_note, technician_name, photos (JSON: url, didascalia, prima/dopo), external_event_id | Timeline, idempotente |
| `quotes` | repair_id, version, status, total_cents, valid_until, decided_at, decided_by | Preventivi |
| `quote_lines` | quote_id, kind (part/labor/discount), description, part_tier, qty, unit_price_cents, is_downgrade | Dettaglio |

### 2.4 Pagamenti, piani e fedeltà

| Tabella | Campi principali | Note |
|---|---|---|
| `payments` | user_id, purpose (repair/deposit/subscription), reference_id, amount_cents, status, provider, provider_ref, idempotency_key | Nessun dato carta |
| `plans` | code, name, monthly_cents, yearly_cents, max_devices, benefits (json), active | Prezzi modificabili da backend |
| `subscriptions` | plan_id, owner_user_id, org_id, interval, status (incomplete/active/past_due/suspended/cancelled), current_period_end, cancel_at_period_end | Stripe Billing |
| `subscription_devices` | subscription_id, device_id | Trasferibile su nuovo dispositivo |
| `benefit_usages` | subscription_id, benefit_code, repair_id, amount_cents, used_at | Benefici usati |
| `wallet_accounts` / `wallet_transactions` | balance_cents; kind (savings/credit/trade_in/refund/spend) | Salvadanaio e credito (Fase 2) |
| `coupons` / `coupon_redemptions` | code, kind, value, conditions, stackable, expires_at | Fase 2 |
| `insurance_claims` | partner, policy_ref, device_id, status, photos, ipid_document_id | Solo tramite partner autorizzato (Fase 3) |

### 2.5 Assistenza, notifiche, documenti, privacy

| Tabella | Campi principali | Note |
|---|---|---|
| `support_tickets` | user_id, subject, category, status, rating | Chat assistenza |
| `ticket_messages` | ticket_id, author_kind (customer/staff/system), body, attachments | Numeri carta mascherati al salvataggio |
| `remote_sessions` | ticket_id, kind (video/screen/mac_control), consent_at, started_at, ended_at, log | Fase 2 |
| `diagnosis_sessions` | user_id, device_id, description (ripulita), problem_category, status, complexity, questions, result, confidence_pct, engine, ticket_id | Fase 2, realizzata |
| `notifications` | user_id, type, category, title, body, deep_link, read_at, push_status, fallback_status | Centro notifiche interno |
| `push_tokens` | user_id, session_id, token, platform, revoked_at | Revoca a logout |
| `consents` | user_id, kind (service_notifications/marketing/ai/remote_assistance), granted, policy_version, created_at | Storico append-only |
| `documents` | owner_user_id, device_id, repair_id, kind, title, file_id, issued_at | Fatture, ricevute, garanzie |
| `trade_in_valuations` / `refurbished_items` / `wishlist_items` | … | Fase 2 |
| `audit_log` | actor_kind, actor_id, action, entity, entity_id, at, meta | Retention 12 mesi |
| `outbox` | topic, payload, status, attempts | Messaggi verso gestionale (fallback SMS) |
| `idempotency_keys` | key, scope, response | Pagamenti e webhook |

### 2.6 Regola di accesso (tenancy)

Un utente vede un dispositivo, e tutto ciò che è collegato (riparazioni,
preventivi, pagamenti, documenti), se:

1. ne è il proprietario (`owner_user_id`), **oppure**
2. il dispositivo appartiene a una famiglia/azienda in cui è `owner` o `admin`
   attivo, **oppure**
3. è membro attivo della stessa organizzazione e il dispositivo è assegnato a lui.

Tutto il resto risponde **404** (non 403), per non rivelare l'esistenza dei dati.
La regola è in un solo modulo (`apps/api/src/domain/policy.ts`) ed è coperta da
test automatici.

---

## 3. Schermate

| # | Schermata | Contenuto principale | Fase |
|---|---|---|---|
| 1 | Onboarding e login | Benvenuto, dichiarazione "negozio indipendente", email/password, Apple, Google, codice OTP, registrazione | 1 |
| 2 | Home | Saluto, dispositivo principale, riparazione in corso con stato, piano attivo e benefici residui, azioni rapide | 1 (salute: 2) |
| 3 | Dispositivi | Elenco, aggiungi dispositivo, dispositivo principale | 1 |
| 4 | Passaporto dispositivo | Dati mascherati, garanzie con scadenze, storico riparazioni, batteria, documenti | 1 (permuta, QR: 2) |
| 5 | Salute | Controllo mensile guidato, punteggio, una azione alla volta | 2 |
| 6 | Diagnosi AI | Descrizione testo/voce, foto, test guidati, cause probabili e fasce prezzo | 2 |
| 7 | Preventivo | Righe ricambio/manodopera, livelli Economy/Premium/Originale, downgrade evidenziato, approva/rifiuta | 1 |
| 8 | Prenotazione | Dispositivo → problema → sede e modalità → giorno/fascia reali → riepilogo con prezzo stimato, documenti, backup, Trova il mio | 1 |
| 9 | Tracking riparazione | Timeline, tecnico, foto, preventivo, pagamento, codice ritiro QR, delega | 1 (Live Activity: 3) |
| 10 | Piani e benefici | Catalogo da backend, mensile/annuale, benefici usati, rinnovo, cancellazione | 1 |
| 11 | Sinistro partner | Polizza del partner, IPID, franchigia, esclusioni, denuncia con foto | 3 |
| 12 | Assistenza | Chat con il negozio, ticket con storico e valutazione | 1 (video, schermo: 2) |
| 13 | Anti-truffa | Incolla/fotografa SMS, email, link e ricevi valutazione | 2 |
| 14 | Permuta | Valutazione guidata, offerta, prenota verifica | 2 |
| 15 | Ricondizionati | Catalogo, grado, batteria, sconto piano, lista desideri | 2 |
| 16 | Wallet | Credito, salvadanaio, coupon, punti, referral | 2 |
| 17 | Documenti | Fatture, ricevute, garanzie, contratti, consensi | 1 |
| 18 | Notifiche | Centro notifiche interno con deep link | 1 |
| 19 | Profilo famiglia/azienda | Membri, inviti, permessi, budget, approvazioni (realizzata: `/gruppi`, `/gruppi/{id}`, `/invito/{codice}`) | 2 |
| 20 | Privacy e consensi | Consensi separati, esporta dati, cancella account, sessioni attive | 1 |
| 21 | Accessibilità | Modalità anziani, dimensione testo | 1 |

---

## 4. Flussi principali

### 4.1 Registrazione → primo iPhone → prenotazione (Fase 1)

1. Benvenuto → "Crea account" (email, password, nome; consensi separati non
   preselezionati) oppure Apple/Google/OTP.
2. Permesso notifiche chiesto **dopo** la prima azione utile (prenotazione), non
   all'avvio. Il token viene registrato per la sessione corrente.
3. "Aggiungi dispositivo": categoria, modello, capacità, colore, seriale/IMEI
   facoltativi (mostrati sempre mascherati).
4. "Prenota riparazione": dispositivo → problema (categoria + descrizione) →
   sede e modalità (in negozio; domicilio/corriere se il gestionale li offre)
   → giorno e fascia **letti dal gestionale** → riepilogo con **fascia di
   prezzo dal listino**, tempi, documenti da portare, promemoria backup e
   disattivazione Trova il mio iPhone.
5. Conferma → push "Prenotazione confermata" + voce nel centro notifiche +
   file `.ics` per il calendario. Promemoria automatico 24 ore prima.

### 4.2 Cambio stato dal gestionale (Fase 1)

```mermaid
sequenceDiagram
  participant G as Gestionale
  participant A as API
  participant D as Store
  participant P as Expo Push
  participant C as App cliente
  G->>A: POST /v1/integrations/gestionale/repairs/{ref}/events (HMAC, eventId)
  A->>A: verifica firma, idempotenza, versione
  A->>D: evento in timeline + stato riparazione
  A->>D: notifica interna (titolo e testo senza dati sensibili)
  A->>P: push con deep link bottegatech://riparazioni/{id}
  P-->>C: notifica
  C->>A: GET /v1/repairs/{id}
  A-->>C: timeline aggiornata
  Note over A,G: se "pronta" e la push non risulta consegnata<br/>entro 15 min → outbox → SMS/WhatsApp dal gestionale
```

### 4.3 Preventivo → approvazione → pagamento → documenti (Fase 1)

1. Il gestionale pubblica il preventivo (versione N) → stato "attesa approvazione"
   → push "Preventivo pronto".
2. Il cliente vede righe ricambio/manodopera, livello ricambio con spiegazione e,
   se Economy LCD su iPhone OLED, l'avviso **downgrade**.
3. Approva (con versione N) o rifiuta con motivo. Se il negozio ha già emesso la
   versione N+1 → `409`, l'app ricarica.
4. Pagamento in app (oggi **DEMO**) o in negozio. L'importo è calcolato dal
   server sul preventivo approvato; chiave di idempotenza obbligatoria.
5. Pagamento riuscito → ricevuta PDF e, alla consegna, garanzia digitale nella
   sezione Documenti; push "Pagamento riuscito".

### 4.4 Ritiro

Stato "pronta" → codice ritiro (QR + 8 caratteri) visibile solo al titolare →
delega opzionale a un'altra persona (nome) → il negozio scansiona e verifica con
`/verify-pickup` → stato "consegnata" → garanzia attiva.

### 4.5 Piano assistenza

Catalogo dal backend → scelta mensile/annuale (annuale = 10 mensilità) →
dispositivi coperti → riepilogo con **condizioni, limiti, rinnovo e recesso** →
pagamento (DEMO) → piano attivo. Pagamento fallito → `past_due` → dopo il
periodo di tolleranza `suspended` con push e banner. Cancellazione a fine
periodo in due tocchi.

### 4.6 Cancellazione account

Conferma con password o OTP → sessioni e token push revocati → dati personali
anonimizzati → fatture e documenti fiscali conservati 10 anni in forma
pseudonimizzata (obbligo civilistico/fiscale) → email di conferma.

### 4.7 Diagnosi AI (Fase 2, regole già fissate)

Classificazione e messaggi semplici → modello economico; diagnosi complessa →
modello superiore. L'AI riceve solo listino e dati forniti dall'API, risponde in
JSON validato; **non inventa prezzi né tempi**, dichiara il livello di confidenza
e "serve verifica in negozio" quando necessario; sotto soglia → operatore umano.
Si attiva solo con consenso AI.

**Stato: realizzata (Fase 2, primo blocco).** Come funziona nel codice:

- `infra/ai`: porta `AiProvider` con due adapter. `DemoAiProvider` (regole fisse,
  nessuna rete) e `ClaudeAiProvider` (`AI_DRIVER=anthropic`, chiave
  `ANTHROPIC_API_KEY` solo nelle variabili del server). Modelli configurabili:
  `AI_MODEL_FAST` (predefinito `claude-haiku-5-5`) e `AI_MODEL_DEEP`
  (predefinito `claude-opus-5-5`, con modello di riserva lato API in caso di rifiuto).
- Output in JSON vincolato a uno schema zod e rivalidato dal dominio; se il testo
  contiene prezzi, importi o tempi di riparazione viene scartato e la diagnosi
  passa a un tecnico. La stima mostrata arriva sempre da `price_list_items`.
- Al modello vanno solo categoria e modello del dispositivo, descrizione già
  ripulita (carte, IMEI, seriali e codici mascherati), risposte ai test e nomi
  degli interventi a listino. Mai seriale, IMEI, nome o prezzi.
- Test guidati scritti dal negozio (`domain/diagnosis-tests.ts`); avvisi di
  sicurezza fissi per liquidi e batteria gonfia aggiunti dal server.
- Modello superiore se la classificazione dice "complesso" o se il cliente
  risponde "Non so" a 2 domande su 3. Soglia `AI_CONFIDENCE_THRESHOLD` (60):
  sotto, il pulsante principale diventa "Parla con un tecnico" (apre la chat con il riepilogo).
- Tabella `diagnosis_sessions` (migrazione `0002_fase2.sql`), inclusa
  nell'export dei dati e cancellata con l'account.

---

## 5. Matrice notifiche

Regole comuni: nessun seriale, IMEI, codice sblocco, importo o nome di terzi
nel testo push; solo modello del dispositivo. Ogni push esiste anche nel centro
notifiche interno. Deep link verso la schermata esatta. Canali Android separati
per categoria.

| Evento | Quando | Categoria | Titolo push | Deep link | Consenso | Fallback | Fase |
|---|---|---|---|---|---|---|---|
| `booking.confirmed` | Prenotazione creata/confermata | prenotazioni | Prenotazione confermata | `/prenotazioni/{id}` | servizio | — | 1 |
| `booking.reminder` | 24 h prima | prenotazioni | Promemoria appuntamento | `/prenotazioni/{id}` | servizio | — | 1 |
| `booking.changed` | Modifica/annullo dal negozio | prenotazioni | Prenotazione aggiornata | `/prenotazioni/{id}` | servizio | — | 1 |
| `repair.received` | Stato "ricevuta" | riparazioni | Dispositivo ricevuto | `/riparazioni/{id}` | servizio | — | 1 |
| `repair.status` | Diagnosi, in riparazione, collaudo | riparazioni | Aggiornamento riparazione | `/riparazioni/{id}` | servizio | — | 1 |
| `quote.ready` | Preventivo pubblicato | riparazioni | Preventivo da approvare | `/riparazioni/{id}/preventivo` | servizio | — | 1 |
| `repair.part_arrived` | Ricambio arrivato | riparazioni | Ricambio arrivato | `/riparazioni/{id}` | servizio | — | 1 |
| `repair.delayed` | Data prevista spostata > 24 h | riparazioni | Aggiornamento sui tempi | `/riparazioni/{id}` | servizio | — | 1 |
| `repair.ready` | Stato "pronta" | riparazioni | Il tuo dispositivo è pronto | `/riparazioni/{id}` | servizio | **SMS/WhatsApp** se non consegnata in 15 min | 1 |
| `repair.pickup_reminder` | 24 h dopo "pronta" | riparazioni | Ti aspettiamo per il ritiro | `/riparazioni/{id}` | servizio | — | 1 |
| `payment.succeeded` | Pagamento riuscito | pagamenti | Pagamento ricevuto | `/documenti` | servizio | — | 1 |
| `payment.failed` | Pagamento fallito | pagamenti | Pagamento non riuscito | `/piani` o `/riparazioni/{id}` | servizio | — | 1 |
| `subscription.renewal` | 7 giorni prima del rinnovo annuale | piani | Rinnovo del piano | `/piani` | servizio | — | 1 |
| `subscription.suspended` | Dopo pagamento fallito e tolleranza | piani | Piano sospeso | `/piani` | servizio | — | 1 |
| `benefit.expiring` | 30 giorni prima della scadenza | piani | Beneficio in scadenza | `/piani` | servizio | — | 1 |
| `support.reply` | Risposta del tecnico | assistenza | Nuovo messaggio dall'assistenza | `/assistenza/{id}` | servizio | — | 1 |
| `health.monthly` | Solo se c'è un'azione utile | salute | Controllo del mese | `/salute` | servizio | — | 2 |
| `refurbished.available` | Modello in lista desideri disponibile | richieste | È arrivato il modello che cercavi | `/ricondizionati/{id}` | servizio (richiesta esplicita) | — | 2 |
| `tradein.value_changed` | Variazione ≥ 10 % | richieste | Valore permuta aggiornato | `/dispositivi/{id}` | servizio | — | 2 |
| `org.member_joined` | Un invito è stato accettato | famiglia e azienda | Nuovo membro nel gruppo | `/gruppi/{id}` | servizio | — | 2 |
| `approval.requested` | Un membro chiede l'ok su un preventivo | famiglia e azienda | Preventivo da approvare | `/gruppi/{id}` | servizio | — | 2 |
| `approval.decided` | Il responsabile ha deciso | famiglia e azienda | Preventivo approvato / non approvato | `/riparazioni/{id}/preventivo` | servizio | — | 2 |
| `marketing.offer` | Offerta pertinente al dispositivo | offerte | (variabile) | (variabile) | **marketing** | — | 2, max 2/mese |

---

## 6. Rischi privacy e legali

| Rischio | Perché conta | Mitigazione nel progetto |
|---|---|---|
| Sembrare un centro Apple | Marchi Apple, App Store Review 4.1/5.2, pratiche commerciali scorrette | Dichiarazione "negozio indipendente, non autorizzato Apple" in onboarding e profilo; niente logo, glifi, font o nomi tipo "Genius/Apple Store"; nomi prodotto solo descrittivi |
| Piano chiamato o percepito come assicurazione | Distribuire assicurazioni richiede iscrizione RUI (Codice Assicurazioni Private, IDD) | Nome "Piano Assistenza", contratto di servizi; danni/furto/smarrimento **solo** in sezione separata del partner autorizzato con IPID, contratto, franchigia, esclusioni |
| Abbonamenti venduti in app senza IAP | Regole App Store 3.1.1 / Google Play Billing | Il piano dà **servizi fisici in negozio** (consentito pagamento esterno, 3.1.3(e)); nessuna funzione digitale dell'app sbloccata dal piano. Da confermare in revisione |
| Codice del consumo (vendita a distanza) | Info precontrattuali, recesso 14 giorni, rinnovo e disdetta chiari | Riepilogo condizioni prima del pagamento, cancellazione in app, promemoria rinnovo |
| Prezzi mostrati ai consumatori | Prezzo finale IVA inclusa; azienda IVA esclusa evidenziata | Prezzi in centesimi dal backend con flag `vat_included` |
| "Gratta e vinci" | Marchio delle lotterie nazionali; se aleatorio è un concorso a premi (DPR 430/2001: comunicazione al MIMIT, cauzione) | Rinominare (es. "Gratta lo sconto"), premio uguale per tutti = operazione a premi semplice; regolamento in app (Fase 2) |
| Dati personali e minori in famiglia | GDPR, consenso minori < 14 anni (Codice privacy art. 2-quinquies) | Il titolare famiglia gestisce i profili dei minori; nessun consenso marketing per i minori |
| Trasferimenti extra UE | Expo push, Stripe, provider AI, email/SMS | DPA art. 28 con ogni fornitore, SCC/DPF, minimo dato inviato (push senza dati sensibili) |
| Assistenza remota e controllo Mac | Accesso a dati di terzi; per le aziende anche controllo a distanza dei lavoratori (art. 4 L. 300/1970) | Consenso esplicito per sessione, log, pulsante stop sempre visibile, mai password/OTP in chat; per le aziende informativa ai dipendenti a cura del cliente (Fase 2) |
| AI che sbaglia prezzi o diagnosi | Responsabilità verso il consumatore; trasparenza AI Act art. 50 | AI solo lato server, solo dati del listino, confidenza esplicita, "verifica in negozio", passaggio a umano; etichetta "risposta generata con AI" (Fase 2) |
| Foto di dispositivi e documenti studenti | Possono contenere dati di terzi o del tesserino | Foto solo nelle sezioni previste, tesserino cancellato dopo la verifica (Fase 2) |
| Certificato di cancellazione dati | Promettere più di quanto si fa | Descrive metodo usato (ripristino con cancellazione crittografica), data, tecnico; nessuna garanzia "forense" (Fase 2) |
| Fatturazione elettronica | La fattura valida passa da SdI | L'app mostra copia di cortesia generata dal gestionale |
| Sicurezza account | Furto sessione, phishing | Refresh ruotato con rilevazione riuso, logout globale, rate limit, avviso anti-phishing in chat, numeri carta mascherati automaticamente |
| Accessibilità | European Accessibility Act (D.Lgs. 82/2022); le microimprese di servizi sono esenti ma i clienti anziani no | Target ≥ 44 pt, contrasto AA/AAA, Dynamic Type, etichette VoiceOver/TalkBack, modalità anziani |

**Retention proposta**: OTP 24 h · token push fino a revoca o 90 giorni di
inattività · chat 24 mesi · audit 12 mesi · foto riparazione 24 mesi ·
fatture/ricevute 10 anni · account cancellato: anonimizzazione immediata.

---

## 7. Piano MVP in fasi

### Fase 1 — MVP (implementata qui, con dati demo)

| Area | Fatto in questo repository |
|---|---|
| Account | Registrazione, login email/password, OTP email/SMS, verifica telefono, Apple/Google (verifica server), sessioni, logout ovunque |
| Dispositivi | Elenco, aggiunta, passaporto base con garanzie, storico, batteria, documenti |
| Riparazioni | Tracking con timeline, tecnico, note, codice ritiro QR, delega |
| Prenotazione | Slot dal gestionale (simulatore), modalità, riepilogo con fascia prezzo, modifica, annullo, `.ics` |
| Preventivi | Pubblicazione dal gestionale, approvazione/rifiuto, conflitti di versione |
| Piani | Catalogo dal backend, sottoscrizione, cancellazione, benefici |
| Pagamenti | Provider **DEMO** idempotente, ricevuta PDF, garanzia PDF; per Stripe c'è l'interfaccia e uno scheletro che oggi rifiuta ogni operazione |
| Push | Registrazione/revoca token, categorie, deep link, centro notifiche, ricevute e fallback SMS via outbox |
| Documenti | Elenco e download con link firmato a scadenza |
| Assistenza | Ticket e chat testuale con il negozio |
| Privacy | Consensi separati, esportazione dati, cancellazione account, audit |
| App | Expo Router con tutte le schermate sopra, stile iPhone scuro con oro del marchio, superfici chiare per prezzi e documenti, modalità testo grande, VoiceOver/TalkBack, icona B oro su nero (senza cornici), strumenti demo che simulano il gestionale |
| Test | Autenticazione, permessi, prenotazione, pagamento, push, preventivo, cancellazione account, adapter Supabase/PocketBase, controllo "nessun prezzo fisso nell'app" |

**Per andare online con la Fase 1 servono ancora**: account Apple Developer e
Google Play; credenziali APNs/FCM in EAS; progetto Supabase UE (o VPS
PocketBase); API reale del gestionale; listino, sedi e orari veri; provider
email e SMS; privacy policy, termini, condizioni piani; attivazione Stripe
**dopo tua approvazione**; screenshot e schede per gli store.

### Fase 2 — Valore mensile

Diagnosi AI con test guidati (**fatto**) · famiglia e azienda con inviti, budget e approvazioni (**fatto**) · salute predittiva e controllo mensile · passaporto
trasferibile con QR e certificato cancellazione · permuta e ricondizionati con
lista desideri · assistenza video e condivisione schermo · anti-truffa · wallet, salvadanaio, coupon, sconto
studenti, punti e referral.

### Fase 3 — Esperienza estesa

Live Activity e widget · armadietto smart per ritiro h24 · corriere tracciato ·
app Apple Watch · valutazione foto AI avanzata · integrazione completa partner
assicurativo (polizze, sinistri).

---

## 8. Decisioni che servono da te

1. **Supabase o PocketBase in produzione?** Consiglio Supabase UE (backup e
   ripristino gestiti, storage, scalabilità); PocketBase se vuoi un'unica VPS
   economica. Il codice supporta entrambi.
2. **Listino, sedi, orari e modalità** (domicilio, corriere) reali dal gestionale.
3. **Benefici dei piani**: nel seed demo c'è una proposta da validare.
4. **Partner assicurativo** per danni/furto/smarrimento.
5. **Provider SMS/WhatsApp** per OTP e fallback.
6. **Via libera a Stripe** (account, verifica, Apple Pay domain, Google Pay).
