import MainTabs from './MainTabs';
import { CallProvider } from '../contexts/CallContext';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as SplashScreen from 'expo-splash-screen';

import LoginScreen from '../screens/LoginScreen';
import ChatScreen from '../screens/ChatScreen';
import AboutScreen from '../screens/AboutScreen';
import LanguageSelectScreen from '../screens/LanguageSelectScreen';
import ReportScreen from '../screens/ReportScreen';
import { t } from '../utils/translator';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';

const Stack = createNativeStackNavigator();
async function keepSplash() {
  try {
    await SplashScreen.preventAutoHideAsync();
  } catch (e) {
    console.log('Splash already prevented');
  }
}
keepSplash();

export default function AppNavigator() {
  const [appIsReady, setAppIsReady] = useState(false);
  const { theme } = useTheme();
  const { language } = useLanguage();

  useEffect(() => {
    async function prepare() {
      try {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      } catch (e) {
        console.warn(e);
      } finally {
        setAppIsReady(true);
      }
    }

    prepare();
  }, []);

  useEffect(() => {
    if (appIsReady) {
      SplashScreen.hideAsync();
    }
  }, [appIsReady]);

  if (!appIsReady) {
    return <View style={{ flex: 1, backgroundColor: '#000000' }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <NavigationContainer theme={theme}>
        <CallProvider>
          <Stack.Navigator initialRouteName="Login">
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
            <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen
              name="Chat"
              component={ChatScreen}
              getId={({ params }: any) => params?.chatPartner?.username}
              options={{
                title: 'RamyaChat',
                headerBackTitle: t('backButton'),
              }}
            />
            <Stack.Screen
              name="About"
              component={AboutScreen}
              options={{
                title: t('aboutApp'),
                headerBackTitle: t('backButton'),
              }}
            />
            <Stack.Screen
              name="LanguageSelect"
              component={LanguageSelectScreen}
              options={{
                title: t('languageChangeTitle') || '言語の変更',
                headerBackTitle: t('backButton'),
              }}
            />
            <Stack.Screen
              name="ReportScreen"
              component={ReportScreen}
              options={{
                title: t('report_title') || '問題を報告する',
                headerBackTitle: t('backButton'),
              }}
            />
          </Stack.Navigator>
        </CallProvider>
      </NavigationContainer>
    </View>
  );
}
