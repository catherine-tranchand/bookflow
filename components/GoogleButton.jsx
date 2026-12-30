// components/GoogleButton.jsx
import { TouchableOpacity, Text, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';

export default function GoogleButton({ onPress, isLoading, containerStyles = '' }) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isLoading}
      activeOpacity={0.85}
      className={`flex-row items-center justify-center bg-white rounded-xl min-h-[56px] ${containerStyles}`}
      style={{ gap: 10, opacity: isLoading ? 0.6 : 1 }}
    >
      {isLoading ? (
        <ActivityIndicator size="small" color="#161622" />
      ) : (
        <>
          <Ionicons name="logo-google" size={20} color="#161622" />
          <Text className="font-psemibold text-base text-black">
            {t('auth.google')}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}
