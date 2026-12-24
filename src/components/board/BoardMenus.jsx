import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, ActivityIndicator, useWindowDimensions } from 'react-native';
import api from '../../api/client';
import useBoards from '../../hooks/useBoards';
import Ionicons from '@expo/vector-icons/Ionicons';
import Popover from './Popover';
import { TextEditor, PaletteGrid, OptionsListEditor } from './Cells';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { confirmDialog, showToast } from '../../utils/events';
import { DefaultValueField, NumberFormat, confirmRemoveColumn } from './PropertyFields';
import { DEFAULTABLE, NEW_STATUS_LABELS, readyDefault } from './propertyTypes';

// Column types offered in "+ Add column", in the order people reach for them. Built-in ones (a to-do field)
// are listed separately and only while the board does not show them yet.
const COMMON = ['status', 'person', 'date', 'timeline', 'text', 'numbers', 'dropdown', 'tags', 'checkbox', 'long_text',
  'formula', 'board_relation', 'mirror', 'files', 'vote', 'ai', 'link', 'email', 'phone', 'rating', 'progress', 'color',
  'location', 'country', 'hour', 'week', 'world_clock'];
const BUILT_IN = ['priority', 'deadline', 'timeline', 'estimate', 'labels', 'entered', 'finished', 'assigned_by', 'created', 'updated', 'item_id', 'dependency', 'sprint', 'points', 'item_type'];

export function MenuRow({ icon, label, onPress, danger, sub }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, paddingHorizontal: spacing.sm, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
    >
      <Ionicons name={icon} size={16} color={danger ? colors.red[600] : colors.gray[600]} />
      <Text style={{ flex: 1, fontSize: 14, color: danger ? colors.red[600] : colors.gray[800] }}>{label}</Text>
      {!!sub && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{sub}</Text>}
    </Pressable>
  );
}

const ESSENTIALS = ['status', 'dropdown', 'text', 'date', 'person', 'numbers'];
const SUPER_USEFUL = ['files', 'long_text', 'board_relation', 'formula', 'mirror', 'timeline', 'checkbox', 'tags', 'ai'];
const KIND_COLORS = { status: '#00c875', dropdown: '#00c875', text: '#fdab3d', date: '#a25ddc', person: '#579bfc', numbers: '#fdab3d', files: '#df2f4a', long_text: '#784bd1', board_relation: '#4eccc6', formula: '#4eccc6', mirror: '#4eccc6', timeline: '#a25ddc', checkbox: '#00c875', tags: '#ff158a', ai: '#a25ddc' };

