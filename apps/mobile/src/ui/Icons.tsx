import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { palette } from '../theme/tokens';

/** Icone lineari disegnate per l'app (tratto 1,75). Decorative: le etichette stanno nel testo. */

interface IconProps {
  size?: number;
  color?: string;
}

const base = (size: number) => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none' as const, accessible: false });

export function IconBottega({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M3 10h18M4 10v10h16V10M3 10l2-6h14l2 6" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
      <Path d="M10 20v-5h4v5" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
    </Svg>
  );
}

export function IconDevice({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={7} y={2.5} width={10} height={19} rx={2.2} stroke={color} strokeWidth={1.75} />
      <Path d="M11 18.5h2" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}

export function IconWrench({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M14.7 6.3a4 4 0 0 0 5 5L21 10a5.5 5.5 0 0 1-7.3 5.2L7 22a2 2 0 0 1-3-3l6.8-6.7A5.5 5.5 0 0 1 16 5l-1.3 1.3Z"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IconChat({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M4 5h16v11H9l-5 4V5Z" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
    </Svg>
  );
}

export function IconPerson({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={1.75} />
      <Path d="M4 21c1.2-4 4.3-6 8-6s6.8 2 8 6" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}

export function IconBell({ size = 24, color = palette.oro }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
      <Path d="M10 20.5a2 2 0 0 0 4 0" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}

export function IconChevron({ size = 18, color = palette.avorioTenue }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M9 5l7 7-7 7" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function IconCheck({ size = 18, color = palette.nero }: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
