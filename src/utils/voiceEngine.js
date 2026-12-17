// The sound side of the Voice Assistant (screens/VoiceAssistantScreen.jsx), web only.
// - Recording: the microphone is opened only while the person is talking to the assistant (never in the background).
//   It listens for the end of speech by itself: after the person has spoken, about 1.3 s of quiet ends the turn.
//   The first moments measure the room's noise, so a fan or traffic is not taken for speech.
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
 */
export function listenOnce({ onLevel, onSpeech, maxMs = 25000, quietMs = 1300, noSpeechMs = 8000 } = {}) {
  let stopFn = () => {};
  let cancelled = false;
  const done = new Promise((resolve, reject) => {
    (async () => {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      } catch (err) {
        reject(Object.assign(new Error('mic'), { code: err?.name === 'NotAllowedError' ? 'denied' : 'mic' }));
        return;
      }
      const mime = pickMime();
      const rec = new window.MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = Ctx ? new Ctx() : null;
      let analyser = null;
      if (ctx) {
        analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analyser);
      }
      const buf = analyser ? new Float32Array(analyser.fftSize) : null;
      const started = performance.now();
      let floor = 0.008;
      let calibrated = 0;
      let spoke = false;
      let speechFrames = 0;
      let lastVoice = 0;
      let raf = 0;
      let finished = false;

      const finish = (reason) => {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(raf);
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          ctx?.close?.().catch(() => {});
          onLevel?.(0);
          if (cancelled) return resolve({ blob: null, mime, spoke: false, reason: 'cancelled' });
          const blob = new Blob(chunks, { type: (mime || chunks[0]?.type || 'audio/webm').split(';')[0] });
          resolve({ blob: spoke ? blob : null, mime: blob.type, spoke, reason });
        };
        try { rec.state !== 'inactive' ? rec.stop() : rec.onstop(); } catch { rec.onstop(); }
      };
      stopFn = finish;

      const tick = () => {
        const now = performance.now();
        if (analyser) {
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);
          // The first ~0.35 s sets the room's noise level; it keeps adapting slowly while nobody speaks.
          if (now - started < 350) { floor = Math.max(floor, rms); calibrated += 1; }
          else if (!spoke || now - lastVoice > 600) floor = floor * 0.995 + Math.min(rms, floor * 1.5) * 0.005;
          const threshold = Math.max(0.015, floor * 2.6);
          const loud = rms > threshold;
          onLevel?.(Math.min(1, rms / Math.max(threshold * 3, 0.05)));
          if (loud) {
            speechFrames += 1;
            lastVoice = now;
            // A few frames in a row, so a door bang or a cough alone is not "speech".
            if (!spoke && speechFrames >= 6) { spoke = true; onSpeech?.(); }
          } else if (speechFrames && now - lastVoice > 250) speechFrames = 0;
          if (spoke && now - lastVoice > quietMs) return finish('quiet');
          if (!spoke && now - started > noSpeechMs) return finish('no_speech');
        } else if (now - started > 6000) {
          // No way to measure sound: record a fixed few seconds.
          spoke = true;
          return finish('fixed');
        }
        if (now - started > maxMs) return finish('max');
        raf = requestAnimationFrame(tick);
      };
      rec.start(250);
      raf = requestAnimationFrame(tick);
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
    offline: 'Sorry, I cannot reach TaskHub right now. Please check the internet and try again.', denied: 'I need the microphone to hear you. Please allow the microphone for TaskHub in the browser settings.',
    consent: 'I listen only while the microphone button is red, and only after you tap it. Tap Allow to let me use the microphone.', allow: 'Allow microphone' },
  te: { tap: 'నొక్కి మాట్లాడండి', listening: 'వింటున్నాను…', thinking: 'ఆలోచిస్తున్నాను…', speaking: 'చెబుతున్నాను…', yes: 'అవును', no: 'వద్దు', repeat: 'మళ్ళీ', stop: 'ఆపు', keep: 'మాట్లాడుతూ ఉండండి', lang: 'భాష', words: 'మాటలు', auto: 'ఆటోమేటిక్',
    offline: 'క్షమించండి, ఇప్పుడు TaskHub అందుబాటులో లేదు. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.', denied: 'మీ మాట వినడానికి మైక్రోఫోన్ అనుమతి కావాలి. బ్రౌజర్ సెట్టింగ్స్‌లో అనుమతించండి.',
    consent: 'మైక్ బటన్ ఎరుపుగా ఉన్నప్పుడు మాత్రమే నేను వింటాను. మైక్రోఫోన్ వాడటానికి అనుమతించు నొక్కండి.', allow: 'మైక్రోఫోన్ అనుమతించు' },
  hi: { tap: 'दबाकर बोलिए', listening: 'सुन रहा हूँ…', thinking: 'सोच रहा हूँ…', speaking: 'बोल रहा हूँ…', yes: 'हाँ', no: 'नहीं', repeat: 'दोबारा', stop: 'रुको', keep: 'बात जारी रखें', lang: 'भाषा', words: 'शब्द', auto: 'अपने आप',
    offline: 'माफ़ कीजिए, अभी TaskHub से जुड़ नहीं पा रहा. इंटरनेट देखकर फिर कोशिश कीजिए.', denied: 'आपकी बात सुनने के लिए माइक्रोफ़ोन की अनुमति चाहिए. ब्राउज़र सेटिंग में अनुमति दीजिए.',
    consent: 'मैं तभी सुनता हूँ जब माइक बटन लाल हो. माइक्रोफ़ोन की अनुमति देने के लिए दबाइए.', allow: 'माइक्रोफ़ोन चालू करें' },
  ta: { tap: 'அழுத்திப் பேசுங்கள்', listening: 'கேட்கிறேன்…', thinking: 'யோசிக்கிறேன்…', speaking: 'சொல்கிறேன்…', yes: 'ஆமாம்', no: 'வேண்டாம்', repeat: 'மீண்டும்', stop: 'நிறுத்து', keep: 'பேசிக்கொண்டே இருங்கள்', lang: 'மொழி', words: 'சொற்கள்', auto: 'தானாக',
    offline: 'மன்னிக்கவும், இப்போது TaskHub கிடைக்கவில்லை. இணையத்தைப் பார்த்து மீண்டும் முயற்சிக்கவும்.', denied: 'உங்களைக் கேட்க மைக்ரோஃபோன் அனுமதி தேவை.', consent: 'மைக் பொத்தான் சிவப்பாக இருக்கும்போது மட்டுமே கேட்பேன்.', allow: 'மைக்ரோஃபோனை அனுமதி' },
  kn: { tap: 'ಒತ್ತಿ ಮಾತನಾಡಿ', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…', thinking: 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ…', speaking: 'ಹೇಳುತ್ತಿದ್ದೇನೆ…', yes: 'ಹೌದು', no: 'ಬೇಡ', repeat: 'ಮತ್ತೆ', stop: 'ನಿಲ್ಲಿಸು', keep: 'ಮಾತು ಮುಂದುವರಿಸಿ', lang: 'ಭಾಷೆ', words: 'ಪದಗಳು', auto: 'ಸ್ವಯಂ',
    offline: 'ಕ್ಷಮಿಸಿ, ಈಗ TaskHub ಸಿಗುತ್ತಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ನೋಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.', denied: 'ನಿಮ್ಮ ಮಾತು ಕೇಳಲು ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ಬೇಕು.', consent: 'ಮೈಕ್ ಬಟನ್ ಕೆಂಪಾಗಿರುವಾಗ ಮಾತ್ರ ಕೇಳುತ್ತೇನೆ.', allow: 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಸಿ' },
};

