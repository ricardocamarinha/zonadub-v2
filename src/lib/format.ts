import type { Flyer } from '../types';

export function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace('.', ',').replace(',0', '')} mil`;
  return String(n);
}

export function formatTime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function flyerPriceLabel(flyer: Flyer): string {
  switch (flyer.price.kind) {
    case 'free-all-night':
      return '0800 a noite toda';
    case 'free-until':
      return `0800 até ${flyer.price.until} • depois R$ ${flyer.price.afterPrice}`;
    case 'paid':
      return `R$ ${flyer.price.price}`;
  }
}

export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function hueFromString(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}
