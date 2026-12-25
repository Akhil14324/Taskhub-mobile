import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Image, ScrollView, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';
import Modal from '../Modal';
import { fileSize } from './collab';
import { showToast } from '../../utils/events';
import { fileKey, fileProblem, isImageFile, namedFile, MAX_FILES } from '../../utils/attachFiles';

/**
 * Photos and PDFs attached in Quick add. They are kept in the browser until the task exists, then uploaded to it
 * through the ordinary attachment endpoint (POST /collab/todos/:id/attachments), so the task window, its Files tab
 * and the board's Files column (`cell=files`) all show the same files. Nothing is uploaded for a task that was
 * never made, so no file is left without a task.
 *
 * An item: { key, file, url (object URL for the thumbnail / preview), image, status, progress, todoId, error }.
 * status: ready (picked) -> waiting (the task is being made) -> uploading -> done (then it leaves the strip),
 * or failed (Retry uploads it again to the same task; remove drops it).
 *
 * The rework form of a review uses the same strip with its own upload address: `endpoint(id)` is where a file goes
 * (default: the task's attachments), `keepDone` keeps uploaded files in the strip (with their `attachmentId`) until
 * `clear()`, and `onDiscard(item)` is told when an uploaded file is removed or replaced.
 */
const TASK_ENDPOINT = (todoId) => `/collab/todos/${todoId}/attachments?for=task&cell=files`;

