import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize, BRAND } from '../../theme/theme';
import Modal from '../Modal';
import { PriorityFlag, PRIORITY } from '../kit';
import { AttachmentList } from '../todos/collab';
import { formatDue } from '../../utils/dates';
import { showToast, confirmDialog } from '../../utils/events';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../context/ChatContext';
import { openTab } from '../../navigation/navigationRef';
import ReviewThread from './ReviewThread';
import ReworkBanner from './ReworkBanner';
import ReworkEvidence, { useReworkEvidence, evidenceIds, UPLOAD_PROBLEM } from './ReworkEvidence';
import { Button, Heading, Input, StatusBadge, dayText, errorText, when } from './parts';

const TASK_STATUS = { todo: 'Not started', in_progress: 'In progress', blocked: 'Stuck', in_review: 'Pending review', on_hold: 'On hold', done: 'Completed' };

const SENT_BACK = ['changes_requested', 'rejected'];

/** The two ways of sending work back. Both need a comment. */
const ASK = {
  rework: { title: 'Why is this not up to the mark?', placeholder: 'Explain what needs to be changed (required)', confirm: 'Send rework request', icon: 'arrow-undo', missing: 'Explain what needs to be changed.', done: 'Rework requested' },
  push: { title: 'Why does this continue tomorrow?', placeholder: 'Explain what is left for tomorrow (required)', confirm: 'Push to tomorrow', icon: 'calendar', missing: 'Explain why it continues tomorrow.', done: 'Pushed to tomorrow' },
};

const DECIDED = { approved: 'Approved', rejected: 'Rejected', changes_requested: 'Rework requested' };

/**
 * One review: the complete task, the review comments, every round of its history, and the actions this person may take.
 * `action` ('rework' | 'push') opens it ready for that comment.
 */
