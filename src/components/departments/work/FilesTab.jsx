import { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import api from '../../../api/client';
import { useColors } from '../../../context/ThemeContext';
import { spacing, BRAND } from '../../../theme/theme';
import { showToast } from '../../../utils/events';
import { AttachmentList, pickFile } from '../../todos/collab';
import { Button } from '../parts';

/**
 * Everything attached to the work category, its steps and its quotes. The category's own files come from
 * GET /collab/todos/:id; the files of its steps and quotes are asked for per step (the task's own list, kept short).
 */
export default function FilesTab({ todo, stepIds = [], canEdit, quotes = [] }) {
  const colors = useColors();
  const [files, setFiles] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const own = (await api.get(`/collab/todos/${todo.id}`, { __skipOops: true })).data.attachments || [];
      const more = [];
      // Steps with files only: asked in small groups so a category with many steps does not flood the server.
      for (let i = 0; i < stepIds.length; i += 8) {
        const part = await Promise.all(stepIds.slice(i, i + 8).map((id) => api.get(`/collab/todos/${id}`, { __skipOops: true }).then((r) => (r.data.attachments || []).map((a) => ({ ...a, from: id }))).catch(() => [])));
        more.push(...part.flat());
      }
      setFiles([...own, ...more]);
    } catch { setFiles([]); }
  }, [todo.id, stepIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, quotes.length]);
  const add = async () => {
    const file = await pickFile();
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      await api.post(`/collab/todos/${todo.id}/attachments?for=task`, form);
      showToast({ message: 'File added', tone: 'success' });
      load();
    } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not add the file', tone: 'error' }); } finally { setBusy(false); }
  };
  if (files === null) return <ActivityIndicator color={BRAND} style={{ marginTop: spacing.lg }} />;
  const quoteOf = new Map(quotes.map((q) => [q.id, q]));
  const grouped = [
    ['On this category', files.filter((f) => !f.from && !f.quote_id)],
    ['On its quotes', files.filter((f) => f.quote_id).map((f) => ({ ...f, filename: `${quoteOf.get(f.quote_id)?.vendor_name || 'Quote'}: ${f.filename}` }))],
    ['On its steps', files.filter((f) => f.from && !f.quote_id)],
  ].filter(([, list]) => list.length);
  return (
    <View style={{ gap: spacing.md }}>
      {canEdit && <View style={{ flexDirection: 'row' }}><Button small tone="solid" icon="cloud-upload-outline" label={busy ? 'Uploading' : 'Add a file'} onPress={add} disabled={busy} /></View>}
      {!grouped.length && <Text style={{ fontSize: 14, color: colors.gray[500] }}>No files yet. Add a quotation, drawing or document.</Text>}
      {grouped.map(([title, list]) => (
        <View key={title} style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.4 }}>{title}</Text>
          <AttachmentList items={list} />
        </View>
      ))}
    </View>
  );
}
