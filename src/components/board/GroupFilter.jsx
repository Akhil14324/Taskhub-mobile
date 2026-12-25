import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { radius, spacing, BRAND } from '../../theme/theme';
import useIsDesktop from '../../hooks/useBreakpoint';
import useKeyboardInset from '../../hooks/useKeyboardInset';
import Popover from './Popover';
import { PanelHead, SmallBtn, QuickFilters, PeopleFilter, AssignedOptions, FinishedOptions, FinishedDayPicker, columnFilterOptions } from './BoardToolbar';
import { paletteHex } from './model';
import { MAX_RULES, operatorsOf, operatorOf, choicesFor, newRule, quickRules, activeRules, viewCount, cleanView } from './groupFilter';

/** The funnel beside a group's name: lit, with the number of conditions on, while the group is filtered. */
export function GroupFilterButton({ count, onPress, groupName, touch }) {
  const colors = useColors();
  const on = count > 0;
  const size = touch ? 34 : 28;
  return (
    <Pressable
      onPress={onPress} hitSlop={8} accessibilityRole="button"
      accessibilityLabel={on ? `Filter ${groupName}, ${count} on` : `Filter ${groupName}`}
      dataSet={{ tip: 'Filter this group only' }}
      style={({ hovered }) => ({
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: size, minWidth: size, paddingHorizontal: 8,
        borderRadius: radius.md, backgroundColor: on ? colors.brand[50] : hovered ? colors.gray[100] : 'transparent',
      })}
    >
      <Ionicons name={on ? 'funnel' : 'funnel-outline'} size={15} color={on ? colors.brand[700] : colors.gray[500]} />
      <Text style={{ fontSize: 12, fontWeight: on ? '700' : '500', color: on ? colors.brand[700] : colors.gray[500] }}>{on ? `Filter · ${count}` : 'Filter'}</Text>
    </Pressable>
  );
}

/** What a group shows when its filter leaves nothing. */
export function GroupFilterEmpty({ word, onClear }) {
  const colors = useColors();
  return (
    <View style={{ borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white }}>
      <View style={{ position: 'sticky', left: 0, alignSelf: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, maxWidth: 'min(520px, 90vw)', paddingVertical: spacing.md, paddingHorizontal: spacing.md }}>
        <Ionicons name="funnel-outline" size={18} color={colors.gray[400]} />
        <Text style={{ fontSize: 14, color: colors.gray[700] }}>No {word.toLowerCase()}s in this group match its filters.</Text>
        <SmallBtn label="Clear all filters" onPress={onClear} />
      </View>
    </View>
  );
}

// Native controls: the phone shows its own picker for a list and a date, and nothing is clipped by the panel.
function useDomStyle() {
  const colors = useColors();
  const desktop = useIsDesktop();
  return {
    boxSizing: 'border-box', width: '100%', minWidth: 0, height: desktop ? 32 : 40, borderRadius: radius.sm, borderStyle: 'solid', borderWidth: 1,
    borderColor: colors.gray[300], backgroundColor: colors.white, color: colors.gray[900], padding: '0 8px',
    fontSize: desktop ? 13 : 16, fontFamily: 'inherit', // 16px: iOS does not zoom into the box
  };
}

function DomSelect({ label, value, options, onChange }) {
  const style = useDomStyle();
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={{ ...style, cursor: 'pointer' }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** A typed value: applied a moment after typing stops, and at once when the panel closes. */
function DomInput({ label, type = 'text', value, onCommit, placeholder }) {
  const style = useDomStyle();
  const [text, setText] = useState(value ?? '');
  const pending = useRef(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  const flush = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    const { next } = pending.current;
    pending.current = null;
    commit.current(next);
  };
  useEffect(() => { if (!pending.current) setText(value ?? ''); }, [value]);
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      aria-label={label} type={type} value={text} placeholder={placeholder} inputMode={type === 'number' ? 'decimal' : undefined}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        if (pending.current) clearTimeout(pending.current.timer);
        pending.current = { next, timer: setTimeout(flush, type === 'text' || type === 'number' ? 250 : 0) };
      }}
      onBlur={flush}
      style={style}
    />
  );
}

