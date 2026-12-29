import { describe, expect, it } from 'vitest';
import { linkAlerts, safePortalUrl, toAlert } from '../../src/domain/alerts';
import { device } from './fixtures';

const type = '#microsoft.graph.security.deviceEvidence';

describe('alerts', () => {
  it('accepts only Microsoft portal links', () => {
    expect(safePortalUrl('https://security.microsoft.com/alerts/1')).toBe('https://security.microsoft.com/alerts/1');
    for (const url of ['javascript:alert(1)', 'http://security.microsoft.com', 'https://microsoft.com.evil.example', '', null]) {
      expect(safePortalUrl(url)).toBeNull();
    }
  });

  it('links by Entra device ID first and by unique host name otherwise', () => {
    const devices = [
      device({ id: 'a', entraDeviceId: 'AAA', name: 'PC-1' }),
      device({ id: 'b', name: 'PC-2' }),
      device({ id: 'c', name: 'PC-3' }),
      device({ id: 'd', name: 'PC-3' }),
    ];
    const alert = (id: string, evidence: object) => toAlert({ id, evidence: [{ '@odata.type': type, ...evidence }] });
    const linked = linkAlerts(
      [
        alert('1', { azureAdDeviceId: 'aaa', hostName: 'PC-2' }),
        alert('2', { deviceDnsName: 'pc-2.example.test' }),
        alert('3', { hostName: 'PC-3' }),
        toAlert({ id: '4', severity: 'weird', status: null, evidence: [{ '@odata.type': '#x.userEvidence' }] }),
      ],
      devices,
    );
    expect(linked.map((item) => item.deviceIds)).toEqual([['a'], ['b'], [], []]);
    expect(linked[3]).toMatchObject({ severity: 'unknown', status: 'unknown', hosts: [] });
  });
});
