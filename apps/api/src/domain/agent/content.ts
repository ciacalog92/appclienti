/**
 * Testi fissi dell'agente. Tutto ciò che non è confermato da Calogero resta
 * `[DA CONFERMARE]`: l'agente non lo inventa e risponde «chiedo al negozio».
 */

export const CONSENT_TEXT_VERSION = 'agente-2026-12-v1';

export const DISCLOSURE =
  'Ciao! Sono l’assistente automatico di Bottega Tech Siena, negozio indipendente di riparazioni Mac, iPhone e iPad. ' +
  'Non siamo un centro autorizzato Apple. Ti aiuto con diagnosi, preventivi dal listino, appuntamenti e stato della riparazione; ' +
  'quando serve ti passo a una persona del negozio.\n\n' +
  'Per risponderti salviamo i messaggi di questa chat (senza password, codici o dati di carta: non servono, non inviarli mai). ' +
  'Informativa: [DA CONFERMARE link informativa privacy]. Va bene?';

export const CONSENT_BUTTONS = [
  { id: 'consent_service_yes', title: 'Accetto' },
  { id: 'consent_service_no', title: 'No, grazie' },
];

export const CONSENT_DECLINED =
  'Va bene, non salviamo altro. Se cambi idea scrivi «accetto». Per parlare con il negozio: [DA CONFERMARE telefono negozio].';

export const MEDIA_CONSENT_TEXT =
  'Per usare foto, video o audio nella diagnosi ci serve il tuo consenso: li teniamo in uno spazio privato per 30 giorni e poi li cancelliamo. ' +
  'Evita che si vedano documenti, codici o dati personali. Va bene?';

export const MEDIA_CONSENT_BUTTONS = [
  { id: 'consent_media_yes', title: 'Sì, usa i media' },
  { id: 'consent_media_no', title: 'No' },
];

export const FORBIDDEN_DATA_REPLY =
  'Attenzione: password, codici di sblocco, codici OTP, dati di carta e credenziali iCloud non servono e non vanno mai inviati in chat. ' +
  'Li ho nascosti e non li abbiamo salvati. Se li hai condivisi altrove, ti consigliamo di cambiarli.';

export const HANDOFF_REPLY = 'Ti passo a una persona del negozio: ti risponde appena possibile qui in chat.';

export const RATE_LIMIT_REPLY = 'Stai scrivendo molto velocemente: mi fermo un attimo. Una persona del negozio leggerà la chat.';

export const BUDGET_REPLY = 'In questo momento l’assistente automatico non è disponibile: ti risponde una persona del negozio appena possibile.';

export const DRAFT_HOLD_REPLY = 'Un attimo: faccio controllare la risposta a una persona del negozio e ti scriviamo a breve.';

/** Informazioni per le domande frequenti, date al modello. */
export const FAQ = `
- Chi siamo: Bottega Tech Siena, negozio indipendente di riparazioni Mac, iPhone e iPad; facciamo anche siti web e gestionali per piccole attività. NON siamo un centro autorizzato Apple.
- Indirizzo: [DA CONFERMARE]
- Orari: [DA CONFERMARE]
- Parcheggio: [DA CONFERMARE]
- Telefono: [DA CONFERMARE]
- Piani di assistenza (abbonamenti): piani del negozio, non sono assicurazioni. Prezzi e dettagli: [DA CONFERMARE], nell'app clienti.
- Permuta dell'usato: [DA CONFERMARE]
- Ricondizionati in vendita: [DA CONFERMARE]
- Sconto studenti: -15% con tessera studentesca valida, non cumulabile con altre promozioni.
- Scratch card: 10 € di sconto, non cumulabile con altre promozioni (sconto studenti compreso).
- Garanzia: quella indicata nel listino per ogni intervento (lo strumento cerca_prezzo la riporta).
`.trim();

/* ---------------- matrice template WhatsApp (categoria utility) ---------------- */

export interface TemplateDef {
  name: string;
  category: 'utility' | 'marketing';
  consent: 'service' | 'marketing';
  params: string[];
  /** Anteprima del testo, uguale a quello da far approvare a Meta. */
  preview: (p: string[]) => string;
}

export const TEMPLATES: Record<string, TemplateDef> = {
  conferma_appuntamento: {
    name: 'conferma_appuntamento',
    category: 'utility',
    consent: 'service',
    params: ['nome', 'data', 'ora', 'dispositivo'],
    preview: ([n, d, o, dev]) => `Ciao ${n}, il tuo appuntamento da Bottega Tech Siena per ${dev} è confermato: ${d} alle ${o}.`,
  },
  promemoria_appuntamento: {
    name: 'promemoria_appuntamento',
    category: 'utility',
    consent: 'service',
    params: ['nome', 'data', 'ora'],
    preview: ([n, d, o]) => `Ciao ${n}, ti ricordiamo l’appuntamento da Bottega Tech Siena: ${d} alle ${o}.`,
  },
  preventivo_pronto: {
    name: 'preventivo_pronto',
    category: 'utility',
    consent: 'service',
    params: ['nome', 'dispositivo'],
    preview: ([n, dev]) => `Ciao ${n}, il preventivo per il tuo ${dev} è pronto. Rispondi a questo messaggio per vederlo.`,
  },
  ritardo_riparazione: {
    name: 'ritardo_riparazione',
    category: 'utility',
    consent: 'service',
    params: ['nome', 'dispositivo', 'nuova_data'],
    preview: ([n, dev, d]) => `Ciao ${n}, la riparazione del tuo ${dev} richiede più tempo del previsto. Nuova data indicativa: ${d}.`,
  },
  riparazione_pronta: {
    name: 'riparazione_pronta',
    category: 'utility',
    consent: 'service',
    params: ['nome', 'dispositivo'],
    preview: ([n, dev]) => `Ciao ${n}, il tuo ${dev} è pronto per il ritiro da Bottega Tech Siena. Porta il codice ritiro.`,
  },
  promemoria_ritiro_24h: {
    name: 'promemoria_ritiro_24h',
    category: 'utility',
    consent: 'service',
    params: ['nome', 'dispositivo'],
    preview: ([n, dev]) => `Ciao ${n}, il tuo ${dev} ti aspetta da Bottega Tech Siena. Ti aspettiamo per il ritiro.`,
  },
  riprendi_conversazione: {
    name: 'riprendi_conversazione',
    category: 'utility',
    consent: 'service',
    params: ['nome'],
    preview: ([n]) => `Ciao ${n}, abbiamo una risposta alla tua richiesta a Bottega Tech Siena. Rispondi a questo messaggio per continuare.`,
  },
  offerte_negozio: {
    name: 'offerte_negozio',
    category: 'marketing',
    consent: 'marketing',
    params: ['nome'],
    preview: ([n]) => `Ciao ${n}, novità da Bottega Tech Siena. Rispondi STOP per non ricevere più questi messaggi.`,
  },
};

export const TEMPLATE_LANGUAGE = 'it';
