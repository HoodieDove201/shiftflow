import { describe, expect, it } from 'vitest';
import { getJapaneseHoliday, getJapaneseHolidaysForYear } from './jpHolidays';

describe('Japanese public holidays', () => {
  it('marks Jan 1 and Jan 11 2027 as public holidays matching SuperShift calendar', () => {
    const jan1 = getJapaneseHoliday('2027-01-01');
    const jan11 = getJapaneseHoliday('2027-01-11');
    expect(jan1?.nameJp).toBe('元日');
    expect(jan11?.nameJp).toBe('成人の日');
  });

  it('computes substitute holidays (振替休日) when a holiday falls on Sunday', () => {
    // 2026-05-03 (Constitution Memorial Day) is Sunday -> 2026-05-06 (Wed) becomes Substitute Holiday
    const map2026 = getJapaneseHolidaysForYear(2026);
    expect(map2026.get('2026-05-03')?.nameJp).toBe('憲法記念日');
    expect(map2026.get('2026-05-04')?.nameJp).toBe('みどりの日');
    expect(map2026.get('2026-05-05')?.nameJp).toBe('こどもの日');
    expect(map2026.get('2026-05-06')?.nameJp).toBe('振替休日');
  });

  it('computes Citizens Holiday (国民の休日) between Respect for Aged Day and Autumnal Equinox', () => {
    // 2026: Sep 21 (Mon) Respect for Aged Day, Sep 22 (Tue) sandwiched, Sep 23 (Wed) Autumnal Equinox
    const map2026 = getJapaneseHolidaysForYear(2026);
    expect(map2026.get('2026-09-21')?.nameJp).toBe('敬老の日');
    expect(map2026.get('2026-09-22')?.nameJp).toBe('国民の休日');
    expect(map2026.get('2026-09-23')?.nameJp).toBe('秋分の日');
  });
});