// Labels of the task cards and the photo step on the voice screen, in the language being spoken.
const CARD_WORDS = {
  en: { type: 'Type', type_here: 'Type here instead of speaking…', send: 'Send', type_note: 'The microphone is not available here, so you can type instead.',
    cards_plan: 'Your tasks, in order', cards_created: 'New task', cards_changed: 'Updated', cards_about: 'This task', cards_reviews: 'Reviews',
    first: 'Do this first', overdue: 'Overdue', late: 'overdue', open: 'open', today: 'Today', no_date: 'No date', with: 'With', from: 'From', reviewer: 'Reviewer', feedback: 'Feedback',
    p_urgent: 'Urgent', p_high: 'High', p_normal: 'Normal', p_low: 'Low', sent_back: 'Sent back',
    s_todo: 'Not started', s_in_progress: 'Working', s_blocked: 'Stuck', s_in_review: 'In review', s_on_hold: 'On hold', s_done: 'Done', s_sent_back: 'Rework', s_to_review: 'For you to review',
    add_files: 'Add photos or PDFs', more_files: 'Add more', files_hint: 'Photos or PDFs go to the reviewer with your work.', files_wait: 'Wait for the files to finish uploading.', files_failed: 'Some files did not upload. Tap Retry or remove them.' },
  te: { type: 'టైప్', type_here: 'మాట్లాడే బదులు ఇక్కడ టైప్ చేయండి…', send: 'పంపు', type_note: 'ఇక్కడ మైక్రోఫోన్ పనిచేయదు, కాబట్టి టైప్ చేయవచ్చు.',
    cards_plan: 'మీ పనులు, చేయాల్సిన క్రమంలో', cards_created: 'కొత్త పని', cards_changed: 'మార్చబడింది', cards_about: 'ఈ పని', cards_reviews: 'సమీక్షలు',
    first: 'ముందు ఇది చేయండి', overdue: 'ఆలస్యం', late: 'ఆలస్యం', open: 'పెండింగ్', today: 'ఈ రోజు', no_date: 'తేదీ లేదు', with: 'చేసేవారు', from: 'ఇచ్చినవారు', reviewer: 'సమీక్షకులు', feedback: 'సూచన',
    p_urgent: 'అత్యవసరం', p_high: 'ముఖ్యం', p_normal: 'సాధారణం', p_low: 'తక్కువ', sent_back: 'తిరిగి పంపారు',
    s_todo: 'మొదలుపెట్టలేదు', s_in_progress: 'చేస్తున్నారు', s_blocked: 'ఆగిపోయింది', s_in_review: 'సమీక్షలో', s_on_hold: 'ఆపి ఉంచారు', s_done: 'పూర్తయింది', s_sent_back: 'మళ్ళీ చేయాలి', s_to_review: 'మీరు చూడాలి',
    add_files: 'ఫోటోలు లేదా PDF జోడించండి', more_files: 'ఇంకా జోడించండి', files_hint: 'ఫోటోలు మీ పనితో పాటు సమీక్షకులకు వెళ్తాయి.', files_wait: 'ఫైళ్ళు అప్‌లోడ్ అయ్యే వరకు ఆగండి.', files_failed: 'కొన్ని ఫైళ్ళు అప్‌లోడ్ కాలేదు. మళ్ళీ ప్రయత్నించండి లేదా తీసేయండి.' },
  hi: { type: 'लिखें', type_here: 'बोलने की जगह यहाँ लिखिए…', send: 'भेजें', type_note: 'यहाँ माइक्रोफ़ोन नहीं चल रहा, इसलिए आप लिख सकते हैं.',
    cards_plan: 'आपके काम, करने के क्रम में', cards_created: 'नया काम', cards_changed: 'बदला गया', cards_about: 'यह काम', cards_reviews: 'रिव्यू',
    first: 'पहले यह करें', overdue: 'देर हो गई', late: 'लेट', open: 'बाकी', today: 'आज', no_date: 'कोई तारीख नहीं', with: 'किसके पास', from: 'किसने दिया', reviewer: 'रिव्यूअर', feedback: 'सुझाव',
    p_urgent: 'बहुत ज़रूरी', p_high: 'ज़रूरी', p_normal: 'सामान्य', p_low: 'कम', sent_back: 'वापस भेजा',
    s_todo: 'शुरू नहीं हुआ', s_in_progress: 'चल रहा है', s_blocked: 'अटका है', s_in_review: 'रिव्यू में', s_on_hold: 'रोका गया', s_done: 'पूरा', s_sent_back: 'फिर से करना है', s_to_review: 'आपको देखना है',
    add_files: 'फोटो या PDF जोड़ें', more_files: 'और जोड़ें', files_hint: 'फोटो आपके काम के साथ रिव्यूअर को जाएँगी.', files_wait: 'फ़ाइलें अपलोड होने तक रुकिए.', files_failed: 'कुछ फ़ाइलें अपलोड नहीं हुईं. फिर कोशिश करें या हटा दें.' },
  ta: { cards_plan: 'உங்கள் வேலைகள், வரிசையில்', first: 'முதலில் இதைச் செய்யுங்கள்', overdue: 'தாமதம்', today: 'இன்று', p_urgent: 'அவசரம்', p_high: 'முக்கியம்', p_normal: 'சாதாரணம்', p_low: 'குறைவு', s_done: 'முடிந்தது', s_in_review: 'சரிபார்ப்பில்', add_files: 'புகைப்படம் அல்லது PDF சேர்க்கவும்' },
  kn: { cards_plan: 'ನಿಮ್ಮ ಕೆಲಸಗಳು, ಕ್ರಮವಾಗಿ', first: 'ಮೊದಲು ಇದನ್ನು ಮಾಡಿ', overdue: 'ತಡವಾಗಿದೆ', today: 'ಇಂದು', p_urgent: 'ತುರ್ತು', p_high: 'ಮುಖ್ಯ', p_normal: 'ಸಾಮಾನ್ಯ', p_low: 'ಕಡಿಮೆ', s_done: 'ಮುಗಿದಿದೆ', s_in_review: 'ಪರಿಶೀಲನೆಯಲ್ಲಿ', add_files: 'ಫೋಟೋ ಅಥವಾ PDF ಸೇರಿಸಿ' },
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
