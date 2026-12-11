import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/client';
import { on } from '../../utils/events';
import { distanceM, watchedByPhone } from '../../utils/place';

const REFRESH_MS = 10 * 60 * 1000;

/**
 * Mounted once (GlobalHost). While the app is open and places are waiting, follow the location and tell the server
 * on arrival; the server sends the reminder. Nothing is read unless the person saved a place.
 */
export default function PlaceWatcher() {
  const { user } = useAuth();
  const [places, setPlaces] = useState([]);

  useEffect(() => {
    if (!user) { setPlaces([]); return undefined; }
    const load = () => api.get('/todos/places', { __skipOops: true })
      .then((r) => setPlaces(r.data.places || []))
      .catch(() => {});
    load();
    const timer = setInterval(load, REFRESH_MS);
    const off = on('places:changed', load);
    return () => { clearInterval(timer); off(); };
  }, [user?.id]);

  useEffect(() => {
    const waiting = places.filter((p) => !watchedByPhone(p.todo_id));
    if (!waiting.length || !navigator.geolocation) return undefined;
    const sent = new Set();
    const watch = navigator.geolocation.watchPosition((pos) => {
      const here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      waiting.forEach((p) => {
        // A spot saved while standing on it rings only after the person has been away from it.
        const leftKey = `th.place.left.${p.todo_id}.${p.lat},${p.lon}`;
        const inside = distanceM(p, here) <= p.radius_m;
        if (!inside) { window.localStorage.setItem(leftKey, '1'); return; }
        if (sent.has(p.todo_id) || (p.set_here && !window.localStorage.getItem(leftKey))) return;
        sent.add(p.todo_id);
        api.post(`/todos/${p.todo_id}/place/arrived`, here, { __skipOops: true })
          .then((r) => {
            if (r.data.reminded) setPlaces((list) => list.filter((x) => x.todo_id !== p.todo_id));
          })
          .catch(() => sent.delete(p.todo_id));
      });
    }, () => {}, { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 });
    return () => navigator.geolocation.clearWatch(watch);
  }, [places]);

  return null;
}
