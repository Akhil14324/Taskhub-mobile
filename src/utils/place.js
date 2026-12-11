/**
 * "Remind me at a place". The open website watches the spot itself (PlaceWatcher). A closed website cannot, so
 * inside the Android app the spot is also handed to the phone (android-twa: PlaceActivity), which rings on arrival.
 */
const ANDROID_PACKAGE = 'com.vgrand.taskhubapp';

// The Android app opens the site with its own package as the referrer; kept for the rest of the visit.
export function inAndroidApp() {
  try {
    if (document.referrer.startsWith(`android-app://${ANDROID_PACKAGE}`)) window.sessionStorage.setItem('th.android', '1');
    return window.sessionStorage.getItem('th.android') === '1';
  } catch {
    return false;
  }
}
// Read it on load, while the referrer is still the app's.
inAndroidApp();

const nativeKey = (todoId) => `th.place.native.${todoId}`;

/** True when this phone itself watches the to-do's place, so the website must not ring too. */
export function watchedByPhone(todoId) {
  try { return window.localStorage.getItem(nativeKey(todoId)) === '1'; } catch { return false; }
}

function openApp(params) {
  const query = new URLSearchParams(params).toString();
  window.location.href = `intent://place?${query}#Intent;scheme=taskhub;package=${ANDROID_PACKAGE};end`;
}

export function sendPlaceToPhone(place, title) {
  if (!inAndroidApp()) return;
  try { window.localStorage.setItem(nativeKey(place.todo_id), '1'); } catch { /* private mode */ }
  openApp({
    id: place.todo_id, lat: place.lat, lon: place.lon, radius: place.radius_m,
    title: String(title || '').slice(0, 100), label: place.label || '', here: place.set_here ? '1' : '0',
  });
}

export function removePlaceFromPhone(todoId) {
  if (!inAndroidApp()) return;
  try { window.localStorage.removeItem(nativeKey(todoId)); } catch { /* private mode */ }
  openApp({ id: todoId, remove: '1' });
}

export function currentSpot() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot share a location'));
    return navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => reject(new Error('Location was not shared. Allow it and try again')),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });
}

/** "17.43, 78.40" as copied from a map, or a map link holding "@17.43,78.40" or "q=17.43,78.40". */
export function parseSpot(text) {
  const found = String(text || '').match(/(?:^|@|q=|\s)\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!found) return null;
  const lat = Number(found[1]);
  const lon = Number(found[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export function distanceM(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
