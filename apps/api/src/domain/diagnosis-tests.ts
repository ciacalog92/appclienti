import type { ProblemCategory } from '@bottega/shared';

/**
 * Test guidati, scritti dal negozio e uguali per tutti: il modello non
 * inventa le domande, legge solo le risposte. Ogni prova è sicura e reversibile.
 */
export interface GuidedTest {
  id: string;
  text: string;
  how: string | null;
}

export const GUIDED_TESTS: Record<ProblemCategory, GuidedTest[]> = {
  screen: [
    { id: 'screen_cracked', text: 'Il vetro è crepato o scheggiato?', how: 'Guarda lo schermo spento sotto una luce diretta.' },
    { id: 'screen_touch', text: 'Il tocco risponde in tutte le zone?', how: 'Apri Note e prova a scrivere toccando gli angoli e il centro.' },
    { id: 'screen_lines', text: 'Vedi righe, macchie scure o colori strani?', how: 'Apri una foto tutta bianca e una tutta nera a luminosità massima.' },
  ],
  battery: [
    { id: 'battery_shutdown', text: 'Si spegne da solo quando la batteria segna ancora più del 20%?', how: null },
    { id: 'battery_swollen', text: 'Lo schermo o il retro sembrano sollevati o gonfi?', how: 'Appoggia il dispositivo su un tavolo e guardalo di lato.' },
    { id: 'battery_hot', text: 'Si scalda molto anche quando non lo usi?', how: null },
  ],
  charging: [
    { id: 'charging_other_cable', text: 'Con un altro cavo e un altro alimentatore il problema resta?', how: 'Prova cavo e alimentatore di un familiare, se ne hai.' },
    { id: 'charging_wiggle', text: 'Carica solo se tieni il cavo in una certa posizione?', how: null },
    { id: 'charging_wireless', text: 'Con la ricarica senza fili carica normalmente?', how: 'Rispondi "Non so" se non hai una base di ricarica senza fili.' },
  ],
  camera: [
    { id: 'camera_all_lenses', text: 'Il problema c’è con tutte le fotocamere?', how: 'Nell’app Fotocamera passa da 0,5× a 1× a 3× e prova anche la frontale.' },
    { id: 'camera_noise', text: 'Senti un ronzio o vedi l’immagine tremare?', how: null },
    { id: 'camera_glass', text: 'Il vetrino della fotocamera è rotto o appannato?', how: null },
  ],
  audio: [
    { id: 'audio_speaker', text: 'Senti male dall’altoparlante quando ascolti musica?', how: null },
    { id: 'audio_calls', text: 'In chiamata gli altri ti sentono male?', how: 'Prova a registrare un memo vocale e riascoltalo.' },
    { id: 'audio_bluetooth', text: 'Con le cuffie Bluetooth l’audio è normale?', how: null },
  ],
  buttons: [
    { id: 'buttons_stuck', text: 'Il tasto è bloccato o non fa il clic?', how: null },
    { id: 'buttons_after_drop', text: 'Il problema è iniziato dopo una caduta?', how: null },
    { id: 'buttons_case', text: 'Togliendo la custodia il tasto funziona?', how: null },
  ],
  water: [
    { id: 'water_recent', text: 'Il contatto con il liquido è avvenuto nelle ultime 24 ore?', how: null },
    { id: 'water_turns_on', text: 'Il dispositivo si accende?', how: 'Se è spento, non provare a caricarlo.' },
    { id: 'water_salty', text: 'Era acqua di mare, una bibita o un altro liquido diverso dall’acqua dolce?', how: null },
  ],
  software: [
    { id: 'software_restart', text: 'Il problema resta dopo averlo spento e riacceso?', how: null },
    { id: 'software_update', text: 'È iniziato dopo un aggiornamento o una nuova app?', how: null },
    { id: 'software_storage', text: 'La memoria è quasi piena?', how: 'Impostazioni → Generali → Spazio.' },
  ],
  connectivity: [
    { id: 'conn_wifi_other', text: 'Altri dispositivi si collegano bene alla stessa rete Wi-Fi?', how: null },
    { id: 'conn_no_service', text: 'Vedi la scritta "Nessun servizio" o "SOS"?', how: null },
    { id: 'conn_bluetooth', text: 'Il Bluetooth trova gli altri dispositivi?', how: null },
  ],
  other: [
    { id: 'other_drop', text: 'Il dispositivo è caduto o ha preso un colpo di recente?', how: null },
    { id: 'other_always', text: 'Il problema c’è sempre, non solo ogni tanto?', how: null },
    { id: 'other_restart', text: 'Spegnendo e riaccendendo resta uguale?', how: null },
  ],
};

/**
 * Avvisi di sicurezza fissi: li aggiunge il server anche se il modello non li
 * scrive, perché riguardano l'incolumità della persona.
 */
export function fixedSafetyWarning(category: ProblemCategory, answers: Record<string, string>): string | null {
  if (category === 'water') return 'Non caricare il dispositivo e non accenderlo se è spento. Niente riso né asciugacapelli: portalo in negozio il prima possibile.';
  if (answers['battery_swollen'] === 'yes') return 'Una batteria gonfia può essere pericolosa: non caricarla, non premere sul dispositivo e portalo in negozio.';
  return null;
}
