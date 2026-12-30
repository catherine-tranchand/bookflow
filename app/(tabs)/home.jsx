// app/(tabs)/home.jsx
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  RefreshControl, ActivityIndicator, Modal,
} from "react-native";
import { useState, useCallback, useRef } from "react";
import { router, useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { getBooks } from "../../lib/supabase";
import { useGlobalContext } from "../../context/GlobalProvider";
import BookCard from "../../components/BookCard";
import { CITIES } from '../../constants/cities';
import { OFFER_OPTIONS, DELIVERY_OPTIONS } from '../../constants/bookOptions';
import { getWishlistMatches } from '../../lib/wishlist';
import { feedQuery, usesCity, usesDelivery } from '../../lib/feedFilters';
import { useRequireAuth } from '../../hooks/useRequireAuth';
import { useDebounced } from '../../hooks/useDebounced';

// ─── Données filtres ───────────────────────────────────────────────────────────
const FILTERS = {
  offerType: {
    labelKey: "home.offer",
    options: [{ value: "all", labelKey: "home.all" }, ...OFFER_OPTIONS],
  },
  delivery: {
    labelKey: "home.delivery",
    options: [{ value: "all", labelKey: "home.all" }, ...DELIVERY_OPTIONS],
  },
  city: {
    labelKey: "home.city",
    options: [
      { value: "all", labelKey: "home.allCities" },
      ...CITIES.map((c) => ({ value: c, label: c })), // city names are not translated
    ],
  },
};

const optionLabel = (t, option) => (option.labelKey ? t(option.labelKey) : option.label);

// "nearby" = city filter; "all" = every city
const TABS = [
  { key: "all", labelKey: "home.allBooks" },
  { key: "nearby", labelKey: "home.nearby" },
  { key: "wishlist", labelKey: "home.wishlist" },
];

// ─── Bottom Sheet ──────────────────────────────────────────────────────────────
function FilterSheet({ visible, filterKey, selected, onSelect, onClose, onReset }) {
  const { t } = useTranslation();
  if (!filterKey) return null;
  const filter = FILTERS[filterKey];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity
        className="flex-1"
        style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
        activeOpacity={1}
        onPress={onClose}
      />
      <View style={{ backgroundColor: "#1E1E2D", borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 32 }}>
        {/* Handle */}
        <View style={{ width: 36, height: 4, backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 2, alignSelf: "center", marginTop: 12, marginBottom: 16 }} />

        {/* Header */}
        <View className="flex-row items-center justify-between px-5 pb-3"
          style={{ borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.08)" }}>
          <Text className="text-white font-pbold text-base">{t(filter.labelKey)}</Text>
          <TouchableOpacity onPress={onReset}>
            <Text className="text-secondary-100 font-pmedium text-sm">{t('home.reset')}</Text>
          </TouchableOpacity>
        </View>

        {/* Options */}
        <View className="flex-row flex-wrap gap-2 px-5 pt-4 pb-2">
          {filter.options.map((opt) => {
            const isSelected = selected === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => onSelect(opt.value)}
                className="rounded-2xl px-4 py-2"
                style={{
                  backgroundColor: isSelected ? "rgba(255,156,1,0.18)" : "transparent",
                  borderWidth: 1,
                  borderColor: isSelected ? "rgba(255,156,1,0.5)" : "rgba(255,255,255,0.15)",
                }}
              >
                <Text
                  className="font-pmedium text-sm"
                  style={{ color: isSelected ? "#FF9C01" : "rgba(205,205,224,0.8)" }}
                >
                  {optionLabel(t, opt)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* CTA */}
        <TouchableOpacity
          onPress={onClose}
          className="mx-5 mt-3 rounded-xl py-3.5 items-center"
          style={{ backgroundColor: "#FF9C01" }}
          activeOpacity={0.85}
        >
          <Text className="text-primary font-pbold text-sm">{t('home.showResults')}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

// ─── Bouton filtre ─────────────────────────────────────────────────────────────
function FilterButton({ filterKey, selected, onPress, disabled }) {
  const { t } = useTranslation();
  const filter = FILTERS[filterKey];
  const selectedOpt = filter.options.find((o) => o.value === selected);
  const isActive = selected !== "all";
  const label = isActive && selectedOpt ? optionLabel(t, selectedOpt) : t(filter.labelKey);

  return (
    <TouchableOpacity
      onPress={disabled ? undefined : onPress}
      activeOpacity={disabled ? 1 : 0.7}
      className="flex-row items-center rounded-3xl px-4 py-2 mr-2"
      style={{
        backgroundColor: isActive ? "rgba(255,156,1,0.18)" : "#232533",
        borderWidth: 1,
        borderColor: isActive ? "rgba(255,156,1,0.5)" : "rgba(255,255,255,0.12)",
        opacity: disabled ? 0.4 : 1,
        gap: 5,
      }}
    >
      <Text
        className="font-pmedium text-sm"
        style={{ color: isActive ? "#FF9C01" : "rgba(205,205,224,0.75)" }}
      >
        {label}
      </Text>
      <Text style={{ color: isActive ? "#FF9C01" : "rgba(205,205,224,0.4)", fontSize: 9 }}>▾</Text>
    </TouchableOpacity>
  );
}

// ─── Screen ────────────────────────────────────────────────────────────────────
export default function HomeScreen() {
  const { t } = useTranslation();
  const { user, isLoggedIn, city: storedCity } = useGlobalContext();
  const requireAuth = useRequireAuth();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  const [matches, setMatches] = useState(new Map());

  // Default city filter = city chosen during onboarding (still changeable to "Toutes")
  const [selected, setSelected] = useState(() => ({
    offerType: "all",
    delivery: "all",
    city: storedCity && CITIES.includes(storedCity) ? storedCity : "all",
  }));
  const [openSheet, setOpenSheet] = useState(null);

  // Règle métier : si offre = don ou échange, le filtre Remise n'a pas de sens
  // (c'est forcément mains propres). On le désactive et on force à "all".
  const deliveryDisabled = !usesDelivery(selected.offerType);
  const cityDisabled = !usesCity(activeTab);

  // Search once typing stops; clearing the box takes effect at once
  const settledSearch = useDebounced(search.trim());
  const query = search.trim() ? settledSearch : "";
  const latestFetch = useRef(0);

  const fetchBooks = useCallback(async () => {
    // Answers can arrive out of order: only the latest request may update the screen
    const fetchId = ++latestFetch.current;
    const isStale = () => fetchId !== latestFetch.current;
    try {
      // Wishlist matching needs a session; guests just get no matches
      const matchMap = isLoggedIn ? await getWishlistMatches() : new Map();

      // Own books stay in the feed while the catalog is small (marked "Propriétaire")
      let docs = await getBooks({ ...feedQuery(activeTab, selected), search: query });
      if (isStale()) return;

      if (activeTab === "wishlist") {
        docs = docs
          .filter((b) => matchMap.has(b.id))
          .sort((a, b) => matchMap.get(b.id).score - matchMap.get(a.id).score);
      }

      setMatches(matchMap);
      setBooks(docs);
    } catch (err) {
      console.error("fetchBooks error:", err);
    } finally {
      if (!isStale()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [selected, activeTab, query, user?.id, isLoggedIn]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchBooks();
    }, [fetchBooks])
  );

  function handleSelect(filterKey, value) {
    setSelected((prev) => {
      const next = { ...prev, [filterKey]: value };
      // Si on choisit don ou échange, on reset delivery à "all"
      if (filterKey === "offerType" && (value === "don" || value === "echange")) {
        next.delivery = "all";
      }
      return next;
    });
  }

  function handleReset(filterKey) {
    setSelected((prev) => ({ ...prev, [filterKey]: "all" }));
  }

  return (
    <SafeAreaView className="bg-primary h-full">
      {/* Header */}
      <View className="px-4 pt-2 pb-3" style={{ borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.06)" }}>
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-white text-2xl font-pbold">
            Book<Text className="text-secondary-100">Flow</Text>
          </Text>
          {isLoggedIn ? (
            <View className="w-9 h-9 rounded-full items-center justify-center" style={{ backgroundColor: "rgba(255,156,1,0.2)" }}>
              <Text className="text-secondary-100 font-pbold text-sm">
                {user?.username?.charAt(0).toUpperCase() ?? "?"}
              </Text>
            </View>
          ) : (
            // Guests have no profile, so this is where they change language and city
            <TouchableOpacity
              onPress={() => router.replace({ pathname: "/", params: { change: "1" } })}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('home.changeLanguageCity')}
              className="w-9 h-9 rounded-full items-center justify-center"
              style={{ backgroundColor: "rgba(255,156,1,0.2)" }}
            >
              <Text style={{ fontSize: 16 }}>🌐</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Search */}
        <View className="flex-row items-center rounded-xl px-4 py-2.5 gap-2" style={{ backgroundColor: "#232533" }}>
          <Text style={{ fontSize: 13 }}>🔍</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={fetchBooks}
            returnKeyType="search"
            placeholder={t('home.searchPlaceholder')}
            placeholderTextColor="rgba(205,205,224,0.4)"
            className="flex-1 text-white font-pmedium text-sm"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Text style={{ color: "rgba(205,205,224,0.4)", fontSize: 14 }}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Barre filtres */}
      <View
        style={{
          flexDirection: "row",
          paddingHorizontal: 16,
          paddingVertical: 8,
          borderBottomWidth: 1,
          borderColor: "rgba(255,255,255,0.06)",
        }}
      >
        <FilterButton
          filterKey="offerType"
          selected={selected.offerType}
          onPress={() => setOpenSheet("offerType")}
        />
        <FilterButton
          filterKey="delivery"
          selected={selected.delivery}
          onPress={() => setOpenSheet("delivery")}
          disabled={deliveryDisabled}
        />
        <FilterButton
          filterKey="city"
          selected={cityDisabled ? "all" : selected.city}
          onPress={() => setOpenSheet("city")}
          disabled={cityDisabled}
        />
      </View>

      {/* Tabs */}
      <View className="flex-row px-4" style={{ borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.06)" }}>
        {TABS.map((tab) => (
          <TouchableOpacity
            key={tab.key}
            onPress={() =>
              tab.key === "wishlist"
                ? requireAuth(() => setActiveTab(tab.key))
                : setActiveTab(tab.key)
            }
            className="mr-5 py-2.5"
            style={{ borderBottomWidth: 2, borderColor: activeTab === tab.key ? "#FF9C01" : "transparent" }}
          >
            <Text className="text-sm font-pmedium" style={{ color: activeTab === tab.key ? "#FF9C01" : "rgba(205,205,224,0.4)" }}>
              {t(tab.labelKey)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Liste */}
      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#FF9C01" />
        </View>
      ) : (
        <FlatList
          data={books}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <BookCard book={item} match={matches.get(item.id)} isMine={!!user?.id && item.creator_id === user.id} />
          )}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 100 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); fetchBooks(); }}
              tintColor="#FF9C01"
            />
          }
          ListEmptyComponent={
            <View className="items-center justify-center py-20">
              <Text className="text-5xl mb-4">📚</Text>
              <Text className="font-pmedium text-center text-sm" style={{ color: "rgba(205,205,224,0.4)" }}>
                {query
                  ? t('home.emptySearch', { query })
                  : activeTab === "wishlist"
                    ? t('home.emptyWishlist')
                    : t('home.emptyFilters')}
              </Text>
            </View>
          }
        />
      )}

      {/* Bottom Sheet */}
      <FilterSheet
        visible={openSheet !== null}
        filterKey={openSheet}
        selected={openSheet ? selected[openSheet] : "all"}
        onSelect={(val) => handleSelect(openSheet, val)}
        onClose={() => { setOpenSheet(null); fetchBooks(); }}
        onReset={() => handleReset(openSheet)}
      />
    </SafeAreaView>
  );
}
