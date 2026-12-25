import { useRef, useState } from 'react';
import { View, Text, Image, Pressable, Platform, Linking } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { Button } from '../departments/parts';

/**
 * Site photos on a task: the thumbnails and an "Add photo" button (gallery or camera on a phone, a file on a computer).
 * They upload to the task's ordinary Files (POST /collab/todos/:id/attachments), so the task window shows the same pictures.
 */
export default function PhotoStrip({ todoId, photos = [], onChanged, canAdd = true, label = 'Add photo' }) {
  const colors = useColors();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = () => {
    if (Platform.OS !== 'web') return;
    if (!input.current) {
      const el = document.createElement('input');
      el.type = 'file'; el.accept = 'image/*'; el.multiple = true; el.setAttribute('capture', 'environment');
      el.onchange = async () => {
        const files = [...(el.files || [])]; el.value = '';
        if (!files.length) return;
        setBusy(true);
        try {
          for (const f of files.slice(0, 10)) {
            const fd = new FormData(); fd.append('file', f);
            await api.post(`/collab/todos/${todoId}/attachments?for=task&cell=files`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, __skipOops: true });
          }
          showToast({ message: files.length === 1 ? 'Photo added to the task' : `${files.length} photos added to the task` });
          onChanged?.();
        } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not upload the photo', tone: 'error' }); } finally { setBusy(false); }
      };
      input.current = el;
    }
    input.current.click();
  };
  if (!todoId) return null;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {photos.map((p) => (
          <Pressable key={p.id} onPress={() => Linking.openURL(p.url)} accessibilityRole="button" accessibilityLabel={`Open photo ${p.filename}`}>
            <Image source={{ uri: p.url }} style={{ width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.gray[100] }} />
          </Pressable>
        ))}
        {!photos.length && <Text style={{ fontSize: 12, color: colors.gray[500] }}>No site photos yet.</Text>}
      </View>
      {canAdd && Platform.OS === 'web' && <View style={{ flexDirection: 'row' }}><Button small icon="camera-outline" label={busy ? 'Uploading...' : label} disabled={busy} onPress={pick} /></View>}
    </View>
  );
}
