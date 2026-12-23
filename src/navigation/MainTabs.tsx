import IncomingCallModal from '../components/IncomingCallModal';
import React, { useEffect } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import SettingsScreen from '../screens/SettingsScreen';
import HomeScreen from '../screens/HomeScreen';
import FriendsScreen from '../screens/FriendsScreen';
import CallsScreen from '../screens/CallsScreen';
import { t } from '../utils/translator';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useCalls } from '../contexts/CallContext';
import { usePushRegistration } from '../hooks/usePushRegistration';
import { useNotificationNavigation } from '../hooks/useNotificationNavigation';

const Tab = createBottomTabNavigator();

function MainTabs({ route }: any) {
  const { user } = route.params || {};
  useNotificationNavigation(user);

  usePushRegistration(user?.username);
  const { endAll } = useCalls();
  useEffect(() => () => endAll(), [endAll, user?.username]);

  const { theme } = useTheme();
  const { colors } = theme;
  const { language } = useLanguage();

  return (
    <>
      <IncomingCallModal user={user} />
      <Tab.Navigator
        screenOptions={({ route }) => ({
          tabBarIcon: ({ focused, color, size }) => {
            let iconName: any = 'help-circle';

            if (route.name === 'Friends') {
              iconName = focused ? 'people' : 'people-outline';
            } else if (route.name === 'Home') {
              iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
            } else if (route.name === 'Calls') {
              iconName = focused ? 'call' : 'call-outline';
            } else if (route.name === 'Settings') {
              iconName = focused ? 'settings' : 'settings-outline';
            }

            return <Ionicons name={iconName} size={size} color={color} />;
          },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.secondaryText,
          tabBarStyle: {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
          },
        })}
      >
        <Tab.Screen
          name="Friends"
          component={FriendsScreen}
          initialParams={{ user }}
          options={{ title: t('tabFriends') }}
        />
        <Tab.Screen
          name="Home"
          component={HomeScreen}
          initialParams={{ user }}
          options={{ title: t('tabTalk') }}
        />
        <Tab.Screen
          name="Calls"
          component={CallsScreen}
          initialParams={{ user }}
          options={{ title: t('tabCalls') || '通話' }}
        />
        <Tab.Screen
          name="Settings"
          component={SettingsScreen}
          initialParams={{ user }}
          options={{ title: t('tabSettings') }}
        />
      </Tab.Navigator>
    </>
  );
}

export default MainTabs;
