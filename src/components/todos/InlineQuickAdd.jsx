import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { useColors } from '../../context/ThemeContext';
import AnimatedPressable from '../AnimatedPressable';
import { glass } from '../../theme/glass';
import { SPRING } from '../../theme/motion';
import { useTodos } from '../../context/TodoContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { parseQuickAdd } from '../../utils/quickAdd';
import { showToast } from '../../utils/events';
import { holdKeyboardOverlay } from '../../utils/keyboardMode';
import { pickFiles, filesFrom, dragHasFiles } from '../../utils/attachFiles';

/**
 * With onExpand, touching the capsule does not type in place: it hands over to the full Quick add dialog,
 * which grows out of this capsule (onExpand receives the capsule's window rect and anything already typed).
 *
 * The floating glass capsule at the bottom of the to-do screen: type, press Enter, the to-do is added and
 * the capsule is ready for the next one. Understands the same shortcuts as Quick add (dates, +labels, p1,
 * "for 2h"). It swells slightly while focused, the send button springs in once there is text, and the
 * "more" button opens the full Quick add sheet (onMore).
 */
const InlineQuickAdd = forwardRef(function InlineQuickAdd({ defaults = {}, lists = [], placeholder, onMore, onExpand, hidden = false }, ref) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { createTodo } = useTodos();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);
  const wrapRef = useRef(null);
  // Only a real touch / click on the capsule (or the New to-do shortcut) may open the dialog. Focus that arrives
  // any other way (the browser handing focus back when the dialog closes) is ignored: that was the dialog
  // opening a second time by itself.
  const armedAt = useRef(0);
  const arm = () => { armedAt.current = Date.now(); };
  useImperativeHandle(ref, () => ({
    focus: () => { arm(); inputRef.current?.focus(); },
    blur: () => inputRef.current?.blur(),
    // Where the capsule is right now, so the dialog closing into it lands on it even if the keyboard moved it.
    measure: (cb) => { const n = wrapRef.current; if (n?.measureInWindow) n.measureInWindow((x, y, width, height) => cb({ x, y, width, height })); },
  }), []);
  const focus = useSharedValue(0);
  const ready = useSharedValue(0);
  const hasText = text.trim().length > 0;
  useEffect(() => { ready.value = withSpring(hasText ? 1 : 0, SPRING.pop); }, [hasText, ready]);
  const capsuleStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 + focus.value * 0.012 }, { scaleY: 1 + focus.value * 0.03 }] }));
  const sendStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, ready.value * 1.4), transform: [{ scale: 0.4 + ready.value * 0.6 }] }));

  const submit = async () => {
    const parsed = parseQuickAdd(text, lists);
    if (!parsed.title || saving) return;
    setSaving(true);
    try {
      await createTodo({
        title: parsed.title,
        due_date: parsed.due_date ?? defaults.due_date,
        due_time: parsed.due_time,
        priority: parsed.priority,
        recurrence: parsed.recurrence,
        list_id: defaults.business_id ? undefined : (parsed.list?.id ?? defaults.list_id),
        business_id: defaults.business_id || undefined,
        labels: [...new Set([...(parsed.labels || []), ...(defaults.labels || [])])],
        deadline_date: parsed.deadline_date,
        duration_minutes: parsed.duration_minutes,
      });
      setText('');
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not add it', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const expand = (files) => {
    const node = wrapRef.current;
    if (!node?.measureInWindow) { onExpand({ rect: null, text, files }); return; }
    node.measureInWindow((x, y, width, height) => {
      onExpand({ rect: { x, y, width, height, radius: height / 2 }, text, files });
      setText('');
      // No blur here: iOS only raises the keyboard from a tap, so this input keeps focus (and the keyboard up)
      // until the dialog's own input takes it over. It lets go once the capsule is back (see below).
    });
  };

  // The paperclip: pick photos or PDFs, then the Quick add dialog opens with them (and anything typed) in it.
  const attach = async () => {
    const files = await pickFiles();
    if (files.length && onExpand) expand(files);
  };
  // Photos or PDFs dropped on the capsule (desktop) open the dialog the same way.
  const [dropping, setDropping] = useState(false);
  useEffect(() => {
    const node = wrapRef.current;
    if (!onExpand || hidden || !node?.addEventListener) return undefined;
    const over = (e) => { if (!dragHasFiles(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; setDropping(true); };
    const leave = () => setDropping(false);
    const drop = (e) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      setDropping(false);
      const files = filesFrom(e.dataTransfer);
      if (files.length) expand(files);
    };
    node.addEventListener('dragover', over);
    node.addEventListener('dragleave', leave);
    node.addEventListener('drop', drop);
    return () => { node.removeEventListener('dragover', over); node.removeEventListener('dragleave', leave); node.removeEventListener('drop', drop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onExpand, hidden, text]);

  // When the dialog closes, let go of any focus the browser put back here.
  useEffect(() => {
    if (!hidden) { armedAt.current = 0; inputRef.current?.blur(); }
  }, [hidden]);

  return (
    // A plain View carries the ref: it is the one that can report its window rect (an animated one cannot on web).
    <View
      ref={wrapRef}
      collapsable={false}
      style={styles.slot}
      dataSet={hidden ? undefined : { buddyFloor: '1' }}
      onTouchStart={hidden ? undefined : arm}
      onPointerDown={hidden ? undefined : arm}
    >
    <Animated.View
      {...glass('capsule')}
      pointerEvents={hidden ? 'none' : 'auto'}
      style={[styles.wrap, hidden && { opacity: 0 }, dropping && styles.dropping, capsuleStyle]}
    >
      <Ionicons name="add-circle" size={24} color={colors.brand[600]} />
      <TextInput
        ref={inputRef}
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        onFocus={() => {
          if (onExpand) {
            if (hidden || Date.now() - armedAt.current > 1500) { inputRef.current?.blur(); return; }
            armedAt.current = 0;
            // Before the keyboard starts: let it cover the page instead of resizing it (the dialog takes over the hold).
            const release = holdKeyboardOverlay();
            setTimeout(release, 4000);
            expand();
            return;
          }
          focus.value = withSpring(1, SPRING.smooth);
        }}
        onBlur={() => { focus.value = withSpring(0, SPRING.smooth); }}
        blurOnSubmit={false}
        placeholder={placeholder || 'New to-do. Try "Call supplier tomorrow 4pm p1"'}
        placeholderTextColor={colors.gray[400]}
        style={styles.input}
        returnKeyType="done"
      />
      {!!onExpand && (
        <AnimatedPressable onPress={attach} haptic="light" scale={0.88} accessibilityLabel="Attach photos or PDFs" style={styles.attach}>
          <Ionicons name="attach" size={21} color={colors.gray[500]} />
        </AnimatedPressable>
      )}
      <Animated.View style={sendStyle} pointerEvents={hasText ? 'auto' : 'none'}>
        <AnimatedPressable onPress={submit} haptic="light" scale={0.88} accessibilityLabel="Add to-do" style={styles.send} {...glass('accent')}>
          <Ionicons name="arrow-up" size={18} color="#fff" />
        </AnimatedPressable>
      </Animated.View>
      {!!onMore && !hasText && (
        <AnimatedPressable onPress={onMore} haptic="light" scale={0.88} accessibilityLabel="More options" style={styles.more}>
          <Ionicons name="options-outline" size={20} color={colors.gray[500]} />
        </AnimatedPressable>
      )}
    </Animated.View>
    </View>
  );
});

export default InlineQuickAdd;

const createStyles = (colors) => StyleSheet.create({
  slot: { width: '100%', maxWidth: 720 },
  wrap: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, width: '100%',
    paddingLeft: spacing.lg, paddingRight: 6, minHeight: 56, borderRadius: 28, backgroundColor: colors.white,
  },
  input: { flex: 1, paddingVertical: 14, fontSize: fontSize.md, letterSpacing: -0.2, color: colors.gray[900], outlineStyle: 'none' },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand[600] },
  more: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginLeft: -48 },
  attach: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dropping: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.brand[500] },
});
