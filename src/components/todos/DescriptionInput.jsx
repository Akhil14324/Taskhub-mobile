import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import autoGrow from '../../utils/autoGrow';

/**
 * A text box of a task window (the description, or a long name): at least `minHeight`, then exactly as tall as
 * its text, so the panel scrolls and the box never does. Colours and font size come from the caller's `style`.
 */
export default function DescriptionInput({ value, style, minHeight = 120, lineHeight = 22, ...props }) {
  const wrapRef = useRef(null);
  const inputRef = useRef(null);

  const grow = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap?.style) return;
    // Hold the space while the box is measured, or the panel's scroll position jumps on every key.
    wrap.style.minHeight = `${wrap.offsetHeight}px`;
    autoGrow(inputRef.current);
    wrap.style.minHeight = '';
  }, []);

  useLayoutEffect(grow, [value, grow]);

  // A narrower or wider box (window resized, phone turned) wraps the text differently.
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !wrapRef.current) return undefined;
    let width = 0;
    const seen = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      grow();
    });
    seen.observe(wrapRef.current);
    return () => seen.disconnect();
  }, [grow]);

  return (
    <View ref={wrapRef}>
      <TextInput {...props} ref={inputRef} value={value} multiline scrollEnabled={false} style={[style, styles.box, { minHeight, lineHeight }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingVertical: 10, textAlignVertical: 'top', outlineStyle: 'none', overflow: 'hidden' },
});
