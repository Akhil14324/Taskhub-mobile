import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, BRAND } from '../../theme/theme';
import { Card } from '../departments/parts';
import { fmtDate, openingTone } from './model';
import { Legend } from './TaskCard';

function Figure({ label, value, color, sub }) {
  const colors = useColors();
  return (
    <View style={{ flexGrow: 1, flexBasis: 130, gap: 1 }}>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>{label}</Text>
      <Text style={{ fontSize: 19, fontWeight: '800', color: color || colors.gray[900] }}>{value}</Text>
      {!!sub && <Text style={{ fontSize: 11, color: colors.gray[500] }}>{sub}</Text>}
    </View>
  );
}

export function Bar({ actual, planned }) {
  const colors = useColors();
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.gray[200] }} accessibilityLabel={`Progress ${actual}%${planned == null ? '' : `, planned ${planned}%`}`}>
      <View style={{ height: 8, borderRadius: 4, width: `${Math.min(100, actual)}%`, backgroundColor: BRAND }} />
      {planned != null && <View style={{ position: 'absolute', left: `${Math.min(99.5, planned)}%`, top: -3, width: 2, height: 14, backgroundColor: colors.gray[900] }} />}
    </View>
  );
}

/** The fixed target and how the build stands against it, on every view. The target date is never moved by the forecast. */
export default function DeadlineHeader({ summary: s }) {
  const colors = useColors();
  const tone = { green: colors.green[600], amber: colors.amber[600], red: colors.red[600], grey: colors.gray[600] }[openingTone(s.buffer_working_days)];
  const behind = s.progress.planned == null ? null : Math.round((s.progress.planned - s.progress.actual) * 10) / 10;
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        <Figure label="Days remaining" value={s.days_left} sub={`Target ${fmtDate(s.target_date, { weekday: false })} (fixed)`} />
        <Figure label="Forecast completion" value={s.forecast_date ? fmtDate(s.forecast_date, { weekday: false }) : 'Not worked out'} color={tone}
          sub={s.construction_forecast_date ? `Building complete ${fmtDate(s.construction_forecast_date, { weekday: false })}` : null} />
        <Figure label="Schedule buffer" value={s.buffer_working_days == null ? '-' : `${s.buffer_working_days} days`} color={tone} sub={s.buffer_working_days < 0 ? 'working days late' : 'working days to spare'} />
        <Figure label="Progress" value={`${s.progress.actual}%`} sub={s.progress.planned == null ? 'No baseline to plan against' : `Planned ${s.progress.planned}% · ${behind > 0 ? `${behind} points behind` : 'on or ahead of plan'}`} />
        <Figure label="Critical-path delays" value={s.critical_delays} color={s.critical_delays ? colors.red[600] : colors.green[600]} />
        <Figure label="Could affect deadline" value={s.could_affect} sub="10 working days of slack or less" />
      </View>
      <Bar actual={s.progress.actual} planned={s.progress.planned} />
      <Legend />
    </Card>
  );
}
