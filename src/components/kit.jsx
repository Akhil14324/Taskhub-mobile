import { useLang } from '../context/LanguageContext';
import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming, withDelay, interpolateColor } from 'react-native-reanimated';
import useReducedMotion from '../hooks/useReducedMotion';
import { useColors, useTheme } from '../context/ThemeContext';
import { spacing, radius, fontSize, type, PALETTE, BRAND } from '../theme/theme';
import { glass } from '../theme/glass';
import { SPRING } from '../theme/motion';
import AnimatedPressable from './AnimatedPressable';
import SmartImage from './SmartImage';
import { formatDue, formatTime, daysFromToday, RECURRENCE_LABELS } from '../utils/dates';

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------
// Stored colour names (lists, businesses, boards: 'purple', 'orange', 'dark_green', ...) resolve to their
// palette colour; anything unknown is the brand blue.
const LEGACY_COLOR_NAMES = { amber: 'orange', gray: 'grey', teal: 'aquamarine', violet: 'purple' };
export function accent(name) {
  const key = LEGACY_COLOR_NAMES[name] || name;
  return PALETTE[key]?.hex || BRAND;
}

/** Text colour that stays readable on a palette colour (by name or hex). */
export function inkOn(nameOrHex) {
  const hit = PALETTE[LEGACY_COLOR_NAMES[nameOrHex] || nameOrHex]
    || Object.values(PALETTE).find((p) => p.hex.toLowerCase() === String(nameOrHex).toLowerCase());
  return hit ? hit.ink : '#ffffff';
}

/** Translucent tint of a hex colour for backgrounds that work in both themes. */
export function tint(hex, alpha = 0.14) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Priorities: red critical, orange high, amber medium, grey low. The urgent red lifts a little in dark mode
// so it stays readable as text (set by ThemeProvider). darkestRed() is that red, kept by name for callers.
let darkMode = false;
export function setDarkMode(value) { darkMode = !!value; }
export const isDarkMode = () => darkMode;
export const darkestRed = () => (darkMode ? '#FDA29B' : '#B42318');
export const PRIORITY = {
  1: { label: 'Critical', short: 'Critical', get color() { return darkestRed(); } },
  2: { label: 'High', short: 'High', get color() { return darkMode ? '#FF9C66' : '#C4320A'; } },
  3: { label: 'Medium', short: 'Medium', get color() { return darkMode ? '#FEC84B' : '#8A4B08'; } },
  4: { label: 'Low', short: 'Low', color: '#8F94A8' },
};

const AVATAR_COLORS = ['#4F46E5', '#00c875', '#fdab3d', '#a25ddc', '#e2445c', '#579bfc', '#037f4c', '#ff158a', '#5559df', '#7f5347'];

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function colorFor(key) {
  const s = String(key || '');
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

// ---------------------------------------------------------------------------
// Avatars
// ---------------------------------------------------------------------------
export const Avatar = memo(function Avatar({ name, uri, size = 36, online, ring }) {
  const colors = useColors();
  const bg = colorFor(name);
  return (
    <View style={{ width: size, height: size }}>
      {uri ? (
        <SmartImage source={uri} style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }} />
      ) : (
        <View style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: ring ? 2 : 0,
          borderColor: colors.white,
        }}
        >
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: Math.max(10, size * 0.38) }}>{initials(name)}</Text>
        </View>
      )}
      {online && (
        <View style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          width: size * 0.3,
          height: size * 0.3,
          borderRadius: size * 0.15,
          backgroundColor: colors.green[500],
          borderWidth: 2,
          borderColor: colors.white,
        }}
        />
      )}
    </View>
  );
});

export const AvatarStack = memo(function AvatarStack({ people = [], size = 22, max = 3 }) {
  const colors = useColors();
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {shown.map((p, i) => (
        <View key={p.id ?? i} style={{ marginLeft: i === 0 ? 0 : -size * 0.35, borderRadius: size, borderWidth: 1.5, borderColor: colors.white }}>
          <Avatar name={p.name} uri={p.profile_picture} size={size} />
        </View>
      ))}
      {extra > 0 && (
        <Text style={{ marginLeft: 4, fontSize: fontSize.xs, color: colors.gray[500], fontWeight: '600' }}>+{extra}</Text>
      )}
    </View>
  );
});

