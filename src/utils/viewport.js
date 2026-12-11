import { Platform, useWindowDimensions } from 'react-native';

/**
 * The app's own zoom (Profile > Text size, set on <html> by App.jsx) makes every style pixel bigger or smaller,
 * but the window still reports its size in unzoomed pixels. Anything sized or placed from the window in
 * JavaScript must go through these, or it runs off the screen with large text and falls short with small text.
 * Browser zoom needs none of this: the window's own size already changes with it.
 */
const web = Platform.OS === 'web' && typeof document !== 'undefined';

export const appZoom = () => (web ? Number(document.documentElement.style.zoom) || 1 : 1);

/** The window's size in the same pixels as styles. */
export function useViewport() {
  const { width, height } = useWindowDimensions();
  const zoom = appZoom();
  return { width: width / zoom, height: height / zoom };
}

/**
 * An element's rectangle in style pixels. Browsers differ on whether getBoundingClientRect includes the zoom,
 * so it is measured with a 100px box instead of assumed.
 */
export function layoutRect(el) {
  const r = el?.getBoundingClientRect?.();
  if (!r) return null;
  let scale = 1;
  if (web && appZoom() !== 1) {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:100px;height:0;visibility:hidden';
    document.body.appendChild(probe);
    scale = probe.getBoundingClientRect().width / 100 || 1;
    probe.remove();
  }
  return { x: r.left / scale, y: r.top / scale, width: r.width / scale, height: r.height / scale };
}
