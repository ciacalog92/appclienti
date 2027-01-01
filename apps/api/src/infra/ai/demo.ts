import type { Likelihood, ProblemCategory } from '@bottega/shared';
import type { AiDiagnoseInput, AiDiagnosis, AiProvider, AiTriage, AiTriageInput } from './types';

/**
 * Motore simulato per la demo: regole fisse, nessun modello, nessuna rete.
 * L'API lo segnala con `simulated: true` e l'app lo etichetta come tale.
 */

const KEYWORDS: [ProblemCategory, RegExp][] = [
  ['water', /\b(acqua|bagnat|liquid|mare|piscina|caff[eè]|bibita|vino)/i],
  ['screen', /\b(schermo|display|vetro|crepat|rott[oa] lo schermo|touch|righe|pixel)/i],
  ['battery', /\b(batteri|si scarica|dura poco|si spegne|gonfi)/i],
  ['charging', /\b(carica|caricatore|cavo|lightning|usb|presa)/i],
  ['camera', /\b(fotocamera|camera|foto|obiettivo|sfocat)/i],
  ['audio', /\b(audio|altoparlante|microfono|non sento|volume|suono)/i],
  ['buttons', /\b(tasto|pulsante|bottone|accensione|home)/i],
  ['connectivity', /\b(wi-?fi|rete|bluetooth|segnale|sim|servizio)/i],
  ['software', /\b(lento|blocca|aggiornament|app |icloud|riavvi|si pianta|errore)/i],
];

const CAUSES: Record<ProblemCategory, { title: string; explanation: string }[]> = {
  screen: [
    { title: 'Vetro o display danneggiato', explanation: 'Dopo un urto il vetro o il pannello sotto possono rompersi anche senza crepe evidenti.' },
    { title: 'Collegamento del display allentato', explanation: 'Il cavetto che collega lo schermo può essersi mosso con una caduta.' },
  ],
  battery: [
    { title: 'Batteria consumata', explanation: 'Con il tempo la batteria perde capacità e non regge i picchi di consumo.' },
    { title: 'App che consumano molto', explanation: 'Alcune app in background possono scaricare la batteria più del normale.' },
  ],
  charging: [
    { title: 'Connettore di ricarica sporco o usurato', explanation: 'Polvere e pelucchi nel connettore impediscono al cavo di fare contatto.' },
    { title: 'Cavo o alimentatore difettoso', explanation: 'Spesso il problema è nell’accessorio e non nel dispositivo.' },
  ],
  camera: [
    { title: 'Modulo fotocamera danneggiato', explanation: 'Un urto può danneggiare lo stabilizzatore o il sensore.' },
    { title: 'Vetrino rigato o sporco', explanation: 'Un vetrino rovinato rende le foto sfocate o con aloni.' },
  ],
  audio: [
    { title: 'Griglia dell’altoparlante ostruita', explanation: 'Polvere o residui nella griglia abbassano e distorcono il suono.' },
    { title: 'Altoparlante o microfono guasto', explanation: 'Può servire sostituire il componente.' },
  ],
  buttons: [
    { title: 'Tasto meccanicamente danneggiato', explanation: 'Dopo un urto il tasto può incastrarsi o perdere il clic.' },
    { title: 'Custodia che preme sul tasto', explanation: 'Alcune custodie tengono il tasto premuto o lo bloccano.' },
  ],
  water: [
    { title: 'Liquido entrato nel dispositivo', explanation: 'Il liquido può ossidare i componenti anche giorni dopo: serve una pulizia professionale.' },
  ],
  software: [
    { title: 'Problema di sistema o di un’app', explanation: 'Un aggiornamento o un’app possono causare blocchi e lentezza.' },
    { title: 'Memoria quasi piena', explanation: 'Con poco spazio libero il sistema rallenta.' },
  ],
  connectivity: [
    { title: 'Impostazioni di rete', explanation: 'A volte basta ripristinare le impostazioni di rete.' },
    { title: 'Antenna o modulo radio guasto', explanation: 'Dopo un urto o un liquido il modulo può non funzionare bene.' },
  ],
  other: [{ title: 'Serve una verifica in negozio', explanation: 'La descrizione non basta per capire la causa con sicurezza.' }],
};

const TIPS: Record<ProblemCategory, string[]> = {
  screen: ['Fai subito un backup su iCloud o sul computer.', 'Metti una pellicola o del nastro trasparente sulle crepe per non ferirti.'],
  battery: ['Controlla lo stato della batteria in Impostazioni → Batteria.', 'Aggiorna il sistema all’ultima versione.'],
  charging: ['Prova un altro cavo e un altro alimentatore.', 'Guarda nel connettore con una torcia: se vedi pelucchi, portalo da noi per la pulizia.'],
  camera: ['Pulisci il vetrino con un panno morbido.', 'Riavvia il dispositivo e riprova.'],
  audio: ['Controlla che la modalità silenziosa sia spenta.', 'Pulisci delicatamente la griglia con una spazzolina asciutta e morbida.'],
  buttons: ['Togli la custodia e riprova.', 'Nel frattempo puoi usare AssistiveTouch in Impostazioni → Accessibilità.'],
  water: ['Spegni il dispositivo se è acceso.', 'Asciuga l’esterno con un panno e non caricarlo.'],
  software: ['Riavvia il dispositivo.', 'Libera spazio e aggiorna il sistema dopo aver fatto un backup.'],
  connectivity: ['Attiva e disattiva la modalità aereo.', 'Riavvia il router e il dispositivo.'],
  other: ['Fai un backup prima di portarlo in negozio.'],
};

const COMPLEX: ProblemCategory[] = ['water', 'other', 'connectivity'];

export class DemoAiProvider implements AiProvider {
  readonly simulated = true;

  engineName(deep: boolean): string {
    return deep ? 'demo-avanzato' : 'demo-rapido';
  }

  async triage(input: AiTriageInput): Promise<AiTriage> {
    const hit = KEYWORDS.find(([, re]) => re.test(input.description));
    const problemCategory = hit?.[0] ?? 'other';
    return { problemCategory, complex: COMPLEX.includes(problemCategory), confidence: hit ? 0.8 : 0.3 };
  }

  async diagnose(input: AiDiagnoseInput): Promise<AiDiagnosis> {
    const unsure = input.answers.filter((a) => a.answer === 'unsure').length;
    const yes = input.answers.filter((a) => a.answer === 'yes').length;
    let confidence = 0.55 + 0.1 * yes - 0.15 * unsure;
    if (input.problemCategory === 'water' || input.problemCategory === 'other') confidence = Math.min(confidence, 0.45);
    confidence = Math.max(0.1, Math.min(0.9, confidence));
    const likelihoods: Likelihood[] = confidence >= 0.7 ? ['high', 'low'] : ['medium', 'medium'];
    const causes = CAUSES[input.problemCategory].map((c, i) => ({ ...c, likelihood: likelihoods[i] ?? 'low' }));
    return {
      summary:
        confidence >= 0.6
          ? `Dalle tue risposte la causa più probabile è: ${causes[0]!.title.toLowerCase()}. Un tecnico lo conferma con una verifica in negozio.`
          : 'Dalle risposte non riesco a capire la causa con sicurezza. Meglio far vedere il dispositivo a un tecnico.',
      causes,
      tips: TIPS[input.problemCategory],
      safetyWarning: null,
      needsShopCheck: true,
      confidence,
    };
  }
}