export function AddColumnMenu({ anchor, catalog, columns, onPick, onClose, groupName, businessId }) {
  const colors = useColors();
  const win = useWindowDimensions();
  const [q, setQ] = useState('');
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState(null); // a picked type waiting for its heading (and options)
  const [busy, setBusy] = useState(false);
  const [onlyGroup, setOnlyGroup] = useState(!!groupName); // opened from a group's "+": the column is that group's own
  if (!catalog) return null;
  const shown = new Set(columns.map((c) => c.system_key).filter(Boolean));
  const builtIns = BUILT_IN.filter((k) => catalog.system_columns[k] && !shown.has(k));
  const kinds = (list) => list.filter((k) => catalog.kinds[k]);
  const match = (label) => label.toLowerCase().includes(q.trim().toLowerCase());
  const Tile = ({ k, label, icon, color, onPress }) => (
    <Pressable
      onPress={onPress}
      style={({ hovered }) => ({ width: '50%', flexDirection: 'row', alignItems: 'center', gap: 8, padding: 7, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
    >
      <View style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: color || colors.gray[300], alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={13} color="#fff" />
      </View>
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: colors.gray[800] }}>{label}</Text>
    </Pressable>
  );
  const Group = ({ title, list }) => {
    const rows = kinds(list).filter((k) => match(catalog.kinds[k].label));
    if (!rows.length) return null;
    return (
      <>
        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[500], padding: spacing.xs, marginTop: 4 }}>{title}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {rows.map((k) => <Tile key={k} k={k} label={catalog.kinds[k].label} icon={catalog.kinds[k].icon} color={KIND_COLORS[k]} onPress={() => setDraft({ kind: k, title: catalog.kinds[k].label, options: [], multiple: false })} />)}
        </View>
      </>
    );
  };
  const rest = kinds(COMMON).filter((k) => !ESSENTIALS.includes(k) && !SUPER_USEFUL.includes(k));
  if (draft) {
    const def = catalog.kinds[draft.kind];
    const create = async () => {
      if (busy) return;
      const title = draft.title.trim() || def.label;
      const spec = { kind: draft.kind, title };
      if (draft.kind === 'dropdown') spec.settings = { multiple: draft.multiple, options: draft.options.filter((o) => o.label.trim()) };
      if (draft.kind === 'numbers' && draft.format) spec.settings = draft.format;
      const start = readyDefault(draft.kind, draft.def);
      if (start !== undefined && DEFAULTABLE.has(draft.kind)) spec.settings = { ...(spec.settings || {}), default: start };
      setBusy(true);
      try { await onPick(spec, { onlyGroup: !!groupName && onlyGroup }); } finally { setBusy(false); }
      onClose();
    };
    return (
      <Popover visible anchor={anchor} onClose={onClose} width={360}>
        <Pressable onPress={() => setDraft(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 6 }}>
          <Ionicons name="chevron-back" size={16} color={colors.gray[500]} />
          <View style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: KIND_COLORS[draft.kind] || colors.gray[300], alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={def.icon} size={12} color="#fff" />
          </View>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>{def.label} column</Text>
        </Pressable>
        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[500], marginBottom: 4 }}>HEADING</Text>
        <TextInput
          autoFocus selectTextOnFocus value={draft.title} onChangeText={(t) => setDraft({ ...draft, title: t })}
          onSubmitEditing={draft.kind === 'dropdown' ? undefined : create}
          placeholder="Name this column, e.g. Contractor" placeholderTextColor={colors.gray[400]}
          style={{ height: 36, borderWidth: 1, borderColor: colors.brand[400], borderRadius: radius.md, paddingHorizontal: 10, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
        />
        <ScrollView style={{ maxHeight: Math.min(380, win.height * 0.4) }} keyboardShouldPersistTaps="handled">
        {draft.kind === 'numbers' && (
          <View style={{ marginTop: spacing.sm }}>
            <NumberFormat settings={draft.format || {}} onChange={(p) => setDraft((d) => ({ ...d, format: { ...(d.format || {}), ...p } }))} />
          </View>
        )}
        {draft.kind === 'dropdown' && (
          <View style={{ marginTop: spacing.sm }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[500], marginBottom: 4 }}>OPTIONS PEOPLE CAN PICK</Text>
            <OptionsListEditor options={draft.options} onChange={(options) => setDraft({ ...draft, options })} />
            <Toggle on={draft.multiple} label="Allow more than one choice" onPress={() => setDraft({ ...draft, multiple: !draft.multiple })} />
            <Text style={{ fontSize: 11, color: colors.gray[500] }}>You can rename, recolour or add options later from the column menu or by clicking a cell.</Text>
          </View>
        )}
        {DEFAULTABLE.has(draft.kind) && (
          <View style={{ marginTop: spacing.sm }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[500], marginBottom: 4 }}>DEFAULT VALUE (OPTIONAL)</Text>
            <DefaultValueField kind={draft.kind} value={draft.def} onChange={(v) => setDraft((d) => ({ ...d, def: v }))} options={draft.options} multiple={draft.multiple} labels={NEW_STATUS_LABELS} businessId={businessId} />
          </View>
        )}
        {!!groupName && (
          <View style={{ marginTop: spacing.sm }}>
            <Toggle on={onlyGroup} label={`Only in "${groupName}"`} onPress={() => setOnlyGroup(!onlyGroup)} />
            <Text style={{ fontSize: 11, color: colors.gray[500] }}>{onlyGroup ? 'The other groups do not get this column.' : 'Every group of the board gets this column.'}</Text>
          </View>
        )}
        </ScrollView>
        <Pressable disabled={busy} onPress={create} style={{ marginTop: spacing.md, backgroundColor: colors.brand[600], opacity: busy ? 0.6 : 1, borderRadius: radius.md, paddingVertical: 9, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, cursor: busy ? 'progress' : 'pointer' }}>
          {busy && <ActivityIndicator size="small" color="#fff" />}
          <Text style={{ color: '#fff', fontWeight: '600' }}>{busy ? 'Creating...' : 'Create column'}</Text>
        </Pressable>
      </Popover>
    );
  }
  return (
    <Popover visible anchor={anchor} onClose={onClose} width={420}>
      <TextInput
        value={q} onChangeText={setQ} autoFocus placeholder="Search or describe your column" placeholderTextColor={colors.gray[400]}
        style={{ height: 34, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: 10, fontSize: 14, color: colors.gray[900], outlineStyle: 'none', marginBottom: 4 }}
      />
      <ScrollView style={{ maxHeight: 420 }}>
        <Group title="Essentials" list={ESSENTIALS} />
        <Group title="Super useful" list={SUPER_USEFUL} />
        {(more || q.trim()) && <Group title="More columns" list={rest} />}
        {(more || q.trim()) && builtIns.filter((k) => match(catalog.system_columns[k].title)).length > 0 && (
          <>
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[500], padding: spacing.xs, marginTop: 4 }}>From the task itself</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {builtIns.filter((k) => match(catalog.system_columns[k].title)).map((k) => {
                const def = catalog.system_columns[k];
                return <Tile key={k} label={def.title} icon={catalog.kinds[def.kind]?.icon || 'ellipse-outline'} color={colors.gray[500]} onPress={async () => { if (busy) return; setBusy(true); try { await onPick({ system_key: k }); } finally { setBusy(false); } onClose(); }} />;
              })}
            </View>
          </>
        )}
        {!more && !q.trim() && (
          <Pressable onPress={() => setMore(true)} style={{ alignItems: 'center', padding: 10 }}>
            <Text style={{ fontSize: 13, color: colors.brand[600] }}>More columns</Text>
          </Pressable>
        )}
      </ScrollView>
    </Popover>
  );
}

