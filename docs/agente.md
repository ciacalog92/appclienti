# Agente clienti — WhatsApp + chat sito (Fase 1, solo prova)

Il progetto completo (architettura, flussi, rischi, fasi) è nel documento di design condiviso con Calogero.
Qui ci sono solo le istruzioni operative.

## Stato attuale

- **Spento di default** (`AGENT_ENABLED=false`): tutte le rotte `/v1/agent/*` rispondono 404.
- Fase 1 = **solo prova**: numero di test Meta, dati DEMO etichettati, invio solo ai numeri in `WHATSAPP_TEST_RECIPIENTS`.
- Template WhatsApp **simulati** finché `WHATSAPP_TEMPLATES_APPROVED=false` (restano nel registro come `simulated`).
- Il "cervello" è lo stesso per WhatsApp e chat sito (`apps/api/src/domain/agent/brain.ts`).

## Cosa c'è nel codice

| Parte | File |
| --- | --- |
| Tabelle (9, RLS attiva, nessuna policy: accesso solo dal backend) | `apps/api/supabase/migrations/0003_agente.sql` |
| Webhook Meta (firma HMAC, idempotenza, coda, retry) | `apps/api/src/http/routes/agent.ts`, `domain/agent/delivery.ts` |
| Filtri dati sensibili e controllo risposte | `domain/agent/redact.ts` |
| 8 strumenti tipizzati verso il gestionale | `domain/agent/tools.ts` |
| Modello AI (economico per FAQ, superiore per diagnosi) | `infra/ai/agent.ts` |
| Testi fissi, FAQ, template | `domain/agent/content.ts` |
| Console negozio | app → Profilo → "Console agente clienti" (`apps/mobile/src/app/(app)/console/`) |
| Chat sito di prova | `/chat-prova.html` (stessa origine dell'API) |
| Test | `apps/api/test/agent.test.ts` |

## Variabili d'ambiente

Segrete (solo come **Sensitive** su Vercel, mai nel repo né in chat):

| Nome | Da dove |
| --- | --- |
| `WHATSAPP_APP_SECRET` | Meta for Developers → app → Impostazioni → Base → Chiave segreta |
| `WHATSAPP_ACCESS_TOKEN` | token di sistema (System User) con `whatsapp_business_messaging` |
| `WHATSAPP_VERIFY_TOKEN` | stringa casuale scelta da te (≥ 32 caratteri), la stessa da incollare in Meta |
| `ANTHROPIC_API_KEY` | già presente |

Non segrete:

| Nome | Valore per la prova |
| --- | --- |
| `AGENT_ENABLED` | `true` |
| `WHATSAPP_DRIVER` | `meta` |
| `WHATSAPP_PHONE_NUMBER_ID` | ID del **numero di test** (WhatsApp → Configurazione API) |
| `WHATSAPP_TEST_RECIPIENTS` | il tuo numero con prefisso, solo cifre (es. `39333…`) |
| `WHATSAPP_TEMPLATES_APPROVED` | `false` finché Meta non approva i template |
| `AGENT_ADMIN_EMAILS` | la tua email di accesso all'app |
| `AGENT_STAFF_EMAILS` | email dello staff (facoltativo) |
| `AGENT_DAILY_BUDGET_USD` | `5` (oltre questa spesa giornaliera passa tutto a persona) |
| `AGENT_DRAFT_ALL` | `true` se vuoi approvare a mano ogni risposta |

## Collegare il numero di test Meta

1. Meta for Developers → app → WhatsApp → Configurazione API: annota il **Phone number ID** del numero di test e aggiungi il tuo numero tra i destinatari.
2. Imposta le variabili sopra su Vercel e rifai il deploy.
3. WhatsApp → Configurazione → Webhook:
   - URL: `https://bottegatech-app.vercel.app/v1/agent/whatsapp/webhook`
   - Token di verifica: lo stesso di `WHATSAPP_VERIFY_TOKEN`
   - Iscriviti al campo `messages`.
4. Scrivi dal tuo telefono al numero di test. In console vedrai la conversazione.

## Template da inviare a Meta (categoria, lingua `it`)

| Nome | Categoria | Parametri |
| --- | --- | --- |
| `conferma_appuntamento` | Utility | nome, data, ora, dispositivo |
| `promemoria_appuntamento` | Utility | nome, data, ora |
| `preventivo_pronto` | Utility | nome, dispositivo |
| `ritardo_riparazione` | Utility | nome, dispositivo, nuova data |
| `riparazione_pronta` | Utility | nome, dispositivo |
| `promemoria_ritiro_24h` | Utility | nome, dispositivo |
| `riprendi_conversazione` | Utility | nome |
| `offerte_negozio` | Marketing | nome (solo con consenso marketing) |

Il testo esatto di ogni template è in `domain/agent/content.ts` (`TEMPLATES`).

## Job periodici

La coda si svuota già a ogni webhook. Per retry, promemoria appuntamenti e scadenza foto serve una chiamata ogni minuto (o ogni 5):

```
POST https://bottegatech-app.vercel.app/v1/internal/jobs/run
x-internal-secret: <INTERNAL_JOBS_SECRET>
```

Si può fare con Supabase (`pg_cron` + `pg_net`) o un cron esterno. Il cron nativo di Vercel non va bene così com'è perché usa GET.

## Limiti noti prima dell'uso reale

- Con `STORE_DRIVER=memory` su Vercel le conversazioni si perdono quando l'istanza si riavvia: per l'uso reale serve Supabase (migrazione `0003_agente.sql`, additiva).
- Listino, magazzino e slot sono **DEMO**: i preventivi riportano "listino DEMO".
- Indirizzo, orari, parcheggio, telefono e informativa privacy sono `[DA CONFERMARE]`.
- Percorso Claude reale e invio Meta reale: da collaudare con il numero di test prima di qualsiasi cliente.
