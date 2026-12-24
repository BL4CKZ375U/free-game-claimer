// Daily and weekly checks: when they're due, and which ones were missed. Local time.
const assert = require('node:assert/strict');

(async () => {
  const { plannedTime, missedCheck } = await import('../src/background/schedule.js');
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime(); // December 2026: the 24th is a Thursday
  const weekly = { interval: 'weekly', weeklyDay: 4, dailyHour: 18 };
  const daily = { interval: 'daily', dailyHour: 18 };

  assert.equal(plannedTime(weekly, { now: at(22, 12) }), at(24, 18));
  assert.equal(plannedTime(weekly, { now: at(24, 12) }), at(24, 18), 'later today');
  assert.equal(plannedTime(weekly, { now: at(24, 19) }), at(31, 18), 'already past: next week');
  assert.equal(plannedTime(weekly, { now: at(25, 9), past: true }), at(24, 18));
  assert.equal(plannedTime(daily, { now: at(24, 19) }), at(25, 18));
  assert.equal(plannedTime(daily, { now: at(24, 9), past: true }), at(23, 18));
  assert.equal(plannedTime({ ...weekly, weeklyDay: 0, dailyHour: 0 }, { now: at(26, 12) }), at(27, 0), 'midnight on Sunday');

  // Checked by hand on Tuesday, closed on Thursday evening, opened on Friday.
  assert.equal(missedCheck(weekly, at(22, 10), at(25, 9)), true);
  // Opened two minutes after it was due; last week's check began on time.
  assert.equal(missedCheck(weekly, at(17, 18), at(24, 18, 2)), true);
  assert.equal(missedCheck(weekly, at(24, 18), at(25, 9)), false, 'it ran');
  assert.equal(missedCheck(weekly, at(22, 10), at(24, 9)), false, 'not due yet');
  assert.equal(missedCheck(daily, at(23, 10), at(24, 9)), true);
  assert.equal(missedCheck({ interval: '6h' }, at(24, 1), at(24, 9)), true);
  assert.equal(missedCheck({ interval: '6h' }, at(24, 5), at(24, 9)), false);
  assert.equal(missedCheck({ interval: 'manual' }, at(1, 1), at(24, 9)), false);
  assert.equal(missedCheck(weekly, undefined, at(24, 19)), false, 'a new install');
  console.log('schedule: PASS');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
