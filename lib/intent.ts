// Routes one spoken sentence from the worker's main mic to the right screen. Rule-based, deterministic, testable.
// Order matters: questions about records → Ask; then availability / find work / invitations; everything else → work log.
import { isRecordQuestion } from './ask.ts';
import type { AppData } from './data.ts';

export type VoiceRoute = { to: 'ask' | 'availability' | 'find_work' | 'invitations' | 'work_log' };

const AVAIL = /\b(i am free|i'm free|im free|free (tomorrow|today|on|from|every|this)|available (tomorrow|today|on|from|every|for)|my availability|set availability)\b|ఖాళీగా|ఖాళీ ఉన్నా|అందుబాటులో|నేను ఫ్రీ|ఫ్రీగా|khaali|khali hu|free hu|free hoon|फ्री हूँ|फ्री हूं|खाली हूँ|खाली हूं|उपलब्ध हूँ|उपलब्ध हूं/i;
const FIND = /\b(find|search|look for|looking for|show|need|want|get)\b.{0,20}\b(work|job|jobs)\b|\b(work|jobs?) near( me)?\b|పని (వెతుక|కావాలి|చూపించ)|పనులు (చూపించ|కావాలి)|pani kavali|pani vethuku|kaam chahiye|kaam dhundh|काम चाहिए|काम ढूंढ|काम दिखा|नौकरी/i;
const INVITES = /\b(invitations?|invites?|who invited|offers?)\b|ఆహ్వానాలు|ఆహ్వానం|निमंत्रण|न्योता/i;

export function routeWorkerUtterance(text: string, data: Pick<AppData, 'households'>): VoiceRoute {
  const t = text.trim();
  if (isRecordQuestion(t, data)) return { to: 'ask' };
  if (AVAIL.test(t)) return { to: 'availability' };
  if (INVITES.test(t)) return { to: 'invitations' };
  if (FIND.test(t)) return { to: 'find_work' };
  return { to: 'work_log' };
}
