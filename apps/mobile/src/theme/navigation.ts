import { brand, palette } from './tokens';

/** La testata resta antracite anche quando il contenuto è chiaro. */
export const headerOptions = () => ({
  headerStyle: { backgroundColor: brand.fondo },
  headerTintColor: brand.oro,
  headerTitleStyle: { color: brand.testo, fontSize: 17, fontWeight: '600' as const },
  headerLargeTitleStyle: { color: brand.testo, fontWeight: '700' as const },
  headerLargeStyle: { backgroundColor: brand.fondo },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'default' as const,
  headerBackTitle: 'Indietro',
  contentStyle: { backgroundColor: palette.nero },
});
