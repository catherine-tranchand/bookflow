import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, Image, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, useFocusEffect, Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import {
  getBookById, updateBook, deleteBook,
} from '../../lib/supabase';
import { isBookInWishlist, setBookInWishlist, normalizeBook } from '../../lib/wishlist';
import { getOrCreateConversation } from '../../lib/chat'; // ✨ AJOUT
import { getActiveReservation, requestReservation } from '../../lib/reservations';
import ReservationPanel from '../../components/ReservationPanel';
import { useGlobalContext } from '../../context/GlobalProvider';
import { useRequireAuth, authHref } from '../../hooks/useRequireAuth';
import FormField from '../../components/FormField';
import CustomButton from '../../components/CustomButton';
import {
  GENRE_OPTIONS, STATE_OPTIONS, OFFER_OPTIONS, DELIVERY_OPTIONS,
} from '../../constants/bookOptions';

const cleanPrice = (text) => text.replace(/[^0-9.,]/g, '').replace(',', '.');

// ─── Date relative ────────────────────────────────────────────────────────────
const relativeDate = (t, dateStr) => {
  if (!dateStr) return '';
  const diffMs = Date.now() - new Date(dateStr);
  const minutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(diffMs / 3600000);
  const days = Math.floor(diffMs / 86400000);

  if (minutes < 1) return t('time.now');
  if (minutes < 60) return t('time.minutes', { n: minutes });
  if (hours < 24) return t('time.hours', { n: hours });
  if (days === 1) return t('time.yesterday');
  if (days < 7) return t('time.days', { n: days });
  if (days < 30) return t('time.weeks', { n: Math.floor(days / 7) });
  if (days < 365) return t('time.months', { n: Math.floor(days / 30) });
  return t('time.years', { n: Math.floor(days / 365) });
};

