export interface JapaneseHoliday {
  date: string; // YYYY-MM-DD
  nameEn: string;
  nameJp: string;
}

const yearCache = new Map<number, Map<string, JapaneseHoliday>>();

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function fmtDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function getNthMonday(year: number, month: number, nth: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const firstMonday = 1 + ((8 - firstDow) % 7);
  return firstMonday + (nth - 1) * 7;
}

function getVernalEquinoxDay(year: number): number {
  // Standard astronomical formula valid 1980-2099
  return Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

function getAutumnalEquinoxDay(year: number): number {
  // Standard astronomical formula valid 1980-2099
  return Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return fmtDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Computes Japanese public holidays for a given year according to the
 * Act on National Holidays (国民の祝日に関する法律), including:
 * - Fixed holidays, Happy Mondays, Vernal & Autumnal Equinoxes
 * - Substitute Holidays (振替休日)
 * - Citizens' Holidays (国民の休日)
 */
export function getJapaneseHolidaysForYear(year: number): Map<string, JapaneseHoliday> {
  const cached = yearCache.get(year);
  if (cached) return cached;

  const map = new Map<string, JapaneseHoliday>();

  const setHoliday = (month: number, day: number, nameEn: string, nameJp: string) => {
    const date = fmtDate(year, month, day);
    map.set(date, { date, nameEn, nameJp });
  };

  // Fixed & Happy Monday holidays (modern Act, 2020+ Sport's Day / Emperor's Birthday)
  setHoliday(1, 1, "New Year's Day", '元日');
  setHoliday(1, getNthMonday(year, 1, 2), 'Coming of Age Day', '成人の日');
  setHoliday(2, 11, 'National Foundation Day', '建国記念の日');
  if (year >= 2020) {
    setHoliday(2, 23, "Emperor's Birthday", '天皇誕生日');
  }
  setHoliday(3, getVernalEquinoxDay(year), 'Vernal Equinox Day', '春分の日');
  setHoliday(4, 29, 'Showa Day', '昭和の日');
  setHoliday(5, 3, 'Constitution Memorial Day', '憲法記念日');
  setHoliday(5, 4, 'Greenery Day', 'みどりの日');
  setHoliday(5, 5, "Children's Day", 'こどもの日');
  setHoliday(7, getNthMonday(year, 7, 3), 'Marine Day', '海の日');
  setHoliday(8, 11, 'Mountain Day', '山の日');
  setHoliday(9, getNthMonday(year, 9, 3), 'Respect for the Aged Day', '敬老の日');
  setHoliday(9, getAutumnalEquinoxDay(year), 'Autumnal Equinox Day', '秋分の日');
  setHoliday(10, getNthMonday(year, 10, 2), 'Sports Day', 'スポーツの日');
  setHoliday(11, 3, 'Culture Day', '文化の日');
  setHoliday(11, 23, 'Labor Thanksgiving Day', '勤労感謝の日');

  // Citizens' Holiday (国民の休日): a weekday sandwiched between two national holidays
  const baseDates = Array.from(map.keys()).sort();
  for (const date of baseDates) {
    const next1 = addDays(date, 1);
    const next2 = addDays(date, 2);
    if (!map.has(next1) && map.has(next2)) {
      const [y, m, d] = next1.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (dow !== 0) {
        map.set(next1, {
          date: next1,
          nameEn: "Citizens' Holiday",
          nameJp: '国民の休日',
        });
      }
    }
  }

  // Substitute Holiday (振替休日): if a national holiday falls on Sunday,
  // the next non-holiday weekday becomes a substitute holiday.
  const allBeforeSub = Array.from(map.keys()).sort();
  for (const date of allBeforeSub) {
    const [y, m, d] = date.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (dow === 0) {
      let candidate = addDays(date, 1);
      while (map.has(candidate)) {
        candidate = addDays(candidate, 1);
      }
      map.set(candidate, {
        date: candidate,
        nameEn: 'Substitute Holiday',
        nameJp: '振替休日',
      });
    }
  }

  yearCache.set(year, map);
  return map;
}

export function getJapaneseHoliday(dateStr: string): JapaneseHoliday | undefined {
  const year = Number(dateStr.slice(0, 4));
  if (!Number.isFinite(year)) return undefined;
  return getJapaneseHolidaysForYear(year).get(dateStr);
}

export function isJapaneseHoliday(dateStr: string): boolean {
  return Boolean(getJapaneseHoliday(dateStr));
}
