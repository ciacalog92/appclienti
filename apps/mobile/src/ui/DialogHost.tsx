import { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { setDialogHost, type DialogRequest } from '../lib/dialog';
import { palette, space } from '../theme/tokens';
import { Txt } from './Txt';

/** Dialogo di conferma in stile iOS, usato sul web al posto di window.confirm. */
export function DialogHost() {
  const [req, setReq] = useState<DialogRequest | null>(null);
  useEffect(() => {
    setDialogHost(setReq);
    return () => setDialogHost(null);
  }, []);
  if (!req) return null;
  const close = (ok: boolean) => {
    setReq(null);
    req.resolve(ok);
  };
  const btn = (label: string, ok: boolean, tone: 'gold' | 'alert', bold: boolean, first: boolean) => (
    <Pressable
      key={label}
      onPress={() => close(ok)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? palette.premuto : 'transparent',
        borderLeftWidth: first ? 0 : 0.5,
        borderLeftColor: palette.filetto,
      })}
    >
      <Txt tone={tone} weight={bold ? '600' : '400'}>
        {label}
      </Txt>
    </Pressable>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => close(false)}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(13,15,21,0.65)', padding: space.xxl }}>
        <View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={{ width: '100%', maxWidth: 390, borderRadius: 22, overflow: 'hidden', backgroundColor: palette.neroRialzato }}
        >
          <View style={{ padding: space.xl, gap: space.s, alignItems: 'center' }}>
            <Txt weight="600" align="center">
              {req.title}
            </Txt>
            <Txt variant="small" tone="secondary" align="center">
              {req.message}
            </Txt>
          </View>
          <View style={{ flexDirection: 'row', borderTopWidth: 0.5, borderTopColor: palette.filetto }}>
            {req.alertOnly
              ? btn(req.confirmLabel, true, 'gold', true, true)
              : [btn('Annulla', false, 'gold', false, true), btn(req.confirmLabel, true, req.destructive ? 'alert' : 'gold', true, false)]}
          </View>
        </View>
      </View>
    </Modal>
  );
}
