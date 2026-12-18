/**
 * Token visivi di Bottega Tech.
 *
 * Linguaggio di un'app iPhone in modalità scura: fondo nero, superfici
 * raggruppate antracite molto arrotondate, titoli grandi, blu di sistema come
 * unico accento e barra di navigazione flottante. Prezzi, preventivi e
 * documenti stanno su superfici bianche, come un foglio consegnato al banco.
 * I nomi delle chiavi restano quelli storici (nero, oro, avorio…).
 */

export const palette = {
  /** Fondo dell'app. */
  nero: '#000000',
  /** Superfici raggruppate (card, liste, campi). */
  neroRialzato: '#1C1C1E',
  /** Superficie dentro una superficie (campi in una card, bottoni grigi). */
  neroRialzato2: '#2C2C2E',
  /** Superficie premuta. */
  premuto: '#3A3A3C',
  /** Separatori. */
  filetto: '#38383A',
  /** Accento per testo e icone: 5,8:1 sul nero, 4,9:1 sulle card. */
  oro: '#0A84FF',
  /** Accento pieno dei bottoni, con testo bianco: 4,6:1. */
  oroPieno: '#0071E3',
  oroPremuto: '#0062C4',
  /** Accento trasparente per sfondi di etichette e icone. */
  oroVelo: 'rgba(10,132,255,0.18)',
  /** Accento per testo su superfici bianche: 5,6:1. */
  oroBrunito: '#0066CC',
  /** Testo sopra l'accento pieno. */
  suOro: '#FFFFFF',
  /** Testo principale. */
  avorio: '#FFFFFF',
  /** Testo secondario: 7,9:1 sul nero, 6,4:1 sulle card. */
  avorioSpento: '#AEAEB2',
  /** Testo terziario: 6,1:1 sul nero, 5:1 sulle card. */
  avorioTenue: '#8E8E93',
  /** Superfici chiare per prezzi e documenti. */
  carta: '#FFFFFF',
  cartaRiga: '#F2F2F7',
  cartaFiletto: '#E5E5EA',
  /** Testo sulle superfici chiare. */
  inchiostro: '#1C1C1E',
  inchiostroSpento: '#636366',
  /** Rosso: solo per "serve una tua azione" ed errori. */
  siena: '#C5301F',
  sienaSulNero: '#FF6B5E',
  sienaVelo: 'rgba(255,107,94,0.16)',
  verde: '#1E7B46',
  verdeSulNero: '#4CD471',
  verdeVelo: 'rgba(76,212,113,0.16)',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, huge: 40 } as const;

/** Raggi: card molto arrotondate, bottoni, campi ed etichette a capsula. */
export const radius = { card: 24, carta: 18, bottone: 999, campo: 14, chip: 999, tessera: 24, insegna: 18 } as const;

/** Il carattere è quello di sistema (SF Pro su iPhone, Roboto su Android). */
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
