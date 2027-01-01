import { useState, type ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { brand, palette, radius, space } from '../theme/tokens';
import { contentWidth, Insegna, StudioHeader } from './Cornice';
import { dockBottom, DOCK_HEIGHT } from './dock/model';
import { TabScrollView } from './dock/TabScroll';
import { Atelier } from './atelier/Atelier';
import { DemoBanner } from './DemoBanner';
import { Txt } from './Txt';
import { glassFallback, useGlass } from './glass';
import { useSideDock, useSideInset } from './dock/SideDock';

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
  const footerGlass = useGlass();
  const side = useSideDock();
  const sideInset = useSideInset();
  // Fascia destra da lasciare libera: il dock nelle schede, l'ora di iPhone Duo altrove.
  // La rispettano testi e schede; sfondi e testate arrivano fino al bordo.
  const rail = tabRoot ? sideInset : insets.right;
  const [footerH, setFooterH] = useState(0);
  const ContentScroll = tabRoot ? TabScrollView : ScrollView;
  const top = tabRoot || edges.includes('top');
  const column = { width: '100%' as const, maxWidth: contentWidth, alignSelf: 'center' as const, paddingHorizontal: space.l };
  const heading = title ? <StudioHeader title={title} subtitle={subtitle} illustrated={illustrated} inset={rail} /> : null;
  const body = (
    <>
      {atelier && title ? <Atelier title={title} rail={rail}>{heading}</Atelier> : heading}
      <View style={{ paddingRight: rail }}>
        <View style={{
          ...column, gap: space.xl, paddingTop: space.xl,
          paddingBottom: tabRoot ? (side ? space.huge + insets.bottom : dockBottom(insets.bottom) + DOCK_HEIGHT + space.xxxl) : footer ? footerH + space.xxl : space.huge,
        }}>
          <DemoBanner />
          {headerRight}
          {children}
        </View>
      </View>
    </>
  );
  return (
    <SafeAreaView
      edges={tabRoot ? ['left'] : [...new Set<Edge>([...edges.filter((edge) => edge !== 'top' && edge !== 'right' && !(footer && edge === 'bottom')), 'left'])]}
      style={{ flex: 1, backgroundColor: palette.nero }}>
      {top ? (
        <View style={{ paddingTop: insets.top, paddingRight: rail, backgroundColor: brand.fondo }}>
          <View style={{
            ...column, paddingRight: tabRoot && !side ? 78 : space.l, minHeight: 64,
            paddingVertical: space.s, justifyContent: 'center',
          }}>
            <Insegna size="piccola" />
          </View>
        </View>
      ) : null}
      {scroll ? (
        <ContentScroll
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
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
        // Barra delle azioni in vetro che galleggia sopra il contenuto, come le barre
        // degli strumenti di iOS. Angoli concentrici con i pulsanti all'interno.
        <View
          pointerEvents="box-none"
          onLayout={(e) => setFooterH(e.nativeEvent.layout.height)}
          style={{ position: 'absolute', left: insets.left, right: insets.right, bottom: Math.max(insets.bottom, space.m), paddingHorizontal: space.m }}
        >
          <View
            ref={footerGlass}
            style={{
              width: '100%', maxWidth: contentWidth - space.l * 2 + 20, alignSelf: 'center',
              padding: 10, gap: space.s, borderRadius: radius.bottone + 10, ...glassFallback(),
            }}
          >
            {footer}
          </View>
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
