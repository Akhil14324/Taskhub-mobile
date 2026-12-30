import { Platform } from 'react-native';
import useIsDesktop from './useBreakpoint';

/** True where controls are worked with a finger: the phone app, phone and tablet layouts, and any touch-only screen. */
export default function useIsTouch() {
  const desktop = useIsDesktop();
  if (Platform.OS !== 'web' || !desktop) return true;
  try { return !!window.matchMedia?.('(pointer: coarse)').matches; } catch { return false; }
}
