import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView, Text, View, TouchableOpacity, Alert } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import CustomButton from '../../components/CustomButton';
import { updateUser } from '../../lib/supabase';
import { useGlobalContext } from '../../context/GlobalProvider';
import { leaveAuth } from '../../hooks/useRequireAuth';

const genres = [
  { id: 'fantastique', label: '🧙 Fantastique' },
  { id: 'classique', label: '📜 Classique' },
  { id: 'roman', label: '💬 Roman' },
  { id: 'policier', label: '🔍 Policier' },
  { id: 'sf', label: '🚀 Science-Fiction' },
  { id: 'histoire', label: '🏛️ Histoire' },
  { id: 'biographie', label: '👤 Biographie' },
  { id: 'jeunesse', label: '🌟 Jeunesse' },
  { id: 'psychologie', label: '🧠 Psychologie' },
];

export default function GenreSelection() {
  // Shown right after sign-up / sign-in; city and language are already on the profile
  const { user, setUser } = useGlobalContext();
  const { next } = useLocalSearchParams();
  const [selectedGenres, setSelectedGenres] = useState([]);
  const [isSaving, setIsSaving] = useState(false);

  const toggleGenre = (id) => {
    setSelectedGenres((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
    );
  };

  const saveGenres = async () => {
    if (!selectedGenres.length) {
      leaveAuth(next);
      return;
    }
    setIsSaving(true);
    try {
      const updated = await updateUser(user.id, { genres: selectedGenres });
      setUser({ ...user, ...updated });
      leaveAuth(next);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleContinue = saveGenres;

  return (
    <SafeAreaView className="bg-primary h-full">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <View className="w-full flex-1 px-4 justify-center items-center py-10">

          <Text className="text-3xl text-white font-pbold text-center">
            📚 Tes genres préférés ?
          </Text>
          <Text className="text-sm text-gray-100 mt-3 text-center font-pregular">
            Sélectionne un ou plusieurs genres
          </Text>

          {/* Genre grid */}
          <View className="flex-row flex-wrap justify-center gap-3 mt-10">
            {genres.map((genre) => {
              const isSelected = selectedGenres.includes(genre.id);
              return (
                <TouchableOpacity
                  key={genre.id}
                  onPress={() => toggleGenre(genre.id)}
                  className={`px-5 py-3 rounded-xl border ${
                    isSelected
                      ? 'bg-secondary-100 border-secondary-100'
                      : 'bg-black-200 border-gray-100'
                  }`}
                >
                  <Text className={`text-base font-pmedium ${
                    isSelected ? 'text-primary' : 'text-white'
                  }`}>
                    {genre.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <CustomButton
            title="Continue →"
            handlePress={handleContinue}
            containerStyles="w-full mt-12"
            isLoading={isSaving}
          />

          {/* Skip */}
          <TouchableOpacity
            onPress={() => leaveAuth(next)}
            disabled={isSaving}
            className="mt-4"
          >
            <Text className="text-gray-100 font-pregular text-sm">
              Passer cette étape
            </Text>
          </TouchableOpacity>

        </View>
      </ScrollView>
    </SafeAreaView>
  );
}