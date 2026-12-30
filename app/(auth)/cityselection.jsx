import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView, Text, View, TouchableOpacity, Alert } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import CustomButton from '../../components/CustomButton';
import { useGlobalContext } from '../../context/GlobalProvider';
import { CITIES } from '../../constants/cities';




export default function CitySelection() {
  const { t } = useTranslation();
  const { city: storedCity, setCity: saveCity } = useGlobalContext();
  const [city, setCity] = useState(storedCity);

  const handleContinue = async () => {
    if (!city) {
      Alert.alert(t('city.pick'));
      return;
    }

    // Saved on the device; guests browse straight away, no account needed
    await saveCity(city);
    router.replace('/home');
  };

  return (

     <SafeAreaView className="bg-primary h-full">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <View className="w-full flex-1 px-4 justify-center items-center py-10">

          <Text className="text-3xl text-white font-pbold text-center">
            {t('city.title')}
          </Text>
          <Text className="text-sm text-white mt-3 text-center font-pregular">
            {t('city.subtitle')}
          </Text>

          {/* City grid */}
          <View className="flex-row flex-wrap justify-center gap-3 mt-10">

            {CITIES.map((c) => (
              <TouchableOpacity
                key={c}
                onPress={() => setCity(c)}
                className={`px-5 py-3 rounded-xl border ${
                  city === c
                    ? 'bg-secondary-100 border-secondary-100'
                    : 'bg-black-200 border-gray-100'
                }`}
              >
                <Text className={`text-base font-pmedium ${city === c ? 'text-primary' : 'text-white'}`}>
                  {c}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <CustomButton
            title={t('common.continue')}
            handlePress={handleContinue}
            containerStyles="w-full mt-12"
          />
   
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