// ---------------------------------------------------------------------------
// Chips & badges
// ---------------------------------------------------------------------------
export const Chip = memo(function Chip({ label, icon, color, active, onPress, onRemove, small, style }) {
  const colors = useColors();
  const tone = color || colors.brand[600];
  const content = (
    <View {...glass(active ? 'accent' : 'inset')} style={[
      chipStyles.chip,
      small && chipStyles.small,
      {
        backgroundColor: active ? tone : tint(tone.startsWith('#') ? tone : BRAND, 0.12),
        borderColor: active ? tone : 'transparent',
      },
      !onPress && { borderRadius: radius.sm },
      style,
    ]}
    >
      {icon && <Ionicons name={icon} size={small ? 12 : 14} color={active ? '#fff' : tone} />}
      <Text style={[chipStyles.label, small && chipStyles.labelSmall, { color: active ? '#fff' : tone }]} numberOfLines={1}>{label}</Text>
      {onRemove && (
        <AnimatedPressable onPress={onRemove} hitSlop={8}>
          <Ionicons name="close" size={14} color={active ? '#fff' : tone} />
        </AnimatedPressable>
      )}
    </View>
  );
  if (!onPress) return content;
  return <AnimatedPressable onPress={onPress} haptic="light">{content}</AnimatedPressable>;
});

const chipStyles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  small: { paddingHorizontal: 8, paddingVertical: 3 },
  label: { fontSize: fontSize.sm, fontWeight: '600', maxWidth: 180, letterSpacing: -0.1 },
  labelSmall: { fontSize: 11 },
});

/** Due date chip: red when overdue, orange today, darker grey tomorrow, grey after. */
export const DueChip = memo(function DueChip({ date, time, recurrence, done, compact }) {
  const colors = useColors();
  if (!date) return null;
  const diff = daysFromToday(date);
  const color = done ? colors.gray[400]
    : diff < 0 ? darkestRed()
      : diff === 0 ? PRIORITY[2].color
        : diff === 1 ? colors.gray[600]
          : colors.gray[500];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Ionicons name={recurrence ? 'repeat' : 'calendar-clear-outline'} size={compact ? 11 : 12} color={color} />
      <Text style={{ fontSize: compact ? 11 : 12, color, fontWeight: '500' }}>
        {formatDue(date)}{time ? ` ${formatTime(time)}` : ''}
      </Text>
      {recurrence && !compact && (
        <Text style={{ fontSize: 11, color: colors.gray[400] }}>· {RECURRENCE_LABELS[recurrence]}</Text>
      )}
    </View>
  );
});

export const PriorityFlag = memo(function PriorityFlag({ priority, size = 14 }) {
  if (!priority || priority === 4) return null;
  return <Ionicons name="flag" size={size} color={PRIORITY[priority].color} />;
});

