// app/(tabs)/search.jsx — search every city by title or author
import { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, FlatList, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useGlobalContext } from '../../context/GlobalProvider';
import { searchBooks } from '../../lib/supabase';
import BookCard from '../../components/BookCard';

const MIN_LENGTH = 2;

export default function Search() {
  const { t } = useTranslation();
  const { user } = useGlobalContext();
  const [text, setText] = useState('');
  const [books, setBooks] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | loading | done | error

  const query = text.trim();

  // Search shortly after typing stops; `active` drops answers to outdated queries
  useEffect(() => {
    setBooks([]);
    if (query.length < MIN_LENGTH) { setStatus('idle'); return; }

    let active = true;
    setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const found = await searchBooks(query);
        if (active) { setBooks(found); setStatus('done'); }
      } catch (e) {
        console.log('searchBooks error', e.message);
        if (active) setStatus('error');
      }
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  const renderItem = useCallback(
    ({ item }) => <BookCard book={item} isMine={!!user?.id && item.creator_id === user.id} />,
    [user?.id]
  );

  const message = {
    idle: t('search.hint'),
    done: t('home.emptySearch', { query }),
    error: t('search.error'),
  }[status];

  return (
    <SafeAreaView className="bg-primary h-full" edges={['top']}>
      <View className="px-4 pt-2 pb-3">
        <Text className="text-white text-2xl font-pbold mb-3">{t('tabs.search')}</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t('home.searchPlaceholder')}
          placeholderTextColor="rgba(205,205,224,0.4)"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          keyboardAppearance="dark"
          className="rounded-xl px-4 py-3 text-white font-pmedium text-sm"
          style={{ backgroundColor: '#232533' }}
        />
      </View>

      {status === 'loading' ? (
        <ActivityIndicator className="mt-10" size="large" color="#FF9C01" />
      ) : (
        <FlatList
          data={books}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
          ListEmptyComponent={
            <Text className="text-gray-100 font-pregular text-sm text-center mt-16 px-6">{message}</Text>
          }
        />
      )}
    </SafeAreaView>
  );
}
