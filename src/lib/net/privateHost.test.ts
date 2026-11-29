import { describe, expect, it } from 'vitest';

import { isBlockedHostname } from './privateHost';

describe('isBlockedHostname', () => {
  it('allows public domain names and public IPs', () => {
    for (const host of ['www.kmart.com.au', 'www.bunnings.com.au', '93.184.216.34', '[2606:4700:4700::1111]']) {
      expect(isBlockedHostname(host), host).toBe(false);
    }
  });

  it('blocks localhost, local suffixes, single labels, and private/reserved IPs', () => {
    for (const host of [
      '',
      'localhost',
      'localhost.',
      'sub.localhost',
      'box.local',
      'metadata.internal',
      'router.lan',
      'nas.home.arpa',
      'intranet',
      '0.0.0.1',
      '10.20.30.40',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '192.168.0.1',
      '198.18.0.1',
      '224.0.0.1',
      '240.0.0.1',
      '[::]',
      '[::1]',
      '[fc00::1]',
      '[fe80::1]',
      '[::ffff:10.0.0.1]',
      '[64:ff9b::8.8.8.8]'
    ]) {
      expect(isBlockedHostname(host), host).toBe(true);
    }
  });
});
