import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { glass } from '../../theme/glass';
import AnimatedPressable from '../AnimatedPressable';
import { showToast } from '../../utils/events';
import api from '../../api/client';
import { dollars, bytes, libraryLine, STATUS_LABELS } from '../../utils/documents';
import { openLink } from './Sources';

const when = (iso) => (iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'never');

/**
 * Documents (administrators): the state of the Google Drive library the assistants search. Shows the folders, how
 * many files are searchable, the files that failed (with Retry), the cost this month and the size of the tables,
 * and a Sync now button. Loads only while it is open.
 */
export default function DocumentsPanel() {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/knowledge/status', { __skipOops: true });
      if (!alive.current) return;
      setStatus(res.data);
      setError(null);
    } catch (err) {
      if (alive.current) setError(err.response?.data?.error || 'Could not load the document library');
    }
  }, []);

  useEffect(() => { if (open) load(); }, [open, load]);
  // While a sync runs, look again every few seconds.
  useEffect(() => {
    if (!open || !status?.running) return undefined;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [open, status?.running, load]);

  const syncNow = async () => {
    setBusy(true);
    try {
      await api.post('/knowledge/sync', {}, { __skipOops: true });
      showToast({ message: 'Sync started', tone: 'success' });
      await load();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not start the sync', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const retry = async (fileId) => {
    try {
      await api.post('/knowledge/reindex', fileId ? { file_id: fileId } : { failed: true }, { __skipOops: true });
      showToast({ message: fileId ? 'Will be read again' : 'Failed files will be read again', tone: 'success' });
      load();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not retry', tone: 'error' });
    }
  };

  const f = status?.files || {};
  const size = (status?.table_sizes || []).reduce((n, t) => n + t.bytes, 0);
  return (
    <View style={{ marginTop: spacing.xl }}>
      <AnimatedPressable onPress={() => setOpen((v) => !v)} style={styles.head} accessibilityRole="button" accessibilityLabel="Documents">
        <Ionicons name="document-text-outline" size={18} color={colors.gray[700]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Documents</Text>
          <Text style={styles.sub}>The Google Drive files the assistants can search</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.gray[400]} />
      </AnimatedPressable>

      {open && (
        <View {...glass('card')} style={styles.card}>
          {!status && !error && <ActivityIndicator color={colors.brand[600]} />}
          {!!error && <Text style={styles.err}>{error}</Text>}
          {!!status && (
            <>
              <Text style={[styles.line, !status.enabled && { color: colors.red[600] }]}>{libraryLine(status)}</Text>
              {!status.semantic_search && status.enabled && <Text style={styles.note}>Searching by words only (pgvector is not installed in the database).</Text>}
              {status.running && <View style={styles.row}><ActivityIndicator size="small" color={colors.brand[600]} /><Text style={styles.note}>Syncing now</Text></View>}

              <View style={styles.stats}>
                <Stat styles={styles} label="Chunks" value={status.chunks} />
                <Stat styles={styles} label="Tables" value={bytes(size)} />
                <Stat styles={styles} label="Cost this month" value={dollars(status.this_month?.cost_usd)} />
              </View>

              {status.sources.map((s) => (
                <View key={s.id} style={styles.source}>
                  <Ionicons name="folder-open-outline" size={16} color={colors.gray[500]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.srcName}>{s.name || s.folder_id}{s.business ? ` · ${s.business}` : ''}{s.enabled ? '' : ' (off)'}</Text>
                    <Text style={styles.note}>Last sync {when(s.last_synced_at)}</Text>
                    {!!s.last_error && <Text style={styles.err}>{s.last_error}</Text>}
                  </View>
                </View>
              ))}

              <View style={styles.actions}>
                <AnimatedPressable style={[styles.btn, { backgroundColor: colors.brand[600] }, (busy || status.running || !status.enabled) && { opacity: 0.5 }]} disabled={busy || status.running || !status.enabled} onPress={syncNow}>
                  <Text style={[styles.btnText, { color: '#fff' }]}>Sync now</Text>
                </AnimatedPressable>
                {status.failed.length > 1 && (
                  <AnimatedPressable style={[styles.btn, { backgroundColor: colors.gray[100] }]} onPress={() => retry(null)}>
                    <Text style={[styles.btnText, { color: colors.gray[800] }]}>Retry all failed</Text>
                  </AnimatedPressable>
                )}
              </View>

              {status.failed.length > 0 && (
                <View style={{ marginTop: spacing.md }}>
                  <Text style={styles.sectionTitle}>{STATUS_LABELS.failed} files · {status.failed.length}</Text>
                  {status.failed.map((x) => (
                    <View key={x.file_id} style={styles.failed}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.srcName} numberOfLines={1} onPress={() => openLink(x.web_link)}>{x.name}</Text>
                        <Text style={styles.err} numberOfLines={2}>{x.error}{x.tries >= 3 ? ' (tried 3 times)' : ''}</Text>
                      </View>
                      <AnimatedPressable style={[styles.btn, { backgroundColor: colors.gray[100], paddingVertical: 7 }]} onPress={() => retry(x.file_id)}>
                        <Text style={[styles.btnText, { color: colors.gray[800] }]}>Retry</Text>
                      </AnimatedPressable>
                    </View>
                  ))}
                </View>
              )}

              {(status.this_month?.by_purpose || []).length > 0 && (
                <View style={{ marginTop: spacing.md }}>
                  <Text style={styles.sectionTitle}>Spend this month</Text>
                  {status.this_month.by_purpose.map((p) => (
                    <Text key={p.purpose} style={styles.note}>{p.purpose}: {dollars(p.cost_usd)} · {Number(p.tokens_in).toLocaleString()} in / {Number(p.tokens_out).toLocaleString()} out</Text>
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}

function Stat({ styles, label, value }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: spacing.sm },
  title: { fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[900] },
  sub: { fontSize: fontSize.sm, color: colors.gray[500] },
  card: { borderRadius: radius.lg, padding: spacing.md, marginTop: spacing.xs },
  line: { fontSize: fontSize.base, fontWeight: '700', color: colors.gray[900] },
  note: { fontSize: fontSize.sm, color: colors.gray[500], marginTop: 2 },
  err: { fontSize: fontSize.sm, color: colors.red[600], marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  stats: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.md, flexWrap: 'wrap' },
  stat: { minWidth: 90 },
  statValue: { fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[900] },
  statLabel: { fontSize: 11, color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.5 },
  source: { flexDirection: 'row', gap: 8, marginTop: spacing.md, alignItems: 'flex-start' },
  srcName: { fontSize: fontSize.base, fontWeight: '600', color: colors.gray[900] },
  actions: { flexDirection: 'row', gap: 8, marginTop: spacing.md, flexWrap: 'wrap' },
  btn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  btnText: { fontSize: fontSize.sm, fontWeight: '700' },
  sectionTitle: { fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 },
  failed: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 6 },
});
