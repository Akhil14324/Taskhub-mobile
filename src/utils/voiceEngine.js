// The sound side of the Voice Assistant (screens/VoiceAssistantScreen.jsx), web only.
// - Recording: the microphone is opened only while the person is talking to the assistant (never in the background).
//   It listens for the end of speech by itself, patiently: about 2 s of quiet after speaking ends the turn (longer
//   while little has been said). The room's own noise is measured, so a fan or traffic is not taken for speech.
// - Playing: the server's voice when it sent one (best for Telugu, Hindi, Tamil, Kannada), otherwise the device's own
//   voice in the right language.

const hasWindow = typeof window !== 'undefined';

export function voiceSupported() {
  return hasWindow && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== 'undefined';
}

function pickMime() {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return options.find((m) => window.MediaRecorder.isTypeSupported?.(m)) || '';
}

/** Ask for the microphone once, so the browser's permission prompt comes when the person agreed in the app. */
export async function askMicrophone() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((t) => t.stop());
  return true;
}

/**
 * One listening turn. Calls onLevel(0..1) for the meter, onSpeech() when speech starts, and resolves with
 * { blob, mime, spoke } when it ends (quiet after speech, the person pressed stop, or time ran out).
 * `cancel()` ends it without a result (blob null).
 *
 * Patient on purpose, for slow and soft speakers:
 * - the room's noise is measured from its quietest moments, so speaking at once is not taken for noise;
 * - the bar for "speech" is low (the browser's gain control lifts soft voices) and follows the room;
 * - a pause ends the turn only after `quietMs` (longer while the person has said little: they may be thinking);
 * - soft speech that never crossed the bar is still sent, and the server's recogniser decides (noise comes back
 *   as nothing, never as words).
 * Errors carry a code: denied (permission), no_mic (none found), busy (another app holds it), mic (other).
 */
export function listenOnce({ onLevel, onSpeech, maxMs = 45000, quietMs = 1900, thinkingMs = 2600, noSpeechMs = 10000 } = {}) {
  let stopFn = () => {};
  let cancelled = false;
  const done = new Promise((resolve, reject) => {
    (async () => {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      } catch (err) {
        const n = err?.name;
        const code = n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'no_mic' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'mic';
        reject(Object.assign(new Error('mic'), { code }));
        return;
      }
      const mime = pickMime();
      let rec;
      try {
        rec = new window.MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      } catch (err) {
        stream.getTracks().forEach((t) => t.stop());
        reject(Object.assign(new Error('recorder'), { code: 'mic' }));
        return;
      }
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

      const Ctx = window.AudioContext || window.webkitAudioContext;
      let ctx = null;
      let analyser = null;
      try {
        ctx = Ctx ? new Ctx() : null;
        if (ctx) {
          // A context made outside the tap may start suspended and would hear only silence.
          if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
          analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          ctx.createMediaStreamSource(stream).connect(analyser);
        }
      } catch (_) { analyser = null; }
      const buf = analyser ? new Float32Array(analyser.fftSize) : null;
      const started = performance.now();
      let floor = 0.01;
      let calib = [];
      let spoke = false;
      let softVoice = 0;     // frames clearly above the room, even if under the speech bar
      let speechFrames = 0;
      let voicedMs = 0;      // how long the person has spoken so far
      let lastVoice = 0;
      let lastTick = started;
      let timer = 0;
      let finished = false;

      const finish = (reason) => {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          ctx?.close?.().catch(() => {});
          onLevel?.(0);
          if (cancelled) return resolve({ blob: null, mime, spoke: false, reason: 'cancelled' });
          const blob = new Blob(chunks, { type: (mime || chunks[0]?.type || 'audio/webm').split(';')[0] });
          // Soft speech that never crossed the bar still goes to the recogniser.
          const send = spoke || softVoice >= 8 || reason === 'pressed';
          resolve({ blob: send && blob.size ? blob : null, mime: blob.type, spoke: send, reason });
        };
        try { rec.state !== 'inactive' ? rec.stop() : rec.onstop(); } catch { rec.onstop(); }
      };
      stopFn = finish;

      const tick = () => {
        const now = performance.now();
        const dt = now - lastTick;
        lastTick = now;
        if (analyser) {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);
          // The room: the quieter half of the first 0.6 s (someone talking at once does not raise it), then it
          // follows slowly while nobody speaks.
          if (now - started < 600) {
            calib.push(rms);
            const q = calib.slice().sort((x, y) => x - y);
            floor = Math.min(0.03, Math.max(0.002, q[Math.floor(q.length * 0.3)] || rms));
          } else if (now - lastVoice > 700) floor = Math.min(0.03, floor * 0.99 + Math.min(rms, floor * 1.5) * 0.01);
          const threshold = Math.max(0.006, floor * 2.2);
          const loud = rms > threshold;
          if (rms > Math.max(0.004, floor * 1.6)) softVoice += 1;
          onLevel?.(Math.min(1, rms / Math.max(threshold * 3, 0.04)));
          if (loud) {
            speechFrames += 1;
            voicedMs += dt;
            lastVoice = now;
            // A few frames in a row, so a door bang or a cough alone is not "speech".
            if (!spoke && speechFrames >= 4) { spoke = true; onSpeech?.(); }
          } else if (speechFrames && now - lastVoice > 300) speechFrames = 0;
          // A pause between words never ends the turn early: longer patience while little has been said.
          const patience = voicedMs < 1500 ? thinkingMs : quietMs;
          if (spoke && now - lastVoice > patience) return finish('quiet');
          if (!spoke && now - started > noSpeechMs) return finish('no_speech');
        } else if (now - started > 8000) {
          // No way to measure sound: record a fixed few seconds.
          spoke = true;
          return finish('fixed');
        }
        if (now - started > maxMs) return finish('max');
      };
      rec.start(250);
      // A timer, not animation frames: those stop when the screen is hidden or the phone dims it.
      timer = setInterval(tick, 40);
    })();
  });
  return {
    done,
    stop: () => stopFn('pressed'),
    cancel: () => { cancelled = true; stopFn('cancelled'); },
  };
}

