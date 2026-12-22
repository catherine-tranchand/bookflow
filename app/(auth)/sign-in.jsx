import { View, Text, Image, Alert, ScrollView, TouchableOpacity } from 'react-native';
import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import logo1 from '../../assets/icons/logo1.png';
import FormField from '../../components/FormField';
import CustomButton from '../../components/CustomButton';
import GoogleButton from '../../components/GoogleButton';
import { supabase } from '../../lib/supabase';
import { signInWithGoogle } from '../../lib/googleAuth';
import { useGlobalContext } from '../../context/GlobalProvider';
import { afterAuth, leaveAuth } from '../../hooks/useRequireAuth';

export default function SignIn() {
    const { completeAuth } = useGlobalContext();
    // Where to go after login (e.g. /book/123), passed by the auth gate
    const { next } = useLocalSearchParams();
    const [form, setForm] = useState({
        email: '',
        password: ''
    });

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);

    const submit = async () => {
        if (!form.email || !form.password) {
            Alert.alert('Error', 'All fields are required');
            return;
        }
        setIsSubmitting(true);
        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email: form.email,
                password: form.password,
            });
            if (error) throw error;
            const profile = await completeAuth(data.user);
            afterAuth(profile, next);
        } catch (error) {
            Alert.alert('Error', error.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleGoogle = async () => {
        setGoogleLoading(true);
        try {
            const result = await signInWithGoogle();
            if (!result) return;
            const profile = await completeAuth(result.user);
            afterAuth(profile, next);
        } catch (e) {
            Alert.alert('Erreur', e.message);
        } finally {
            setGoogleLoading(false);
        }
    };

    return (
        <SafeAreaView className="bg-primary h-full">
            <ScrollView keyboardShouldPersistTaps="handled">
                <View className="w-full justify-items-center min-h-[70vh] px-4 my-6">
                    <View className="flex-row items-center justify-between">
                        <Image
                            source={logo1}
                            className="w-[115px] h-[70px]"
                            resizeMode='contain'
                        />
                        <TouchableOpacity onPress={() => leaveAuth()} hitSlop={12}>
                            <Text className="text-gray-100 text-2xl">✕</Text>
                        </TouchableOpacity>
                    </View>

                    <Text className="text-2xl text-white justify-center mt-5 font-psemibold">
                        Log in to BookFlow
                    </Text>

                    <GoogleButton
                        onPress={handleGoogle}
                        isLoading={googleLoading}
                        containerStyles="mt-8"
                    />

                    <View className="flex-row items-center mt-8" style={{ gap: 12 }}>
                        <View className="flex-1 h-[1px] bg-gray-100 opacity-20" />
                        <Text className="text-gray-100 font-pregular text-sm">ou</Text>
                        <View className="flex-1 h-[1px] bg-gray-100 opacity-20" />
                    </View>

                    {/* Email Input */}
                    <FormField
                        title="Email"
                        value={form.email}
                        onChangeText={(text) => setForm({ ...form, email: text })}
                        otherStyles="mt-4"
                        keyboardType="email-address"
                    />

                    {/* Password Input */}
                    <FormField
                        title="Password"
                        value={form.password}
                        onChangeText={(text) => setForm({ ...form, password: text })}
                        otherStyles="mt-7"
                    />

                    <CustomButton
                     title="Sign In"
                     handlePress={submit}
                     containerStyles="mt-7"
                     isLoading={isSubmitting}
                    />

                    <View className="justify-center pt-5 flex-row gap-2">
                        <Text className="text-lg text-gray-200 font-pregular">
                            Pas encore de compte ?
                        </Text>
                        <TouchableOpacity onPress={() => router.replace({ pathname: '/(auth)/sign-up', params: next ? { next } : {} })}>
                            <Text className="text-lg font-psemibold text-secondary-200">
                                Créer un compte
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}