// ---------------------------------------------------------------------------
// Animated Todoist-style checkbox
// ---------------------------------------------------------------------------
export const TodoCheckbox = memo(function TodoCheckbox({ checked, priority = 4, onPress, size = 22 }) {
  const colors = useColors();
  const reduced = useReducedMotion();
  const tone = PRIORITY[priority]?.color || PRIORITY[4].color;
  const fill = useSharedValue(checked ? 1 : 0);
  const pop = useSharedValue(1);      // the body squashes in, then springs past 1 and settles
  const mark = useSharedValue(checked ? 1 : 0); // the tick draws in with its own spring
  const burst = useSharedValue(1);    // one ring that expands off the box and fades
  const shown = useRef(null); // the state the animation last played for

  // Play the state change. Called on press (before React re-renders the whole list, so the first frame is
  // never held up by that work) and again from the effect, which is a no-op when it already played.
  const play = useCallback((next) => {
    const first = shown.current === null;
    if (shown.current === next) return;
    shown.current = next;
    fill.value = withTiming(next ? 1 : 0, { duration: 160 });
    if (first || reduced) {
      mark.value = next ? 1 : 0;
      return;
    }
    if (next) {
      pop.value = 0.74;
      pop.value = withSpring(1, SPRING.pop);
      mark.value = 0;
      mark.value = withSpring(1, SPRING.pop);
      burst.value = 0;
      burst.value = withTiming(1, { duration: 560 });
    } else {
      mark.value = withTiming(0, { duration: 120 });
    }
  }, [fill, pop, mark, burst, reduced]);

  useEffect(() => { play(!!checked); }, [checked, play]);

  // If the press did not end up changing `checked` (refused, or it only opened the task), settle back.
  const settle = useRef(null);
  const press = useCallback((e) => {
    clearTimeout(settle.current);
    if (onPress) {
      play(!checked);
      settle.current = setTimeout(() => play(!!checkedRef.current), 900);
    }
    onPress?.(e);
  }, [onPress, play, checked]);
  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  useEffect(() => () => clearTimeout(settle.current), []);

  const open = tint(tone, priority === 4 ? 0 : 0.1);
  const done = colors.green[500];
  const boxStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(fill.value, [0, 1], [open, done]),
    borderColor: interpolateColor(fill.value, [0, 1], [tone, done]),
    transform: [{ scale: pop.value }],
  }));
  const checkStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, mark.value * 1.6),
    transform: [{ scale: 0.3 + mark.value * 0.7 }, { rotate: (1 - mark.value) * -24 + 'deg' }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: (1 - burst.value) * 0.55,
    transform: [{ scale: 1 + burst.value * 1.1 }],
  }));

  return (
    <AnimatedPressable onPress={press} haptic="medium" hitSlop={10} scale={0.9} accessibilityRole="checkbox" accessibilityState={{ checked: !!checked }} accessibilityLabel={checked ? 'Mark as not done' : 'Mark as done'}>
      <Animated.View style={[{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
      }, boxStyle]}
      >
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', top: -2, left: -2, width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: tone }, ringStyle]}
        />
        <Animated.View style={checkStyle}>
          <Ionicons name="checkmark" size={size * 0.7} color={colors.white} />
        </Animated.View>
      </Animated.View>
    </AnimatedPressable>
  );
});

