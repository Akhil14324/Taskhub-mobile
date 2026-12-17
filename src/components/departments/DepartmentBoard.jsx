import { useCallback, useMemo, useState } from 'react';
import { View, Text, ActivityIndicator, useWindowDimensions } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import QuickAddSheet from '../todos/QuickAddSheet';
import { Button, Card } from './parts';
import PlacementPicker from './PlacementPicker';
import DeptNav from './DeptNav';
import BoardFilters from './BoardFilters';
import BoardColumns from './BoardColumns';
import AllDepartments from './AllDepartments';
import useDepartmentTasks from './useDepartmentTasks';
import {
  EMPTY_BOARD_FILTERS, boardBusinesses, boardQuery, departmentEntries, employeeOptions, navItems,
} from './boardModel';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const same = (name) => String(name).trim().toLowerCase();

/**
 * The department board: a tab per department (and "All Departments"), the search and filters, and either the four-column
 * board of one department or every department's tasks under its heading. Which tasks are shown is decided by the server.
 */
export default function DepartmentBoard({ structure, reloadStructure }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const [selection, setSelection] = useState('all');
  const [filters, setFilters] = useState(EMPTY_BOARD_FILTERS);
  const [moving, setMoving] = useState(null);
  const [adding, setAdding] = useState(false);

  const businesses = useMemo(() => boardBusinesses(structure), [structure]);
  const showBusiness = businesses.length > 1;
  const entries = useMemo(() => departmentEntries(structure, filters.business), [structure, filters.business]);
  // A department that has gone (or is not in the chosen business) falls back to All Departments.
  const current = selection === 'all' || selection === 'none' || entries.some((e) => e.key === selection) ? selection : 'all';
  const params = useMemo(() => boardQuery(current, filters, entries), [current, filters, entries]);
  const { data, error, loading, reload } = useDepartmentTasks(params, !!structure);
  const tasks = data?.tasks || [];
  const items = useMemo(() => navItems(entries, data?.counts), [entries, data]);
  const employees = useMemo(() => employeeOptions(entries, current, tasks), [entries, current, tasks]);
  const businessOptions = useMemo(() => [['all', 'All businesses'], ...businesses.map((b) => [String(b.id), b.name])], [businesses]);
  const entry = entries.find((e) => e.key === current);
  const late = tasks.filter((t) => t.overdue).length;
  const filtering = !!filters.q.trim() || Object.keys(EMPTY_BOARD_FILTERS).some((k) => k !== 'q' && filters[k] !== EMPTY_BOARD_FILTERS[k]);

  // "Add task" starts in the department on screen, when that is one department of one business.
  const addDefaults = useMemo(() => {
    let businessId = filters.business !== 'all' ? Number(filters.business) : (businesses.length === 1 ? businesses[0].id : null);
    let departmentId = null;
    if (entry) {
      const at = businessId ? entry.business_ids.indexOf(businessId) : (entry.ids.length === 1 ? 0 : -1);
      if (at >= 0) { businessId = entry.business_ids[at]; departmentId = entry.ids[at]; }
    }
    return { business_id: businessId || undefined, department_id: departmentId || undefined };
  }, [entry, filters.business, businesses]);

  const openBoard = useCallback((group) => {
    setFilters((f) => (showBusiness && group.business_id ? { ...f, business: String(group.business_id) } : f));
    setSelection(same(group.name));
  }, [showBusiness]);

  const saveMove = async (place) => {
    try {
      const res = await api.post('/departments/classify', { ids: [moving.id], ...place }, { __skipOops: true });
      const { done, skipped } = res.data;
      showToast({
        message: done.length ? 'Moved to the new department' : skipped[0]?.error || 'Could not move it',
        tone: done.length ? 'success' : 'error', icon: done.length ? 'checkmark-circle' : 'alert-circle',
      });
      setMoving(null);
      reload();
      reloadStructure?.();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'That did not work', tone: 'error' });
    }
  };

  const heading = entry ? entry.name : current === 'none' ? 'Unclassified' : 'All Departments';
  return (
    <View style={{ gap: spacing.md }}>
      <Card style={{ gap: spacing.md }}>
        <DeptNav items={items} selection={current} onSelect={setSelection} />
        <BoardFilters filters={filters} onChange={setFilters} employees={employees} businesses={businessOptions} compact={compact} />
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '800', color: colors.gray[900] }}>{heading}</Text>
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>
            {plural(tasks.length, 'task')}{filtering ? ' match' : ''}
            {late ? <Text style={{ color: '#c9304a', fontWeight: '700' }}> · {late} overdue</Text> : null}
            {data?.truncated ? ' · only the first 3000 are shown' : ''}
          </Text>
        </View>
        {loading && !!data && <ActivityIndicator size="small" color={BRAND} />}
        <Button label="Add task" icon="add" tone="solid" onPress={() => setAdding(true)} accessibilityLabel="Add a task" />
      </View>

      {!!error && (
        <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
          <Text style={{ color: colors.red[600] }}>{error}</Text>
          <Button label="Try again" icon="refresh" onPress={reload} />
        </View>
      )}
      {!data && !error && <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
      {!!data && (current === 'all'
        ? <AllDepartments tasks={tasks} structure={structure} showBusiness={showBusiness} onOpen={openBoard} onMove={setMoving} />
        : <BoardColumns tasks={tasks} showBusiness={showBusiness} onMove={setMoving} />)}

      <PlacementPicker
        open={!!moving} structure={structure} title="Move to department" initial={moving} fixedBusiness={moving && !moving.personal ? moving.business_id : null}
        note={moving?.personal ? 'For a personal to-do the business is only a label. It stays private.' : 'A business task stays in its own business.'}
        onSave={saveMove} onClose={() => setMoving(null)}
      />
      <QuickAddSheet visible={adding} onClose={() => { setAdding(false); reload(); }} defaults={addDefaults} />
    </View>
  );
}
