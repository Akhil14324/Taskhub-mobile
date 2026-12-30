import { createElement, useEffect, useRef } from 'react';
import { View, ScrollView, Platform } from 'react-native';
import Svg from 'react-native-svg';
import { useColors } from '../../context/ThemeContext';

/**
 * A chart that keeps its dates at the top and its names at the left while it scrolls both ways. `head`, `names` and `body`
 * are SVG children; `names` and `body` share the same rows. In a browser the two are held with CSS "sticky", so they stay
 * level with no lag under a finger; `onScrollTop` lets the caller draw only the rows on screen.
 */
export default function FrozenChart({ left, width, headHeight, bodyHeight, maxHeight, head, names, body, onScrollTop, scrollToX, scrollKey }) {
  const colors = useColors();
  const box = useRef(null);
  useEffect(() => { if (Platform.OS === 'web' && box.current && scrollToX != null) box.current.scrollLeft = scrollToX; }, [scrollKey, left]); // eslint-disable-line react-hooks/exhaustive-deps
  const svg = (w, h, children) => <Svg width={w} height={h} style={{ display: 'block', flexShrink: 0 }}>{children}</Svg>;
  const edge = `1px solid ${colors.gray[200]}`;

  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ maxHeight }} onScroll={(e) => onScrollTop?.(e.nativeEvent.contentOffset.y)} scrollEventThrottle={32} nestedScrollEnabled>
        <View style={{ flexDirection: 'row' }}>
          <View><Svg width={left} height={headHeight} />{svg(left, bodyHeight, names)}</View>
          <ScrollView horizontal style={{ flex: 1 }}><View>{svg(width, headHeight, head)}{svg(width, bodyHeight, body)}</View></ScrollView>
        </View>
      </ScrollView>
    );
  }
  const div = (style, ...children) => createElement('div', { style }, ...children);
  const pinned = { position: 'sticky', left: 0, width: left, flexShrink: 0, background: colors.white, borderRight: edge };
  return createElement('div', { ref: box, onScroll: (e) => onScrollTop?.(e.target.scrollTop), style: { maxHeight, width: '100%', overflow: 'auto' } },
    div({ width: left + width + 1 },
      div({ display: 'flex', position: 'sticky', top: 0, zIndex: 2, background: colors.white, borderBottom: edge },
        div({ ...pinned, zIndex: 1, height: headHeight }), svg(width, headHeight, head)),
      div({ display: 'flex' }, div({ ...pinned, zIndex: 1 }, svg(left, bodyHeight, names)), svg(width, bodyHeight, body))));
}
