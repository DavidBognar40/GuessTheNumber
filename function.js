(() => {
  const $ = s => document.querySelector(s);
  const axis = $('#axis'), verdict = $('#verdict'),
        bestEl = $('#best'), streakEl = $('#streak'),
        bestBlock = $('#bestBlock'), streakBlock = $('#streakBlock');
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  /* ---------- Spielstand ---------- */
  const KEY = 'zahlenraten-v1';
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
  const state = {
    secret: Math.ceil(Math.random() * 10),
    tried: new Set(),
    busy: false,
    best: saved.best | 0,     // Highscore: meiste Fehlversuche in Folge
    streak: saved.streak | 0  // aktuelle Serie nicht erraten
  };
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ best: state.best, streak: state.streak })); } catch {}
  };

  function isValidGuess(val) {
    return Number.isInteger(val) && val >= 1 && val <= 10;
  }

  function compareGuess(guess, secret) {
    if (guess === secret) return 'hit';
    return guess < secret ? 'low' : 'high';
  }

  function getTriedCount() {
    return state.tried instanceof Set ? state.tried.size : 0;
  }

  function resetSavedScores() {
    state.best = 0;
    state.streak = 0;
    save();
    renderHud();
  }

  function updateCompanion(mood, text) {
    if (typeof Anim !== 'undefined') {
      if (mood && typeof Anim.setMood === 'function') Anim.setMood(mood);
      if (text && typeof Anim.speak === 'function') Anim.speak(text);
    }
  }

  /* ---------- Audio / Retro SFX ---------- */
  let audioCtx = null;
  let bgTimer = null;
  let bgEnabled = false;

  function getAudioCtx() {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tone(freq, startOffset, duration, wave = 'square', gainVal = 0.06, slideToFreq = null) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideToFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playWrongRandom() {
    const variant = Math.floor(Math.random() * 4);
    if (variant === 0) {
      tone(210, 0, 0.16, 'sawtooth', 0.06, 120);
    } else if (variant === 1) {
      tone(300, 0, 0.08, 'square', 0.05);
      tone(220, 0.09, 0.14, 'square', 0.05);
    } else if (variant === 2) {
      tone(170, 0, 0.11, 'triangle', 0.08);
      tone(145, 0.12, 0.15, 'triangle', 0.08);
    } else {
      tone(360, 0, 0.06, 'sawtooth', 0.05, 250);
      tone(240, 0.07, 0.06, 'sawtooth', 0.05, 160);
      tone(150, 0.14, 0.14, 'sawtooth', 0.05, 95);
    }
  }

  function playWinRandom() {
    const variant = Math.floor(Math.random() * 4);
    if (variant === 0) {
      tone(523.25, 0, 0.09, 'square', 0.055);
      tone(659.25, 0.09, 0.09, 'square', 0.055);
      tone(783.99, 0.18, 0.18, 'square', 0.06);
    } else if (variant === 1) {
      tone(440, 0, 0.08, 'triangle', 0.07);
      tone(554.37, 0.08, 0.08, 'triangle', 0.07);
      tone(659.25, 0.16, 0.08, 'triangle', 0.07);
      tone(880, 0.24, 0.22, 'triangle', 0.075);
    } else if (variant === 2) {
      tone(587.33, 0, 0.08, 'square', 0.05);
      tone(880, 0.09, 0.22, 'square', 0.055);
    } else {
      tone(392, 0, 0.07, 'square', 0.05);
      tone(523.25, 0.07, 0.07, 'square', 0.05);
      tone(659.25, 0.14, 0.07, 'square', 0.05);
      tone(783.99, 0.21, 0.09, 'square', 0.055);
      tone(1046.5, 0.30, 0.24, 'square', 0.06);
    }
  }

  function playSmileyLaughRandom() {
    const syllables = 3 + Math.floor(Math.random() * 3); // 3 bis 5 Silben
    const basePitch = 460 + Math.random() * 140;
    let cursor = 0;

    for (let i = 0; i < syllables; i++) {
      const step = 0.09 + Math.random() * 0.04;
      const pitch = basePitch + (i % 2 === 0 ? 0 : 110 + Math.random() * 60);
      tone(pitch, cursor, 0.065, 'square', 0.055, pitch * 1.08);
      tone(pitch * 0.85, cursor + 0.045, 0.045, 'square', 0.035);
      cursor += step;
    }
  }

  function startBgMusic() {
    if (bgTimer) return;
    const notes = [130.81, 164.81, 196.00, 164.81, 146.83, 174.61, 220.00, 174.61];
    let idx = 0;

    const tick = () => {
      if (!bgEnabled) return;
      if (audioCtx && audioCtx.state === 'running') {
        tone(notes[idx % notes.length], 0, 0.22, 'triangle', 0.022);
        idx++;
      }
    };

    tick();
    bgTimer = setInterval(tick, 320);
  }

  function stopBgMusic() {
    if (bgTimer) {
      clearInterval(bgTimer);
      bgTimer = null;
    }
  }

  function toggleBgMusic() {
    bgEnabled = !bgEnabled;
    if (bgEnabled) {
      getAudioCtx();
      startBgMusic();
    } else {
      stopBgMusic();
    }
    return bgEnabled;
  }

  function playSound(type) {
    try {
      if (type === 'wrong' || type === 'fail') {
        playWrongRandom();
      } else if (type === 'win' || type === 'annoyed') {
        playWinRandom();
      } else if (type === 'smileyLaugh' || type === 'laugh') {
        playSmileyLaughRandom();
      } else if (type === 'bgToggle') {
        toggleBgMusic();
      }
    } catch {}
  }

  function renderHud(bumpWhich) {
    bestEl.textContent = state.best;
    streakEl.textContent = state.streak;
    streakBlock.classList.toggle('hot', state.streak > 0);
    if (bumpWhich) Anim.bump(bumpWhich === 'best' ? bestBlock : streakBlock);
  }

  /* ---------- Texte ---------- */
  const mock = n => pick([
    `HAHAHA! Die ${n}? Im Ernst?`,
    `Die ${n}! Nein. Einfach nein. Hahaha!`,
    `Das war so falsch, dass es fast schon weh tut.`,
    `Ich lach mich schlapp. Versuch’s nochmal!`,
    `${n}? Mutig. Falsch, aber mutig. HAHA!`,
    `Mein Mitleid hält sich in Grenzen. HAHAHA!`,
    `Knapp daneben ist auch vorbei. Hihihi!`
  ]);
  const annoyedText = fails => fails === 0
    ? 'Beim ersten Versuch?! Das war Zufall. Nur Zufall.'
    : pick([
        `Na endlich. ${fails} Versuche für eine Zahl bis 10…`,
        `Ja ja. Glück gehabt. Freu dich nicht zu früh.`,
        `Boah. Ich bin so genervt. Nochmal?`,
        `Tolle Leistung. ${fails} Fehlversuche. Ich klatsche nicht.`
      ]);

  /* ---------- Skala aufbauen ---------- */
  const slots = [];
  for (let n = 1; n <= 10; n++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'slot';
    b.dataset.n = n;
    b.setAttribute('aria-label', `Zahl ${n} wählen`);
    b.innerHTML = `<span class="tile">${n}</span><span class="tick"></span>`;
    b.addEventListener('click', () => guess(n));
    axis.append(b);
    slots.push(b);
  }
  Anim.bindMagnify(axis, slots, () => state.busy);

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[0-9]$/.test(e.key)) guess(e.key === '0' ? 10 : +e.key);
  });

  /* ---------- Spiellogik ---------- */
  function guess(n) {
    if (state.busy || state.tried.has(n)) return;
    getAudioCtx();
    state.busy = true;
    axis.classList.add('busy');
    const slot = slots[n - 1];
    Anim.resetMagnify(slots, slot);
    Anim.magnify(slot, 1);            // Zahl wird eingelockt
    slot.classList.add('locked');
    verdict.textContent = '';
    setTimeout(() => reveal(n, slot), 650);
  }

  function reveal(n, slot) {
    const r = slot.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height * 0.3;
    slot.classList.remove('locked');

    if (n === state.secret) {
      // RICHTIG: Highscore prüfen, Serie zurücksetzen, Emoji nervig + Sound
      const fails = state.streak;
      const record = fails > state.best;
      if (record) state.best = fails;
      state.streak = 0;
      save();
      slot.classList.add('win');
      Anim.verdict('RICHTIG!', true);
      updateCompanion('annoyed', annoyedText(fails) + (record ? ' Neuer Highscore, übrigens.' : ''));
      playSound('win');
      Anim.burst(x, y, true);
      renderHud(record ? 'best' : 'streak');
      setTimeout(newRound, 3200);
    } else {
      // FALSCH: Serie +1, Zahl sperren, Emoji lacht + Sound
      state.streak++;
      state.tried.add(n);
      save();
      slot.classList.add('dead');
      slot.disabled = true;
      slot.firstElementChild.textContent = 'X';
      Anim.verdict('FALSCH!', false);
      updateCompanion('laugh', mock(n));
      playSound('wrong');
      playSound('smileyLaugh');
      Anim.burst(x, y, false);
      Anim.shake();
      renderHud('streak');
      setTimeout(() => {
        Anim.resetMagnify(slots);
        state.busy = false;
        axis.classList.remove('busy');
      }, 700);
    }
  }

  function newRound() {
    state.secret = Math.ceil(Math.random() * 10);
    state.tried.clear();
    slots.forEach((s, i) => {
      s.className = 'slot';
      s.disabled = false;
      s.firstElementChild.textContent = i + 1;
    });
    Anim.resetMagnify(slots);
    verdict.textContent = '';
    state.busy = false;
    axis.classList.remove('busy');
    Anim.speak('Neue Zahl, neues Glück. Ich freu mich schon aufs Lachen.');
  }

  /* ---------- Start ---------- */
  Anim.setMood('idle');
  renderHud();
  Anim.speak('Ich denke an eine Zahl. Viel Spaß beim Scheitern.');
})();

window.toggleBgMusic = toggleBgMusic;
