import { describe, expect, it } from 'vitest';
import { trafficRetryCooldownTimestamp } from './trafficRefreshCooldown';

describe('trafficRetryCooldownTimestamp', () => {
  const now = Date.parse('2026-11-28T12:00:00.000Z');

  it('uses Retry-After seconds while preserving the minimum client cooldown', () => {
    expect(
      trafficRetryCooldownTimestamp(
        { response: { status: 429, headers: { 'retry-after': '90' } } },
        now,
      ),
    ).toBe(now + 60_000);
  });

  it('accepts an HTTP date and falls back to the client cooldown when absent', () => {
    expect(
      trafficRetryCooldownTimestamp(
        { response: { status: 429, headers: { 'retry-after': 'Sat, 28 Nov 2026 12:02:00 GMT' } } },
        now,
      ),
    ).toBe(now + 90_000);
    expect(trafficRetryCooldownTimestamp({ response: { status: 429, headers: {} } }, now)).toBe(
      now,
    );
  });

  it('does not throttle errors other than 429', () => {
    expect(trafficRetryCooldownTimestamp({ response: { status: 500 } }, now)).toBeNull();
  });
});
