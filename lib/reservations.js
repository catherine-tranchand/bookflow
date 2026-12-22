// lib/reservations.js
// Reservation flow: request → owner accepts/declines → both confirm the handover.
// All state changes go through Postgres functions (see supabase/migrations/20261222_reservations.sql).

import { supabase } from './supabase';
import { getOrCreateConversation, sendMessage } from './chat';

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};

/** The live (pending/accepted) reservation on a book that involves the current user, or null. */
export async function getActiveReservation(bookId) {
  const { data, error } = await supabase
    .from('reservations')
    .select('*, requester:requester_id (id, username, avatar)')
    .eq('book_id', bookId)
    .in('status', ['pending', 'accepted'])
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Requester: ask for the book, open the chat and leave a message for the owner. */
export async function requestReservation(book, userId) {
  const conversation = await getOrCreateConversation(book.id, userId, book.creator_id);
  const reservation = await rpc('request_reservation', {
    p_book_id: book.id,
    p_conversation_id: conversation.id,
  });
  await sendMessage(
    conversation.id,
    userId,
    `📚 Demande de réservation pour « ${book.title} ». On se met d'accord pour le lieu et l'heure ?`
  ).catch(() => {});
  return { reservation, conversationId: conversation.id };
}

/** Owner: accept or decline, and say so in the chat. */
export async function respondReservation(reservation, accept, userId) {
  const updated = await rpc('respond_reservation', {
    p_reservation_id: reservation.id,
    p_accept: accept,
  });
  if (reservation.conversation_id) {
    await sendMessage(
      reservation.conversation_id,
      userId,
      accept
        ? '✅ Réservation acceptée ! Proposons un lieu public et une heure pour la remise.'
        : '❌ Désolé, je ne peux pas réserver ce livre pour toi.'
    ).catch(() => {});
  }
  return updated;
}

export const cancelReservation = (reservationId) =>
  rpc('cancel_reservation', { p_reservation_id: reservationId });

/** Either side confirms the handover; leaves a reminder (or a "done") message in the chat. */
export async function confirmHandover(reservation, userId) {
  const updated = await rpc('confirm_handover', { p_reservation_id: reservation.id });
  if (reservation.conversation_id) {
    const isOwner = reservation.owner_id === userId;
    const text = updated.status === 'completed'
      ? '🎉 Échange terminé, merci à tous les deux !'
      : isOwner
        ? '📦 J’ai confirmé la remise du livre. Pense à confirmer « J’ai reçu le livre » de ton côté 🙂'
        : '📦 J’ai bien reçu le livre, merci ! Pense à confirmer « J’ai remis le livre » de ton côté 🙂';
    await sendMessage(reservation.conversation_id, userId, text).catch(() => {});
  }
  return updated;
}
