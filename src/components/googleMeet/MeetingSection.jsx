import { useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize } from '../../theme/theme';
import MeetingCard from './MeetingCard';
import MeetingSheet from './MeetingSheet';
import useMeetings from './useMeetings';
import { Button, Label } from './parts';

/**
 * The meetings inside a task's or project's window. `canSchedule`: this person works on it. Nothing is shown to
 * others until there is a meeting or Google Meet is connected.
 */
export default function MeetingSection({ taskId, projectId, about, canSchedule, empty }) {
  const colors = useColors();
  const { meetings, google, error, reload } = useMeetings(taskId ? { task_id: taskId } : { project_id: projectId });
  const [sheet, setSheet] = useState({ open: false, meeting: null });

  if (!meetings) return null;
  const allowed = canSchedule || !!google?.can_admin;
  const offer = allowed && !!google?.connected;
  const hint = allowed && google && !google.connected && google.can_admin;
  if (!meetings.length && !offer && !hint && !error && !empty) return null;

  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
      <Label>Meetings</Label>
      {!meetings.length && !!empty && <Text style={{ fontSize: fontSize.sm, color: colors.gray[500] }}>{empty}</Text>}
      {!!error && <Text style={{ fontSize: fontSize.sm, color: colors.red[600] }}>{error}</Text>}
      {meetings.map((m) => <MeetingCard key={m.meeting_id} meeting={m} onChanged={reload} onEdit={(meeting) => setSheet({ open: true, meeting })} />)}
      {hint && <Text style={{ fontSize: fontSize.sm, color: colors.gray[500] }}>Connect the company Google account on the Meetings page to schedule meetings.</Text>}
      {offer && (
        <View style={{ alignSelf: 'flex-start' }}>
          <Button small icon="videocam-outline" label="Schedule Google Meet" onPress={() => setSheet({ open: true, meeting: null })} />
        </View>
      )}
      <MeetingSheet
        open={sheet.open} meeting={sheet.meeting} taskId={taskId} projectId={projectId} about={about}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        onSaved={() => { setSheet((s) => ({ ...s, open: false })); reload(); }}
      />
    </View>
  );
}
