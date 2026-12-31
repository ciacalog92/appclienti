import { useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { palette, space } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { DemoBanner } from './DemoBanner';
import { Glass, useTabChrome } from './glass';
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
  const insets = useSafeAreaInsets();
  // Nelle schermate principali il contenuto scorre sotto una barra traslucida
  // che compare (con il titolo piccolo al centro) quando il titolo grande esce.
  const [scrolled, setScrolled] = useState(false);
  const chrome = useTabChrome();
  const t = useTheme();
  const [footerH, setFooterH] = useState(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    chrome?.onScroll(y);
    const s = y > 40;
    if (s !== scrolled) setScrolled(s);
  };
  // La barra delle azioni fluttua sopra i contenuti: si lascia il suo spazio in fondo.
  const footerSpace = footer ? footerH + space.xxl : 0;
  const body = (
    <View
      style={{
        gap: space.xxl,
        paddingHorizontal: pad,
        paddingTop: tabRoot ? insets.top + 56 : title ? space.s : space.l,
        paddingBottom: (tabRoot ? insets.bottom + 110 : space.huge) + footerSpace,
      }}
    >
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
    <SafeAreaView edges={tabRoot ? [] : footer ? edges.filter((e) => e !== 'bottom') : edges} style={{ flex: 1, backgroundColor: palette.nero }}>
      {scroll ? (
        <ScrollView
          onScroll={tabRoot ? onScroll : undefined}
          scrollEventThrottle={tabRoot ? 32 : undefined}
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
      {tabRoot ? (
        <Glass
          kind="bar"
          pointerEvents="none"
          accessibilityElementsHidden={!scrolled}
          importantForAccessibility={scrolled ? 'auto' : 'no-hide-descendants'}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top + 56,
            paddingTop: insets.top,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: scrolled ? 1 : 0,
          }}
        >
          {title ? (
            <Txt weight="600" numberOfLines={1} style={{ fontSize: 17, lineHeight: 22, maxWidth: '60%' }}>
              {title}
            </Txt>
          ) : null}
        </Glass>
      ) : null}
      {footer ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: space.m, right: space.m, bottom: Math.max(insets.bottom, space.m) }}>
          {/* Raggio concentrico: metà altezza del bottone + la distanza di 10. */}
          <Glass onLayout={(e) => setFooterH(e.nativeEvent.layout.height)} style={{ padding: 10, gap: space.s, borderRadius: t.minTouch / 2 + 10 }}>
            {footer}
          </Glass>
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
