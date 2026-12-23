import { socketAuth } from '../services/identity';
import { openPolicyLink, policyLinks } from '../utils/policyLinks';
import { useLanguage } from '../contexts/LanguageContext';
// src/screens/LoginScreen.tsx
import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View, ActivityIndicator, Alert, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { io } from 'socket.io-client';

import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail
} from 'firebase/auth';

import { doc, getDoc, setDoc, collection, query, where, getDocs } from 'firebase/firestore';

import { auth, db } from '../utils/firebaseConfig';
import { t } from '../utils/translator';
import { GlobalStyles } from '../styles/GlobalStyles';
import * as SecureStore from 'expo-secure-store';

import { useTheme } from '../contexts/ThemeContext';

// @ts-ignore
export default function LoginScreen({ navigation }) {
  const { language } = useLanguage();
  const links = policyLinks(language);
  const { theme } = useTheme();
  const { colors } = theme;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState(''); 
  const [isRegistering, setIsRegistering] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const registration = React.useRef<Promise<void> | null>(null);
  useEffect(() => {
    let alive = true;
    async function clearLegacyCredentials() {
      for (const key of ['saved_password', 'saved_email']) {
        try {
          if (Platform.OS === 'web') localStorage.removeItem(key);
          else await SecureStore.deleteItemAsync(key);
        } catch { console.warn('Could not remove a legacy login entry'); }
      }
    }
    void clearLegacyCredentials();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          await registration.current;
          if (!alive || auth.currentUser !== user) return;
          const userData = (await getDoc(doc(db, 'users', user.uid))).data();
          if (!alive || auth.currentUser !== user) return;
          if (!userData?.username || userData.deleted) throw Error('Profile unavailable');
          const finalAvatar = userData?.avatar || `${process.env.EXPO_PUBLIC_API_URL}/avatars/default.png`;
          const userPayload = { 
            _id: user.uid, 
            name: user.displayName || 'No Name', 
            username: userData.username, 
            avatar: finalAvatar 
          };

          // Register presence after the profile is ready, before Home is mounted.
          try {
            const socketUrl = process.env.EXPO_PUBLIC_API_URL;
            if (!socketUrl) throw Error('Missing API URL');
            const tempSocket = io(socketUrl, { auth: socketAuth,  transports: ['websocket'] });
            

            tempSocket.emit('user_online', userPayload);
            
            // 3秒後に静かに切断（HomeScreenのSocketと喧嘩しないようにバトンタッチ）
            setTimeout(() => tempSocket.disconnect(), 3000);
          } catch (err) {
            console.log("❌ Socket emit error:", err);
          }

          navigation.replace('MainTabs', { user: userPayload });
        } catch (error) {
          if (!alive || auth.currentUser !== user) return;
          await auth.signOut().catch(() => {});
          if (Platform.OS === 'web') window.alert(t('reloginRequiredMessage'));
          else Alert.alert(t('error'), t('reloginRequiredMessage'));
          setLoading(false); 
        }
      } else {
        setLoading(false); 
      }
    });

    return () => { alive = false; unsubscribe(); };
  }, [navigation]);

  const handleAuth = async () => {
    if (!email || !password) return;
    setLoading(true);

    try {
      if (isRegistering) {
        if (!username) {
          Alert.alert(t('error') || "エラー", t('errorMissingUserId') || "ユーザーID (@ID) を入力してね！");
          setLoading(false);
          return;
        }
        const usernameRegex = /^[a-zA-Z0-9_]+$/;
        if (!usernameRegex.test(username)) {
          Alert.alert(t('error') || "エラー", t('errorInvalidUserId') || "ユーザーIDは半角英数字とアンダーバー(_)のみ使えます");
          setLoading(false);
          return;
        }

        const usersRef = collection(db, "users");
        const q = query(usersRef, where("username", "==", username)); 
        const querySnapshot = await getDocs(q);

        if (!querySnapshot.empty) {
          Alert.alert(t('error') || "エラー", t('errorUserIdTaken') || "その @ID はすでに誰かが使っているみたい。別のIDにしてね！");
          setLoading(false);
          return;
        }

        registration.current = (async () => {
          const { user } = await createUserWithEmailAndPassword(auth, email, password);
          await updateProfile(user, { displayName });
          await setDoc(doc(db, 'users', user.uid), {
            uid: user.uid, email: user.email, displayName, username, createdAt: new Date().toISOString(),
          });
        })();
        try { await registration.current; } finally { registration.current = null; }

        Alert.alert(t('success') || "成功", t('successAccountCreated') || "アカウントと @ID を登録したわよ！");
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        
      }
      setPassword('');
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : t('error');
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert(t('error'), msg);
      setLoading(false);
    }
  };

