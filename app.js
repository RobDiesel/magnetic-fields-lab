/* ==========================================================================
   Visualizing Magnetic Fields — Interactive Lesson Application Logic
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'magnetic_fields_lab_v1';

  const MODE_META = {
    bar: {
      badge: 'Experiment 01 · Single Bar Magnet (Dipole)',
      caption: '<strong>Dipole Field Pattern:</strong> Dense filings at both poles show maximum strength; curved loops connect North (red) to South (blue).'
    },
    repel: {
      badge: 'Experiment 02 · Like-Pole Repulsion',
      caption: '<strong>Like Poles Repel:</strong> Field lines bend away from each other, creating a distinct empty <em>null zone</em> in the center.'
    },
    attract: {
      badge: 'Experiment 03 · Opposite-Pole Attraction',
      caption: '<strong>Opposite Poles Attract:</strong> Strong, dense filing lines form a straight bridge connecting across the gap from North to South.'
    },
    wire: {
      badge: 'Experiment 04 · Current-Carrying Wire',
      caption: '<strong>Concentric Loops:</strong> Electric current creates circular magnetic field rings that weaken further away from the copper rod.'
    },
    solenoid: {
      badge: 'Experiment 05 · Solenoid (Coiled Wire)',
      caption: '<strong>Solenoid Electromagnet:</strong> Parallel, uniform field lines run inside the coil; outside, the pattern behaves just like a bar magnet!'
    }
  };

  const TERMS = [
    {
      id: 'dipole',
      label: 'Dipole (Bar Magnet)',
      def: 'A magnet with two opposite poles — North (red) and South (blue)',
      hint: 'Look at Experiment 01 on pages 2–4 of the PDF.'
    },
    {
      id: 'filings',
      label: 'Iron Filings',
      def: 'Tiny particles that become temporary magnets and align along the field',
      hint: 'They are sprinkled evenly over the white paper.'
    },
    {
      id: 'repulsion',
      label: 'Like-Pole Repulsion',
      def: 'Two North (or two South) poles bend lines away, leaving an empty center zone',
      hint: 'Try switching the simulator to Like Poles (Repel).'
    },
    {
      id: 'attraction',
      label: 'Opposite-Pole Attraction',
      def: 'North facing South creates dense straight filing bridges pulling across the gap',
      hint: 'Compare this to N–N in the simulator!'
    },
    {
      id: 'wire',
      label: 'Current-Carrying Wire',
      def: 'Forms concentric circular magnetic loops that weaken with distance',
      hint: 'Test the Straight Wire tab with Field Lines turned on.'
    },
    {
      id: 'solenoid',
      label: 'Solenoid (Coil)',
      def: 'Looped wire creating a strong uniform field inside and a dipole field outside',
      hint: 'Look at the orange-copper coiled tube in Experiment 05.'
    }
  ];

  const INITIAL_DEF_ORDER = ['attraction', 'solenoid', 'dipole', 'wire', 'repulsion', 'filings'];

  const DEFAULT_STATE = {
    step: 'main-lesson',
    doNowDone: false,
    matchingDone: false,
    exitDone: false,
    explored: ['bar'],
    matches: {},
    defOrder: [...INITIAL_DEF_ORDER],
    doNow: { dn1: '', dn2: '', prediction: '' },
    exitTicket: { et1: '', et2: '', cer: '', conf: '' }
  };

  let state = loadState();
  let matchCheck = null;
  let selectedTerm = null;
  let selectedDef = null;
  let sim = null;

  const $ = (id) => document.getElementById(id);

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_STATE));
      const p = JSON.parse(raw);
      return {
        ...JSON.parse(JSON.stringify(DEFAULT_STATE)),
        ...p,
        doNow: { ...DEFAULT_STATE.doNow, ...(p.doNow || {}) },
        exitTicket: { ...DEFAULT_STATE.exitTicket, ...(p.exitTicket || {}) }
      };
    } catch {
      return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-visible'), 2600);
  }

  function computePoints() {
    let pts = 0;
    if (state.doNowDone) pts += 40;
    // Exploring simulator modes: up to 40 pts (8 pts each for 5 modes)
    pts += Math.min(40, state.explored.length * 8);
    if (state.matchingDone) pts += 60;
    if (state.exitDone) pts += 60;
    return Math.min(200, pts);
  }

  function computeProgress() {
    let pct = 0;
    if (state.doNowDone) pct += 20;
    pct += Math.min(25, state.explored.length * 5);
    if (state.matchingDone) pct += 25;
    if (state.exitDone) pct += 30;
    return Math.min(100, pct);
  }

  function updateHUD(bump = false) {
    const pts = computePoints();
    const pct = computeProgress();
    $('ptsValue').textContent = `${pts} pts`;
    $('progressText').textContent = `${pct}%`;
    $('progressFill').style.width = `${pct}%`;
    $('progressBar').setAttribute('aria-valuenow', String(pct));

    if (bump) {
      const pill = $('ptsPill');
      pill.classList.remove('bump');
      void pill.offsetWidth;
      pill.classList.add('bump');
    }

    // Sidebar cards
    const map = {
      'do-now': { card: $('navDoNow'), badge: $('badgeDoNow'), done: state.doNowDone, idle: 'Start' },
      'main-lesson': { card: $('navMainLesson'), badge: $('badgeMainLesson'), done: state.matchingDone && state.explored.length >= 5, idle: 'Explore' },
      'exit-ticket': { card: $('navExitTicket'), badge: $('badgeExitTicket'), done: state.exitDone, idle: 'Review' }
    };
    Object.entries(map).forEach(([k, info]) => {
      info.card.classList.remove('is-active', 'is-completed');
      info.card.removeAttribute('aria-current');
      if (state.step === k) {
        info.card.classList.add('is-active');
        info.card.setAttribute('aria-current', 'step');
        info.badge.textContent = 'ACTIVE';
      } else if (info.done) {
        info.card.classList.add('is-completed');
        info.badge.textContent = '✓ Done';
      } else {
        info.badge.textContent = info.idle;
      }
    });

    // Explore checklist
    document.querySelectorAll('.explore-item').forEach((li) => {
      const ok = state.explored.includes(li.dataset.mode);
      li.classList.toggle('is-done', ok);
      li.querySelector('.explore-dot').textContent = ok ? '✓' : '';
    });

    $('doneBanner').classList.toggle('is-visible', state.exitDone);
    if (state.exitDone) {
      $('doneSummary').textContent = `Great job! You completed the lab and earned ${pts} / 200 points.`;
      $('exitHint').textContent = 'Lab Completed!';
    }
  }

  function switchStep(step) {
    state.step = step;
    document.querySelectorAll('.lesson-panel').forEach((p) => {
      p.classList.toggle('is-visible', p.id === `panel-${step}`);
    });
    updateHUD();
    saveState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (step === 'main-lesson') {
      requestAnimationFrame(() => {
        sim?.resizeCanvas();
        renderWires();
      });
    }
  }

  /* ========================================================================
     Simulator Wiring
     ======================================================================== */

  function selectSimMode(mode) {
    sim.setMode(mode);
    document.querySelectorAll('.sim-tab').forEach((tab) => {
      const active = tab.dataset.mode === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    $('simHudBadge').textContent = MODE_META[mode].badge;
    $('simCaption').innerHTML = MODE_META[mode].caption;

    // Show relevant parameter sliders per mode
    $('gapSliderBox').classList.toggle('is-hidden', mode !== 'repel' && mode !== 'attract');
    $('currentSliderBox').classList.toggle('is-hidden', mode !== 'wire' && mode !== 'solenoid');
    $('turnsSliderBox').classList.toggle('is-hidden', mode !== 'solenoid');

    const flipBtn = $('flipBtn');
    if (mode === 'repel') flipBtn.textContent = sim.polarityFlip ? 'Switch to N–N (Red)' : 'Switch to S–S (Blue)';
    else if (mode === 'wire' || mode === 'solenoid') flipBtn.textContent = 'Reverse Current';
    else flipBtn.textContent = 'Flip Polarity';
  }

  function initSimulator() {
    sim = new window.MagneticFieldSimulator($('fieldCanvas'), {
      onModeExplored: (mode) => {
        if (!state.explored.includes(mode)) {
          state.explored.push(mode);
          saveState();
          updateHUD(true);
          if (state.explored.length === 5) {
            showToast('All 5 magnetic field setups explored! (+40 pts)');
          }
        }
      },
      onProbeUpdate: (mT, off) => {
        $('probeReadout').textContent = off ? 'Compass |B|: 0.00 mT (OFF)' : `Compass |B|: ${mT} mT`;
      }
    });

    // Hydrate previously explored modes
    state.explored.forEach((m) => sim.explored.add(m));

    document.querySelectorAll('.sim-tab').forEach((tab) => {
      tab.addEventListener('click', () => selectSimMode(tab.dataset.mode));
    });

    document.querySelectorAll('.demo-card').forEach((card) => {
      card.addEventListener('click', () => {
        selectSimMode(card.dataset.loadMode);
        $('fieldCanvas').scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });

    document.querySelectorAll('.explore-item').forEach((li) => {
      li.addEventListener('click', () => {
        switchStep('main-lesson');
        selectSimMode(li.dataset.mode);
      });
    });

    $('sprinkleBtn').addEventListener('click', () => {
      sim.startSprinkle();
      showToast('Sprinkling iron filings evenly...');
    });
    $('tapBtn').addEventListener('click', () => {
      sim.tapPaper(1.2);
      showToast('Paper tapped — filings align along field lines!');
    });
    $('clearBtn').addEventListener('click', () => sim.clearFilings());
    $('flipBtn').addEventListener('click', () => {
      sim.polarityFlip = !sim.polarityFlip;
      sim.tapPaper(0.9);
      if (sim.mode === 'repel') {
        $('flipBtn').textContent = sim.polarityFlip ? 'Switch to N–N (Red)' : 'Switch to S–S (Blue)';
      }
    });

    $('toggleLinesBtn').addEventListener('click', (e) => {
      sim.showFieldLines = !sim.showFieldLines;
      e.currentTarget.classList.toggle('is-on', sim.showFieldLines);
    });
    $('toggleCompassBtn').addEventListener('click', (e) => {
      sim.showCompass = !sim.showCompass;
      e.currentTarget.classList.toggle('is-on', sim.showCompass);
    });
    $('togglePeekBtn').addEventListener('click', (e) => {
      sim.showPaperPeek = !sim.showPaperPeek;
      e.currentTarget.classList.toggle('is-on', sim.showPaperPeek);
    });

    $('densitySlider').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      $('densityVal').textContent = `${val.toLocaleString()} filings`;
      sim.setDensity(val);
    });
    $('gapSlider').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      $('gapVal').textContent = `${val} px`;
      sim.gap = val;
      sim.tapPaper(0.6);
    });
    $('currentSlider').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      $('currentVal').textContent = `${val}%`;
      sim.currentPct = val;
      if (val > 0) sim.tapPaper(0.45);
    });
    $('turnsSlider').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      $('turnsVal').textContent = `${val} turns`;
      sim.solenoidTurns = val;
      sim.tapPaper(0.5);
    });

    selectSimMode('bar');
  }

  /* ========================================================================
     Vocabulary Matching Game
     ======================================================================== */

  function renderMatchBoard() {
    const tCol = $('termsCol');
    const dCol = $('defsCol');
    tCol.innerHTML = '<div class="match-col-label">Terms</div>';
    dCol.innerHTML = '<div class="match-col-label">Observations / Definitions</div>';

    TERMS.forEach((t) => {
      const div = document.createElement('div');
      div.className = 'match-item match-term';
      div.dataset.termId = t.id;
      div.tabIndex = 0;
      div.setAttribute('role', 'button');
      div.innerHTML = `<span>${t.label}</span><button type="button" class="match-dot" aria-label="Connect ${t.label}" tabindex="-1"></button>`;
      div.addEventListener('pointerdown', (e) => startMatchDrag('term', t.id, e));
      div.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleMatchClick('term', t.id); }
      });
      tCol.appendChild(div);
    });

    state.defOrder.forEach((id) => {
      const t = TERMS.find((x) => x.id === id);
      if (!t) return;
      const div = document.createElement('div');
      div.className = 'match-item match-def';
      div.dataset.defId = t.id;
      div.tabIndex = 0;
      div.setAttribute('role', 'button');
      div.innerHTML = `<button type="button" class="match-dot" aria-label="Connect definition" tabindex="-1"></button><span>${t.def}</span>`;
      div.addEventListener('pointerdown', (e) => startMatchDrag('def', t.id, e));
      div.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleMatchClick('def', t.id); }
      });
      dCol.appendChild(div);
    });

    refreshMatchStyles();
    requestAnimationFrame(renderWires);
  }

  function dotCenter(side, id, boardRect) {
    const sel = side === 'term'
      ? `.match-term[data-term-id="${id}"] .match-dot`
      : `.match-def[data-def-id="${id}"] .match-dot`;
    const dot = $('matchBoard').querySelector(sel);
    if (!dot) return { x: 0, y: 0 };
    const r = dot.getBoundingClientRect();
    return { x: r.left - boardRect.left + r.width / 2, y: r.top - boardRect.top + r.height / 2 };
  }

  function bezier(a, b) {
    const dx = Math.max(38, Math.abs(b.x - a.x) * 0.55);
    const dir = b.x >= a.x ? 1 : -1;
    return `M ${a.x} ${a.y} C ${a.x + dx * dir} ${a.y}, ${b.x - dx * dir} ${b.y}, ${b.x} ${b.y}`;
  }

  function startMatchDrag(side, id, e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    const preview = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    preview.setAttribute('class', 'match-wire is-preview');

    const onMove = (ev) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) {
        moved = true;
        $('matchSvg').appendChild(preview);
      }
      if (moved) {
        const br = $('matchBoard').getBoundingClientRect();
        preview.setAttribute('d', bezier(dotCenter(side, id, br), { x: ev.clientX - br.left, y: ev.clientY - br.top }));
      }
    };

    const onUp = (ev) => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      preview.remove();
      if (moved) {
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        if (side === 'term') {
          const dc = el?.closest('.match-def');
          if (dc) connectMatch(id, dc.dataset.defId);
        } else {
          const tc = el?.closest('.match-term');
          if (tc) connectMatch(tc.dataset.termId, id);
        }
      } else {
        handleMatchClick(side, id);
      }
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  }

  function handleMatchClick(side, id) {
    if (side === 'term') {
      if (selectedDef) { connectMatch(id, selectedDef); selectedTerm = null; selectedDef = null; }
      else { selectedTerm = selectedTerm === id ? null : id; selectedDef = null; }
    } else {
      if (selectedTerm) { connectMatch(selectedTerm, id); selectedTerm = null; selectedDef = null; }
      else { selectedDef = selectedDef === id ? null : id; selectedTerm = null; }
    }
    refreshMatchStyles();
  }

  function connectMatch(termId, defId) {
    Object.keys(state.matches).forEach((t) => { if (state.matches[t] === defId) delete state.matches[t]; });
    state.matches[termId] = defId;
    matchCheck = null;
    $('matchFeedback').className = 'feedback-bar';
    saveState();
    refreshMatchStyles();
    renderWires();
  }

  function renderWires() {
    const svg = $('matchSvg');
    svg.innerHTML = '';
    const br = $('matchBoard').getBoundingClientRect();
    if (!br.width) return;

    Object.entries(state.matches).forEach(([tId, dId]) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      let cls = 'match-wire';
      if (matchCheck && tId in matchCheck) cls += matchCheck[tId] ? ' is-correct' : ' is-incorrect';
      p.setAttribute('class', cls);
      p.setAttribute('d', bezier(dotCenter('term', tId, br), dotCenter('def', dId, br)));
      p.addEventListener('click', () => {
        delete state.matches[tId];
        matchCheck = null;
        $('matchFeedback').className = 'feedback-bar';
        saveState();
        refreshMatchStyles();
        renderWires();
      });
      svg.appendChild(p);
    });
  }

  function refreshMatchStyles() {
    const count = Object.keys(state.matches).length;
    const badge = $('matchBadge');
    badge.textContent = state.matchingDone ? '6 / 6 correct ✓' : `${count} / 6 matched`;
    badge.style.background = state.matchingDone ? '#ecfdf5' : '#f1f5f9';
    badge.style.color = state.matchingDone ? '#065f46' : '#475569';

    document.querySelectorAll('.match-term').forEach((c) => {
      const id = c.dataset.termId;
      c.classList.remove('is-selected', 'is-connected', 'is-correct', 'is-incorrect');
      if (selectedTerm === id) c.classList.add('is-selected');
      if (state.matches[id]) c.classList.add('is-connected');
      if (matchCheck && id in matchCheck) c.classList.add(matchCheck[id] ? 'is-correct' : 'is-incorrect');
    });

    const usedDefs = new Set(Object.values(state.matches));
    document.querySelectorAll('.match-def').forEach((c) => {
      const id = c.dataset.defId;
      c.classList.remove('is-selected', 'is-connected', 'is-correct', 'is-incorrect');
      if (selectedDef === id) c.classList.add('is-selected');
      if (usedDefs.has(id)) c.classList.add('is-connected');
      if (matchCheck) {
        const linked = Object.keys(state.matches).find((t) => state.matches[t] === id);
        if (linked) c.classList.add(matchCheck[linked] ? 'is-correct' : 'is-incorrect');
      }
    });
  }

  function checkMatches() {
    const count = Object.keys(state.matches).length;
    const fb = $('matchFeedback');
    if (count < TERMS.length) {
      fb.className = 'feedback-bar is-visible is-info';
      fb.innerHTML = `<span>Connect all ${TERMS.length} pairs first (${count} connected so far).</span>`;
      return;
    }
    let okCount = 0;
    matchCheck = {};
    TERMS.forEach((t) => {
      const ok = state.matches[t.id] === t.id;
      matchCheck[t.id] = ok;
      if (ok) okCount++;
    });

    if (okCount === TERMS.length) {
      const was = state.matchingDone;
      state.matchingDone = true;
      saveState();
      refreshMatchStyles();
      renderWires();
      updateHUD(!was);
      fb.className = 'feedback-bar is-visible is-success';
      fb.innerHTML = `<span><strong>Perfect 6 / 6!</strong>${was ? '' : ' +60 pts earned!'}</span><button type="button" class="btn btn-success btn-sm" id="jumpExitBtn">Go to Exit Ticket →</button>`;
      $('jumpExitBtn')?.addEventListener('click', () => switchStep('exit-ticket'));
      if (!was) launchConfetti();
    } else {
      refreshMatchStyles();
      renderWires();
      fb.className = 'feedback-bar is-visible is-error';
      fb.innerHTML = `<span><strong>${okCount} / ${TERMS.length} correct.</strong> Click any dashed red wire to disconnect and try again.</span>`;
    }
  }

  /* ========================================================================
     Do Now & Exit Ticket
     ======================================================================== */

  function hydrateForms() {
    ['dn1', 'dn2', 'et1', 'et2'].forEach((n) => {
      const val = n.startsWith('dn') ? state.doNow[n] : state.exitTicket[n];
      document.querySelectorAll(`input[name="${n}"]`).forEach((r) => {
        r.checked = r.value === val;
        r.closest('.opt-item').classList.toggle('is-selected', r.checked);
      });
    });
    $('dnPrediction').value = state.doNow.prediction || '';
    $('etCer').value = state.exitTicket.cer || '';
    document.querySelectorAll('.conf-btn').forEach((b) => {
      b.classList.toggle('is-selected', b.dataset.level === state.exitTicket.conf);
    });
  }

  function bindForms() {
    document.querySelectorAll('input[type="radio"]').forEach((r) => {
      r.addEventListener('change', () => {
        document.querySelectorAll(`input[name="${r.name}"]`).forEach((x) => {
          x.closest('.opt-item').classList.toggle('is-selected', x.checked);
        });
        if (r.name.startsWith('dn')) state.doNow[r.name] = r.value;
        else state.exitTicket[r.name] = r.value;
        saveState();
      });
    });

    $('dnPrediction').addEventListener('input', (e) => { state.doNow.prediction = e.target.value; saveState(); });
    $('etCer').addEventListener('input', (e) => { state.exitTicket.cer = e.target.value; saveState(); });

    document.querySelectorAll('.conf-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.exitTicket.conf = btn.dataset.level;
        document.querySelectorAll('.conf-btn').forEach((b) => b.classList.toggle('is-selected', b === btn));
        saveState();
      });
    });

    $('submitDoNowBtn').addEventListener('click', () => {
      const ok1 = state.doNow.dn1 === 'b';
      const ok2 = state.doNow.dn2 === 'b';
      const ok3 = (state.doNow.prediction || '').trim().length >= 10;

      setFb('fb-dn1', ok1, 'Correct! Filings pack tightly at both poles where magnetic strength is greatest.', 'Hint: look at where the field is strongest on a bar magnet.');
      setFb('fb-dn2', ok2, 'Correct! Two North poles repel, pushing filings outward from the center.', 'Think about pushing two identical magnet poles together.');
      setFb('fb-dn3', ok3, 'Great prediction! Load the Solenoid tab in Step 2 to test it.', 'Write at least one short sentence describing what shape you predict.');

      if (ok1 && ok2 && ok3) {
        const was = state.doNowDone;
        state.doNowDone = true;
        saveState();
        updateHUD(!was);
        showToast(was ? 'Do Now saved!' : 'Do Now Complete! +40 pts');
      }
    });

    $('goToMainBtn').addEventListener('click', () => switchStep('main-lesson'));
    $('backToSimBtn').addEventListener('click', () => {
      switchStep('main-lesson');
      selectSimMode('solenoid');
    });

    $('submitExitBtn').addEventListener('click', () => {
      const ok1 = state.exitTicket.et1 === 'b';
      const ok2 = state.exitTicket.et2 === 'a';
      const cer = (state.exitTicket.cer || '').toLowerCase();
      const ok3 = cer.length >= 24 && /(dense|dense|closer|pole|strong|weak|align|loop|circle|curve|line|uniform|empty|null)/.test(cer);

      setFb('fb-et1', ok1, 'Correct! N–N creates an empty null zone, while N–S forms dense straight bridges.', 'Compare the center gap between Like Poles vs Opposite Poles in the simulator.');
      setFb('fb-et2', ok2, 'Correct! Inside the solenoid the field is uniform & parallel; outside it matches a bar magnet dipole!', 'Check the Solenoid tab with Field Lines turned on.');
      setFb('fb-et3', ok3, 'Strong CER explanation connecting iron-filing alignment (shape) and density (strength)!', 'Mention both how filings align (shape) and where they pack closely (strength).');

      if (ok1 && ok2 && ok3) {
        const was = state.exitDone;
        state.exitDone = true;
        saveState();
        updateHUD(!was);
        if (!was) { launchConfetti(); showToast('Lab Complete! +60 pts'); }
        $('doneBanner').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  function setFb(id, ok, good, bad) {
    const el = $(id);
    el.className = `q-fb is-visible ${ok ? 'is-correct' : 'is-incorrect'}`;
    el.textContent = ok ? good : bad;
  }

  /* ========================================================================
     Modals & Confetti
     ======================================================================== */

  function bindModals() {
    $('openPrintablesBtn').addEventListener('click', () => $('printablesModal').classList.add('is-open'));
    $('openHelpBtn').addEventListener('click', () => $('helpModal').classList.add('is-open'));

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => $(btn.dataset.close).classList.remove('is-open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('is-open'); });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.querySelectorAll('.modal-backdrop.is-open').forEach((m) => m.classList.remove('is-open'));
    });

    $('resetAllBtn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      matchCheck = null;
      selectedTerm = null;
      selectedDef = null;
      sim.explored = new Set(['bar']);
      hydrateForms();
      renderMatchBoard();
      document.querySelectorAll('.q-fb').forEach((f) => { f.className = 'q-fb'; f.textContent = ''; });
      $('matchFeedback').className = 'feedback-bar';
      $('helpModal').classList.remove('is-open');
      switchStep('do-now');
      showToast('Progress reset!');
    });
  }

  function launchConfetti() {
    const layer = $('confettiLayer');
    const colors = ['#dc2626', '#2563eb', '#f59e0b', '#10b981', '#0f172a', '#60a5fa'];
    for (let i = 0; i < 42; i++) {
      const p = document.createElement('div');
      p.style.cssText = `
        position:absolute;top:-12px;left:${10 + Math.random() * 80}%;
        width:${6 + Math.random() * 6}px;height:${4 + Math.random() * 5}px;
        background:${colors[i % colors.length]};border-radius:2px;
        transform:rotate(${Math.random() * 360}deg);opacity:1;
        transition:top ${1.4 + Math.random() * 1}s cubic-bezier(.22,1,.36,1),
                   transform ${1.4 + Math.random() * 1}s cubic-bezier(.22,1,.36,1),
                   opacity .5s ease 1.2s;
      `;
      layer.appendChild(p);
      requestAnimationFrame(() => {
        p.style.top = `${70 + Math.random() * 35}%`;
        p.style.transform = `translateX(${(Math.random() - 0.5) * 180}px) rotate(${360 + Math.random() * 480}deg)`;
        p.style.opacity = '0';
      });
      setTimeout(() => p.remove(), 2500);
    }
  }

  /* ========================================================================
     Init
     ======================================================================== */

  function init() {
    document.querySelectorAll('.step-card').forEach((btn) => {
      btn.addEventListener('click', () => switchStep(btn.dataset.step));
    });
    $('brandHomeLink').addEventListener('click', (e) => { e.preventDefault(); switchStep('main-lesson'); });

    $('checkMatchBtn').addEventListener('click', checkMatches);
    $('hintMatchBtn').addEventListener('click', () => {
      const missing = TERMS.find((t) => state.matches[t.id] !== t.id);
      if (!missing) return showToast('All 6 pairs are already correct!');
      const fb = $('matchFeedback');
      fb.className = 'feedback-bar is-visible is-info';
      fb.innerHTML = `<span><strong>Hint for ${missing.label}:</strong> ${missing.hint}</span>`;
    });
    $('resetMatchBtn').addEventListener('click', () => {
      state.matches = {};
      state.matchingDone = false;
      matchCheck = null;
      $('matchFeedback').className = 'feedback-bar';
      saveState();
      refreshMatchStyles();
      renderWires();
      updateHUD();
    });

    initSimulator();
    hydrateForms();
    renderMatchBoard();
    bindForms();
    bindModals();

    if (state.matchingDone) {
      matchCheck = {};
      TERMS.forEach((t) => { matchCheck[t.id] = state.matches[t.id] === t.id; });
      refreshMatchStyles();
    }

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => renderWires()).observe($('matchBoard'));
    }
    window.addEventListener('resize', renderWires);

    switchStep(state.step);
  }

  init();
})();
