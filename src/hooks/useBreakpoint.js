import { Platform, useWindowDimensions } from 'react-native';

/** Width from which the app switches to its desktop layout (sidebar, side-by-side panes). */
export const DESKTOP_MIN = 1024;
/** Width from which the to-do screen shows its detail pane next to the list. */
export const WIDE_MIN = 1280;

const TOUCH_TABLET_MAX = 1280;
function isTouchOnly() {
  try { return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse) and (hover: none)').matches; } catch { return false; }
}

/** True in a wide browser window. Phones and narrow windows keep the mobile layout. */
export default function useIsDesktop() {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web') return false;
  // A touch tablet turned sideways (iPad 1024 to 1279 wide) keeps the phone layout it already works in upright:
  // the desktop layout (sidebar, hover, drag with a mouse) is cramped and half of it cannot be used by touch.
  if (width < TOUCH_TABLET_MAX && isTouchOnly()) return false;
  return width >= DESKTOP_MIN;
}

export function useIsWide() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= WIDE_MIN;
}
