// lib/i18n.js
// UI translations (locals/<lang>/translation.json). GlobalProvider switches the language
// to the one chosen during onboarding; before that we follow the device language.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locals/en/translation.json';
import fr from '../locals/fr/translation.json';
import ru from '../locals/ru/translation.json';

export const LANGUAGES = [
  { code: 'fr', label: 'Français 🇫🇷' },
  { code: 'ru', label: 'Русский 🇷🇺' },
  { code: 'en', label: 'English 🇬🇧' },
];

const isSupported = (code) => LANGUAGES.some((l) => l.code === code);

function deviceLanguage() {
  const code = Intl.DateTimeFormat().resolvedOptions().locale?.split('-')[0];
  return isSupported(code) ? code : 'en';
}

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    fr: { translation: fr },
    ru: { translation: ru },
  },
  lng: deviceLanguage(),
  fallbackLng: 'fr',
  interpolation: { escapeValue: false }, // React Native renders plain text, not HTML
});

/** Switch the UI language; null (nothing chosen yet) goes back to the device language. */
export function applyLanguage(code) {
  const next = isSupported(code) ? code : deviceLanguage();
  if (i18n.language !== next) i18n.changeLanguage(next);
}

export default i18n;