const handleForgotPassword = async () => {
    if (!email) {
      if (Platform.OS === 'web') {
        window.alert(t('enterEmailForReset'));
      } else {
        Alert.alert(t('notice'), t('enterEmailForReset'));
      }
      return;
    }

    try {
      console.log("⏳ Firebaseへ送信処理開始...");
      await sendPasswordResetEmail(auth, email);
      console.log("✅ 送信成功！");

      if (Platform.OS === 'web') {
        window.alert(t('resetEmailSent'));
      } else {
        Alert.alert(t('success'), t('resetEmailSent'));
      }
    } catch {

      if (Platform.OS === 'web') {
        window.alert(`${t('error')}: ${t('resetPasswordError')}`);
      } else {
        Alert.alert(t('error'), t('resetPasswordError'));
      }
    }
  };

  if (loading) {
    return (
      <View style={[GlobalStyles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
      <Text style={[styles.title, { color: colors.text }]}>RamyaChat</Text>
      
      <View style={styles.inputWrapper}>
        {isRegistering && (
          <>
            <Text style={[GlobalStyles.label, { color: colors.secondaryText }]}>{t('nameLabel')}</Text>
            <TextInput 
              style={[GlobalStyles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]} 
              placeholder={t('namePlaceholder')} 
              placeholderTextColor={colors.secondaryText}
              value={displayName} 
              onChangeText={setDisplayName} 
            />

            <Text style={[GlobalStyles.label, { color: colors.secondaryText }]}>{t('userIdLabel')}</Text>
            <TextInput 
              style={[GlobalStyles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]} 
              placeholder={t('userIdPlaceholder')} 
              placeholderTextColor={colors.secondaryText}
              value={username} 
              onChangeText={setUsername} 
              autoCapitalize="none" 
            />
          </>
        )}

        <Text style={[GlobalStyles.label, { color: colors.secondaryText }]}>{t('emailLabel')}</Text>
        <TextInput 
          style={[GlobalStyles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]} 
          placeholder="email@example.com" 
          placeholderTextColor={colors.secondaryText}
          value={email} 
          onChangeText={setEmail} 
          keyboardType="email-address" 
          autoCapitalize="none" 
        />

        <Text style={[GlobalStyles.label, { color: colors.secondaryText }]}>{t('passwordLabel')}</Text>
        
        <View style={styles.passwordInputContainer}>
          <TextInput 
            style={[GlobalStyles.input, styles.passwordInput, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]} 
            placeholder="••••••" 
            placeholderTextColor={colors.secondaryText}
            value={password} 
            onChangeText={setPassword} 
            secureTextEntry={!isPasswordVisible} 
          />
          <TouchableOpacity 
            style={styles.eyeIcon} 
            onPress={() => setIsPasswordVisible(!isPasswordVisible)}
          >
            <Ionicons 
              name={isPasswordVisible ? "eye-off" : "eye"} 
              size={24} 
              color={colors.secondaryText} 
            />
          </TouchableOpacity>
        </View>

        <Text style={[GlobalStyles.hint, { color: colors.secondaryText }]}>{t('passwordHint')}</Text>
      </View>

      <TouchableOpacity style={[GlobalStyles.button, { backgroundColor: colors.primary, marginTop: 20 }]} onPress={handleAuth}>
        <Text style={[GlobalStyles.buttonText, { color: colors.primaryText }]}>
          {isRegistering ? t('createAccount') : t('loginButton')}
        </Text>
      </TouchableOpacity>

      {!isRegistering && (
        <TouchableOpacity style={styles.forgotPasswordButton} onPress={handleForgotPassword}>
          <Text style={[styles.forgotPasswordText, { color: colors.secondaryText }]}>{t('forgotPassword')}</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity onPress={() => setIsRegistering(!isRegistering)} style={styles.switchButton}>
        <Text style={[styles.switchText, { color: colors.primary }]}>
          {isRegistering ? t('alreadyHaveAccount') : t('needAccount')}
        </Text>
      </TouchableOpacity>
      <View style={styles.policyLinks}>
        {(['termsOfService', 'privacyPolicy', 'deleteAccountHelp'] as const).map(key => (
          <TouchableOpacity key={key} accessibilityRole="link" style={styles.policyLink}
            onPress={() => openPolicyLink(
              key === 'termsOfService' ? links.terms : key === 'privacyPolicy' ? links.privacy : links.deletion
            )}>
            <Text style={[styles.forgotPasswordText, { color: colors.text, textAlign: 'center' }]}>{t(key)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  form: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  policyLinks: { marginTop: 18, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  policyLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 9, maxWidth: '100%' },
  title: { fontSize: 36, fontWeight: 'bold', marginBottom: 40 }, 
  inputWrapper: { width: '100%', marginBottom: 10 },
  
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  passwordInput: {
    flex: 1,
    paddingRight: 50, 
  },
  eyeIcon: {
    position: 'absolute',
    right: 15, 
  },

  forgotPasswordButton: { marginTop: 15, alignItems: 'center' },
  forgotPasswordText: { fontSize: 14, textDecorationLine: 'underline' },
  switchButton: { marginTop: 30, alignItems: 'center' },
  switchText: { fontSize: 14, fontWeight: 'bold' },
});