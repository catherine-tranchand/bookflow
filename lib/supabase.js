import 'react-native-url-polyfill/auto'
import 'expo-sqlite/localStorage/install'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

// ─── Image helpers ──────────────────────────────────────

const MIME_MAP = {
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp',
};

function getImageMeta(uri) {
  const ext = uri.split('?')[0].split('.').pop().toLowerCase();
  const mime = MIME_MAP[ext] ?? 'image/jpeg';
  const safeExt = MIME_MAP[ext] ? (ext === 'jpeg' ? 'jpg' : ext) : 'jpg';
  return { mime, ext: safeExt };
}

// ─── AUTH ───────────────────────────────────────────────

// Every column of public.users except email: other users must not be able to read it,
// so the database does not let the app select it. Our own email comes from the auth session.
const PROFILE_COLUMNS = 'id, username, avatar, city, language, genres, bio, wishlist, created_at'

const withEmail = (profile, authUser) =>
  profile ? { ...profile, email: authUser?.email ?? null } : null

/**
 * Returns the users row for this auth user, creating it if it doesn't exist yet
 * (first Google login, or a fresh email sign-up).
 * language and city come from the guest prefs and are only written into empty fields.
 */
export const ensureProfile = async (authUser, { username, language, city } = {}) => {
  const { data: existing, error } = await supabase
    .from('users')
    .select(PROFILE_COLUMNS)
    .eq('id', authUser.id)
    .maybeSingle()
  if (error) throw error

  if (!existing) {
    const meta = authUser.user_metadata || {}
    const { data: created, error: insertError } = await supabase
      .from('users')
      .insert({
        id: authUser.id,
        username: username || meta.full_name || meta.name || authUser.email?.split('@')[0],
        email: authUser.email,
        language: language || 'fr',
        city: city || null,
        genres: [],
      })
      .select(PROFILE_COLUMNS)
      .single()
    if (insertError) throw insertError
    return withEmail(created, authUser)
  }

  const patch = {}
  if (!existing.language && language) patch.language = language
  if (!existing.city && city) patch.city = city
  if (Object.keys(patch).length === 0) return withEmail(existing, authUser)

  const { data: updated, error: updateError } = await supabase
    .from('users')
    .update(patch)
    .eq('id', authUser.id)
    .select(PROFILE_COLUMNS)
    .single()
  if (updateError) throw updateError
  return withEmail(updated, authUser)
}

export const signIn = async ({ email, password }) => {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data.user
}

export const signOut = async () => {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export const getCurrentUser = async () => {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data, error } = await supabase
    .from('users')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle()

  if (error) throw error
  return withEmail(data, user)
}


// ─── BOOKS ──────────────────────────────────────────────

export const getBooks = async ({ offerType, delivery, city, genre, excludeUserId } = {}) => {
  let query = supabase
    .from('books')
    .select('*, creator:users(id, username, avatar, city)')
    .in('status', ['available', 'reserved']) // given/sold books leave the feed
    .order('created_at', { ascending: false });

  if (offerType) query = query.eq('offer_type', offerType);
  if (delivery) query = query.eq('delivery', delivery);
  if (city) query = query.ilike('city', city);
  if (genre) query = query.eq('genre', genre);
  if (excludeUserId) query = query.neq('creator_id', excludeUserId);

  const { data, error } = await query;
  if (error) throw error;
  return data;
};

export const getUserBooks = async (userId) => {
  const { data, error } = await supabase
    .from('books')
    .select('*')
    .eq('creator_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
};

export const getBookById = async (id) => {
  const { data, error } = await supabase
    .from('books')
    .select('*, creator:users(id, username, avatar, city)')
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
};

/**
 * Reads a local image (file:// or ph:// from the picker) into an ArrayBuffer.
 * Expo SDK 58's fetch no longer accepts React Native's { uri, name, type } FormData
 * parts ("Unsupported FormDataPart implementation"), so we upload raw bytes instead.
 * XMLHttpRequest still goes through React Native's networking, which can read local files.
 */
const readFileAsArrayBuffer = (uri) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => resolve(xhr.response);
    xhr.onerror = () => reject(new Error("Impossible de lire l'image"));
    xhr.responseType = 'arraybuffer';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });

export const addBook = async ({
  title, author, description, genre, state,
  offerType, delivery, price,
  city, imageUri, userId,
}) => {
  let imageUrl = null;

  if (imageUri) {
    const { mime, ext } = getImageMeta(imageUri);
    const fileName = `${userId}_${Date.now()}.${ext}`;

    const fileBody = await readFileAsArrayBuffer(imageUri);

    const { error: uploadError } = await supabase.storage
      .from('books')
      .upload(fileName, fileBody, { contentType: mime });

    if (uploadError) throw uploadError;

    const { data: urlData } = supabase.storage
      .from('books')
      .getPublicUrl(fileName);

    imageUrl = urlData.publicUrl;
  }

  // Règles métier : don/échange → mains_propres forcé, prix = null
  //                 vente → delivery au choix, prix obligatoire
  let finalDelivery = delivery;
  let finalPrice = price;

  if (offerType === 'don' || offerType === 'echange') {
    finalDelivery = 'mains_propres';
    finalPrice = null;
  }

  const { data, error } = await supabase.from('books').insert({
    title,
    author,
    description,
    genre,
    state,
    offer_type: offerType,
    delivery: finalDelivery,
    price: finalPrice,
    city,
    image: imageUrl,
    creator_id: userId,
  }).select().single();

  if (error) throw error;
  return data;
};

export const updateBook = async (id, updates, userId) => {
  if (updates.offer_type === 'don' || updates.offer_type === 'echange') {
    updates.delivery = 'mains_propres';
    updates.price = null;
  }

  const { data, error } = await supabase
    .from('books')
    .update(updates)
    .eq('id', id)
    .eq('creator_id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deleteBook = async (id, userId) => {
  const { error } = await supabase
    .from('books')
    .delete()
    .eq('id', id)
    .eq('creator_id', userId);
  if (error) throw error;
};


// ─── USERS ──────────────────────────────────────────────

export const updateUser = async (id, updates, avatarUri = null) => {
  if (avatarUri) {
    const { mime } = getImageMeta(avatarUri);
    // Stable filename so the avatar URL stays the same after each update
    const fileName = `${id}.jpg`;

    const fileBody = await readFileAsArrayBuffer(avatarUri);

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(fileName, fileBody, { contentType: mime, upsert: true });

    if (uploadError) throw uploadError;

    const { data: urlData } = supabase.storage
      .from('avatars')
      .getPublicUrl(fileName);

    updates.avatar = urlData.publicUrl;
  }

  const { data, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', id)
    .select(PROFILE_COLUMNS)
    .single();

  if (error) throw error;

  const { data: { session } } = await supabase.auth.getSession();
  return withEmail(data, session?.user);
};

// ─── WISHLIST ──────────────────────────────────────────


// Ajoute ou retire un livre de la wishlist de l'utilisateur.
// Retourne le nouveau tableau wishlist.
export const toggleWishlist = async (userId, bookId) => {
  // 1. Récupère la wishlist actuelle
  const { data: userData, error: fetchError } = await supabase
    .from('users')
    .select('wishlist')
    .eq('id', userId)
    .single();

  if (fetchError) throw fetchError;

  const current = userData.wishlist ?? [];
  const isAlreadyIn = current.includes(bookId);

  const newWishlist = isAlreadyIn
    ? current.filter((id) => id !== bookId)
    : [...current, bookId];

  // 2. Update
  const { data, error } = await supabase
    .from('users')
    .update({ wishlist: newWishlist })
    .eq('id', userId)
    .select('wishlist')
    .single();

  if (error) throw error;
  return data.wishlist;
};

// Helper local (pas besoin d'API call)
export const isInWishlist = (user, bookId) => {
  if (!user?.wishlist || !bookId) return false;
  return user.wishlist.includes(bookId);
};
