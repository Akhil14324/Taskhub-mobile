import { useCallback, useEffect, useRef, useState } from 'react';
import { pictureHash, pictureProblem, preparePicture } from '../utils/chatPicture';

const MAX_PICTURES = 10;
let nextKey = 0;

/**
 * The pictures waiting above the message box of one chat. Each one is previewed at once from the pasted
 * bytes and uploaded only on Send. A picture leaves the tray when its message is sent; one that fails stays,
 * remembering its upload if that part worked, so trying again never uploads it twice.
 */
export default function useChatPictures({ conversationId, uploadFile, sendMessage, onRefused }) {
  const [pictures, setPictures] = useState([]); // [{ key, url, file, hash, status, progress, uploaded }]
  const list = useRef([]);

  // The ref is the truth (two pastes can land before a render); state only mirrors it.
  const set = useCallback((next) => { list.current = next; setPictures(next); }, []);
  const patch = useCallback((key, change) => set(list.current.map((p) => (p.key === key ? { ...p, ...change } : p))), [set]);

  const remove = useCallback((key) => {
    const gone = list.current.find((p) => p.key === key);
    if (!gone) return;
    URL.revokeObjectURL(gone.url);
    set(list.current.filter((p) => p.key !== key));
  }, [set]);

  /** True when the files held pictures (taken or refused), so the browser should not paste them itself. */
  const add = useCallback((files) => {
    const found = files.filter((f) => f && /^image\//.test(f.type));
    if (!found.length) return false;
    let refused = null;
    for (const file of found) {
      const problem = pictureProblem(file) || (list.current.length >= MAX_PICTURES ? `Up to ${MAX_PICTURES} pictures at a time.` : null);
      if (problem) { refused = problem; continue; }
      const key = `p${++nextKey}`;
      set([...list.current, { key, file, url: URL.createObjectURL(file), hash: null, status: 'ready', progress: 0, uploaded: null }]);
      pictureHash(file).then((hash) => {
        if (!hash) return;
        if (list.current.some((p) => p.key !== key && p.hash === hash)) remove(key);
        else patch(key, { hash });
      }).catch(() => {});
    }
    if (refused) onRefused(refused);
    return true;
  }, [set, patch, remove, onRefused]);

  const clear = useCallback(() => {
    list.current.forEach((p) => URL.revokeObjectURL(p.url));
    set([]);
  }, [set]);

  // Pictures belong to the chat they were pasted into.
  useEffect(() => clear, [conversationId, clear]);

  /**
   * Sends the waiting pictures in order, the caption and the reply going with the first. Resolves with null
   * when all went, otherwise with { error, sent } where `sent` says how many messages did go.
   */
  const send = useCallback(async (caption, replyId) => {
    const batch = list.current.filter((p) => p.status !== 'sending');
    if (!batch.length) return null;
    const keys = new Set(batch.map((p) => p.key));
    set(list.current.map((p) => (keys.has(p.key) ? { ...p, status: 'sending', progress: 0 } : p)));
    let sent = 0;
    let current = null;
    try {
      for (const picture of batch) {
        current = picture.key;
        let { uploaded } = picture;
        if (!uploaded) {
          const { blob, name } = await preparePicture(picture.file);
          uploaded = await uploadFile(blob, blob.type, name, (progress) => patch(picture.key, { progress }));
          patch(picture.key, { uploaded });
        }
        await sendMessage(conversationId, sent === 0 && caption ? caption : null, uploaded.url, uploaded.type, sent === 0 ? replyId : null);
        sent += 1;
        remove(picture.key);
      }
      return null;
    } catch (error) {
      set(list.current.map((p) => (keys.has(p.key) ? { ...p, status: p.key === current ? 'failed' : 'ready' } : p)));
      return { error, sent };
    }
  }, [conversationId, uploadFile, sendMessage, set, patch, remove]);

  return { pictures, add, remove, send };
}
