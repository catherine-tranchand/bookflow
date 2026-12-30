import { useState, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Alert, Image, ActivityIndicator, Keyboard } from 'react-native';
import AutocompleteField from '../../components/AutocompleteField';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useGlobalContext } from '../../context/GlobalProvider';
import { router } from 'expo-router';
import { signOut, updateUser } from '../../lib/supabase';
import * as ImagePicker from 'expo-image-picker';
import { getUserBooks } from '../../lib/supabase';
import {
  getWishlistItems,
  addWishlistEntries,
  removeWishlistItem,
} from '../../lib/wishlist';
import { LANGUAGES } from '../../lib/i18n';
import { GENRE_OPTIONS } from '../../constants/bookOptions';

// ─── Composant principal ───────────────────────────────────────────────────────

export default function Profile() {
  const { t } = useTranslation();
  const { user, setUser, setIsLoggedIn, language, setLanguage, setCity } = useGlobalContext();

  // genres est un array text[] dans Supabase
  const userGenres = user?.genres ?? [];

  const [isEditing, setIsEditing] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState(null); // null = unchanged
  const [bio, setBio] = useState(user?.bio || '');
  const [wishlistItems, setWishlistItems] = useState([]);
  const [wishlistInput, setWishlistInput] = useState('');
  const [addingWishlist, setAddingWishlist] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState(userGenres);
  const [myBooks, setMyBooks] = useState([]); 

  // Reload on every visit: the Profile tab stays mounted, so a book added
  // from Add Book would otherwise not show up until the app restarts.
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) { setMyBooks([]); return; }
      let active = true;
      getUserBooks(user.id)
        .then((books) => { if (active) setMyBooks(books ?? []); })
        .catch((e) => {
          console.log('getUserBooks error', e.message);
          Alert.alert(t('common.error'), t('profile.booksError', { message: e.message }));
        });
      return () => { active = false; };
    }, [user?.id])
  );

  // Also on every visit: hearting a book on its page adds it to this list
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) { setWishlistItems([]); return; }
      let active = true;
      getWishlistItems(user.id)
        .then((items) => { if (active) setWishlistItems(items); })
        .catch((e) => console.log('getWishlistItems error', e.message));
      return () => { active = false; };
    }, [user?.id])
  );

  // avatar picker

  const [avatarUri, setAvatarUri] = useState(null);

  const pickAvatar = async () => {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  if (!result.canceled) setAvatarUri(result.assets[0].uri);
};

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const toggleGenre = (id) => {
    setSelectedGenres((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
    );
  };

  const handleAddWishlist = async (text = wishlistInput) => {
    const clean = text.trim();
    if (!clean || addingWishlist) return;

    setAddingWishlist(true);
    try {
      const added = await addWishlistEntries(user.id, clean);
      setWishlistItems((prev) => [...added, ...prev]);
      setWishlistInput('');
      Keyboard.dismiss();
    } catch (error) {
      console.log('handleAddWishlist error:', error.message);
      Alert.alert(t('common.error'), t('profile.wishError'));
    } finally {
      setAddingWishlist(false);
    }
  };

  const handleRemoveWishlist = async (id) => {
    const backup = wishlistItems;
    setWishlistItems((prev) => prev.filter((w) => w.id !== id));
    try {
      await removeWishlistItem(id);
    } catch (error) {
      console.log('handleRemoveWishlist error:', error.message);
      setWishlistItems(backup);
    }
  };

  const handleSave = async () => {
    try {
      const updated = await updateUser(user.id, {
        bio,
        genres: selectedGenres,
        ...(selectedLanguage && { language: selectedLanguage }),
      }, avatarUri);
      setUser({ ...user, ...updated });
      if (selectedLanguage) await setLanguage(selectedLanguage);
      setSelectedLanguage(null);
      setIsEditing(false);
      Alert.alert(t('profile.updated'));
    } catch (error) {
      console.log('handleSave error:', error.message, error);
      Alert.alert(t('common.error'), error.message);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      setUser(null);
      setIsLoggedIn(false);
      // The first screen skips itself while a language and a city are saved
      await Promise.all([setLanguage(null), setCity(null)]);
      router.replace('/');
    } catch (error) {
      Alert.alert(t('common.error'), error.message);
    }
  };

  const currentLanguage = LANGUAGES.find((l) => l.code === (language ?? user?.language));

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView className="bg-primary h-full">
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }} keyboardShouldPersistTaps="handled">
        <View className="px-4 py-6">

          {/* ── Header : avatar + infos ── */}
