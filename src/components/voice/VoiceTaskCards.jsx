import { useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { glass } from '../../theme/glass';
import { word } from '../../utils/voiceEngine';

/**
 * What the voice assistant just read out or changed, as cards (the server's `show`): each task's name, priority,
 * deadline, status and who has it, with overdue and high-priority work marked, and the task to do first on top
 * with the reason. Labels are in the language being spoken.
 *
 * In the task walk-through (useTaskWalk) the card being explained is highlighted, shows what is being said with a
 * progress bar that follows the playback, and is scrolled into view; a tap on a card explains that task again.
 */
export default function VoiceTaskCards({ show, lang, walk = null }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const refs = useRef(new Map());
  const activeId = walk?.activeId ?? null;

  // Keep the task being explained in view, in the middle of the screen.
  useEffect(() => {
    if (activeId == null) return;
    const el = refs.current.get(activeId);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeId]);

  if (!show || !show.items?.length) return null;
  const w = (k) => word(lang, k);
  const kindTitle = { plan: w('cards_plan'), created: w('cards_created'), changed: w('cards_changed'), about: w('cards_about'), reviews: w('cards_reviews') }[show.kind];
  const counts = show.kind === 'plan'
    ? [show.open_count ? `${show.open_count} ${w('open')}` : null, show.overdue_count ? `${show.overdue_count} ${w('late')}` : null].filter(Boolean).join(' · ')
    : null;

  return (
    <View style={styles.wrap} accessibilityLabel={kindTitle || show.title}>
      <View style={styles.head}>
        <Text style={styles.headText}>{kindTitle || show.title}</Text>
        {counts ? <Text style={styles.headCount}>{counts}</Text> : null}
      </View>
      {show.items.map((t, i) => {
        const first = show.kind === 'plan' && show.first_id === t.id;
        const tone = t.status === 'done' ? 'green' : t.overdue || t.rework ? 'red' : t.high ? 'amber' : null;
        const active = activeId != null && Number(activeId) === Number(t.id);
        const canReplay = !!walk && walk.hasTask(t.id);
        return (
          <Pressable
            key={`${t.id}-${i}`}
            ref={(el) => { if (el) refs.current.set(t.id, el); else refs.current.delete(t.id); }}
            onPress={canReplay ? () => walk.playTask(t.id) : undefined}
            disabled={!canReplay}
            accessibilityRole={canReplay ? 'button' : undefined}
            accessibilityLabel={canReplay ? `${t.title}. ${w('hear_again')}` : undefined}
            aria-current={active ? 'true' : undefined}
            style={[styles.card, glass('inset'), tone && { borderLeftWidth: 5, borderLeftColor: colors[tone][500] }, first && { borderWidth: 2, borderColor: colors.brand[500] },
              active && styles.cardActive, walk?.active && !active && styles.cardDim]}
          >
            {first && (
              <View style={styles.firstRow}>
                <Ionicons name="flag" size={16} color={colors.brand[600]} />
                <Text style={styles.firstText}>{w('first')}</Text>
              </View>
            )}
            <View style={styles.titleRow}>
              {t.ref ? <Text style={styles.ref}>{t.ref}</Text> : null}
              <Text style={styles.title} numberOfLines={3}>{t.title}</Text>
            </View>
            <View style={styles.chips}>
              {t.overdue && <Chip text={w('overdue')} color={colors.red[600]} bg={colors.red[50]} styles={styles} icon="alert-circle" />}
              {t.rework && <Chip text={w('sent_back')} color={colors.red[600]} bg={colors.red[50]} styles={styles} icon="arrow-undo" />}
              {t.priority_name && <Chip text={w(`p_${t.priority_name}`)} color={t.high ? colors.amber[700] : colors.gray[700]} bg={t.high ? colors.amber[50] : colors.gray[100]} styles={styles} icon="flag-outline" />}
              {t.due ? (
                <Chip text={`${t.due_today ? w('today') : niceDate(t.due, lang)}${t.due_time ? ` ${t.due_time}` : ''}`} color={t.overdue ? colors.red[600] : colors.gray[700]} bg={colors.gray[100]} styles={styles} icon="calendar-outline" />
              ) : show.kind !== 'reviews' ? <Chip text={w('no_date')} color={colors.gray[500]} bg={colors.gray[100]} styles={styles} icon="calendar-outline" /> : null}
              {t.blocked && t.status !== 'done' && <Chip text={w('waiting')} color={colors.purple[700]} bg={colors.purple[50]} styles={styles} icon="hourglass-outline" />}
              {t.status && <Chip text={w(`s_${t.status}`)} color={t.status === 'done' ? colors.green[700] : colors.gray[700]} bg={t.status === 'done' ? colors.green[50] : colors.gray[100]} styles={styles} icon={t.status === 'done' ? 'checkmark-circle' : 'ellipse-outline'} />}
            </View>
            {(t.assignee || t.given_by) && (
              <Text style={styles.people} numberOfLines={2}>
                {[t.assignee && `${w('with')}: ${t.assignee}`, t.given_by && `${w(show.kind === 'reviews' ? 'reviewer' : 'from')}: ${t.given_by}`, t.company].filter(Boolean).join('  ·  ')}
              </Text>
            )}
            {first && show.first_why?.length && !(walk && walk.hasTask(t.id)) ? <Text style={styles.why}>{show.first_why.join('. ')}</Text> : null}
            {t.feedback ? <Text style={styles.feedback}>{`${w('feedback')}: ${t.feedback}`}</Text> : null}
            {t.notes ? <Text style={styles.notes} numberOfLines={4}>{t.notes}</Text> : null}
            {t.steps?.length ? (
              <View style={{ gap: 2 }}>
                {t.steps.slice(0, 6).map((st, j) => (
                  <View key={j} style={styles.step}>
                    <Ionicons name={st.done ? 'checkbox' : 'square-outline'} size={16} color={st.done ? colors.green[600] : colors.gray[500]} />
                    <Text style={styles.stepText} numberOfLines={1}>{st.title}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {active && (
              <View style={styles.speaking} accessibilityLiveRegion="polite">
                <View style={styles.speakingHead}>
                  <Ionicons name={walk.state === 'paused' ? 'pause' : 'volume-high'} size={16} color={colors.brand[700]} />
                  <Text style={styles.speakingLabel}>{w(walk.state === 'paused' ? 'paused' : 'explaining')}</Text>
                </View>
                {walk.activeText ? <Text style={styles.speakingText}>{walk.activeText}</Text> : null}
                <View style={styles.track} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(walk.progress * 100)}>
                  <View style={[styles.bar, { width: `${Math.round(Math.min(1, Math.max(0, walk.progress)) * 1000) / 10}%` }]} />
                </View>
              </View>
            )}
            {!active && canReplay && walk.state === 'done' ? (
              <View style={styles.replayRow}>
                <Ionicons name="volume-medium-outline" size={15} color={colors.gray[500]} />
                <Text style={styles.replayText}>{w('hear_again')}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function Chip({ text, color, bg, icon, styles }) {
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      {icon ? <Ionicons name={icon} size={14} color={color} /> : null}
      <Text style={[styles.chipText, { color }]}>{text}</Text>
    </View>
  );
}

const BCP_DATE = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN', ta: 'ta-IN', kn: 'kn-IN', ml: 'ml-IN', mr: 'mr-IN', bn: 'bn-IN', gu: 'gu-IN', pa: 'pa-IN', od: 'or-IN' };
function niceDate(ymd, lang) {
  try {
    return new Date(`${ymd}T12:00:00`).toLocaleDateString(BCP_DATE[lang] || 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  } catch {
    return ymd;
  }
}

const createStyles = (colors) => StyleSheet.create({
  wrap: { width: '100%', gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: 2 },
  headText: { fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[900] },
  headCount: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[500] },
  card: { borderRadius: radius.xl, padding: spacing.md, gap: 6, transitionProperty: 'opacity, box-shadow, transform', transitionDuration: '250ms' },
  cardActive: { borderWidth: 2.5, borderColor: colors.brand[500], backgroundColor: colors.brand[50], boxShadow: '0 6px 22px rgba(0,0,0,0.14)', transform: [{ scale: 1.01 }] },
  cardDim: { opacity: 0.62 },
  speaking: { gap: 6, marginTop: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.brand[100] },
  speakingHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  speakingLabel: { fontSize: fontSize.sm, fontWeight: '800', color: colors.brand[700], textTransform: 'uppercase', letterSpacing: 0.4 },
  speakingText: { fontSize: fontSize.md, lineHeight: 24, color: colors.gray[900] },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.brand[100], overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.brand[600] },
  replayRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  replayText: { fontSize: fontSize.sm, color: colors.gray[500], fontWeight: '600' },
  firstRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  firstText: { fontSize: fontSize.sm, fontWeight: '800', color: colors.brand[700], textTransform: 'uppercase', letterSpacing: 0.4 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  ref: { minWidth: 26, height: 26, borderRadius: 13, textAlign: 'center', lineHeight: 26, fontSize: fontSize.sm, fontWeight: '800', color: colors.gray[700], backgroundColor: colors.gray[100] },
  title: { flex: 1, fontSize: fontSize.lg, fontWeight: '700', color: colors.gray[900], lineHeight: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 28, borderRadius: radius.full },
  chipText: { fontSize: fontSize.sm, fontWeight: '700' },
  people: { fontSize: fontSize.sm, color: colors.gray[600] },
  why: { fontSize: fontSize.md, color: colors.brand[700], lineHeight: 22 },
  feedback: { fontSize: fontSize.md, color: colors.red[700], lineHeight: 22 },
  notes: { fontSize: fontSize.md, color: colors.gray[700], lineHeight: 22 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepText: { flex: 1, fontSize: fontSize.sm, color: colors.gray[700] },
});
