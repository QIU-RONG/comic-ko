import { loadCoreAssets, ensureMatchAssets, hasMatchAssets } from './assets.js';
import {
  DIFFICULTY_ORDER,
  DIFFICULTY_LABELS,
  ARCADE_RIVAL_MAP,
  buildArcadeLadder,
  computeArcadeGrade,
} from './arcade.js';
import { SoundEngine } from './audio.js';
import { PREVENT_DEFAULT_CODES } from './constants.js';
import { ComicKoGame } from './game.js';
import { ROSTER, ROSTER_ORDER } from './roster.js';
import { getHeroTrials } from './trials.js';
import {
  loadSettings,
  saveSettings,
  loadRecords,
  resetRecords,
  recordMatchResult,
  recordArcadeClear,
  recordTrialComplete,
} from './storage.js';

const $ = (id) => document.getElementById(id);

function renderStatBars(containerId, ratings, brightColor) {
  const el = $(containerId);
  if (!el || !ratings) return;
  const rows = [
    ['力量', ratings.power],
    ['速度', ratings.speed],
    ['距离', ratings.range],
  ];
  el.innerHTML = rows.map(([label, val]) => {
    const pct = Math.max(0, Math.min(100, (val / 5) * 100));
    return `
      <div class="stat-row">
        <div class="stat-meta"><span>${label}</span><b>${val}</b></div>
        <div class="stat-line-track"><div class="stat-line-fill" style="width:${pct}%;background:${brightColor}"></div></div>
      </div>
    `;
  }).join('');
}