export function useQuickAttachments({ visible, endpoint = TASK_ENDPOINT, keepDone = false, onDiscard, maxFiles = MAX_FILES } = {}) {
  const [items, setItems] = useState([]);
  const ref = useRef(items);
  ref.current = items;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const aborts = useRef(new Map());
  const opts = useRef({ endpoint, keepDone, onDiscard });
  opts.current = { endpoint, keepDone, onDiscard };

  const patch = useCallback((key, change) => {
    setItems((cur) => cur.map((it) => (it.key === key ? { ...it, ...change } : it)));
  }, []);
  const drop = useCallback((keys) => {
    const gone = new Set(keys);
    ref.current.forEach((it) => { if (gone.has(it.key) && it.url) URL.revokeObjectURL(it.url); });
    setItems((cur) => cur.filter((it) => !gone.has(it.key)));
  }, []);
  // Object URLs live as long as their tile.
  useEffect(() => () => ref.current.forEach((it) => it.url && URL.revokeObjectURL(it.url)), []);

  /** Add files (picked, pasted or dropped). Wrong types, big files and repeats are refused with one message. */
  const add = useCallback((files, { replace = false } = {}) => {
    const list = [...(files || [])];
    // `replace`: the picked (not yet sent) files make way for these.
    const keep = replace ? ref.current.filter((it) => it.status !== 'ready') : ref.current;
    if (replace) {
      ref.current.forEach((it) => { if (it.status === 'ready' && it.url) URL.revokeObjectURL(it.url); });
      ref.current = keep;
      setItems((cur) => cur.filter((it) => it.status !== 'ready'));
    }
    if (!list.length) return 0;
    const problems = [];
    const taken = new Set(keep.filter((it) => it.status !== 'done').map((it) => fileKey(it.file)));
    let room = maxFiles - keep.filter((it) => (opts.current.keepDone ? true : it.status === 'ready')).length;
    const fresh = [];
    for (const raw of list) {
      const problem = fileProblem(raw);
      if (problem) { problems.push(problem); continue; }
      const file = namedFile(raw);
      if (taken.has(fileKey(file))) continue; // the same file twice is attached once
      if (room <= 0) { problems.push(`Up to ${maxFiles} files${opts.current.keepDone ? '' : ' per task'}`); break; }
      taken.add(fileKey(file));
      room -= 1;
      fresh.push({
        key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        image: isImageFile(file),
        url: typeof URL !== 'undefined' ? URL.createObjectURL(file) : null,
        status: 'ready',
        progress: 0,
        todoId: null,
        error: null,
      });
    }
    if (fresh.length) {
      ref.current = [...keep, ...fresh]; // a second paste before the next render sees these too
      setItems((cur) => [...cur, ...fresh]);
    }
    if (problems.length) showToast({ message: [...new Set(problems)].slice(0, 2).join('. '), tone: 'error', icon: 'attach' });
    return fresh.length;
  }, [maxFiles]);

  /** Upload one file to its task. Resolves true when it is on the task. */
  const upload = useCallback(async (key, todoId) => {
    const it = ref.current.find((x) => x.key === key);
    if (!it || !todoId || it.status === 'uploading' || it.status === 'done') return it?.status === 'done';
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) aborts.current.set(key, controller);
    // Marked at once, so a second call before the next render (another paste or drop) does not send it twice.
    ref.current = ref.current.map((x) => (x.key === key ? { ...x, status: 'uploading', progress: 0, todoId, error: null } : x));
    patch(key, { status: 'uploading', progress: 0, todoId, error: null });
    try {
      const form = new FormData();
      form.append('file', it.file, it.file.name);
      const res = await api.post(opts.current.endpoint(todoId), form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 180000,
        __skipOops: true,
        signal: controller?.signal,
        onUploadProgress: (e) => { if (e.total) patch(key, { progress: Math.min(0.99, e.loaded / e.total) }); },
      });
      const attachmentId = res?.data?.attachment?.id || null;
      // Kept in step at once: the caller reads the ids right after the last upload resolves.
      ref.current = ref.current.map((x) => (x.key === key ? { ...x, status: 'done', progress: 1, attachmentId } : x));
      patch(key, { status: 'done', progress: 1, attachmentId });
      if (!opts.current.keepDone) setTimeout(() => drop([key]), 1400);
      return true;
    } catch (err) {
      if (controller?.signal.aborted) return false; // removed on purpose
      const message = err.response?.data?.error || (err.code === 'ECONNABORTED' ? 'It took too long' : 'Upload failed');
      ref.current = ref.current.map((x) => (x.key === key ? { ...x, status: 'failed', error: message } : x));
      patch(key, { status: 'failed', error: message });
      return false;
    } finally {
      aborts.current.delete(key);
    }
  }, [patch, drop]);

  /** Upload a set of files to a task, one after another (they keep the order they were added in). */
  const uploadAll = useCallback(async (keys, todoId, title) => {
    let failed = 0;
    for (const key of keys) {
      // eslint-disable-next-line no-await-in-loop
      if (!(await upload(key, todoId))) failed += 1;
    }
    const left = ref.current.filter((it) => keys.includes(it.key) && it.status === 'failed');
    // The dialog shows a failed file with Retry; once it is closed the message has to come from a toast.
    if (failed && left.length && !visibleRef.current) {
      showToast({
        message: `Could not attach ${left.length === 1 ? left[0].file.name : `${left.length} files`}${title ? ` to "${title}"` : ''}`,
        tone: 'error',
        icon: 'attach',
        actionLabel: 'Retry',
        onAction: () => uploadAll(left.map((it) => it.key), todoId, title),
        duration: 8000,
      });
    }
    return failed === 0;
  }, [upload]);

  /** The task is being made: the picked files wait for its id. Returns their keys. */
  const claim = useCallback(() => {
    const keys = ref.current.filter((it) => it.status === 'ready').map((it) => it.key);
    if (keys.length) setItems((cur) => cur.map((it) => (keys.includes(it.key) ? { ...it, status: 'waiting' } : it)));
    return keys;
  }, []);
  /** The task could not be made: its files are back in the box for the next try. */
  const release = useCallback((keys) => {
    setItems((cur) => cur.map((it) => (keys.includes(it.key) && it.status === 'waiting' ? { ...it, status: 'ready' } : it)));
  }, []);

  const remove = useCallback((key) => {
    aborts.current.get(key)?.abort();
    const it = ref.current.find((x) => x.key === key);
    if (it?.attachmentId) opts.current.onDiscard?.(it);
    drop([key]);
    ref.current = ref.current.filter((x) => x.key !== key);
  }, [drop]);
  /** Swap one file for another in the same place (the old one is removed, the new one waits to be sent). */
  const replace = useCallback((key, raw) => {
    const problem = fileProblem(raw);
    if (problem) { showToast({ message: problem, tone: 'error', icon: 'attach' }); return false; }
    const old = ref.current.find((x) => x.key === key);
    if (!old) return false;
    aborts.current.get(key)?.abort();
    if (old.attachmentId) opts.current.onDiscard?.(old);
    if (old.url) URL.revokeObjectURL(old.url);
    const file = namedFile(raw);
    const fresh = {
      key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      image: isImageFile(file),
      url: typeof URL !== 'undefined' ? URL.createObjectURL(file) : null,
      status: 'ready',
      progress: 0,
      todoId: null,
      error: null,
    };
    ref.current = ref.current.map((x) => (x.key === key ? fresh : x));
    setItems((cur) => cur.map((x) => (x.key === key ? fresh : x)));
    return fresh.key;
  }, []);
  /** Forget every file (after they were sent with the decision, or the form was closed). */
  const clear = useCallback(({ discard = false } = {}) => {
    ref.current.forEach((it) => {
      aborts.current.get(it.key)?.abort();
      if (discard && it.attachmentId) opts.current.onDiscard?.(it);
    });
    drop(ref.current.map((it) => it.key));
    ref.current = [];
  }, [drop]);
  /** The uploaded files' ids, in the order they were added. */
  const doneIds = useCallback(() => ref.current.filter((it) => it.status === 'done' && it.attachmentId).map((it) => it.attachmentId), []);
  const keysOf = useCallback((pred) => ref.current.filter(pred).map((it) => it.key), []);
  const retry = useCallback((key) => {
    const it = ref.current.find((x) => x.key === key);
    if (it?.todoId) upload(key, it.todoId);
  }, [upload]);
  /** Opening the dialog again starts with no picked files (anything still on its way to a task stays). */
  const reset = useCallback((files) => { add(files || [], { replace: true }); }, [add]);

  const ready = items.filter((it) => it.status === 'ready');
  return {
    items, ready, add, claim, release, uploadAll, remove, retry, reset, replace, clear, doneIds, keysOf,
    busy: items.some((it) => it.status === 'uploading' || it.status === 'waiting'),
  };
}

