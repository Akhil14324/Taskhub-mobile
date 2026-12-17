import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api/client';
import { playClip, stopSpeaking, BCP } from '../../utils/voiceEngine';

// The task walk-through of the voice assistant: after "what are my tasks", each task on the screen is explained aloud
// on its own (words from POST /voice/explain, in the person's language), its card highlighted with a progress bar
// that follows the real playback. Pause, resume, next, previous, repeat and stop work from the buttons, a tap on a
// card, or spoken commands (the server answers those with `nav`).

const GAP_MS = 1300; // a calm pause between two tasks
// Each task is read slower than ordinary answers, so it is easy to follow (also the server's voice: `slow`).
const TASK_PACE = 0.8;

export default function useTaskWalk({ rate = 1, onFinished } = {}) {
  const [walk, setWalk] = useState(null); // { id, lang, segments: [{ id, text }] }
  const [index, setIndex] = useState(-1);
  const [state, setState] = useState('idle'); // idle | loading | playing | paused | done
  const [progress, setProgress] = useState(0);

  const walkRef = useRef(null);
  const indexRef = useRef(-1);
  const stateRef = useRef('idle');
  const clipRef = useRef(null);
  const runRef = useRef(0);          // bumps on every new play: a finished clip of an older play does nothing
  const audioCache = useRef(new Map()); // `${lang}:${task}:${text}` -> Promise<url | null>
  const segmentsRef = useRef(null);  // Promise of the explanations being fetched
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;

  const setS = (s) => { stateRef.current = s; setState(s); };

  // The server's voice for one explanation (null: the device's voice reads it). Asked once, then kept.
  const audioFor = useCallback((seg, lang) => {
    const key = `${lang}:${seg.id}:${seg.text}`;
    if (!audioCache.current.has(key)) {
      audioCache.current.set(key, api.post('/voice/speak', { text: seg.text, lang, slow: true }, { responseType: 'blob', __skipOops: true, timeout: 30000 })
        .then((res) => (res.status === 200 && res.data && res.data.size > 500 ? URL.createObjectURL(res.data) : null))
        .catch(() => null));
    }
    return audioCache.current.get(key);
  }, []);

  const stopClip = () => {
    const c = clipRef.current;
    clipRef.current = null;
    if (c) c.stop();
  };

  const playAt = useCallback(async (i) => {
    const w = walkRef.current;
    if (!w || i < 0 || i >= w.segments.length) return;
    const run = ++runRef.current;
    stopClip();
    stopSpeaking();
    indexRef.current = i;
    setIndex(i);
    setProgress(0);
    setS('playing');
    const seg = w.segments[i];
    const url = await audioFor(seg, w.lang);
    if (run !== runRef.current) return;
    // Load the next one while this one plays, so there is no wait between tasks.
    if (w.segments[i + 1]) audioFor(w.segments[i + 1], w.lang);
    const clip = playClip({ url, text: seg.text, bcp: BCP[w.lang] || 'en-IN', rate: rate * TASK_PACE, onProgress: (p) => { if (run === runRef.current) setProgress(p); } });
    clipRef.current = clip;
    if (stateRef.current === 'paused') clip.pause();
    const how = await clip.done;
    if (run !== runRef.current || how !== 'ended') return;
    clipRef.current = null;
    await new Promise((r) => setTimeout(r, GAP_MS));
    if (run !== runRef.current || stateRef.current !== 'playing') return;
    if (i + 1 < w.segments.length) playAt(i + 1);
    else {
      setS('done');
      finishedRef.current?.();
    }
  }, [audioFor, rate]);

  /** A new list came with the answer: start fetching its explanations at once (while the short answer is spoken). */
  const prepare = useCallback((info, sessionId, lang) => {
    runRef.current += 1;
    stopClip();
    walkRef.current = null;
    setWalk(null);
    setIndex(-1);
    indexRef.current = -1;
    setProgress(0);
    if (!info || !info.count || !sessionId) { setS('idle'); segmentsRef.current = null; return; }
    setS('loading');
    segmentsRef.current = api.post('/voice/explain', { session_id: sessionId, walk_id: info.id, lang }, { __skipOops: true, timeout: 60000 })
      .then((res) => {
        const segs = (res.data?.segments || []).filter((x) => x && x.text);
        const w = { id: info.id, lang: res.data?.lang || lang, segments: segs };
        if (segs[0]) audioFor(segs[0], w.lang); // the first voice is ready when the answer ends
        return w;
      })
      .catch(() => null);
  }, [audioFor]);

  /** After the short answer has been spoken: explain the tasks one by one. */
  const begin = useCallback(async () => {
    const pending = segmentsRef.current;
    if (!pending) return false;
    const run = runRef.current;
    const w = await pending;
    if (run !== runRef.current) return false;
    if (!w || !w.segments.length) { setS('idle'); return false; }
    walkRef.current = w;
    setWalk(w);
    playAt(0);
    return true;
  }, [playAt]);

  const pause = useCallback(() => {
    if (stateRef.current !== 'playing') return;
    setS('paused');
    clipRef.current?.pause();
  }, []);

  const resume = useCallback(() => {
    if (stateRef.current !== 'paused') return;
    setS('playing');
    if (clipRef.current) clipRef.current.resume();
    else playAt(Math.max(0, indexRef.current)); // paused between two tasks: carry on with the current one
  }, [playAt]);

  const next = useCallback(() => {
    const w = walkRef.current;
    if (!w) return;
    if (indexRef.current + 1 < w.segments.length) playAt(indexRef.current + 1);
    else { runRef.current += 1; stopClip(); setS('done'); }
  }, [playAt]);

  const previous = useCallback(() => { if (walkRef.current) playAt(Math.max(0, indexRef.current - 1)); }, [playAt]);
  const repeat = useCallback(() => { if (walkRef.current) playAt(Math.max(0, indexRef.current)); }, [playAt]);

  /** A tap on a card: hear that task again. */
  const playTask = useCallback((taskId) => {
    const w = walkRef.current;
    const i = w ? w.segments.findIndex((x) => Number(x.id) === Number(taskId)) : -1;
    if (i >= 0) playAt(i);
    return i >= 0;
  }, [playAt]);

  const stop = useCallback(() => {
    runRef.current += 1;
    stopClip();
    if (walkRef.current) setS('done');
  }, []);

  /** Forget the list (a new answer with something else on the screen). */
  const clear = useCallback(() => {
    runRef.current += 1;
    stopClip();
    walkRef.current = null;
    segmentsRef.current = null;
    setWalk(null);
    setIndex(-1);
    indexRef.current = -1;
    setProgress(0);
    setS('idle');
  }, []);

  /** A spoken or typed playback command. */
  const command = useCallback((nav) => {
    ({ next, previous, repeat, pause, resume, stop })[nav]?.();
  }, [next, previous, repeat, pause, resume, stop]);

  useEffect(() => () => {
    runRef.current += 1;
    stopClip();
    for (const p of audioCache.current.values()) p.then((u) => u && URL.revokeObjectURL(u));
  }, []);

  const seg = walk && index >= 0 ? walk.segments[index] : null;
  return {
    walk, index, state, progress,
    active: state === 'playing' || state === 'paused' || state === 'loading',
    activeId: seg && (state === 'playing' || state === 'paused') ? seg.id : null,
    activeText: seg ? seg.text : null,
    canPrevious: index > 0,
    canNext: !!walk && index + 1 < walk.segments.length,
    prepare, begin, pause, resume, next, previous, repeat, playTask, stop, clear, command,
    /** The explanation of a task, when it has one (for the card). */
    textFor: (taskId) => (walk ? walk.segments.find((x) => Number(x.id) === Number(taskId))?.text || null : null),
    hasTask: (taskId) => !!walk && walk.segments.some((x) => Number(x.id) === Number(taskId)),
    pauseIfPlaying: () => { const was = stateRef.current === 'playing'; if (was) pause(); return was; },
    isOn: () => ['playing', 'paused', 'loading'].includes(stateRef.current),
  };
}
