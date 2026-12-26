import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** The shop's public address for links in messages (preview/sandbox hosts link to the live site). */
export function getPublicOrigin(): string {
  const PRODUCTION_ORIGIN = 'https://azizbazar.com';
  if (typeof window === 'undefined') return PRODUCTION_ORIGIN;
  const host = window.location.hostname;
  if (/(^|\.)(localhost|lovable\.app|lovableproject\.com)$/.test(host) || /^[\d.]+$/.test(host)) return PRODUCTION_ORIGIN;
  return window.location.origin;
}
