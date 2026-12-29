import { Alert, Platform } from 'react-native';

/**
 * Diálogo de confirmación compatible con iOS/Android (`Alert.alert`) y Web (`window.confirm`).
 */
export function confirmAction(
  title: string,
  message: string,
  confirmLabel: string,
  onConfirm: () => void,
  destructive = true
): void {
  if (Platform.OS === 'web') {
    const webConfirm = (globalThis as { confirm?: (msg: string) => boolean }).confirm;
    if (typeof webConfirm === 'function') {
      if (webConfirm(`${title}\n\n${message}`)) {
        onConfirm();
      }
      return;
    }
    onConfirm();
    return;
  }

  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: confirmLabel,
      style: destructive ? 'destructive' : 'default',
      onPress: onConfirm,
    },
  ]);
}
