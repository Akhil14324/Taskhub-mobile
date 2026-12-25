import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import Modal from '../Modal';
import { Avatar, PriorityFlag } from '../kit';
import { formatDue } from '../../utils/dates';
import { showToast } from '../../utils/events';
import { Button, Heading, Input, STATUS, errorText } from './parts';
import ReworkEvidence, { useWorkEvidence, evidenceIds, UPLOAD_PROBLEM } from './ReworkEvidence';

/** A searchable one-of-many list; once chosen it folds to the choice, with "Change". */
function Picker({ label, items, value, onChange, search, render, empty }) {
  const colors = useColors();
  const [q, setQ] = useState('');
  const chosen = items?.find((x) => x.id === value);
  const found = (items || []).filter((x) => search(x).toLowerCase().includes(q.trim().toLowerCase()));
  const row = (x, onPress, right) => (
    <Pressable key={x.id} onPress={onPress} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
      {render(x)}
      {right}
    </Pressable>
  );
  return (
    <View>
      <Heading>{label}</Heading>
      {!items && <ActivityIndicator color={BRAND} />}
      {!!chosen && (
        <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.brand[200], backgroundColor: colors.brand[50] }}>
          {row(chosen, () => onChange(null), <Text style={{ color: BRAND, fontWeight: '700', fontSize: fontSize.sm }}>Change</Text>)}
        </View>
      )}
      {!!items && !chosen && (
        <>
          {items.length > 5 && <Input value={q} onChangeText={setQ} placeholder="Search" accessibilityLabel={`Search ${label}`} />}
          <ScrollView style={{ maxHeight: 230, marginTop: 4 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {found.map((x) => row(x, () => { onChange(x.id); setQ(''); }))}
            {!found.length && <Text style={{ color: colors.gray[500], fontSize: fontSize.sm, padding: spacing.sm }}>{items.length ? 'Nothing matches.' : empty}</Text>}
          </ScrollView>
        </>
      )}
    </View>
  );
}

/**
 * Send a task I have finished (again) to a reviewer, with an optional description of what was done and files.
 * `preset` = { todoId?, reviewerId? }. Whoever gave me the task is chosen as reviewer to start with.
 */
export default function SubmitReview({ preset, open, onClose, onSent }) {
  const colors = useColors();
  const [tasks, setTasks] = useState(null);
  const [people, setPeople] = useState(null);
  const [todoId, setTodoId] = useState(null);
  const [reviewerId, setReviewerId] = useState(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  // Optional photos, screenshots and PDFs of the finished work. They upload to the task as review drafts as soon as
  // they are added; closing the window without sending (or choosing another task) deletes them.
  const evidence = useWorkEvidence(open && !!todoId);
  const forget = evidence.clear;
  const failing = evidence.items.some((it) => it.status === 'failed');
  useEffect(() => { if (!failing) setProblem((p) => (p === UPLOAD_PROBLEM ? '' : p)); }, [failing]);
  useEffect(() => (open ? () => forget({ discard: true }) : undefined), [open, forget]);

  useEffect(() => {
    if (!open) return;
    setTasks(null); setPeople(null); setNote(''); setProblem('');
    setTodoId(preset?.todoId || null); setReviewerId(preset?.reviewerId || null);
    api.get('/reviews/tasks', { __skipOops: true }).then((r) => {
      setTasks(r.data.tasks);
      const task = r.data.tasks.find((t) => t.id === preset?.todoId);
      if (task && !preset?.reviewerId) setReviewerId(task.last_review?.reviewer_id || task.suggested_reviewer_id || null);
    }).catch((err) => { setTasks([]); setProblem(errorText(err, 'Could not load your tasks.')); });
    api.get('/reviews/people', { __skipOops: true }).then((r) => setPeople(r.data.people)).catch((err) => { setPeople([]); setProblem(errorText(err, 'Could not load the people.')); });
  }, [open, preset]);

  const chooseTask = (id) => {
    if (id !== todoId) forget({ discard: true });
    setTodoId(id); setProblem('');
    const task = tasks?.find((t) => t.id === id);
    if (task) setReviewerId(task.last_review?.reviewer_id || task.suggested_reviewer_id || reviewerId);
  };
  const send = async () => {
    setBusy(true); setProblem('');
    try {
      // Files are optional, but the ones chosen all go: never a submission that silently drops one. The note stays.
      const files = await evidenceIds(evidence, todoId);
      if (files.error) { setProblem(files.error); return; }
      await api.post('/reviews', { todo_id: todoId, reviewer_id: reviewerId, note: note.trim(), attachment_ids: files.ids }, { __skipOops: true });
      forget();
      showToast({ message: files.ids.length ? `Submitted for review with ${files.ids.length === 1 ? '1 file' : `${files.ids.length} files`}` : 'Submitted for review', tone: 'success', icon: 'send' });
      onSent?.();
    } catch (err) {
      setProblem(errorText(err, 'Could not send it.'));
    } finally {
      setBusy(false);
    }
  };

  const title = { fontSize: fontSize.base, fontWeight: '600', color: colors.gray[900] };
  const sub = { fontSize: fontSize.sm, color: colors.gray[500] };
  const again = !!tasks?.find((t) => t.id === todoId)?.last_review;
  return (
    <Modal open={open} onClose={onClose} title={again ? 'Resubmit for review' : 'Submit for review'} width={560}>
      <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.lg }} keyboardShouldPersistTaps="handled">
        <Picker
          label="Task you have finished" items={tasks} value={todoId} onChange={chooseTask} empty="You have no open tasks to send."
          search={(t) => `${t.title} ${t.business_name || ''}`}
          render={(t) => (
            <>
              <PriorityFlag priority={t.priority} size={13} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={title}>{t.title}</Text>
                <Text numberOfLines={1} style={sub}>
                  {t.business_name || 'Personal'}{t.due_date ? ` · due ${formatDue(t.due_date)}` : ''}{t.last_review && STATUS[t.last_review.status] ? ` · last: ${STATUS[t.last_review.status][0].toLowerCase()}` : ''}
                </Text>
              </View>
            </>
          )}
        />
        <Picker
          label="Reviewer" items={people} value={reviewerId} onChange={setReviewerId} empty="No other registered users."
          search={(p) => `${p.name} ${p.username}`}
          render={(p) => (
            <>
              <Avatar name={p.name} uri={p.profile_picture} size={28} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={title}>{p.name}</Text>
                <Text numberOfLines={1} style={sub}>@{p.username}</Text>
              </View>
            </>
          )}
        />
        <Heading>What did you complete? (optional)</Heading>
        <Input value={note} onChangeText={setNote} multiline placeholder="What did you finish or correct?" accessibilityLabel="Completion description" />
        <Heading>Photos or PDFs of the work (optional)</Heading>
        {todoId
          ? <ReworkEvidence att={evidence} targetId={todoId} active={open} disabled={busy} purpose="this submission" />
          : <Text style={sub}>Choose the task first.</Text>}
        {!!problem && <Text style={{ color: colors.red[600], fontSize: fontSize.sm, marginTop: spacing.sm }}>{problem}</Text>}
        <View style={{ marginTop: spacing.lg, alignSelf: 'flex-start' }}>
          <Button label={evidence.busy ? 'Uploading files…' : again ? 'Resubmit for review' : 'Submit for review'} icon={evidence.busy ? 'cloud-upload-outline' : 'send'} tone="solid" disabled={busy || evidence.busy || !todoId || !reviewerId} onPress={send} accessibilityLabel="Send for review" />
        </View>
      </ScrollView>
    </Modal>
  );
}