export default function ReviewDetail({ reviewId, action, onClose, onChanged, onResubmit }) {
  const colors = useColors();
  const { user } = useAuth();
  const { subscribe } = useChat();
  const [asking, setAsking] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = useRef(null);
  if (reviewId) shown.current = reviewId; // keeps the content while the window closes
  // Photos and PDFs that explain a rework request (or a push), uploaded while the comment is written.
  const evidence = useReworkEvidence(!!reviewId && !!asking);
  const forget = evidence.clear;
  // The upload warning goes once no file is failing any more (retried or removed).
  const failing = evidence.items.some((it) => it.status === 'failed');
  useEffect(() => { if (!failing) setProblem((p) => (p === UPLOAD_PROBLEM ? '' : p)); }, [failing]);

  const load = useCallback(async (id) => {
    try {
      const res = await api.get(`/reviews/${id}`, { __skipOops: true });
      if (shown.current === id) { setData(res.data); setError(''); }
    } catch (err) {
      if (shown.current === id) setError(errorText(err, 'Could not open this review.'));
    }
  }, []);
  useEffect(() => {
    if (!reviewId) return;
    setData(null); setError(''); setNote(''); setProblem(''); setAsking(action || null);
    load(reviewId);
    // Files picked for a decision that was never sent are taken back when the window moves on or closes.
    return () => forget({ discard: true });
  }, [reviewId, action, load, forget]);
  // New comments, a resubmission or someone else's decision show while the window is open.
  const openTask = data?.task?.id;
  useEffect(() => {
    if (!reviewId || !openTask) return undefined;
    return subscribe('todo:changed', (e) => { if (Number(e?.todoId) === openTask) load(reviewId); });
  }, [subscribe, reviewId, openTask, load]);

  // The task's current round: a link from an older notification still shows where things stand now.
  const review = data ? [...data.rounds].reverse().find((r) => r.status !== 'withdrawn') || data.review : null;
  const task = data?.task;
  const mine = !!review && review.task_owner_id === user?.id;
  const sentBack = !!review && SENT_BACK.includes(review.status) && !review.task_done;

  const decide = async (decision) => {
    const text = note.trim();
    if (decision !== 'approve' && !text) { setProblem(ASK[decision].missing); return; }
    if (decision === 'approve') {
      const ok = await confirmDialog({ title: 'Approve this task?', message: `"${task.title}" will be marked Completed.`, confirmLabel: 'Approve' });
      if (!ok) return;
    }
    setBusy(true); setProblem('');
    try {
      // Every chosen file must be uploaded first: a rework request never goes out without its evidence.
      const files = decision === 'approve' ? { ids: [] } : await evidenceIds(evidence, review.id);
      if (files.error) { setProblem(files.error); return; }
      const body = decision === 'approve' ? { note: text } : { note: text, attachment_ids: files.ids };
      const res = await api.post(`/reviews/${review.id}/${decision}`, body, { __skipOops: true });
      showToast({
        message: decision === 'approve' ? (res.data.rolled_to ? `Approved. Repeats on ${formatDue(res.data.rolled_to)}` : 'Approved. The task is Completed.') : ASK[decision].done,
        tone: 'success',
      });
      setNote(''); setAsking(null);
      evidence.clear();
      await load(reviewId);
      onChanged();
    } catch (err) {
      setProblem(errorText(err, 'Could not save your decision.'));
      load(reviewId);
    } finally {
      setBusy(false);
    }
  };

  const fact = (label, value) => (
    <View key={label} style={{ minWidth: 130, flexGrow: 1, flexBasis: '30%' }}>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>{label}</Text>
      <Text style={{ fontSize: 14, color: colors.gray[900], fontWeight: '600' }}>{value || '–'}</Text>
    </View>
  );
  const body = { fontSize: fontSize.base, color: colors.gray[800], lineHeight: 20 };
  const quiet = { fontSize: fontSize.sm, color: colors.gray[500] };
  const files = data?.files || [];
  // Work evidence the employee sent with a round (the server's `submitted_files`; older servers: match the ids).
  const sentWith = (round) => round.submitted_files || files.filter((f) => (round.attachment_ids || []).includes(f.id));
  const nFiles = (n) => (n === 1 ? '1 file' : `${n} files`);
  const thisRound = data?.rounds?.find((r) => r.id === review?.id);
  // The task's own files, less this round's work files (shown just above under "Submitted work").
  const shownAbove = new Set(thisRound ? sentWith(thisRound).map((f) => f.id) : []);
  const taskFiles = files.filter((f) => !f.comment_id && !shownAbove.has(f.id));
  const completed = review?.task_done ? review.task_done_at : null;

  return (
    <Modal open={!!reviewId} onClose={onClose} title="Review" width={720}>
      <ScrollView style={{ maxHeight: 660 }} contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.lg }} keyboardShouldPersistTaps="handled">
        {!data && !error && <ActivityIndicator color={BRAND} style={{ marginVertical: spacing.xl }} />}
        {!!error && <Text style={[body, { color: colors.red[600], paddingVertical: spacing.lg }]}>{error}</Text>}
        {!!data && (
          <>
            <Text style={{ fontSize: 20, fontWeight: '700', color: colors.gray[900], marginTop: spacing.sm, wordBreak: 'break-word' }} selectable>{task.title}</Text>
            {!!task.parent_title && <Text style={quiet}>Sub-task of {task.parent_title}</Text>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm }}>
              <StatusBadge status={review.status} kind={review.decision_kind} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <PriorityFlag priority={task.priority} size={13} />
                <Text style={{ fontSize: 13, color: colors.gray[700] }}>{PRIORITY[task.priority]?.label || PRIORITY[4].label}</Text>
              </View>
            </View>

            {review.can_decide && !asking && (
              <View style={{ marginTop: spacing.md, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                <Button label="Approve" icon="checkmark-done" tone="solid" disabled={busy} onPress={() => decide('approve')} />
                <Button label="Request Rework" icon="arrow-undo" tone="danger" disabled={busy} onPress={() => { setAsking('rework'); setProblem(''); }} />
                <Button label="Push to Tomorrow" icon="calendar" disabled={busy} onPress={() => { setAsking('push'); setProblem(''); }} />
              </View>
            )}
            {review.can_decide && !!asking && (
              <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
                <Text style={{ fontSize: fontSize.base, fontWeight: '700', color: colors.gray[900] }}>{ASK[asking].title}</Text>
                {asking === 'push' && <Text style={quiet}>The due date becomes tomorrow. The task is not approved: it comes back to you for review.</Text>}
                <Input key={asking} value={note} onChangeText={(v) => { setNote(v); setProblem(''); }} multiline autoFocus maxLength={2000} placeholder={ASK[asking].placeholder} accessibilityLabel="Review comment" />
                <ReworkEvidence att={evidence} targetId={review.id} active disabled={busy} />
                {!!problem && <Text style={{ color: colors.red[600], fontSize: fontSize.sm }}>{problem}</Text>}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  <Button label={evidence.busy ? 'Uploading files…' : ASK[asking].confirm} icon={evidence.busy ? 'cloud-upload-outline' : ASK[asking].icon} tone="solid" disabled={busy || evidence.busy} onPress={() => decide(asking)} />
                  <Button label="Cancel" disabled={busy} onPress={() => { setAsking(null); setProblem(''); evidence.clear({ discard: true }); }} />
                </View>
              </View>
            )}
            {(!review.can_decide || !asking) && !!problem && <Text style={{ color: colors.red[600], fontSize: fontSize.sm, marginTop: spacing.sm }}>{problem}</Text>}
            {sentBack && (
              <View style={{ marginTop: spacing.md }}>
                <ReworkBanner mine={mine} review={{ kind: review.decision_kind, by: review.decided_by_name || review.reviewer_name, note: review.decision_note, at: review.decided_at, new_due_date: review.new_due_date, files: review.decision_files }}>
                  {mine && <Button small label="Resubmit for Review" icon="send" tone="solid" onPress={() => onResubmit({ todoId: task.id, reviewerId: review.reviewer_id })} />}
                  {mine && <Button small label="Open task" icon="create-outline" onPress={() => { onClose(); openTab('Todos', { highlightId: task.id }); }} />}
                </ReworkBanner>
              </View>
            )}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md }}>
              {fact('Assigned employee', review.assigned_to)}
              {fact('Reviewer', review.reviewer_name)}
              {fact('Submitted', when(review.submitted_at))}
              {fact('Department', review.department_name)}
              {fact('Business', task.business_name || 'Personal')}
              {fact('Task status', sentBack && task.status === 'todo' ? 'Rework required' : TASK_STATUS[task.status] || task.status)}
              {fact('Due date', task.due_date ? formatDue(task.due_date) : '')}
              {fact('Created by', task.created_by_name)}
              {!!completed && fact('Completed', when(completed))}
              {!!task.labels?.length && fact('Labels', task.labels.join(', '))}
            </View>

            {!!thisRound && (!!thisRound.submit_note || !!sentWith(thisRound).length) && (
              <>
                <Heading>Submitted work</Heading>
                <Text style={quiet}>From {thisRound.submitter_name} · {when(thisRound.submitted_at)}</Text>
                {!!thisRound.submit_note && <Text style={body} selectable>{thisRound.submit_note}</Text>}
                {!!sentWith(thisRound).length && <AttachmentList items={sentWith(thisRound)} />}
              </>
            )}

            <Heading>Description</Heading>
            <Text style={task.notes ? body : quiet} selectable>{task.notes || 'No description.'}</Text>

            {!!data.subtasks.length && (
              <>
                <Heading>Sub-tasks · {data.subtasks.filter((s) => s.is_done).length} of {data.subtasks.length} done</Heading>
                {data.subtasks.map((s) => (
                  <View key={s.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 3 }}>
                    <Ionicons name={s.is_done ? 'checkmark-circle' : 'ellipse-outline'} size={17} color={s.is_done ? colors.green[600] : colors.gray[400]} />
                    <Text style={[body, { flex: 1 }]}>{s.title}{s.assignee_name ? ` · ${s.assignee_name}` : ''}</Text>
                  </View>
                ))}
              </>
            )}

            {!!taskFiles.length && (
              <>
                <Heading>Attachments</Heading>
                <AttachmentList items={taskFiles} />
              </>
            )}

            <Heading>Review comments</Heading>
            <ReviewThread reviewId={review.id} items={data.thread} mine={mine} onPosted={(thread) => setData((d) => ({ ...d, thread }))} />

            <Heading>Review history</Heading>
            {data.rounds.map((r) => (
              <View key={r.id} style={{ borderLeftWidth: 2, borderColor: colors.brand[200], paddingLeft: spacing.md, paddingVertical: 4, marginBottom: spacing.sm, gap: 3 }}>
                <Text style={{ fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[900] }}>Round {r.round}{r.round > 1 ? ' · resubmitted' : ''}</Text>
                <Text style={body}>{r.submitter_name} submitted it to {r.reviewer_name} · {when(r.submitted_at)}</Text>
                {!!r.submit_note && <Text style={[body, { color: colors.gray[600] }]} selectable>“{r.submit_note}”</Text>}
                {!!sentWith(r).length && (
                  <>
                    <Text style={quiet}>Work files from {r.submitter_name} · {nFiles(sentWith(r).length)}</Text>
                    <AttachmentList items={sentWith(r)} />
                  </>
                )}
                {r.submitted_notes != null && r.submitted_notes !== (task.notes || '') && (
                  <Text style={quiet} selectable>Description as submitted: {r.submitted_notes || 'none'}</Text>
                )}
                <StatusBadge status={r.status} kind={r.decision_kind} />
                {!!r.decided_at && (
                  <Text style={quiet}>
                    {r.status === 'withdrawn' ? 'Withdrawn' : `${r.decision_kind === 'push' ? 'Pushed to tomorrow' : DECIDED[r.status]} by ${r.decided_by_name || r.reviewer_name}`} · {when(r.decided_at)}
                  </Text>
                )}
                {!!r.new_due_date && <Text style={body}>Due date: {dayText(r.previous_due_date)} → {dayText(r.new_due_date)}</Text>}
                {!!r.decision_note && <Text style={body} selectable>{r.status === 'approved' || r.status === 'withdrawn' ? r.decision_note : `Comment: ${r.decision_note}`}</Text>}
                {!!r.decision_files?.length && (
                  <>
                    <Text style={quiet}>Correction files from {r.decided_by_name || r.reviewer_name} · {nFiles(r.decision_files.length)}</Text>
                    <AttachmentList items={r.decision_files} />
                  </>
                )}
              </View>
            ))}
            {!!completed && <Text style={{ fontSize: fontSize.sm, fontWeight: '700', color: colors.green[600] }}>Completed {when(completed)}</Text>}

            <Heading>Task comments</Heading>
            {!data.comments.length && <Text style={quiet}>No comments on this task.</Text>}
            {data.comments.map((c) => (
              <View key={c.id} style={{ paddingVertical: 5 }}>
                <Text style={{ fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[900] }}>{c.author || 'Someone'} <Text style={{ fontWeight: '400', color: colors.gray[400] }}>{when(c.created_at)}</Text></Text>
                <Text style={body} selectable>{c.body}</Text>
                {!!files.filter((f) => f.comment_id === c.id).length && <AttachmentList items={files.filter((f) => f.comment_id === c.id)} />}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </Modal>
  );
}
