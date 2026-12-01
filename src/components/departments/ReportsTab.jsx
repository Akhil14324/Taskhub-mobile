import { useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize, BRAND } from '../../theme/theme';
import { toXlsxBook, downloadBytes, XLSX_TYPE } from '../../utils/xlsxWrite';
import { Button, Card } from './parts';
import { byEmployee, countsOf, reportSheets, REPORT_COLUMNS } from './model';

const NAME_W = 250;
const CELL_W = 96;

function Row({ name, counts, bold, indent = 0, head, onPress, open }) {
  const colors = useColors();
  const cell = { width: CELL_W, textAlign: 'right', paddingHorizontal: 8, fontSize: head ? 12 : fontSize.sm, fontWeight: head || bold ? '700' : '400', color: head ? colors.gray[500] : colors.gray[900] };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, borderBottomWidth: 1, borderColor: colors.gray[100], backgroundColor: bold ? colors.gray[50] : 'transparent' }}>
      <Pressable disabled={!onPress} onPress={onPress} accessibilityLabel={onPress ? `Employees in ${name}` : undefined} style={{ width: NAME_W, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8 + indent }}>
        {!!onPress && <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={13} color={colors.gray[500]} />}
        <Text numberOfLines={1} style={{ flex: 1, fontSize: head ? 12 : fontSize.sm, fontWeight: head || bold ? '700' : '400', color: head ? colors.gray[500] : colors.gray[900] }}>{name}</Text>
      </Pressable>
      {REPORT_COLUMNS.map(([k, label]) => (
        <View key={k}>
          <Text style={[cell, !head && k === 'overdue' && counts[k] ? { color: '#c9304a', fontWeight: '700' } : null]}>
            {head ? label : counts[k] === null ? '–' : k === 'percent' ? `${counts[k]}%` : counts[k]}
          </Text>
          {!head && k === 'percent' && counts.percent !== null && (
            <View style={{ marginHorizontal: 8, height: 3, borderRadius: 2, backgroundColor: colors.gray[200] }}>
              <View style={{ width: `${counts.percent}%`, height: 3, borderRadius: 2, backgroundColor: '#00854d' }} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

function Table({ first, children }) {
  return (
    <ScrollView horizontal>
      <View>
        <Row head name={first} counts={{}} />
        {children}
      </View>
    </ScrollView>
  );
}

/** Business-wise and department-wise numbers for the filtered tasks, and who carries them. */
export default function ReportsTab({ groups, tasks, today }) {
  const colors = useColors();
  const [open, setOpen] = useState({});
  const all = countsOf(tasks, today);
  const stats = [['Total tasks', all.total], ['Completed', all.completed], ['Pending', all.pending], ['In progress', all.progress], ['Under review', all.review], ['Overdue', all.overdue], ['Completion', all.percent === null ? '–' : `${all.percent}%`]];
  const title = { fontSize: 15, fontWeight: '700', color: colors.gray[900] };
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {stats.map(([label, value]) => (
          <Card key={label} style={{ flexGrow: 1, flexBasis: 120, gap: 2 }}>
            <Text style={{ fontSize: 12, color: colors.gray[500], fontWeight: '600' }}>{label}</Text>
            <Text style={{ fontSize: 24, fontWeight: '800', color: label === 'Overdue' && value ? '#c9304a' : colors.gray[900] }}>{value}</Text>
          </Card>
        ))}
      </View>
      {Platform.OS === 'web' && (
        <View style={{ alignSelf: 'flex-start' }}>
          <Button label="Export as Excel" icon="grid-outline" onPress={() => downloadBytes(`department-report-${today}.xlsx`, toXlsxBook(reportSheets(groups, today)), XLSX_TYPE)} />
        </View>
      )}
      <Card>
        <Text style={title}>By business and department</Text>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>Tap a department to see each employee’s share.</Text>
        <Table first="Business / department">
          {groups.map((g) => (
            <View key={g.key}>
              <Row bold name={g.business?.name || 'No business'} counts={countsOf(g.tasks, today)} />
              {g.departments.map((d) => (
                <View key={d.key}>
                  <Row indent={14} name={d.name} counts={countsOf(d.tasks, today)} open={open[d.key]} onPress={d.tasks.length ? () => setOpen((o) => ({ ...o, [d.key]: !o[d.key] })) : undefined} />
                  {open[d.key] && byEmployee(d.tasks, today).map((p) => <Row key={p.id} indent={44} name={p.name} counts={p} />)}
                </View>
              ))}
            </View>
          ))}
        </Table>
      </Card>
      <Card>
        <Text style={title}>Employee-wise distribution</Text>
        {tasks.length ? (
          <Table first="Employee">
            {byEmployee(tasks, today).map((p) => <Row key={p.id} name={p.name} counts={p} />)}
          </Table>
        ) : <Text style={{ color: BRAND }}>No tasks match these filters.</Text>}
      </Card>
    </View>
  );
}