export function ColumnMenu({ anchor, column, columns, businessId, onRename, onRemove, onToggleMobile, onSettings, onAiFillAll, aiEnabled, onClose, renderSort, sortSummary, startOnSort, onGroupBy, onHide, onAddRight, onFilter, canManage = true, move }) {
  const [renaming, setRenaming] = useState(false);
  const [settings, setSettings] = useState(false);
  const [sorting, setSorting] = useState(!!startOnSort);
  // Sorting and moving are each person's own layout, so everyone gets it; the rest changes the board and is for who runs it.
  const full = canManage && !column.fixed;
  const at = move ? move.visible.indexOf(String(column.id)) : -1;
  const last = move ? move.visible.length - 1 : -1;
  const shift = (where) => { move.onMove(where); onClose(); };
  return (
    <Popover visible anchor={anchor} onClose={onClose} width={sorting && renderSort ? 290 : 240}>
      {sorting && renderSort ? renderSort(() => setSorting(false)) : settings ? (
        <ColumnSettings column={column} columns={columns} businessId={businessId} onSave={(patch) => { onSettings(patch); onClose(); }} />
      ) : renaming ? (
        <TextEditor initial={column.title} placeholder="Column name" onDone={(t) => { if (t.trim()) onRename(t.trim()); onClose(); }} />
      ) : (
        <View>
          {!!renderSort && <MenuRow icon="swap-vertical-outline" label="Sort" sub={sortSummary ? 'On' : '›'} onPress={() => setSorting(true)} />}
          {full && (<>
          <MenuRow icon="create-outline" label="Rename" onPress={() => setRenaming(true)} />
          {!!onFilter && <MenuRow icon="funnel-outline" label="Filter" onPress={() => { onClose(); onFilter(); }} />}
          {!!onGroupBy && <MenuRow icon="albums-outline" label="Group by" onPress={() => { onGroupBy(); onClose(); }} />}
          {!!onAddRight && <MenuRow icon="add" label="Add column to the right" onPress={() => { const a = anchor; onClose(); onAddRight(a); }} />}
          {!!onHide && <MenuRow icon="eye-off-outline" label="Hide column" onPress={() => { onHide(); onClose(); }} />}
          {(!column.system_key || column.kind === 'dependency') && <MenuRow icon="options-outline" label="Settings" onPress={() => setSettings(true)} />}
          {column.kind === 'ai' && aiEnabled && <MenuRow icon="sparkles-outline" label="Fill every item with AI" onPress={() => { onAiFillAll(); onClose(); }} />}
          </>)}
          {at > 0 && <MenuRow icon="arrow-back" label="Move left" onPress={() => shift('left')} />}
          {at >= 0 && at < last && <MenuRow icon="arrow-forward" label="Move right" onPress={() => shift('right')} />}
          {at > 0 && <MenuRow icon="play-skip-back-outline" label="Move to beginning" onPress={() => shift('start')} />}
          {at >= 0 && at < last && <MenuRow icon="play-skip-forward-outline" label="Move to end" onPress={() => shift('end')} />}
          {!!move && move.isCustom && <MenuRow icon="refresh-outline" label="Reset column order" onPress={() => { move.onReset(); onClose(); }} />}
          {full && (<>
          <MenuRow icon="phone-portrait-outline" label={column.settings?.show_on_mobile ? 'Hide on phone cards' : 'Show on phone cards'} onPress={() => { onToggleMobile(); onClose(); }} />
          <MenuRow
            icon="trash-outline"
            label="Delete column"
            danger
            onPress={async () => {
              onClose();
              if (await confirmRemoveColumn(column.board_id, column)) onRemove();
            }}
          />
          </>)}
        </View>
      )}
    </Popover>
  );
}

