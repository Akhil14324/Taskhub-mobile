import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView, Platform, Pressable, Animated } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useTodos } from '../../context/TodoContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';
import BottomSheet from '../BottomSheet';
import { SlideGroup, SlideItem } from '../SlideGroup';
import useIsDesktop from '../../hooks/useBreakpoint';
import DueDatePicker from '../DueDatePicker';
import MentionSuggestions from '../MentionSuggestions';
import { Chip, PRIORITY, Avatar, splitMentions } from '../kit';
import useDirectory, { filterPeople } from '../../hooks/useDirectory';
import {
  parseQuickAdd, detectDelegate, activeMentionQuery, completeMention, activeLabelQuery, completeLabel, removeLabelToken,
} from '../../utils/quickAdd';
import { formatDue, formatTime, RECURRENCE_LABELS } from '../../utils/dates';
import { DURATION_PRESETS, formatDuration } from '../../utils/todoMeta';
import { showToast, emit } from '../../utils/events';
import useVoiceInput from '../../hooks/useVoiceInput';
import VoiceLive from '../VoiceLive';
import autoGrow, { virtualKeyboardUp } from '../../utils/autoGrow';
import { useLang } from '../../context/LanguageContext';
import useAi from '../../hooks/useAi';
import AiTasksSheet from './AiTasksSheet';
import QuickAddPlacement, { useSuggestion } from '../departments/QuickAddPlacement';
import useStructure, { placeName } from '../departments/useStructure';
import api from '../../api/client';
import { firstName } from '../../utils/names';
import { useQuickAttachments, QuickAttachmentStrip } from './QuickAttachments';
import { pickFiles, filesFrom, dragHasFiles } from '../../utils/attachFiles';

