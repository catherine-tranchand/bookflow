import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { supabase } from './supabase';

GoogleSignin.configure({
  webClientId: '228779219798-fu26nqmicsej5u9dpfcfaar1j4748vgq.apps.googleusercontent.com',
  iosClientId: '228779219798-8l2ijctnj5drbqeefdp2ugkfoh1uu42v.apps.googleusercontent.com',
});

export async function signInWithGoogle() {
  await GoogleSignin.hasPlayServices();
  const res = await GoogleSignin.signIn();
  if (res.type !== 'success') return null;
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: res.data.idToken,
  });
  if (error) throw error;
  return data;
}

