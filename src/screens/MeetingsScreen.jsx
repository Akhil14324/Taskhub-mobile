import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, AppState } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useColors } from '../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../theme/theme';
import useIsDesktop from '../hooks/useBreakpoint';
import BackTitle from '../components/BackTitle';
import { Chip } from '../components/kit';
import { openTab } from '../navigation/navigationRef';
import MeetingCard from '../components/googleMeet/MeetingCard';
import MeetingSheet from '../components/googleMeet/MeetingSheet';
import GoogleAccountCard from '../components/googleMeet/GoogleAccountCard';
import useMeetings from '../components/googleMeet/useMeetings';
import { Button } from '../components/googleMeet/parts';

/** Every meeting I may see, upcoming or past; administrators also manage the company Google account here. */
export default function MeetingsScreen() {
  const colors = useColors();
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  const [when, setWhen] = useState('upcoming');
  const { meetings, google, error, reload } = useMeetings({ when });
  const [editing, setEditing] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  // Coming back from the Google sign-in window.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => sub?.remove();
  }, [reload]);

  const pad = desktop ? spacing.xl : spacing.md;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: desktop ? 0 : insets.top }}>
      <View style={{ paddingHorizontal: pad, paddingVertical: spacing.md, backgroundColor: colors.white, borderBottomWidth: 1, borderColor: colors.gray[200], marginBottom: spacing.md }}>
        {desktop
          ? <Text style={{ fontSize: 20, fontWeight: '700', color: colors.gray[900] }}>Meetings</Text>
          : <BackTitle title="Meetings" style={{ fontSize: 22, fontWeight: '700', color: colors.gray[900] }} />}
        <Text style={{ fontSize: 14, color: colors.gray[600] }}>Google Meet meetings of your tasks and projects. Schedule one from a task or a board.</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: pad, paddingTop: 0, gap: spacing.md, paddingBottom: 140, width: '100%', maxWidth: 900 }}>
        {!!google?.can_admin && <GoogleAccountCard google={google} onChanged={reload} />}
        {!!google && !google.can_admin && !google.connected && (
          <Text style={{ fontSize: fontSize.base, color: colors.gray[600] }}>Google Meet is not connected yet. An administrator has to connect the company account.</Text>
        )}
        <View style={{ flexDirection: 'row', gap: spacing.sm }} accessibilityRole="tablist">
          <Chip label="Upcoming" active={when === 'upcoming'} onPress={() => setWhen('upcoming')} />
          <Chip label="Past" active={when === 'past'} onPress={() => setWhen('past')} />
        </View>
        {!!error && (
          <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
            <Text style={{ color: colors.red[600] }}>{error}</Text>
            <Button label="Try again" icon="refresh" onPress={reload} />
          </View>
        )}
        {!meetings && <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
        {!!meetings && !meetings.length && !error && (
          <Text style={{ padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.white, color: colors.gray[500], fontSize: fontSize.base }}>
            {when === 'past' ? 'No past meetings.' : 'No upcoming meetings.'}
          </Text>
        )}
        {(meetings || []).map((m) => (
          <MeetingCard key={m.meeting_id} meeting={m} onChanged={reload}
            onEdit={(meeting) => { setEditing(meeting); setEditOpen(true); }}
            onOpenTask={(id) => openTab('Todos', { highlightId: id })} />
        ))}
      </ScrollView>
      <MeetingSheet open={editOpen} meeting={editing} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); reload(); }} />
    </View>
  );
}
