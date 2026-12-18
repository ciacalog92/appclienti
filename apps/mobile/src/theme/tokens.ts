/**
 * Token visivi di Bottega Tech.
 *
 * Stesso linguaggio del gestionale del negozio: fondo grigio chiaro,
 * card bianche molto arrotondate, testo quasi nero, blu come unico colore
 * d'accento e bottoni a capsula. I nomi delle chiavi restano quelli storici
 * (nero, oro, avorio…) per non toccare ogni schermata: contano i valori.
 */

export const palette = {
  /** Fondo dell'app. */
  nero: '#F5F5F7',
  /** Superfici raggruppate (card, liste, campi). */
  neroRialzato: '#FFFFFF',
  /** Superficie dentro una superficie (campi in una card, bottoni grigi). */
  neroRialzato2: '#F0F0F2',
  /** Superficie premuta. */
  premuto: '#E6E6EA',
  /** Separatori. */
  filetto: '#D2D2D7',
  /** Accento (blu del gestionale): 4,7:1 sul bianco. */
  oro: '#0071E3',
  oroPremuto: '#0062C4',
  /** Accento trasparente per sfondi di etichette e icone. */
  oroVelo: 'rgba(0,113,227,0.10)',
  /** Accento per testo su superfici bianche: 5,6:1. */
  oroBrunito: '#0066CC',
  /** Testo sopra l'accento pieno. */
  suOro: '#FFFFFF',
  /** Testo principale. */
  avorio: '#1D1D1F',
  /** Testo secondario: 4,9:1 sul fondo, 5,1:1 sulle card. */
  avorioSpento: '#6E6E73',
  /** Testo terziario: stessa tinta del secondario, per restare leggibile. */
  avorioTenue: '#6E6E73',
  /** Superfici per prezzi e documenti. */
  carta: '#FFFFFF',
  cartaRiga: '#F5F5F7',
  cartaFiletto: '#E5E5EA',
  /** Testo sulle superfici chiare. */
  inchiostro: '#1D1D1F',
  inchiostroSpento: '#6E6E73',
  /** Rosso: solo per "serve una tua azione" ed errori. */
  siena: '#D70015',
  sienaSulNero: '#D70015',
  sienaVelo: 'rgba(215,0,21,0.10)',
  verde: '#0A7D32',
  verdeSulNero: '#0A7D32',
  verdeVelo: 'rgba(10,125,50,0.10)',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, huge: 40 } as const;

/** Raggi come nel gestionale: card molto arrotondate, bottoni e etichette a capsula. */
export const radius = { card: 24, carta: 18, bottone: 999, campo: 12, chip: 999, tessera: 24, insegna: 18 } as const;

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
