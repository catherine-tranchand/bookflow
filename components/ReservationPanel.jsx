// components/ReservationPanel.jsx
// Shows where a reservation stands and the next action for the current user.
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  respondReservation, cancelReservation, confirmHandover,
} from '../lib/reservations';

const Button = ({ title, onPress, variant = 'primary', disabled }) => {
  const styles = {
    primary: { backgroundColor: '#FF9C01' },
    outline: { backgroundColor: 'rgba(255,156,1,0.15)', borderWidth: 1, borderColor: 'rgba(255,156,1,0.35)' },
    ghost: { backgroundColor: 'rgba(255,255,255,0.06)' },
  };
  const textClass = variant === 'primary' ? 'text-primary' : variant === 'outline' ? 'text-secondary-100' : 'text-gray-100';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      className="flex-1 rounded-xl py-3.5 items-center"
      style={{ ...styles[variant], opacity: disabled ? 0.5 : 1 }}
    >
      <Text className={`${textClass} font-pbold text-sm`}>{title}</Text>
    </TouchableOpacity>
  );
};

export default function ReservationPanel({ book, reservation, userId, onChange, compact = false, hideChatLink = false }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  const isOwner = book.creator_id === userId;
  const isDone = book.status === 'given' || book.status === 'sold';

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
      await onChange?.();
    } catch (e) {
      Alert.alert(t('common.error'), e.message);
    } finally {
      setBusy(false);
    }
  };

  const confirmCancel = () =>
    Alert.alert(t('reservation.cancelTitle'), t('reservation.cancelBody'), [
      { text: t('reservation.no'), style: 'cancel' },
      { text: t('reservation.yesCancel'), style: 'destructive', onPress: () => run(() => cancelReservation(reservation.id)) },
    ]);

  let title = null;
  let text = null;
  let actions = null;

  if (isDone) {
    title = t(book.status === 'sold' ? 'reservation.soldTitle' : 'reservation.givenTitle');
    text = t('reservation.doneText');
  } else if (!reservation) {
    if (book.status === 'reserved') {
      title = t('reservation.reservedTitle');
      text = t('reservation.reservedText');
    } else {
      return null;
    }
  } else if (reservation.status === 'pending') {
    if (isOwner) {
      const name = reservation.requester?.username ?? t('reservation.someone');
      title = t('reservation.newTitle');
      text = t('reservation.newText', { name });
      actions = (
        <>
          <Button title={t('reservation.decline')} variant="ghost" disabled={busy}
            onPress={() => run(() => respondReservation(reservation, false, userId))} />
          <Button title={t('reservation.accept')} disabled={busy}
            onPress={() => run(() => respondReservation(reservation, true, userId))} />
        </>
      );
    } else {
      title = t('reservation.sentTitle');
      text = t('reservation.sentText');
      actions = <Button title={t('reservation.cancelRequest')} variant="ghost" disabled={busy} onPress={confirmCancel} />;
    }
  } else if (reservation.status === 'accepted') {
    const mine = isOwner ? reservation.owner_confirmed : reservation.requester_confirmed;
    const theirs = isOwner ? reservation.requester_confirmed : reservation.owner_confirmed;
    title = t('reservation.confirmedTitle');
    text = mine
      ? t('reservation.waiting')
      : theirs
        ? t('reservation.yourTurn')
        : compact
          ? t('reservation.arrangeShort')
          : t('reservation.arrange');
    actions = (
      <>
        <Button title={t('common.cancel')} variant="ghost" disabled={busy} onPress={confirmCancel} />
        <Button
          title={isOwner ? t('reservation.gave') : t('reservation.received')}
          disabled={busy || mine}
          onPress={() => run(() => confirmHandover(reservation, userId))}
        />
      </>
    );
  }

  return (
    <View
      className={compact ? 'mx-3 mt-3 rounded-2xl p-3' : 'mx-5 mt-6 rounded-2xl p-4'}
      style={{ backgroundColor: '#1E1E2D', borderWidth: 1, borderColor: 'rgba(255,156,1,0.25)' }}
    >
      <View className="flex-row items-center justify-between">
        <Text className="text-white font-psemibold text-base">{title}</Text>
        {busy && <ActivityIndicator size="small" color="#FF9C01" />}
      </View>
      {text ? <Text className="text-gray-100 font-pregular text-sm mt-1.5" style={{ lineHeight: 20 }}>{text}</Text> : null}

      {actions && <View className="flex-row mt-4" style={{ gap: 10 }}>{actions}</View>}

      {reservation?.conversation_id && !hideChatLink && (
        <TouchableOpacity onPress={() => router.push(`/chat/${reservation.conversation_id}`)} className="mt-3 items-center">
          <Text className="text-secondary-100 font-pmedium text-sm">{t('reservation.openChat')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
