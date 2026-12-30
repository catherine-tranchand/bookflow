// Language and city saved on the device. Logging out clears them with null.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getGuestPrefs, saveGuestCity, saveGuestLanguage } from '../../lib/guestPrefs';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

test('saved choices are read back, and null clears them', async () => {
  await saveGuestLanguage('ru');
  await saveGuestCity('Paris');
  expect(await getGuestPrefs()).toEqual({ language: 'ru', city: 'Paris' });

  await saveGuestLanguage(null);
  await saveGuestCity(null);
  expect(await getGuestPrefs()).toEqual({ language: null, city: null });
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});