// ─── ToggleGroup ──────────────────────────────────────────────────────────────
const ToggleGroup = ({ label, options, selected, onSelect }) => {
  const { t } = useTranslation();
  return (
  <View className="mt-6">
    <Text className="text-base text-gray-200 font-pmedium mb-3">{label}</Text>
    <View className="flex-row flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = selected === option.value;
        return (
          <TouchableOpacity
            key={option.value}
            onPress={() => onSelect(option.value === selected ? '' : option.value)}
            className={`px-4 py-2 rounded-xl border ${
              isSelected
                ? 'bg-secondary-100 border-secondary-100'
                : 'bg-black-200 border-gray-100'
            }`}
          >
            <Text className={`text-sm font-pmedium ${isSelected ? 'text-primary' : 'text-white'}`}>
              {t(option.labelKey)}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
  );
};

// ─── Badge ───────────────────────────────────────────────────────────────────
const Badge = ({ label, accent = 'secondary' }) => {
  const styles = {
    secondary: {
      backgroundColor: 'rgba(255,156,1,0.15)',
      borderColor: 'rgba(255,156,1,0.35)',
      color: '#FF9C01',
    },
    soft: {
      backgroundColor: 'rgba(255,156,1,0.08)',
      borderColor: 'rgba(255,156,1,0.20)',
      color: '#FF9C01',
    },
    neutral: {
      backgroundColor: 'rgba(255,255,255,0.07)',
      borderColor: 'rgba(255,255,255,0.10)',
      color: '#CDCDE0',
    },
  };
  const s = styles[accent] ?? styles.secondary;
  return (
    <View
      className="rounded-full px-3 py-1"
      style={{ backgroundColor: s.backgroundColor, borderWidth: 1, borderColor: s.borderColor }}
    >
      <Text className="font-pmedium" style={{ color: s.color, fontSize: 12 }}>
        {label}
      </Text>
    </View>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
// Screen
// ═════════════════════════════════════════════════════════════════════════════
export default function BookDetail() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { t } = useTranslation();
  const { user, isLoggedIn, isLoading: authLoading } = useGlobalContext();
  const requireAuth = useRequireAuth();

  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [inWishlist, setInWishlist] = useState(false);
  const [wishLoading, setWishLoading] = useState(false);
  const [contactLoading, setContactLoading] = useState(false); // ✨ AJOUT
  const [reservation, setReservation] = useState(null);
  const [reserving, setReserving] = useState(false);

  const [form, setForm] = useState(null);
  const [editImage, setEditImage] = useState(null);

  const fetchBook = useCallback(async () => {
    try {
      const data = await getBookById(id);
      setBook(data);
      // Reservations are only visible to the two people involved
      if (isLoggedIn) {
        setReservation(await getActiveReservation(id).catch(() => null));
      } else {
        setReservation(null);
      }
    } catch (err) {
      console.error('getBookById error:', err);
      Alert.alert(t('common.error'), t('book.loadError'));
    } finally {
      setLoading(false);
    }
  }, [id, isLoggedIn]);

  useEffect(() => {
    if (!user?.id) { setInWishlist(false); return; }
    let active = true;
    isBookInWishlist(user.id, id)
      .then((found) => { if (active) setInWishlist(found); })
      .catch((e) => console.log('isBookInWishlist error', e.message));
    return () => { active = false; };
  }, [user?.id, id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchBook();
    }, [fetchBook])
  );

  const isOwner = book && user && book.creator_id === user.id;
  const isVente = form?.offerType === 'vente';
  const isBookVente = book?.offer_type === 'vente';

  const handleToggleWishlist = async () => {
    if (!requireAuth() || !user?.id || wishLoading) return;
    try {
      setWishLoading(true);
      await setBookInWishlist(user.id, book, !inWishlist);
      setInWishlist(!inWishlist);
    } catch (err) {
      Alert.alert(t('common.error'), err.message);
    } finally {
      setWishLoading(false);
    }
  };

  const handleReserve = () => {
    if (!requireAuth() || !user?.id || reserving) return;
    Alert.alert(
      t('book.reserveTitle'),
      t('book.reserveBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('book.reserve'),
          onPress: async () => {
            setReserving(true);
            try {
              await requestReservation(book, user.id);
              await fetchBook();
            } catch (e) {
              Alert.alert(t('common.error'), e.message);
            } finally {
              setReserving(false);
            }
          },
        },
      ]
    );
  };

  // ✨ AJOUT : handler du bouton Contacter
  const handleContact = async () => {
    if (!requireAuth() || !user?.id) return;
    if (user.id === book.creator_id) {
      Alert.alert(t('book.oops'), t('book.ownBook'));
      return;
    }
    if (contactLoading) return;

    try {
      setContactLoading(true);
      const conversation = await getOrCreateConversation(
        book.id,
        user.id,
        book.creator_id
      );
      router.push(`/chat/${conversation.id}`);
    } catch (err) {
      console.error('[book/contact] Erreur:', err);
      Alert.alert(t('common.error'), t('book.openChatError'));
    } finally {
      setContactLoading(false);
    }
  };

  const enterEditMode = () => {
    setForm({
      title: book.title ?? '',
      author: book.author ?? '',
      description: book.description ?? '',
      genre: book.genre ?? '',
      state: book.state ?? '',
      offerType: book.offer_type ?? '',
      delivery: book.delivery ?? '',
      price: book.price != null ? String(book.price) : '',
    });
    setEditImage(null);
    setEditMode(true);
  };

  const cancelEdit = () => {
    setEditMode(false);
    setForm(null);
    setEditImage(null);
  };

  const handleOfferChange = (val) => {
    setForm((prev) => {
      const next = { ...prev, offerType: val };
      if (val === 'don' || val === 'echange') {
        next.delivery = 'mains_propres';
        next.price = '';
      } else if (val === 'vente') {
        if (prev.delivery !== 'mains_propres' && prev.delivery !== 'poste') {
          next.delivery = '';
        }
      } else {
        next.delivery = '';
        next.price = '';
      }
      return next;
    });
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 1,
      aspect: [3, 4],
    });
    if (!result.canceled) setEditImage(result.assets[0].uri);
  };

  const handleSave = async () => {
    if (!form.title || !form.author || !form.genre || !form.state || !form.offerType) {
      return Alert.alert(t('common.error'), t('form.required'));
    }

    let finalPrice = null;
    let finalDelivery = form.delivery;

    if (form.offerType === 'vente') {
      if (!form.delivery) {
        return Alert.alert(t('common.error'), t('form.chooseDelivery'));
      }
      if (!form.price) {
        return Alert.alert(t('common.error'), t('form.enterPrice'));
      }
      const parsed = parseFloat(form.price);
      if (isNaN(parsed) || parsed <= 0) {
        return Alert.alert(t('common.error'), t('form.pricePositive'));
      }
      finalPrice = parsed;
    } else {
      finalDelivery = 'mains_propres';
    }

    try {
      setSaving(true);
      const renamed = form.title !== book.title || form.author !== book.author;
      await updateBook(id, {
        title: form.title,
        author: form.author,
        description: form.description,
        genre: form.genre,
        state: form.state,
        offer_type: form.offerType,
        delivery: finalDelivery,
        price: finalPrice,
        ...(renamed && { canonical: null }), // was computed from the old title
      }, user.id);
      if (renamed) normalizeBook(id, form.title, form.author);
      await fetchBook();
      setEditMode(false);
      setForm(null);
      Alert.alert(t('book.success'), t('book.updated'));
    } catch (err) {
      Alert.alert(t('common.error'), err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      t('book.deleteTitle'),
      t('book.deleteBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('book.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              setDeleting(true);
              await deleteBook(id, user.id);
              router.replace('/home');
            } catch (err) {
              Alert.alert(t('common.error'), err.message);
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  // Book details are for members only (covers direct links too)
  if (!authLoading && !isLoggedIn) {
    return <Redirect href={authHref(`/book/${id}`)} />;
  }

  if (loading) {
    return (
      <SafeAreaView className="bg-primary h-full items-center justify-center">
        <ActivityIndicator size="large" color="#FF9C01" />
      </SafeAreaView>
    );
  }

  if (!book) {
    return (
      <SafeAreaView className="bg-primary h-full items-center justify-center px-6">
        <Text className="text-5xl mb-4">📚</Text>
        <Text className="text-gray-100 text-center font-pmedium">{t('book.notFound')}</Text>
        <CustomButton title={t('common.back')} handlePress={() => router.back()} containerStyles="mt-6" />
      </SafeAreaView>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // EDIT MODE
  // ═══════════════════════════════════════════════════════════════════════════
  if (editMode && form) {
    return (
      <SafeAreaView className="bg-primary h-full">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 100 }}>
          <View className="flex-row items-center justify-between mb-6">
            <TouchableOpacity onPress={cancelEdit}>
              <Text className="text-gray-100 font-pmedium">{t('common.cancel')}</Text>
            </TouchableOpacity>
            <Text className="text-white text-lg font-pbold">{t('book.edit')}</Text>
            <View style={{ width: 60 }} />
          </View>

          {(editImage || book.image) && (
            <Image
              source={{ uri: editImage || book.image }}
              className="w-full h-64 rounded-xl mb-4"
              resizeMode="cover"
            />
          )}

          <CustomButton
            title={t('book.changeImage')}
            handlePress={() => Alert.alert(t('book.info'), t('book.changeImageBody'))}
            containerStyles="mb-4 opacity-50"
          />

          <FormField
            title={t('form.title')}
            value={form.title}
            onChangeText={(text) => setForm({ ...form, title: text })}
          />

          <FormField
            title={t('form.author')}
            value={form.author}
            onChangeText={(text) => setForm({ ...form, author: text })}
            otherStyles="mt-6"
          />

          <ToggleGroup
            label={t('form.genre')}
            options={GENRE_OPTIONS}
            selected={form.genre}
            onSelect={(val) => setForm({ ...form, genre: val })}
          />

          <ToggleGroup
            label={t('form.state')}
            options={STATE_OPTIONS}
            selected={form.state}
            onSelect={(val) => setForm({ ...form, state: val })}
          />

          <ToggleGroup
            label={t('form.offer')}
            options={OFFER_OPTIONS}
            selected={form.offerType}
            onSelect={handleOfferChange}
          />

          {form.offerType && !isVente && (
            <View className="mt-6">
              <Text className="text-base text-gray-200 font-pmedium mb-3">{t('form.delivery')}</Text>
              <View
                className="px-4 py-3 rounded-xl"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.04)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.08)',
                }}
              >
                <Text className="text-gray-100 font-pmedium text-sm">
                  {t('form.handOnly')}
                </Text>
              </View>
            </View>
          )}

          {isVente && (
            <ToggleGroup
              label={t('form.deliveryRequired')}
              options={DELIVERY_OPTIONS}
              selected={form.delivery}
              onSelect={(val) => setForm({ ...form, delivery: val })}
            />
          )}

          {isVente && (
            <View className="mt-6">
              <Text className="text-base text-gray-200 font-pmedium mb-3">{t('form.price')}</Text>
              <View
                className="flex-row items-center px-4 rounded-xl"
                style={{
                  backgroundColor: '#232533',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.12)',
                  height: 56,
                }}
              >
                <TextInput
                  value={form.price}
                  onChangeText={(text) => setForm({ ...form, price: cleanPrice(text) })}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="rgba(205,205,224,0.4)"
                  className="flex-1 text-white font-pmedium"
                  style={{ fontSize: 16 }}
                />
                <Text className="text-secondary-100 font-pbold text-lg ml-2">€</Text>
              </View>
            </View>
          )}

          <FormField
            title={t('form.description')}
            value={form.description}
            onChangeText={(text) => setForm({ ...form, description: text })}
            otherStyles="mt-6"
            placeholder={t('form.descriptionPlaceholder')}
            multiline
            numberOfLines={4}
          />

          <CustomButton
            title={t(saving ? 'book.saving' : 'book.save')}
            handlePress={handleSave}
            isLoading={saving}
            containerStyles="mt-8"
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW MODE — redesign Vinted/Leboncoin
  // ═══════════════════════════════════════════════════════════════════════════
  const creatorName = book.creator?.username ?? '…';
  const city = book.city ?? book.creator?.city ?? '';
  const createdRelative = relativeDate(t, book.created_at);
  const creatorRole = t(`role.${book.offer_type || 'echange'}`);

  return (
    <SafeAreaView className="bg-primary h-full">
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>

        {/* Top bar : back + owner actions */}
        <View className="flex-row items-center justify-between px-4 py-3">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-10 h-10 rounded-full items-center justify-center"
            style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}
          >
            <Text className="text-white text-lg">←</Text>
          </TouchableOpacity>

          {isOwner && (
            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={enterEditMode}
                className="w-10 h-10 rounded-full items-center justify-center"
                style={{ backgroundColor: 'rgba(255,156,1,0.2)' }}
              >
                <Text style={{ fontSize: 16 }}>✏️</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleDelete}
                disabled={deleting}
                className="w-10 h-10 rounded-full items-center justify-center"
                style={{ backgroundColor: 'rgba(239,68,68,0.2)' }}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#ef4444" />
                ) : (
                  <Text style={{ fontSize: 16 }}>🗑️</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Cover + heart en bas-droite sur l'image */}
        <View className="items-center px-6 mt-2">
          <View style={{ width: 220, height: 300, position: 'relative' }}>
            <View
              className="rounded-2xl overflow-hidden"
              style={{
                width: '100%',
                height: '100%',
                backgroundColor: '#1E1E2D',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.06)',
              }}
            >
              {book.image ? (
                <Image source={{ uri: book.image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : (
                <View className="flex-1 items-center justify-center">
                  <Text style={{ fontSize: 64 }}>📖</Text>
                </View>
              )}
            </View>

            {!isOwner && (
              <TouchableOpacity
                onPress={handleToggleWishlist}
                disabled={wishLoading}
                activeOpacity={0.8}
                style={{
                  position: 'absolute',
                  bottom: 10,
                  right: 10,
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: 'rgba(0,0,0,0.55)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.15)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {wishLoading ? (
                  <ActivityIndicator size="small" color="#FF9C01" />
                ) : (
                  <Text style={{ fontSize: 22 }}>{inWishlist ? '❤️' : '🤍'}</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Infos principales */}
        <View className="px-5 mt-6">
          <Text className="text-white text-2xl font-pbold" numberOfLines={3}>
            {book.title}
          </Text>
          <Text className="text-secondary-100 text-base font-pmedium mt-1">
            {book.author}
          </Text>

          {isBookVente && book.price != null && (
            <Text className="text-secondary-100 font-pbold mt-3" style={{ fontSize: 26 }}>
              {book.price} €
            </Text>
          )}

          <View className="flex-row items-center flex-wrap mt-3" style={{ gap: 8 }}>
            {createdRelative ? (
              <Text className="text-white font-plight text-xs" style={{ opacity: 0.7 }}>
                {t('book.added', { when: createdRelative })}
              </Text>
            ) : null}
            {createdRelative && city ? (
              <Text className="text-gray-100" style={{ opacity: 0.3, fontSize: 10 }}>●</Text>
            ) : null}
            {city ? (
              <Text className="text-gray-100 font-plight text-xs" style={{ opacity: 0.7 }}>
                📍 {city}
              </Text>
            ) : null}
          </View>

          <View className="flex-row flex-wrap gap-2 mt-4">
            {book.offer_type && (
              <Badge label={t(`offer.${book.offer_type}`)} accent="secondary" />
            )}
            {book.delivery && (
              <Badge label={t(`delivery.${book.delivery}`)} accent="soft" />
            )}
            {book.state && (
              <Badge label={t(`state.${book.state}`)} accent="neutral" />
            )}
          </View>

          <View
            className="mt-6 pt-5"
            style={{ borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.06)' }}
          >
            <Text
              className="font-pmedium mb-3"
              style={{ fontSize: 10, color: 'rgba(205,205,224,0.5)', letterSpacing: 0.5, textTransform: 'uppercase' }}
            >
              {creatorRole}
            </Text>
            <View className="flex-row items-center" style={{ gap: 12 }}>
              <View
                className="w-11 h-11 rounded-full items-center justify-center"
                style={{ backgroundColor: 'rgba(255,156,1,0.25)' }}
              >
                <Text className="text-secondary-100 font-pbold" style={{ fontSize: 15 }}>
                  {creatorName.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View>
                <Text className="text-white font-pmedium text-sm">{creatorName}</Text>
                {book.creator?.city && (
                  <Text className="text-white font-plight text-xs" style={{ opacity: 0.5 }}>
                    📍 {book.creator.city}
                  </Text>
                )}
              </View>
            </View>
          </View>

          {book.genre && (
            <View
              className="mt-6 pt-5"
              style={{ borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.06)' }}
            >
              <Text
                className="font-pmedium mb-2"
                style={{ fontSize: 10, color: 'rgba(205,205,224,0.5)', letterSpacing: 0.5, textTransform: 'uppercase' }}
              >
                {t('book.genre')}
              </Text>
              <Text className="text-white font-pmedium text-sm">
                {t(`genre.${book.genre}`, { defaultValue: book.genre })}
              </Text>
            </View>
          )}

          {book.description ? (
            <View
              className="mt-6 pt-5"
              style={{ borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.06)' }}
            >
              <Text
                className="font-pmedium mb-2"
                style={{ fontSize: 10, color: 'rgba(205,205,224,0.5)', letterSpacing: 0.5, textTransform: 'uppercase' }}
              >
                {t('form.description')}
              </Text>
              <Text className="text-white font-plight text-sm" style={{ lineHeight: 22 }}>
                {book.description}
              </Text>
            </View>
          ) : null}
        </View>

        <ReservationPanel book={book} reservation={reservation} userId={user?.id} onChange={fetchBook} />

        {/* ✨ MODIFIÉ : Boutons d'action (non-owner) */}
        {!isOwner && (
          <View className="px-5 mt-8 flex-row" style={{ gap: 10 }}>
            <TouchableOpacity
              onPress={handleContact}
              disabled={contactLoading}
              activeOpacity={0.7}
              className="flex-1 rounded-xl py-4 items-center"
              style={{
                backgroundColor: 'rgba(255,156,1,0.15)',
                borderWidth: 1,
                borderColor: 'rgba(255,156,1,0.35)',
                opacity: contactLoading ? 0.6 : 1,
              }}
            >
              {contactLoading ? (
                <ActivityIndicator size="small" color="#FF9C01" />
              ) : (
                <Text className="text-secondary-100 font-pbold text-sm">
                  {t('book.contact')}
                </Text>
              )}
            </TouchableOpacity>

            {(!book.status || book.status === 'available') && !reservation && (
              <TouchableOpacity
                onPress={handleReserve}
                disabled={reserving}
                activeOpacity={0.85}
                className="flex-1 rounded-xl py-4 items-center"
                style={{ backgroundColor: '#FF9C01', opacity: reserving ? 0.6 : 1 }}
              >
                {reserving ? (
                  <ActivityIndicator size="small" color="#161622" />
                ) : (
                  <Text className="text-primary font-pbold text-sm">{t('book.reserve')}</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}