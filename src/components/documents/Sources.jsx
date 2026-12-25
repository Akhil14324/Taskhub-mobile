import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Linking, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';
import { cleanSources, linkify, safeLink } from '../../utils/documents';
import DocumentViewer from './DocumentViewer';

export function openLink(url) {
  const link = safeLink(url);
  if (!link) return;
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(link, '_blank', 'noopener');
  else Linking.openURL(link);
}

/** Text where every web link is tappable (an answer that carries a Drive link). */
export function LinkedText({ text, style, selectable = true }) {
  const colors = useColors();
  const parts = useMemo(() => linkify(text), [text]);
  return (
    <Text style={style} selectable={selectable}>
      {parts.map((p, i) => (p.url
        ? <Text key={i} style={{ color: colors.brand[600], textDecorationLine: 'underline' }} onPress={() => openLink(p.url)} accessibilityRole="link">{p.url}</Text>
        : <Text key={i}>{p.text}</Text>))}
    </Text>
  );
}

/** "Sources": the Drive files an answer came from; each name opens the file in Drive. */
export default function Sources({ sources, style }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const list = useMemo(() => cleanSources(sources), [sources]);
  const [viewing, setViewing] = useState(null);
  if (!list.length) return null;
  return (
    <View style={[styles.wrap, style]} accessibilityLabel="Sources">
      <Text style={styles.title}>Sources</Text>
      {list.map((s) => (
        <AnimatedPressable key={s.file_id || s.name} style={styles.row} disabled={!s.file_id && !s.link} onPress={() => (s.file_id ? setViewing(s) : openLink(s.link))} accessibilityRole="link" accessibilityLabel={`Open ${s.name}`}>
          <Ionicons name="document-text-outline" size={15} color={s.link ? colors.brand[600] : colors.gray[400]} />
          <Text style={[styles.name, s.link && styles.link]} numberOfLines={2}>{s.name}</Text>
          {!!s.file_id && <Ionicons name="eye-outline" size={13} color={colors.gray[400]} />}
        </AnimatedPressable>
      ))}
      <DocumentViewer file={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  wrap: { marginTop: 6, alignSelf: 'stretch', maxWidth: 520, gap: 2 },
  title: { fontSize: 11, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  name: { flexShrink: 1, fontSize: fontSize.sm, color: colors.gray[700] },
  link: { color: colors.gray[900], fontWeight: '600' },
});
