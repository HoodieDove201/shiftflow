import type { ReactNode } from 'react';
import {
  AlarmClock,
  Beer,
  Briefcase,
  Building2,
  CakeSlice,
  ChefHat,
  Coffee,
  Croissant,
  Fish,
  Flame,
  IceCreamCone,
  Moon,
  Pizza,
  Sandwich,
  Soup,
  Sparkles,
  Store,
  Sun,
  Sunrise,
  Truck,
  Utensils,
  Wine,
} from 'lucide-react';

export interface ColorOption {
  id: string;
  label: string;
  hex: string;
  textHex: string;
}

export const SHIFT_COLORS: ColorOption[] = [
  { id: 'blue', label: 'Blue', hex: '#2563EB', textHex: '#FFFFFF' },
  { id: 'coral', label: 'Coral Red', hex: '#EF4444', textHex: '#FFFFFF' },
  { id: 'amber', label: 'Amber', hex: '#F59E0B', textHex: '#111113' },
  { id: 'green', label: 'Emerald', hex: '#10B981', textHex: '#FFFFFF' },
  { id: 'teal', label: 'Teal', hex: '#14B8A6', textHex: '#FFFFFF' },
  { id: 'indigo', label: 'Indigo', hex: '#6366F1', textHex: '#FFFFFF' },
  { id: 'pink', label: 'Rose', hex: '#EC4899', textHex: '#FFFFFF' },
  { id: 'purple', label: 'Purple', hex: '#A855F7', textHex: '#FFFFFF' },
  { id: 'cyan', label: 'Sky', hex: '#06B6D4', textHex: '#111113' },
  { id: 'orange', label: 'Orange', hex: '#F97316', textHex: '#FFFFFF' },
  { id: 'lime', label: 'Lime', hex: '#84CC16', textHex: '#111113' },
  { id: 'slate', label: 'Graphite', hex: '#52525B', textHex: '#FFFFFF' },
];

export function getColorOption(hex: string): ColorOption {
  return SHIFT_COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase()) ?? SHIFT_COLORS[0];
}

export interface IconDefinition {
  id: string;
  label: string;
  category: 'food' | 'work' | 'time';
  render: (className?: string) => ReactNode;
}

function SvgBurger({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 11a8 8 0 0 1 16 0Z" />
      <path d="M3 15h18" />
      <path d="M4 15v2a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2" />
    </svg>
  );
}

function SvgSushi({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <ellipse cx="12" cy="10" rx="8" ry="4" />
      <path d="M4 10v5c0 2.2 3.6 4 8 4s8-1.8 8-4v-5" />
      <circle cx="12" cy="10" r="1.5" fill="currentColor" />
    </svg>
  );
}

function SvgRamen({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 12h18" />
      <path d="M4 12a8 8 0 0 0 16 0" />
      <path d="M9 20h6" />
      <path d="M8 8l12-4" />
      <path d="M10 10l10-3" />
    </svg>
  );
}

function SvgBento({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M12 5v14" />
      <path d="M12 12h9" />
    </svg>
  );
}

function SvgDrumstick({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M15.4 15.6a5.5 5.5 0 1 1-7-7 5.5 5.5 0 0 1 7 7Z" />
      <path d="m14 14 4.5 4.5" />
      <circle cx="19.5" cy="18.5" r="1.5" />
      <circle cx="17.5" cy="20.5" r="1.5" />
    </svg>
  );
}

function SvgMatcha({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 10h14v3a7 7 0 0 1-14 0v-3Z" />
      <path d="M9 5c0 1.5 1 2 1 3" />
      <path d="M15 5c0 1.5 1 2 1 3" />
    </svg>
  );
}

function SvgKonbini({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 9l1-4h14l1 4" />
      <path d="M4 9h16v11H4z" />
      <path d="M9 20v-6h6v6" />
    </svg>
  );
}