// ---- playing ------------------------------------------------------------------------------------------------

let current = null; // { stop() }

export function stopSpeaking() {
  if (current) { const c = current; current = null; c.stop(); }
  if (hasWindow && window.speechSynthesis) window.speechSynthesis.cancel();
}

function bestVoice(bcp) {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const want = String(bcp || 'en-IN').toLowerCase();
  const base = want.split('-')[0];
  return voices.find((v) => v.lang?.toLowerCase() === want)
    || voices.find((v) => v.lang?.toLowerCase().replace('_', '-').startsWith(`${base}-`))
    || voices.find((v) => v.lang?.toLowerCase() === base) || null;
}

/** True when the device has a voice for this language (else the text would be read with the wrong sounds). */
export function deviceCanSpeak(bcp) {
  return !!(hasWindow && window.speechSynthesis && bestVoice(bcp));
}

/** Plays the server's audio, or speaks with the device's voice. Resolves when it ends or is stopped. */
export function speak({ audio, text, bcp = 'en-IN', rate = 1 }) {
  stopSpeaking();
  if (!hasWindow) return Promise.resolve();
  return new Promise((resolve) => {
    let ended = false;
    const end = () => { if (!ended) { ended = true; if (current?.id === id) current = null; resolve(); } };
    const id = Math.random();
    if (audio?.base64) {
      const el = new Audio(`data:${audio.mime || 'audio/mpeg'};base64,${audio.base64}`);
      el.onended = end;
      el.onerror = () => { end(); };
      current = { id, stop: () => { el.pause(); end(); } };
      el.play().catch(() => {
        // Autoplay refused (no tap yet): fall back to the device's voice, which has the same rule, or give up quietly.
        end();
      });
      return;
    }
    const synth = window.speechSynthesis;
    if (!synth || !text) { end(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = bcp;
    const v = bestVoice(bcp);
    if (v) u.voice = v;
    u.rate = Math.max(0.6, Math.min(1.5, rate * 0.98));
    u.onend = end;
    u.onerror = end;
    current = { id, stop: () => { synth.cancel(); end(); } };
    synth.speak(u);
    // Some browsers never fire onend for long text: a safety net.
    setTimeout(end, Math.min(90000, 4000 + text.length * 120));
  });
}

/**
 * One explanation in the task walk-through, with real progress: `onProgress(0..1)` follows the audio as it plays
 * (the audio's own clock for the server's voice; the words actually spoken for the device's voice). Can be paused
 * and resumed. Returns { done: Promise<'ended' | 'stopped'>, pause(), resume(), stop() }.
 * `url` is the server's audio for this text (null: the device speaks it).
 */
export function playClip({ url, text, bcp = 'en-IN', rate = 1, onProgress = () => {} }) {
  stopSpeaking();
  let finish;
  const done = new Promise((r) => { finish = r; });
  if (!hasWindow) { finish('ended'); return { done, pause() {}, resume() {}, stop() {} }; }
  let over = false;
  let raf = 0;
  const id = Math.random();
  const end = (how) => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    if (current?.id === id) current = null;
    if (how === 'ended') onProgress(1);
    finish(how);
  };

  if (url) {
    const el = new Audio(url);
    el.preload = 'auto';
    const tick = () => {
      if (over) return;
      if (el.duration && Number.isFinite(el.duration)) onProgress(Math.min(1, el.currentTime / el.duration));
      raf = requestAnimationFrame(tick);
    };
    el.onended = () => end('ended');
    el.onerror = () => end('ended');
    current = { id, stop: () => { el.pause(); end('stopped'); } };
    el.play().then(() => { raf = requestAnimationFrame(tick); }).catch(() => end('ended'));
    return {
      done,
      pause: () => { if (!over) el.pause(); },
      resume: () => { if (!over) el.play().catch(() => {}); },
      stop: () => { el.pause(); end('stopped'); },
    };
  }

  // No voice at all for this language on this device (or none that works): no sound can be made, so the card stays
  // up for the time it takes to read it, with the bar filling over that time, and can be paused like speech.
  const synth = window.speechSynthesis;
  if (!text) { end('ended'); return { done, pause() {}, resume() {}, stop() {} }; }
  const silent = () => {
    const ms = Math.max(3500, (text.length / (12 * rate)) * 1000);
    let used = 0;
    let from = performance.now();
    let paused = false;
    const tick = () => {
      if (over) return;
      const p = (used + (paused ? 0 : performance.now() - from)) / ms;
      if (p >= 1) { end('ended'); return; }
      onProgress(p);
      raf = requestAnimationFrame(tick);
    };
    current = { id, stop: () => end('stopped') };
    raf = requestAnimationFrame(tick);
    return {
      pause: () => { if (!paused) { paused = true; used += performance.now() - from; } },
      resume: () => { if (paused) { paused = false; from = performance.now(); } },
    };
  };
  if (!synth || !bestVoice(bcp)) {
    const t = silent();
    return { done, pause: t.pause, resume: t.resume, stop: () => end('stopped') };
  }
  // The device's voice. Progress comes from the word the voice is on (boundary events); between words, and for
  // voices that send none, it moves at the voice's own measured pace, and never claims the end before the voice ends.
  let fallback = null; // the voice ended at once without a sound: carry on as silent reading
  const total = text.length;
  let spokenTo = 0;       // characters already spoken, from boundary events
  let boundaryAt = 0;     // when the last boundary came
  let cps = 13 * rate;    // characters per second, learnt from the boundaries
  let startedAt = 0;
  let pausedAt = 0;
  let pausedFor = 0;
  let offset = 0;         // where the current utterance starts in `text` (after a resume that had to restart)
  let live = null;         // the utterance being spoken: events of one replaced by a restart are ignored
  const speakFrom = (from) => {
    offset = from;
    const u = new SpeechSynthesisUtterance(text.slice(from));
    live = u;
    u.lang = bcp;
    const v = bestVoice(bcp);
    if (v) u.voice = v;
    u.rate = Math.max(0.6, Math.min(1.5, rate * 0.95));
    u.onstart = () => { if (!startedAt) startedAt = performance.now(); boundaryAt = performance.now(); };
    u.onboundary = (e) => {
      if (live !== u) return;
      const at = offset + (e.charIndex || 0);
      const now = performance.now();
      const secs = (now - startedAt - pausedFor) / 1000;
      if (at > 0 && secs > 0.3) cps = Math.max(5, Math.min(30, at / secs));
      spokenTo = Math.max(spokenTo, at);
      boundaryAt = now;
    };
    u.onend = () => {
      if (live !== u || pausedAt) return;
      // Ended before it ever started: this device made no sound. Show it for reading time instead.
      if (!startedAt && !fallback) { live = null; fallback = silent(); return; }
      end('ended');
    };
    u.onerror = (e) => { if (live === u && e.error !== 'interrupted' && e.error !== 'canceled') end('ended'); };
    synth.speak(u);
  };
  const tick = () => {
    if (over) return;
    if (startedAt && !pausedAt) {
      const guess = spokenTo + ((performance.now() - boundaryAt) / 1000) * cps;
      onProgress(Math.min(0.97, Math.max(spokenTo, guess) / total));
    }
    raf = requestAnimationFrame(tick);
  };
  current = { id, stop: () => { synth.cancel(); end('stopped'); } };
  speakFrom(0);
  raf = requestAnimationFrame(tick);
  // Some browsers never say when they finish: a safety net, well after the expected end.
  const guard = setInterval(() => {
    if (over) { clearInterval(guard); return; }
    if (!fallback && !pausedAt && startedAt && !synth.speaking && !synth.pending) { clearInterval(guard); end('ended'); }
  }, 700);
  return {
    done,
    pause: () => {
      if (fallback) { fallback.pause(); return; }
      if (over || pausedAt) return;
      pausedAt = performance.now();
      synth.pause();
    },
    resume: () => {
      if (fallback) { fallback.resume(); return; }
      if (over || !pausedAt) return;
      pausedFor += performance.now() - pausedAt;
      boundaryAt = performance.now();
      pausedAt = 0;
      synth.resume();
      // Some voices cannot resume: carry on from the last word heard instead.
      setTimeout(() => {
        if (over || pausedAt || (synth.speaking && !synth.paused)) return;
        live = null;
        synth.cancel();
        speakFrom(Math.min(total - 1, text.lastIndexOf(' ', spokenTo) + 1));
      }, 350);
    },
    stop: () => { synth.cancel(); end('stopped'); },
  };
}

// Short tones so someone who does not read knows when the assistant listens and when it stopped.
let toneCtx = null;
export function tone(kind) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    toneCtx = toneCtx || new Ctx();
    const c = toneCtx;
    const notes = { listen: [[660, 0], [880, 0.09]], stop: [[880, 0], [660, 0.09]], error: [[330, 0], [262, 0.14]] }[kind] || [];
    for (const [f, at] of notes) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      const t = c.currentTime + at;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.14);
    }
  } catch { /* no audio */ }
}

