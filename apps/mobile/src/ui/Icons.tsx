import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { palette } from '../theme/tokens';

/**
 * Icone lineari arrotondate, nello spirito dei simboli di sistema iOS.
 * Decorative: le etichette stanno sempre nel testo vicino.
 */

interface IconProps {
  size?: number;
  color?: string;
}
/** Le icone delle sezioni hanno anche la versione piena, per la scheda selezionata. */
type TabIconProps = IconProps & { filled?: boolean };

const W = 1.8;
const base = (size: number) => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none' as const, accessible: false });
const line = (color: string) => ({ stroke: color, strokeWidth: W, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });

export function IconBottega({ size = 24, color = palette.oro, filled }: TabIconProps) {
  if (filled) {
    return (
      <Svg {...base(size)}>
        <Path d="M9.5 20.5H5A1.5 1.5 0 0 1 3.5 19V9.5L12 3.5l8.5 6V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6Z" {...line(color)} fill={color} />
      </Svg>
    );
  }
  return (
    <Svg {...base(size)}>
      <Path d="M3.5 9.5 12 3.5l8.5 6V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V9.5Z" {...line(color)} />
      <Path d="M9.5 20.5v-6h5v6" {...line(color)} />
    </Svg>
  );
}

export function IconDevice({ size = 24, color = palette.oro, filled }: TabIconProps) {
  if (filled) {
    return (
      <Svg {...base(size)}>
        <Path fill={color} fillRule="evenodd" d="M9.3 1.6h5.4a3.7 3.7 0 0 1 3.7 3.7v13.4a3.7 3.7 0 0 1-3.7 3.7H9.3a3.7 3.7 0 0 1-3.7-3.7V5.3a3.7 3.7 0 0 1 3.7-3.7Zm1.2 3a.9.9 0 0 0 0 1.8h3a.9.9 0 0 0 0-1.8h-3Z" />
      </Svg>
    );
  }
  return (
    <Svg {...base(size)}>
      <Rect x={6.5} y={2.5} width={11} height={19} rx={2.8} {...line(color)} />
      <Path d="M10.5 5.5h3" {...line(color)} />
    </Svg>
  );
}

export function IconWrench({ size = 24, color = palette.oro, filled }: TabIconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M14.7 6.3a4 4 0 0 0 5 5l-8.9 8.9a2.1 2.1 0 0 1-3-3l8.9-8.9Zm0 0a4 4 0 0 1 4.6-3.6l-2.6 2.6.3 2.6 2.6.3 2.6-2.6a4 4 0 0 1-3.6 4.6"
        {...line(color)}
        fill={filled ? color : 'none'}
      />
    </Svg>
  );
}

export function IconChat({ size = 24, color = palette.oro, filled }: TabIconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M20.5 11.5c0 4.4-3.8 8-8.5 8-1.2 0-2.3-.2-3.3-.6L4 20l1.2-3.6a7.6 7.6 0 0 1-1.7-4.9c0-4.4 3.8-8 8.5-8s8.5 3.6 8.5 8Z" {...line(color)} fill={filled ? color : 'none'} />
    </Svg>
  );
}

export function IconPerson({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={12} cy={8} r={4} {...line(color)} />
      <Path d="M4.5 20.5c.8-3.6 3.8-5.8 7.5-5.8s6.7 2.2 7.5 5.8" {...line(color)} />
    </Svg>
  );
}

export function IconBell({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15l1.5-2Z" {...line(color)} />
      <Path d="M10 21h4" {...line(color)} />
    </Svg>
  );
}

export function IconCalendar({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={3.5} y={5} width={17} height={15.5} rx={3} {...line(color)} />
      <Path d="M3.5 10h17M8 3v4M16 3v4" {...line(color)} />
    </Svg>
  );
}

export function IconDocument({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M14 3H7.5A2 2 0 0 0 5.5 5v14a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7.5L14 3Z" {...line(color)} />
      <Path d="M14 3v4.5h4.5M9 13h6M9 17h4" {...line(color)} />
    </Svg>
  );
}

export function IconShield({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.1 7.5 9.5 4.4-1.4 7.5-4.9 7.5-9.5V6L12 3Z" {...line(color)} />
      <Path d="m8.8 12 2.2 2.2 4.2-4.4" {...line(color)} />
    </Svg>
  );
}

export function IconCard({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={2.5} y={5} width={19} height={14} rx={3} {...line(color)} />
      <Path d="M2.5 10h19M6.5 15h3" {...line(color)} />
    </Svg>
  );
}

export function IconLock({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={4.5} y={10.5} width={15} height={10} rx={2.5} {...line(color)} />
      <Path d="M8 10.5V8a4 4 0 1 1 8 0v2.5" {...line(color)} />
    </Svg>
  );
}

export function IconText({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M4 19 9 5l5 14M5.8 14h6.4M15 19l3-8 3 8M15.8 17h4.4" {...line(color)} />
    </Svg>
  );
}

export function IconPhone({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"
        {...line(color)}
      />
    </Svg>
  );
}

export function IconSpark({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M12 3.5 13.8 9l5.7 1.5-5.7 1.6L12 17.5l-1.8-5.4-5.7-1.6L10.2 9 12 3.5ZM18.5 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z" {...line(color)} />
    </Svg>
  );
}

export function IconPlus({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M12 5v14M5 12h14" {...line(color)} />
    </Svg>
  );
}

export function IconChevron({ size = 14, color = palette.avorioTenue }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M9 4.5 16.5 12 9 19.5" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconCheck({ size = 18, color = palette.nero }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="m5 12.5 4.5 4.5L19 7.5" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconLaptop({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={4.5} y={5} width={15} height={10.5} rx={1.8} {...line(color)} />
      <Path d="M2.5 19h19" {...line(color)} />
    </Svg>
  );
}

export function IconTablet({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={4.5} y={2.5} width={15} height={19} rx={2.5} {...line(color)} />
      <Path d="M11 18.5h2" {...line(color)} />
    </Svg>
  );
}

export function IconWatch({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={6.5} y={6} width={11} height={12} rx={3} {...line(color)} />
      <Path d="M9 6l.7-3.5h4.6L15 6M9 18l.7 3.5h4.6L15 18" {...line(color)} />
    </Svg>
  );
}

/** Icona adatta alla categoria del dispositivo. */
export function IconForCategory({ category, size = 24, color = palette.oro }: IconProps & { category: string }) {
  if (category === 'mac') return <IconLaptop size={size} color={color} />;
  if (category === 'ipad') return <IconTablet size={size} color={color} />;
  if (category === 'watch') return <IconWatch size={size} color={color} />;
  return <IconDevice size={size} color={color} />;
}

/** Tre linee: apre il menu. */
export function IconMenu({ size = 24, color = palette.avorio }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M4 7h16M4 12h16M4 17h16" {...line(color)} />
    </Svg>
  );
}

/** Croce: chiude un pannello. */
export function IconClose({ size = 24, color = palette.avorio }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M6 6l12 12M18 6 6 18" {...line(color)} />
    </Svg>
  );
}

/** Logo di Google a colori, per il pulsante "Continua con Google". */
export function LogoGoogle({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessible={false}>
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

/** Logo di Apple, nel colore del testo, per il pulsante "Continua con Apple". */
export function LogoApple({ size = 20, color = palette.avorio }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
      />
    </Svg>
  );
}
