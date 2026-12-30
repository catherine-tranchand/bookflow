import React, { useState, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';

const GOOGLE_BOOKS_KEY = process.env.EXPO_PUBLIC_GOOGLE_BOOKS_API_KEY;
const hasCyrillic = (text) => /[а-яё]/i.test(text);

async function searchGoogleBooks(query, searchType) {
  const field = searchType === 'author' ? 'inauthor' : 'intitle';
  const params = new URLSearchParams({
    q: `${field}:${query}`,
    printType: 'books',
    maxResults: '8',
    fields: 'items(volumeInfo(title,authors,publishedDate))',
  });
  if (hasCyrillic(query)) params.set('langRestrict', 'ru');
  if (GOOGLE_BOOKS_KEY) params.set('key', GOOGLE_BOOKS_KEY);

  const response = await fetch(`https://www.googleapis.com/books/v1/volumes?${params}`);
  if (!response.ok) return [];
  const data = await response.json();

  const seen = new Set();
  return (data.items || [])
    .map(({ volumeInfo: v }) => ({
      title: v.title,
      author: v.authors?.[0] || '',
      year: v.publishedDate?.slice(0, 4) || '',
    }))
    .filter((b) => {
      const key = `${b.title}|${b.author}`.toLowerCase();
      if (!b.title || !b.author || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}

async function searchOpenLibrary(query, searchType) {
  const field = searchType === 'author' ? 'author' : 'title';
  const response = await fetch(
    `https://openlibrary.org/search.json?${field}=${encodeURIComponent(query)}&limit=6&fields=title,author_name,first_publish_year`
  );
  if (!response.ok) return [];
  const data = await response.json();
  return (data.docs || [])
    .filter((b) => b.title && b.author_name)
    .map((b) => ({ title: b.title, author: b.author_name?.[0] || '', year: b.first_publish_year || '' }));
}

export default function AutocompleteField({ title, value, onChangeText, onSelectBook, otherStyles, placeholder, onSubmitEditing, editable = true, searchType = 'title' }) {
  const { t } = useTranslation();
  const [suggestions, setSuggestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const timer = useRef(null);

  const searchBooks = async (query) => {
    if (!query || query.length < 2) { setSuggestions([]); setShowSuggestions(false); return; }
    setIsLoading(true);
    try {
      // Google Books first (much better for Russian titles), Open Library as fallback
      let results = await searchGoogleBooks(query, searchType);
      if (results.length === 0) results = await searchOpenLibrary(query, searchType);
      setSuggestions(results);
      setShowSuggestions(results.length > 0);
    } catch (error) {
      console.log('Autocomplete error:', error.message);
      setSuggestions([]);
    } finally { setIsLoading(false); }
  };

  const handleChange = (text) => {
    onChangeText(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => searchBooks(text), 400);
  };

  const handleSelect = (book) => {
    onSelectBook(book);
    setSuggestions([]);
    setShowSuggestions(false);
  };

  return (
    <View className={`${otherStyles}`}>
      {title ? <Text className="text-base text-gray-200 font-pmedium mb-2">{title}</Text> : null}
      <View className="border-2 border-black-200 w-full h-16 px-4 bg-black-200 rounded-2xl flex-row items-center">
        <TextInput
          className="flex-1 text-white font-psemibold text-base"
          value={value}
          placeholder={placeholder}
          placeholderTextColor="#7b7b8b"
          onChangeText={handleChange}
          onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
          onSubmitEditing={onSubmitEditing}
          returnKeyType={onSubmitEditing ? 'done' : undefined}
          editable={editable}
          keyboardAppearance="dark"
        />
        {isLoading && <ActivityIndicator size="small" color="#FF9C01" />}
      </View>
      {showSuggestions && (
        <View className="bg-black-200 rounded-2xl border border-gray-100 mt-1 overflow-hidden">
          <FlatList
            data={suggestions}
            keyExtractor={(item, index) => `${item.title}-${index}`}
            scrollEnabled={false}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                onPress={() => handleSelect(item)}
                className={`px-4 py-3 ${index < suggestions.length - 1 ? 'border-b border-black-100' : ''}`}
              >
                <Text className="text-white font-pmedium text-sm" numberOfLines={1}>{item.title}</Text>
                <Text className="text-secondary-100 font-pregular text-xs mt-0.5">
                  {item.author}{item.year ? ` · ${item.year}` : ''}
                </Text>
              </TouchableOpacity>
            )}
          />
          <TouchableOpacity onPress={() => setShowSuggestions(false)} className="px-4 py-2 border-t border-black-100 items-center">
            <Text className="text-gray-100 font-pregular text-xs">{t('common.close')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}