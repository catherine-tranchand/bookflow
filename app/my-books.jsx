// app/my-books.jsx — full list of the current user's books, with their status
import React, { useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useGlobalContext } from '../context/GlobalProvider';
import { getUserBooks } from '../lib/supabase';
import BookCard from '../components/BookCard';

const FILTERS = [
  { value: 'all', labelKey: 'myBooks.all' },
  { value: 'available', labelKey: 'myBooks.available' },
  { value: 'reserved', labelKey: 'myBooks.reserved' },
  { value: 'done', labelKey: 'myBooks.done' },
];

const matchesFilter = (book, filter) => {
  const status = book.status ?? 'available';
  if (filter === 'all') return true;
  if (filter === 'done') return status === 'given' || status === 'sold';
  return status === filter;
};

export default function MyBooks() {
  const router = useRouter();
  const { t } = useTranslation();
  const { user } = useGlobalContext();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useFocusEffect(
    useCallback(() => {
      if (!user?.id) return;
      let active = true;
      setLoading(true);
      getUserBooks(user.id)
        .then((data) => { if (active) setBooks(data ?? []); })
        .catch((e) => console.log('getUserBooks error', e.message))
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }, [user?.id])
  );

  const visible = books.filter((b) => matchesFilter(b, filter));

  return (
    <SafeAreaView className="bg-primary h-full">
      <View className="flex-row items-center px-4 py-3">
        <TouchableOpacity
          onPress={() => router.back()}
          className="w-10 h-10 rounded-full items-center justify-center"
          style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}
        >
          <Text className="text-white text-lg">←</Text>
        </TouchableOpacity>
        <Text className="text-white font-psemibold text-xl ml-3 flex-1">{t('myBooks.title')}</Text>
        <Text className="text-gray-100 font-pregular text-sm">{books.length}</Text>
      </View>

      <View className="flex-row px-4 mb-3" style={{ gap: 8 }}>
        {FILTERS.map((f) => {
          const active = filter === f.value;
          return (
            <TouchableOpacity
              key={f.value}
              onPress={() => setFilter(f.value)}
              className="rounded-full px-3 py-1.5"
              style={{
                backgroundColor: active ? '#FF9C01' : 'rgba(255,255,255,0.06)',
              }}
            >
              <Text className={`${active ? 'text-primary' : 'text-gray-100'} font-pmedium text-xs`}>
                {t(f.labelKey)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <ActivityIndicator className="mt-10" color="#FF9C01" />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
          renderItem={({ item }) => <BookCard book={item} />}
          ListEmptyComponent={
            <View className="items-center mt-16">
              <Text className="text-4xl mb-2">📭</Text>
              <Text className="text-gray-100 font-pregular">{t('myBooks.empty')}</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}
