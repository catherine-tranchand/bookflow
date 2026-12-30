// lib/reservations.js
// Reservation flow: request → owner accepts/declines → both confirm the handover.
// All state changes go through Postgres functions (see supabase/migrations/20261222_reservations.sql).

import { supabase } from './supabase';
import { getOrCreateConversation, sendMessage } from './chat';
import i18n from './i18n';

// The Postgres functions raise these messages; show them in the user's language
const DB_ERRORS = {
  'Connexion requise': 'signIn',
  'Livre introuvable': 'notFound',
  'Tu ne peux pas réserver ton propre livre': 'ownBook',
  "Ce livre n'est plus disponible": 'unavailable',
  'Ce livre a déjà une demande de réservation en cours': 'alreadyRequested',
  'Action non autorisée': 'notAllowed',
  'Cette demande a déjà été traitée': 'alreadyHandled',
  'Cette réservation est déjà terminée': 'alreadyOver',
  "La réservation doit d'abord être acceptée": 'notAccepted',
};

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const key = DB_ERRORS[error.message];
    throw new Error(key ? i18n.t(`dbError.${key}`) : error.message);
  }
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
    i18n.t('reservation.msgRequest', { title: book.title })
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
        ? i18n.t('reservation.msgAccepted')
        : i18n.t('reservation.msgDeclined')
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
      ? i18n.t('reservation.msgCompleted')
      : isOwner
        ? i18n.t('reservation.msgOwnerConfirmed')
        : i18n.t('reservation.msgRequesterConfirmed');
    await sendMessage(reservation.conversation_id, userId, text).catch(() => {});
  }
  return updated;
}