// ---------------------------------------------------------------------------
// Buttons / layout bits
// ---------------------------------------------------------------------------
export function Fab({ onPress, icon = 'add', bottom = 24, color, label }) {
  const { theme } = useTheme();
  const enter = useSharedValue(0);
  useEffect(() => {
    enter.value = withDelay(100, withSpring(1, SPRING.sheet));
  }, [enter]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, enter.value * 1.5), transform: [{ scale: 0.6 + enter.value * 0.4 }] }));
  const bg = color || BRAND;
  return (
    <Animated.View style={[{ position: 'absolute', right: spacing.xl, bottom }, style]}>
      <AnimatedPressable
        onPress={onPress}
        haptic="medium"
        scale={0.92}
        {...glass('accent')}
        style={{
          height: 56,
          minWidth: 56,
          paddingHorizontal: label ? spacing.xl : 0,
          borderRadius: 28,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: spacing.sm,
          shadowColor: bg,
          shadowOpacity: 0.4,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <Ionicons name={icon} size={28} color="#fff" />
        {label && <Text style={{ color: '#fff', fontWeight: '700', fontSize: fontSize.md }}>{label}</Text>}
      </AnimatedPressable>
    </Animated.View>
  );
}

// Plain words for icons that have no label of their own (hover text on desktop, screen readers everywhere).
const ICON_WORDS = {
  search: 'Search', close: 'Close', 'ellipsis-horizontal': 'More options', 'ellipsis-vertical': 'More options', add: 'Add',
  'create-outline': 'Edit', 'trash-outline': 'Delete', 'send': 'Send', 'paper-plane-outline': 'Send', 'arrow-back': 'Back',
  'chevron-back': 'Back', 'moon-outline': 'Dark mode', 'sunny-outline': 'Light mode', 'notifications-outline': 'Notifications',
  'filter-outline': 'Filter', 'funnel-outline': 'Filter', 'share-outline': 'Share', 'copy-outline': 'Copy', 'attach': 'Attach a file',
};

export function IconButton({ icon, onPress, color, size = 22, badge, style, accessibilityLabel }) {
  const colors = useColors();
  const word = accessibilityLabel || ICON_WORDS[icon] || ICON_WORDS[String(icon).replace(/-outline$/, '')];
  return (
    <AnimatedPressable
      onPress={onPress}
      haptic="light"
      hitSlop={6}
      accessibilityLabel={word}
      dataSet={word ? { tip: word } : undefined}
      style={[{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <Ionicons name={icon} size={size} color={color || colors.gray[600]} />
      {badge > 0 && (
        <View style={{
          position: 'absolute', top: 4, right: 2, minWidth: 16, height: 16, borderRadius: 8,
          backgroundColor: colors.red[500], alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
        }}
        >
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

/**
 * Splits text into plain runs and @mentions: [{ text, mention }]. A mention starts the text or follows a
 * space (so an e-mail address is not one). No lookbehind: older iPhone Safari cannot parse it.
 */
export function splitMentions(text) {
  const parts = String(text || '').split(/(@[A-Za-z0-9._-]{2,30})/g);
  const out = [];
  parts.forEach((part, i) => {
    if (!part) return;
    const prev = parts[i - 1];
    const mention = i % 2 === 1 && (i === 1 ? parts[0] === '' || /\s$/.test(parts[0]) : /\s$/.test(prev || ''));
    const last = out[out.length - 1];
    if (!mention && last && !last.mention) last.text += part;
    else out.push({ text: part, mention });
  });
  return out;
}

/**
 * Text with @mentions picked out in brand red on a light red tint, so a tagged person is obvious at a
 * glance. Use inside a <Text> (it returns nested Text runs).
 */
/** Person-typed text shown in the viewer's language (Telugu for people who use it; unchanged in English). */
export function Tr({ children }) {
  const { tr } = useLang();
  return typeof children === 'string' ? tr(children) : children;
}

export function MentionText({ text, style }) {
  const colors = useColors();
  const { tr } = useLang();
  text = tr(text);
  const runs = splitMentions(text);
  if (!runs.some((r) => r.mention)) return text;
  return runs.map((r, i) => (r.mention
    ? <Text key={i} style={[{ color: colors.brand[700], backgroundColor: colors.brand[100], borderRadius: 4, fontWeight: '700' }, style]}>{r.text}</Text>
    : r.text));
}

export function SectionHeader({ title, count, right, color, style, icon }) {
  const colors = useColors();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.lg, paddingBottom: spacing.sm }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        {!!icon && <Ionicons name={icon} size={16} color={color || colors.brand[600]} />}
        <Text style={{ ...type.headline, fontSize: fontSize.md, color: color || colors.gray[800] }}>{title}</Text>
        {count !== undefined && <Text style={{ ...type.caption, color: colors.gray[500] }}>{count}</Text>}
      </View>
      {right}
    </View>
  );
}

/** Friendly empty state with a bouncing icon. */
export function EmptyHero({ icon = 'sparkles', title, message, color, action, onRetry }) {
  const colors = useColors();
  // A screen that failed to load: try again by itself when the connection or the tab comes back (and twice on a
  // timer), and always offer a button, so a slow start never leaves a module blank until the user reloads.
  const retryRef = useRef(onRetry);
  retryRef.current = onRetry;
  useEffect(() => {
    if (!onRetry || typeof window === 'undefined' || !window.addEventListener) return undefined;
    let tries = 0;
    const go = () => retryRef.current?.();
    const timer = setInterval(() => { if (tries++ < 2) go(); else clearInterval(timer); }, 5000);
    const onVisible = () => { if (document.visibilityState === 'visible') go(); };
    window.addEventListener('online', go);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', go);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [!!onRetry]); // eslint-disable-line react-hooks/exhaustive-deps
  const bounce = useSharedValue(0.6);
  useEffect(() => {
    bounce.value = withSpring(1, SPRING.pop);
  }, [bounce]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: bounce.value }], opacity: Math.min(1, bounce.value) }));
  const tone = color || colors.brand[500];
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.xxxl, paddingHorizontal: spacing.xl }}>
      <Animated.View {...glass('card')} style={[{
        width: 88, height: 88, borderRadius: 44, backgroundColor: tint(tone.startsWith('#') ? tone : BRAND, 0.14),
        alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg,
      }, iconStyle]}
      >
        <Ionicons name={icon} size={40} color={tone} />
      </Animated.View>
      {!!title && <Text style={{ ...type.title, fontSize: fontSize.xl, color: colors.gray[900], textAlign: 'center' }}>{title}</Text>}
      {!!message && <Text style={{ fontSize: fontSize.base, color: colors.gray[500], textAlign: 'center', marginTop: spacing.xs, lineHeight: 20 }}>{message}</Text>}
      {action && <View style={{ marginTop: spacing.lg }}>{action}</View>}
      {!!onRetry && (
        <AnimatedPressable onPress={() => retryRef.current?.()} accessibilityRole="button" accessibilityLabel="Try again"
          style={{ marginTop: spacing.lg, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm + 2, borderRadius: radius.full || 999, backgroundColor: colors.brand[600] }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: fontSize.base }}>Try again</Text>
        </AnimatedPressable>
      )}
    </View>
  );
}

