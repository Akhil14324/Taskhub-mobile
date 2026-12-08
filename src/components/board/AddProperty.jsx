import { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import Popover, { anchorOf } from './Popover';
import { OptionsListEditor } from './Cells';
import { DefaultValueField, NumberFormat } from './PropertyFields';
import { PROPERTY_TYPES, NEW_STATUS_LABELS, DEFAULTABLE, ownFieldFor, readyDefault, sameName } from './propertyTypes';

/**
 * "+ Add property" at the foot of a task's properties. What is made is a column of the task's board, so it is in
 * the table too. `actions.addColumn(spec)` answers { column, existing? } or null (and has then said why);
 * `actions.updateColumn(column, patch)` renames a built-in one.
 */
export default function AddProperty({ columns, actions, businessId, boardName }) {
  const colors = useColors();
  const win = useWindowDimensions();
  const [anchor, setAnchor] = useState(undefined); // undefined = closed
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const close = () => { setAnchor(undefined); setDraft(null); };

  const type = draft ? PROPERTY_TYPES.find((t) => t.key === draft.type) : null;
  const onBoard = (systemKey) => columns.some((c) => c.system_key === systemKey);
  const name = draft ? draft.name.trim() : '';
  const systemKey = type ? type.systemKey || ownFieldFor(type.kind, name) : null;
  const clash = !!name && (columns.some((c) => sameName(c.title, name)) || (!!systemKey && onBoard(systemKey)));
  const settings = draft ? { ...(type.settings || {}), ...draft.settings } : {};
  const canCreate = !!name && !clash && !busy;

  const create = async () => {
    if (!canCreate) return;
    setBusy(true);
    try {
      if (systemKey) {
        const made = await actions.addColumn({ system_key: systemKey });
        if (made?.column && !sameName(made.column.title, name)) await actions.updateColumn(made.column, { title: name });
        if (made) close();
        return;
      }
      const spec = { kind: type.kind, title: name, settings: { ...settings } };
      if (type.kind === 'dropdown') spec.settings.options = (draft.settings.options || []).filter((o) => o.label.trim());
      const def = readyDefault(type.kind, draft.def);
      if (def !== undefined) spec.settings.default = def;
      const made = await actions.addColumn(spec);
      if (made) close();
    } finally {
      setBusy(false);
    }
  };

  const heading = (text) => <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[500], marginTop: spacing.sm, marginBottom: 4 }}>{text}</Text>;

  return (
    <>
      <Pressable
        onPress={(e) => setAnchor(anchorOf(e))} accessibilityRole="button" accessibilityLabel="Add property"
        style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 40, paddingHorizontal: spacing.sm, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
      >
        <Ionicons name="add" size={18} color={colors.brand[600]} />
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.brand[600] }}>Add property</Text>
      </Pressable>
      {anchor !== undefined && (
        <Popover visible anchor={anchor} onClose={close} width={320}>
          {!draft ? (
            <>
              <Text numberOfLines={2} style={{ fontSize: 12, color: colors.gray[500], paddingHorizontal: spacing.xs, paddingBottom: 6 }}>
                Added to every task on {boardName ? `"${boardName}"` : 'this board'}, and as a column in its table.
              </Text>
              <ScrollView style={{ maxHeight: Math.min(360, win.height * 0.5) }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {PROPERTY_TYPES.map((t) => {
                    const taken = !!t.systemKey && onBoard(t.systemKey);
                    return (
                      <Pressable
                        key={t.key} disabled={taken} accessibilityRole="button" accessibilityLabel={`${t.label} property`}
                        onPress={() => setDraft({ type: t.key, name: '', settings: {}, def: null })}
                        style={({ hovered }) => ({ width: '50%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 7, minHeight: 40, borderRadius: radius.md, opacity: taken ? 0.4 : 1, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
                      >
                        <Ionicons name={t.icon} size={16} color={colors.gray[600]} />
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: colors.gray[800] }}>{t.label}</Text>
                        {taken && <Ionicons name="checkmark" size={14} color={colors.gray[500]} />}
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </>
          ) : (
            <>
              <Pressable onPress={() => setDraft(null)} accessibilityLabel="Back to property types" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
                <Ionicons name="chevron-back" size={16} color={colors.gray[500]} />
                <Ionicons name={type.icon} size={15} color={colors.gray[600]} />
                <Text style={{ fontSize: 13, color: colors.gray[600] }}>{type.label} property</Text>
              </Pressable>
              <ScrollView style={{ maxHeight: Math.min(380, win.height * 0.45) }} keyboardShouldPersistTaps="handled">
                {heading('NAME')}
                <TextInput
                  autoFocus value={draft.name} onChangeText={(t) => setDraft((d) => ({ ...d, name: t }))} onSubmitEditing={create} maxLength={120}
                  placeholder="Property name" placeholderTextColor={colors.gray[400]} accessibilityLabel="Property name"
                  style={{ height: 36, borderWidth: 1, borderColor: clash ? colors.red[500] : colors.brand[400], borderRadius: radius.md, paddingHorizontal: 10, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
                />
                {clash && <Text style={{ fontSize: 12, color: colors.red[600], marginTop: 4 }}>This board already has a property with that name.</Text>}
                {type.kind === 'dropdown' ? (
                  <>
                    {heading('OPTIONS')}
                    <OptionsListEditor options={draft.settings.options || []} onChange={(options) => setDraft((d) => ({ ...d, settings: { ...d.settings, options } }))} />
                  </>
                ) : null}
                {type.key === 'currency' && (
                  <>
                    {heading('CURRENCY')}
                    <NumberFormat settings={settings} onChange={(p) => setDraft((d) => ({ ...d, settings: { ...d.settings, ...p } }))} />
                  </>
                )}
                {!systemKey && DEFAULTABLE.has(type.kind) && (
                  <>
                    {heading('DEFAULT VALUE (OPTIONAL)')}
                    <DefaultValueField
                      kind={type.kind} value={draft.def} onChange={(def) => setDraft((d) => ({ ...d, def }))}
                      options={draft.settings.options || []} multiple={!!settings.multiple} labels={NEW_STATUS_LABELS} businessId={businessId}
                    />
                  </>
                )}
                {!!systemKey && <Text style={{ fontSize: 12, color: colors.gray[500], marginTop: spacing.sm }}>This is the task's own field, so it shows what each task already has.</Text>}
              </ScrollView>
              <Pressable
                onPress={create} disabled={!canCreate} accessibilityRole="button"
                style={{ marginTop: spacing.sm, minHeight: 38, backgroundColor: colors.brand[600], opacity: canCreate ? 1 : 0.5, borderRadius: radius.md, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 }}
              >
                {busy && <ActivityIndicator size="small" color="#fff" />}
                <Text style={{ color: '#fff', fontWeight: '600' }}>{busy ? 'Creating...' : 'Create property'}</Text>
              </Pressable>
            </>
          )}
        </Popover>
      )}
    </>
  );
}
