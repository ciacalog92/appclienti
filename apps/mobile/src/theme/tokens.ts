/**
 * Token visivi di Bottega Tech.
 *
 * Linguaggio di un'app iPhone: titoli grandi, superfici raggruppate molto
 * arrotondate, blu di sistema come unico accento e barra di navigazione
 * flottante. Due varianti, giorno e notte, che seguono la modalità scura del
 * telefono (o la scelta fatta in Impostazioni > Accessibilità).
 * I nomi delle chiavi restano quelli storici (nero = fondo, avorio = testo…).
 */

const notte = {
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
  /** Accento sui riquadri di prezzi e documenti. */
  oroBrunito: '#0A84FF',
  /** Testo sopra l'accento pieno. */
  suOro: '#FFFFFF',
  /** Testo principale. */
  avorio: '#FFFFFF',
  /** Testo secondario: 7,9:1 sul nero, 6,4:1 sulle card. */
  avorioSpento: '#AEAEB2',
  /** Testo terziario: 6,1:1 sul nero, 5:1 sulle card. */
  avorioTenue: '#8E8E93',
  /** Riquadri di prezzi e documenti. */
  carta: '#1C1C1E',
  cartaRiga: '#2C2C2E',
  cartaFiletto: '#38383A',
  /** Testo sui riquadri di prezzi e documenti. */
  inchiostro: '#FFFFFF',
  inchiostroSpento: '#AEAEB2',
  /** Rosso: solo per "serve una tua azione" ed errori. */
  siena: '#FF6B5E',
  sienaSulNero: '#FF6B5E',
  sienaVelo: 'rgba(255,107,94,0.16)',
  verde: '#4CD471',
  verdeSulNero: '#4CD471',
  verdeVelo: 'rgba(76,212,113,0.16)',
  /** Fascia rossa del calendarietto, con testo bianco. */
  sienaPieno: '#C5301F',
  /** Barra flottante, pulsante del menu e piede delle schermate. */
  barra: 'rgba(28,28,30,0.92)',
  ombra: '0 8px 30px rgba(0,0,0,0.5)',
  /** Interruttore spento. */
  interruttore: '#39393D',
  /** Testo sopra un bottone "ink" (colore del testo su fondo invertito). */
  suInchiostro: '#000000',
};

export type Palette = { [K in keyof typeof notte]: string };

const giorno: Palette = {
  nero: '#FFFFFF',
  neroRialzato: '#F2F2F7',
  neroRialzato2: '#E5E5EA',
  premuto: '#D1D1D6',
  filetto: '#D1D1D6',
  /** 5,6:1 sul bianco, 5,1:1 sulle card. */
  oro: '#0066CC',
  oroPieno: '#0071E3',
  oroPremuto: '#0062C4',
  oroVelo: 'rgba(0,113,227,0.12)',
  oroBrunito: '#0066CC',
  suOro: '#FFFFFF',
  avorio: '#000000',
  /** 5,9:1 sul bianco, 5,4:1 sulle card. */
  avorioSpento: '#636366',
  /** 5:1 sul bianco, 4,6:1 sulle card. */
  avorioTenue: '#6E6E73',
  carta: '#F2F2F7',
  cartaRiga: '#E5E5EA',
  cartaFiletto: '#D1D1D6',
  inchiostro: '#000000',
  inchiostroSpento: '#636366',
  siena: '#C5301F',
  sienaSulNero: '#C5301F',
  sienaVelo: 'rgba(197,48,31,0.12)',
  verde: '#1E7B46',
  verdeSulNero: '#1E7B46',
  verdeVelo: 'rgba(30,123,70,0.12)',
  sienaPieno: '#C5301F',
  barra: 'rgba(255,255,255,0.9)',
  ombra: '0 6px 24px rgba(0,0,0,0.12)',
  interruttore: '#E9E9EA',
  suInchiostro: '#FFFFFF',
};

export type Scheme = 'light' | 'dark';

/**
 * Colori correnti. L'oggetto è uno solo e viene aggiornato da applyScheme:
 * i componenti lo leggono durante il render, e al cambio di tema l'albero
 * viene rimontato (vedi app/_layout.tsx).
 */
export const palette: Palette = { ...giorno };
export let scheme: Scheme = 'light';

export function applyScheme(s: Scheme) {
  scheme = s;
  Object.assign(palette, s === 'dark' ? notte : giorno);
}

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
