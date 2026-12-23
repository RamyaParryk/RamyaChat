import { openPolicyLink, policyLinks } from '../utils/policyLinks';
import { useLanguage } from '../contexts/LanguageContext';
import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { t } from '../utils/translator';
import packageJson from '../../package.json';
import AdBanner from '../components/AdBanner'; 

export default function AboutScreen({ navigation }: any) {
  const { language } = useLanguage();
  const links = policyLinks(language);
  const { theme } = useTheme();
  const { colors } = theme;

  const renderFaqItem = (question: any, answer: any) => (
    <View style={[styles.faqItem, { borderBottomColor: colors.border }]}>
      <Text style={[styles.faqQuestion, { color: colors.text }]}>{t(question)}</Text>
      <Text style={[styles.faqAnswer, { color: colors.secondaryText }]}>{t(answer)}</Text>
    </View>
  );

  const renderLinkItem = (icon: any, title: any, onPress: () => void) => (
    <TouchableOpacity accessibilityRole="link" style={[styles.linkItem, { borderBottomColor: colors.border }]} onPress={onPress}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name={icon} size={22} color={colors.primary} style={{ marginRight: 15 }} />
        <Text style={[styles.linkTitle, { color: colors.text }]}>{t(title)}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.secondaryText} />
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContainer} style={{ flex: 1 }}>
        <View style={styles.headerSection}>
          <View style={[styles.logoContainer, { backgroundColor: colors.primary }]}>
            <Ionicons name="chatbubbles" size={60} color="#fff" />
          </View>
          <Text style={[styles.appName, { color: colors.text }]}>RamyaChat</Text>
          <Text style={[styles.version, { color: colors.secondaryText }]}>{t('appVersion')} {packageJson.version}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.primary }]}>{t('developer')}</Text>
          <Text style={[styles.developerName, { color: colors.text }]}>RatoLab</Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, paddingVertical: 5 }]}>
          {renderLinkItem("logo-github", "officialProjectPage", () => openPolicyLink(links.project))}
          {renderLinkItem("document-text-outline", "termsOfService", () => openPolicyLink(links.terms))}
          {renderLinkItem("shield-checkmark-outline", "privacyPolicy", () => openPolicyLink(links.privacy))}
          {renderLinkItem("help-circle-outline", "deleteAccountHelp", () => openPolicyLink(links.deletion))}
        </View>

        {/* 1. 一般FAQセクション */}
        <Text style={[styles.sectionHeading, { color: colors.secondaryText }]}>{t('helpAndFaq')}</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: 0 }]}>
          {renderFaqItem('faq1Q', 'faq1A')}
          {renderFaqItem('faq2Q', 'faq2A')}
          {renderFaqItem('faq3Q', 'faq3A')}
        </View>

        {/* 🌟 2. 通話に関するFAQセクション */}
        <Text style={[styles.sectionHeading, { color: colors.secondaryText }]}>{t('tabCallsFaq')}</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: 0 }]}>
          {renderFaqItem('faqCall1Q', 'faqCall1A')}
          {renderFaqItem('faqCall2Q', 'faqCall2A')}
          {renderFaqItem('faqCall3Q', 'faqCall3A')}
        </View>

        {/* 3. 容量・規約FAQセクション */}
        <Text style={[styles.sectionHeading, { color: colors.secondaryText }]}>{t('limitsAndPrivacy')}</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: 0 }]}>
          {renderFaqItem('faq4Q', 'faq4A')}
          {renderFaqItem('faq5Q', 'faq5A')}
        </View>

        <Text style={styles.copyright}>© 2026 RatoLab (TomatoJuice). All rights reserved.</Text>
      </ScrollView>

      <AdBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContainer: { padding: 20, paddingBottom: 40 },
  headerSection: { alignItems: 'center', marginBottom: 30, marginTop: 10 },
  logoContainer: { width: 100, height: 100, borderRadius: 25, justifyContent: 'center', alignItems: 'center', marginBottom: 15, elevation: 5 },
  appName: { fontSize: 26, fontWeight: 'bold', marginBottom: 5 },
  version: { fontSize: 14 },
  card: { borderRadius: 15, padding: 15, marginBottom: 20, borderWidth: 1 },
  sectionTitle: { fontSize: 12, fontWeight: 'bold', marginBottom: 5, textTransform: 'uppercase' },
  developerName: { fontSize: 18, fontWeight: '500' },
  linkItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 15, marginHorizontal: 15, borderBottomWidth: StyleSheet.hairlineWidth },
  linkTitle: { fontSize: 16, flexShrink: 1 },
  sectionHeading: { fontSize: 14, fontWeight: 'bold', marginLeft: 10, marginBottom: 10, textTransform: 'uppercase' },
  faqItem: { padding: 15, borderBottomWidth: StyleSheet.hairlineWidth },
  faqQuestion: { fontSize: 15, fontWeight: 'bold', marginBottom: 8 },
  faqAnswer: { fontSize: 14, lineHeight: 20 },
  copyright: { textAlign: 'center', color: '#888', fontSize: 12, marginTop: 20 }
});