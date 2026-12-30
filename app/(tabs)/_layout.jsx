// app/(tabs)/_layout.jsx
import React from 'react';
import { View, Text } from 'react-native';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useGlobalContext } from '../../context/GlobalProvider';
import { useUnreadCount } from '../../hooks/useUnreadCount';
import { useAuthTabListener } from '../../hooks/useRequireAuth';

// ─── Badge component pour le tab Messages ────────────────────────────────────
function MessagesTabIcon({ color, focused, unreadCount }) {
  return (
    <View>
      <Ionicons
        name={focused ? 'chatbubble' : 'chatbubble-outline'}
        color={color}
        size={24}
      />
      {unreadCount > 0 && (
        <View
          style={{
            position: 'absolute',
            top: -4,
            right: -8,
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            backgroundColor: '#FF9C01',
            paddingHorizontal: 5,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1.5,
            borderColor: '#161622',
          }}
        >
          <Text
            style={{
              color: '#161622',
              fontSize: 10,
              fontFamily: 'Poppins-Bold',
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </Text>
        </View>
      )}
    </View>
  );
}

export default function TabLayout() {
  const { t } = useTranslation();
  const { user } = useGlobalContext();
  const { count: unreadCount } = useUnreadCount(user?.id);
  // Messages, Add Book and Profile need an account; guests get the auth screen
  const authOnly = useAuthTabListener();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#FF9C01',
        tabBarInactiveTintColor: '#CDCDE0',
        tabBarStyle: {
          backgroundColor: '#161622',
          borderTopColor: '#232533',
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t('tabs.home'),
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'home-sharp' : 'home-outline'}
              color={color}
              size={24}
            />
          ),
        }}
      />

      {/* ✨ NOUVEAU TAB MESSAGES */}
      <Tabs.Screen
        name="messages"
        listeners={authOnly}
        options={{
          title: t('tabs.messages'),
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <MessagesTabIcon
              color={color}
              focused={focused}
              unreadCount={unreadCount}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="addbook"
        listeners={authOnly}
        options={{
          title: t('tabs.addBook'),
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'book' : 'book-outline'}
              color={color}
              size={24}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="search"
        options={{
          title: t('tabs.search'),
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'search' : 'search-outline'}
              color={color}
              size={24}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        listeners={authOnly}
        options={{
          title: t('tabs.profile'),
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'person-sharp' : 'person-outline'}
              color={color}
              size={24}
            />
          ),
        }}
      />
    </Tabs>
  );
}