export const WORKPLACE_ICONS: IconDefinition[] = [
  { id: 'grill', label: 'Grill / Yakiniku', category: 'food', render: (c) => <Flame className={c} /> },
  { id: 'sushi', label: 'Sushi', category: 'food', render: (c) => <SvgSushi className={c} /> },
  { id: 'burger', label: 'Burger', category: 'food', render: (c) => <SvgBurger className={c} /> },
  { id: 'ramen', label: 'Ramen', category: 'food', render: (c) => <SvgRamen className={c} /> },
  { id: 'pizza', label: 'Pizza', category: 'food', render: (c) => <Pizza className={c} /> },
  { id: 'coffee', label: 'Cafe / Coffee', category: 'food', render: (c) => <Coffee className={c} /> },
  { id: 'bento', label: 'Bento', category: 'food', render: (c) => <SvgBento className={c} /> },
  { id: 'curry', label: 'Curry / Soup', category: 'food', render: (c) => <Soup className={c} /> },
  { id: 'croissant', label: 'Bakery', category: 'food', render: (c) => <Croissant className={c} /> },
  { id: 'beer', label: 'Izakaya / Beer', category: 'food', render: (c) => <Beer className={c} /> },
  { id: 'icecream', label: 'Ice Cream', category: 'food', render: (c) => <IceCreamCone className={c} /> },
  { id: 'chicken', label: 'Fried Chicken', category: 'food', render: (c) => <SvgDrumstick className={c} /> },
  { id: 'fish', label: 'Seafood', category: 'food', render: (c) => <Fish className={c} /> },
  { id: 'cake', label: 'Sweets / Cake', category: 'food', render: (c) => <CakeSlice className={c} /> },
  { id: 'sandwich', label: 'Sandwich', category: 'food', render: (c) => <Sandwich className={c} /> },
  { id: 'matcha', label: 'Tea / Matcha', category: 'food', render: (c) => <SvgMatcha className={c} /> },
  { id: 'chef', label: 'Kitchen / Chef', category: 'food', render: (c) => <ChefHat className={c} /> },
  { id: 'utensils', label: 'Restaurant', category: 'food', render: (c) => <Utensils className={c} /> },
  { id: 'cocktail', label: 'Bar / Lounge', category: 'food', render: (c) => <Wine className={c} /> },
  { id: 'delivery', label: 'Delivery', category: 'work', render: (c) => <Truck className={c} /> },
  { id: 'konbini', label: 'Konbini', category: 'work', render: (c) => <SvgKonbini className={c} /> },
  { id: 'store', label: 'Retail / Store', category: 'work', render: (c) => <Store className={c} /> },
  { id: 'office', label: 'Office', category: 'work', render: (c) => <Building2 className={c} /> },
  { id: 'briefcase', label: 'Part-Time Job', category: 'work', render: (c) => <Briefcase className={c} /> },
  { id: 'sunrise', label: 'Morning', category: 'time', render: (c) => <Sunrise className={c} /> },
  { id: 'sun', label: 'Daytime', category: 'time', render: (c) => <Sun className={c} /> },
  { id: 'moon', label: 'Evening / Night', category: 'time', render: (c) => <Moon className={c} /> },
  { id: 'star', label: 'Special', category: 'time', render: (c) => <Sparkles className={c} /> },
  { id: 'clock', label: 'Shift', category: 'time', render: (c) => <AlarmClock className={c} /> },
];

export function renderBadgeIcon(
  iconType: 'food' | 'monogram' | 'time',
  iconValue: string,
  className = 'w-4 h-4'
): ReactNode {
  if (iconType === 'monogram') {
    const label = (iconValue || 'S').slice(0, 2).toUpperCase();
    return <span className="font-bold tracking-tight leading-none text-[11px]">{label}</span>;
  }
  const found = WORKPLACE_ICONS.find((i) => i.id === iconValue);
  if (found) return found.render(className);
  return <Utensils className={className} />;
}

export function deriveMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return 'JB';
  const words = clean.split(/\s+/);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}
