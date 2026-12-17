import { useState } from 'react';
import { View, Text } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { Button, Input, dayText, errorText, when } from './parts';
import { AttachmentList } from '../todos/collab';

const TAGS = {
  submitted: ['Submitted for review', 'brand'],
  rework: ['Rework requested', 'amber'],
  push: ['Pushed to tomorrow', 'amber'],
  rejected: ['Rejected', 'red'],
  approved: ['Approved', 'green'],
};

function Badge({ label, tone }) {
  const colors = useColors();
  const scale = colors[tone] || colors.gray;
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, backgroundColor: scale[50], borderWidth: 1, borderColor: scale[100] }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: tone === 'gray' ? colors.gray[600] : scale[700] }}>{label}</Text>
    </View>
  );
}

/**
 * The review comments of a task: what was written when work was sent, the reviewer's decisions, and the comments and
 * replies between them, each with who, in which role, and when. `mine` says whether I am the employee on it.
 */
export default function ReviewThread({ reviewId, items = [], mine, onPosted }) {
  const colors = useColors();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const post = async () => {
    const body = text.trim();
    if (!body) { setProblem('Write a comment first.'); return; }
    setBusy(true); setProblem('');
    try {
      const res = await api.post(`/reviews/${reviewId}/comments`, { body }, { __skipOops: true });
      setText('');
      onPosted?.(res.data.thread);
    } catch (err) {
      setProblem(errorText(err, 'Could not post your comment.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      {!items.length && <Text style={{ fontSize: fontSize.sm, color: colors.gray[500] }}>No review comments yet.</Text>}
      {items.map((c) => {
        const tag = TAGS[c.kind];
        return (
          <View key={c.key} style={{ padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.gray[50], borderWidth: 1, borderColor: colors.gray[200], gap: 4 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[900] }}>{c.name}</Text>
              <Badge label={c.role === 'reviewer' ? 'Reviewer' : 'Employee'} tone={c.role === 'reviewer' ? 'brand' : 'gray'} />
              {!!tag && <Badge label={c.new_due_date ? `${tag[0]} · due ${dayText(c.new_due_date)}` : tag[0]} tone={tag[1]} />}
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>{when(c.at)}</Text>
            </View>
            <Text style={{ fontSize: fontSize.base, color: colors.gray[800], lineHeight: 20, wordBreak: 'break-word' }} selectable>{c.body}</Text>
            {!!c.files?.length && <AttachmentList items={c.files} />}
          </View>
        );
      })}
      <Input value={text} onChangeText={(v) => { setText(v); setProblem(''); }} multiline maxLength={2000}
        placeholder={mine ? 'Reply to the reviewer or give an update' : 'Comment: issues, missing information, improvements'}
        accessibilityLabel={mine ? 'Your reply' : 'New review comment'} />
      {!!problem && <Text style={{ color: colors.red[600], fontSize: fontSize.sm }}>{problem}</Text>}
      <View style={{ alignSelf: 'flex-start' }}>
        <Button small label={mine ? 'Send reply' : 'Add comment'} icon="chatbubble-outline" disabled={busy} onPress={post} />
      </View>
    </View>
  );
}
