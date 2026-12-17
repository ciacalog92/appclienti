import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { palette, space } from '../theme/tokens';
import { DemoBanner } from './DemoBanner';
import { Txt } from './Txt';

/**
 * Contenitore di ogni schermata: fondo nero, margini, scorrimento,
 * aggiornamento a trascinamento e la fascia DEMO quando i dati sono di prova.
 */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  edges = ['bottom'],
  scroll = true,
  footer,
  ...rest
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  edges?: Edge[];
  scroll?: boolean;
  /** Azioni fisse in basso (es. "Approva"). */
  footer?: ReactNode;
} & Pick<ScrollViewProps, 'keyboardShouldPersistTaps'>) {
  const t = useTheme();
  const pad = Math.round(space.l * (t.senior ? 1.15 : 1));
  const body = (
    <View style={{ gap: space.xxl, padding: pad, paddingBottom: space.huge }}>
      <DemoBanner />
      {children}
    </View>
  );
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: palette.nero }}>
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={
            onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.oro} colors={[palette.oro]} /> : undefined
          }
          {...rest}
        >
          {body}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      {footer ? (
        <View style={{ padding: pad, paddingTop: space.m, gap: space.s, borderTopWidth: 1, borderTopColor: palette.filetto, backgroundColor: palette.nero }}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/** Blocco con titolo di sezione. */
export function Section({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ gap: space.m }}>
      {title || action ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m }}>
          {title ? <SectionTitle>{title}</SectionTitle> : <View />}
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}


export function SectionTitle({ children }: { children: string }) {
  return (
    <Txt serif variant="h3" tone="gold" accessibilityRole="header">
      {children}
    </Txt>
  );
}
