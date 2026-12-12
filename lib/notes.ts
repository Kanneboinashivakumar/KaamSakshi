// Notification wording shared by the Notifications screen and the live toast.
import type { IconName } from '@/components/Icon';

export type Cat = 'invites' | 'talks' | 'bookings' | 'payments';
export const NOTE_TEXT: Record<string, [title: string, text: string, icon: IconName, cat: Cat]> = {
  invite_received: ['New invitation', '{name} invited you to discuss work.', 'userplus', 'invites'],
  interest_received: ['New interest', '{name} is interested in your requirement.', 'users', 'invites'],
  accepted: ['Invitation accepted', '{name} accepted — you can now discuss terms.', 'checkcircle', 'invites'],
  declined: ['Declined', '{name} declined. No action needed.', 'x', 'invites'],
  withdrawn: ['Withdrawn', '{name} withdrew from the conversation.', 'x', 'invites'],
  message: ['New message', 'New message from {name}.', 'chat', 'talks'],
  proposal: ['Terms proposed', '{name} proposed terms (version {version}). Review and respond.', 'file', 'talks'],
  confirmed_one: ['Confirmation needed', '{name} confirmed version {version}. Your confirmation is needed.', 'handshake', 'bookings'],
  confirmed_both: ['Arrangement confirmed', 'You and {name} both confirmed version {version}.', 'calendar', 'bookings'],
  completed: ['Arrangement completed', 'The arrangement with {name} was completed. You can leave a review.', 'checkcircle', 'bookings'],
  cancelled: ['Arrangement cancelled', 'The arrangement with {name} was cancelled.', 'ban', 'bookings'],
  payment_recorded: ['Payment recorded', '{name} recorded a payment of ₹{amount}.', 'rupee', 'payments'],
  payment_acknowledged: ['Payment acknowledged', '{name} acknowledged a payment of ₹{amount}.', 'rupee', 'payments'],
  review_received: ['New review', '{name} left you a {rating}★ review.', 'star', 'bookings'],
  work_recorded: ['Work recorded', '{name} added a work record.', 'file', 'payments'],
};
export const fillNote = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(typeof p[k] === 'number' && k === 'amount' ? Number(p[k]).toLocaleString('en-IN') : p[k] ?? ''));
