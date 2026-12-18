import { palette } from './tokens';

/** Intestazioni delle schermate di dettaglio, come la barra di navigazione di iOS. */
export const headerOptions = () => ({
  headerStyle: { backgroundColor: palette.nero },
  headerTintColor: palette.oro,
  headerTitleStyle: { color: palette.avorio, fontSize: 17, fontWeight: '600' as const },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'default' as const,
  headerBackTitle: 'Indietro',
  contentStyle: { backgroundColor: palette.nero },
});
