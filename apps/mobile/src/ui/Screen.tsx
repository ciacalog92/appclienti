import { useState, type ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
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
  const insets = useSafeAreaInsets();
  // Nelle schermate principali il contenuto scorre sotto una barra traslucida
  // che compare (con il titolo piccolo al centro) quando il titolo grande esce.
  const [scrolled, setScrolled] = useState(false);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const s = e.nativeEvent.contentOffset.y > 40;
    if (s !== scrolled) setScrolled(s);
  };
  const body = (
    <View
      style={{
        gap: space.xxl,
        paddingHorizontal: pad,
        paddingTop: tabRoot ? insets.top + 56 : title ? space.s : space.l,
        paddingBottom: tabRoot ? insets.bottom + 110 : space.huge,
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
    <SafeAreaView edges={tabRoot ? [] : edges} style={{ flex: 1, backgroundColor: palette.nero }}>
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
        <View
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
            backgroundColor: palette.barra,
            borderBottomWidth: 0.5,
            borderBottomColor: palette.filetto,
            opacity: scrolled ? 1 : 0,
            ...(Platform.OS === 'web'
              ? ({ backdropFilter: 'blur(24px) saturate(180%)', WebkitBackdropFilter: 'blur(24px) saturate(180%)', transition: 'opacity 0.2s' } as object)
              : null),
          }}
        >
          {title ? (
            <Txt weight="600" numberOfLines={1} style={{ fontSize: 17, lineHeight: 22, maxWidth: '60%' }}>
              {title}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {footer ? (
        <View style={{ paddingHorizontal: pad, paddingTop: space.m, paddingBottom: space.m, gap: space.s, borderTopWidth: 0.5, borderTopColor: palette.filetto, backgroundColor: palette.barra }}>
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
