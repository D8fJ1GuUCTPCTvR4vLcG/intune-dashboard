import { describe, expect, it } from 'vitest';
import { toDevice } from '../../src/domain/devices';
import { createPatchEvaluator } from '../../src/domain/patch';
import { computeUpdateRisk, riskLevel } from '../../src/domain/risk';
import { threatLevel } from '../../src/domain/threat';
import { catalog, device } from './fixtures';

describe('update risk', () => {
  it('is 0 for a healthy device', () => expect(computeUpdateRisk(device({}))).toEqual({ score: 0, level: 'low', reasons: [] }));

  it('adds explained reasons and caps at 100', () => {
    const risk = computeUpdateRisk(
      device({ patchLevel: 'behind3plus', monthsBehind: 7, supported: false, osFamily: 'Windows 10', daysSinceSync: 60, compliance: 'noncompliant' }),
    );
    expect(risk).toMatchObject({ score: 100, level: 'critical' });
    expect(risk.reasons).toEqual([
      { points: 55, text: 'Sicherheitsupdates von 7 Monaten fehlen' },
      { points: 25, text: 'Support für Windows 10 beendet (ESU erforderlich)' },
      { points: 20, text: 'Seit 60 Tagen nicht mit Intune synchronisiert' },
      { points: 10, text: 'Konformität: nicht konform' },
    ]);
  });

  it.each([
    [{ patchLevel: 'behind1' }, 15],
    [{ patchLevel: 'behind2' }, 35],
    [{ patchLevel: 'unknown' }, 30],
    [{ daysSinceSync: 7 }, 0],
    [{ daysSinceSync: 8 }, 5],
    [{ daysSinceSync: 14 }, 5],
    [{ daysSinceSync: 15 }, 10],
    [{ daysSinceSync: 30 }, 10],
    [{ daysSinceSync: 31 }, 20],
    [{ compliance: 'inGracePeriod' }, 5],
    [{ compliance: 'conflict' }, 10],
    [{ compliance: 'configManager' }, 0],
    [{ supported: null }, 0],
  ] as const)('scores %j with %i', (values, score) => expect(computeUpdateRisk(device(values)).score).toBe(score));

  it('maps scores to levels', () => {
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(riskLevel)).toEqual(['low', 'low', 'medium', 'medium', 'high', 'high', 'critical', 'critical']);
  });

  it('counts devices that never synced as stale, and scores nothing without release data', () => {
    const context = { companies: new Map<string, string>(), skus: new Map([['x', 4]]), now: Date.parse('2026-06-30T00:00:00Z') };
    const raw = { id: 'x', osVersion: '10.0.26100.600', lastSyncDateTime: '0001-01-01T00:00:00Z', complianceState: 'compliant' };
    const known = toDevice(raw, { ...context, evaluate: createPatchEvaluator(catalog, '2026-06-30'), releasesKnown: true });
    expect(known).toMatchObject({ lastSync: null, daysSinceSync: null, stale: true, updateRisk: { score: 0 } });
    expect(known.updateRisk?.reasons).toEqual([{ points: 0, text: 'Noch nie mit Intune synchronisiert' }]);
    expect(toDevice(raw, { ...context, evaluate: createPatchEvaluator(null, '2026-06-30'), releasesKnown: false }).updateRisk).toBeNull();
  });
});

describe('Intune threat state', () => {
  it.each([
    ['compromised', 'high'],
    ['highSeverity', 'high'],
    ['secured', 'none'],
    ['activated', 'unknown'],
    ['misconfigured', 'unknown'],
    [undefined, 'unknown'],
  ] as const)('maps %s to %s', (state, level) => expect(threatLevel(state)).toBe(level));
});
