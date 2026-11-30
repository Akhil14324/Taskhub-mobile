import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import Modal from '../Modal';
import { Avatar, PriorityFlag } from '../kit';
import { pickFile, uploadAttachment } from '../todos/collab';
import { formatDue } from '../../utils/dates';
import { showToast } from '../../utils/events';
import { Button, Heading, Input, STATUS, errorText } from './parts';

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
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTasks(null); setPeople(null); setNote(''); setFiles([]); setProblem('');
    setTodoId(preset?.todoId || null); setReviewerId(preset?.reviewerId || null);
    api.get('/reviews/tasks', { __skipOops: true }).then((r) => {
      setTasks(r.data.tasks);
      const task = r.data.tasks.find((t) => t.id === preset?.todoId);
      if (task && !preset?.reviewerId) setReviewerId(task.last_review?.reviewer_id || task.suggested_reviewer_id || null);
    }).catch((err) => { setTasks([]); setProblem(errorText(err, 'Could not load your tasks.')); });
    api.get('/reviews/people', { __skipOops: true }).then((r) => setPeople(r.data.people)).catch((err) => { setPeople([]); setProblem(errorText(err, 'Could not load the people.')); });
  }, [open, preset]);

  const chooseTask = (id) => {
    setTodoId(id); setFiles([]); setProblem('');
    const task = tasks?.find((t) => t.id === id);
    if (task) setReviewerId(task.last_review?.reviewer_id || task.suggested_reviewer_id || reviewerId);
  };
  const addFile = async () => {
    const file = await pickFile();
    if (!file) return;
    setUploading(true); setProblem('');
    try {
      const saved = await uploadAttachment(todoId, file, false);
      setFiles((cur) => [...cur, saved]);
    } catch (err) {
      setProblem(errorText(err, 'Could not upload that file.'));
    } finally {
      setUploading(false);
    }
  };
  const send = async () => {
    setBusy(true); setProblem('');
    try {
      await api.post('/reviews', { todo_id: todoId, reviewer_id: reviewerId, note: note.trim(), attachment_ids: files.map((f) => f.id) }, { __skipOops: true });
      showToast({ message: 'Submitted for review', tone: 'success', icon: 'send' });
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
        <Heading>Attachments (optional)</Heading>
        {files.map((f) => (
          <View key={f.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 }}>
            <Ionicons name="document-attach-outline" size={16} color={colors.gray[600]} />
            <Text numberOfLines={1} style={{ flex: 1, fontSize: fontSize.sm, color: colors.gray[800] }}>{f.filename}</Text>
            <Pressable onPress={() => setFiles((cur) => cur.filter((x) => x.id !== f.id))} hitSlop={8} accessibilityLabel={`Leave out ${f.filename}`}>
              <Ionicons name="close" size={17} color={colors.gray[500]} />
            </Pressable>
          </View>
        ))}
        {Platform.OS === 'web' ? (
          <View style={{ alignSelf: 'flex-start' }}>
            <Button small label={uploading ? 'Uploading…' : 'Add a file'} icon="cloud-upload-outline" disabled={!todoId || uploading} onPress={addFile} />
          </View>
        ) : <Text style={sub}>Add files from the task window.</Text>}
        {!!problem && <Text style={{ color: colors.red[600], fontSize: fontSize.sm, marginTop: spacing.sm }}>{problem}</Text>}
        <View style={{ marginTop: spacing.lg, alignSelf: 'flex-start' }}>
          <Button label={again ? 'Resubmit for review' : 'Submit for review'} icon="send" tone="solid" disabled={busy || uploading || !todoId || !reviewerId} onPress={send} accessibilityLabel="Send for review" />
        </View>
      </ScrollView>
    </Modal>
  );
}
