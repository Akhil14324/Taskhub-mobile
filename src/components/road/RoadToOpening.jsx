import { useState } from 'react';
import { View, Text, ActivityIndicator, Platform, Linking, ScrollView } from 'react-native';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { SlideGroup, SlideItem } from '../SlideGroup';
import AnimatedPressable from '../AnimatedPressable';
import { Button } from '../departments/parts';
import useRoad from './useRoad';
import useIsTouch from '../../hooks/useTouch';
import TodayTab from './TodayTab';
import MapTab from './MapTab';
import BlockersTab from './BlockersTab';
import CriticalTab from './CriticalTab';
import FloorProgress from './FloorProgress';
import TodayWork from './TodayWork';
import DeadlineHeader from './DeadlineHeader';
import PlanTab from './PlanTab';
import FloorsTab from './FloorsTab';
import { ApprovalsTab, OrdersTab, DrawingsTab } from './ListTabs';
import SettingsTab from './SettingsTab';
import ActivitySheet from './ActivitySheet';
import AddStepSheet from './AddStepSheet';

const TABS = [['today', 'Today'], ['map', 'Dependency map'], ['floors', 'Floors'], ['timeline', 'Timeline'], ['blockers', 'Blockers'], ['critical', 'Critical path'], ['approvals', 'Approvals'], ['orders', 'Orders'], ['drawings', 'Drawings'], ['settings', 'Settings']];

/**
 * Road to opening: the whole hospital build as one network of steps that wait for each other. Today, the Dependency
 * map, Floors, Timeline (Gantt), Blockers, Critical path, Approvals, Orders, Drawings and Settings. Opened from Departments; no sidebar entry.
 */
export default function RoadToOpening({ programmeId, onOpenTask }) {
  const colors = useColors();
  const touch = useIsTouch();
  const [tab, setTab] = useState('today');
  const [openId, setOpenId] = useState(null);
  const [sheet, setSheet] = useState(null); // the weekly sheet text
  const [adding, setAdding] = useState(null); // false/null closed; { start? } open (start = the step the new one follows)
  const r = useRoad(programmeId);

  const share = async () => {
    try {
      const res = await api.get(`/programmes/${programmeId}/weekly-sheet`, { params: { format: 'text' }, responseType: 'text', transformResponse: (x) => x, __skipOops: true });
      setSheet(String(res.data));
    } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not make the sheet', tone: 'error' }); }
  };
  const copy = async () => { try { if (Platform.OS === 'web' && navigator.clipboard) { await navigator.clipboard.writeText(sheet); showToast({ message: 'Copied. Paste it into WhatsApp.' }); } } catch { showToast({ message: 'Copy did not work. Select the text and copy it.', tone: 'error' }); } };
  const download = async (path, name) => {
    try {
      const res = await api.get(path, { responseType: 'blob', __skipOops: true });
      const url = URL.createObjectURL(res.data); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { showToast({ message: 'Could not download it', tone: 'error' }); }
  };

  if (r.error) return <Text style={{ color: colors.red[600] }}>{r.error}</Text>;
  if (!r.road || !r.acts || !r.board) return <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />;
  const may = !!r.road.may_edit;
  const open = (id) => setOpenId(id);

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <SlideGroup style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, maxWidth: '100%' }} pillStyle={{ borderRadius: radius.full }}>
            {TABS.map(([k, l]) => (
              <SlideItem key={k} active={tab === k}>
                <AnimatedPressable onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} accessibilityLabel={l} style={{ paddingHorizontal: 14, paddingVertical: 8, minHeight: touch ? 40 : undefined, justifyContent: 'center', borderRadius: radius.full }}>
                  <Text style={{ fontSize: 14, fontWeight: tab === k ? '700' : '500', color: tab === k ? colors.gray[900] : colors.gray[600] }}>{l}</Text>
                </AnimatedPressable>
              </SlideItem>
            ))}
          </SlideGroup>
        {may && <Button small tone="solid" icon="add" label="Add a step" onPress={() => setAdding({})} />}
        {Platform.OS === 'web' && <Button small icon="download-outline" label="Excel" onPress={() => download(`/programmes/${programmeId}/export.xlsx`, 'road-to-opening.xlsx')} />}
      </View>

      <DeadlineHeader summary={r.board.summary} />

      {tab === 'today' && <TodayWork acts={r.acts} byId={r.byId} departments={r.departments} floors={r.floors} onOpen={open} />}
      {tab === 'today' && <TodayTab programmeId={programmeId} road={r.road} onOpen={open} may={may} onChanged={r.reload} onShare={share} />}
      {tab === 'map' && <MapTab programmeId={programmeId} board={r.board} may={may} onChanged={r.reload} road={r.road} acts={r.acts} links={r.links} byId={r.byId} today={r.today} onOpen={open} floors={r.floors} departments={r.departments} />}
      {tab === 'blockers' && <BlockersTab acts={r.acts} byId={r.byId} departments={r.departments} onOpen={open} />}
      {tab === 'critical' && <CriticalTab acts={r.acts} links={r.links} byId={r.byId} onOpen={open} />}
      {tab === 'timeline' && <PlanTab collapsibleFloors road={r.road} acts={r.acts} links={r.links} byId={r.byId} floors={r.floors} departments={r.departments} today={r.today} onOpen={open} />}
      {tab === 'floors' && <FloorProgress board={r.board} byId={r.byId} onOpen={open} />}
      {tab === 'floors' && <FloorsTab programmeId={programmeId} acts={r.acts} floors={r.floors} today={r.today} onOpen={open} may={may} />}
      {tab === 'approvals' && <ApprovalsTab programmeId={programmeId} acts={r.acts.filter((a) => a.kind === 'approval')} today={r.today} onOpen={open} may={may} onChanged={r.reload} />}
      {tab === 'orders' && <OrdersTab programmeId={programmeId} businessId={r.road.programme.business_id} today={r.today} onOpenTask={onOpenTask} may={may} />}
      {tab === 'drawings' && <DrawingsTab programmeId={programmeId} may={may} />}
      {tab === 'settings' && <SettingsTab programmeId={programmeId} road={r.road} may={may} onChanged={r.reload} />}

      <ActivitySheet programmeId={programmeId} activityId={openId} byId={r.byId} road={r.road} onAddAfter={(a) => { setOpenId(null); setAdding({ start: a }); }} onEditStep={(a) => { setOpenId(null); setAdding({ edit: a }); }} mayEdit={may} onClose={() => setOpenId(null)} onOpen={open} onOpenTask={(id) => { setOpenId(null); onOpenTask?.(id); }} onChanged={r.reload} />
      <AddStepSheet visible={!!adding} start={adding?.start} edit={adding?.edit} programmeId={programmeId} road={r.road} departments={r.departments} floors={r.floors} onClose={() => setAdding(null)} onAdded={(a) => { r.reload(); setOpenId(a.id); }} />
      <BottomSheet visible={sheet != null} onClose={() => setSheet(null)}>
        <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.gray[900] }}>Next 2 weeks</Text>
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>For the team and the contractors: copy it into WhatsApp or print the PDF. Nobody outside TaskHub needs a login.</Text>
          <Text selectable style={{ fontSize: 13, color: colors.gray[900], fontFamily: Platform.OS === 'web' ? 'monospace' : undefined }}>{sheet}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button tone="solid" icon="copy-outline" label="Copy" onPress={copy} />
            {Platform.OS === 'web' && <Button icon="document-outline" label="PDF" onPress={() => download(`/programmes/${programmeId}/weekly-sheet?format=pdf`, 'next-2-weeks.pdf')} />}
          </View>
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
