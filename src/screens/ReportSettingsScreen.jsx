import { useCallback, useEffect, useState } from 'react';
import { View, Text, Switch, ScrollView, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../api/client';
import BackTitle from '../components/BackTitle';
import { useColors } from '../context/ThemeContext';
import { spacing, radius, BRAND } from '../theme/theme';
import { glass } from '../theme/glass';
import { formatTime, formatDayHeader } from '../utils/dates';
import { confirmDialog, showToast } from '../utils/events';

/** Turns the daily report rules on or off for everyone (GET/PUT /api/report-settings, leadership only). */
export default function ReportSettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/report-settings', { __skipOops: true });
      setSettings(res.data.settings); setError(null);
    } catch (e) { setError(e?.response?.data?.error || 'Could not load the settings'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggle = async (enabled) => {
    const ok = await confirmDialog(enabled
      ? {
        title: 'Turn the daily report on?',
        message: `From today everyone who must report gets reminders, and each day locks at ${formatTime(settings.lock_time)}. A locked day cannot be reopened.`,
        confirmLabel: 'Turn on',
      }
      : { title: 'Turn the daily report off?', message: 'Reminders and the daily lock stop for everyone.', confirmLabel: 'Turn off' });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await api.put('/report-settings', { enabled }, { __skipOops: true });
      setSettings(res.data.settings);
      showToast({ message: enabled ? 'Daily report is on' : 'Daily report is off', tone: 'success' });
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not save', icon: 'alert-circle-outline' });
    } finally {
      setSaving(false);
    }
  };

  const line = { fontSize: 14, color: colors.gray[700] };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top }}>
      <View style={{ padding: spacing.lg }}>
        <BackTitle title="Daily report settings" style={{ fontSize: 22, fontWeight: '700', color: colors.gray[900] }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: 60 + insets.bottom, gap: spacing.md }}>
        {error ? <Text style={line}>{error}</Text> : !settings ? <ActivityIndicator color={BRAND} /> : (
          <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900] }}>Daily report</Text>
                <Text style={{ fontSize: 13, color: colors.gray[500] }}>
                  {settings.enabled ? `On${settings.start_date ? ` since ${formatDayHeader(settings.start_date)}` : ''}` : 'Off. The app works as before.'}
                </Text>
              </View>
              <Switch accessibilityLabel="Daily report" value={settings.enabled} onValueChange={toggle} disabled={saving} trackColor={{ true: BRAND }} thumbColor="#ffffff" activeThumbColor="#ffffff" />
            </View>
            <View style={{ gap: 4 }}>
              <Text style={line}>Reminders at {settings.remind_times.map(formatTime).join(' and ')}</Text>
              <Text style={line}>Locks at {formatTime(settings.lock_time)}</Text>
              <Text style={line}>Managers are told at {formatTime(settings.manager_alert_time)}</Text>
              <Text style={line}>Follow-up after {settings.followup_after_days} working days with no action</Text>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
