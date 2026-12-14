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
  let bgEnabled = true;

  function getAudioCtx(forceResume = false) {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (forceResume || audioCtx.state === 'suspended') {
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

  // Klares 8-Bit-Pixel-Lachen mit genervt-spöttischem Unterton bei jedem Fehlversuch
  function playSmileyLaughRandom() {
    const syllables = 4;
    const basePitch = 580 + Math.random() * 90;
    let cursor = 0.16;

    for (let i = 0; i < syllables; i++) {
      const pitch = basePitch + (i % 2 === 0 ? 0 : 110) - i * 22;
      tone(pitch, cursor, 0.085, 'square', 0.095, pitch * 1.14);
      tone(pitch * 0.68, cursor + 0.045, 0.065, 'sawtooth', 0.065, pitch * 0.46);
      cursor += 0.125;
    }

    tone(420, cursor + 0.02, 0.09, 'square', 0.08, 310);
    tone(260, cursor + 0.12, 0.14, 'sawtooth', 0.07, 155);
  }

  // Genervter Emoji-Sound ("Tch / grr-ugh"), wenn das Emoji genervt reagiert
  function playAnnoyedSound() {
    tone(310, 0.18, 0.11, 'sawtooth', 0.085, 220);
    tone(235, 0.31, 0.12, 'sawtooth', 0.085, 165);
    tone(175, 0.45, 0.20, 'square', 0.075, 105);
  }

  function startBgMusic() {
    if (bgTimer) return;
    const notes = [130.81, 164.81, 196.00, 164.81, 146.83, 174.61, 220.00, 174.61];
    let idx = 0;

    const tick = () => {
      if (!bgEnabled) return;
      const ctx = getAudioCtx();
      if (!ctx || ctx.state !== 'running') return;
      tone(notes[idx % notes.length], 0, 0.22, 'triangle', 0.055);
      idx++;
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

  function updateMusicUi() {
    const btn = $('#settingsMusicToggle');
    if (btn) {
      btn.textContent = bgEnabled ? 'AN' : 'AUS';
      btn.setAttribute('aria-pressed', String(bgEnabled));
    }
  }

  function toggleBgMusic() {
    bgEnabled = !bgEnabled;
    if (bgEnabled) {
      getAudioCtx(true);
      startBgMusic();
    } else {
      stopBgMusic();
    }
    updateMusicUi();
    return bgEnabled;
  }

  function initAutoBgMusic() {
    updateMusicUi();
    if (bgEnabled) {
      getAudioCtx(true);
      startBgMusic();
    }
    const unlock = () => {
      if (!bgEnabled) return;
      getAudioCtx(true);
      if (!bgTimer) {
        startBgMusic();
      }
    };
    addEventListener('pointerdown', unlock, { passive: true });
    addEventListener('keydown', unlock, { passive: true });
    addEventListener('touchstart', unlock, { passive: true });
  }

  function playSound(type) {
    try {
      if (type === 'wrong' || type === 'fail') {
        playWrongRandom();
      } else if (type === 'win') {
        playWinRandom();
      } else if (type === 'annoyed') {
        playAnnoyedSound();
      } else if (type === 'smileyLaugh' || type === 'laugh') {
        playSmileyLaughRandom();
      } else if (type === 'bgToggle') {
        toggleBgMusic();
      }
    } catch {}
  }

  /* ---------- UI bereinigen & Einstellungen-Overlay ---------- */
  function hideUnwantedLabels() {
    const footer = $('footer');
    if (footer) footer.style.display = 'none';

    document.querySelectorAll('body *').forEach(el => {
      if (el.id === 'settingsOverlay' || el.closest('#settingsOverlay')) return;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
      const txt = (el.textContent || '').trim();
      const isLeafLike = el.children.length === 0 || el.tagName === 'FOOTER';
      if (isLeafLike && (txt.includes('Retro Edition v1.0') || txt.includes('Schulprojekt von David'))) {
        el.style.display = 'none';
      }
    });
  }

  function getEqualCardGap(hud, cardA, cardB) {
    if (hud) {
      const hudStyle = getComputedStyle(hud);
      const rowGap = parseFloat(hudStyle.rowGap || hudStyle.gap);
      if (!Number.isNaN(rowGap) && rowGap > 0) {
        return `${rowGap}px`;
      }
    }
    if (cardA && cardB) {
      const rA = cardA.getBoundingClientRect();
      const rB = cardB.getBoundingClientRect();
      const diff = Math.round(rB.top - rA.bottom);
      if (diff > 0) return `${diff}px`;
    }
    if (cardB) {
      const mb = parseFloat(getComputedStyle(cardB).marginBottom);
      if (!Number.isNaN(mb) && mb > 0) return `${mb}px`;
    }
    return '14px';
  }

  function setupSettingsUi() {
    hideUnwantedLabels();

    const hud = $('.hud');
    const refCard = streakBlock || bestBlock;
    const refStyle = refCard ? getComputedStyle(refCard) : null;
    const labelEl = refCard ? refCard.querySelector('.label, small, span, p') : null;
    const labelStyle = labelEl ? getComputedStyle(labelEl) : null;
    const equalGap = getEqualCardGap(hud, bestBlock, streakBlock);

    const openBtn = document.createElement('button');
    openBtn.id = 'settingsBtn';
    openBtn.type = 'button';
    openBtn.className = refCard ? refCard.className : 'stat';
    openBtn.innerHTML = `<span>Einstellungen</span>`;

    Object.assign(openBtn.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      marginTop: equalGap,
      marginBottom: '0px',
      padding: refStyle ? refStyle.padding : '14px 18px',
      background: refStyle ? refStyle.backgroundColor : '#241a47',
      backgroundColor: refStyle ? refStyle.backgroundColor : '#241a47',
      border: refStyle ? refStyle.border : 'none',
      borderRadius: refStyle ? refStyle.borderRadius : '0px',
      boxShadow: refStyle && refStyle.boxShadow !== 'none'
        ? refStyle.boxShadow
        : '0 -4px 0 0 #4a3b88, 0 4px 0 0 #4a3b88, -4px 0 0 0 #4a3b88, 4px 0 0 0 #4a3b88',
      color: labelStyle ? labelStyle.color : '#a99dd1',
      fontFamily: labelStyle ? labelStyle.fontFamily : (refStyle ? refStyle.fontFamily : 'inherit'),
      fontSize: labelStyle ? labelStyle.fontSize : '11px',
      fontWeight: labelStyle ? labelStyle.fontWeight : '700',
      letterSpacing: labelStyle ? labelStyle.letterSpacing : '0.04em',
      cursor: 'pointer',
      transition: 'transform 120ms ease, filter 120ms ease'
    });

    openBtn.addEventListener('pointerenter', () => {
      openBtn.style.filter = 'brightness(1.12)';
      openBtn.style.transform = 'translateY(-1px)';
    });
    openBtn.addEventListener('pointerleave', () => {
      openBtn.style.filter = '';
      openBtn.style.transform = '';
    });
    openBtn.addEventListener('pointerdown', () => {
      openBtn.style.transform = 'translateY(1px)';
    });
    openBtn.addEventListener('pointerup', () => {
      openBtn.style.transform = 'translateY(-1px)';
    });

    if (hud) {
      hud.style.display = 'flex';
      hud.style.flexDirection = 'column';
      hud.style.gap = '0px';
      if (bestBlock) bestBlock.style.marginBottom = equalGap;
      if (streakBlock) streakBlock.style.marginBottom = '0px';
      hud.append(openBtn);
    } else if (refCard && refCard.parentElement) {
      refCard.parentElement.append(openBtn);
    } else {
      Object.assign(openBtn.style, {
        position: 'fixed',
        left: '20px',
        bottom: '28px',
        width: 'auto',
        zIndex: '9990'
      });
      document.body.append(openBtn);
    }

    const overlay = document.createElement('div');
    overlay.id = 'settingsOverlay';
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      background: 'rgba(6, 8, 22, 0.78)',
      backdropFilter: 'blur(2px)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: '9999',
      padding: '16px'
    });

    const box = document.createElement('div');
    Object.assign(box.style, {
      width: '100%',
      maxWidth: '350px',
      background: '#171b3d',
      border: '2px solid #6b78c9',
      borderRadius: '10px',
      padding: '18px',
      color: '#f8fafc',
      boxShadow: '0 8px 0 #090b1d, 0 20px 45px rgba(0, 0, 0, 0.65)',
      fontFamily: labelStyle ? labelStyle.fontFamily : 'inherit'
    });

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:12px;margin-bottom:14px;border-bottom:1px solid rgba(130,145,220,0.3);">
        <strong style="font-size:14px;letter-spacing:0.05em;color:#fbbf24;">EINSTELLUNGEN</strong>
        <button id="settingsCloseBtn" type="button" aria-label="Schließen" style="background:#23295c;border:2px solid #6b78c9;color:#fff;border-radius:6px;padding:3px 9px;font-family:inherit;font-size:12px;cursor:pointer;">✕</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:11px 12px;border-radius:8px;background:rgba(10,13,32,0.55);border:1px solid rgba(130,145,220,0.25);margin-bottom:12px;">
        <span style="font-size:12px;letter-spacing:0.03em;">Musik</span>
        <button id="settingsMusicToggle" type="button" style="padding:6px 14px;border-radius:6px;border:2px solid #7c8be0;background:#2a3373;color:#fff;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;">AN</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:11px 12px;border-radius:8px;background:rgba(10,13,32,0.55);border:1px solid rgba(130,145,220,0.25);margin-bottom:12px;font-size:12px;color:#cbd5e1;">
        <span style="color:#fbbf24;font-weight:700;font-size:11px;letter-spacing:0.04em;">VERSION</span>
        <span>v1.0</span>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:11px 12px;border-radius:8px;background:rgba(10,13,32,0.55);border:1px solid rgba(130,145,220,0.25);font-size:12px;color:#cbd5e1;">
        <span style="color:#fbbf24;font-weight:700;font-size:11px;letter-spacing:0.04em;">INHABER</span>
        <span>David &amp; Sami</span>
      </div>
    `;

    overlay.append(box);
    document.body.append(overlay);

    const openOverlay = () => {
      updateMusicUi();
      overlay.style.display = 'flex';
    };
    const closeOverlay = () => {
      overlay.style.display = 'none';
    };

    openBtn.addEventListener('click', openOverlay);
    $('#settingsCloseBtn', box).addEventListener('click', closeOverlay);
    $('#settingsMusicToggle', box).addEventListener('click', toggleBgMusic);
    overlay.addEventListener('click', e => {
      if (e.target === overlay) closeOverlay();
    });
    addEventListener('keydown', e => {
      if (e.key === 'Escape' && overlay.style.display === 'flex') closeOverlay();
    });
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
    getAudioCtx(true);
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
      // RICHTIG: Highscore prüfen, Serie zurücksetzen, Emoji nervig + Nerven-Sound
      const fails = state.streak;
      const record = fails > state.best;
      if (record) state.best = fails;
      state.streak = 0;
      save();
      slot.classList.add('win');
      Anim.verdict('RICHTIG!', true);
      updateCompanion('annoyed', annoyedText(fails) + (record ? ' Neuer Highscore, übrigens.' : ''));
      playSound('win');
      playSound('annoyed');
      Anim.burst(x, y, true);
      renderHud(record ? 'best' : 'streak');
      setTimeout(newRound, 3200);
    } else {
      // FALSCH: Serie +1, Zahl sperren, Emoji lacht + klares Pixel-Lachen & genervt-Lachen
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
  setupSettingsUi();
  initAutoBgMusic();
  Anim.setMood('idle');
  renderHud();
  Anim.speak('Ich denke an eine Zahl. Viel Spaß beim Scheitern.');

  window.toggleBgMusic = toggleBgMusic;
})();