async function bootstrap() {
  const canvas = $('game-canvas');
  const ctx = canvas.getContext('2d');
  const sound = new SoundEngine();
  const qaParams = new URLSearchParams(window.location.search);
  const isQa = qaParams.get('qa') === '1';
  const loadingOverlay = $('loading-overlay');
  const loadingLabel = $('loading-label');
  const loadingBarFill = $('loading-bar-fill');
  const loadingBarTrack = loadingOverlay?.querySelector('.loading-bar-track');
  const loadingPct = $('loading-pct');
  const prefersReducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let loadingFadeTimer = 0;

  const updateLoadingProgress = (loaded, total, label = null) => {
    const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 100;
    if (label && loadingLabel) loadingLabel.textContent = label;
    if (loadingBarFill) loadingBarFill.style.width = `${pct}%`;
    if (loadingBarTrack) loadingBarTrack.setAttribute('aria-valuenow', String(pct));
    if (loadingPct) loadingPct.textContent = `${pct}%`;
  };

  const showLoadingOverlay = (label) => {
    if (!loadingOverlay) return;
    clearTimeout(loadingFadeTimer);
    loadingFadeTimer = 0;
    updateLoadingProgress(0, 1, label);
    loadingOverlay.classList.remove('hidden', 'fade-out');
  };

  const hideLoadingOverlay = (immediate = false) => {
    if (!loadingOverlay) return;
    clearTimeout(loadingFadeTimer);
    loadingFadeTimer = 0;
    if (immediate || isQa || prefersReducedMotion()) {
      loadingOverlay.classList.remove('fade-out');
      loadingOverlay.classList.add('hidden');
      return;
    }
    loadingOverlay.classList.add('fade-out');
    loadingFadeTimer = setTimeout(() => {
      loadingOverlay.classList.add('hidden');
      loadingOverlay.classList.remove('fade-out');
      loadingFadeTimer = 0;
    }, 280);
  };

  const assets = await loadCoreAssets(ctx, (loaded, total) =>
    updateLoadingProgress(loaded, total, '正在装订漫画…')
  );
  hideLoadingOverlay(isQa);

  let selectedMode = 'arcade';
  let menuIdx = 0;
  let pickPhase = 'p1'; // p1 | p2 | ready
  let p1Team = ['blaze'];
  let p2Team = ['vexa'];
  let p1AltPalette = false;
  let p2AltPalette = false;
  let arcadeRun = null;
  let hoverId = 'blaze';
  let lastP1PreviewId = null;
  let lastP2PreviewId = null;
  let touchForced = false;
  let savedHistoryMode = 'off';
  let matchLoadingLock = false;

  const touchControlsEl = $('touch-controls');
  const touchSuperBtn = touchControlsEl?.querySelector('.act-super');
  const stickEl = $('touch-stick');
  const knobEl = $('touch-stick-knob');
  const touchActionBtns = Array.from(document.querySelectorAll('.touch-actions .act-btn'));
  let stickPointerId = null;
  const STICK_DEADZONE = 16;
  const STICK_MAX_R = 43;

  function setStickDirs(left, right, up, down) {
    if (!game?.inputP1) return;
    game.inputP1.setVirtual('left', left);
    game.inputP1.setVirtual('right', right);
    game.inputP1.setVirtual('up', up);
    game.inputP1.setVirtual('down', down);
  }

  function resetStick() {
    stickPointerId = null;
    if (knobEl) knobEl.style.transform = 'translate(0, 0)';
    setStickDirs(false, false, false, false);
  }

  function releaseAllTouchInputs() {
    resetStick();
    touchActionBtns.forEach((btn) => {
      btn.classList.remove('pressed');
      if (game?.inputP1 && btn.dataset.act) {
        game.inputP1.setVirtual(btn.dataset.act, false);
      }
    });
  }

  function syncTouchState(heroId, superReady) {
    if (touchControlsEl && heroId) touchControlsEl.dataset.hero = heroId;
    if (touchSuperBtn) touchSuperBtn.classList.toggle('is-super-ready', Boolean(superReady));
  }

  let transitionLock = false;
  function runPanelTransition(onMidpoint) {
    if (transitionLock) return;
    const el = $('comic-transition');
    if (!el) {
      try { onMidpoint?.(); } catch (err) { console.error(err); }
      return;
    }
    const reduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const midMs = reduced ? 60 : 160;
    const totalMs = reduced ? 120 : 320;
    transitionLock = true;
    updateTouchVisibility();
    el.classList.remove('hidden', 'is-playing');
    void el.offsetWidth;
    el.classList.add('is-playing');
    setTimeout(() => {
      try { onMidpoint?.(); } catch (err) { console.error(err); }
    }, midMs);
    setTimeout(() => {
      el.classList.remove('is-playing');
      el.classList.add('hidden');
      transitionLock = false;
      updateTouchVisibility();
    }, totalMs);
  }

  const game = new ComicKoGame(canvas, assets, sound, {
    onStateSync: syncMenuControls,
    onMatchEnd: (info) => runPanelTransition(() => showResultScreen(info)),
    onTouchState: syncTouchState,
    onTrialUpdate: renderTrialHud,
  });

  // 启动恢复本地持久化设置（静音初始化不触发 UI 音效）
  const savedSettings = loadSettings();
  game.setDifficulty(savedSettings.difficulty);
  game.applyVisualSettings({
    shakeLevel: savedSettings.shakeLevel,
    reduceFlash: savedSettings.reduceFlash,
  });
  if (savedSettings.muted !== sound.muted) sound.toggleMute();
  sound.setBgmPreference?.(savedSettings.bgmTrack || 'auto');
  sound.setBgmVolume?.(savedSettings.bgmVolume);
  sound.setSfxVolume?.(savedSettings.sfxVolume);
  touchForced = Boolean(savedSettings.touchForced);
  savedHistoryMode = savedSettings.historyMode;

  // 在任意首次/恢复的同步用户手势内立即解锁 AudioContext，避免 setTimeout 过渡脱离手势栈导致静音
  const unlockAudioOnGesture = () => {
    if (!sound.ctx || sound.ctx.state !== 'running') {
      sound.unlock();
    }
  };
  window.addEventListener('pointerdown', unlockAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('keydown', unlockAudioOnGesture, { capture: true, passive: true });

  window.__COMIC_KO__ = {
    getState: () => ({
      screen: game.screen,
      mode: game.mode,
      phase: game.phase,
      historyMode: game.historyMode,
      showHitboxes: game.showHitboxes,
      p1: { id: game.p1.charId, hp: game.p1.hp, meter: game.p1.superMeter, x: Math.round(game.p1.x), combo: game.p1.comboCount },
      p2: { id: game.p2.charId, hp: game.p2.hp, meter: game.p2.superMeter, x: Math.round(game.p2.x), combo: game.p2.comboCount },
      cutinActive: game.cutin.active,
    }),
    get qaInfo() {
      return game._qaInfo;
    },
    runQaScenario: (opts) => game.runQaScenario(opts),
    runQaStateScenario: (opts) => game.runQaStateScenario(opts),
    fillMeters: () => game.fillMeters(),
  };

  // 出招表改为进入 #pause-view-moves 时由 renderMovesTab() 动态渲染

  // 标题菜单高亮与键盘导航
  const menuItems = Array.from(document.querySelectorAll('#arcade-menu .title-menu-item'));
  const menuDescEl = $('menu-desc');
  let escHintShown = false;
  let escHintTimer = 0;

  function setMenuIndex(idx, moveFocus = false) {
    menuIdx = (idx + menuItems.length) % menuItems.length;
    menuItems.forEach((btn, i) => btn.classList.toggle('active', i === menuIdx));
    if (menuDescEl && menuItems[menuIdx]) {
      menuDescEl.textContent = menuItems[menuIdx].dataset.desc || '';
    }
    if (moveFocus) {
      menuItems[menuIdx]?.focus({ preventScroll: true });
      return;
    }
    const active = document.activeElement;
    if (active && active.closest && active.closest('#screen-title') && active !== menuItems[menuIdx]) {
      active.blur();
    }
  }
  menuItems.forEach((btn, i) => {
    btn.addEventListener('pointermove', () => {
      if (menuIdx !== i) {
        setMenuIndex(i);
        sound.playUi('click');
      }
    });
    btn.addEventListener('mouseenter', () => {
      if (menuIdx !== i) {
        setMenuIndex(i);
        sound.playUi('click');
      }
    });
    btn.addEventListener('focus', () => {
      setMenuIndex(i);
    });
    btn.addEventListener('click', () => {
      sound.unlock();
      runPanelTransition(() => openSelect(btn.dataset.mode));
    });
  });

  function setPauseTitleMode(on) {
    $('screen-pause').classList.toggle('title-guide-mode', Boolean(on));
  }

  function goTitle() {
    sound.stopBgm();
    game.screen = 'title';
    game.paused = false;
    setPauseTitleMode(false);
    showOverlay('screen-title');
  }

  function maybeShowEscHint() {
    const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (escHintShown || isCoarse || touchForced) return;
    escHintShown = true;
    const hint = $('esc-pause-hint');
    if (!hint) return;
    clearTimeout(escHintTimer);
    hint.classList.remove('hidden', 'fade-out');
    escHintTimer = setTimeout(() => {
      hint.classList.add('fade-out');
      escHintTimer = setTimeout(() => hint.classList.add('hidden'), 420);
    }, 2400);
  }

  function replayCutoutAnim(el) {
    el.classList.remove('is-entering');
    void el.offsetWidth;
    el.classList.add('is-entering');
  }

  function getOpponentShortLabel() {
    if (selectedMode === 'arcade') return '宿敌首领';
    return selectedMode === '1v1_pvp' ? '2P' : selectedMode === 'training' ? '木桩' : '电脑';
  }

  // 双侧透明半身像对峙预览（含 B8 首发锁定 & 160ms 移入淡入）
  function updateDuelPreview() {
    const p1Id = pickPhase === 'ready'
      ? (p1Team[0] || 'blaze')
      : pickPhase === 'p1'
        ? (hoverId || p1Team[p1Team.length - 1] || 'blaze')
        : (p1Team[0] || 'blaze');
    const p2Id = selectedMode === 'arcade'
      ? (ARCADE_RIVAL_MAP[p1Id] || ROSTER_ORDER.find((x) => x !== p1Id) || 'kage')
      : pickPhase === 'ready'
        ? (p2Team[0] || ROSTER_ORDER.find((x) => x !== p1Id) || 'vexa')
        : pickPhase === 'p2'
          ? (hoverId || p2Team[p2Team.length - 1] || 'vexa')
          : (p2Team[0] || ROSTER_ORDER.find((x) => x !== p1Id) || 'vexa');

    const c1 = ROSTER[p1Id];
    const c2 = ROSTER[p2Id];
    if (c1) {
      const ui1 = (p1AltPalette && c1.altPalette?.ui) || c1.ui || { base: c1.colors.primary, bright: c1.colors.secondary };
      const p1Art = $('p1-art');
      if (lastP1PreviewId !== p1Id) {
        p1Art.src = `assets/ui/${p1Id}_cutout.png`;
        replayCutoutAnim(p1Art);
        lastP1PreviewId = p1Id;
      }
      $('p1-zh-name').textContent = c1.name;
      $('p1-arch').textContent = c1.shortArch || c1.archetype;
      $('duel-p1').style.background = ui1.base;
      renderStatBars('p1-stats', c1.ratings, ui1.bright);
      $('btn-select-start').style.background = ui1.base;
      const p1Dot = $('p1-palette-dot');
      const p1PalName = $('p1-palette-name');
      const p1PalBtn = $('btn-p1-palette');
      if (p1Dot) p1Dot.style.background = p1AltPalette ? (c1.altPalette?.swatch || ui1.base) : (c1.ui?.base || c1.colors.primary);
      if (p1PalName) p1PalName.textContent = p1AltPalette ? (c1.altPalette?.name || '2P色') : '原色';
      if (p1PalBtn) p1PalBtn.classList.toggle('is-alt', p1AltPalette);
    }
    if (c2) {
      const isArcadeBossPreview = selectedMode === 'arcade';
      const effP2Alt = isArcadeBossPreview ? true : ((p1Id === p2Id && p2AltPalette === p1AltPalette) ? !p1AltPalette : p2AltPalette);
      const ui2 = (effP2Alt && c2.altPalette?.ui) || c2.ui || { base: c2.colors.primary, bright: c2.colors.secondary };
      const p2Art = $('p2-art');
      if (lastP2PreviewId !== p2Id) {
        p2Art.src = `assets/ui/${p2Id}_cutout.png`;
        replayCutoutAnim(p2Art);
        lastP2PreviewId = p2Id;
      }
      $('p2-zh-name').textContent = isArcadeBossPreview ? `觉醒${c2.name}` : c2.name;
      $('p2-arch').textContent = isArcadeBossPreview ? '四关连战 · 终极首领' : (c2.shortArch || c2.archetype);
      $('duel-p2').style.background = ui2.base;
      renderStatBars('p2-stats', c2.ratings, ui2.bright);
      const p2Dot = $('p2-palette-dot');
      const p2PalName = $('p2-palette-name');
      const p2PalBtn = $('btn-p2-palette');
      if (p2PalBtn) p2PalBtn.classList.toggle('hidden', isArcadeBossPreview);
      if (p2Dot) p2Dot.style.background = effP2Alt ? (c2.altPalette?.swatch || ui2.base) : (c2.ui?.base || c2.colors.primary);
      if (p2PalName) p2PalName.textContent = effP2Alt ? (c2.altPalette?.name || '2P色') : '原色';
      if (p2PalBtn) p2PalBtn.classList.toggle('is-alt', effP2Alt);
    }
  }

  function renderTeamPlates(containerId, team, count, show) {
    const el = $(containerId);
    el.classList.toggle('hidden', !show);
    if (!show) return;
    el.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const id = team[i];
      const div = document.createElement('div');
      div.className = id ? 'team-slot filled' : 'team-slot';
      div.innerHTML = id
        ? `<img src="assets/ui/${id}_face.jpg" alt="${ROSTER[id].name}" /><b>${i + 1}</b>`
        : `${i + 1}`;
      el.appendChild(div);
    }
  }

  const cardsEl = $('fighter-cards');
  function blurSelectFocus() {
    const active = document.activeElement;
    if (active && active.closest && active.closest('#screen-select')) {
      active.blur();
    }
  }

  function syncCursorHighlight() {
    cardsEl.querySelectorAll('.roster-cell').forEach((cell) => {
      cell.classList.toggle('is-cursor', pickPhase !== 'ready' && cell.dataset.id === hoverId);
    });
  }

  function renderSelectUI() {
    const isTeam = selectedMode === '3v3_ai';
    const isArcade = selectedMode === 'arcade';
    const needCount = isTeam ? 3 : 1;
    const oppTag = getOpponentShortLabel();
    const arcadeBests = loadRecords().arcadeBestByHero || {};

    $('select-mode-title').textContent =
      isArcade ? '街机闯关' :
      selectedMode === '3v3_ai' ? '3V3 车轮战' :
      selectedMode === '1v1_pvp' ? '双人对战' :
      selectedMode === 'training' ? '训练场' : '1V1 对战';

    $('p2-side-tag').textContent = oppTag;

    if (pickPhase === 'ready') {
      $('select-hint').textContent = isArcade ? '按 Enter 开启四关闯关' : '按 Enter 开战';
    } else if (pickPhase === 'p1') {
      if (isTeam) $('select-hint').textContent = `选择第 ${p1Team.length + 1} 位出战角色`;
      else if (isArcade) $('select-hint').textContent = '选择你的闯关角色';
      else $('select-hint').textContent = selectedMode === '1v1_pvp' ? '1P 选择角色' : '选择你的角色';
    } else {
      $('select-hint').textContent = selectedMode === '1v1_pvp' ? '2P 选择角色' : '选择对手';
    }

    cardsEl.innerHTML = '';
    cardsEl.classList.toggle('is-ready', pickPhase === 'ready');
    for (const id of ROSTER_ORDER) {
      const c = ROSTER[id];
      const ui = c.ui || { base: c.colors.primary, bright: c.colors.secondary };
      const p1Ord = p1Team.indexOf(id);
      const p2Ord = isArcade ? -1 : p2Team.indexOf(id);
      const cell = document.createElement('div');
      cell.className = 'roster-cell';
      cell.dataset.id = id;
      cell.style.setProperty('--p2-tag-color', ui.bright);
      if (pickPhase !== 'ready' && id === hoverId) cell.classList.add('is-cursor');
      if (p1Ord !== -1) cell.classList.add('selected-p1');
      if (p2Ord !== -1) cell.classList.add('selected-p2');

      const p1Badge = p1Ord !== -1 ? `<span class="cell-tag-p1">1P${isTeam ? `·${p1Ord + 1}` : ''}</span>` : '';
      const p2Badge = p2Ord !== -1 ? `<span class="cell-tag-p2">${oppTag}${isTeam ? `·${p2Ord + 1}` : ''}</span>` : '';
      const bestGrade = arcadeBests[id]?.bestGrade;
      const gradeBadge = bestGrade ? `<span class="cell-grade-badge grade-${bestGrade}" title="街机最高评级 ${bestGrade}">${bestGrade}</span>` : '';
      cell.innerHTML = `
        <div class="roster-thumb">
          <img src="assets/ui/${id}_face.jpg" alt="${c.name}" />
          ${p1Badge}
          ${p2Badge}
          ${gradeBadge}
        </div>
        <span class="roster-cell-name">${c.name}</span>
      `;
      const onHover = () => {
        blurSelectFocus();
        if (pickPhase === 'ready' || hoverId === id) return;
        hoverId = id;
        syncCursorHighlight();
        updateDuelPreview();
        sound.playUi('click');
      };
      cell.addEventListener('pointermove', onHover);
      cell.addEventListener('mouseenter', onHover);
      cell.addEventListener('click', () => {
        blurSelectFocus();
        if (pickPhase === 'ready') return;
        sound.unlock();
        sound.playUi('click');
        hoverId = id;
        handleCardPick(id, needCount);
      });
      cardsEl.appendChild(cell);
    }

    renderTeamPlates('p1-team-plates', p1Team, needCount, isTeam);
    renderTeamPlates('p2-team-plates', p2Team, needCount, isTeam);
    updateDuelPreview();

    const ready = pickPhase === 'ready' && p1Team.length === needCount && (isArcade || p2Team.length === needCount);
    $('btn-select-start').classList.toggle('hidden', !ready);
  }

  function handleCardPick(id, needCount) {
    if (pickPhase === 'p1') {
      if (selectedMode === '3v3_ai' && p1Team.includes(id)) return;
      p1Team.push(id);
      if (p1Team.length >= needCount) {
        if (selectedMode === 'arcade') {
          p2Team = [ARCADE_RIVAL_MAP[id] || ROSTER_ORDER.find((x) => x !== id) || 'kage'];
          pickPhase = 'ready';
        } else if (selectedMode === '3v3_ai') {
          const pool = [...new Set(ROSTER_ORDER.filter((x) => !p1Team.includes(x)).concat(ROSTER_ORDER))];
          p2Team = pool.slice(0, 3);
          pickPhase = 'ready';
        } else {
          // B5：1V1、训练与双人模式均进入“选择对手 / 2P 选择”阶段
          pickPhase = 'p2';
          hoverId = ROSTER_ORDER.find((x) => x !== p1Team[0]) || 'vexa';
        }
      } else if (selectedMode === '3v3_ai') {
        hoverId = ROSTER_ORDER.find((x) => !p1Team.includes(x)) || hoverId;
      }
    } else if (pickPhase === 'p2') {
      p2Team.push(id);
      if (p2Team.length >= needCount) pickPhase = 'ready';
    }
    renderSelectUI();
  }

  function undoSelectStep() {
    if (pickPhase === 'ready') {
      if (selectedMode === '3v3_ai' || selectedMode === 'arcade') {
        const last = p1Team.pop();
        p2Team = [];
        pickPhase = 'p1';
        if (last) hoverId = last;
      } else {
        const last = p2Team.pop();
        pickPhase = 'p2';
        if (last) hoverId = last;
      }
    } else if (pickPhase === 'p2') {
      const prev = p1Team[0];
      p1Team = [];
      pickPhase = 'p1';
      if (prev) hoverId = prev;
    } else if (p1Team.length > 0) {
      const last = p1Team.pop();
      if (last) hoverId = last;
    } else {
      sound.playUi('back');
      goTitle();
      return;
    }
    sound.playUi('back');
    renderSelectUI();
  }

  function showOverlay(id) {
    ['screen-title', 'screen-select', 'screen-pause', 'screen-result'].forEach((sid) => {
      $(sid).classList.toggle('hidden', sid !== id);
    });
    const inFight = id === null;
    if (!inFight) {
      $('esc-pause-hint')?.classList.add('hidden');
      $('trial-hud')?.classList.add('hidden');
    } else if (game?.mode === 'training' && game.trials?.active) {
      renderTrialHud(game.trials.getSnapshot());
    }
    updateTouchVisibility();
    if (inFight) canvas.focus();
  }

  function openSelect(mode) {
    game.screen = 'select';
    game.paused = false;
    selectedMode = mode;
    p1Team = [];
    p2Team = [];
    p1AltPalette = false;
    p2AltPalette = false;
    pickPhase = 'p1';
    hoverId = 'blaze';
    lastP1PreviewId = null;
    lastP2PreviewId = null;
    sound.unlock();
    sound.playUi('confirm');
    sound.startBgm('select');
    renderSelectUI();
    showOverlay('screen-select');
  }

  async function prepareMatchAndStart(mode, t1, t2, useTransition = true, matchOptions = null) {
    if (transitionLock || matchLoadingLock) return;
    const team1 = [...t1];
    const team2 = [...t2];
    const needed = [...new Set([...team1, ...team2])];
    const opts = matchOptions || {};

    const startNow = () => {
      game.startMatch(mode, team1, team2, {
        p1AltPalette: opts.p1AltPalette ?? p1AltPalette,
        p2AltPalette: opts.p2AltPalette ?? p2AltPalette,
        aiDifficulty: opts.aiDifficulty,
        arcadeStage: opts.arcadeStage || null,
      });
      if (mode !== 'training') {
        game.historyMode = savedHistoryMode;
      }
      showOverlay(null);
      if (useTransition) maybeShowEscHint();
    };

    if (!hasMatchAssets(assets, needed)) {
      matchLoadingLock = true;
      updateTouchVisibility();
      showLoadingOverlay('角色入场加载中…');
      try {
        await ensureMatchAssets(assets, needed, (loaded, total) => {
          updateLoadingProgress(loaded, total, '角色入场加载中…');
        });
      } catch (err) {
        console.error('角色资源加载失败:', err);
        hideLoadingOverlay(true);
        matchLoadingLock = false;
        updateTouchVisibility();
        return;
      }
      matchLoadingLock = false;
      startNow();
      hideLoadingOverlay(false);
      return;
    }

    if (useTransition) {
      runPanelTransition(startNow);
    } else {
      startNow();
    }
  }

  function startNewArcadeRun(heroId, useTransition = true) {
    const stages = buildArcadeLadder(heroId, game.difficulty);
    arcadeRun = {
      heroId,
      baseDifficulty: game.difficulty,
      stages,
      stageIdx: 0,
      continuesUsed: 0,
      perfectRounds: 0,
      hpRatioSum: 0,
      maxCombo: 0,
      totalTimeSec: 0,
      finished: false,
      lastStageWon: false,
    };
    startCurrentArcadeStage(useTransition);
  }

  function startCurrentArcadeStage(useTransition = true) {
    if (!arcadeRun) return;
    const stage = arcadeRun.stages[arcadeRun.stageIdx];
    if (!stage) return;
    p1Team = [arcadeRun.heroId];
    p2Team = [stage.opponentId];
    prepareMatchAndStart('arcade', p1Team, p2Team, useTransition, {
      p1AltPalette,
      p2AltPalette: Boolean(stage.useAltPalette),
      aiDifficulty: stage.difficulty,
      arcadeStage: stage,
    });
  }

  function launchSelectedMatch() {
    if (transitionLock || matchLoadingLock) return;
    sound.unlock();
    if (selectedMode === 'arcade') {
      if (p1Team.length < 1) return;
      sound.playUi('confirm');
      startNewArcadeRun(p1Team[0], true);
      return;
    }
    arcadeRun = null;
    const needCount = selectedMode === '3v3_ai' ? 3 : 1;
    if (p1Team.length < needCount || p2Team.length < needCount) return;
    sound.playUi('confirm');
    prepareMatchAndStart(selectedMode, p1Team, p2Team, true);
  }

  function isTouchMode() {
    const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return Boolean(isCoarse || touchForced);
  }

  function renderTrialHud(snapshot) {
    const hudEl = $('trial-hud');
    if (!hudEl) return;
    const show = Boolean(snapshot?.active && snapshot?.trial && game.screen === 'fight' && !game.paused && game.mode === 'training');
    hudEl.classList.toggle('hidden', !show);
    if (!show) return;

    const { trial, trialIdx, totalTrials, stepIdx, cleared, justCleared } = snapshot;
    if (justCleared && trial?.id) {
      recordTrialComplete(trial.id);
    }
    const completedMap = loadRecords().trialsCompleted || {};
    const heroName = ROSTER[trial.heroId]?.name || '';
    $('trial-hud-badge').textContent = `${heroName} · 试炼 ${trialIdx + 1}/${totalTrials}`;
    $('trial-hud-title').textContent = trial.title;
    $('trial-hud-done')?.classList.toggle('hidden', !completedMap[trial.id]);
    $('trial-clear-stamp')?.classList.toggle('hidden', !cleared);

    const stepsEl = $('trial-steps');
    if (stepsEl) {
      stepsEl.innerHTML = trial.steps
        .map((st, idx) => {
          const isDone = cleared || idx < stepIdx;
          const isCur = !cleared && idx === stepIdx;
          const cls = isDone ? 'is-done' : isCur ? 'is-current' : '';
          const mark = isDone ? '✓ ' : '';
          const arrow = idx < trial.steps.length - 1 ? '<span class="trial-step-arrow">→</span>' : '';
          return `<span class="trial-step-card ${cls}">${mark}${st.label}<span class="trial-step-key">${st.keyHint}</span></span>${arrow}`;
        })
        .join('');
    }
    syncTrialControls();
  }

  function syncTrialControls() {
    const toggleBtn = $('btn-train-trial-toggle');
    const progEl = $('train-trial-progress');
    const heroId = game.p1?.charId || p1Team[0] || 'blaze';
    const list = getHeroTrials(heroId);
    const doneMap = loadRecords().trialsCompleted || {};
    const doneCount = list.filter((t) => doneMap[t.id]).length;
    if (toggleBtn) {
      toggleBtn.textContent = game.trials?.active ? '关闭试炼' : '开启试炼';
      toggleBtn.classList.toggle('active', Boolean(game.trials?.active));
    }
    if (progEl) {
      progEl.textContent = `已完成 ${doneCount}/${list.length}`;
    }
  }

  function syncRecordsSummary() {
    const el = $('settings-records-summary');
    if (!el) return;
    const r = loadRecords();
    const trialsDone = Object.values(r.trialsCompleted || {}).filter(Boolean).length;
    const rankOrder = { S: 4, A: 3, B: 2, C: 1 };
    let bestGrade = '';
    for (const entry of Object.values(r.arcadeBestByHero || {})) {
      const g = entry?.bestGrade;
      if (g && (rankOrder[g] || 0) > (rankOrder[bestGrade] || 0)) {
        bestGrade = g;
      }
    }
    const arcadePart = bestGrade ? ` · 街机最高 ${bestGrade}` : '';
    el.textContent = `${r.wins} 胜 ${r.losses} 负 · 最高连胜 ${r.bestStreak} · 最高连击 ${r.bestCombo} · 试炼 ${trialsDone}/16${arcadePart}`;
  }

  function syncMenuControls() {
    $('diff-val').textContent = DIFFICULTY_LABELS[game.difficulty] || '普通';
    $('sound-val').textContent = sound.muted ? '关' : '开';
    $('btn-pause-mute').textContent = sound.muted ? '关' : '开';
    $('btn-pause-mute').classList.toggle('active', !sound.muted);
    $('btn-pause-touch').textContent = touchForced ? '开' : '关';
    $('btn-pause-touch').classList.toggle('active', touchForced);
    $('btn-toggle-hitbox').textContent = game.showHitboxes ? '开' : '关';
    $('btn-toggle-hitbox').classList.toggle('active', game.showHitboxes);
    $('btn-train-autoheal').textContent = game.autoHealTraining ? '开' : '关';
    $('btn-train-autoheal').classList.toggle('active', game.autoHealTraining);
    syncTrialControls();

    document.querySelectorAll('#bgm-track-btns .opt-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.bgm === (sound.bgmPreference || 'auto'));
    });
    const curBgmVol = sound.bgmVolume ?? 0.7;
    document.querySelectorAll('#bgm-vol-btns .opt-btn').forEach((btn) => {
      btn.classList.toggle('active', Math.abs(Number(btn.dataset.bgmVol) - curBgmVol) < 0.05);
    });
    const curSfxVol = sound.sfxVolume ?? 1.0;
    document.querySelectorAll('#sfx-vol-btns .opt-btn').forEach((btn) => {
      btn.classList.toggle('active', Math.abs(Number(btn.dataset.sfxVol) - curSfxVol) < 0.05);
    });
    document.querySelectorAll('#history-mode-btns .opt-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.hmode === game.historyMode);
    });
    document.querySelectorAll('#shake-level-btns .opt-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.slevel === game.shakeLevel);
    });
    const reduceFlashBtn = $('btn-pause-reduce-flash');
    if (reduceFlashBtn) {
      reduceFlashBtn.textContent = game.reduceFlash ? '开' : '关';
      reduceFlashBtn.classList.toggle('active', game.reduceFlash);
    }
    document.querySelectorAll('#dummy-mode-btns .opt-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.dmode === game.ai.trainingDummyMode);
    });
    syncRecordsSummary();
  }

  // 通用垂直/列表菜单键盘导航（B11：暂停弹窗 / 结算页复用）
  function createMenuNav(getItems, { activeClass = 'active' } = {}) {
    let idx = 0;
    const sync = (moveFocus = false) => {
      const items = getItems();
      if (!items.length) return;
      idx = ((idx % items.length) + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle(activeClass, i === idx));
      if (moveFocus) {
        items[idx]?.focus({ preventScroll: true });
      }
    };
    const setIndex = (nextIdx, moveFocus = false) => {
      const items = getItems();
      if (!items.length) return;
      idx = ((nextIdx % items.length) + items.length) % items.length;
      sync(moveFocus);
    };
    return {
      getCurrent() {
        const items = getItems();
        return items[idx] || null;
      },
      reset(moveFocus = false) {
        setIndex(0, moveFocus);
      },
      move(delta, moveFocus = true) {
        setIndex(idx + delta, moveFocus);
      },
      setByElement(el, moveFocus = false) {
        const items = getItems();
        const found = items.indexOf(el);
        if (found !== -1 && found !== idx) {
          setIndex(found, moveFocus);
          return true;
        }
        return false;
      },
      confirm() {
        this.getCurrent()?.click();
      },
    };
  }

  // ==================== 暂停页多层视图与出招表 ====================
  const MOVES_TAB_ORDER = ['blaze', 'vexa', 'titan', 'kage', 'controls'];
  let pauseView = 'menu'; // menu | moves | settings | training
  let pauseFromTitle = false;
  let activeMovesTab = 'blaze';
  let pendingConfirm = null; // 'restart' | 'select' | 'title' | null

  const pauseActionBtns = [
    'btn-pause-resume',
    'btn-pause-moves',
    'btn-pause-training',
    'btn-pause-settings',
    'btn-pause-restart',
    'btn-pause-select',
    'btn-pause-title',
  ].map($).filter(Boolean);

  const pauseNav = createMenuNav(
    () => pauseActionBtns.filter((el) => !el.classList.contains('hidden')),
    { activeClass: 'active' }
  );
  pauseActionBtns.forEach((btn) => {
    btn.addEventListener('pointermove', () => {
      if (pendingConfirm) return;
      if (pauseNav.setByElement(btn, true)) sound.playUi('click');
    });
    btn.addEventListener('mouseenter', () => {
      if (pendingConfirm) return;
      if (pauseNav.setByElement(btn, true)) sound.playUi('click');
    });
    btn.addEventListener('focus', () => {
      if (pendingConfirm) return;
      pauseActionBtns.forEach((el) => el.classList.toggle('active', el === btn));
      pauseNav.setByElement(btn, false);
    });
  });

  const confirmBtns = [$('btn-confirm-ok'), $('btn-confirm-cancel')].filter(Boolean);
  const confirmNav = createMenuNav(() => confirmBtns, { activeClass: 'active' });
  confirmBtns.forEach((btn) => {
    btn.addEventListener('pointermove', () => {
      if (confirmNav.setByElement(btn, true)) sound.playUi('click');
    });
    btn.addEventListener('mouseenter', () => {
      if (confirmNav.setByElement(btn, true)) sound.playUi('click');
    });
    btn.addEventListener('focus', () => {
      confirmBtns.forEach((el) => el.classList.toggle('active', el === btn));
      confirmNav.setByElement(btn, false);
    });
  });

  function showPauseConfirm(action) {
    pendingConfirm = action;
    const btnMap = {
      restart: $('btn-pause-restart'),
      select: $('btn-pause-select'),
      title: $('btn-pause-title'),
    };
    const targetBtn = btnMap[action];
    if (targetBtn) {
      pauseActionBtns.forEach((el) => el.classList.toggle('active', el === targetBtn));
      pauseNav.setByElement(targetBtn, false);
    }
    const msgMap = {
      restart: '确定要重新开始当前对局？',
      select: '确定要离开当前对局并更换角色？',
      title: '确定要离开当前对局并返回标题？',
    };
    $('pause-confirm-text').textContent = msgMap[action] || '确定执行此操作？';
    $('pause-confirm-bar').classList.remove('hidden');
    confirmNav.reset(true);
  }

  function clearPauseConfirm(restoreFocus = false) {
    pendingConfirm = null;
    $('pause-confirm-bar').classList.add('hidden');
    if (restoreFocus && pauseView === 'menu') {
      const cur = pauseNav.getCurrent();
      if (cur) {
        pauseActionBtns.forEach((el) => el.classList.toggle('active', el === cur));
        cur.focus({ preventScroll: true });
      }
    }
  }

  function executePauseConfirm() {
    const action = pendingConfirm;
    clearPauseConfirm(false);
    pauseFromTitle = false;
    setPauseTitleMode(false);
    if (action === 'restart') {
      if (selectedMode === 'arcade' && arcadeRun) {
        startCurrentArcadeStage(false);
      } else {
        prepareMatchAndStart(selectedMode, p1Team, p2Team, false);
      }
    } else if (action === 'select') {
      sound.stopBgm();
      openSelect(selectedMode);
    } else if (action === 'title') {
      goTitle();
    }
  }

  function renderControlsGuide() {
    const wrap = $('moves-controls-wrap');
    if (!wrap) return;
    if (isTouchMode()) {
      wrap.innerHTML = `
        <div class="controls-grid">
          <div>
            <div class="controls-col-title">触屏操作</div>
            <div class="controls-row"><span class="controls-key">左侧方向盘</span><span class="controls-desc">滑动移动 / 跳跃 / 后拉防御</span></div>
            <div class="controls-row"><span class="controls-key">LP / HP / LK / HK</span><span class="controls-desc">轻重拳脚</span></div>
            <div class="controls-row"><span class="controls-key">SP</span><span class="controls-desc">一键必杀</span></div>
            <div class="controls-row"><span class="controls-key">超杀</span><span class="controls-desc">满 2 格气发动超必杀</span></div>
            <div class="controls-row"><span class="controls-key">闪 / 投</span><span class="controls-desc">翻滚闪避 / 近身投技</span></div>
          </div>
        </div>
      `;
      return;
    }
    const showP2 = !pauseFromTitle && game.mode === '1v1_pvp';
    const p1Html = `
      <div>
        <div class="controls-col-title">1P 键位</div>
        <div class="controls-row"><span class="controls-key">W A S D</span><span class="controls-desc">跳 / 后(防) / 蹲 / 前</span></div>
        <div class="controls-row"><span class="controls-key">U / I</span><span class="controls-desc">轻拳 / 重拳</span></div>
        <div class="controls-row"><span class="controls-key">J / K</span><span class="controls-desc">轻脚 / 重脚</span></div>
        <div class="controls-row"><span class="controls-key">O</span><span class="controls-desc">一键必杀（Shift 或 I+O 强化）</span></div>
        <div class="controls-row"><span class="controls-key">Y / U+I</span><span class="controls-desc">超必杀（消耗 2 格气）</span></div>
        <div class="controls-row"><span class="controls-key">L / H</span><span class="controls-desc">翻滚闪避 / 投技（被抓 7 帧内按 H 拆投）</span></div>
        <div class="controls-row"><span class="controls-key">防中 I+K</span><span class="controls-desc">防反震退（1 格气）/ 落地前 ↓·← 快速受身</span></div>
      </div>
    `;
    const p2Html = showP2
      ? `
      <div>
        <div class="controls-col-title">2P 键位</div>
        <div class="controls-row"><span class="controls-key">↑ ← ↓ →</span><span class="controls-desc">跳 / 后(防) / 蹲 / 前</span></div>
        <div class="controls-row"><span class="controls-key">Num 4 / 5</span><span class="controls-desc">轻拳 / 重拳（备用 [ / ]）</span></div>
        <div class="controls-row"><span class="controls-key">Num 1 / 2</span><span class="controls-desc">轻脚 / 重脚（备用 ; / '）</span></div>
        <div class="controls-row"><span class="controls-key">Num 6 / 9</span><span class="controls-desc">必杀 / 超必杀（备用 \\ / Enter）</span></div>
      </div>
    `
      : '';
    wrap.innerHTML = `
      <div class="controls-grid">${p1Html}${p2Html}</div>
      <div class="controls-hotkeys">
        <span><b>F1</b>按键历史</span>
        <span><b>F2</b>判定框与帧数</span>
        <span><b>M</b>静音</span>
        <span><b>Esc</b>暂停</span>
      </div>
    `;
  }

  function renderMovesTab(tab) {
    activeMovesTab = tab;
    const activeEl = document.activeElement;
    document.querySelectorAll('.moves-tab').forEach((b) => b.classList.toggle('active', b.dataset.mtab === tab));
    if (activeEl && activeEl.classList && activeEl.classList.contains('moves-tab')) {
      document.querySelector(`.moves-tab[data-mtab="${tab}"]`)?.focus({ preventScroll: true });
    }
    const tableWrap = $('moves-table-wrap');
    const controlsWrap = $('moves-controls-wrap');

    if (tab === 'controls') {
      tableWrap.classList.add('hidden');
      controlsWrap.classList.remove('hidden');
      renderControlsGuide();
      return;
    }

    tableWrap.classList.remove('hidden');
    controlsWrap.classList.add('hidden');
    const c = ROSTER[tab] || ROSTER.blaze;
    const rows = (c.moveGuide || []).map((m, idx) => {
      const quickText = idx < 3 ? `${m.quick} <span class="col-ex-tag">EX: Shift+${m.quick}</span>` : m.quick;
      return `
      <tr>
        <td>${m.name}</td>
        <td class="col-motion">${m.motion}</td>
        <td class="col-quick">${quickText}</td>
        <td class="col-note">${m.note}</td>
      </tr>
    `;
    }).join('');
    tableWrap.innerHTML = `
      <div class="moves-table-hero">
        <span class="moves-hero-name">${c.name}</span>
        <span class="moves-hero-arch">${c.shortArch || c.archetype}</span>
      </div>
      <table class="moves-table">
        <thead>
          <tr><th>招式</th><th>指令</th><th>快捷键</th><th>说明</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="moves-ex-tip"><strong>EX 强化必杀（消耗 1 格气）</strong>：按住 <code>Shift</code> + 对应必杀快捷键（或 <code>O + I</code> 同按）；搓招版按住 <code>Shift</code> + 重拳 / 重脚。</p>
    `;
  }

  function setPauseView(view, movesTab = null) {
    pauseView = view;
    clearPauseConfirm(false);
    $('pause-view-menu').classList.toggle('hidden', view !== 'menu');
    $('pause-view-moves').classList.toggle('hidden', view !== 'moves');
    $('pause-view-settings').classList.toggle('hidden', view !== 'settings');
    $('pause-view-training').classList.toggle('hidden', view !== 'training');

    if (view === 'menu') {
      const heroId = game.p1?.charId || p1Team[0] || 'blaze';
      $('screen-pause').dataset.hero = heroId;
      $('pause-hero-art').src = `assets/ui/${heroId}_cutout.png`;
      $('btn-pause-training').classList.toggle('hidden', game.mode !== 'training');
      pauseNav.reset(true);
    } else if (view === 'moves') {
      const defaultChar = pauseFromTitle ? 'blaze' : (game.p1?.charId || 'blaze');
      renderMovesTab(movesTab || defaultChar);
      $('btn-moves-back').focus({ preventScroll: true });
    } else if (view === 'settings') {
      syncMenuControls();
      $('btn-settings-back').focus({ preventScroll: true });
    } else if (view === 'training') {
      syncMenuControls();
      $('btn-training-back').focus({ preventScroll: true });
    }
  }

  function closePauseFromTitle() {
    pauseFromTitle = false;
    setPauseTitleMode(false);
    $('screen-pause').classList.add('hidden');
  }

  // 结算页：竖排对白按中文标点拆成最多 4 列
  function renderVerticalQuote(rawQuote) {
    const el = $('result-quote');
    if (!el) return;
    const text = String(rawQuote || '下一场，继续激斗。').trim();
    const parts = text
      .split(/[，。！？；—]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const cols = parts.length ? [...parts] : [text];
    while (cols.length > 4) {
      let minIdx = 0;
      let minLen = Infinity;
      for (let i = 0; i < cols.length - 1; i++) {
        const sum = cols[i].length + cols[i + 1].length;
        if (sum < minLen) {
          minLen = sum;
          minIdx = i;
        }
      }
      cols.splice(minIdx, 2, `${cols[minIdx]}，${cols[minIdx + 1]}`);
    }

    el.classList.toggle('is-long', text.length > 22 || cols.some((s) => s.length >= 10));
    el.innerHTML = cols.map((col) => `<span>${col}</span>`).join('');
  }

  const resultActionBtns = Array.from(document.querySelectorAll('#screen-result .result-actions .result-btn'));
  const resultNav = createMenuNav(
    () => resultActionBtns.filter((el) => !el.classList.contains('hidden')),
    { activeClass: 'active' }
  );
  resultActionBtns.forEach((btn) => {
    btn.addEventListener('pointermove', () => {
      if (resultNav.setByElement(btn, true)) sound.playUi('click');
    });
    btn.addEventListener('mouseenter', () => {
      if (resultNav.setByElement(btn, true)) sound.playUi('click');
    });
    btn.addEventListener('focus', () => {
      resultActionBtns.forEach((el) => el.classList.toggle('active', el === btn));
      resultNav.setByElement(btn, false);
    });
  });

  function showResultScreen(info) {
    const c = info.winnerData;
    const playerLostToCpu = selectedMode !== '1v1_pvp' && info.winnerSlot === 1;
    const superAvailable = assets.images[c.superKey] ? `assets/${c.superKey}.jpg` : `assets/${c.portraitKey}.jpg`;
    $('result-portrait').src = superAvailable;
    $('screen-result').dataset.hero = c.id;
    renderVerticalQuote(c.winQuote);

    const stampEl = $('result-grade-stamp');
    if (stampEl) {
      stampEl.classList.add('hidden');
      stampEl.classList.remove('grade-S', 'grade-A', 'grade-B', 'grade-C');
    }

    const { isNewBestCombo, isNewBestDamage, isNewBestStreak, records } = recordMatchResult({
      mode: selectedMode,
      winnerSlot: info.winnerSlot,
      heroId: p1Team[0],
      maxCombo: info.maxCombo,
      totalDamage: info.totalDamage,
    });

    const newBadge = '<span class="stat-new-badge">新纪录</span>';
    const statParts = [];

    if (selectedMode === 'arcade' && arcadeRun) {
      const stageNum = arcadeRun.stageIdx + 1;
      const totalStages = arcadeRun.stages.length;
      if (info.winnerSlot === 0) {
        arcadeRun.lastStageWon = true;
        arcadeRun.perfectRounds += info.perfectRounds || 0;
        arcadeRun.hpRatioSum += info.p1HpRatio || 0;
        arcadeRun.maxCombo = Math.max(arcadeRun.maxCombo, info.maxCombo || 0);
        arcadeRun.totalTimeSec += info.elapsedSec || 0;

        if (arcadeRun.stageIdx < totalStages - 1) {
          $('result-title').textContent = `第 ${stageNum} 关 · 胜`;
          $('btn-result-rematch').querySelector('span').textContent = `下一关（第 ${stageNum + 1} 关）`;
          if (info.maxCombo > 0) statParts.push(`最高 <b>${info.maxCombo}</b> 连击${isNewBestCombo ? newBadge : ''}`);
          if (info.totalDamage > 0) statParts.push(`伤害 <b>${info.totalDamage}</b>${isNewBestDamage ? newBadge : ''}`);
          if (info.elapsedSec > 0) statParts.push(`<b>${info.elapsedSec}</b> 秒`);
          $('result-stats').innerHTML = `闯关进度 <b>${stageNum}/${totalStages}</b>${statParts.length ? ' · ' + statParts.join(' · ') : ''}`;
        } else {
          arcadeRun.finished = true;
          const { grade, score } = computeArcadeGrade({
            continuesUsed: arcadeRun.continuesUsed,
            perfectRounds: arcadeRun.perfectRounds,
            avgHpRatio: arcadeRun.hpRatioSum / totalStages,
            maxCombo: arcadeRun.maxCombo,
          });
          const clearRes = recordArcadeClear({
            heroId: arcadeRun.heroId,
            grade,
            score,
            timeSec: arcadeRun.totalTimeSec,
          });
          if (stampEl) {
            stampEl.classList.remove('hidden');
            stampEl.classList.add(`grade-${grade}`);
            $('result-grade-letter').textContent = grade;
            $('result-grade-caption').textContent = '街机全通';
          }
          $('result-title').textContent = `${ROSTER[arcadeRun.heroId]?.name || c.name} · 街机全通`;
          $('btn-result-rematch').querySelector('span').textContent = '重新闯关';
          const recordTag = (clearRes.isNewBestGrade || clearRes.isNewBestScore) ? newBadge : '';
          statParts.push(`总分 <b>${score}</b>${recordTag}`);
          statParts.push(`续关 <b>${arcadeRun.continuesUsed}</b> 次`);
          if (arcadeRun.perfectRounds > 0) statParts.push(`完胜 <b>${arcadeRun.perfectRounds}</b> 局`);
          statParts.push(`总耗时 <b>${arcadeRun.totalTimeSec}</b> 秒`);
          $('result-stats').innerHTML = statParts.join(' · ');
        }
      } else {
        arcadeRun.lastStageWon = false;
        $('result-title').textContent = `第 ${stageNum} 关 · 惜败`;
        $('btn-result-rematch').querySelector('span').textContent = `续关再战（第 ${stageNum} 关）`;
        if (info.maxCombo > 0) statParts.push(`最高 <b>${info.maxCombo}</b> 连击`);
        if (info.totalDamage > 0) statParts.push(`伤害 <b>${info.totalDamage}</b>`);
        statParts.push(`已续关 <b>${arcadeRun.continuesUsed}</b> 次`);
        $('result-stats').innerHTML = statParts.join(' · ');
      }
    } else {
      $('result-title').textContent = playerLostToCpu ? '惜败' : `${c.name} 胜`;
      $('btn-result-rematch').querySelector('span').textContent = playerLostToCpu ? '再战' : '再来一局';
      if (info.maxCombo > 0) {
        statParts.push(`最高 <b>${info.maxCombo}</b> 连击${isNewBestCombo ? newBadge : ''}`);
      }
      if (info.totalDamage > 0) {
        statParts.push(`伤害 <b>${info.totalDamage}</b>${isNewBestDamage ? newBadge : ''}`);
      }
      if (info.elapsedSec > 0) statParts.push(`<b>${info.elapsedSec}</b> 秒`);
      if (!playerLostToCpu && selectedMode !== '1v1_pvp' && selectedMode !== 'training' && records.currentStreak >= 2) {
        statParts.push(`连胜 <b>${records.currentStreak}</b>${isNewBestStreak ? newBadge : ''}`);
      }

      let prefix = '';
      if (selectedMode === '1v1_pvp') {
        const slotNum = (info.statsSlot ?? info.winnerSlot) === 1 ? '2P' : '1P';
        prefix = `${slotNum} · `;
      } else if (playerLostToCpu && (info.maxCombo > 0 || info.totalDamage > 0)) {
        prefix = '1P 战绩 · ';
      }
      $('result-stats').innerHTML = statParts.length > 0 ? `${prefix}${statParts.join(' · ')}` : '';
    }

    syncRecordsSummary();
    showOverlay('screen-result');
    resultNav.reset(true);
  }

  function togglePause() {
    if (game.screen !== 'fight') return;
    pauseFromTitle = false;
    setPauseTitleMode(false);
    game.paused = !game.paused;
    if (game.paused) {
      showOverlay('screen-pause');
      syncMenuControls();
      setPauseView('menu');
    } else {
      clearPauseConfirm(false);
      showOverlay(null);
    }
  }

  function updateTouchVisibility() {
    const show =
      game.screen === 'fight' && !game.paused && !transitionLock && !matchLoadingLock && isTouchMode();
    $('touch-controls').classList.toggle('hidden', !show);
    $('battle-menu-tag').classList.toggle('hidden', !show);
    document.body.classList.toggle('touch-active', show);
    if (!show) releaseAllTouchInputs();
  }

  // 标题底部纯文字开关
  $('btn-diff-toggle').addEventListener('click', () => {
    sound.unlock();
    const curIdx = DIFFICULTY_ORDER.indexOf(game.difficulty);
    const nextDiff = DIFFICULTY_ORDER[(curIdx + 1 + DIFFICULTY_ORDER.length) % DIFFICULTY_ORDER.length];
    game.setDifficulty(nextDiff);
    saveSettings({ difficulty: game.difficulty });
    sound.playUi('click');
    syncMenuControls();
  });
  $('btn-title-mute').addEventListener('click', () => {
    sound.unlock();
    sound.toggleMute();
    saveSettings({ muted: sound.muted });
    syncMenuControls();
  });
  $('btn-title-help').addEventListener('click', () => {
    sound.unlock();
    sound.playUi('click');
    pauseFromTitle = true;
    setPauseTitleMode(true);
    $('screen-pause').classList.remove('hidden');
    setPauseView('moves', 'blaze');
  });

  // 选人按钮（RESET 已取消，改为 Esc 逐级撤销）
  $('btn-select-back').addEventListener('click', () => {
    sound.playUi('back');
    goTitle();
  });
  $('btn-select-start').addEventListener('click', launchSelectedMatch);
  $('btn-p1-palette')?.addEventListener('click', () => {
    p1AltPalette = !p1AltPalette;
    sound.playUi('click');
    updateDuelPreview();
  });
  $('btn-p2-palette')?.addEventListener('click', () => {
    p2AltPalette = !p2AltPalette;
    sound.playUi('click');
    updateDuelPreview();
  });

  // 触屏暂停按钮
  $('battle-menu-tag').addEventListener('click', () => togglePause());

  // 暂停页首层与二级视图按钮
  $('btn-pause-resume').addEventListener('click', () => {
    if (pauseFromTitle || game.screen === 'title') {
      closePauseFromTitle();
    } else {
      clearPauseConfirm(false);
      game.paused = false;
      showOverlay(null);
    }
  });
  $('btn-pause-moves').addEventListener('click', () => setPauseView('moves'));
  $('btn-pause-training').addEventListener('click', () => setPauseView('training'));
  $('btn-pause-settings').addEventListener('click', () => setPauseView('settings'));
  $('btn-pause-restart').addEventListener('click', () => showPauseConfirm('restart'));
  $('btn-pause-select').addEventListener('click', () => showPauseConfirm('select'));
  $('btn-pause-title').addEventListener('click', () => showPauseConfirm('title'));

  $('btn-confirm-ok').addEventListener('click', executePauseConfirm);
  $('btn-confirm-cancel').addEventListener('click', () => {
    sound.playUi('back');
    clearPauseConfirm(true);
  });

  $('btn-moves-back').addEventListener('click', () => {
    sound.playUi('back');
    if (pauseFromTitle) closePauseFromTitle();
    else setPauseView('menu');
  });
  $('btn-settings-back').addEventListener('click', () => {
    sound.playUi('back');
    setPauseView('menu');
  });
  $('btn-training-back').addEventListener('click', () => {
    sound.playUi('back');
    setPauseView('menu');
  });

  document.querySelectorAll('.moves-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playUi('click');
      renderMovesTab(btn.dataset.mtab);
    });
  });

  // 训练设置与显示切换
  document.querySelectorAll('#history-mode-btns .opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      game.historyMode = btn.dataset.hmode;
      if (game.screen !== 'fight' || game.mode !== 'training') {
        savedHistoryMode = game.historyMode;
        saveSettings({ historyMode: savedHistoryMode });
      }
      syncMenuControls();
    });
  });
  document.querySelectorAll('#dummy-mode-btns .opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      game.ai.trainingDummyMode = btn.dataset.dmode;
      syncMenuControls();
    });
  });
  $('btn-toggle-hitbox').addEventListener('click', () => game.toggleHitboxes());
  $('btn-train-meter').addEventListener('click', () => game.fillMeters());
  $('btn-train-reset').addEventListener('click', () => game.resetTrainingPositions());
  $('btn-train-autoheal').addEventListener('click', () => {
    game.autoHealTraining = !game.autoHealTraining;
    syncMenuControls();
  });
  $('btn-train-trial-toggle')?.addEventListener('click', () => {
    if (game.mode !== 'training') return;
    sound.playUi('confirm');
    if (game.trials.active) {
      game.stopComboTrial();
    } else {
      game.startComboTrial(game.p1.charId, 0);
      clearPauseConfirm(false);
      game.paused = false;
      showOverlay(null);
    }
  });
  $('btn-train-trial-prev')?.addEventListener('click', () => {
    if (game.mode !== 'training') return;
    sound.playUi('click');
    game.stepComboTrial(-1);
  });
  $('btn-train-trial-next')?.addEventListener('click', () => {
    if (game.mode !== 'training') return;
    sound.playUi('click');
    game.stepComboTrial(1);
  });
  $('btn-hud-trial-prev')?.addEventListener('click', () => {
    sound.playUi('click');
    game.stepComboTrial(-1);
    canvas.focus();
  });
  $('btn-hud-trial-reset')?.addEventListener('click', () => {
    sound.playUi('click');
    game.resetTrialPositions();
    canvas.focus();
  });
  $('btn-hud-trial-next')?.addEventListener('click', () => {
    sound.playUi('click');
    game.stepComboTrial(1);
    canvas.focus();
  });
  $('btn-hud-trial-exit')?.addEventListener('click', () => {
    sound.playUi('back');
    game.stopComboTrial();
    canvas.focus();
  });
  $('btn-pause-touch').addEventListener('click', () => {
    touchForced = !touchForced;
    saveSettings({ touchForced });
    syncMenuControls();
    updateTouchVisibility();
  });
  $('btn-pause-mute').addEventListener('click', () => {
    sound.unlock();
    sound.toggleMute();
    saveSettings({ muted: sound.muted });
    syncMenuControls();
  });
  document.querySelectorAll('#bgm-track-btns .opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pref = btn.dataset.bgm || 'auto';
      sound.unlock();
      sound.setBgmPreference?.(pref);
      saveSettings({ bgmTrack: pref });
      sound.playUi('click');
      syncMenuControls();
    });
  });
  document.querySelectorAll('#bgm-vol-btns .opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const vol = Number(btn.dataset.bgmVol);
      sound.unlock();
      sound.setBgmVolume?.(vol);
      saveSettings({ bgmVolume: sound.bgmVolume });
      sound.playUi('click');
      syncMenuControls();
    });
  });
  document.querySelectorAll('#sfx-vol-btns .opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const vol = Number(btn.dataset.sfxVol);
      sound.unlock();
      sound.setSfxVolume?.(vol);
      saveSettings({ sfxVolume: sound.sfxVolume });
      sound.playUi('click');
      syncMenuControls();
    });
  });
  document.querySelectorAll('#shake-level-btns .opt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lvl = btn.dataset.slevel;
      game.applyVisualSettings({ shakeLevel: lvl });
      saveSettings({ shakeLevel: game.shakeLevel });
      sound.playUi('click');
      syncMenuControls();
    });
  });
  $('btn-pause-reduce-flash')?.addEventListener('click', () => {
    game.applyVisualSettings({ reduceFlash: !game.reduceFlash });
    saveSettings({ reduceFlash: game.reduceFlash });
    sound.playUi('click');
    syncMenuControls();
  });
  $('btn-reset-records')?.addEventListener('click', () => {
    sound.unlock();
    sound.playUi('back');
    resetRecords();
    syncRecordsSummary();
  });

  // 结算操作
  $('btn-result-rematch').addEventListener('click', () => {
    if (selectedMode === 'arcade' && arcadeRun) {
      if (arcadeRun.finished) {
        startNewArcadeRun(arcadeRun.heroId, false);
      } else if (arcadeRun.lastStageWon) {
        arcadeRun.stageIdx = Math.min(arcadeRun.stages.length - 1, arcadeRun.stageIdx + 1);
        startCurrentArcadeStage(true);
      } else {
        arcadeRun.continuesUsed += 1;
        startCurrentArcadeStage(false);
      }
      return;
    }
    prepareMatchAndStart(selectedMode, p1Team, p2Team, false);
  });
  $('btn-result-select').addEventListener('click', () => openSelect(selectedMode));
  $('btn-result-title').addEventListener('click', goTitle);

  // 全局键盘事件（含标题菜单/选人/暂停/结算键盘操作）
  window.addEventListener('keydown', (e) => {
    if (transitionLock || matchLoadingLock) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement;
    const inNonFight = game.screen !== 'fight' || game.paused;
    const isNativeInteractive =
      Boolean(active) &&
      typeof active.matches === 'function' &&
      active.matches('button, [href], input, select, textarea, [tabindex]:not(#game-canvas)');

    const pauseOpen = !$('screen-pause').classList.contains('hidden');
    const titleOpen = !$('screen-title').classList.contains('hidden') && !pauseOpen;
    const selectOpen = !$('screen-select').classList.contains('hidden');
    const resultOpen = !$('screen-result').classList.contains('hidden');

    // 标题页焦点在 #arcade-menu 上时按 Enter/Space/KeyU：阻止原生重复点击，统一进入选人
    if (titleOpen && active && active.closest && active.closest('#arcade-menu') && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyU')) {
      e.preventDefault();
      if (!e.repeat) {
        sound.unlock();
        runPanelTransition(() => openSelect(menuItems[menuIdx].dataset.mode));
      }
      return;
    }

    // B14：非战斗态焦点在其他任何原生交互元素上时，Enter/Space 直接交由浏览器原生触发
    if (inNonFight && isNativeInteractive && (e.code === 'Enter' || e.code === 'Space')) {
      return;
    }

    if (PREVENT_DEFAULT_CODES.has(e.code)) e.preventDefault();
    sound.unlock();
    game.pressedCodes.add(e.code);

    if (e.repeat) return;

    // 暂停页键盘闭环（首层 / 二次确认 / 出招表 / 设置 / 训练设置）
    if (pauseOpen) {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (pendingConfirm) {
          sound.playUi('back');
          clearPauseConfirm(true);
        } else if (pauseView === 'menu') {
          togglePause();
        } else if (pauseFromTitle) {
          sound.playUi('back');
          closePauseFromTitle();
        } else {
          sound.playUi('back');
          setPauseView('menu');
        }
        return;
      }

      if (pendingConfirm) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowUp' || e.code === 'KeyW') {
          confirmNav.move(-1, true);
          sound.playUi('click');
          return;
        }
        if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'ArrowDown' || e.code === 'KeyS') {
          confirmNav.move(1, true);
          sound.playUi('click');
          return;
        }
        if (e.code === 'Enter' || e.code === 'Space') {
          confirmNav.confirm();
          return;
        }
        return;
      }

      if (pauseView === 'menu') {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          pauseNav.move(-1, true);
          sound.playUi('click');
          return;
        }
        if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          pauseNav.move(1, true);
          sound.playUi('click');
          return;
        }
        if (e.code === 'Enter' || e.code === 'Space') {
          pauseNav.confirm();
          return;
        }
      } else if (pauseView === 'moves') {
        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
          const curIdx = Math.max(0, MOVES_TAB_ORDER.indexOf(activeMovesTab));
          const delta = e.code === 'ArrowRight' ? 1 : -1;
          const nextTab = MOVES_TAB_ORDER[(curIdx + delta + MOVES_TAB_ORDER.length) % MOVES_TAB_ORDER.length];
          renderMovesTab(nextTab);
          sound.playUi('click');
          return;
        }
      }
      return;
    }

    // 结算页键盘导航（水平 + 垂直方向键均可切换）
    if (resultOpen) {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        resultNav.move(-1, true);
        sound.playUi('click');
        return;
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'ArrowDown' || e.code === 'KeyS') {
        resultNav.move(1, true);
        sound.playUi('click');
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        resultNav.confirm();
        return;
      }
    }

    if (titleOpen) {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        setMenuIndex(menuIdx - 1, true);
        sound.playUi('click');
        return;
      }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        setMenuIndex(menuIdx + 1, true);
        sound.playUi('click');
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyU') {
        runPanelTransition(() => openSelect(menuItems[menuIdx].dataset.mode));
        return;
      }
    }

    if (selectOpen) {
      if (e.code === 'Escape') {
        undoSelectStep();
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (pickPhase === 'p2') p2AltPalette = !p2AltPalette;
        else p1AltPalette = !p1AltPalette;
        sound.playUi('click');
        updateDuelPreview();
        return;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        blurSelectFocus();
        if (pickPhase === 'ready') return;
        const cur = Math.max(0, ROSTER_ORDER.indexOf(hoverId));
        hoverId = ROSTER_ORDER[(cur - 1 + ROSTER_ORDER.length) % ROSTER_ORDER.length];
        syncCursorHighlight();
        updateDuelPreview();
        sound.playUi('click');
        return;
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        blurSelectFocus();
        if (pickPhase === 'ready') return;
        const cur = Math.max(0, ROSTER_ORDER.indexOf(hoverId));
        hoverId = ROSTER_ORDER[(cur + 1) % ROSTER_ORDER.length];
        syncCursorHighlight();
        updateDuelPreview();
        sound.playUi('click');
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyU') {
        if (pickPhase === 'ready') {
          launchSelectedMatch();
        } else {
          handleCardPick(hoverId, selectedMode === '3v3_ai' ? 3 : 1);
          sound.playUi('click');
        }
        return;
      }
    }

    if (e.code === 'F1') {
      game.cycleHistoryMode();
      if (game.mode !== 'training') {
        savedHistoryMode = game.historyMode;
        saveSettings({ historyMode: savedHistoryMode });
      }
    } else if (e.code === 'F2') {
      game.toggleHitboxes();
    } else if (e.code === 'KeyM') {
      sound.toggleMute();
      saveSettings({ muted: sound.muted });
      syncMenuControls();
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (game.screen === 'fight') togglePause();
      else if (game.screen === 'title' && pauseOpen) {
        setPauseTitleMode(false);
        $('screen-pause').classList.add('hidden');
      } else if (selectOpen) goTitle();
    }
  });

  window.addEventListener('keyup', (e) => {
    game.pressedCodes.delete(e.code);
  });

  function clearAllInputs() {
    game.pressedCodes.clear();
    releaseAllTouchInputs();
  }

  window.addEventListener('blur', clearAllInputs);
  window.addEventListener('pagehide', clearAllInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAllInputs();
  });
  window.addEventListener('orientationchange', clearAllInputs);
  if (window.matchMedia) {
    const portraitQuery = window.matchMedia('(orientation: portrait)');
    const onOrientChange = () => clearAllInputs();
    if (portraitQuery.addEventListener) portraitQuery.addEventListener('change', onOrientChange);
    else if (portraitQuery.addListener) portraitQuery.addListener(onOrientChange);
  }

  // 圆形滑动方向盘（8 方向含斜方向，16px 死区，防多指串触）
  function updateStickFromEvent(e) {
    if (!stickEl) return;
    const rect = stickEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);

    const maxR = Math.max(24, Math.min(STICK_MAX_R, rect.width * 0.5 - (knobEl ? knobEl.offsetWidth * 0.5 : 22) + 4));
    const clamp = dist > maxR ? maxR / dist : 1;
    if (knobEl) {
      knobEl.style.transform = `translate(${(dx * clamp).toFixed(1)}px, ${(dy * clamp).toFixed(1)}px)`;
    }

    if (dist < STICK_DEADZONE) {
      setStickDirs(false, false, false, false);
      return;
    }

    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const right = Math.abs(deg) <= 67.5;
    const left = Math.abs(deg) >= 112.5;
    const down = deg >= 22.5 && deg <= 157.5;
    const up = deg <= -22.5 && deg >= -157.5;
    setStickDirs(left, right, up, down);
  }

  if (stickEl) {
    stickEl.addEventListener('pointerdown', (e) => {
      if (transitionLock || stickPointerId !== null) return;
      e.preventDefault();
      sound.unlock();
      stickPointerId = e.pointerId;
      stickEl.setPointerCapture?.(e.pointerId);
      updateStickFromEvent(e);
    });
    stickEl.addEventListener('pointermove', (e) => {
      if (stickPointerId !== e.pointerId) return;
      e.preventDefault();
      updateStickFromEvent(e);
    });
    const endStick = (e) => {
      if (stickPointerId !== e.pointerId) return;
      e.preventDefault();
      resetStick();
    };
    stickEl.addEventListener('pointerup', endStick);
    stickEl.addEventListener('pointercancel', endStick);
    stickEl.addEventListener('lostpointercapture', endStick);
  }

  touchActionBtns.forEach((btn) => {
    const act = btn.dataset.act;
    const set = (on, ev) => {
      if (on && transitionLock) return;
      ev.preventDefault();
      sound.unlock();
      btn.classList.toggle('pressed', on);
      game.inputP1.setVirtual(act, on);
    };
    btn.addEventListener('pointerdown', (e) => set(true, e));
    btn.addEventListener('pointerup', (e) => set(false, e));
    btn.addEventListener('pointercancel', (e) => set(false, e));
    btn.addEventListener('pointerleave', (e) => set(false, e));
  });

  syncTouchState(game.p1.charId, game.p1.superMeter >= 200);
  syncMenuControls();

  if (isQa) {
    const qaState = qaParams.get('state');
    const move = qaParams.get('move') || 'SP1';
    const rawFrame = qaParams.get('frame');
    const rawHitAfter = qaParams.get('hitAfter');
    const rawGap = qaParams.get('gap');
    const frame = rawFrame !== null && rawFrame !== '' ? Number.parseInt(rawFrame, 10) : null;
    const hitAfter = rawHitAfter !== null && rawHitAfter !== '' ? Number.parseInt(rawHitAfter, 10) : null;
    const gap = rawGap !== null && rawGap !== '' ? Number.parseInt(rawGap, 10) : null;
    const air = qaParams.get('air') === '1';
    const p1Id = qaParams.get('p1') || 'blaze';
    const p2Id = qaParams.get('p2') || 'vexa';

    game.qaManualMode = true;
    hideLoadingOverlay(true);
    showOverlay(null);
    updateTouchVisibility();

    await ensureMatchAssets(assets, [...new Set([p1Id, p2Id])]);
    hideLoadingOverlay(true);

    if (document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    }
    if (qaState) {
      game.runQaStateScenario({
        state: qaState,
        frame: Number.isFinite(frame) ? frame : 0,
        gap: Number.isFinite(gap) ? gap : null,
        p1Id,
        p2Id,
      });
    } else {
      game.runQaScenario({
        move,
        frame: Number.isFinite(frame) ? frame : null,
        hitAfter: Number.isFinite(hitAfter) ? hitAfter : null,
        gap: Number.isFinite(gap) ? gap : null,
        air,
        p1Id,
        p2Id,
      });
    }
    document.body.dataset.qaReady = '1';
    return;
  }

  game.start();
}

bootstrap();
