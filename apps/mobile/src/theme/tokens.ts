/**
 * Token visivi di Bottega Tech.
 *
 * L'idea: l'interfaccia è l'insegna (nero e foglia d'oro), mentre prezzi,
 * preventivi e documenti stanno su "foglietti" chiari, come la ricevuta che
 * il negozio consegna al banco. Contrasti verificati WCAG AA o superiore.
 */

export const palette = {
  /** Fondo dell'insegna. */
  nero: '#17140F',
  /** Superficie rialzata sul nero (campi, righe premute). */
  neroRialzato: '#221E17',
  /** Filetti sottili sul nero. */
  filetto: '#4A3F2A',
  /** Foglia d'oro: 7,7:1 sul nero. */
  oro: '#C9A24B',
  oroPremuto: '#B38E3C',
  /** Oro brunito per testo sulla carta: 6:1. */
  oroBrunito: '#7A5A12',
  /** Testo principale sul nero: 16:1. */
  avorio: '#F4EFE4',
  /** Testo secondario sul nero: 8,9:1. */
  avorioSpento: '#BDB4A2',
  /** Testo terziario sul nero: 6:1. */
  avorioTenue: '#9C927F',
  /** Carta della ricevuta. */
  carta: '#FBF9F4',
  cartaRiga: '#F2EDE2',
  cartaFiletto: '#D9D0BE',
  /** Inchiostro sulla carta: 15,6:1. */
  inchiostro: '#231F18',
  inchiostroSpento: '#5E5546',
  /** Terra di Siena bruciata: solo per "serve una tua azione". */
  siena: '#8E3B22',
  sienaSulNero: '#E08A6B',
  verde: '#2F6B4F',
  verdeSulNero: '#8FC4A6',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, huge: 40 } as const;

/** Raggi diversi per gerarchia: l'insegna è squadrata, la carta appena smussata. */
export const radius = { insegna: 0, carta: 4, bottone: 6, chip: 14 } as const;

export const fonts = {
  insegna: 'BodoniModa_600SemiBold',
  insegnaCorsivo: 'BodoniModa_400Regular_Italic',
} as const;

/** Scala tipografica (rapporto ~1,25). La modalità senior la moltiplica. */
export const typeScale = {
  caption: { size: 13, line: 18 },
  small: { size: 14, line: 20 },
  body: { size: 16, line: 23 },
  lead: { size: 18, line: 26 },
  h3: { size: 20, line: 26 },
  h2: { size: 24, line: 30 },
  h1: { size: 30, line: 36 },
  display: { size: 38, line: 44 },
} as const;

export type TypeVariant = keyof typeof typeScale;

export const SENIOR_SCALE = 1.25;

/** Altezza minima dei controlli toccabili (44pt è il minimo; in modalità senior 56). */
export const touch = { standard: 48, senior: 56, minimo: 44 } as const;
