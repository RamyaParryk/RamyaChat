import { Alert, Platform } from 'react-native';
import { t } from '../utils/translator';

export function sendError() {
  const message = t('sendMessageFailed');
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(t('error'), message);
}
