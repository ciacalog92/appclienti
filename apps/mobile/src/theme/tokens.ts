/** Colori fissi delle superfici antracite (testata, passaporto, navigazione). */
export const brand = {
  fondo: '#141518',
  riflesso: '#302B24',
  testo: '#FFFFFF',
  secondario: '#D5D6DB',
  oro: '#F6C66E',
  oroChiaro: '#FFDC91',
  oroScuro: '#F1B750',
  pannello: '#302A21',
  bordo: '#62523A',
} as const;

// Chiavi storiche: nero = sfondo, avorio = testo. Il colore di un'icona
// non è il riempimento di un pulsante: oro e oroPieno hanno contrasti diversi.
const notte = {
  nero: '#101114',
  neroRialzato: '#1D1F24',
  neroRialzato2: '#292C32',
  premuto: '#363940',
  filetto: '#383B42',
  bordoCampo: '#7D828B',
  oro: '#F8CC7B',
  oroPieno: brand.oro,
  oroPremuto: '#E8AC44',
  oroVelo: '#382E1E',
  oroBrunito: '#F8CC7B',
  suOro: '#211B0D',
  avorio: '#FAFAFA',
  avorioSpento: '#CDD0D6',
  avorioTenue: '#ADB2BD',
  carta: '#1D1F24',
  cartaRiga: '#292C32',
  cartaFiletto: '#40434A',
  inchiostro: '#FAFAFA',
  inchiostroSpento: '#C4C8D1',
  siena: '#FF9C92',
  sienaSulNero: '#FF9C92',
  sienaVelo: '#432427',
  verde: '#80DDB3',
  verdeSulNero: '#80DDB3',
  verdeVelo: '#15362C',
  sienaPieno: '#AC3028',
  barra: 'rgba(29,31,36,0.97)',
  ombra: '0 6px 20px rgba(0,0,0,0.32)',
  interruttore: '#737780',
  suInchiostro: '#101114',
};

export type Palette = { [K in keyof typeof notte]: string };
const giorno: Palette = {
  nero: '#F6F6F5',
  neroRialzato: '#FFFFFF',
  neroRialzato2: '#ECEDEF',
  premuto: '#E1E2E5',
  filetto: '#E3E4E6',
  bordoCampo: '#82858D',
  oro: '#80500A',
  oroPieno: brand.oro,
  oroPremuto: '#E8AC44',
  oroVelo: '#FFF1D6',
  oroBrunito: '#80500A',
  suOro: '#211B0D',
  avorio: '#17181B',
  avorioSpento: '#535761',
  avorioTenue: '#60636B',
  carta: '#FFFFFF',
  cartaRiga: '#F5F5F4',
  cartaFiletto: '#E3E4E6',
  inchiostro: '#17181B',
  inchiostroSpento: '#535761',
  siena: '#A22F26',
  sienaSulNero: '#A22F26',
  sienaVelo: '#FCE9E6',
  verde: '#126343',
  verdeSulNero: '#126343',
  verdeVelo: '#DFF5EB',
  sienaPieno: '#AC3028',
  barra: 'rgba(255,255,255,0.97)',
  ombra: '0 5px 18px rgba(20,21,24,0.07)',
  interruttore: '#777B83',
  suInchiostro: '#FFFFFF',
};

export type Scheme = 'light' | 'dark';

// L'albero è rimontato da Root quando cambia lo schema. I componenti leggono
// la palette nel render, anche per ombre, campi e stati di pressione.
export const palette: Palette = { ...giorno };
export let scheme: Scheme = 'light';

export function applyScheme(s: Scheme) {
  scheme = s;
  Object.assign(palette, s === 'dark' ? notte : giorno);
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, huge: 40 } as const;
export const radius = { card: 22, carta: 18, bottone: 13, campo: 13, chip: 999, tessera: 22, insegna: 18 } as const;
export const fonts = {} as const;
export const typeScale = {
  caption: { size: 13, line: 18 },
  small: { size: 15, line: 21 },
  body: { size: 17, line: 24 },
  lead: { size: 17, line: 24 },
  h3: { size: 20, line: 26 },
  h2: { size: 23, line: 29 },
  h1: { size: 28, line: 34 },
  display: { size: 34, line: 39 },
} as const;
export type TypeVariant = keyof typeof typeScale;
export const SENIOR_SCALE = 1.25;
export const touch = { standard: 52, senior: 58, minimo: 44 } as const;
export const hairline = 0.5;
