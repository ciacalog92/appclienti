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
      <Txt variant="small" weight="600" style={{ marginLeft: 2 }}>
        {label}
      </Txt>
      {wrap ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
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
                  minHeight: t.minTouch - 6,
                  justifyContent: 'center',
                  paddingHorizontal: space.l,
                  paddingVertical: space.s,
                  borderRadius: radius.campo,
                  borderWidth: 1.5,
                  maxWidth: '100%',
                  borderColor: selected ? palette.oro : palette.bordoCampo,
                  backgroundColor: selected ? palette.oroVelo : pressed ? palette.neroRialzato2 : palette.neroRialzato,
                })}
              >
                <Txt tone={selected ? 'gold' : 'primary'} weight={selected ? '600' : '500'}>
                  {o.label}
                </Txt>
                {o.detail ? (
                  <Txt variant="small" tone="secondary">
                    {o.detail}
                  </Txt>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={{ backgroundColor: palette.neroRialzato, borderRadius: radius.card, overflow: 'hidden' }}>
          {options.map((o, i) => {
            const selected = o.value === value;
            return (
              <Pressable
                key={o.value}
                onPress={() => onChange(o.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={o.detail ? `${o.label}. ${o.detail}` : o.label}
                style={({ pressed }) => ({
                  minHeight: t.minTouch - 6,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.m,
                  paddingHorizontal: space.l,
                  paddingVertical: space.m - 1,
                  backgroundColor: pressed ? palette.neroRialzato2 : 'transparent',
                  borderTopWidth: i ? 0.5 : 0,
                  borderTopColor: palette.filetto,
                })}
              >
                <View style={{ flex: 1, gap: 1 }}>
                  <Txt weight={selected ? '600' : '400'}>{o.label}</Txt>
                  {o.detail ? (
                    <Txt variant="small" tone="secondary">
                      {o.detail}
                    </Txt>
                  ) : null}
                </View>
                <View style={{ width: 22, alignItems: 'center' }}>{selected ? <IconCheck size={20} color={palette.oro} /> : null}</View>
              </Pressable>
            );
          })}
        </View>
      )}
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
          width: 24 * t.scale,
          height: 24 * t.scale,
          marginTop: 0,
          borderRadius: 7 * t.scale,
          borderWidth: checked ? 0 : 1.5,
          borderColor: palette.avorioTenue,
          backgroundColor: checked ? palette.oroPieno : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <IconCheck size={15 * t.scale} color={palette.suOro} /> : null}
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
        trackColor={{ false: palette.interruttore, true: palette.oro }}
        thumbColor={value ? palette.nero : "#FFFFFF"}
        ios_backgroundColor={palette.interruttore}
      />
    </View>
  );
}