/** Tick one or several values. */
function Picker({ choices, picked, onChange, label }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const [query, setQuery] = useState('');
  const style = useDomStyle();
  const on = new Set(picked.map((p) => p.key));
  const q = query.trim().toLowerCase();
  const shown = q ? choices.filter((c) => c.label.toLowerCase().includes(q)) : choices;
  const toggle = (c) => onChange(on.has(c.key) ? picked.filter((p) => p.key !== c.key) : [...picked, { key: c.key, label: c.label, ...(c.color ? { color: c.color } : null) }]);
  return (
    <View style={{ gap: 4 }}>
      {choices.length > 8 && <input aria-label={`Search ${label}`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" style={style} />}
      <ScrollView style={{ maxHeight: 168, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.sm }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {shown.map((c) => (
          <Pressable
            key={c.key} onPress={() => toggle(c)} accessibilityRole="checkbox" accessibilityState={{ checked: on.has(c.key) }} accessibilityLabel={c.label}
            style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: desktop ? 30 : 40, paddingHorizontal: 8, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
          >
            <Ionicons name={on.has(c.key) ? 'checkbox' : 'square-outline'} size={17} color={on.has(c.key) ? BRAND : colors.gray[400]} />
            {!!c.color && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: paletteHex(c.color) }} />}
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: colors.gray[900] }}>{c.label}</Text>
          </Pressable>
        ))}
        {!shown.length && <Text style={{ padding: 8, fontSize: 12, color: colors.gray[500] }}>Nothing found</Text>}
      </ScrollView>
    </View>
  );
}

function ValueField({ rule, field, items, ctx, onValue }) {
  const colors = useColors();
  const input = operatorOf(field, rule.op)?.input;
  const label = `${field.title} value`;
  const v = rule.value;
  if (!input) return <Text style={{ fontSize: 12, color: colors.gray[400], paddingVertical: 8 }}>No value needed</Text>;
  if (input === 'pick') {
    const picked = Array.isArray(v) ? v : [];
    return <Picker label={label} choices={choicesFor(field, items, ctx, picked)} picked={picked} onChange={onValue} />;
  }
  if (input === 'numbers' || input === 'dates') {
    const pair = Array.isArray(v) ? v : ['', ''];
    const type = input === 'numbers' ? 'number' : 'date';
    const set = (i, next) => onValue((old) => { const out = Array.isArray(old) ? [...old] : ['', '']; out[i] = next; return out; });
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1, minWidth: 0 }}><DomInput label={`${label} from`} type={type} value={pair[0]} onCommit={(x) => set(0, x)} placeholder="From" /></View>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>and</Text>
        <View style={{ flex: 1, minWidth: 0 }}><DomInput label={`${label} to`} type={type} value={pair[1]} onCommit={(x) => set(1, x)} placeholder="To" /></View>
      </View>
    );
  }
  return <DomInput label={label} type={input} value={typeof v === 'string' ? v : ''} onCommit={onValue} placeholder="Type a value" />;
}

/**
 * One group's filter builder: rows of Column, Condition and Value, joined by AND or OR. `onChange` takes a function
 * of the current filter. Everything here changes this group's filter only.
 */
