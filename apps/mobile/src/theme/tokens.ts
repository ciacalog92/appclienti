/**
 * Token visivi di Bottega Tech.
 *
 * Stile "Prenotazione" (versione B): fondo caldo avorio, card bianche, chip
 * grigio-caldi, bronzo del marchio come unico colore d'accento. Le azioni
 * disabilitate sono grigio pietra piene, non trasparenti. I nomi delle chiavi
 * restano quelli storici per non toccare ogni schermata.
 */

export const palette = {
  /** Fondo dell'app: avorio caldo. */
  nero: '#F4F1EA',
  /** Superfici raggruppate (card, liste, campi): bianco. */
  neroRialzato: '#FFFFFF',
  /** Superficie dentro una superficie (chip, bottoni tinti). */
  neroRialzato2: '#F7F5F0',
  /** Separatori. */
  filetto: '#E3DDD0',
  /** Bronzo del marchio: azione principale e tinta. 6,1:1 con il bianco. */
  oro: '#7A5A14',
  oroPremuto: '#5E4510',
  /** Bronzo trasparente per sfondi di etichette e icone. */
  oroVelo: 'rgba(122,90,20,0.12)',
  /** Bronzo per testo su superfici chiare: 6,1:1. */
  oroBrunito: '#7A5A14',
  /** Testo principale. */
  avorio: '#1D1B17',
  /** Testo secondario: 7,4:1 sul fondo. */
  avorioSpento: '#5C5448',
  /** Testo terziario: 4,6:1 sul bianco. */
  avorioTenue: '#8C8478',
  /** Superfici chiare per prezzi e documenti. */
  carta: '#FFFFFF',
  cartaRiga: '#F7F5F0',
  cartaFiletto: '#E3DDD0',
  /** Testo sulle superfici chiare. */
  inchiostro: '#1D1B17',
  inchiostroSpento: '#5C5448',
  /** Grigio pietra per le azioni disabilitate. */
  disabilitato: '#CFC8B8',
  /** Rosso: solo per "serve una tua azione", annullamenti ed errori. */
  siena: '#A33A24',
  sienaSulNero: '#A33A24',
  sienaVelo: 'rgba(163,58,36,0.10)',
  verde: '#2E7D4F',
  verdeSulNero: '#2E7D4F',
  verdeVelo: 'rgba(46,125,79,0.12)',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, huge: 40 } as const;

/** Raggi: card morbide a 16, chip e orari a capsula, campi a 12. */
export const radius = { card: 16, carta: 16, bottone: 14, campo: 12, chip: 999, tessera: 20, insegna: 14 } as const;

/** Il carattere è quello di sistema (Inter su web, SF Pro su iPhone, Roboto su Android). */
export const fonts = {} as const;

/** Scala tipografica di iOS (Dynamic Type "Large"). La modalità senior la moltiplica. */
export const typeScale = {
  caption: { size: 12, line: 16 },
  small: { size: 15, line: 20 },
  body: { size: 17, line: 22 },
  lead: { size: 17, line: 22 },
  h3: { size: 20, line: 25 },
  h2: { size: 22, line: 28 },
  h1: { size: 28, line: 34 },
  display: { size: 34, line: 41 },
} as const;

export type TypeVariant = keyof typeof typeScale;

export const SENIOR_SCALE = 1.25;

/** Altezza minima dei controlli toccabili (44pt è il minimo; in modalità senior 56). */
export const touch = { standard: 50, senior: 58, minimo: 44 } as const;

/** Spessore dei separatori. */
export const hairline = 0.5;
