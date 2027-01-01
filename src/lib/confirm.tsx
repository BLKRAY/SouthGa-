import { useEffect, useState } from 'react';
import { Alert as NativeAlert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

type AlertButton = {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

type AlertOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

export interface ConfirmRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  onDismiss?: () => void;
}

type Listener = (request: ConfirmRequest | null) => void;

let nextId = 1;
let listeners: Listener[] = [];
let pending: ConfirmRequest | null = null;

function emit(request: ConfirmRequest | null) {
  pending = request;
  for (const listener of [...listeners]) listener(request);
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions): void {
    const list = buttons ?? [{ text: 'OK' }];
    if (Platform.OS !== 'web') {
      NativeAlert.alert(title, message, list as never, options);
      return;
    }
    // Styled in-app confirmation sheet (rendered by ConfirmHost) instead of the
    // browser's blocking system dialog.
    emit({
      id: nextId++,
      title,
      message,
      buttons: list,
      onDismiss: options?.onDismiss,
    });
  },
  currentRequest(): ConfirmRequest | null {
    return pending;
  },
  resolve(request: ConfirmRequest, button?: AlertButton): void {
    emit(null);
    if (button && button.style !== 'cancel') button.onPress?.();
    else if (button) button.onPress?.();
    else request.onDismiss?.();
  },
  subscribe(listener: Listener): () => void {
    listeners.push(listener);
    listener(pending);
    return () => {
      listeners = listeners.filter((entry) => entry !== listener);
    };
  },
};

export function ConfirmHost() {
  const [request, setRequest] = useState<ConfirmRequest | null>(() => pending);
  useEffect(() => Alert.subscribe(setRequest), []);
  if (!request) return null;
  const confirmButton = request.buttons.find((button) => button.style !== 'cancel') ?? request.buttons[0];
  const cancelButton = request.buttons.find((button) => button.style === 'cancel');
  const danger = confirmButton?.style === 'destructive';
  return (
    <View style={confirmStyles.backdrop} pointerEvents="auto">
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss dialog" style={StyleSheet.absoluteFill} onPress={() => Alert.resolve(request, cancelButton)} />
      <View style={confirmStyles.sheet}>
        <Text style={confirmStyles.title}>{request.title}</Text>
        {request.message ? <Text style={confirmStyles.message}>{request.message}</Text> : null}
        <View style={confirmStyles.buttonRow}>
          {cancelButton ? (
            <Pressable accessibilityRole="button" onPress={() => Alert.resolve(request, cancelButton)} style={confirmStyles.cancelButton}>
              <Text style={confirmStyles.cancelText}>{cancelButton.text || 'Cancel'}</Text>
            </Pressable>
          ) : null}
          {confirmButton ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => Alert.resolve(request, confirmButton)}
              style={[confirmStyles.confirmButton, danger && confirmStyles.confirmButtonDanger]}
            >
              <Text style={confirmStyles.confirmText}>{confirmButton.text || 'OK'}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const confirmStyles = StyleSheet.create({
  backdrop: { position: 'absolute', top: -400, right: -400, bottom: -400, left: -400, zIndex: 90, backgroundColor: 'rgba(2,4,8,0.72)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  sheet: { width: '100%', maxWidth: 380, borderRadius: 20, borderWidth: 1, borderColor: '#2B3D58', backgroundColor: '#0C1320', padding: 20, gap: 12 },
  title: { color: '#F7F9FC', fontSize: 17, fontWeight: '900' },
  message: { color: '#96A2B6', fontSize: 13, lineHeight: 20 },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelButton: { flex: 1, minHeight: 46, borderRadius: 13, borderWidth: 1, borderColor: '#2D3D55', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B111B' },
  cancelText: { color: '#D4DBE7', fontSize: 13, fontWeight: '800' },
  confirmButton: { flex: 1, minHeight: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF4655' },
  confirmButtonDanger: { backgroundColor: '#B3252F' },
  confirmText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
});