/**
 * The row of attached files under the title: a thumbnail per photo, an icon with the name and size per PDF.
 * It scrolls sideways, so the dialog grows by one short row whatever the number of files.
 * `failNote(count, error)` words the line under failed files; `onReplace(item)` adds Replace and Remove to the
 * preview, and PDFs are then previewed in the window too (Quick add opens them in the browser's viewer).
 */
export function QuickAttachmentStrip({ att, dragging, failNote, onReplace, dropText = 'Drop photos or PDFs to attach them' }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [previewKey, setPreviewKey] = useState(null);
  const { items } = att;
  const preview = items.find((it) => it.key === previewKey) || null;
  if (!items.length && !dragging) return null;
  const failed = items.filter((it) => it.status === 'failed');
  const openInBrowser = (it) => { if (Platform.OS === 'web' && it?.url) window.open(it.url, '_blank', 'noopener'); };
  const open = (it) => {
    if (it.image || onReplace) { setPreviewKey(it.key); return; }
    // A PDF opens in the browser's own viewer.
    openInBrowser(it);
  };
  return (
    <View style={styles.wrap}>
      {dragging && (
        <View style={styles.dropZone} pointerEvents="none">
          <Ionicons name="cloud-upload-outline" size={18} color={colors.brand[600]} />
          <Text style={styles.dropText}>{dropText}</Text>
        </View>
      )}
      {items.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="always">
          {items.map((it) => (
            <Tile key={it.key} it={it} styles={styles} colors={colors} kept={!!onReplace} onOpen={() => open(it)} onRemove={() => att.remove(it.key)} onRetry={() => att.retry(it.key)} />
          ))}
        </ScrollView>
      )}
      {failed.length > 0 && (
        <Text style={styles.failNote} numberOfLines={2}>
          {failNote ? failNote(failed.length, failed[0].error || 'Upload failed')
            : `${failed[0].error || 'Upload failed'}. The task was added; tap Retry to attach ${failed.length === 1 ? 'the file' : 'the files'} to it again.`}
        </Text>
      )}
      <Modal open={!!preview} onClose={() => setPreviewKey(null)} title={preview?.file.name || 'Photo'} width={720}>
        {!!preview?.url && preview.image && <Image source={{ uri: preview.url }} style={styles.previewImage} resizeMode="contain" accessibilityLabel={preview.file.name} />}
        {!!preview?.url && !preview.image && Platform.OS === 'web' && (
          <iframe src={preview.url} title={preview.file.name} style={{ width: '100%', height: '70vh', border: 0, borderRadius: 8, background: colors.gray[100] }} />
        )}
        {!!preview && (
          <View style={styles.previewFoot}>
            <Text style={[styles.previewMeta, { flex: 1 }]}>{preview.image ? 'Photo' : 'PDF'} · {fileSize(preview.file.size)}</Text>
            {!preview.image && (
              <AnimatedPressable onPress={() => openInBrowser(preview)} scale={0.96} style={styles.previewBtn} accessibilityLabel={`Open ${preview.file.name} in a new tab`}>
                <Ionicons name="open-outline" size={14} color={colors.gray[800]} />
                <Text style={styles.previewBtnText}>Open in new tab</Text>
              </AnimatedPressable>
            )}
            {!!onReplace && (
              <AnimatedPressable onPress={() => onReplace(preview, setPreviewKey)} scale={0.96} style={styles.previewBtn} accessibilityLabel={`Replace ${preview.file.name}`}>
                <Ionicons name="swap-horizontal" size={14} color={colors.gray[800]} />
                <Text style={styles.previewBtnText}>Replace</Text>
              </AnimatedPressable>
            )}
            {!!onReplace && (
              <AnimatedPressable onPress={() => { att.remove(preview.key); setPreviewKey(null); }} scale={0.96} style={[styles.previewBtn, { backgroundColor: colors.red[50], borderColor: colors.red[100] }]} accessibilityLabel={`Remove ${preview.file.name}`}>
                <Ionicons name="trash-outline" size={14} color={colors.red[700]} />
                <Text style={[styles.previewBtnText, { color: colors.red[700] }]}>Remove</Text>
              </AnimatedPressable>
            )}
          </View>
        )}
      </Modal>
    </View>
  );
}

