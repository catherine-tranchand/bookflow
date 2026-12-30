// The app keeps the Supabase session in expo-sqlite's localStorage, which needs a real device.
jest.mock('expo-sqlite/localStorage/install', () => ({}));
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
