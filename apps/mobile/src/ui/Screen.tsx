import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { palette, space } from '../theme/tokens';
import { DemoBanner } from './DemoBanner';
import { Txt } from './Txt';

/**
 * Contenitore di ogni schermata: fondo nero, margini come iOS (16 pt),
 * titolo grande facoltativo, aggiornamento a trascinamento, avviso DEMO.
 */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  edges = ['bottom'],
  scroll = true,
  footer,
  title,
  headerRight,
  tabRoot = false,
  ...rest
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  edges?: Edge[];
  scroll?: boolean;
  /** Azioni fisse in basso (es. "Approva"). */
  footer?: ReactNode;
  /** Titolo grande in cima, per le schermate principali. */
  title?: string;
  headerRight?: ReactNode;
  /** Schermata principale: lascia spazio al pulsante del menu in alto e alla barra flottante in basso. */
  tabRoot?: boolean;
} & Pick<ScrollViewProps, 'keyboardShouldPersistTaps'>) {
  const pad = space.l;
  const body = (
    <View style={{ gap: space.xxl, paddingHorizontal: pad, paddingTop: tabRoot ? 64 : title ? space.s : space.l, paddingBottom: tabRoot ? 120 : space.huge }}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.m, marginBottom: -space.s }}>
          <Txt variant="display" style={{ flex: 1 }}>
            {title}
          </Txt>
          {headerRight}
        </View>
      ) : null}
      <DemoBanner />
      {children}
    </View>
  );
  return (
    <SafeAreaView edges={tabRoot ? ['top'] : edges} style={{ flex: 1, backgroundColor: palette.nero }}>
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
        <View style={{ paddingHorizontal: pad, paddingTop: space.m, paddingBottom: space.m, gap: space.s, borderTopWidth: 0.5, borderTopColor: palette.filetto, backgroundColor: 'rgba(18,18,18,0.96)' }}>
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
    <Txt variant="h3" weight="700" accessibilityRole="header">
      {children}
    </Txt>
  );
}
