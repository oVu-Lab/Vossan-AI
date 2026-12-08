import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isWithinQuietHours, shouldSuppressLocalNotification } from './quietHours';

function at(hours: number, minutes = 0): Date {
  return new Date(2026, 11, 8, hours, minutes, 0, 0);
}

describe('quietHours', () => {
  it('suppresses teen notifications inside 22:00-07:00, never outside', () => {
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: at(22, 0) }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: at(3, 30) }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: at(6, 59) }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '16_17', now: at(0, 0) }), true);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: at(7, 0) }), false);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: at(12, 0) }), false);
    assert.equal(shouldSuppressLocalNotification({ ageBand: '13_15', now: at(21, 59) }), false);
  });

  it('never suppresses adults or unknown age bands', () => {
    assert.equal(shouldSuppressLocalNotification({ ageBand: '18_plus', now: at(2, 0) }), false);
    assert.equal(shouldSuppressLocalNotification({ ageBand: null, now: at(2, 0) }), false);
    assert.equal(shouldSuppressLocalNotification({ ageBand: undefined, now: at(2, 0) }), false);
    assert.equal(shouldSuppressLocalNotification({ now: at(2, 0) }), false);
  });

  it('honours a custom window and ignores malformed windows', () => {
    assert.equal(
      shouldSuppressLocalNotification({
        ageBand: '16_17',
        now: at(23, 0),
        quietHoursStart: '23:30',
        quietHoursEnd: '06:30',
      }),
      false,
    );
    assert.equal(
      shouldSuppressLocalNotification({
        ageBand: '16_17',
        now: at(23, 45),
        quietHoursStart: '23:30',
        quietHoursEnd: '06:30',
      }),
      true,
    );
    assert.equal(isWithinQuietHours(at(2, 0), 'not-a-time', '07:00'), false);
    assert.equal(isWithinQuietHours(at(2, 0), '22:00', '22:00'), false);
  });

  it('handles a daytime (non-overnight) window', () => {
    assert.equal(isWithinQuietHours(at(10, 0), '09:00', '17:00'), true);
    assert.equal(isWithinQuietHours(at(8, 59), '09:00', '17:00'), false);
    assert.equal(isWithinQuietHours(at(17, 0), '09:00', '17:00'), false);
  });
});
