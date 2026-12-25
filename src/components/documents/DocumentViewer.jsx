import { createElement, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize } from '../../theme/theme';
import Modal from '../Modal';
import AnimatedPressable from '../AnimatedPressable';
import { useViewport } from '../../utils/viewport';
import api from '../../api/client';
import { openLink } from './Sources';

/**
 * A Drive file opened inside TaskHub. The server streams it (nothing is stored): PDFs and pictures are drawn here,
 * Word and Excel files show their text. "Open in Drive" stays as the way out.
 */
export default function DocumentViewer({ file, onClose }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [state, setState] = useState({ loading: true });
  const { height } = useViewport();

  useEffect(() => {
    if (!file) return undefined;
    let url = null;
    let live = true;
    setState({ loading: true });
    (async () => {
      try {
        const res = await api.get(`/knowledge/files/${encodeURIComponent(file.file_id)}/content`, { responseType: 'blob', __skipOops: true, timeout: 60000, validateStatus: (s) => s === 200 || s === 415 });
        if (!live) return;
        if (res.status === 415) {
          const t = await api.get(`/knowledge/files/${encodeURIComponent(file.file_id)}/text`, { __skipOops: true });
          if (live) setState({ text: t.data.text || '(no text)' });
          return;
        }
        const type = res.data.type || '';
        url = URL.createObjectURL(res.data);
        setState({ url, image: type.startsWith('image/') });
      } catch (err) {
        if (live) setState({ error: err.response?.status === 404 ? 'This file is not available to you, or Drive no longer has it.' : 'Could not open the file.' });
      }
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [file?.file_id]);

  if (!file) return null;
  const box = Math.max(320, Math.min(720, (height || 800) - 330));
  return (
    <Modal open onClose={onClose} title={file.name} width={880}>
      {state.loading && <ActivityIndicator color={colors.brand[600]} style={{ marginVertical: spacing.xl }} />}
      {!!state.error && <Text style={styles.err}>{state.error}</Text>}
      {!!state.url && (state.image
        ? createElement('img', { src: state.url, alt: file.name, style: { maxWidth: '100%', maxHeight: box, objectFit: 'contain', display: 'block', margin: '0 auto' } })
        : createElement('iframe', { src: state.url, title: file.name, style: { width: '100%', height: box, border: 0, borderRadius: 8 } }))}
      {state.text !== undefined && <ScrollView style={{ maxHeight: box }}><Text style={styles.text} selectable>{state.text}</Text></ScrollView>}
      {!!file.link && (
        <View style={styles.bar}>
          <AnimatedPressable style={[styles.btn, { backgroundColor: colors.gray[100] }]} onPress={() => openLink(file.link)}>
            <Text style={styles.btnText}>Open in Drive</Text>
          </AnimatedPressable>
        </View>
      )}
    </Modal>
  );
}

const createStyles = (colors) => StyleSheet.create({
  err: { color: colors.red[600], fontSize: fontSize.base, paddingVertical: spacing.lg },
  text: { fontSize: fontSize.sm, color: colors.gray[900], lineHeight: 19, fontFamily: 'monospace' },
  bar: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.md },
  btn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  btnText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[800] },
});
