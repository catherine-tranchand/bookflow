import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { getCurrentUser, ensureProfile, supabase } from "../lib/supabase";
import { getGuestPrefs, saveGuestLanguage, saveGuestCity } from "../lib/guestPrefs";
import { applyLanguage } from "../lib/i18n";


const GlobalContext = createContext();

export const useGlobalContext = () => useContext(GlobalContext);

const GlobalProvider = ({ children }) => {
    // isLoggedIn = there is a Supabase session. Guests browse without one.
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [user, setUser] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    // Guest prefs (AsyncStorage), available with or without a session
    const [language, setLanguageState] = useState(null);
    const [city, setCityState] = useState(null);

    // The UI follows the chosen language
    useEffect(() => { applyLanguage(language); }, [language]);

    const setLanguage = useCallback(async (value) => {
        setLanguageState(value);
        await saveGuestLanguage(value);
    }, []);

    const setCity = useCallback(async (value) => {
        setCityState(value);
        await saveGuestCity(value);
    }, []);

    useEffect(() => {
        // Vérifie la session et les prefs au démarrage
        Promise.all([
            getGuestPrefs(),
            supabase.auth.getSession(),
        ])
            .then(async ([prefs, { data: { session } }]) => {
                setLanguageState(prefs.language);
                setCityState(prefs.city);
                if (session?.user) {
                    setIsLoggedIn(true);
                    setUser(await getCurrentUser());
                } else {
                    setIsLoggedIn(false);
                    setUser(null);
                }
            })
            .catch(() => {
                setIsLoggedIn(false);
                setUser(null);
            })
            .finally(() => {
                setIsLoading(false);
            });

        // Écoute les changements de session (login/logout)
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session?.user) {
                setIsLoggedIn(true);
                // The profile row may not exist yet right after sign-up (completeAuth creates it),
                // so never overwrite a loaded profile with null here.
                getCurrentUser()
                    .then((res) => { if (res) setUser(res); })
                    .catch(() => {});
            } else {
                setUser(null);
                setIsLoggedIn(false);
            }
        });

        return () => subscription.unsubscribe();
    }, []);

    /**
     * Call right after a successful sign-in / sign-up.
     * Creates the users row if needed, copies the guest language and city into empty fields,
     * and fills the guest prefs from the profile (returning user on a fresh install).
     */
    const completeAuth = useCallback(async (authUser, { username } = {}) => {
        const profile = await ensureProfile(authUser, { username, language, city });
        setUser(profile);
        setIsLoggedIn(true);
        if (!language && profile.language) await setLanguage(profile.language);
        if (!city && profile.city) await setCity(profile.city);
        return profile;
    }, [language, city, setLanguage, setCity]);

    return (
        <GlobalContext.Provider
            value={{
                isLoggedIn,
                setIsLoggedIn,
                user,
                setUser,
                isLoading,
                language,
                setLanguage,
                city,
                setCity,
                completeAuth,
            }}
        >
            {children}
        </GlobalContext.Provider>
    );
}

export default GlobalProvider;
