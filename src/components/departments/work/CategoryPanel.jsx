import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, Modal, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../../api/client';
import { useColors } from '../../../context/ThemeContext';
import { useChat } from '../../../context/ChatContext';
import { spacing, radius, BRAND } from '../../../theme/theme';
import { glass } from '../../../theme/glass';
import useIsDesktop from '../../../hooks/useBreakpoint';
import { useViewport } from '../../../utils/viewport';
import { ProgressBar } from '../../goalboards/parts';
import { descendants } from '../workModel';
import useCategoryData from './useCategoryData';
import StepsTab from './StepsTab';
import QuotesTab from './QuotesTab';
import DecisionsTab from './DecisionsTab';
import VendorTab from './VendorTab';
import FilesTab from './FilesTab';
import NotesTab from './NotesTab';

/**
 * A work category opened: a side panel on desktop, the whole screen on a phone. Tabs: Steps, Quotes, Decisions,
 * Vendor and follow-up, Files, Notes and activity. `card` is the category's card from buildWork; `kids` its tree.
 */
export default function CategoryPanel({ card, kids, structure, today, initialTab = 'steps', onClose, onOpenTask, onChanged }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const win = useViewport();
  const insets = useSafeAreaInsets();
  const { subscribe } = useChat();
  const id = card?.id;
  const [tab, setTab] = useState(initialTab);
  const [todo, setTodo] = useState(null);
  const data = useCategoryData(id);

  useEffect(() => { setTab(initialTab); setTodo(null); }, [id, initialTab]);
  const loadTodo = useCallback(async () => {
    if (!id) return;
    try { setTodo((await api.get(`/todos/${id}`, { __skipOops: true })).data.todo); } catch { /* the card still shows */ }
  }, [id]);
  useEffect(() => { loadTodo(); }, [loadTodo]);
  useEffect(() => subscribe('todo:changed', (e) => { if (!e?.todoId || Number(e.todoId) === id) loadTodo(); }), [subscribe, id, loadTodo]);

  const stepIds = useMemo(() => (card ? descendants(card.id, kids).map((t) => t.id) : []), [card, kids]);
  if (!card) return null;
  const canEdit = !!(todo?.permissions?.can_edit || todo?.is_member || todo?.assignee_id);
  const quoteCount = data.quotes?.length ?? card.quotes.total;
  const openDecisions = data.decisions ? data.decisions.filter((d) => d.status !== 'decided').length : card.open_decisions;
  const tabs = [
    ['steps', 'Steps', card.total ? String(card.total) : ''],
    ['quotes', 'Quotes', quoteCount ? String(quoteCount) : ''],
    ['decisions', 'Decisions', openDecisions ? String(openDecisions) : ''],
    ['vendor', 'Vendor and follow-up', ''],
    ['files', 'Files', ''],
    ['notes', 'Notes and activity', ''],
  ];
  const width = desktop ? Math.min(1100, win.width - 64) : '100%';
  const refresh = () => { onChanged?.(); loadTodo(); data.reload(); };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={{ flex: 1, backgroundColor: colors.overlay, alignItems: 'flex-end', justifyContent: 'center' }}>
        <Pressable
          {...glass('sheet')} onPress={(e) => e.stopPropagation?.()}
          style={{ width, height: desktop ? win.height : '100%', backgroundColor: colors.page, borderLeftWidth: desktop ? 1 : 0, borderColor: colors.gray[200], overflow: 'hidden' }}
        >
          <View style={{ paddingHorizontal: desktop ? spacing.xl : spacing.md, paddingTop: desktop ? spacing.lg : insets.top + spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: desktop ? 22 : 18, lineHeight: desktop ? 28 : 23, fontWeight: '700', color: colors.gray[900] }}>{card.title}</Text>
                <Text style={{ fontSize: 13, color: colors.gray[500], marginTop: 2 }}>
                  {card.has_steps ? `${card.done} of ${card.total} steps done` : 'No steps yet'}{card.owner ? ` · ${card.owner}` : ''}
                </Text>
              </View>
              <Pressable onPress={() => onOpenTask?.(card.root)} accessibilityRole="button" accessibilityLabel="Open the full task" hitSlop={8} style={{ padding: 6 }}>
                <Ionicons name="open-outline" size={20} color={colors.gray[600]} />
              </Pressable>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={{ padding: 6 }}>
                <Ionicons name="close" size={24} color={colors.gray[700]} />
              </Pressable>
            </View>
            <ProgressBar percent={card.pct} height={6} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderColor: colors.gray[200] }} contentContainerStyle={{ paddingHorizontal: desktop ? spacing.xl : spacing.md, gap: spacing.lg }}>
            {tabs.map(([key, label, count]) => (
              <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
                style={{ paddingVertical: 10, borderBottomWidth: 2, borderColor: tab === key ? BRAND : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 14, fontWeight: tab === key ? '700' : '500', color: tab === key ? colors.gray[900] : colors.gray[600] }}>{label}</Text>
                {!!count && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{count}</Text>}
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: desktop ? spacing.xl : spacing.md, paddingBottom: desktop ? spacing.xl : insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
            {tab === 'steps' && <StepsTab root={card.root} structure={structure} today={today} onOpen={onOpenTask} onChanged={refresh} />}
            {tab !== 'steps' && !todo && <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
            {tab === 'quotes' && !!todo && <QuotesTab todo={todo} data={data} canEdit={canEdit} onChanged={refresh} />}
            {tab === 'decisions' && !!todo && <DecisionsTab todo={todo} data={data} canEdit={canEdit} onChanged={refresh} />}
            {tab === 'vendor' && !!todo && <VendorTab todo={todo} onOpenTask={(taskId) => onOpenTask?.({ id: taskId })} onChanged={refresh} />}
            {tab === 'files' && !!todo && <FilesTab todo={todo} stepIds={stepIds} quotes={data.quotes || []} canEdit={canEdit} />}
            {tab === 'notes' && !!todo && <NotesTab todo={todo} />}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
