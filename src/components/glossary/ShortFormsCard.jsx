import { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { useGlossary } from '../../context/GlossaryContext';
import { showToast, confirmDialog } from '../../utils/events';
import { Button, Card, Input } from '../departments/parts';
import BottomSheet from '../BottomSheet';
import { openGlossary } from './AbbrText';

/** "Short forms": every term with a search box; leadership and department editors add or change one (full form, plain meaning, other spellings). */
export default function ShortFormsCard() {
  const colors = useColors();
  const { terms, canEdit, save, remove } = useGlossary();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null); // { id?, abbr, full_form, meaning, aliases }
  const [busy, setBusy] = useState(false);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const all = [...terms].sort((a, b) => a.abbr.localeCompare(b.abbr, 'en', { sensitivity: 'base' }));
    return t ? all.filter((x) => [x.abbr, x.full_form, x.meaning, ...(x.aliases || [])].some((s) => String(s || '').toLowerCase().includes(t))) : all;
  }, [terms, q]);
  const submit = async () => {
    setBusy(true);
    try { await save({ ...edit, aliases: String(edit.aliasText ?? (edit.aliases || []).join(', ')).split(/[,|]/).map((s) => s.trim()).filter(Boolean) }); setEdit(null); showToast({ message: 'Short form saved' }); }
    catch (e) { showToast({ message: e?.response?.status === 403 ? 'Only leadership and department editors can change short forms' : (e?.response?.data?.error || 'Could not save'), tone: 'error' }); }
    finally { setBusy(false); }
  };
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Short forms ({terms.length})</Text>
        {canEdit && <Button small icon="add" label="Add" onPress={() => setEdit({ abbr: '', full_form: '', meaning: '', aliases: [] })} />}
      </View>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>Words with a dotted underline anywhere in the app open a card from this list.</Text>
      <Input value={q} onChangeText={setQ} placeholder="Search a short form, its full name or its meaning" accessibilityLabel="Search short forms" />
      <View style={{ maxHeight: 420, overflow: 'scroll' }}>
        {shown.slice(0, 200).map((t) => (
          <Pressable key={t.id ?? t.abbr} onPress={() => openGlossary(t)} accessibilityRole="button" accessibilityLabel={`${t.abbr}: ${t.full_form}`}
            style={({ hovered }) => ({ flexDirection: 'row', gap: 8, paddingVertical: 7, paddingHorizontal: 6, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
            <Text style={{ width: 84, fontSize: 13, fontWeight: '800', color: colors.gray[900] }}>{t.abbr}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 13, color: colors.gray[900] }}>{t.full_form}</Text>
              {!!t.meaning && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{t.meaning}</Text>}
            </View>
            {canEdit && <Text onPress={(e) => { e?.stopPropagation?.(); setEdit({ ...t, aliasText: (t.aliases || []).join(', ') }); }} accessibilityRole="button" style={{ fontSize: 12, color: colors.gray[600], fontWeight: '700' }}>Edit</Text>}
          </Pressable>
        ))}
        {!shown.length && <Text style={{ fontSize: 13, color: colors.gray[500], padding: 8 }}>Nothing matches.</Text>}
      </View>
      <BottomSheet visible={!!edit} onClose={() => setEdit(null)} avoidKeyboard>
        <View style={{ padding: spacing.md, gap: spacing.sm }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>{edit?.id ? `Change ${edit.abbr}` : 'Add a short form'}</Text>
          <Input value={edit?.abbr || ''} onChangeText={(v) => setEdit({ ...edit, abbr: v })} placeholder="Short form, e.g. PESO" />
          <Input value={edit?.full_form || ''} onChangeText={(v) => setEdit({ ...edit, full_form: v })} placeholder="Full form" />
          <Input value={edit?.meaning || ''} onChangeText={(v) => setEdit({ ...edit, meaning: v })} placeholder="What it means here, in one or two plain lines" multiline />
          <Input value={edit?.aliasText ?? (edit?.aliases || []).join(', ')} onChangeText={(v) => setEdit({ ...edit, aliasText: v })} placeholder="Other spellings, separated by commas (optional)" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {!!edit?.id && edit.id > 0 && <Button tone="danger" label="Delete" onPress={async () => { if (await confirmDialog({ title: `Delete ${edit.abbr}?`, confirmLabel: 'Delete', destructive: true })) { try { await remove(edit); setEdit(null); } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not delete', tone: 'error' }); } } }} />}
            <Button tone="solid" label="Save" disabled={busy || !edit?.abbr?.trim() || !edit?.full_form?.trim()} onPress={submit} />
          </View>
        </View>
      </BottomSheet>
    </Card>
  );
}
