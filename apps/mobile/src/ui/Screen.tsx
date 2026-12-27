import type { ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { brand, palette, space } from '../theme/tokens';
import { contentWidth, Insegna, StudioHeader } from './Cornice';
import { DockScrollView } from './dock/DockScroll';
import { Atelier } from './atelier/Atelier';
import { DemoBanner } from './DemoBanner';
import { Txt } from './Txt';

/** Testata comune, contenuto scorrevole e azioni fisse delle schermate. */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  edges = ['bottom'],
  scroll = true,
  footer,
  title,
  headerRight,
  illustrated = false,
  atelier = false,
  subtitle,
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
  illustrated?: boolean;
  atelier?: boolean;
  subtitle?: string;
  /** Schermata principale: riserva spazio al profilo e alla barra in basso. */
  tabRoot?: boolean;
} & Pick<ScrollViewProps, 'keyboardShouldPersistTaps'>) {
  const insets = useSafeAreaInsets();
  const ContentScroll = tabRoot ? DockScrollView : ScrollView;
  const top = tabRoot || edges.includes('top');
  const column = { width: '100%' as const, maxWidth: contentWidth, alignSelf: 'center' as const, paddingHorizontal: space.l };
  const heading = title ? <StudioHeader title={title} subtitle={subtitle} illustrated={illustrated} /> : null;
  const body = (
    <>
      {atelier && title ? <Atelier title={title}>{heading}</Atelier> : heading}
      <View style={{
        ...column, gap: space.xl, paddingTop: space.xl,
        paddingBottom: tabRoot ? insets.bottom + 110 : space.huge,
      }}>
        <DemoBanner />
        {headerRight}
        {children}
      </View>
    </>
  );
  return (
    <SafeAreaView edges={tabRoot ? [] : edges.filter((edge) => edge !== 'top')} style={{ flex: 1, backgroundColor: palette.nero }}>
      {top ? (
        <View style={{ paddingTop: insets.top, backgroundColor: brand.fondo }}>
          <View style={{
            ...column, paddingRight: tabRoot ? 78 : space.l, minHeight: 64,
            paddingVertical: space.s, justifyContent: 'center',
          }}>
            <Insegna size="piccola" />
          </View>
        </View>
      ) : null}
      {scroll ? (
        <ContentScroll
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior={top ? 'never' : 'automatic'}
          refreshControl={
            // Sul web RefreshControl crea un secondo contenitore scorrevole senza gestire il gesto.
            onRefresh && Platform.OS !== 'web' ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.oro} colors={[palette.oro]} /> : undefined
          }
          {...rest}
        >
          {body}
        </ContentScroll>
      ) : (
        <View style={{ flex: 1 }}>{body}</View>
      )}
      {footer ? (
        <View style={{ backgroundColor: palette.barra, borderTopWidth: 0.5, borderTopColor: palette.filetto }}>
          <View style={{ ...column, paddingVertical: space.m, gap: space.s }}>{footer}</View>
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
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m, flexWrap: 'wrap' }}>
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
