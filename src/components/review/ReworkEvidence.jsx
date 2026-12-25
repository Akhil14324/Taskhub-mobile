import { useCallback, useEffect, useState } from 'react';
import { View, Text, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';
import useIsDesktop from '../../hooks/useBreakpoint';
import { useQuickAttachments, QuickAttachmentStrip } from '../todos/QuickAttachments';
import { pickFiles, filesFrom, dragHasFiles } from '../../utils/attachFiles';

/**
 * Photos, screenshots and PDFs a reviewer attaches when asking for rework (or pushing a task to tomorrow), so the
 * person doing the work sees what is wrong. Each file uploads at once to POST /reviews/:id/files (the task's own
 * file storage, kept as a draft of this round) with a progress bar and Retry; the decision then names the uploaded
 * ids, and only then does anyone see them. Removing or replacing a file deletes its draft.
 */
export function useReworkEvidence(active) {
  const discard = useCallback((it) => {
    api.delete(`/reviews/${it.todoId}/files/${it.attachmentId}`, { __skipOops: true }).catch(() => {});
  }, []);
  return useQuickAttachments({ visible: active, endpoint: (reviewId) => `/reviews/${reviewId}/files`, keepDone: true, onDiscard: discard });
}

/**
 * Photos, screenshots and PDFs the employee sends with finished work (Submit for review). Each file uploads at once
 * to the task's ordinary attachment route as a review draft (`?for=review`: photos and PDFs only, hidden until sent);
 * POST /reviews names the ids and makes them visible. Removing, replacing or cancelling deletes the draft.
 */
export function useWorkEvidence(active) {
  const discard = useCallback((it) => {
    api.delete(`/collab/attachments/${it.attachmentId}`, { __skipOops: true }).catch(() => {});
  }, []);
  return useQuickAttachments({ visible: active, endpoint: (todoId) => `/collab/todos/${todoId}/attachments?for=review`, keepDone: true, onDiscard: discard });
}

export const UPLOAD_PROBLEM = 'Some files could not be uploaded. Tap Retry or remove them, then send again.';

/**
 * Make sure every file is on the server before the decision is sent. Resolves with the attachment ids, or with an
 * `error` to show (the decision must not go without the files the reviewer chose).
 */
export async function evidenceIds(att, targetId) {
  if (att.items.some((it) => it.status === 'uploading' || it.status === 'waiting')) {
    return { error: 'Wait for the files to finish uploading.' };
  }
  const left = att.keysOf((it) => it.status === 'ready' || it.status === 'failed');
  if (left.length && !(await att.uploadAll(left, targetId))) {
    return { error: UPLOAD_PROBLEM };
  }
  return { ids: att.doneIds() };
}

/**
 * The attach line under the comment, the drop zone and the strip of files. `targetId` is where files upload (the
 * review for rework evidence, the task for work evidence); `purpose` words the drop hint.
 */
export default function ReworkEvidence({ att, targetId, active, disabled, purpose = 'the rework request' }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const [dragging, setDragging] = useState(false);
  const { add, uploadAll, keysOf, replace } = att;

  const addFiles = useCallback((files) => {
    if (!files?.length || !targetId) return;
    if (add(files)) uploadAll(keysOf((it) => it.status === 'ready'), targetId);
  }, [add, uploadAll, keysOf, targetId]);

  // Paste a screenshot (Ctrl+V / Cmd+V) or drop photos and PDFs anywhere while the form is open. A paste that
  // carries text stays a text paste (it goes into the comment).
  useEffect(() => {
    if (Platform.OS !== 'web' || !active || disabled || typeof document === 'undefined') return undefined;
    const onPaste = (e) => {
      const files = filesFrom(e.clipboardData);
      if (!files.length || (e.clipboardData?.getData('text/plain') || '').trim()) return;
      e.preventDefault();
      e.stopPropagation();
      addFiles(files);
    };
    let depth = 0;
    const onEnter = (e) => { if (!dragHasFiles(e)) return; depth += 1; setDragging(true); };
    const onOver = (e) => { if (!dragHasFiles(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; };
    const onLeave = (e) => { if (!dragHasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const onDrop = (e) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      setDragging(false);
      addFiles(filesFrom(e.dataTransfer));
    };
    const events = [['paste', onPaste], ['dragenter', onEnter], ['dragover', onOver], ['dragleave', onLeave], ['drop', onDrop]];
    events.forEach(([n, f]) => document.addEventListener(n, f, true));
    return () => { events.forEach(([n, f]) => document.removeEventListener(n, f, true)); setDragging(false); };
  }, [active, disabled, addFiles]);

  // Straight from the tap: iOS opens a picker only from one. Phones offer the gallery, the camera and files.
  const pick = () => { pickFiles().then(addFiles); };
  const swap = (item, show) => {
    pickFiles({ multiple: false }).then(([file]) => {
      if (!file) return;
      const key = replace(item.key, file);
      if (key) { show(key); uploadAll([key], targetId); }
    });
  };

  const count = att.items.length;
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
        <AnimatedPressable
          onPress={pick}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Attach photos or PDFs"
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: spacing.md, borderRadius: radius.full,
            backgroundColor: colors.gray[100], borderWidth: 1, borderColor: colors.gray[200], opacity: disabled ? 0.5 : 1,
          }}
        >
          <Ionicons name="attach" size={16} color={colors.gray[800]} />
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.gray[800] }}>{count ? 'Attach more' : 'Attach photos or PDFs'}</Text>
        </AnimatedPressable>
        <Text style={{ flexShrink: 1, fontSize: 12, color: colors.gray[500] }}>
          {count ? `${count} of 10 · tap one to preview, replace or remove` : desktop ? 'Optional. Paste a screenshot or drop files here.' : 'Optional. From your gallery, camera or files.'}
        </Text>
      </View>
      <QuickAttachmentStrip
        att={att}
        dragging={dragging}
        onReplace={swap}
        dropText={`Drop photos or PDFs to attach them to ${purpose}`}
        failNote={(n, error) => `${error}. Tap Retry, or remove ${n === 1 ? 'the file' : 'the files'}, before sending.`}
      />
    </View>
  );
}
