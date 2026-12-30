// Where guests are sent when an action needs an account, and where they land afterwards.
import { router } from 'expo-router';
import { useGlobalContext } from '../../context/GlobalProvider';
import { afterAuth, leaveAuth, useAuthTabListener, useRequireAuth } from '../../hooks/useRequireAuth';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn() },
}));
jest.mock('../../context/GlobalProvider', () => ({ useGlobalContext: jest.fn() }));
// Lets the hooks be called without rendering a component
jest.mock('react', () => ({ ...jest.requireActual('react'), useCallback: (fn) => fn }));

const SIGN_UP = '/(auth)/sign-up';
beforeEach(() => jest.clearAllMocks());

test('a guest is sent to sign-up with the page to open afterwards', () => {
  useGlobalContext.mockReturnValue({ isLoggedIn: false });
  const action = jest.fn();
  expect(useRequireAuth()(action, { next: '/book/1' })).toBe(false);
  expect(action).not.toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith({ pathname: SIGN_UP, params: { next: '/book/1' } });
});

test('a signed-in user goes straight to the action', () => {
  useGlobalContext.mockReturnValue({ isLoggedIn: true });
  const action = jest.fn();
  expect(useRequireAuth()(action)).toBe(true);
  expect(action).toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});

test('members-only tabs are blocked for guests', () => {
  useGlobalContext.mockReturnValue({ isLoggedIn: false });
  const event = { preventDefault: jest.fn() };
  useAuthTabListener()().tabPress(event);
  expect(event.preventDefault).toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith(SIGN_UP);
});

test('after login: genres first if there are none, otherwise the requested page', () => {
  afterAuth({ genres: [] }, '/book/1');
  expect(router.replace).toHaveBeenLastCalledWith({ pathname: '/(auth)/genreselection', params: { next: '/book/1' } });
  afterAuth({ genres: ['sf'] }, '/book/1');
  expect(router.replace).toHaveBeenLastCalledWith('/book/1');
});

test.each(['https://evil.example', '//evil.example', undefined])('never leaves the app for %s', (next) => {
  router.canGoBack.mockReturnValue(false);
  leaveAuth(next);
  expect(router.replace).toHaveBeenCalledWith('/home');
});
