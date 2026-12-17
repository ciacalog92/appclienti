import { useId } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

export interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({ label, hint, error, style, multiline, ...rest }: FieldProps) {
  const t = useTheme();
  const id = useId();
  return (
    <View style={{ gap: space.xs }}>
      <Txt nativeID={`${id}-label`} variant="small" tone="secondary" weight="600">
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
        style={[
          t.type('body'),
          {
            minHeight: multiline ? t.minTouch * 2.2 : t.minTouch,
            paddingHorizontal: space.m,
            paddingVertical: multiline ? space.m : 0,
            textAlignVertical: multiline ? 'top' : 'center',
            color: palette.avorio,
            backgroundColor: palette.neroRialzato,
            borderRadius: radius.bottone,
            borderWidth: 1.5,
            borderColor: error ? palette.sienaSulNero : palette.filetto,
          },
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
