import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorize, analyzeTrend, slopePerWeek, cleanPoints, cbcCalibration, demoEstimateFromRedness, fallbackSummary } from '../public/lib/trend.js';

const D = 86400000;
const NOW = Date.parse('2026-12-13T12:00:00Z');
const at = (days, hb) => ({ date: new Date(NOW + days * D).toISOString(), hb });

test('WHO categories by age/sex', () => {
  assert.equal(categorize(11, 3, 'm'), 'normal');
  assert.equal(categorize(10.9, 3, 'm'), 'mild');
  assert.equal(categorize(9.9, 3, 'm'), 'moderate');
  assert.equal(categorize(6.9, 3, 'm'), 'severe');
  assert.equal(categorize(11.4, 8, 'f'), 'mild');
  assert.equal(categorize(7.9, 8, 'f'), 'severe');
  assert.equal(categorize(12.5, 30, 'm'), 'mild');
  assert.equal(categorize(12.5, 30, 'f'), 'normal');
});

test('cleanPoints drops invalid and sorts', () => {
  const p = cleanPoints([at(2, 10), { date: 'nope', hb: 9 }, at(0, 'x'), at(-1, 11), null]);
  assert.equal(p.length, 2);
  assert.ok(p[0].t < p[1].t);
});

test('slope needs ≥2 points over ≥3 days', () => {
  assert.equal(slopePerWeek(cleanPoints([at(0, 10)])), null);
  assert.equal(slopePerWeek(cleanPoints([at(0, 10), at(1, 11)])), null);
  assert.equal(slopePerWeek(cleanPoints([at(0, 10), at(7, 11), at(14, 12)])), 1);
});

test('CBC calibration pairs within 7 days only', () => {
  const s = cleanPoints([at(0, 11), at(20, 12)]);
  const c = cleanPoints([at(2, 10), at(40, 9)]);
  const cal = cbcCalibration(s, c);
  assert.equal(cal.pairs.length, 1);
  assert.equal(cal.meanGap, 1);
});

test('flags: very low is urgent and next check is today', () => {
  const m = analyzeTrend({ scans: [at(-1, 7.5)], cbc: [], ageYears: 6, sex: 'm' }, NOW);
  assert.ok(m.flags.some((f) => f.code === 'VERY_LOW' && f.level === 'urgent'));
  assert.equal(m.nextCheck, new Date(NOW).toISOString().slice(0, 10));
});

test('flags: fast drop within 30 days', () => {
  const m = analyzeTrend({ scans: [at(-10, 11.5), at(0, 10.3)], cbc: [], ageYears: 6, sex: 'm' }, NOW);
  assert.ok(m.flags.some((f) => f.code === 'FAST_DROP' && f.drop === 1.2));
});

test('flags: improving + calibration-adjusted latest', () => {
  const m = analyzeTrend({ scans: [at(-28, 9.5), at(-14, 10.2), at(0, 11)], cbc: [at(-13, 9.7)], ageYears: 6, sex: 'm' }, NOW);
  assert.equal(m.calibration.meanGap, 0.5);
  assert.equal(m.adjustedLatest, 10.5);
  assert.ok(m.flags.some((f) => f.code === 'IMPROVING'));
});

test('empty input', () => {
  const m = analyzeTrend({ scans: [], cbc: [], ageYears: 6, sex: 'm' }, NOW);
  assert.equal(m.count, 0);
  assert.ok(fallbackSummary(m).length > 0);
});

test('demo estimate needs all 3 and stays in range', () => {
  assert.equal(demoEstimateFromRedness({ nail: 10, palm: 12 }), null);
  const e = demoEstimateFromRedness({ nail: 100, palm: 100, eyelid: 100 });
  assert.equal(e.hb, 15.5); assert.equal(e.demo, true);
  assert.equal(demoEstimateFromRedness({ nail: -50, palm: -50, eyelid: -50 }).hb, 7);
});
