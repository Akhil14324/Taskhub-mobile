import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { glass } from '../../theme/glass';
import { word } from '../../utils/voiceEngine';
import TodoDetailSheet from '../todos/TodoDetailSheet';
import { navigationRef } from '../../navigation/navigationRef';

const PAGE = 30;

/**
 * What the voice assistant just read out or changed, as cards (the server's `show`): each task's name, priority,
 * deadline, status and who has it, with overdue and high-priority work marked, and the task to do first on top
 * with the reason. Labels are in the language being spoken.
 *
 * In the task walk-through (useTaskWalk) the card being explained is highlighted and grows a little (smoothly, and
 * back when its explanation ends) and is scrolled into view. Only one card at a time; no line is drawn under it.
 */
export default function VoiceTaskCards({ show, lang, walk = null }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const refs = useRef(new Map());
  const activeId = walk?.activeId ?? null;
  const [openId, setOpenId] = useState(null); // the original task, opened from its card
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [show]);

  // Keep the task being explained in view, in the middle of the screen.
  useEffect(() => {
    if (activeId == null) return;
    const el = refs.current.get(activeId);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeId]);

  if (!show || (!show.items?.length && !show.in_review?.length && !show.blocked?.length)) return null;
  const w = (k) => word(lang, k);
  // A list's heading in the screen's language: the server says which list it is (`list`), not only its English title.
  const listWord = show.kind === 'tasks' && show.list ? w(`list_${show.list}`) : null;
  const listTitle = listWord && listWord !== `list_${show.list}` ? `${listWord}${show.list_person ? ` · ${show.list_person}` : ''}` : null;
  const kindTitle = { plan: show.active ? w('cards_now') : w('cards_plan'), created: w('cards_created'), changed: w('cards_changed'), about: w('cards_about'), reviews: w('cards_reviews'), task: w('cards_task'), tasks: listTitle }[show.kind];
  // The live top three says how many more wait in the queue; a full plan says how many are open and late.
  const counts = show.kind === 'plan' && show.active
    ? (show.more ? `+${show.more} ${w('in_queue')}` : null)
    : show.kind === 'plan'
    ? [show.open_count ? `${show.open_count} ${w('open')}` : null, show.overdue_count ? `${show.overdue_count} ${w('late')}` : null].filter(Boolean).join(' · ')
    : null;

  // The department (or the Road to opening) these cards come from, in Departments.
  const openDepartments = (departmentId) => {
    const to = show.open_in;
    if (!to) return;
    const id = departmentId || to.departmentId;
    navigationRef.navigate('Departments', { businessId: to.businessId, ...(id ? { departmentId: id } : { view: 'road' }), ts: Date.now() });
  };
  const deadline = show.kind === 'department' ? show.deadline : null;

  const renderCard = (t, i) => {
    const first = show.kind === 'plan' && show.first_id === t.id;
    const tone = t.status === 'done' ? 'green' : t.overdue || t.rework ? 'red' : t.high ? 'amber' : null;
    const active = activeId != null && Number(activeId) === Number(t.id);
    return (
      <Pressable
        key={`${t.id}-${i}`}
        onPress={() => (t.id ? setOpenId(t.id) : openDepartments(t.departmentId))}
        accessibilityRole="button"
        ref={(el) => { if (el) refs.current.set(t.id, el); else refs.current.delete(t.id); }}
        aria-current={active ? 'true' : undefined}
        style={[styles.card, glass('inset'), tone && { borderLeftWidth: 5, borderLeftColor: colors[tone][500] }, first && { borderWidth: 2, borderColor: colors.brand[500] }, active && styles.cardActive]}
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
          {t.status && <Chip text={w(`s_${t.status}`)} color={t.status === 'done' ? colors.green[700] : colors.gray[700]} bg={t.status === 'done' ? colors.green[50] : colors.gray[100]} styles={styles} icon={t.status === 'done' ? 'checkmark-circle' : 'ellipse-outline'} />}
        </View>
        {show.kind === 'department' && !t.assignee ? <Text style={styles.people}>{`${w('responsible')}: ${w('nobody')}`}</Text> : null}
        {(t.assignee || t.given_by || t.department) && (
          <Text style={styles.people} numberOfLines={2}>
            {[t.assignee && `${w(show.kind === 'department' ? 'responsible' : 'with')}: ${t.assignee}`, t.given_by && `${w(show.kind === 'reviews' ? 'reviewer' : 'from')}: ${t.given_by}`, t.department, t.category, t.company].filter(Boolean).join('  ·  ')}
          </Text>
        )}
        {t.waits_for?.length ? <Text style={styles.people}>{`${w('starts_after')}: ${t.waits_for.join(', ')}`}</Text> : null}
        {t.starts ? <Text style={styles.people}>{`${w('expected_start')}: ${niceDate(t.starts, lang)}`}</Text> : null}
        {t.holds_up ? <Text style={styles.people}>{w('holds_up').replace('{n}', t.holds_up)}</Text> : null}
        {first && show.first_why?.length ? <Text style={styles.why}>{show.first_why.join('. ')}</Text> : null}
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
        {t.next_action ? <Text style={styles.people}>{`Next: ${t.next_action}`}</Text> : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.wrap} accessibilityLabel={kindTitle || show.title}>
      <View style={styles.head}>
        <Text style={styles.headText}>{kindTitle || show.title}</Text>
        {counts ? <Text style={styles.headCount}>{counts}</Text> : null}
      </View>
      {deadline ? (
        <Text style={[styles.people, deadline.at_risk && { color: colors.red[700], fontWeight: '700' }]}>
          {`${w('opening_date')}: ${niceDate(deadline.opening_date, lang)}  ·  ${deadline.at_risk ? w('date_at_risk') : w('date_safe')}`}
        </Text>
      ) : null}
      {show.items.slice(0, limit).map((t, i) => (show.grouped && (i === 0 || show.items[i - 1].category !== t.category)
        ? [<Text key={`h-${i}`} style={styles.subHead}>{t.category || 'Needs classification'} · {show.items.filter((x) => x.category === t.category).length}</Text>, renderCard(t, i)]
        : renderCard(t, i)))}
      {show.items.length > limit && (
        <Pressable onPress={() => setLimit((n) => n + PAGE)} accessibilityRole="button" style={{ alignSelf: 'center', padding: spacing.sm }}>
          <Text style={{ fontWeight: '700', color: colors.brand[700] }}>{`Show more (${show.items.length - limit})`}</Text>
        </Pressable>
      )}
      {show.in_review?.length ? (
        <>
          <View style={styles.head}>
            <Text style={styles.subHead}>{w('cards_in_review')}</Text>
          </View>
          {show.in_review.map((t, i) => renderCard(t, show.items.length + i))}
        </>
      ) : null}
      {show.blocked?.length ? (
        <>
          <Text style={styles.subHead}>{w('cards_blocked')}</Text>
          {show.blocked.map((t, i) => renderCard(t, show.items.length + i))}
        </>
      ) : null}
      {show.open_in ? (
        <Pressable onPress={() => openDepartments()} accessibilityRole="button" style={[styles.openIn, glass('button')]}>
          <Ionicons name="open-outline" size={18} color={colors.brand[700]} />
          <Text style={styles.openInText}>{`${w('open_in')}: ${show.open_in.label}`}</Text>
        </Pressable>
      ) : null}
      {openId != null && <TodoDetailSheet todoId={openId} onClose={() => setOpenId(null)} />}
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
  subHead: { fontSize: fontSize.md, fontWeight: '800', color: colors.gray[600], marginTop: spacing.sm },
  headCount: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[500] },
  card: { borderRadius: radius.xl, padding: spacing.md, gap: 6, transform: [{ scale: 1 }], transitionProperty: 'transform, box-shadow, background-color', transitionDuration: '300ms', transitionTimingFunction: 'ease-out' },
  cardActive: { transform: [{ scale: 1.03 }], backgroundColor: colors.brand[50], boxShadow: '0 6px 18px rgba(0,0,0,0.12)', zIndex: 1 },
  openIn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.full, alignSelf: 'center', maxWidth: '100%' },
  openInText: { fontSize: fontSize.md, fontWeight: '700', color: colors.brand[700], flexShrink: 1 },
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