const AI_ACTIONS = [['summarize', 'Summarise'], ['categorize', 'Categorise'], ['extract', 'Pull out a detail'], ['translate', 'Translate'], ['sentiment', 'Mood'], ['reply', 'Draft a reply'], ['custom', 'Your own']];

function Toggle({ on, label, onPress }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={18} color={on ? colors.brand[600] : colors.gray[400]} />
      <Text style={{ fontSize: 14, color: colors.gray[800], flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * A column's settings: who may see / change it, whether an item needs it before it is Done, and what the
 * self-filling kinds need (formula expression, linked board, mirrored column, AI action and sources).
 */
export function ColumnSettings({ column, columns, businessId, onSave }) {
  const colors = useColors();
  const { boards } = useBoards();
  const s0 = column.settings || {};
  const [s, setS] = useState(s0);
  const [targetCols, setTargetCols] = useState([]);
  const set = (patch) => setS((cur) => ({ ...cur, ...patch }));
  const relationCols = columns.filter((c) => c.kind === 'board_relation');
  const relation = relationCols.find((c) => c.id === s.relation_column_id);

  useEffect(() => {
    const boardId = relation?.settings?.board_id;
    if (column.kind !== 'mirror' || !boardId) return undefined;
    let live = true;
    api.get(`/boards/${boardId}`, { __skipOops: true }).then((r) => live && setTargetCols(r.data.columns)).catch(() => {});
    return () => { live = false; };
  }, [column.kind, relation]);

  const label = (t) => <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[500], marginTop: 8 }}>{t}</Text>;
  /** The settings to save: a default that was cleared is sent as null, and one naming a removed option is trimmed. */
  const ready = () => {
    if (s.default === undefined) return s;
    let def = readyDefault(column.kind, s.default);
    if (column.kind === 'dropdown' && def) {
      const known = new Set((s.options || []).map((o) => o.id));
      def = def.filter((id) => known.has(id)).slice(0, s.multiple ? undefined : 1);
      if (!def.length) def = undefined;
    }
    return { ...s, default: def === undefined ? null : def };
  };
  const chip = (on, text, onPress, key) => (
    <Pressable key={key || text} onPress={onPress} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, backgroundColor: on ? colors.brand[100] : colors.gray[100] }}>
      <Text style={{ fontSize: 12, color: colors.gray[800] }}>{text}</Text>
    </Pressable>
  );
  return (
    <ScrollView style={{ maxHeight: 460 }}>
      {column.kind === 'formula' && (
        <>
          {label('FORMULA')}
          <TextInput
            value={s.expression || ''}
            onChangeText={(t) => set({ expression: t })}
            placeholder="{Qty} * {Rate}"
            placeholderTextColor={colors.gray[400]}
            multiline
            style={{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, padding: spacing.sm, fontSize: 14, minHeight: 60, color: colors.gray[900], outlineStyle: 'none' }}
          />
          <Text style={{ fontSize: 11, color: colors.gray[500], marginTop: 4 }}>
            {'Name columns in braces. + - * /, round(x, 2), if(a, b, c), days({Start}, {Due date}), today(), addDays(d, n), upper(), contains().'}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            {columns.filter((c) => c.id !== column.id).map((c) => chip(false, `{${c.title}}`, () => set({ expression: `${s.expression || ''}{${c.title}}` }), c.id))}
          </View>
        </>
      )}
      {column.kind === 'dropdown' && (
        <>
          {label('OPTIONS')}
          <OptionsListEditor options={s.options || []} onChange={(options) => set({ options })} />
          <Toggle on={!!s.multiple} label="Allow more than one choice" onPress={() => set({ multiple: !s.multiple })} />
        </>
      )}
      {column.kind === 'dependency' && (
        <>
          {label('CHOOSE DEPENDENCY MODE')}
          {[
            ['flexible', 'Flexible', 'A task moves only when it would start on or before the day what it waits for ends.'],
            ['strict', 'Strict', 'A task always moves with what it waits for, by the same days, and never starts before it ends.'],
            ['none', 'No action', 'The links are only shown. Nothing moves by itself; a clash shows in red on the Gantt.'],
          ].map(([k, t, d]) => (
            <Pressable key={k} onPress={() => set({ mode: k })} style={{ flexDirection: 'row', gap: 8, paddingVertical: 6 }}>
              <Ionicons name={(s.mode || 'strict') === k ? 'radio-button-on' : 'radio-button-off'} size={18} color={(s.mode || 'strict') === k ? colors.brand[600] : colors.gray[400]} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, color: colors.gray[900], fontWeight: '600' }}>{t}</Text>
                <Text style={{ fontSize: 12, color: colors.gray[500] }}>{d}</Text>
              </View>
            </Pressable>
          ))}
          {label('CHOOSE COLUMN FOR ITEM DEPENDENCE')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {[['due', 'Due date'], ['timeline', 'Timeline (start to end)']].map(([k, t]) => chip((s.date_field || 'due') === k, t, () => set({ date_field: k }), k))}
          </View>
        </>
      )}
      {column.kind === 'board_relation' && (
        <>
          {label('LINK TO ITEMS ON')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {boards.map((b) => chip(s.board_id === b.id, b.name, () => set({ board_id: b.id }), b.id))}
          </View>
        </>
      )}
      {column.kind === 'mirror' && (
        <>
          {label('THROUGH THE LINK IN')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {relationCols.map((c) => chip(s.relation_column_id === c.id, c.title, () => set({ relation_column_id: c.id, target_column_id: undefined }), c.id))}
            {!relationCols.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>Add a Connect boards column first.</Text>}
          </View>
          {!!relation && label('SHOW THEIR')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {targetCols.map((c) => chip(s.target_column_id === c.id, c.title, () => set({ target_column_id: c.id }), c.id))}
          </View>
        </>
      )}
      {column.kind === 'ai' && (
        <>
          {label('WHAT AI DOES')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {AI_ACTIONS.map(([k, t]) => chip((s.action || 'summarize') === k, t, () => set({ action: k }), k))}
          </View>
          {label('FROM THESE COLUMNS')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {columns.filter((c) => c.id !== column.id).map((c) => {
              const on = (s.source_column_ids || []).includes(c.id);
              return chip(on, c.title, () => set({ source_column_ids: on ? s.source_column_ids.filter((x) => x !== c.id) : [...(s.source_column_ids || []), c.id] }), c.id);
            })}
          </View>
          {label('INSTRUCTION (OPTIONAL)')}
          <TextInput value={s.instruction || ''} onChangeText={(t) => set({ instruction: t })} placeholder="e.g. the invoice amount in rupees" placeholderTextColor={colors.gray[400]}
            style={{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, padding: spacing.sm, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }} />
        </>
      )}
      {column.kind === 'numbers' && !column.system_key && (
        <>
          {label('SHOWN AS')}
          <NumberFormat settings={s} onChange={set} />
        </>
      )}
      {DEFAULTABLE.has(column.kind) && !column.system_key && (
        <>
          {label('DEFAULT FOR NEW TASKS')}
          <DefaultValueField kind={column.kind} value={s.default} onChange={(v) => set({ default: v })} options={s.options || []} multiple={!!s.multiple} labels={column.labels || []} businessId={businessId} />
        </>
      )}
      {label('WHO')}
      <Toggle on={s.view === 'managers'} label="Only the people who run this board see it" onPress={() => set({ view: s.view === 'managers' ? 'everyone' : 'managers' })} />
      <Toggle on={s.edit === 'managers'} label="Only they can change it" onPress={() => set({ edit: s.edit === 'managers' ? 'everyone' : 'managers' })} />
      {!['formula', 'mirror', 'vote', 'ai'].includes(column.kind) && (
        <Toggle on={!!s.required} label="Needed before an item can be Done" onPress={() => set({ required: !s.required })} />
      )}
      <Pressable onPress={() => onSave(ready())} style={{ marginTop: spacing.md, backgroundColor: colors.brand[600], borderRadius: radius.md, paddingVertical: 9, alignItems: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '600' }}>Save</Text>
      </Pressable>
    </ScrollView>
  );
}

export function GroupMenu({ anchor, group, canManage, onRename, onColor, onArchive, onDuplicate, onDelete, onClose }) {
  const [stage, setStage] = useState('menu');
  return (
    <Popover visible anchor={anchor} onClose={onClose} width={260}>
      {stage === 'rename' && <TextEditor initial={group.name} placeholder="Group name" onDone={(t) => { if (t.trim()) onRename(t.trim()); onClose(); }} />}
      {stage === 'color' && <PaletteGrid value={group.color} onPick={(c) => { onColor(c); onClose(); }} />}
      {stage === 'menu' && (
        <View>
          <MenuRow icon="create-outline" label="Rename group" onPress={() => setStage('rename')} />
          {onColor && <MenuRow icon="color-palette-outline" label="Change colour" onPress={() => setStage('color')} />}
          {onDuplicate && <MenuRow icon="copy-outline" label="Duplicate group" sub="with its open items" onPress={() => { onClose(); onDuplicate(); }} />}
          {canManage && (
            <MenuRow
              icon="archive-outline"
              label="Archive group"
              onPress={async () => {
                onClose();
                const ok = await confirmDialog({ title: `Archive "${group.name}"?`, message: 'The group is hidden. Its items stay where they are and nothing is deleted.', confirmLabel: 'Archive' });
                if (ok) onArchive();
              }}
            />
          )}
          {onDelete && (
            <MenuRow
              icon="trash-outline"
              label="Delete group"
              danger
              onPress={async () => {
                onClose();
                const ok = await confirmDialog({ title: `Delete "${group.name}"?`, message: 'Only the group goes. Its items are kept and move to "No group".', confirmLabel: 'Delete group', destructive: true });
                if (ok) onDelete();
              }}
            />
          )}
        </View>
      )}
    </Popover>
  );
}

const COPY_ITEMS = [['none', 'Only the structure'], ['open', 'With open items'], ['all', 'With every item']];

/**
 * The board's own menu (F-BRD-05, F-TPL-02, F-IMP-01, F-EXP-01): automate, duplicate, save as a template,
 * import, export, archive. Duplicating and saving a template never change the board itself.
 */
export function BoardMoreMenu({ anchor, data, onClose, onMeetings, onAutomate, onImport, onExport, onDuplicated, onArchive, onDelete, onWorkflows, onClassic }) {
  const colors = useColors();
  const [stage, setStage] = useState('menu');
  const [withItems, setWithItems] = useState('none');
  const [busy, setBusy] = useState(false);
  const b = data.board;

  const duplicate = async (name) => {
    setBusy(true);
    try {
      const res = await api.post(`/boards/${b.id}/duplicate`, { name, with_items: withItems });
      onClose();
      onDuplicated(res.data.board);
    } catch (e) {
      setBusy(false);
      showToast({ message: e?.response?.data?.error || 'Could not copy the board', icon: 'alert-circle-outline' });
    }
  };
  const saveTemplate = async (name) => {
    setBusy(true);
    try {
      await api.post('/boards/templates', { board_id: b.id, name, with_items: withItems, for_business: !!b.business_id && data.access.manage });
      showToast({ message: `Saved "${name}" as a template`, tone: 'success', icon: 'copy' });
      onClose();
    } catch (e) {
      setBusy(false);
      showToast({ message: e?.response?.data?.error || 'Could not save it', icon: 'alert-circle-outline' });
    }
  };

  const itemsChoice = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm }}>
      {COPY_ITEMS.map(([k, l]) => (
        <Pressable key={k} onPress={() => setWithItems(k)} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, borderWidth: 1, borderColor: withItems === k ? colors.brand[600] : colors.gray[300], backgroundColor: withItems === k ? colors.brand[50] : 'transparent' }}>
          <Text style={{ fontSize: 13, color: withItems === k ? colors.brand[600] : colors.gray[700] }}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <Popover visible anchor={anchor} onClose={onClose} width={300}>
      {stage === 'duplicate' && (
        <View>
          {itemsChoice}
          {busy ? <Text style={{ padding: spacing.sm, color: colors.gray[600] }}>Copying…</Text>
            : <TextEditor initial={`${b.name} (copy)`} placeholder="Name of the copy" onDone={(t) => { if (t.trim()) duplicate(t.trim()); else onClose(); }} />}
        </View>
      )}
      {stage === 'template' && (
        <View>
          {itemsChoice}
          {busy ? <Text style={{ padding: spacing.sm, color: colors.gray[600] }}>Saving…</Text>
            : <TextEditor initial={b.name} placeholder="Template name" onDone={(t) => { if (t.trim()) saveTemplate(t.trim()); else onClose(); }} />}
          {!!b.business_id && data.access.manage && <Text style={{ fontSize: 11, color: colors.gray[500], padding: 6 }}>Everyone in {b.business_name || 'the company'} can use it.</Text>}
        </View>
      )}
      {stage === 'menu' && (
        <View>
          <MenuRow icon="flash-outline" label="Automate" onPress={() => { onClose(); onAutomate(); }} />
          {!!onMeetings && <MenuRow icon="videocam-outline" label="Meetings" onPress={() => { onClose(); onMeetings(); }} />}
          {!!onClassic && <MenuRow icon="checkbox-outline" label={b.business_id ? 'Sprints, time and reports' : 'Today, Upcoming and lists'} onPress={() => { onClose(); onClassic(); }} />}
          {!!onWorkflows && <MenuRow icon="repeat-outline" label="Workflows" onPress={() => { onClose(); onWorkflows(); }} />}
          <MenuRow icon="copy-outline" label="Duplicate board" onPress={() => setStage('duplicate')} />
          <MenuRow icon="albums-outline" label="Save as a template" onPress={() => setStage('template')} />
          {data.access.add && <MenuRow icon="cloud-upload-outline" label="Import from Excel (paste or file)" onPress={() => { onClose(); onImport(); }} />}
          <MenuRow icon="download-outline" label="Export to a spreadsheet" onPress={() => { onClose(); onExport(); }} />
          {data.access.manage && !b.is_default && (
            <MenuRow
              icon="archive-outline"
              label="Archive board"
              onPress={async () => {
                onClose();
                const ok = await confirmDialog({ title: `Archive "${b.name}"?`, message: 'The board is hidden from the list. Its items stay, nothing is deleted, and it can be brought back.', confirmLabel: 'Archive' });
                if (ok) onArchive();
              }}
            />
          )}
          {!!onDelete && b.kind !== 'my_todos' && (
            <MenuRow
              icon="trash-outline"
              label="Delete board for good"
              onPress={async () => {
                onClose();
                const ok = await confirmDialog({ title: `Delete "${b.name}"?`, message: 'The board and every task on it are deleted. This is for the super admin only. The rows are kept in the deleted-rows archive, but the board is gone from the app.', confirmLabel: 'Delete board', destructive: true });
                if (ok) onDelete();
              }}
            />
          )}
        </View>
      )}
    </Popover>
  );
}