// ---- words on screen and words said when the server cannot be reached ------------------------------------------

const WORDS = {
  en: { tap: 'Tap and speak', listening: 'Listening… tap when done', thinking: 'Thinking…', speaking: 'Speaking… tap to talk', yes: 'Yes', no: 'No', repeat: 'Repeat', stop: 'Stop', keep: 'Keep talking', lang: 'Language', words: 'Words', auto: 'Automatic',
    offline: 'Sorry, I cannot reach TaskHub right now. Please check the internet and try again.', denied: 'I need the microphone to hear you. Please allow the microphone for TaskHub in the browser settings.', no_mic: 'I cannot find a microphone on this device. Please connect one, or type below.', mic_busy: 'Another app is using the microphone. Please close it and tap the microphone again.',
    consent: 'I listen only while the microphone button is red, and only after you tap it. Tap Allow to let me use the microphone.', allow: 'Allow microphone' },
  te: { tap: 'నొక్కి మాట్లాడండి', listening: 'వింటున్నాను…', thinking: 'ఆలోచిస్తున్నాను…', speaking: 'చెబుతున్నాను…', yes: 'అవును', no: 'వద్దు', repeat: 'మళ్ళీ', stop: 'ఆపు', keep: 'మాట్లాడుతూ ఉండండి', lang: 'భాష', words: 'మాటలు', auto: 'ఆటోమేటిక్',
    offline: 'క్షమించండి, ఇప్పుడు TaskHub అందుబాటులో లేదు. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.', denied: 'మీ మాట వినడానికి మైక్రోఫోన్ అనుమతి కావాలి. బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతించండి.', no_mic: 'ఈ పరికరంలో మైక్రోఫోన్ కనిపించలేదు. ఒకటి కనెక్ట్ చేయండి, లేదా కింద టైప్ చేయండి.', mic_busy: 'వేరే యాప్ మైక్రోఫోన్ వాడుతోంది. దాన్ని మూసి మళ్ళీ మైక్ నొక్కండి.',
    consent: 'మైక్ బటన్ ఎరుపుగా ఉన్నప్పుడు మాత్రమే నేను వింటాను. మైక్రోఫోన్ వాడటానికి అనుమతించు నొక్కండి.', allow: 'మైక్రోఫోన్ అనుమతించు' },
  hi: { tap: 'दबाकर बोलिए', listening: 'सुन रहा हूँ…', thinking: 'सोच रहा हूँ…', speaking: 'बोल रहा हूँ…', yes: 'हाँ', no: 'नहीं', repeat: 'दोबारा', stop: 'रुको', keep: 'बात जारी रखें', lang: 'भाषा', words: 'शब्द', auto: 'अपने आप',
    offline: 'माफ़ कीजिए, अभी TaskHub से जुड़ नहीं पा रहा. इंटरनेट देखकर फिर कोशिश कीजिए.', denied: 'आपकी बात सुनने के लिए माइक्रोफ़ोन की अनुमति चाहिए. ब्राउज़र सेटिंग में अनुमति दीजिए.', no_mic: 'इस डिवाइस पर माइक्रोफ़ोन नहीं मिला. एक लगाइए, या नीचे लिखिए.', mic_busy: 'कोई दूसरा ऐप माइक्रोफ़ोन इस्तेमाल कर रहा है. उसे बंद करके फिर माइक दबाइए.',
    consent: 'मैं तभी सुनता हूँ जब माइक बटन लाल हो. माइक्रोफ़ोन की अनुमति देने के लिए दबाइए.', allow: 'माइक्रोफ़ोन चालू करें' },
  ta: { tap: 'அழுத்திப் பேசுங்கள்', listening: 'கேட்கிறேன்…', thinking: 'யோசிக்கிறேன்…', speaking: 'சொல்கிறேன்…', yes: 'ஆமாம்', no: 'வேண்டாம்', repeat: 'மீண்டும்', stop: 'நிறுத்து', keep: 'பேசிக்கொண்டே இருங்கள்', lang: 'மொழி', words: 'சொற்கள்', auto: 'தானாக',
    offline: 'மன்னிக்கவும், இப்போது TaskHub கிடைக்கவில்லை. இணையத்தைப் பார்த்து மீண்டும் முயற்சிக்கவும்.', denied: 'உங்களைக் கேட்க மைக்ரோஃபோன் அனுமதி தேவை.', consent: 'மைக் பொத்தான் சிவப்பாக இருக்கும்போது மட்டுமே கேட்பேன்.', allow: 'மைக்ரோஃபோனை அனுமதி' },
  kn: { tap: 'ಒತ್ತಿ ಮಾತನಾಡಿ', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…', thinking: 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ…', speaking: 'ಹೇಳುತ್ತಿದ್ದೇನೆ…', yes: 'ಹೌದು', no: 'ಬೇಡ', repeat: 'ಮತ್ತೆ', stop: 'ನಿಲ್ಲಿಸು', keep: 'ಮಾತು ಮುಂದುವರಿಸಿ', lang: 'ಭಾಷೆ', words: 'ಪದಗಳು', auto: 'ಸ್ವಯಂ',
    offline: 'ಕ್ಷಮಿಸಿ, ಈಗ TaskHub ಸಿಗುತ್ತಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ನೋಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.', denied: 'ನಿಮ್ಮ ಮಾತು ಕೇಳಲು ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ಬೇಕು.', consent: 'ಮೈಕ್ ಬಟನ್ ಕೆಂಪಾಗಿರುವಾಗ ಮಾತ್ರ ಕೇಳುತ್ತೇನೆ.', allow: 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಸಿ' },
};

// Labels of the task cards and the photo step on the voice screen, in the language being spoken.
const CARD_WORDS = {
  en: { starts_after: 'Can start after', holds_up: 'Tasks waiting for this: {n}', explaining: 'Explaining', paused: 'Paused', hear_again: 'Tap to hear it again', waiting: 'Waits for other work', previous: 'Previous', next: 'Next', pause: 'Pause', resume: 'Resume', type: 'Type', type_here: 'Type here instead of speaking…', send: 'Send', type_note: 'The microphone is not available here, so you can type instead.',
    cards_plan: 'Your tasks, in order', cards_in_review: 'Sent for review, waiting for the reviewer', cards_created: 'New task', cards_changed: 'Updated', cards_about: 'This task', cards_reviews: 'Reviews',
    cards_now: 'Do these now', in_queue: 'more waiting', cards_task: 'Task', list_tasks: 'Tasks', list_open: 'Pending tasks', list_assigned_to_me: 'Assigned to you', list_high_priority: 'High-priority tasks', list_overdue: 'Overdue tasks', list_today: 'Due today', list_tomorrow: 'Due tomorrow', list_this_week: 'Due this week', list_blocked: 'Stuck tasks', list_in_review: 'Waiting for review', list_done_recently: 'Finished lately', list_given_by_me: 'Tasks you assigned', list_same: 'Already in TaskHub',
    first: 'Do this first', overdue: 'Overdue', late: 'overdue', open: 'open', today: 'Today', no_date: 'No date', with: 'With', from: 'From', reviewer: 'Reviewer', feedback: 'Feedback',
    p_urgent: 'Urgent', p_high: 'High', p_normal: 'Normal', p_low: 'Low', sent_back: 'Sent back',
    responsible: 'Responsible', expected_start: 'Expected start', cards_blocked: 'Blocked', opening_date: 'Opening', date_at_risk: 'Date at risk', date_safe: 'Date not affected', open_in: 'Open', nobody: 'Not assigned',
    s_todo: 'Not started', s_in_progress: 'Working', s_blocked: 'Stuck', s_in_review: 'In review', s_on_hold: 'On hold', s_done: 'Done', s_sent_back: 'Rework', s_to_review: 'For you to review',
    add_files: 'Add photos or PDFs', more_files: 'Add more', files_hint: 'Photos or PDFs go to the reviewer with your work.', files_wait: 'Wait for the files to finish uploading.', files_failed: 'Some files did not upload. Tap Retry or remove them.' },
  te: { starts_after: 'దీని తర్వాతే మొదలుపెట్టగలరు', holds_up: 'ఇది అయ్యేవరకు {n} ఇతర పని(లు) ఆగి ఉన్నాయి', explaining: 'వివరిస్తున్నాను', paused: 'ఆపాను', hear_again: 'మళ్ళీ వినడానికి నొక్కండి', waiting: 'వేరే పని కోసం ఎదురుచూస్తోంది', previous: 'ముందుది', next: 'తర్వాతది', pause: 'ఆపు', resume: 'కొనసాగించు', type: 'టైప్', type_here: 'మాట్లాడే బదులు ఇక్కడ టైప్ చేయండి…', send: 'పంపు', type_note: 'ఇక్కడ మైక్రోఫోన్ పనిచేయదు, కాబట్టి టైప్ చేయవచ్చు.',
    cards_plan: 'మీ పనులు, చేయాల్సిన క్రమంలో', cards_in_review: 'సమీక్షకు పంపారు, సమీక్షకుడి కోసం ఎదురుచూస్తోంది', cards_created: 'కొత్త పని', cards_changed: 'మార్చబడింది', cards_about: 'ఈ పని', cards_reviews: 'సమీక్షలు',
    cards_now: 'ఇప్పుడు చేయాల్సినవి', in_queue: 'ఇంకా వరుసలో ఉన్నాయి', cards_task: 'పని', list_tasks: 'పనులు', list_open: 'పెండింగ్ పనులు', list_assigned_to_me: 'మీకు ఇచ్చిన పనులు', list_high_priority: 'ముఖ్యమైన పనులు', list_overdue: 'ఆలస్యమైన పనులు', list_today: 'ఈ రోజు చేయాల్సినవి', list_tomorrow: 'రేపు చేయాల్సినవి', list_this_week: 'ఈ వారం చేయాల్సినవి', list_blocked: 'ఆగిపోయిన పనులు', list_in_review: 'సమీక్ష కోసం ఎదురుచూస్తున్నవి', list_done_recently: 'ఇటీవల పూర్తయినవి', list_given_by_me: 'మీరు ఇచ్చిన పనులు', list_same: 'ఇప్పటికే TaskHub లో ఉంది',
    first: 'ముందు ఇది చేయండి', overdue: 'ఆలస్యం', late: 'ఆలస్యం', open: 'పెండింగ్', today: 'ఈ రోజు', no_date: 'తేదీ లేదు', with: 'చేసేవారు', from: 'ఇచ్చినవారు', reviewer: 'సమీక్షకులు', feedback: 'సూచన',
    p_urgent: 'అత్యవసరం', p_high: 'ముఖ్యం', p_normal: 'సాధారణం', p_low: 'తక్కువ', sent_back: 'తిరిగి పంపారు',
    responsible: 'బాధ్యులు', expected_start: 'మొదలయ్యే తేదీ (అంచనా)', cards_blocked: 'ఆగిపోయిన పనులు', opening_date: 'ప్రారంభోత్సవం', date_at_risk: 'తేదీకి ప్రమాదం', date_safe: 'తేదీకి ఇబ్బంది లేదు', open_in: 'తెరవండి', nobody: 'ఎవరికీ ఇవ్వలేదు',
    s_todo: 'మొదలుపెట్టలేదు', s_in_progress: 'చేస్తున్నారు', s_blocked: 'ఆగిపోయింది', s_in_review: 'సమీక్షలో', s_on_hold: 'ఆపి ఉంచారు', s_done: 'పూర్తయింది', s_sent_back: 'మళ్ళీ చేయాలి', s_to_review: 'మీరు చూడాలి',
    add_files: 'ఫోటోలు లేదా PDF జోడించండి', more_files: 'ఇంకా జోడించండి', files_hint: 'ఫోటోలు మీ పనితో పాటు సమీక్షకులకు వెళ్తాయి.', files_wait: 'ఫైళ్ళు అప్‌లోడ్ అయ్యే వరకు ఆగండి.', files_failed: 'కొన్ని ఫైళ్ళు అప్‌లోడ్ కాలేదు. మళ్ళీ ప్రయత్నించండి లేదా తీసేయండి.' },
  hi: { starts_after: 'इसके बाद ही शुरू हो सकता है', holds_up: '{n} दूसरे काम इसका इंतज़ार कर रहे हैं', explaining: 'समझा रहा हूँ', paused: 'रुका हुआ', hear_again: 'फिर से सुनने के लिए दबाएँ', waiting: 'दूसरे काम का इंतज़ार', previous: 'पिछला', next: 'अगला', pause: 'रोकें', resume: 'जारी रखें', type: 'लिखें', type_here: 'बोलने की जगह यहाँ लिखिए…', send: 'भेजें', type_note: 'यहाँ माइक्रोफ़ोन नहीं चल रहा, इसलिए आप लिख सकते हैं.',
    cards_plan: 'आपके काम, करने के क्रम में', cards_in_review: 'समीक्षा के लिए भेजा गया, समीक्षक का इंतज़ार', cards_created: 'नया काम', cards_changed: 'बदला गया', cards_about: 'यह काम', cards_reviews: 'रिव्यू',
    cards_now: 'अभी करने वाले काम', in_queue: 'और बाकी हैं', cards_task: 'काम', list_tasks: 'काम', list_open: 'बाकी काम', list_assigned_to_me: 'आपको दिए गए काम', list_high_priority: 'ज़रूरी काम', list_overdue: 'देर वाले काम', list_today: 'आज के काम', list_tomorrow: 'कल के काम', list_this_week: 'इस हफ़्ते के काम', list_blocked: 'अटके हुए काम', list_in_review: 'रिव्यू का इंतज़ार', list_done_recently: 'हाल में पूरे हुए', list_given_by_me: 'आपके दिए हुए काम', list_same: 'पहले से TaskHub में है',
    first: 'पहले यह करें', overdue: 'देर हो गई', late: 'लेट', open: 'बाकी', today: 'आज', no_date: 'कोई तारीख नहीं', with: 'किसके पास', from: 'किसने दिया', reviewer: 'रिव्यूअर', feedback: 'सुझाव',
    p_urgent: 'बहुत ज़रूरी', p_high: 'ज़रूरी', p_normal: 'सामान्य', p_low: 'कम', sent_back: 'वापस भेजा',
    responsible: 'ज़िम्मेदार', expected_start: 'अनुमानित शुरुआत', cards_blocked: 'अटके काम', opening_date: 'ओपनिंग', date_at_risk: 'तारीख़ को खतरा', date_safe: 'तारीख़ पर असर नहीं', open_in: 'खोलें', nobody: 'तय नहीं',
    s_todo: 'शुरू नहीं हुआ', s_in_progress: 'चल रहा है', s_blocked: 'अटका है', s_in_review: 'रिव्यू में', s_on_hold: 'रोका गया', s_done: 'पूरा', s_sent_back: 'फिर से करना है', s_to_review: 'आपको देखना है',
    add_files: 'फोटो या PDF जोड़ें', more_files: 'और जोड़ें', files_hint: 'फोटो आपके काम के साथ रिव्यूअर को जाएँगी.', files_wait: 'फ़ाइलें अपलोड होने तक रुकिए.', files_failed: 'कुछ फ़ाइलें अपलोड नहीं हुईं. फिर कोशिश करें या हटा दें.' },
  ta: { starts_after: 'இதற்குப் பிறகே தொடங்கலாம்', holds_up: '{n} மற்ற வேலை(கள்) இதற்காகக் காத்திருக்கின்றன', explaining: 'விளக்குகிறேன்', paused: 'நிறுத்தப்பட்டது', hear_again: 'மீண்டும் கேட்க அழுத்தவும்', previous: 'முந்தையது', next: 'அடுத்தது', pause: 'நிறுத்து', resume: 'தொடர்', cards_plan: 'உங்கள் வேலைகள், வரிசையில்', cards_in_review: 'சரிபார்ப்புக்கு அனுப்பப்பட்டது', first: 'முதலில் இதைச் செய்யுங்கள்', overdue: 'தாமதம்', today: 'இன்று', p_urgent: 'அவசரம்', p_high: 'முக்கியம்', p_normal: 'சாதாரணம்', p_low: 'குறைவு', s_done: 'முடிந்தது', s_in_review: 'சரிபார்ப்பில்', add_files: 'புகைப்படம் அல்லது PDF சேர்க்கவும்' },
  kn: { starts_after: 'ಇದರ ನಂತರವೇ ಶುರು ಮಾಡಬಹುದು', holds_up: '{n} ಇತರ ಕೆಲಸ(ಗಳು) ಇದಕ್ಕಾಗಿ ಕಾಯುತ್ತಿವೆ', explaining: 'ವಿವರಿಸುತ್ತಿದ್ದೇನೆ', paused: 'ನಿಲ್ಲಿಸಲಾಗಿದೆ', hear_again: 'ಮತ್ತೆ ಕೇಳಲು ಒತ್ತಿ', previous: 'ಹಿಂದಿನದು', next: 'ಮುಂದಿನದು', pause: 'ನಿಲ್ಲಿಸು', resume: 'ಮುಂದುವರಿಸಿ', cards_plan: 'ನಿಮ್ಮ ಕೆಲಸಗಳು, ಕ್ರಮವಾಗಿ', cards_in_review: 'ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ', first: 'ಮೊದಲು ಇದನ್ನು ಮಾಡಿ', overdue: 'ತಡವಾಗಿದೆ', today: 'ಇಂದು', p_urgent: 'ತುರ್ತು', p_high: 'ಮುಖ್ಯ', p_normal: 'ಸಾಮಾನ್ಯ', p_low: 'ಕಡಿಮೆ', s_done: 'ಮುಗಿದಿದೆ', s_in_review: 'ಪರಿಶೀಲನೆಯಲ್ಲಿ', add_files: 'ಫೋಟೋ ಅಥವಾ PDF ಸೇರಿಸಿ' },
};
Object.keys(CARD_WORDS).forEach((k) => { WORDS[k] = { ...(WORDS[k] || {}), ...CARD_WORDS[k] }; });

export const word = (lang, key) => (WORDS[lang] && WORDS[lang][key]) || WORDS.en[key] || key;

/** The person's language guessed from the browser, before the assistant has heard them. */
export function deviceLang() {
  const l = (hasWindow && (navigator.languages?.[0] || navigator.language)) || 'en';
  const code = String(l).toLowerCase().split('-')[0];
  return WORDS[code] ? code : 'en';
}

export const BCP = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN', ta: 'ta-IN', kn: 'kn-IN', ml: 'ml-IN', mr: 'mr-IN', bn: 'bn-IN', gu: 'gu-IN', pa: 'pa-IN', od: 'or-IN' };
