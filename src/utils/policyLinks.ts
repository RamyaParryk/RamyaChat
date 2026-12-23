import { Alert, Linking, Platform } from 'react-native';
import { t } from './translator';

const pages = 'https://ramyaparryk.github.io/RamyaChat/';

export function policyLinks(language: string) {
  const suffix = /^ja(?:[-_]|$)/i.test(language) ? '_ja.html' : '.html';
  return {
    project: pages,
    terms: pages + 'TERMS' + suffix,
    privacy: pages + 'PRIVACY_POLICY' + suffix,
    deletion: 'https://ratolab.uk/apps/ramyachat/delete-account.html',
  };
}

// Opening the instructions never sends a deletion request.
export async function openPolicyLink(url: string) {
  try {
    if (Platform.OS === 'web') {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
      }
    } else {
      await Linking.openURL(url);
    }
  } catch {
    const message = t('policyLinkError') + '\n\n' + url;
    if (Platform.OS === 'web') window.alert(message);
    else Alert.alert(t('error'), message);
  }
}
