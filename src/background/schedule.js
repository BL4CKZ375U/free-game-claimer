// When the daily and weekly checks are due (local time, so summer time is followed).
import { INTERVALS } from '../shared/constants.js';

/** The next planned time of a daily or weekly check, or with `past` the one before it. */
export function plannedTime(settings, { past = false, now = Date.now() } = {}) {
  const weekly = settings.interval === 'weekly';
  const at = new Date(now);
  at.setHours(Number(settings.dailyHour) || 0, 0, 0, 0);
  if (at.getTime() <= now + 60_000) at.setDate(at.getDate() + 1);
  if (weekly) at.setDate(at.getDate() + ((settings.weeklyDay - at.getDay() + 7) % 7));
  if (past) at.setDate(at.getDate() - (weekly ? 7 : 1));
  return at.getTime();
}

/**
 * Was a check due while the browser was closed? `lastFull` is when the last check of all
 * stores began. Without one (a new install) nothing was missed.
 */
export function missedCheck(settings, lastFull, now = Date.now()) {
  const minutes = INTERVALS[settings.interval]?.minutes || 0;
  if (!minutes || !(lastFull > 0)) return false;
  if (settings.interval === 'daily' || settings.interval === 'weekly') return lastFull < plannedTime(settings, { past: true, now });
  return now - lastFull > minutes * 60_000;
}
