import { useId, useState } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

export interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({ label, hint, error, style, multiline, onFocus, onBlur, ...rest }: FieldProps) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const id = useId();
  return (
    <View style={{ gap: space.xs }}>
      <Txt nativeID={`${id}-label`} variant="small" weight="600" style={{ marginLeft: 2, marginBottom: 3 }}>
        {label}
      </Txt>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        aria-labelledby={`${id}-label`}
        placeholderTextColor={palette.avorioTenue}
        selectionColor={palette.oro}
        cursorColor={palette.oro}
        multiline={multiline}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          t.type('body'),
          {
            minHeight: multiline ? t.minTouch * 2.2 : t.minTouch,
            paddingHorizontal: space.l - 2,
            paddingVertical: multiline ? space.m : 0,
            textAlignVertical: multiline ? 'top' : 'center',
            color: palette.avorio,
            backgroundColor: palette.neroRialzato,
            borderRadius: radius.campo,
            borderWidth: focused ? 2 : 1,
            borderColor: error ? palette.sienaSulNero : focused ? palette.oro : palette.bordoCampo,
          },
          Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Txt variant="small" tone="alert" accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="small" tone="tertiary">
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}