/** `kept`: an uploaded file stays in the strip (the rework form), marked with a small tick and still removable. */
function Tile({ it, styles, colors, kept, onOpen, onRemove, onRetry }) {
  const sending = it.status === 'uploading' || it.status === 'waiting';
  const failed = it.status === 'failed';
  const done = it.status === 'done' && !kept;
  const uploaded = it.status === 'done' && kept;
  const label = `${it.file.name}, ${fileSize(it.file.size)}${sending ? ', uploading' : failed ? ', upload failed' : done ? ', attached' : ''}`;
  return (
    <View style={[styles.tile, it.image ? styles.tileImage : styles.tileDoc, failed && { borderColor: colors.red[500] }]}>
      <AnimatedPressable onPress={onOpen} scale={0.97} accessibilityLabel={`Preview ${label}`} style={it.image ? styles.fill : styles.docBody}>
        {it.image ? (
          <Image source={{ uri: it.url }} style={styles.thumb} resizeMode="cover" />
        ) : (
          <>
            <Ionicons name="document-text" size={22} color={colors.red[500]} />
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.docName} numberOfLines={1}>{it.file.name}</Text>
              <Text style={styles.docSize}>PDF · {fileSize(it.file.size)}</Text>
            </View>
          </>
        )}
      </AnimatedPressable>
      {(sending || done || failed) && (
        <View style={[styles.cover, failed && styles.coverFailed]} pointerEvents={failed ? 'box-none' : 'none'}>
          {it.status === 'waiting' && <ActivityIndicator size="small" color={colors.brand[600]} />}
          {done && <Ionicons name="checkmark-circle" size={22} color={colors.green[600]} />}
          {failed && (
            <AnimatedPressable onPress={onRetry} scale={0.92} accessibilityLabel={`Retry ${it.file.name}`} style={styles.retry}>
              <Ionicons name="refresh" size={14} color="#fff" />
              <Text style={styles.retryText}>Retry</Text>
            </AnimatedPressable>
          )}
        </View>
      )}
      {uploaded && (
        <View style={styles.tick} pointerEvents="none"><Ionicons name="checkmark" size={11} color="#fff" /></View>
      )}
      {it.status === 'uploading' && (
        <View style={styles.bar} pointerEvents="none"><View style={[styles.barFill, { width: `${Math.max(6, Math.round(it.progress * 100))}%` }]} /></View>
      )}
      {!done && (
        <AnimatedPressable onPress={onRemove} scale={0.9} accessibilityLabel={`Remove ${it.file.name}`} style={styles.remove}>
          <Ionicons name="close" size={12} color="#fff" />
        </AnimatedPressable>
      )}
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  wrap: { paddingTop: spacing.xs },
  row: { gap: spacing.sm, paddingTop: 8, paddingBottom: 4, paddingRight: 8 },
  tile: {
    height: 56, borderRadius: radius.md, overflow: 'visible', position: 'relative',
    backgroundColor: colors.gray[100], borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200],
  },
  tileImage: { width: 56 },
  tileDoc: { width: 168 },
  fill: { width: '100%', height: '100%' },
  thumb: { width: '100%', height: '100%', borderRadius: radius.md },
  docBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 },
  docName: { fontSize: fontSize.xs, fontWeight: '700', color: colors.gray[800] },
  docSize: { fontSize: 10, color: colors.gray[500], marginTop: 1 },
  cover: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.55)',
  },
  coverFailed: { backgroundColor: 'rgba(0,0,0,0.35)' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, height: 24, borderRadius: 12, backgroundColor: colors.red[600] },
  retryText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  bar: { position: 'absolute', left: 6, right: 6, bottom: 5, height: 4, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.12)', overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: colors.brand[600] },
  remove: {
    position: 'absolute', top: -7, right: -7, width: 20, height: 20, borderRadius: 10,
    backgroundColor: colors.gray[700], alignItems: 'center', justifyContent: 'center',
  },
  failNote: { fontSize: fontSize.xs, color: colors.red[600], paddingTop: 2 },
  tick: {
    position: 'absolute', left: 4, bottom: 4, width: 16, height: 16, borderRadius: 8,
    backgroundColor: colors.green[600], alignItems: 'center', justifyContent: 'center',
  },
  dropZone: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 56, marginTop: 8,
    borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.brand[500], backgroundColor: colors.brand[50],
  },
  dropText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.brand[700] },
  previewImage: { width: '100%', height: 460, maxHeight: '70vh', borderRadius: radius.md, backgroundColor: colors.gray[100] },
  previewMeta: { fontSize: fontSize.xs, color: colors.gray[500], paddingTop: spacing.sm },
  previewFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm },
  previewBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 12, borderRadius: radius.full,
    backgroundColor: colors.gray[100], borderWidth: 1, borderColor: colors.gray[200],
  },
  previewBtnText: { fontSize: 12.5, fontWeight: '700', color: colors.gray[800] },
});
