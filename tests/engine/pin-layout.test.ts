import { describe, expect, it } from 'vitest';
import { UP_LOCATIONS } from '@/data/up-locations';
import {
  computeNonOverlappingPins,
  computePinBoundingBox,
} from '@/lib/pin-layout';

describe('WardPinPicker deterministic pin layout', () => {
  it('separates all 8 Lucknow urban ward pins so circles do not touch on 390px mobile screens', () => {
    const lkoUrban = UP_LOCATIONS.filter(
      (loc) => loc.cityCode === 'LKO' && loc.areaType === 'urban'
    );
    expect(lkoUrban.length).toBe(8);

    const box = computePinBoundingBox(lkoUrban);
    const layout = computeNonOverlappingPins(lkoUrban, box, 11.5);
    const pins = [...layout.values()];
    expect(pins.length).toBe(8);

    for (const pin of pins) {
      expect(pin.xPct).toBeGreaterThanOrEqual(8);
      expect(pin.xPct).toBeLessThanOrEqual(92);
      expect(pin.yPct).toBeGreaterThanOrEqual(12);
      expect(pin.yPct).toBeLessThanOrEqual(88);
    }

    // Replicates the Hazratganj (#1) vs Aminabad (#4) mobile overlap regression
    for (let i = 0; i < pins.length; i += 1) {
      for (let j = i + 1; j < pins.length; j += 1) {
        const dist = Math.hypot(
          pins[i].xPct - pins[j].xPct,
          pins[i].yPct - pins[j].yPct
        );
        expect(dist).toBeGreaterThanOrEqual(10.5);
      }
    }
  });

  it('handles coincident coordinates deterministically without NaN', () => {
    const coincident = [
      { id: 'a', lat: 26.85, lng: 80.95 },
      { id: 'b', lat: 26.85, lng: 80.95 },
    ];
    const box = computePinBoundingBox(coincident);
    const layout = computeNonOverlappingPins(coincident, box, 11.5);
    const a = layout.get('a')!;
    const b = layout.get('b')!;

    expect(Number.isFinite(a.xPct)).toBe(true);
    expect(Number.isFinite(b.yPct)).toBe(true);
    expect(Math.hypot(a.xPct - b.xPct, a.yPct - b.yPct)).toBeGreaterThanOrEqual(10.5);
  });
});
