import { describe, expect, test } from 'vitest';

import { isIpAllowed } from '../src/middleware/ipAllowlist.js';

describe('IP allowlist', () => {
  test('allows every IP when no CIDRs are configured', () => {
    expect(isIpAllowed('not-an-ip', [])).toBe(true);
  });

  test('returns false for invalid client IPs when allowlist is configured', () => {
    expect(isIpAllowed('not-an-ip', ['10.0.0.0/8'])).toBe(false);
  });

  test('matches valid IPs against configured CIDRs', () => {
    expect(isIpAllowed('10.1.2.3', ['10.0.0.0/8'])).toBe(true);
    expect(isIpAllowed('192.168.1.10', ['10.0.0.0/8'])).toBe(false);
  });
});
