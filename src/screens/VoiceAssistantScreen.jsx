import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Platform, TextInput } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../context/ThemeContext';
import { spacing, radius, fontSize } from '../theme/theme';
import { glass } from '../theme/glass';
import AnimatedPressable from '../components/AnimatedPressable';
import BackTitle from '../components/BackTitle';
import api from '../api/client';
import { useChat } from '../context/ChatContext';
import { useAuth } from '../context/AuthContext';
import { openTab } from '../navigation/navigationRef';
import VoiceTaskCards from '../components/voice/VoiceTaskCards';
import Sources from '../components/documents/Sources';
import useTaskWalk from '../components/voice/useTaskWalk';
import { useWorkEvidence, evidenceIds } from '../components/review/ReworkEvidence';
import { QuickAttachmentStrip } from '../components/todos/QuickAttachments';
import { pickFiles } from '../utils/attachFiles';
import {
  voiceSupported, askMicrophone, listenOnce, speak, stopSpeaking, tone, word, deviceLang, BCP, deviceCanSpeak,
} from '../utils/voiceEngine';

// Voice Assistant: run the day's work by talking, in any supported language (backend routes/voice.js).
// Built for people who do not read English: one big button, everything is said aloud, words on screen are optional.
// The microphone is open only while the button is red, after a tap (or, with "Keep talking" on, right after the
// assistant asks something); never in the background.

// The way out of the voice page for people who open the app on it.
const LEAVE = { en: ['My tasks', 'Chat'], te: ['నా పనులు', 'చాట్'], hi: ['मेरे काम', 'चैट'] };

const uuid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

