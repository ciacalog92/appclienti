import { fonts, palette } from './tokens';

/** Intestazioni delle schermate di dettaglio: nero con titolo in Bodoni d'oro. */
export const headerOptions = {
  headerStyle: { backgroundColor: palette.nero },
  headerTintColor: palette.oro,
  headerTitleStyle: { fontFamily: fonts.insegna, color: palette.oro, fontSize: 20 },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal' as const,
  contentStyle: { backgroundColor: palette.nero },
};
