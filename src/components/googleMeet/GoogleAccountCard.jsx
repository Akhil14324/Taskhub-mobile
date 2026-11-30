import { useState } from 'react';
import { View, Text, Platform, Linking } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { Button, errorText } from './parts';

/** Administrators: which Google account makes the meetings, and connecting or disconnecting it. */
export default function GoogleAccountCard({ google, onChanged }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const small = { fontSize: fontSize.sm, color: colors.gray[600] };

  const connect = async () => {
    setBusy(true); setProblem('');
    // Opened at once, so the browser does not block it as a pop-up.
    const popup = Platform.OS === 'web' ? window.open('', '_blank') : null;
    try {
      const res = await api.post('/google/connect', {}, { __skipOops: true });
      if (popup) { popup.opener = null; popup.location.href = res.data.url; } else await Linking.openURL(res.data.url);
    } catch (err) {
      popup?.close();
      setProblem(errorText(err, 'Could not start the Google sign-in.'));
    }
    setBusy(false);
  };
  const disconnect = async () => {
    const ok = await confirmDialog({ title: 'Disconnect the Google account?', message: 'No new meetings can be scheduled until it is connected again. Meetings already made stay.', confirmLabel: 'Disconnect', destructive: true });
    if (!ok) return;
    setBusy(true); setProblem('');
    try {
      await api.delete('/google/connection', { __skipOops: true });
      showToast({ message: 'Google account disconnected', tone: 'success' });
    } catch (err) {
      setProblem(errorText(err, 'Could not disconnect it.'));
    }
    setBusy(false);
    onChanged?.();
  };

  const headline = !google.configured ? 'Google Meet is not set up on the server'
    : google.connected ? `Connected: ${google.organizer_email}`
      : google.status === 'revoked' ? 'Google access has stopped working' : 'No company Google account connected';

  return (
    <View style={{ padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: google.connected ? colors.gray[200] : colors.amber[100], backgroundColor: google.connected ? colors.white : colors.amber[50], gap: 6 }}>
      <Text style={{ fontSize: fontSize.base, fontWeight: '700', color: colors.gray[900] }}>{headline}</Text>
      {!google.configured && <Text style={small}>Set on the server: {(google.missing || []).join(', ')}</Text>}
      {google.configured && !google.connected && <Text style={small}>Sign in as {google.allowed_account}. Only that Google Workspace account is accepted. {google.last_error || ''}</Text>}
      {google.connected && <Text style={small}>Every meeting made in TaskHub uses this account.</Text>}
      {!!problem && <Text style={{ fontSize: fontSize.sm, color: colors.red[600] }}>{problem}</Text>}
      {google.configured && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Button small tone={google.connected ? 'plain' : 'solid'} icon="logo-google" label={google.connected ? 'Connect again' : 'Connect Google account'} disabled={busy} onPress={connect} />
          {google.connected && <Button small tone="danger" label="Disconnect" disabled={busy} onPress={disconnect} />}
          {!google.connected && <Button small icon="refresh" label="I have signed in" disabled={busy} onPress={onChanged} />}
        </View>
      )}
    </View>
  );
}