export default function VoiceAssistantScreen() {
  const colors = useColors();
  const voiceHome = !!useAuth().user?.voice_home;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  const [phase, setPhase] = useState('loading'); // loading | off | unsupported | consent | idle | listening | thinking | speaking
  const phaseRef = useRef('loading');
  phaseRef.current = phase;
  const [status, setStatus] = useState(null);
  const [lang, setLang] = useState(() => store.get('voice.lang', deviceLang()));
  const [chosenLang, setChosenLang] = useState(null); // saved on the server; null = automatic
  const [level, setLevel] = useState(0);
  const [pending, setPending] = useState(null);
  const [reply, setReply] = useState(null); // { text, lang, audio }
  const [sources, setSources] = useState([]); // the Drive files the last answer used
  const [log, setLog] = useState([]); // { who: 'you' | 'assistant', text }
  const [showWords, setShowWords] = useState(() => store.get('voice.words', true));
  const [keepTalking, setKeepTalking] = useState(() => store.get('voice.keep_on', false)); // off: after each answer, wait for the next tap
  const [picker, setPicker] = useState(false);
  const [problem, setProblem] = useState(null);
  const [show, setShow] = useState(null); // the tasks read out or changed, as cards
  const showRef = useRef(null);
  showRef.current = show;
  // Typing instead of speaking: for a blocked or missing microphone, or a noisy place. Opens by itself when the mic is refused.
  // The typing box is open unless the person closed it with the keyboard button (kept on the device).
  const [typing, setTyping] = useState(() => store.get('voice.typebox', true));
  const [typed, setTyped] = useState('');
  const [micBlocked, setMicBlocked] = useState(false);

  // Work that goes to a reviewer: photos and PDFs added here go with the yes (the app's own review evidence upload).
  const files = pending?.files || null;
  const att = useWorkEvidence(!!files);
  const attRef = useRef(att);
  attRef.current = att;
  const pendingRef = useRef(null);
  pendingRef.current = pending;

  const sessionRef = useRef(store.get('voice.session', null));
  const listenRef = useRef(null);
  const aliveRef = useRef(true);
  const keepRef = useRef(keepTalking);
  const missesRef = useRef(0);
  const busyRef = useRef(false);
  keepRef.current = keepTalking;
  const rate = status?.profile?.speech_rate || 1;

  // Tasks explained one by one, with their card highlighted (see useTaskWalk). When it ends, "Keep talking" listens.
  const walk = useTaskWalk({
    rate,
    // Only once the microphone has worked here: the browser's question about it must come from the person's own tap.
    onFinished: () => { if (aliveRef.current && keepRef.current && micOkRef.current && !typingRef.current) startListeningRef.current(); },
  });
  const micOkRef = useRef(false);
  const typingRef = useRef(false);
  typingRef.current = micBlocked; // no microphone here: the person types, so never open it by itself
  const walkRef = useRef(walk);
  walkRef.current = walk;
  const resumeWalkRef = useRef(false); // the walk was playing when the person started to speak or type

  // The top three on the screen stays current: when any task changes (finished, added or changed here, in To-Do,
  // My Work, Review or on another device), the server works it out again and a finished task is replaced at once.
  // Nothing is read aloud. While a task is being read, or a question or a yes/no is open, it waits for that to end.
  const { subscribe } = useChat();
  const staleRef = useRef(false);
  const refreshTimer = useRef(null);
  const refreshActive = useCallback(async () => {
    if (!showRef.current?.active) return;
    if (busyRef.current || pendingRef.current || walkRef.current.isOn() || listenRef.current) { staleRef.current = true; return; }
    staleRef.current = false;
    try {
      const q = sessionRef.current ? `?session_id=${encodeURIComponent(sessionRef.current)}` : '';
      const { data } = await api.get(`/voice/active${q}`, { __skipOops: true });
      if (aliveRef.current && data?.show && showRef.current?.active && !busyRef.current) setShow(data.show);
    } catch { /* the cards stay as they are */ }
  }, []);
  const active = !!show?.active;
  useEffect(() => {
    if (!active) return undefined;
    const later = () => { clearTimeout(refreshTimer.current); refreshTimer.current = setTimeout(refreshActive, 700); };
    const off = subscribe('todo:changed', later);
    return () => { off?.(); clearTimeout(refreshTimer.current); };
  }, [active, subscribe, refreshActive]);
  // A change that came while a task was being read: show the new three once the reading has ended.
  useEffect(() => {
    if (staleRef.current && !walk.active && phase === 'idle' && !pending) refreshActive();
  }, [walk.active, phase, pending, refreshActive]);

  const say = useCallback(async (text, sayLang, audio) => {
    if (!aliveRef.current) return;
    setPhase('speaking');
    await speak({ audio, text, bcp: BCP[sayLang] || 'en-IN', rate });
    if (aliveRef.current) setPhase((p) => (p === 'speaking' ? 'idle' : p));
  }, [rate]);

  // The server's voice for an answer, asked for after the answer is on the screen (null: the device's voice reads it).
  const voiceFor = useCallback(async (text, sayLang) => {
    if (!text) return null;
    try {
      const res = await api.post('/voice/speak', { text, lang: sayLang }, { responseType: 'blob', __skipOops: true, timeout: 30000 });
      if (res.status !== 200 || !res.data || res.data.size < 500) return null;
      const base64 = await new Promise((ok, bad) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(',')[1] || '');
        r.onerror = bad;
        r.readAsDataURL(res.data);
      });
      return base64 ? { mime: res.data.type || 'audio/mpeg', base64 } : null;
    } catch (_) {
      return null;
    }
  }, []);

  // ---- one exchange with the server -------------------------------------------------------------------------
  const startListeningRef = useRef(() => {});
  const turn = useCallback(async ({ blob, mime, event, attachmentIds, text }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setPhase('thinking');
    setProblem(null);
    const turnId = uuid();
    const build = () => {
      const form = new FormData();
      if (blob) form.append('audio', blob, `speech.${(mime || '').includes('mp4') ? 'mp4' : (mime || '').includes('ogg') ? 'ogg' : 'webm'}`);
      if (sessionRef.current) form.append('session_id', sessionRef.current);
      form.append('turn_id', turnId);
      if (text) form.append('text', text);
      if (event) form.append('event', event);
      form.append('lang_hint', lang);
      if (attachmentIds?.length) form.append('attachment_ids', JSON.stringify(attachmentIds));
      // The answer and its tasks come back without waiting for the voice; the voice is fetched while they show.
      form.append('speak', 'false');
      // While tasks are being explained, short words like "next" or "repeat" steer the explanation.
      if (walkRef.current.isOn()) form.append('walk', '1');
      const onScreen = walkRef.current.activeId ?? (showRef.current?.items?.length === 1 ? showRef.current.items[0].id : null);
      if (onScreen) form.append('active_task', String(onScreen));
      return form;
    };
    let data = null;
    for (let attempt = 0; attempt < 2 && !data; attempt += 1) {
      try {
        // The same turn id on the retry: the server answers a repeat once, so nothing is done twice.
        const res = await api.post('/voice/turn', build(), { timeout: 60000, __skipOops: true, __allowRepeat: true, headers: { 'Content-Type': 'multipart/form-data' } });
        data = res.data;
      } catch (err) {
        const body = err?.response?.data;
        if (body?.code === 'off') { busyRef.current = false; setPhase('off'); return; }
        if (body?.reply?.text) { data = body; break; }
        if (attempt === 0 && !err?.response) { await new Promise((r) => setTimeout(r, 1500)); continue; }
        busyRef.current = false;
        tone('error');
        setProblem(word(lang, 'offline'));
        await say(word(lang, 'offline'), lang);
        return;
      }
    }
    busyRef.current = false;
    if (!aliveRef.current || !data) return;
    if (data.session_id) { sessionRef.current = data.session_id; store.set('voice.session', data.session_id); }
    // "Next", "back", "pause", "repeat", "stop" during the explanations: steer them, nothing else.
    if (data.nav) {
      setPhase('idle');
      resumeWalkRef.current = false;
      if (data.heard) setLog((l) => [...l, { who: 'you', text: data.heard }].slice(-40));
      walkRef.current.command(data.nav);
      return;
    }
    resumeWalkRef.current = false;
    walkRef.current.prepare(data.walk || null, data.session_id || sessionRef.current, data.reply?.lang || lang);
    const replyLang = data.reply?.lang || lang;
    if (replyLang !== lang) { setLang(replyLang); store.set('voice.lang', replyLang); }
    // The change the files were for is over: sent files stay with the review; files of a dropped change are deleted.
    const prev = pendingRef.current;
    if (prev?.files && (!data.pending || data.pending.id !== prev.id)) {
      attRef.current.clear({ discard: !(data.result?.ok && data.result.status === 'done') });
    }
    setPending(data.pending || null);
    if (data.show) setShow(data.show);
    setReply({ ...data.reply, audio: data.audio || null });
    setSources(data.sources || []);
    setLog((l) => [
      ...l,
      ...(data.heard ? [{ who: 'you', text: data.heard }] : []),
      ...(data.reply?.text ? [{ who: 'assistant', text: data.reply.text, ok: data.result?.ok }] : []),
    ].slice(-40));
    missesRef.current = data.not_heard ? missesRef.current + 1 : 0;
    const voice = data.audio || (aliveRef.current ? await voiceFor(data.reply?.text, replyLang) : null);
    if (!aliveRef.current || busyRef.current || listenRef.current) return; // a newer question was started meanwhile
    await say(data.reply?.text, replyLang, voice);
    // A task just finished (done, or sent for review): once that is said, clear it off the screen.
    const finished = data.result?.ok && data.show?.kind === 'changed' && data.show.items?.length
      && data.show.items.every((t) => t.status === 'done' || t.status === 'in_review');
    if (finished && aliveRef.current && showRef.current === data.show) { setShow(null); walkRef.current.clear(); }
    // A list came with the answer: now explain its tasks one by one (listening again comes after the last one).
    if (data.walk && aliveRef.current && await walkRef.current.begin()) return;
    // Keep talking: listen again right away, unless nothing was heard twice in a row. Never after the greeting: the
    // microphone first opens from the person's own tap, so the browser's permission question comes when they expect it.
    // A typed turn is answered in writing and voice, then waits for more typing: the microphone stays closed.
    if (event !== 'open' && !text && aliveRef.current && keepRef.current && missesRef.current < 2) startListeningRef.current();
  }, [lang, say, voiceFor]);

  const startListening = useCallback(async () => {
    if (!aliveRef.current || busyRef.current || listenRef.current) return;
    // Speaking over the explanations pauses them; they carry on if nothing (or only noise) was said.
    if (walkRef.current.pauseIfPlaying()) resumeWalkRef.current = true;
    const wasTalking = phaseRef.current === 'speaking' || walkRef.current.isOn();
    stopSpeaking();
    setProblem(null);
    // The assistant's own voice must not be heard as the person's words: let its last sound die away first.
    if (wasTalking) await new Promise((r) => setTimeout(r, 250));
    if (!aliveRef.current) return;
    tone('listen');
    setPhase('listening');
    const l = listenOnce({ onLevel: setLevel });
    listenRef.current = l;
    try {
      const out = await l.done;
      listenRef.current = null;
      micOkRef.current = true;
      if (!aliveRef.current) return;
      tone('stop');
      if (out.reason === 'cancelled') { setPhase('idle'); return; }
      if (!out.blob) {
        // Nothing was said: stop quietly (no recording keeps running in the background).
        missesRef.current += 1;
        setPhase('idle');
        if (resumeWalkRef.current) { resumeWalkRef.current = false; walkRef.current.resume(); }
        return;
      }
      // A spoken yes takes the photos already uploaded for the work going to review.
      const ids = pendingRef.current?.files ? attRef.current.doneIds() : [];
      await turn({ blob: out.blob, mime: out.mime, attachmentIds: ids });
    } catch (err) {
      listenRef.current = null;
      tone('error');
      // Say what is actually wrong with the microphone (never "cannot reach TaskHub" for a microphone problem).
      const code = err?.code;
      const denied = code === 'denied';
      if (denied || code === 'no_mic') { setMicBlocked(true); setTyping(true); }
      const text = word(lang, denied ? 'type_note' : code === 'no_mic' ? 'no_mic' : code === 'busy' ? 'mic_busy' : code === 'mic' ? 'mic_busy' : 'offline');
      setProblem(text);
      await say(text, lang);
      setPhase('idle');
    }
  }, [lang, say, turn]);
  startListeningRef.current = startListening;

  // ---- start ------------------------------------------------------------------------------------------------
  useEffect(() => {
    aliveRef.current = true;
    (async () => {
      if (Platform.OS !== 'web' || !voiceSupported()) { setPhase('unsupported'); return; }
      try {
        const { data } = await api.get('/voice/status', { __skipOops: true });
        setStatus(data);
        setChosenLang(data.profile?.lang || null);
        if (data.profile?.lang) setLang(data.profile.lang);
        if (!data.enabled) { setPhase('off'); return; }
        if (!data.profile?.consent) { setPhase('consent'); return; }
        // Nothing is said, heard or shown until the person taps the microphone (or types).
        setPhase('idle');
      } catch {
        setPhase('idle');
        setProblem(word(lang, 'offline'));
      }
    })();
    return () => {
      aliveRef.current = false;
      listenRef.current?.cancel();
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allow = useCallback(async () => {
    try {
      stopSpeaking();
      await askMicrophone();
      await api.put('/voice/profile', { consent: true }, { __skipOops: true });
      setPhase('idle');
    } catch {
      // No microphone (blocked, or none on this device): carry on by typing. Nothing is recorded.
      tone('error');
      setMicBlocked(true);
      setTyping(true);
      setProblem(word(lang, 'type_note'));
      setPhase('idle');
    }
  }, [lang]);

  const sendTyped = useCallback(() => {
    const text = typed.trim();
    if (!text || busyRef.current) return;
    listenRef.current?.cancel();
    listenRef.current = null;
    if (walkRef.current.pauseIfPlaying()) resumeWalkRef.current = true;
    stopSpeaking();
    setTyped('');
    // Typed "yes" takes the uploaded photos with it, like a spoken one.
    const ids = pendingRef.current?.files ? attRef.current.doneIds() : [];
    turn({ text: text.slice(0, 1000), attachmentIds: ids });
  }, [typed, turn]);

  const toggleTyping = () => { const v = !typing; setTyping(v); store.set('voice.typebox', v); };

  // ---- controls -----------------------------------------------------------------------------------------------
  const onMic = useCallback(() => {
    if (phase === 'listening') { listenRef.current?.stop(); return; }
    if (phase === 'thinking') return;
    missesRef.current = 0;
    startListening(); // also interrupts the assistant while it speaks
  }, [phase, startListening]);

  const onStop = useCallback(() => {
    listenRef.current?.cancel();
    listenRef.current = null;
    walkRef.current.stop();
    stopSpeaking();
    setPhase((p) => (p === 'thinking' ? p : 'idle'));
  }, []);

  const onRepeat = useCallback(() => {
    if (walkRef.current.walk) { listenRef.current?.cancel(); walkRef.current.repeat(); return; }
    if (!reply?.text) return;
    listenRef.current?.cancel();
    say(reply.text, reply.lang || lang, reply.audio);
  }, [reply, lang, say]);

  const answer = useCallback(async (yes) => {
    listenRef.current?.cancel();
    listenRef.current = null;
    stopSpeaking();
    let attachmentIds;
    if (yes && pending?.files && att.items.length) {
      // Every chosen file must be on the server before the work goes to the reviewer.
      const out = await evidenceIds(att, pending.files.todo_id);
      if (out.error) {
        const text = word(lang, att.busy ? 'files_wait' : 'files_failed');
        setProblem(text);
        say(text, lang);
        return;
      }
      attachmentIds = out.ids;
    }
    turn({ event: yes ? 'confirm' : 'cancel', attachmentIds });
  }, [turn, pending, att, lang, say]);

  const addFiles = useCallback(() => {
    if (!files) return;
    pickFiles().then((list) => {
      if (list?.length && att.add(list)) att.uploadAll(att.keysOf((it) => it.status === 'ready'), files.todo_id);
    });
  }, [files, att]);

  const toggleKeep = () => { const v = !keepTalking; setKeepTalking(v); store.set('voice.keep_on', v); };
  const toggleWords = () => { const v = !showWords; setShowWords(v); store.set('voice.words', v); };
  const chooseLang = async (code) => {
    setPicker(false);
    try {
      await api.put('/voice/profile', { lang: code || 'auto' }, { __skipOops: true });
      setChosenLang(code);
      if (code) { setLang(code); store.set('voice.lang', code); }
    } catch { /* stays as it was */ }
  };

  // ---- drawing ------------------------------------------------------------------------------------------------
  const label = {
    listening: word(lang, 'listening'), thinking: word(lang, 'thinking'), speaking: word(lang, 'speaking'),
  }[phase] || word(lang, 'tap');
  const micColor = phase === 'listening' ? colors.red[500] : colors.brand[600];
  const micIcon = phase === 'listening' ? 'stop' : phase === 'speaking' ? 'mic' : 'mic';
  const ring = phase === 'listening' ? 1 + level * 0.35 : 1;
  const noDeviceVoice = status && status.speak === 'browser' && !deviceCanSpeak(BCP[lang] || 'en-IN') && lang !== 'en';

  const leaveRow = voiceHome && (
    <View style={styles.leaveRow}>
      {[['BoardsTab', 'checkbox-outline'], ['ChatList', 'chatbubbles-outline']].map(([tab, icon], i) => (
        <AnimatedPressable key={tab} onPress={() => openTab(tab)} style={[styles.leave, glass('button')]} accessibilityRole="button" accessibilityLabel={(LEAVE[lang] || LEAVE.en)[i]}>
          <Ionicons name={icon} size={22} color={colors.gray[800]} />
          <Text style={styles.controlText}>{(LEAVE[lang] || LEAVE.en)[i]}</Text>
        </AnimatedPressable>
      ))}
    </View>
  );

  if (phase === 'unsupported' || phase === 'off') {
    return (
      <View style={[styles.page, { paddingTop: insets.top + spacing.md }]}>
        <BackTitle title="Voice assistant" style={styles.title} />
        <View style={styles.center}>
          <Ionicons name="mic-off-outline" size={64} color={colors.gray[400]} />
          <Text style={styles.offText}>
            {phase === 'off'
              ? 'The voice assistant is not switched on yet. Ask the owner to add the AI and speech keys on the server.'
              : 'This browser cannot record your voice. Open TaskHub in Chrome, Edge or Safari.'}
          </Text>
        </View>
        {leaveRow}
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.md }]}>
      <View style={styles.header}>
        <BackTitle title="Voice assistant" style={styles.title} />
        <View style={styles.headerTools}>
          <AnimatedPressable onPress={() => setPicker((v) => !v)} style={[styles.chip, glass('button')]} accessibilityLabel="Language">
            <Ionicons name="language-outline" size={20} color={colors.gray[700]} />
            <Text style={styles.chipText}>{chosenLang ? (status?.languages || []).find((l) => l.code === chosenLang)?.name || chosenLang : word(lang, 'auto')}</Text>
          </AnimatedPressable>
          <AnimatedPressable onPress={toggleTyping} style={[styles.chip, glass(typing ? 'tint' : 'button')]} accessibilityLabel={word(lang, 'type')}>
            <Ionicons name="keypad-outline" size={20} color={colors.gray[700]} />
          </AnimatedPressable>
          <AnimatedPressable onPress={toggleWords} style={[styles.chip, glass(showWords ? 'tint' : 'button')]} accessibilityLabel="Show the words">
            <Ionicons name="reader-outline" size={20} color={colors.gray[700]} />
          </AnimatedPressable>
        </View>
      </View>

      {picker && (
        <View style={[styles.picker, glass('menu')]}>
          <AnimatedPressable onPress={() => chooseLang(null)} style={[styles.langRow, !chosenLang && glass('tint')]}>
            <Ionicons name="sparkles-outline" size={18} color={colors.gray[700]} />
            <Text style={styles.langText}>{word(lang, 'auto')}</Text>
          </AnimatedPressable>
          {(status?.languages || []).map((l) => (
            <AnimatedPressable key={l.code} onPress={() => chooseLang(l.code)} style={[styles.langRow, chosenLang === l.code && glass('tint')]} accessibilityLabel={l.label}>
              <Text style={styles.langText}>{l.name}</Text>
              <Text style={styles.langSub}>{l.label}</Text>
            </AnimatedPressable>
          ))}
        </View>
      )}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.center, show && styles.centerTop]} keyboardShouldPersistTaps="handled">
        {phase === 'consent' ? (
          <View style={styles.consent}>
            <Ionicons name="shield-checkmark-outline" size={48} color={colors.brand[600]} />
            <Text style={styles.consentText}>{word(lang, 'consent')}</Text>
            <AnimatedPressable onPress={allow} {...glass('accent')} style={[styles.bigButton, { backgroundColor: colors.brand[600] }]} accessibilityLabel="Allow microphone">
              <Ionicons name="mic" size={26} color="#fff" />
              <Text style={styles.bigButtonText}>{word(lang, 'allow')}</Text>
            </AnimatedPressable>
          </View>
        ) : (
          <>
            <View style={[styles.micWrap, show && styles.micWrapSmall]}>
              {phase === 'listening' && <View style={[styles.pulse, show && styles.pulseSmall, { backgroundColor: micColor, transform: [{ scale: ring * 1.25 }], opacity: 0.18 + level * 0.25 }]} />}
              <AnimatedPressable
                onPress={onMic}
                style={[styles.mic, show && styles.micSmall, { backgroundColor: micColor }]}
                accessibilityRole="button"
                accessibilityLabel={phase === 'listening' ? 'Stop listening' : 'Speak'}
                haptic="medium"
              >
                {phase === 'thinking' ? <ActivityIndicator size="large" color="#fff" /> : <Ionicons name={micIcon} size={show ? 52 : 72} color="#fff" />}
              </AnimatedPressable>
            </View>
            <Text style={styles.phase} accessibilityLiveRegion="polite">{label}</Text>

            {pending && files && (
              <View style={styles.filesBox}>
                <AnimatedPressable onPress={addFiles} style={[styles.filesButton, files.suggested ? glass('accent') : styles.filesButtonPlain]} accessibilityRole="button" accessibilityLabel={word(lang, 'add_files')}>
                  <Ionicons name="camera-outline" size={26} color={files.suggested ? '#fff' : colors.gray[800]} />
                  <Text style={[styles.filesButtonText, files.suggested && { color: '#fff' }]}>{word(lang, att.items.length ? 'more_files' : 'add_files')}</Text>
                </AnimatedPressable>
                <Text style={styles.hint}>{word(lang, 'files_hint')}</Text>
                <QuickAttachmentStrip att={att} failNote={(n, error) => `${error}. ${word(lang, 'files_failed')}`} />
              </View>
            )}

            {pending && (
              <View style={styles.confirmRow}>
                <AnimatedPressable onPress={() => answer(true)} style={[styles.answer, { backgroundColor: colors.green[500] }]} accessibilityLabel="Yes">
                  <Ionicons name="checkmark" size={40} color="#fff" />
                  <Text style={styles.answerText}>{word(lang, 'yes')}</Text>
                </AnimatedPressable>
                <AnimatedPressable onPress={() => answer(false)} style={[styles.answer, { backgroundColor: colors.red[500] }]} accessibilityLabel="No">
                  <Ionicons name="close" size={40} color="#fff" />
                  <Text style={styles.answerText}>{word(lang, 'no')}</Text>
                </AnimatedPressable>
              </View>
            )}

            {showWords && reply?.text ? <Text style={styles.reply} accessibilityLiveRegion="polite">{reply.text}</Text> : null}
            {problem ? <Text style={styles.problem}>{problem}</Text> : null}
            {noDeviceVoice ? <Text style={styles.hint}>This device has no voice for this language, so answers are shown as words. Ask the owner to turn on server voice.</Text> : null}

            <Sources sources={sources} style={{ alignSelf: 'center', marginTop: spacing.sm }} />
            <VoiceTaskCards show={show} lang={lang} walk={walk} />

            {/* The conversation so far scrolls with the cards, so the cards always get the room. */}
            {showWords && log.length > 0 && (
              <View style={styles.log}>
                {log.map((m, i) => (
                  <View key={i} style={[styles.bubble, m.who === 'you' ? styles.mine : glass('inset')]}>
                    <Text style={[styles.bubbleText, m.who === 'you' && { color: '#fff' }]}>{m.text}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {phase !== 'consent' && typing && (
        <View style={styles.typeRow}>
          <TextInput
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={sendTyped}
            placeholder={word(lang, 'type_here')}
            placeholderTextColor={colors.gray[400]}
            style={styles.typeInput}
            returnKeyType="send"
            maxLength={1000}
            autoFocus={micBlocked}
            accessibilityLabel={word(lang, 'type_here')}
          />
          <AnimatedPressable onPress={sendTyped} disabled={!typed.trim() || phase === 'thinking'} style={[styles.sendButton, { backgroundColor: colors.brand[600] }, (!typed.trim() || phase === 'thinking') && { opacity: 0.45 }]} accessibilityLabel={word(lang, 'send')}>
            <Ionicons name="send" size={22} color="#fff" />
          </AnimatedPressable>
        </View>
      )}

      {phase !== 'consent' && (
        <View style={styles.controls}>
          <Control icon="refresh" text={word(lang, 'repeat')} onPress={onRepeat} styles={styles} colors={colors} disabled={!reply?.text} />
          <Control icon="stop-circle-outline" text={word(lang, 'stop')} onPress={onStop} styles={styles} colors={colors} />
          <Control icon={keepTalking ? 'infinite' : 'infinite-outline'} text={word(lang, 'keep')} onPress={toggleKeep} styles={styles} colors={colors} on={keepTalking} />
        </View>
      )}

      {leaveRow}
    </View>
  );
}

function Control({ icon, text, onPress, styles, colors, disabled, on }) {
  return (
    <AnimatedPressable onPress={onPress} disabled={disabled} style={[styles.control, glass(on ? 'tint' : 'button'), disabled && { opacity: 0.4 }]} accessibilityLabel={text}>
      <Ionicons name={icon} size={28} color={colors.gray[800]} />
      <Text style={styles.controlText} numberOfLines={2}>{text}</Text>
    </AnimatedPressable>
  );
}

const createStyles = (colors) => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page, paddingHorizontal: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  headerTools: { flexDirection: 'row', gap: spacing.sm },
  title: { fontSize: fontSize.xxl, fontWeight: '700', color: colors.gray[900] },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, height: 44, borderRadius: radius.full },
  chipText: { fontSize: fontSize.md, color: colors.gray[800], fontWeight: '600' },
  picker: { position: 'absolute', top: 70, right: spacing.lg, zIndex: 20, borderRadius: radius.xl, padding: spacing.sm, minWidth: 220, maxHeight: 420, overflow: 'auto' },
  langRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 12, paddingHorizontal: spacing.md, borderRadius: radius.lg },
  langText: { fontSize: fontSize.lg, color: colors.gray[900], fontWeight: '600' },
  langSub: { fontSize: fontSize.sm, color: colors.gray[500], marginLeft: 'auto' },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing.lg },
  centerTop: { justifyContent: 'flex-start', gap: spacing.md },
  micWrap: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center' },
  micWrapSmall: { width: 140, height: 140 },
  pulse: { position: 'absolute', width: 180, height: 180, borderRadius: 90 },
  pulseSmall: { width: 120, height: 120, borderRadius: 60 },
  mic: { width: 168, height: 168, borderRadius: 84, alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(0,0,0,0.18)' },
  micSmall: { width: 112, height: 112, borderRadius: 56 },
  filesBox: { alignItems: 'center', gap: spacing.sm, width: '100%', maxWidth: 520 },
  filesButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl, minHeight: 56, borderRadius: radius.full },
  filesButtonPlain: { backgroundColor: colors.gray[100], borderWidth: 1.5, borderColor: colors.gray[300] },
  filesButtonText: { fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[800] },
  phase: { fontSize: fontSize.xl, fontWeight: '700', color: colors.gray[800], textAlign: 'center' },
  confirmRow: { flexDirection: 'row', gap: spacing.lg },
  answer: { width: 132, height: 96, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', gap: 2 },
  answerText: { color: '#fff', fontSize: fontSize.xl, fontWeight: '800' },
  reply: { fontSize: fontSize.lg, lineHeight: 28, color: colors.gray[800], textAlign: 'center', maxWidth: 560 },
  problem: { fontSize: fontSize.md, color: colors.red[600], textAlign: 'center', maxWidth: 520 },
  hint: { fontSize: fontSize.sm, color: colors.gray[500], textAlign: 'center', maxWidth: 480 },
  leaveRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md },
  leave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, flex: 1, maxWidth: 200, minHeight: 52, borderRadius: radius.full },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md, paddingVertical: spacing.md },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm },
  typeInput: { flex: 1, minHeight: 52, borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.gray[300], backgroundColor: colors.page, paddingHorizontal: spacing.lg, fontSize: fontSize.lg, color: colors.gray[900] },
  sendButton: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  control: { width: 112, minHeight: 84, paddingVertical: 6, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', gap: 4 },
  controlText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[800], textAlign: 'center' },
  log: { width: '100%', gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.gray[200] },
  bubble: { padding: spacing.md, borderRadius: radius.xl, maxWidth: '88%' },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.brand[600] },
  bubbleText: { fontSize: fontSize.md, lineHeight: 22, color: colors.gray[900] },
  offText: { fontSize: fontSize.lg, color: colors.gray[600], textAlign: 'center', maxWidth: 420, lineHeight: 26 },
  consent: { alignItems: 'center', gap: spacing.lg, maxWidth: 460 },
  consentText: { fontSize: fontSize.lg, lineHeight: 28, color: colors.gray[800], textAlign: 'center' },
  bigButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xxl, height: 64, borderRadius: radius.full },
  bigButtonText: { color: '#fff', fontSize: fontSize.lg, fontWeight: '800' },
});