<View className="items-center mb-6">
  
  {/* Avatar cliquable en mode édition */}
  <TouchableOpacity onPress={isEditing ? pickAvatar : null}>
    <View className="w-24 h-24 rounded-full bg-secondary-100 items-center justify-center mb-1">
      {(avatarUri || user?.avatar) ? (
        <Image
          source={{ uri: avatarUri || user.avatar }}
          className="w-24 h-24 rounded-full"
          resizeMode="cover"
        />
      ) : (
        <Text className="text-4xl font-pbold text-primary">
          {user?.username?.charAt(0).toUpperCase() || '?'}
        </Text>
      )}
    </View>
    {isEditing && (
      <Text className="text-secondary-100 text-xs font-pmedium text-center mt-1 mb-2">
        {t('profile.changePhoto')}
      </Text>
    )}
  </TouchableOpacity>

  <Text className="text-2xl font-pbold text-white">{user?.username}</Text>
  <Text className="text-sm text-gray-100 font-pregular mt-1">{user?.email}</Text>
            {/* Badges ville + langue */}
            <View className="flex-row gap-2 mt-3">
              {user?.city && (
                <View className="bg-black-200 px-3 py-1 rounded-full">
                  <Text className="text-secondary-100 font-pmedium text-sm">📍 {user.city}</Text>
                </View>
              )}
              {currentLanguage && (
                <View className="bg-black-200 px-3 py-1 rounded-full">
                  <Text className="text-secondary-100 font-pmedium text-sm">
                    {currentLanguage.label}
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* ── Langue (édition) ── */}
          {isEditing && (
            <View className="mb-6">
              <Text className="text-white font-psemibold text-lg mb-3">{t('profile.language')}</Text>
              <View className="flex-row flex-wrap gap-2">
                {LANGUAGES.map((l) => {
                  const isSelected = l.code === (selectedLanguage ?? currentLanguage?.code);
                  return (
                    <TouchableOpacity
                      key={l.code}
                      onPress={() => setSelectedLanguage(l.code)}
                      className={`px-4 py-2 rounded-xl border ${
                        isSelected
                          ? 'bg-secondary-100 border-secondary-100'
                          : 'bg-black-200 border-gray-100'
                      }`}
                    >
                      <Text className={`text-sm font-pmedium ${isSelected ? 'text-primary' : 'text-white'}`}>
                        {l.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* ── Genres préférés ── */}
          <View className="mb-6">
            <Text className="text-white font-psemibold text-lg mb-3">{t('profile.genres')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {GENRE_OPTIONS.map((genre) => {
                const isSelected = selectedGenres.includes(genre.value);
                const isUserGenre = userGenres.includes(genre.value);

                // En mode lecture, afficher seulement les genres de l'user
                if (!isEditing && !isUserGenre) return null;

                return (
                  <TouchableOpacity
                    key={genre.value}
                    onPress={() => isEditing && toggleGenre(genre.value)}
                    className={`px-4 py-2 rounded-xl border ${
                      isSelected
                        ? 'bg-secondary-100 border-secondary-100'
                        : 'bg-black-200 border-gray-100'
                    }`}
                  >
                    <Text className={`text-sm font-pmedium ${
                      isSelected ? 'text-primary' : 'text-white'
                    }`}>
                      {t(genre.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {!isEditing && userGenres.length === 0 && (
                <Text className="text-gray-100 font-pregular text-sm italic">
                  {t('profile.noGenres')}
                </Text>
              )}
            </View>
          </View>

          {/* ── Bio ── */}
          <View className="mb-6">
            <Text className="text-white font-psemibold text-lg mb-3">{t('profile.bio')}</Text>
            {isEditing ? (
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder={t('profile.bioPlaceholder')}
                placeholderTextColor="#CDCDE0"
                multiline
                numberOfLines={4}
                className="bg-black-200 text-white font-pregular p-4 rounded-xl border border-gray-100"
                style={{ textAlignVertical: 'top' }}
              />
            ) : (
              <Text className="text-white font-pregular text-sm">
                {bio || <Text className="italic">{t('profile.noBio')}</Text>}
              </Text>
            )}
          </View>

          {/* ── Wishlist ── */}
          <View className="mb-6">
            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-white font-psemibold text-lg">{t('profile.wishlist')}</Text>
              {!isEditing && (
                <TouchableOpacity onPress={() => setIsEditing(true)}>
                  <Text className="text-secondary-100 font-pmedium text-sm">{t('common.add')}</Text>
                </TouchableOpacity>
              )}
            </View>

            {isEditing && (
              <View className="flex-row items-start gap-2 mb-3">
                {/* Open Library suggestions: picking one adds the exact title */}
                <AutocompleteField
                  value={wishlistInput}
                  onChangeText={setWishlistInput}
                  onSelectBook={(book) => handleAddWishlist(book.title)}
                  onSubmitEditing={() => handleAddWishlist()}
                  editable={!addingWishlist}
                  placeholder={t('profile.wishPlaceholder')}
                  otherStyles="flex-1"
                />
                <TouchableOpacity
                  onPress={() => handleAddWishlist()}
                  disabled={addingWishlist || !wishlistInput.trim()}
                  className="bg-secondary-100 rounded-2xl px-5 h-16 items-center justify-center"
                  style={{ opacity: addingWishlist || !wishlistInput.trim() ? 0.4 : 1 }}
                >
                  {addingWishlist ? (
                    <ActivityIndicator size="small" color="#161622" />
                  ) : (
                    <Text className="text-primary font-pbold">+</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            <View className="flex-row flex-wrap gap-2">
              {wishlistItems.length === 0 ? (
                <Text className="text-gray-100 font-pregular text-sm italic">
                  {t('profile.emptyWishlist')}
                </Text>
              ) : (
                wishlistItems.map((item) => (
                  <View
                    key={item.id}
                    className="flex-row items-center bg-black-200 border border-secondary-100 rounded-xl px-3 py-2 gap-2"
                  >
                    <Text className="text-secondary-100 font-pmedium text-sm">
                      {item.title ?? item.raw_text}
                    </Text>
                    {isEditing && (
                      <TouchableOpacity onPress={() => handleRemoveWishlist(item.id)}>
                        <Text className="text-gray-100 text-xs">✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))
              )}
            </View>
          </View>

          {/* ── Mes livres ── */}
          <View className="mb-6">
            <View className="flex-row justify-between items-center mb-3">
              <TouchableOpacity onPress={() => router.push('/my-books')} className="flex-row items-center">
                <Text className="text-white font-psemibold text-lg">{t('profile.myBooks')}</Text>
                {myBooks.length > 0 && (
                  <Text className="text-gray-100 font-pregular text-sm ml-2">({myBooks.length}) ›</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/addbook')}>
                <Text className="text-secondary-100 font-pmedium text-sm">{t('common.add')}</Text>
              </TouchableOpacity>
            </View>

            {myBooks && myBooks.length > 0 ? (
              <View className="flex-row flex-wrap gap-3">
                {myBooks.slice(0, 4).map((book) => (
                  <TouchableOpacity
                    key={book.id}
                    onPress={() => router.push(`/book/${book.id}`)}
                    activeOpacity={0.8}
                    className="bg-black-200 rounded-2xl overflow-hidden"
                    style={{ width: '47%' }}
                  >
                    {book.image ? (
                      <Image source={{ uri: book.image }} className="w-full h-36" resizeMode="cover" />
                    ) : (
                      <View className="w-full h-36 bg-black-100 items-center justify-center">
                        <Text className="text-4xl">📚</Text>
                      </View>
                    )}
                    <View className="p-3">
                      <Text className="text-white font-pmedium text-sm" numberOfLines={2}>{book.title}</Text>
                      <Text className="text-secondary-100 font-pregular text-xs mt-1">{book.author}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
                {myBooks.length > 4 && (
                  <TouchableOpacity onPress={() => router.push('/my-books')} className="w-full items-center py-2">
                    <Text className="text-secondary-100 font-pmedium text-sm">{t('profile.seeAll', { n: myBooks.length })}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <View className="bg-black-200 rounded-2xl p-6 items-center">
                <Text className="text-4xl mb-2">📭</Text>
                <Text className="text-white font-pmedium text-center">
                  {t('profile.noBooks')}
                </Text>
                <TouchableOpacity
                  onPress={() => router.push('/addbook')}
                  className="bg-secondary-100 px-6 py-2 rounded-xl mt-4"
                >
                  <Text className="text-primary font-psemibold">{t('addBook.heading')}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* ── Bouton édition ── */}
          <TouchableOpacity
            onPress={() => isEditing ? handleSave() : setIsEditing(true)}
            className="bg-secondary-100 rounded-xl py-3 mt-4 items-center"
          >
            <Text className="text-primary font-psemibold text-base">
              {t(isEditing ? 'profile.save' : 'profile.edit')}
            </Text>
          </TouchableOpacity>

          {/* ── Déconnexion ── */}
          <TouchableOpacity
            onPress={handleLogout}
            className="bg-black-200 border border-red-500 rounded-xl py-3 items-center mt-3"
          >
            <Text className="text-red-500 font-psemibold text-base">{t('profile.logout')}</Text>
          </TouchableOpacity>

        </View>
      </ScrollView>
    </SafeAreaView>
  );
}