export default function GroupFilterPanel({ anchor, onClose, groupName, fields, filter, onChange, items, ctx, shown, total, word, columns, people, groupId }) {
  const colors = useColors();
  const win = useWindowDimensions();
  const keyboard = useKeyboardInset();
  const desktop = useIsDesktop();
  // The room the panel has (Popover places it the same way): the heading stays, the conditions scroll under it.
  let room = Math.min(win.height * 0.7, win.height - keyboard - spacing.xl);
  if (desktop && anchor) {
    const below = win.height - (anchor.y + anchor.height);
    room = Math.max(220, (below > 300 || below > anchor.y ? below : anchor.y) - 16);
  }
  const byId = new Map(fields.map((f) => [f.id, f]));
  const rules = filter.rules.filter((r) => byId.has(r.col));
  const full = filter.rules.length >= MAX_RULES;
  const lower = word.toLowerCase();

  const patch = (id, change) => onChange((cur) => ({ ...cur, rules: cur.rules.map((r) => (r.id === id ? change(r) : r)) }));
  const add = (rule) => onChange((cur) => ({ ...cur, rules: [...cur.rules, rule] }));
  const remove = (id) => onChange((cur) => ({ ...cur, rules: cur.rules.filter((r) => r.id !== id) }));
  const setColumn = (rule, col) => { const f = byId.get(col); patch(rule.id, () => ({ ...newRule(f), id: rule.id })); };
  const setOp = (rule, field, opId) => patch(rule.id, (r) => {
    const keep = operatorOf(field, r.op)?.input === operatorOf(field, opId)?.input;
    return keep ? { ...r, op: opId } : { id: r.id, col: r.col, op: opId };
  });
  const setValue = (id, value) => patch(id, (r) => ({ ...r, value: typeof value === 'function' ? value(r.value) : value }));
  const on = activeRules(filter, fields).length;

  // The board's own filters, kept for this group in filter.view.
  const view = filter.view || {};
  const setView = (change) => onChange((cur) => ({ ...cur, view: cleanView({ ...(cur.view || {}), ...change }) }));
  const [tab, setTab] = useState(filter.rules.length && !viewCount(filter.view) ? 'conditions' : 'quick');
  const [pickDay, setPickDay] = useState(null);
  const options = useMemo(() => (tab === 'quick' ? columnFilterOptions(items, columns.filter((c) => !c.pending && (!c.group_id || c.group_id === groupId)), ctx.values, people, word) : []), [tab, items, columns, groupId, ctx.values, people, word]);
  const owners = people.filter((p) => items.some((t) => t.assignee_id === p.id || (t.members || []).some((m) => m.id === p.id)) || view.people?.includes(p.id));
  const tabs = [
    ['quick', 'Quick filters', ['mine', 'overdue', 'week', 'hide_done'].filter((k) => view[k]).length + Object.values(view.cols || {}).filter((a) => a?.length).length],
    ['person', 'Person', view.people?.length || 0],
    ['assigned', 'Assigned', view.assign ? 1 : 0],
    ['finished', 'Finished', view.done ? 1 : 0],
    ['conditions', 'Conditions', on],
  ];

  return (
    <>
    <FinishedDayPicker pick={pickDay} setPick={setPickDay} value={view.done} onChange={(done) => setView({ done })} />
    <Popover visible={!pickDay} anchor={anchor} onClose={onClose} width={820}>
      <PanelHead title={`Filter · ${groupName}`} hint={`Filters this group only. The board's own filters and search still apply, so a ${lower} must pass both. Saved for you on this board.`} right={
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close filter" style={{ marginLeft: 'auto' }}>
          <Ionicons name="close" size={20} color={colors.gray[500]} />
        </Pressable>
      } />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 8, paddingBottom: 8 }}>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>Showing {shown} of {total} {total === 1 ? lower : `${lower}s`}</Text>
        <SmallBtn label="Clear all filters" disabled={!filter.rules.length && !viewCount(view)} onPress={() => onChange(() => null)} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
        {tabs.map(([key, text, count]) => (
          <Pressable
            key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} accessibilityLabel={count ? `${text}, ${count} on` : text}
            style={({ hovered }) => ({ minHeight: desktop ? 30 : 38, justifyContent: 'center', paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: tab === key ? colors.brand[50] : hovered ? colors.gray[100] : 'transparent' })}
          >
            <Text style={{ fontSize: 13, fontWeight: tab === key ? '700' : '500', color: tab === key ? colors.brand[700] : colors.gray[700] }}>{count ? `${text} · ${count}` : text}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView style={{ maxHeight: Math.max(150, room - 140) }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingTop: 8 }}>
          {tab === 'quick' && <QuickFilters filters={view} options={options} onChange={(next) => setView({ ...next })} />}
          {tab === 'person' && <PeopleFilter people={owners} selected={view.people || []} onChange={(next) => setView({ people: next })} />}
          {tab === 'assigned' && <AssignedOptions value={view.assign} onPick={(assign) => setView({ assign })} />}
          {tab === 'finished' && <FinishedOptions value={view.done} onPick={(done) => setView({ done })} onPickDay={(step) => setPickDay({ step })} />}
        </View>
        {tab === 'conditions' && <View style={{ paddingHorizontal: 8, paddingBottom: 8, gap: 8 }}>
          {rules.length > 1 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontSize: 12, color: colors.gray[600] }}>Show {lower}s that match</Text>
              {[['and', 'all (AND)'], ['or', 'any (OR)']].map(([key, text]) => (
                <Pressable
                  key={key} onPress={() => onChange((cur) => ({ ...cur, join: key }))} accessibilityRole="radio" accessibilityState={{ checked: filter.join === key }} accessibilityLabel={`Match ${text}`}
                  style={{ minHeight: desktop ? 28 : 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: filter.join === key ? BRAND : colors.gray[300], backgroundColor: filter.join === key ? colors.brand[50] : 'transparent' }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: filter.join === key ? colors.brand[700] : colors.gray[600] }}>{text}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {desktop && rules.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 46, paddingRight: 28 }}>
              {[['Column', 3], ['Condition', 3], ['Value', 4]].map(([t, flex]) => <Text key={t} style={{ flex, fontSize: 11, fontWeight: '600', color: colors.gray[500] }}>{t}</Text>)}
            </View>
          )}
          {rules.map((rule, i) => {
            const field = byId.get(rule.col);
            const joinWord = i === 0 ? 'Where' : filter.join === 'or' ? 'OR' : 'AND';
            const column = <DomSelect label="Column" value={rule.col} options={fields.map((f) => ({ value: f.id, label: f.title }))} onChange={(col) => setColumn(rule, col)} />;
            const condition = <DomSelect label="Condition" value={rule.op} options={operatorsOf(field).map((o) => ({ value: o.id, label: o.label }))} onChange={(opId) => setOp(rule, field, opId)} />;
            const value = <ValueField key={`${rule.col}:${rule.op}`} rule={rule} field={field} items={items} ctx={ctx} onValue={(x) => setValue(rule.id, x)} />;
            const x = (
              <Pressable onPress={() => remove(rule.id)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove the ${field.title} condition`} style={{ width: 20, height: desktop ? 32 : 28, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="trash-outline" size={16} color={colors.gray[500]} />
              </Pressable>
            );
            const head = <Text style={{ width: 38, fontSize: 12, fontWeight: '700', color: colors.gray[600] }}>{joinWord}</Text>;
            return desktop ? (
              <View key={rule.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ height: 32, justifyContent: 'center' }}>{head}</View>
                <View style={{ flex: 3, minWidth: 0 }}>{column}</View>
                <View style={{ flex: 3, minWidth: 0 }}>{condition}</View>
                <View style={{ flex: 4, minWidth: 0 }}>{value}</View>
                {x}
              </View>
            ) : (
              <View key={rule.id} style={{ gap: 6, padding: 8, borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>{head}{x}</View>
                {column}
                {condition}
                {value}
              </View>
            );
          })}
          {!rules.length && <Text style={{ fontSize: 13, color: colors.gray[600] }}>No conditions yet. Add one to narrow this group.</Text>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <SmallBtn primary label="+ Add condition" disabled={full || !fields.length} onPress={() => add(newRule(fields[0]))} />
            {quickRules(fields).filter((q) => !rules.some((r) => r.col === q.field.id && r.op === q.op)).map((q) => (
              <SmallBtn key={q.label} label={q.label} disabled={full} onPress={() => add(newRule(q.field, q.op))} />
            ))}
          </View>
          {on < rules.length && <Text style={{ fontSize: 11, color: colors.gray[500] }}>A condition with no value yet filters nothing.</Text>}
        </View>}
      </ScrollView>
    </Popover>
    </>
  );
}
