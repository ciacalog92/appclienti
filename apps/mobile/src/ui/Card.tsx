import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, View, type ViewProps } from 'react-native';
import { palette, radius, space } from '../theme/tokens';

/** Ombra leggera delle card, come nel gestionale. */
const shadow = { boxShadow: '0 2px 12px rgba(0,0,0,0.04)' } as const;

/** Superficie raggruppata, come le card del gestionale. */
export function Card({ children, style, padded = true, onPress, accessibilityLabel, accessibilityHint, ...rest }: ViewProps & { padded?: boolean; onPress?: () => void; accessibilityHint?: string }) {
  const base = { backgroundColor: palette.neroRialzato, borderRadius: radius.card, padding: padded ? space.l + 2 : 0, overflow: 'hidden' as const, ...shadow };
  if (onPress)
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={({ pressed }) => [base, pressed ? { backgroundColor: palette.neroRialzato2 } : null, style as object]}
      >
        {children}
      </Pressable>
    );
  return (
    <View style={[base, style]} accessibilityLabel={accessibilityLabel} {...rest}>
      {children}
    </View>
  );
}

/**
 * Elenco raggruppato (inset grouped): righe su una superficie arrotondata,
 * separatori rientrati a sinistra, nessun separatore dopo l'ultima riga.
 */
export function Group({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={{ gap: space.s }}>
      <View style={{ backgroundColor: palette.neroRialzato, borderRadius: radius.card, overflow: 'hidden', ...shadow }}>
        {items.map((child, i) => (
          <Fragment key={child.key ?? i}>
            {child}
            {i < items.length - 1 ? <View style={{ height: 0.5, backgroundColor: palette.filetto, marginLeft: space.l }} /> : null}
          </Fragment>
        ))}
      </View>
      {footer ? <View style={{ paddingHorizontal: space.l }}>{footer}</View> : null}
    </View>
  );
}

/** Quadratino colorato con un'icona, come nelle Impostazioni di iOS. */
export function IconTile({ children, tone = 'gold', size = 30 }: { children: ReactNode; tone?: 'gold' | 'alert' | 'success' | 'neutral'; size?: number }) {
  const bg = { gold: palette.oroVelo, alert: palette.sienaVelo, success: palette.verdeVelo, neutral: palette.neroRialzato2 }[tone];
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: size * 0.27, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </View>
  );
}
