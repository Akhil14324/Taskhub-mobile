import { useEffect, useState } from 'react';

/**
 * How much of the page the on-screen keyboard hides, as { top, bottom } padding that fits a full-height
 * screen into what is still visible; null when nothing is hidden. iOS Safari keeps the page at full height
 * and slides it up behind the keyboard, hence `top` as well. Android Chrome shrinks the page itself
 * (interactive-widget=resizes-content in public/index.html), so this stays null there.
 */
export default function useCoveredViewport() {
  const [covered, setCovered] = useState(null);

  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return undefined;
    const update = () => {
      const page = document.documentElement.clientHeight;
      // A pinch-zoomed page also has a small visual viewport, and is not a keyboard.
      const hidden = vv.scale < 1.05 && page - vv.height > 60;
      const top = hidden ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      const bottom = hidden ? Math.max(0, Math.round(page - vv.height - vv.offsetTop)) : 0;
      setCovered((was) => {
        if (!hidden) return null;
        return was && was.top === top && was.bottom === bottom ? was : { top, bottom };
      });
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  return covered;
}
