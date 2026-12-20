import { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import api from '../../../api/client';
import { useColors } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useChat } from '../../../context/ChatContext';
import { spacing, BRAND } from '../../../theme/theme';
import TodoComments from '../../todos/TodoComments';
import CarryPanel from '../../todos/CarryPanel';
import { TimelineEntries } from '../../todos/TimeHealth';

const SectionTitle = ({ children }) => {
  const colors = useColors();
  return <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.4 }}>{children}</Text>;
};

/** Comments, "our read" and the full activity: selections, decisions, status changes and follow-ups. */
export default function NotesTab({ todo }) {
  const colors = useColors();
  const { user } = useAuth();
  const { subscribe } = useChat();
  const [log, setLog] = useState(null);
  const load = useCallback(async () => {
    try { setLog((await api.get(`/todos/${todo.id}/timeline`, { __skipOops: true })).data); } catch { setLog({ entries: [] }); }
  }, [todo.id]);
  useEffect(() => { setLog(null); load(); }, [load]);
  useEffect(() => subscribe('todo:changed', (e) => { if (!e?.todoId || Number(e.todoId) === todo.id) load(); }), [subscribe, todo.id, load]);
  const read = todo.workflow?.last_response;
  return (
    <View style={{ gap: spacing.lg }}>
      {!!read && (
        <View style={{ gap: 4 }}>
          <SectionTitle>Our read</SectionTitle>
          <Text style={{ fontSize: 14, lineHeight: 20, color: colors.gray[800] }}>{read}</Text>
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>A hint to help you tick what is really done. It never changes the status.</Text>
        </View>
      )}
      <CarryPanel todo={todo} />
      <View style={{ gap: spacing.sm }}>
        <SectionTitle>Comments</SectionTitle>
        <TodoComments todo={todo} />
      </View>
      <View style={{ gap: spacing.sm }}>
        <SectionTitle>Activity</SectionTitle>
        {log === null ? <ActivityIndicator color={BRAND} /> : <TimelineEntries entries={log.entries} userId={user?.id} limit={0} />}
      </View>
    </View>
  );
}
