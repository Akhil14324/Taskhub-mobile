import { Linking } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';

// Vendors are contacts, never users (backend migration 106). These open the phone, WhatsApp or the mail app; the
// conversation itself is then logged in TaskHub (LogContactSheet).

const digits = (phone) => String(phone || '').replace(/[^\d+]/g, '');
/** Digits for a wa.me link: an Indian 10-digit number gets 91 in front (backend whatsappDigits). */
export function whatsappDigits(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  if (!d) return null;
  return d.length === 10 ? `91${d}` : d;
}
export const callUrl = (phone) => (digits(phone) ? `tel:${digits(phone)}` : null);
export const whatsappUrl = (phone, text = '') => {
  const d = whatsappDigits(phone);
  return d ? `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null;
};
export const mailUrl = (email, subject = '') => (email ? `mailto:${email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}` : null);

export function openUrl(url) {
  if (!url) return;
  if (typeof window !== 'undefined' && /^https?:/.test(url)) window.open(url, '_blank', 'noopener');
  else Linking.openURL(url).catch(() => {});
}

export const CHANNELS = [
  ['call', 'Call', 'call-outline'],
  ['whatsapp', 'WhatsApp', 'logo-whatsapp'],
  ['email', 'Email', 'mail-outline'],
  ['meeting', 'Meeting', 'people-outline'],
  ['site_visit', 'Site visit', 'location-outline'],
  ['other', 'Note', 'create-outline'],
];
export const CHANNEL_LABEL = Object.fromEntries(CHANNELS.map(([k, l]) => [k, l]));
export const CHANNEL_ICON = Object.fromEntries(CHANNELS.map(([k, , i]) => [k, i]));
export const VENDOR_KINDS = [['vendor', 'Vendor'], ['contractor', 'Contractor'], ['consultant', 'Consultant']];
export const PENDING_KINDS = [['drawing', 'Drawing'], ['quotation', 'Quotation'], ['document', 'Document'], ['decision', 'Decision'], ['other', 'Other']];

// One shared, briefly cached list of vendor profiles (GET /vendors); `refresh()` after a change.
let cache = { at: 0, list: null, businesses: [], waiting: null };
const listeners = new Set();
export async function loadVendors(force = false) {
  if (!force && cache.list && Date.now() - cache.at < 60000) return cache.list;
  if (cache.waiting && !force) return cache.waiting;
  cache.waiting = api.get('/vendors', { __skipOops: true })
    .then((r) => { cache = { at: Date.now(), list: r.data?.vendors || [], businesses: r.data?.businesses || [], waiting: null }; listeners.forEach((fn) => fn(cache.list)); return cache.list; })
    .catch(() => { cache.waiting = null; return cache.list || []; });
  return cache.waiting;
}
export function useVendors() {
  const [list, setList] = useState(cache.list || []);
  useEffect(() => {
    listeners.add(setList);
    loadVendors().then(setList);
    return () => { listeners.delete(setList); };
  }, []);
  const refresh = useCallback(() => loadVendors(true), []);
  return { vendors: list, businesses: cache.businesses, refresh };
}
