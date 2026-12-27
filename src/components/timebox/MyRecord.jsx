import { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { glass } from '../../theme/glass';
import { formatDayHeader } from '../../utils/dates';

/** My record (or, with `userId`, that of someone below me): each day as sent or missed, and what was not finished. */
export default function MyRecord({ userId = null }) {
  const colors = useColors();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    try {
      const res = await api.get('/report-days', { params: userId ? { user_id: userId } : {}, __skipOops: true });
      setData(res.data); setError(null);
    } catch (e) { setError(e?.response?.data?.error || 'Could not load the record'); }
  }, [userId]);
  useEffect(() => { setData(null); load(); }, [load]);

  if (error) return <Text style={{ color: colors.gray[600] }}>{error}</Text>;
  if (!data) return <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />;
  const card = { backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: 4 };
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        {[7, 30].map((n) => (
          <View key={n} {...glass('card')} style={[card, { flex: 1 }]}>
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>Last {n} days</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{data.counts[n].sent} sent, {data.counts[n].missed} missed</Text>
            <Text style={{ fontSize: 13, color: colors.gray[600] }}>{data.counts[n].not_finished} not finished</Text>
          </View>
        ))}
      </View>
      {!data.days.length && <Text style={{ color: colors.gray[500] }}>No days recorded yet.</Text>}
      {data.days.map((d) => {
        const open = d.items.filter((i) => !i.done);
        return (
          <View key={d.date} {...glass('card')} style={card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{formatDayHeader(d.date)}</Text>
              <Text style={{ fontSize: 13, fontWeight: '600', color: d.status === 'missed' ? colors.red[600] : colors.green[600] }}>{d.status === 'missed' ? 'Missed' : 'Sent'}</Text>
            </View>
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>{d.items.length - open.length} done, {open.length} not finished{d.filled_late ? ' · filled in later' : ''}</Text>
            {open.map((i, k) => (
              <View key={k} style={{ paddingTop: 4 }}>
                <Text style={{ fontSize: 13, color: colors.gray[900] }}>{i.text}{i.carried_days ? ` · carried ${i.carried_days} day${i.carried_days === 1 ? '' : 's'}` : ''}</Text>
                <Text selectable style={{ fontSize: 13, color: colors.gray[600] }}>{i.reason || 'No reason given'}</Text>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}
