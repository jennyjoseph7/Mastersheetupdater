'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useEffect } from 'react';
import { useTheme } from './ThemeProvider';

const ACCENT_MAP: Record<string, { dark: string; light: string; softDark: string; softLight: string }> = {
  'disposition-sync-v2': { dark: '#ef4444', light: '#dc2626', softDark: 'rgba(239,68,68,0.13)', softLight: 'rgba(220,38,38,0.1)' },
  'post-sales-sync':     { dark: '#f97316', light: '#ea580c', softDark: 'rgba(249,115,22,0.13)', softLight: 'rgba(234,88,12,0.1)' },
  'reattempt-filter':    { dark: '#ec4899', light: '#db2777', softDark: 'rgba(236,72,153,0.13)', softLight: 'rgba(219,39,119,0.1)' },
  'dashboard':           { dark: '#3b82f6', light: '#2563eb', softDark: 'rgba(59,130,246,0.13)', softLight: 'rgba(37,99,235,0.1)' },
  'call-analysis':       { dark: '#a855f7', light: '#7c3aed', softDark: 'rgba(168,85,247,0.12)', softLight: 'rgba(124,58,237,0.1)' },
  'formatter':           { dark: '#8b5cf6', light: '#7c3aed', softDark: 'rgba(139,92,246,0.14)', softLight: 'rgba(124,58,237,0.1)' },
  'campaign-generator':  { dark: '#5eead4', light: '#0d9488', softDark: 'rgba(94,234,212,0.1)', softLight: 'rgba(13,148,136,0.08)' },
  'recording-renamer':   { dark: '#22c55e', light: '#16a34a', softDark: 'rgba(34,197,94,0.13)', softLight: 'rgba(22,163,74,0.1)' },
  'master-lead-matcher': { dark: '#7679f5', light: '#4f46e5', softDark: 'rgba(118,121,245,0.14)', softLight: 'rgba(79,70,229,0.1)' },
  'session-report':      { dark: '#0ea5e9', light: '#0284c7', softDark: 'rgba(14,165,233,0.13)', softLight: 'rgba(2,132,199,0.1)' },
  'credit-report':       { dark: '#84cc16', light: '#65a30d', softDark: 'rgba(132,204,22,0.14)', softLight: 'rgba(101,163,13,0.1)' },
  'executive-deck':      { dark: '#e879f9', light: '#c026d3', softDark: 'rgba(232,121,249,0.14)', softLight: 'rgba(192,38,211,0.1)' },
  'keerthi-report':      { dark: '#06b6d4', light: '#0891b2', softDark: 'rgba(6,182,212,0.14)', softLight: 'rgba(8,145,178,0.1)' },
  'vehicle-launches':    { dark: '#f59e0b', light: '#d97706', softDark: 'rgba(245,158,11,0.14)', softLight: 'rgba(217,119,6,0.1)' },
};

const LINKS = [
  { href: '/disposition-sync-v2', label: 'Pre-Sales Sync' },
  { href: '/post-sales-sync', label: 'Post-Sales Sync' },
  { href: '/keerthi-report', label: 'Keerthi Report' },
  // { href: '/call-analysis', label: 'Call Summary' },
  { href: '/formatter', label: 'Formatter' },
  // { href: '/recording-renamer', label: 'Recording Renamer' },
  { href: '/credit-report', label: 'Credit Report' },
  { href: '/executive-deck', label: 'Executive Deck' },
  { href: '/vehicle-launches', label: 'Vehicle Launches' },
];

export default function Nav() {
  const pathname = usePathname();
  const cleanPath = (pathname ?? '').replace(/\/+$/, '') || '/';
  const pageKey = cleanPath.replace(/^\//, '');
  const { theme } = useTheme();

  useEffect(() => {
    const c = ACCENT_MAP[pageKey];
    if (!c) return;
    const isDark = theme !== 'light';
    const accent = isDark ? c.dark : c.light;
    const soft = isDark ? c.softDark : c.softLight;

    document.documentElement.style.setProperty('--accent', accent);
    document.documentElement.style.setProperty('--accent-soft', soft);
    document.documentElement.style.setProperty('--accent-p', accent);
    document.documentElement.style.setProperty('--accent-soft-p', soft);
  }, [pageKey, theme]);

  useEffect(() => {
    const link = LINKS.find(l => l.href === cleanPath);
    if (link) {
      document.title = `${link.label} — AutoNage Lead Operations`;
    }
  }, [cleanPath]);

  return (
    <nav className="header-nav">
      {LINKS.map(l => (
        <Link key={l.href} href={l.href} prefetch={false}
          className={`nav-link${cleanPath === l.href ? ' active' : ''}`}
          data-page={l.href.slice(1)}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
