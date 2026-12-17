import { Pressable, Switch, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, radius, space } from '../theme/tokens';
import { IconCheck } from './Icons';
import { Txt } from './Txt';

/** Gruppo di opzioni a scelta singola (radio), una sotto l'altra o a capo. */
export function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
  wrap = true,
}: {
  label: string;
  options: readonly { value: T; label: string; detail?: string }[];
  value: T | null;
  onChange: (v: T) => void;
  wrap?: boolean;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: space.s }}>
      <Txt variant="small" tone="secondary" weight="600">
        {label}
      </Txt>
      <View style={wrap ? { flexDirection: 'row', flexWrap: 'wrap', gap: space.s } : { gap: space.s }}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={o.detail ? `${o.label}. ${o.detail}` : o.label}
              style={({ pressed }) => ({
                minHeight: t.minTouch,
                justifyContent: 'center',
                paddingHorizontal: space.l,
                paddingVertical: space.s,
                borderRadius: radius.bottone,
                borderWidth: 1.5,
                borderColor: selected ? palette.oro : palette.filetto,
                backgroundColor: selected ? palette.oro : pressed ? palette.neroRialzato : 'transparent',
                alignSelf: wrap ? 'auto' : 'stretch',
              })}
            >
              <Txt tone={selected ? 'onGold' : 'primary'} weight="600">
                {o.label}
              </Txt>
              {o.detail ? (
                <Txt variant="small" tone={selected ? 'onGold' : 'secondary'}>
                  {o.detail}
                </Txt>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Casella di spunta con testo lungo (consensi, termini). */
export function Checkbox({
  checked,
  onChange,
  label,
  detail,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  detail?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={detail ? `${label}. ${detail}` : label}
      style={{ flexDirection: 'row', gap: space.m, alignItems: 'flex-start', minHeight: t.minTouch, paddingVertical: space.xs }}
    >
      <View
        style={{
          width: 26 * t.scale,
          height: 26 * t.scale,
          marginTop: 1,
          borderRadius: 4,
          borderWidth: 1.5,
          borderColor: palette.oro,
          backgroundColor: checked ? palette.oro : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <IconCheck size={18 * t.scale} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt>{label}</Txt>
        {detail ? (
          <Txt variant="small" tone="secondary">
            {detail}
          </Txt>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Interruttore con descrizione (preferenze e consensi). */
export function ToggleRow({
  label,
  detail,
  value,
  onChange,
  disabled,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: t.minTouch, paddingVertical: space.s }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt weight="500">{label}</Txt>
        {detail ? (
          <Txt variant="small" tone="secondary">
            {detail}
          </Txt>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={detail}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: palette.filetto, true: palette.oro }}
        thumbColor={palette.avorio}
        ios_backgroundColor={palette.filetto}
      />
    </View>
  );
}
