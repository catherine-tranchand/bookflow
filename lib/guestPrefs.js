// lib/guestPrefs.js
// Language and city chosen during onboarding, stored on the device.
// Guests have no Supabase session, so these are the only source of truth for them.
import AsyncStorage from '@react-native-async-storage/async-storage';

const LANGUAGE_KEY = 'bookflow_language';
const CITY_KEY = 'bookflow_city';

export async function getGuestPrefs() {
  try {
    const [[, language], [, city]] = await AsyncStorage.multiGet([LANGUAGE_KEY, CITY_KEY]);
    return { language: language || null, city: city || null };
  } catch (err) {
    console.warn('[guestPrefs] read failed:', err?.message);
    return { language: null, city: null };
  }
}

export async function saveGuestLanguage(language) {
  if (language) await AsyncStorage.setItem(LANGUAGE_KEY, language);
  else await AsyncStorage.removeItem(LANGUAGE_KEY);
}

export async function saveGuestCity(city) {
  if (city) await AsyncStorage.setItem(CITY_KEY, city);
  else await AsyncStorage.removeItem(CITY_KEY);
}