/** Circular progress ring built from two half-circles (no SVG needed). */
export function ProgressRing({ percent = 0, size = 44, stroke = 5, color, children }) {
  const colors = useColors();
  const tone = color || colors.brand[600];
  const p = Math.max(0, Math.min(100, percent));
  const deg = (p / 100) * 360;
  const half = size / 2;
  const styles = useMemo(() => ({
    base: { width: size, height: size, borderRadius: half, borderWidth: stroke, borderColor: colors.gray[200], position: 'absolute' },
    halfWrap: { width: half, height: size, position: 'absolute', overflow: 'hidden' },
    halfCircle: { width: size, height: size, borderRadius: half, borderWidth: stroke, borderColor: tone, position: 'absolute' },
  }), [size, half, stroke, colors.gray, tone]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={styles.base} />
      {/* right half */}
      <View style={[styles.halfWrap, { left: half }]}>
        <View style={[styles.halfCircle, {
          left: -half,
          borderLeftColor: 'transparent',
          borderBottomColor: 'transparent',
          transform: [{ rotate: `${Math.min(deg, 180) - 135}deg` }],
          opacity: p > 0 ? 1 : 0,
        }]}
        />
      </View>
      {/* left half */}
      <View style={[styles.halfWrap, { left: 0 }]}>
        <View style={[styles.halfCircle, {
          left: 0,
          borderRightColor: 'transparent',
          borderTopColor: 'transparent',
          transform: [{ rotate: `${Math.max(deg - 180, 0) - 135}deg` }],
          opacity: p > 50 ? 1 : 0,
        }]}
        />
      </View>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------------------
// List icons. A list stores one of these keys in its `emoji` column (older lists may still hold an
// emoji character; those fall back to the plain list icon so no emoji is ever drawn).
// ---------------------------------------------------------------------------
export const LIST_ICONS = [
  'list', 'home', 'briefcase', 'cart', 'cash', 'construct', 'restaurant', 'medkit', 'laptop', 'call', 'flag', 'star',
];

export function listIconName(list) {
  const key = list?.emoji;
  return LIST_ICONS.includes(key) ? key : 'list';
}

export function ListGlyph({ list, size = 14, color }) {
  const colors = useColors();
  return <Ionicons name={listIconName(list)} size={size} color={color || colors.gray[500]} />;
}