// One example at a time, on a single line: the current one slides up and out while the next rises in from below.
const EXAMPLES = [
  'e.g. Call supplier tomorrow 4pm p1',
  'Send the quote friday p1',
  'Ask ravi to send the invoice friday',
  'Water the plants every day',
  'Prepare the deck for monday #Work',
];
function RotatingHint({ color, textStyle }) {
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState(null);
  const t = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const id = setInterval(() => {
      setI((cur) => {
        setPrev(cur);
        t.setValue(0);
        Animated.timing(t, { toValue: 1, duration: 380, useNativeDriver: false }).start(() => setPrev(null));
        return (cur + 1) % EXAMPLES.length;
      });
    }, 3200);
    return () => clearInterval(id);
  }, [t]);
  const line = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center', overflow: 'hidden' };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' }}>
      {prev !== null && (
        <Animated.View style={[line, { opacity: t.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -16] }) }] }]}>
          <Text numberOfLines={1} style={[textStyle, { color }]}>{EXAMPLES[prev]}</Text>
        </Animated.View>
      )}
      <Animated.View style={[line, { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
        <Text numberOfLines={1} style={[textStyle, { color }]}>{EXAMPLES[i]}</Text>
      </Animated.View>
    </View>
  );
}

const RECURRENCE_ORDER = [null, 'daily', 'weekdays', 'weekly', 'monthly'];

/**
 * Quick add. Type naturally: dates, times, p1 to p4, #List, @person, +label, "for 2h" (estimate),
 * "{15 oct}" (deadline) and "every day" are recognised and shown as chips. Enter adds and keeps the
 * sheet open for the next one. Everything rarely needed sits behind "More".
 *
 * It adds either a personal to-do or, when a business is chosen, work for that business: set directly
 * by someone who manages it, otherwise sent as a proposal for review.
 * `defaults` may carry due_date, list_id, section_id, parent_id (a sub-task), business_id, department_id, assign_to.
 */
export default function QuickAddSheet({ visible, onClose, defaults = {}, initialText = '', initialFiles = null, origin = null, getOrigin, onMorphStart, onClosed }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();
  const { lists, businesses, labels: knownLabels, createTodo, fetchAssignees } = useTodos();
  const { people } = useDirectory();
  const inputRef = useRef(null);
  // The title box fits its text exactly: one line when short, one more line each time the text wraps or a new line
  // is typed (the dialog follows it). Web only: the DOM textarea is measured, never given a fixed height.
  const fitInput = () => {
    const el = inputRef.current;
    if (!el || !el.style || typeof el.scrollHeight !== 'number') return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  };
  const desktop = useIsDesktop();
  const { lang } = useLang();
  const voice = useVoiceInput({ lang: lang === 'te' ? 'te-IN' : 'en-IN', onFinish: () => inputRef.current?.focus() });
  const { listening, live, levels } = voice;
  const ai = useAi();
  const [splitOpen, setSplitOpen] = useState(false);
  const [photo, setPhoto] = useState(null);
  const pickPhoto = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => { if (input.files && input.files[0]) setPhoto(input.files[0]); };
    input.click();
  };
  // Who this person usually gives work to, as one-tap suggestions.
  const [usual, setUsual] = useState([]);
  useEffect(() => {
    if (!visible) return;
    api.get('/plan/defaults', { __skipOops: true }).then((r) => setUsual(r.data.assignees || [])).catch(() => {});
  }, [visible]);
  // Single: one to-do (Enter adds it). Multiple: one to-do per line (Enter adds a line on a touch keyboard).
  const [multi, setMultiState] = useState(() => { try { return localStorage.getItem('quickadd:multi') === '1'; } catch { return false; } });
  const setMulti = (v) => { setMultiState(v); try { localStorage.setItem('quickadd:multi', v ? '1' : '0'); } catch { /* private mode */ } };
  const submitNext = useRef(false);
  const [delegateOff, setDelegateOff] = useState(false);
  // Photos and PDFs for the new task: kept here until it exists, then uploaded to it (see QuickAttachments).
  const att = useQuickAttachments({ visible });
  const [dragging, setDragging] = useState(false);
  const attach = async () => {
    if (multi) { showToast({ message: 'Switch to Single to attach files to a task', icon: 'attach' }); return; }
    att.add(await pickFiles());
  };

  const [text, setText] = useState('');
  const [notes, setNotes] = useState('');
  const [steps, setSteps] = useState([]); // sub-tasks typed together with the new to-do
  // Explicit picks from the buttons win over what the parser finds; `false` = cleared.
  const [override, setOverride] = useState({});
  const [extraLabels, setExtraLabels] = useState([]);
  const [dateOpen, setDateOpen] = useState(false);
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState(null); // 'priority' | 'where' | 'label' | 'more' | 'assignee' | null
  // The person made accountable for a personal to-do (must be one of the @mentioned); others just share it.
  const [assignId, setAssignId] = useState(null);
  const [bizAssignee, setBizAssignee] = useState(null); // user id, null = open to the business
  const [bizPeople, setBizPeople] = useState([]);
  const [review, setReview] = useState(null); // null = server default
  // "Assign": a personal to-do handed to someone below me. It goes to their list and stays off mine.
  const [giveTo, setGiveTo] = useState(null);
  const [giveQuery, setGiveQuery] = useState('');

  const isSubtask = !!defaults.parent_id;
  const businessId = override.business_id !== undefined ? override.business_id : (defaults.business_id ?? null);
  const business = businesses.find((b) => b.id === businessId) || null;
  // Business & department: { business_id (label of a personal to-do), department_id }. A step follows its task.
  const { structure } = useStructure(visible && !isSubtask);
  const [place, setPlace] = useState({ business_id: null, department_id: null });
  // Added from inside a department: it starts there.
  useEffect(() => { setPlace({ business_id: null, department_id: (businessId === defaults.business_id && defaults.department_id) || null }); }, [visible, businessId]);
  const placeFields = () => (isSubtask ? {} : {
    department_id: place.department_id || undefined,
    class_business_id: !businessId && place.business_id ? place.business_id : undefined,
  });

  useEffect(() => {
    if (visible) {
      setText(initialText || '');
      setNotes('');
      setSteps([]);
      setOverride({});
      setExtraLabels(defaults.labels || []);
      setAssignId(null);
      setBizAssignee(defaults.assign_to ?? null);
      setReview(null);
      setGiveTo(null);
      setGiveQuery('');
      setDelegateOff(false);
      setMenu(null);
      att.reset(initialFiles);
      // Take focus as soon as the input exists, never after the animation: iOS refuses to raise the keyboard
      // outside a tap, but it keeps it up while focus moves from the capsule's input to this one. Retried
      // because the sheet mounts its content a beat after `visible` flips.
      const timers = [0, 40, 100, 200, 350, 600].map((ms) => setTimeout(() => {
        const el = inputRef.current;
        if (el && !(Platform.OS === 'web' && typeof document !== 'undefined' && document.activeElement === el)) el.focus();
      }, ms));
      return () => timers.forEach(clearTimeout);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialText, initialFiles]);

  // Paste a screenshot (Ctrl+V / Cmd+V) or drop photos and PDFs anywhere while the dialog is open. A paste that
  // carries text (cells copied from Excel also carry a picture) stays a text paste.
  const addFiles = att.add;
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || typeof document === 'undefined') return undefined;
    const refuse = () => showToast({ message: 'Switch to Single to attach files to a task', icon: 'attach' });
    const onPaste = (e) => {
      const files = filesFrom(e.clipboardData);
      if (!files.length || (e.clipboardData?.getData('text/plain') || '').trim()) return;
      e.preventDefault();
      e.stopPropagation();
      if (multi) refuse(); else addFiles(files);
    };
    let depth = 0;
    const onEnter = (e) => { if (!dragHasFiles(e)) return; depth += 1; setDragging(true); };
    const onOver = (e) => { if (!dragHasFiles(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; };
    const onLeave = (e) => { if (!dragHasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const onDrop = (e) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      setDragging(false);
      if (multi) refuse(); else addFiles(filesFrom(e.dataTransfer));
    };
    const events = [['paste', onPaste], ['dragenter', onEnter], ['dragover', onOver], ['dragleave', onLeave], ['drop', onDrop]];
    events.forEach(([n, f]) => document.addEventListener(n, f, true));
    return () => { events.forEach(([n, f]) => document.removeEventListener(n, f, true)); setDragging(false); };
  }, [visible, multi, addFiles]);

  // People business work can be given to.
  useEffect(() => {
    setBizPeople([]);
    if (!visible || !businessId) return;
    fetchAssignees(businessId).then(setBizPeople).catch(() => setBizPeople([]));
  }, [visible, businessId, fetchAssignees]);

  // "ask Ravi to send the invoice friday": the person it is for, and the task without the instruction.
  // Single: newlines fold into spaces. Multiple: one to-do per line, and the chips below read the first line.
  const lineList = useMemo(() => (multi ? text.split('\n').map((t) => t.trim()).filter(Boolean) : []), [multi, text]);
  const flat = multi ? (lineList[0] || '') : text.replace(/\s*\n\s*/g, ' ');
  const delegate = useMemo(
    () => (delegateOff || isSubtask || multi ? null : detectDelegate(flat, businessId ? bizPeople : people, user?.id)),
    [flat, multi, delegateOff, isSubtask, businessId, bizPeople, people, user]
  );
  const parsed = useMemo(() => {
    const out = parseQuickAdd(delegate ? delegate.rest : flat, lists);
    if (delegate && out.title) out.title = out.title.charAt(0).toUpperCase() + out.title.slice(1);
    return out;
  }, [flat, delegate, lists]);
  const pick = (key, fallback) => (override[key] === false ? null : override[key] ?? parsed[key] ?? fallback ?? null);
  const dueDate = pick('due_date', defaults.due_date);
  const dueTime = dueDate ? pick('due_time') : null;
  const priority = pick('priority', 4);
  const recurrence = pick('recurrence');
  const deadline = pick('deadline_date');
  const deadlineTime = deadline ? pick('deadline_time') : null;
  const duration = pick('duration_minutes');
  const listId = businessId || giveTo ? null : (override.list_id !== undefined ? override.list_id : (parsed.list?.id ?? defaults.list_id ?? null));
  const list = lists.find((l) => l.id === listId);
  // A default section only applies while the list is still the default one.
  const sectionId = (listId ?? null) === (defaults.list_id ?? null) ? defaults.section_id ?? null : null;
  const allLabels = [...new Set([...parsed.labels, ...extraLabels])];

  const mentionQuery = activeMentionQuery(text);
  const canSend = multi ? lineList.length > 0 : !!parsed.title;
  // Short enough for a chip: a business task shows only the department, its business is already picked above.
  const placeChip = (labelId, departmentId) => {
    const name = placeName(structure, businessId || labelId, departmentId);
    return businessId ? name.split(' › ')[1] || name : name;
  };
  const placing = useSuggestion({ enabled: visible && !isSubtask && !multi && !!structure && !place.department_id, title: parsed.title, notes, businessId, assigneeId: businessId ? (bizAssignee || delegate?.person.id) : null });
  // "@me" is offered first: with it, the to-do stays on my list as well as going to the people tagged.
  const meEntry = useMemo(() => (user ? { id: user.id, name: `Me (${user.name || user.username})`, username: 'me', profile_picture: user.profile_picture, display_title: 'Keep it on your list too' } : null), [user]);
  const suggestions = mentionQuery !== null && !businessId
    ? [
      ...(meEntry && 'me'.startsWith(mentionQuery.toLowerCase()) && !parsed.me ? [meEntry] : []),
      ...filterPeople(people, mentionQuery, { excludeIds: [user?.id], limit: 6 }),
    ]
    : [];
  const labelQuery = activeLabelQuery(text);
  const labelSuggestions = labelQuery !== null
    ? knownLabels.filter((l) => !allLabels.includes(l.name) && l.name.includes(labelQuery)).slice(0, 6)
    : [];
  const resolvePeople = (names) => names
    .map((u) => people.find((p) => p.username?.toLowerCase() === u.toLowerCase()))
    .filter((p) => p && p.id !== user?.id);
  // Tagging my own username is the same as @me.
  const tagsMe = (lp) => lp.me || lp.mentions.some((u) => u.toLowerCase() === user?.username?.toLowerCase());
  const typedMentions = businessId ? [] : resolvePeople(parsed.mentions);
  const delegateHere = delegate && !businessId ? people.find((p) => p.id === delegate.person.id) : null;
  const mentionedPeople = delegateHere && !typedMentions.some((p) => p.id === delegateHere.id)
    ? [...typedMentions, delegateHere]
    : typedMentions;
  const meTagged = !businessId && tagsMe(parsed);
  // Tagged people without @me: the to-do goes to them and not to my list. With @me it is on everyone's.
  const forOthersOnly = !businessId && !isSubtask && !giveTo && mentionedPeople.length > 0 && !meTagged;
  // With @me and one other person, that person is ASSIGNED by default (accountable); with several it is just
  // shared. Tapping a chip switches (-1 = shared on purpose).
  const effectiveAssignId = assignId === null ? (mentionedPeople.length === 1 ? mentionedPeople[0].id : null) : assignId === -1 ? null : assignId;

  /** Who a personal to-do goes to, as request fields. */
  const peopleFields = (ments, me, assignPick) => {
    if (businessId) return {};
    if (giveToPerson) return { mention_ids: [], delegate_to: giveToPerson.id };
    if (!ments.length) return {}; // unresolved tags: the server matches them itself
    if (isSubtask) return { mention_ids: ments.map((p) => p.id) };
    if (!me) return ments.length === 1 ? { mention_ids: [], delegate_to: ments[0].id } : { mention_ids: [], delegate_ids: ments.map((p) => p.id) };
    return { mention_ids: ments.map((p) => p.id), assign_to: ments.some((p) => p.id === assignPick) ? assignPick : undefined };
  };

  // Highlight behind every @name that is a real person (or @me) while typing.
  const knownTag = (tag) => {
    const name = tag.slice(1).replace(/[.-]+$/, '').toLowerCase();
    return name === 'me' || people.some((p) => p.username?.toLowerCase() === name);
  };
  const tagRuns = useMemo(() => splitMentions(text), [text]);
  const hasTags = tagRuns.some((r) => r.mention && knownTag(r.text));
  const effectiveBizAssignee = bizAssignee || (delegate && businessId ? delegate.person.id : null);
  const assignee = bizPeople.find((p) => p.id === effectiveBizAssignee) || null;
  const assignable = useMemo(() => people.filter((p) => p.id !== user?.id), [people, user]);
  const giveToPerson = giveTo ? assignable.find((p) => p.id === giveTo) || null : null;
  const giveMatches = useMemo(() => filterPeople(assignable, giveQuery.replace(/^@/, ''), { limit: 30 }), [assignable, giveQuery]);
  const proposing = !!business && !business.can_manage && !isSubtask;

  const submit = async () => {
    if (!canSend || saving) return;
    setSaving(true);
    let fileKeys = [];
    try {
      if (multi && lineList.length > 1) {
        // One to-do per line, each read for its own date, priority and labels; the pickers apply to all of them.
        const pickFor = (lp, key, fallback) => (override[key] === false ? null : override[key] ?? lp[key] ?? fallback ?? null);
        let added = 0;
        for (const line of lineList) {
          const lp = parseQuickAdd(line, lists);
          if (!lp.title) continue;
          const due = pickFor(lp, 'due_date', defaults.due_date);
          const lid = businessId || giveTo ? null : (override.list_id !== undefined ? override.list_id : (lp.list?.id ?? defaults.list_id ?? null));
          const ments = businessId ? [] : resolvePeople(lp.mentions);
          // eslint-disable-next-line no-await-in-loop
          await createTodo({
            title: lp.title.charAt(0).toUpperCase() + lp.title.slice(1),
            notes,
            due_date: due,
            due_time: due ? pickFor(lp, 'due_time') : null,
            priority: pickFor(lp, 'priority', 4),
            recurrence: pickFor(lp, 'recurrence'),
            list_id: lid,
            section_id: (lid ?? null) === (defaults.list_id ?? null) ? defaults.section_id ?? null : null,
            parent_id: defaults.parent_id || undefined,
            business_id: businessId || undefined,
            business_section_id: businessId ? (defaults.business_section_id || undefined) : undefined,
            assign_to: businessId ? (effectiveBizAssignee || undefined) : undefined,
            requires_approval: businessId && review !== null ? review : undefined,
            ...placeFields(),
            labels: [...new Set([...lp.labels, ...extraLabels])],
            deadline_date: pickFor(lp, 'deadline_date'),
            duration_minutes: pickFor(lp, 'duration_minutes'),
            ...peopleFields(ments, tagsMe(lp), ments.length === 1 ? ments[0].id : undefined),
          }, { silent: true });
          added += 1;
        }
        showToast({ message: added + ' to-dos added' });
        setGiveTo(null);
        setText('');
        setNotes('');
        setOverride((o) => ({ business_id: o.business_id }));
        setExtraLabels(defaults.labels || []);
        inputRef.current?.focus();
        return;
      }
      const stepTitles = steps.map((x) => x.trim()).filter(Boolean);
      fileKeys = att.claim();
      const typed = text;
      const title = parsed.title;
      await createTodo({
        title: parsed.title,
        notes,
        due_date: dueDate,
        due_time: dueTime,
        priority,
        recurrence,
        list_id: listId,
        section_id: sectionId,
        parent_id: defaults.parent_id || undefined,
        business_id: businessId || undefined,
            business_section_id: businessId ? (defaults.business_section_id || undefined) : undefined,
        assign_to: businessId ? (effectiveBizAssignee || undefined) : undefined,
        requires_approval: businessId && review !== null ? review : undefined,
        ...placeFields(),
        labels: allLabels,
        deadline_date: deadline,
        deadline_time: deadlineTime || undefined,
        duration_minutes: duration,
        ...peopleFields(mentionedPeople, meTagged, effectiveAssignId),
      }, stepTitles.length || fileKeys.length ? {
        // Once the to-do exists (also when it was handed to someone), each typed line becomes a sub-task of it, in order,
        // and the attached files are uploaded to it.
        onId: (id) => {
          const keys = fileKeys;
          if (!id) { att.release(keys); return; }
          stepTitles.forEach((t) => {
            Promise.resolve(createTodo({ title: t, parent_id: id }, { silent: true }))
              .catch((err) => showToast({ message: err?.response?.data?.error || `Could not add the sub-task "${t}"`, tone: 'error' }));
          });
          if (keys.length) att.uploadAll(keys, id, title);
        },
        // A to-do saved in the background that could not be saved: its files and words come back to the box.
        onError: () => {
          const keys = fileKeys;
          if (!keys.length) return;
          att.release(keys);
          setText((cur) => cur || typed);
        },
      } : undefined);
      setGiveTo(null);
      setAssignId(null);
      setDelegateOff(false);
      setPlace({ business_id: null, department_id: null });
      setText('');
      setNotes('');
      setSteps([]);
      setOverride((o) => ({ business_id: o.business_id }));
      setExtraLabels(defaults.labels || []);
      inputRef.current?.focus();
    } catch (err) {
      att.release(fileKeys);
      showToast({ message: err.response?.data?.error || 'Could not add it', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleListening = () => voice.toggle(text, setText);



  // The input grows with its text instead of scrolling sideways or inside itself.
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return undefined;
    const id = requestAnimationFrame(() => autoGrow(inputRef.current));
    return () => cancelAnimationFrame(id);
  }, [text, visible, multi]);

  // A touch keyboard's Enter in Single mode adds the to-do (the text was cleaned in onChangeText first).
  useEffect(() => {
    if (submitNext.current) { submitNext.current = false; submit(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const cycleRecurrence = () => {
    const idx = RECURRENCE_ORDER.indexOf(recurrence);
    const next = RECURRENCE_ORDER[(idx + 1) % RECURRENCE_ORDER.length];
    setOverride((o) => ({ ...o, recurrence: next || false }));
  };

  const removeLabel = (label) => {
    setText((t) => removeLabelToken(t, label));
    setExtraLabels((prev) => prev.filter((l) => l !== label));
  };

  const hasBusinesses = businesses.length > 0 && !isSubtask;
  const placeholder = isSubtask
    ? 'Sub-task, e.g. Collect invoices tomorrow'
    : business ? `Task for ${business.name}, e.g. Send the quote friday p1` : 'e.g. Call supplier tomorrow 4pm p1';
  const rotateHint = !multi && !isSubtask && !business;

  // Re-fit after every change of text or mode, once the sheet shows, and when the width changes the wrapping.
  useLayoutEffect(() => { fitInput(); }, [text, multi, visible, desktop]);
  useEffect(() => {
    if (!visible) return undefined;
    const t = setTimeout(fitInput, 60); // after the open animation has given the box its final width
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      maxHeight={640}
      wideWidth={597}
      avoidKeyboard
      origin={origin}
      getOrigin={getOrigin}
      onMorphStart={onMorphStart}
      onClosed={onClosed}
      onOpened={() => inputRef.current?.focus()}
    >
      <View style={styles.wrap} dataSet={{ buddyPerch: 'quickadd' }}>
        {hasBusinesses && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scopeRow} keyboardShouldPersistTaps="always">
            <Chip small icon="person-outline" label="Personal" active={!businessId} onPress={() => setOverride((o) => ({ ...o, business_id: null }))} />
            {businesses.map((b) => (
              <Chip
                key={b.id}
                small
                icon="briefcase-outline"
                label={b.name}
                active={businessId === b.id}
                onPress={() => {
                  setOverride((o) => ({ ...o, business_id: b.id }));
                  setBizAssignee(null);
                }}
              />
            ))}
          </ScrollView>
        )}
        {proposing && (
          <Text style={styles.note}>You can propose this. A manager of {business.name} accepts or declines it.</Text>
        )}

        <View style={styles.modeRow}>
          <Chip small icon="document-text-outline" label="Single" active={!multi} onPress={() => setMulti(false)} />
          <Chip small icon="list-outline" label="Multiple" active={multi} onPress={() => setMulti(true)} />
          {ai && !isSubtask && text.trim().length >= 15 && <Chip small icon="sparkles-outline" label="Split into tasks" onPress={() => setSplitOpen(true)} />}
          {multi && <Text style={styles.note}>{lineList.length > 1 ? lineList.length + ' to-dos, one per line' : 'One to-do per line'}</Text>}
        </View>
        {!businessId && !isSubtask && !text.trim() && usual.length > 0 && (
          <View style={styles.modeRow}>
            <Text style={styles.note}>Usually</Text>
            {usual.slice(0, 3).map((p) => (
              <Chip key={p.id} small icon="person-outline" label={firstName(p.name)} onPress={() => { setText(`@${p.username} `); inputRef.current?.focus(); }} />
            ))}
          </View>
        )}
        {listening && <VoiceLive levels={levels} live={live} onStop={voice.stop} />}
        <View style={styles.inputWrap}>
        {/* The same text drawn underneath in clear ink, with a red tint behind each real @person: the
            textarea above is transparent, so the tags show through exactly where they are typed. */}
        {hasTags && (
          <Text style={[styles.input, styles.inputShadow]} aria-hidden pointerEvents="none">
            {tagRuns.map((r, i) => (r.mention && knownTag(r.text)
              ? <Text key={i} style={styles.tagMark}>{r.text}</Text>
              : <Text key={i}>{r.text}</Text>))}
            {'​'}
          </Text>
        )}
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={(v) => {
            emit('buddy', { type: 'typing' });
            // Some touch keyboards do not report Enter as a key: catch the newline it types.
            if (!multi && v.length === text.length + 1 && v.endsWith('\n') && virtualKeyboardUp()) { submitNext.current = true; setText(v.replace(/\n+$/, '')); return; }
            setText(v);
          }}
          placeholder={multi ? 'One to-do per line, e.g.\nCall supplier tomorrow\nSend the quote friday p1' : rotateHint ? '' : placeholder}
          placeholderTextColor={colors.gray[400]}
          style={[styles.input, styles.inputTop, desktop && { minHeight: 162 }]}
          multiline
          numberOfLines={1}
          scrollEnabled={false}
          blurOnSubmit={false}
          returnKeyType={multi ? 'default' : 'send'}
          autoCorrect
          onKeyPress={(e) => {
            const k = e.nativeEvent;
            if (k.key !== 'Enter' || k.shiftKey) return; // Shift+Enter: a new line
            if (multi && virtualKeyboardUp()) return;    // touch keyboard, Multiple: Enter is a new line
            e.preventDefault();
            submit();
          }}
        />
        {rotateHint && !text && <RotatingHint color={colors.gray[400]} textStyle={[styles.input, { paddingVertical: 0 }]} />}
        </View>
        <QuickAttachmentStrip att={att} dragging={dragging && !multi} />
        {(menu === 'steps' || (steps.some((x) => x.trim()) && !multi)) && !multi && (
          <View style={{ gap: 4, paddingVertical: spacing.xs }}>
            <Text style={{ fontSize: fontSize.xs, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6 }}>Sub-tasks</Text>
            {[...steps, ''].map((val, i) => {
              const last = i === steps.length;
              return (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={last ? 'add-circle-outline' : 'ellipse-outline'} size={16} color={last ? colors.brand[600] : colors.gray[400]} />
                  <TextInput
                    value={val}
                    autoFocus={last && menu === 'steps' && steps.length === 0}
                    onChangeText={(t) => setSteps((cur) => { const n = [...cur]; n[i] = t; return n; })}
                    onSubmitEditing={() => { if (!last && !val.trim()) setSteps((cur) => cur.filter((_, k) => k !== i)); }}
                    onKeyPress={(e) => { if (e.nativeEvent.key === 'Enter') { e.preventDefault?.(); e.stopPropagation?.(); } }}
                    placeholder={last ? (steps.length ? 'Another sub-task' : 'Add a sub-task, then press Enter for the next') : 'Sub-task'}
                    placeholderTextColor={colors.gray[400]}
                    blurOnSubmit={false}
                    style={{ flex: 1, fontSize: fontSize.base, color: colors.gray[800], paddingVertical: 4, outlineStyle: 'none' }}
                  />
                  {!last && (
                    <Pressable onPress={() => setSteps((cur) => cur.filter((_, k) => k !== i))} hitSlop={6} accessibilityLabel="Remove sub-task">
                      <Ionicons name="close" size={15} color={colors.gray[400]} />
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}
        {menu === 'notes' && (
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Description"
            placeholderTextColor={colors.gray[400]}
            style={styles.notes}
            multiline
          />
        )}

        {/* What we understood */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="always">
          {dueDate && (
            <Chip
              small
              icon="calendar"
              label={`${formatDue(dueDate)}${dueTime ? ` ${formatTime(dueTime)}` : ''}`}
              onRemove={() => setOverride((o) => ({ ...o, due_date: false, due_time: false }))}
            />
          )}
          {deadline && (
            <Chip small icon="alert-circle" label={`Deadline ${formatDue(deadline)}${deadlineTime ? ` · ${formatTime(deadlineTime)}` : ''}`} onRemove={() => setOverride((o) => ({ ...o, deadline_date: false }))} />
          )}
          {duration && (
            <Chip small icon="time" label={formatDuration(duration)} onRemove={() => setOverride((o) => ({ ...o, duration_minutes: false }))} />
          )}
          {recurrence && (
            <Chip small icon="repeat" label={RECURRENCE_LABELS[recurrence]} onRemove={() => setOverride((o) => ({ ...o, recurrence: false }))} />
          )}
          {priority < 4 && (
            <Chip small icon="flag" color={PRIORITY[priority].color} label={PRIORITY[priority].short} onRemove={() => setOverride((o) => ({ ...o, priority: 4 }))} />
          )}
          {!isSubtask && list && <Chip small icon="list" label={list.name} onRemove={() => setOverride((o) => ({ ...o, list_id: null }))} />}
          {!!assignee && <Chip small icon="person" label={`For ${firstName(assignee.name)}`} onRemove={() => { setBizAssignee(null); setDelegateOff(true); }} />}
          {review === true && <Chip small icon="eye-outline" label="Needs review" onRemove={() => setReview(null)} />}
          {!isSubtask && !!structure && !!(place.department_id || place.business_id) && (
            <Chip small icon="git-network" label={placeChip(place.business_id, place.department_id)} onRemove={() => setPlace({ business_id: null, department_id: null })} />
          )}
          {!isSubtask && !!structure && !place.department_id && !!placing.suggestion && (
            <Chip small icon="bulb-outline" label={`Use ${placeChip(placing.suggestion.business_id, placing.suggestion.department_id)}?`} onPress={() => setPlace({ business_id: businessId ? null : placing.suggestion.business_id, department_id: placing.suggestion.department_id })} />
          )}
          {allLabels.map((l) => (
            <Chip key={l} small icon="pricetag" label={l} onRemove={() => removeLabel(l)} />
          ))}
          {!!giveToPerson && !businessId && (
            <Chip small active icon="person-add" label={`Assigned to ${firstName(giveToPerson.name)} · not on your list`} onRemove={() => setGiveTo(null)} />
          )}
          {forOthersOnly && mentionedPeople.map((p) => (
            <Chip key={p.id} small active icon="paper-plane" label={`For ${firstName(p.name)}`} />
          ))}
          {forOthersOnly && (
            <Chip
              small
              icon="add"
              label="Not on your list · add @me"
              onPress={() => { setText((t) => `${t.replace(/\s+$/, '')} @me `); inputRef.current?.focus(); }}
            />
          )}
          {!giveToPerson && !forOthersOnly && meTagged && mentionedPeople.length > 0 && (
            <Chip small active icon="person-circle" label="You" />
          )}
          {!giveToPerson && !forOthersOnly && mentionedPeople.map((p) => (
            <Chip
              key={p.id}
              small
              icon={effectiveAssignId === p.id ? 'person-add' : 'person'}
              active={effectiveAssignId === p.id}
              label={effectiveAssignId === p.id ? `Assigned to ${firstName(p.name)} · tap to share` : `Shared with ${firstName(p.name)} · tap to assign`}
              onPress={() => setAssignId(effectiveAssignId === p.id ? -1 : p.id)}
            />
          ))}
        </ScrollView>

        {menu === 'department' && !isSubtask && !!structure && (
          <QuickAddPlacement
            structure={structure} businessId={businessId} value={place} onChange={setPlace} suggestion={placing.suggestion} asking={placing.asking}
            onAsk={() => placing.ask()
              .then((s) => showToast({ message: s?.department_id ? `Suggested ${placeName(structure, s.business_id, s.department_id)}: ${s.reason}` : (parsed.title ? 'Not clear enough to suggest a department' : 'Type the task first') }))
              .catch((e) => showToast({ message: e?.response?.data?.error || 'Could not suggest a department', tone: 'error' }))}
          />
        )}
        {menu === 'priority' && (
          <View style={styles.menuRow}>
            {[1, 2, 3, 4].map((p) => (
              <Chip
                key={p}
                icon="flag"
                color={PRIORITY[p].color}
                label={PRIORITY[p].short}
                active={priority === p}
                onPress={() => {
                  setOverride((o) => ({ ...o, priority: p }));
                  setMenu(null);
                }}
              />
            ))}
          </View>
        )}
        {menu === 'more' && (
          <View>
            <View style={styles.menuRow}>
              <Chip icon="alert-circle-outline" label={deadline ? `Deadline ${formatDue(deadline)}${deadlineTime ? ` · ${formatTime(deadlineTime)}` : ''}` : 'Deadline'} active={!!deadline} onPress={() => setDeadlineOpen(true)} />
              <Chip icon="repeat" label={recurrence ? RECURRENCE_LABELS[recurrence] : 'Repeat'} active={!!recurrence} onPress={cycleRecurrence} />
              <Chip icon="document-text-outline" label="Description" onPress={() => setMenu('notes')} />
              {!multi && <Chip icon="git-branch-outline" label={steps.some((x) => x.trim()) ? `Sub-tasks (${steps.filter((x) => x.trim()).length})` : 'Sub-tasks'} active={steps.some((x) => x.trim())} onPress={() => setMenu('steps')} />}
              {!!businessId && !isSubtask && (
                <Chip icon="eye-outline" label="Needs review when done" active={review === true} onPress={() => setReview(review === true ? null : true)} />
              )}
            </View>
          </View>
        )}
        {menu === 'label' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.menuRow} keyboardShouldPersistTaps="always">
            {knownLabels.length === 0 && <Chip small label="Type +name in the box to create a label" />}
            {knownLabels.map((l) => (
              <Chip
                key={l.name}
                icon="pricetag-outline"
                label={l.name}
                active={allLabels.includes(l.name)}
                onPress={() => (allLabels.includes(l.name)
                  ? removeLabel(l.name)
                  : setExtraLabels((prev) => [...prev, l.name]))}
              />
            ))}
          </ScrollView>
        )}
        {menu === 'where' && !businessId && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.menuRow} keyboardShouldPersistTaps="always">
            <Chip icon="file-tray" label="Inbox" active={!listId} onPress={() => { setOverride((o) => ({ ...o, list_id: null })); setMenu(null); }} />
            {lists.map((l) => (
              <Chip
                key={l.id}
                icon="list"
                label={l.name}
                active={listId === l.id}
                onPress={() => {
                  setOverride((o) => ({ ...o, list_id: l.id }));
                  setMenu(null);
                }}
              />
            ))}
          </ScrollView>
        )}
        {menu === 'give' && !businessId && (
          <View>
            <TextInput
              value={giveQuery}
              onChangeText={setGiveQuery}
              placeholder="Search a name or @username"
              placeholderTextColor={colors.gray[400]}
              style={styles.giveSearch}
              autoCapitalize="none"
            />
            <ScrollView style={{ maxHeight: 190 }} keyboardShouldPersistTaps="always">
              {giveMatches.length === 0 && <Text style={styles.note}>Nobody matches.</Text>}
              {giveMatches.map((p) => (
                <AnimatedPressable key={p.id} style={styles.personRow} onPress={() => { setGiveTo(giveTo === p.id ? null : p.id); setMenu(null); inputRef.current?.focus(); }}>
                  <Avatar name={p.name} uri={p.profile_picture} size={26} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.personNameOnly}>{p.name}</Text>
                    {!!p.display_title && <Text style={styles.personSub}>{p.display_title} · @{p.username}</Text>}
                  </View>
                  {giveTo === p.id && <Ionicons name="checkmark" size={18} color={colors.brand[600]} />}
                </AnimatedPressable>
              ))}
            </ScrollView>
          </View>
        )}
        {menu === 'assignee' && !!businessId && (
          <ScrollView style={{ maxHeight: 190 }} keyboardShouldPersistTaps="always">
            <AnimatedPressable style={styles.personRow} onPress={() => { setBizAssignee(null); setMenu(null); }}>
              <View style={styles.openIcon}><Ionicons name="people-outline" size={16} color={colors.brand[600]} /></View>
              <Text style={styles.personName}>Open to everyone in the business</Text>
              {!bizAssignee && <Ionicons name="checkmark" size={18} color={colors.brand[600]} />}
            </AnimatedPressable>
            {bizPeople.map((p) => (
              <AnimatedPressable key={p.id} style={styles.personRow} onPress={() => { setBizAssignee(p.id); setMenu(null); }}>
                <Avatar name={p.name} uri={p.profile_picture} size={26} />
                <Text style={styles.personName}>{p.id === user?.id ? `${p.name} (you)` : p.name}</Text>
                {bizAssignee === p.id && <Ionicons name="checkmark" size={18} color={colors.brand[600]} />}
              </AnimatedPressable>
            ))}
          </ScrollView>
        )}

        {/* One place for every list of people / labels: just above the toolbar, next to the other pickers. */}
        <MentionSuggestions
          people={menu ? [] : suggestions}
          onPick={(p) => {
            setText((t) => completeMention(t, p.username));
            inputRef.current?.focus();
          }}
          style={styles.suggestions}
        />
        {!menu && labelSuggestions.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.menuRow} keyboardShouldPersistTaps="always">
            {labelSuggestions.map((l) => (
              <Chip
                key={l.name}
                small
                icon="pricetag-outline"
                label={l.name}
                onPress={() => {
                  setText((t) => completeLabel(t, l.name));
                  inputRef.current?.focus();
                }}
              />
            ))}
          </ScrollView>
        )}


        <View style={styles.toolbar}>
          <SlideGroup style={styles.tools} pillStyle={{ borderRadius: radius.md }}>
            <ToolButton icon="calendar-outline" label="Date" open={dateOpen} has={!!dueDate} onPress={() => { setMenu(null); setDateOpen(true); }} />
            <ToolButton icon="flag-outline" label="Priority" open={menu === 'priority'} has={priority < 4} onPress={() => setMenu(menu === 'priority' ? null : 'priority')} />
            {!!businessId && !isSubtask && (
              <ToolButton icon="person-outline" label="Assign" open={menu === 'assignee'} has={!!bizAssignee} onPress={() => setMenu(menu === 'assignee' ? null : 'assignee')} />
            )}
            {!businessId && !isSubtask && assignable.length > 0 && (
              <ToolButton icon="person-add-outline" label="Assign" open={menu === 'give'} has={!!giveToPerson} onPress={() => setMenu(menu === 'give' ? null : 'give')} />
            )}
            {!businessId && !isSubtask && !giveTo && (
              <ToolButton icon="albums-outline" label="List" open={menu === 'where'} has={!!list} onPress={() => setMenu(menu === 'where' ? null : 'where')} />
            )}
            <ToolButton icon="pricetag-outline" label="Label" open={menu === 'label'} has={allLabels.length > 0} onPress={() => setMenu(menu === 'label' ? null : 'label')} />
            {!isSubtask && !!structure && <ToolButton icon="git-network-outline" label="Business and department" open={menu === 'department'} has={!!(place.department_id || place.business_id)} onPress={() => setMenu(menu === 'department' ? null : 'department')} />}
            {!businessId && (
              <ToolButton
                icon="at"
                label="Mention"
                open={mentionQuery !== null && !menu}
                has={mentionedPeople.length > 0}
                onPress={() => {
                  setMenu(null);
                  setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@`);
                  inputRef.current?.focus();
                }}
              />
            )}
            {!multi && <ToolButton icon="git-branch-outline" label="Sub-tasks" open={menu === 'steps'} has={steps.some((x) => x.trim())} onPress={() => setMenu(menu === 'steps' ? null : 'steps')} />}
            {!multi && <ToolButton icon="attach" label="Attach photos or PDFs" open={false} has={att.ready.length > 0} onPress={attach} />}
            {ai && !isSubtask && <ToolButton icon="camera-outline" label="Photo" open={false} onPress={pickPhoto} />}
            {voice.supported && (
              <ToolButton icon={listening ? 'mic' : 'mic-outline'} label="Speak" open={listening} onPress={toggleListening} />
            )}
            <ToolButton icon="ellipsis-horizontal" label="More" open={menu === 'more' || menu === 'notes'} onPress={() => setMenu(menu === 'more' || menu === 'notes' ? null : 'more')} />
          </SlideGroup>
          <AnimatedPressable
            onPress={submit}
            disabled={!canSend || saving}
            style={[styles.send, (!canSend || saving) && styles.sendDisabled]}
          >
            <Ionicons name="arrow-up" size={22} color="#fff" />
          </AnimatedPressable>
        </View>
      </View>

      <AiTasksSheet
        visible={!!photo}
        onClose={() => setPhoto(null)}
        title="To-dos from your photo"
        load={() => {
          const form = new FormData();
          form.append('file', photo);
          if (text.trim()) form.append('hint', text.trim());
          return api.post('/ai/photo', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 90000 }).then((r) => r.data);
        }}
        onDone={() => { setText(''); onClose?.(); }}
      />
      <AiTasksSheet
        visible={splitOpen}
        onClose={() => setSplitOpen(false)}
        title="Your message as separate tasks"
        load={() => api.post('/ai/parse-tasks', { text: flat }, { timeout: 60000 }).then((r) => r.data)}
        onDone={() => { setText(''); onClose?.(); }}
      />
      <DueDatePicker
        visible={dateOpen}
        onClose={() => setDateOpen(false)}
        date={dueDate}
        time={dueTime}
        onChange={({ date, time }) => setOverride((o) => ({ ...o, due_date: date || false, due_time: time || false }))}
      />
      <DueDatePicker
        visible={deadlineOpen}
        onClose={() => setDeadlineOpen(false)}
        date={deadline}
        time={deadlineTime}
        onChange={({ date, time }) => setOverride((o) => ({ ...o, deadline_date: date || false, deadline_time: time || false }))}
      />
    </BottomSheet>
  );
}

// A toolbar button. The light-red highlight under the open one is the SlideGroup's (it slides between tools); a small
// dot says the tool already holds a value.
function ToolButton({ icon, label, open, has, onPress }) {
  const colors = useColors();
  const tone = open ? colors.brand[700] : colors.gray[500];
  return (
    <SlideItem active={open}>
      <AnimatedPressable
        onPress={onPress}
        hitSlop={4}
        accessibilityLabel={label}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: radius.md }}
      >
        <Ionicons name={icon} size={19} color={tone} />
        {has && <View style={{ position: 'absolute', top: 5, right: 5, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand[600] }} />}
      </AnimatedPressable>
    </SlideItem>
  );
}

const createStyles = (colors) => StyleSheet.create({
  wrap: { paddingHorizontal: spacing.sm },
  scopeRow: { gap: spacing.xs, paddingBottom: spacing.sm },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingBottom: spacing.xs },
  liveBox: { gap: 6, paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
  liveHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brand[600] },
  recText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.brand[700] },
  wave: { flex: 1, height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  waveBar: { width: 3, borderRadius: 2, backgroundColor: colors.brand[600] },
  liveText: { fontSize: fontSize.base, color: colors.brand[700] },
  note: { fontSize: fontSize.sm, color: colors.gray[500], paddingBottom: spacing.xs },
  suggestions: { marginBottom: spacing.sm },
  inputWrap: { position: 'relative' },
  inputTop: { position: 'relative', zIndex: 1, minHeight: 42 },
  input: {
    fontSize: fontSize.lg,
    fontWeight: '600',
    lineHeight: 26,
    letterSpacing: 0,
    color: colors.gray[900],
    paddingVertical: spacing.sm,
    paddingHorizontal: 0,
    outlineStyle: 'none',
    backgroundColor: 'transparent',
  },
  // Mirrors the input exactly (same font, size, line height and padding) so the tag tints line up.
  inputShadow: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 0, color: 'transparent', whiteSpace: 'pre-wrap', wordBreak: 'break-word', userSelect: 'none' },
  tagMark: { backgroundColor: colors.brand[100], color: 'transparent', borderRadius: 5, boxShadow: `0 0 0 2px ${colors.brand[100]}` },
  notes: {
    fontSize: fontSize.base,
    color: colors.gray[700],
    minHeight: 44,
    paddingVertical: spacing.xs,
    outlineStyle: 'none',
  },
  chips: { gap: spacing.xs, paddingVertical: spacing.sm, minHeight: 36 },
  menuRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingVertical: spacing.sm },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 8, paddingHorizontal: spacing.xs },
  personSub: { fontSize: fontSize.sm, color: colors.gray[500] },
  giveSearch: { fontSize: fontSize.base, color: colors.gray[900], paddingVertical: spacing.sm, outlineStyle: 'none', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.gray[200] },
  personName: { flex: 1, fontSize: fontSize.base, color: colors.gray[900] },
  personNameOnly: { fontSize: fontSize.base, color: colors.gray[900] },
  openIcon: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.brand[100], alignItems: 'center', justifyContent: 'center' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.gray[200],
    paddingTop: spacing.sm,
  },
  tools: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', flex: 1 },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brand[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
});
