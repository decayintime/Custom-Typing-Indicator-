const STORAGE_KEY = 'spindle_custom_typing_indicator_v1';

const STATUS_PRESETS = [
  'is typing…',
  'is yapping…',
  'is daydreaming…',
  'is cooking…',
  'is venting…',
  'is oversharing…',
  'is babbling…',
  'is scheming…',
  'is barking…',
  'is meowing…',
  'is purring…',
  'is howling…',
  'is screaming…',
];

const SURPRISE_EMOJIS = [
  ['✨', '🌙', '✨'],
  ['🔥', '🍳', '💨'],
  ['💬', '💭', '✨'],
  ['🐍', '💧', '🌑'],
  ['⚡', '💥', '⚡'],
  ['🐾', '💢', '🐾'],
  ['🌸', '🦋', '🌸'],
  ['🕯️', '📜', '✒️'],
  ['🌊', '🫧', '🐚'],
  ['👀', '🍿', '✨'],
];

const ANIMATIONS = ['wave', 'pulse', 'ring', 'none'];

const DEFAULT_CONFIG = {
  enabled: true,
  emojis: ['✨', '💬', '✨'],
  animation: 'wave',
  status: 'is cooking…',
  perCharacter: {},
};

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG, perCharacter: {} };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      emojis: Array.isArray(parsed.emojis) && parsed.emojis.length === 3
        ? parsed.emojis
        : [...DEFAULT_CONFIG.emojis],
      perCharacter: parsed.perCharacter && typeof parsed.perCharacter === 'object'
        ? parsed.perCharacter
        : {},
    };
  } catch {
    return { ...DEFAULT_CONFIG, perCharacter: {} };
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function detectCharacterName(payload) {
  const fromPayload =
    payload?.characterName ||
    payload?.character?.name ||
    payload?.speakerName ||
    payload?.name;
  if (fromPayload && typeof fromPayload === 'string') return fromPayload.trim();

  // DOM fallback: look for common chat header title elements
  const headerSelectors = [
    '[data-character-name]',
    'header h1',
    'header h2',
    '.chat-header-title',
    '.character-name',
  ];
  for (const sel of headerSelectors) {
    const el = document.querySelector(sel);
    const name = el?.getAttribute?.('data-character-name') || el?.textContent?.trim();
    if (name && name.length < 60) return name;
  }
  return 'Character';
}

export function setup(ctx) {
  let config = loadConfig();
  let isGenerating = false;
  let currentChar = 'Character';
  let safetyTimer = null;

  const removeStyle = ctx.dom.addStyle(`
    .cti-bar {
      position: fixed;
      left: 50%;
      bottom: 78px;
      transform: translateX(-50%) translateY(6px);
      max-width: min(720px, calc(100vw - 24px));
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--lumiverse-surface, rgba(20, 22, 28, 0.92));
      color: var(--lumiverse-text, #e6e8ee);
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.12));
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
      backdrop-filter: blur(10px);
      font-size: 0.82rem;
      line-height: 1.2;
      z-index: 44;
      cursor: pointer;
      user-select: none;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .cti-bar.is-visible {
      opacity: 1;
      pointer-events: auto;
      transform: translateX(-50%) translateY(0);
    }
    .cti-emojis {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      font-size: 0.95rem;
    }
    .cti-emoji {
      display: inline-block;
      transform-origin: center;
    }

    /* Wave animation */
    .cti-anim-wave .cti-emoji {
      animation: cti-wave 1.15s ease-in-out infinite;
    }
    .cti-anim-wave .cti-emoji:nth-child(2) { animation-delay: 0.16s; }
    .cti-anim-wave .cti-emoji:nth-child(3) { animation-delay: 0.32s; }
    @keyframes cti-wave {
      0%, 60%, 100% { transform: translateY(0); }
      30% { transform: translateY(-4px); }
    }

    /* Pulse animation */
    .cti-anim-pulse .cti-emoji {
      animation: cti-pulse 1.2s ease-in-out infinite;
    }
    .cti-anim-pulse .cti-emoji:nth-child(2) { animation-delay: 0.2s; }
    .cti-anim-pulse .cti-emoji:nth-child(3) { animation-delay: 0.4s; }
    @keyframes cti-pulse {
      0%, 100% { transform: scale(0.82); opacity: 0.45; }
      50% { transform: scale(1.16); opacity: 1; }
    }

    /* Ring animation */
    .cti-anim-ring .cti-emoji {
      animation: cti-ring 1.1s ease-in-out infinite;
    }
    .cti-anim-ring .cti-emoji:nth-child(2) { animation-delay: 0.15s; }
    .cti-anim-ring .cti-emoji:nth-child(3) { animation-delay: 0.3s; }
    @keyframes cti-ring {
      0%, 55%, 100% { transform: rotate(0deg); }
      12% { transform: rotate(-16deg); }
      24% { transform: rotate(16deg); }
      36% { transform: rotate(-10deg); }
      46% { transform: rotate(8deg); }
    }

    .cti-text {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .cti-name {
      font-weight: 600;
      color: var(--lumiverse-accent, #7dd3fc);
    }

    /* Customization Modal */
    .cti-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      backdrop-filter: blur(4px);
      z-index: 90;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .cti-backdrop.is-open {
      display: flex;
    }
    .cti-modal {
      width: min(380px, 100%);
      background: var(--lumiverse-surface, #16181f);
      color: var(--lumiverse-text, #e6e8ee);
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.12));
      border-radius: 14px;
      padding: 16px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5);
      display: flex;
      flex-direction: column;
      gap: 12px;
      font-size: 0.88rem;
    }
    .cti-modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-weight: 600;
      font-size: 0.95rem;
    }
    .cti-preview-box {
      display: flex;
      justify-content: center;
      padding: 10px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px dashed rgba(255, 255, 255, 0.12);
    }
    .cti-preview-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 0.84rem;
    }
    .cti-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .cti-label {
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      opacity: 0.7;
    }
    .cti-emoji-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .cti-input, .cti-select {
      width: 100%;
      box-sizing: border-box;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      background: rgba(255, 255, 255, 0.05);
      color: inherit;
      font-size: 0.88rem;
    }
    .cti-emoji-input {
      text-align: center;
      font-size: 1.1rem;
    }
    .cti-pills {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .cti-pill-btn {
      flex: 1;
      padding: 6px 8px;
      border-radius: 8px;
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      background: rgba(255, 255, 255, 0.04);
      color: inherit;
      cursor: pointer;
      font-size: 0.8rem;
      text-transform: capitalize;
    }
    .cti-pill-btn.is-active {
      border-color: var(--lumiverse-accent, #7dd3fc);
      background: rgba(125, 211, 252, 0.16);
      font-weight: 600;
    }
    .cti-actions {
      display: flex;
      gap: 8px;
      justify-content: space-between;
      margin-top: 4px;
    }
    .cti-btn {
      padding: 7px 12px;
      border-radius: 8px;
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      background: rgba(255, 255, 255, 0.06);
      color: inherit;
      cursor: pointer;
      font-size: 0.82rem;
    }
    .cti-btn-primary {
      background: var(--lumiverse-accent, #7dd3fc);
      color: #0d1117;
      border-color: transparent;
      font-weight: 600;
    }
    .cti-check-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.82rem;
      opacity: 0.9;
    }
  `);

  ctx.dom.inject(
    'body',
    `
      <div class="cti-bar" role="status" aria-live="polite" title="Tap to customize typing indicator">
        <span class="cti-emojis"></span>
        <span class="cti-text"></span>
      </div>
      <div class="cti-backdrop">
        <div class="cti-modal">
          <div class="cti-modal-head">
            <span>Custom Typing Indicator</span>
            <button type="button" class="cti-btn cti-close">✕</button>
          </div>
          <div class="cti-preview-box">
            <div class="cti-preview-pill">
              <span class="cti-emojis cti-preview-emojis"></span>
              <span class="cti-preview-text"></span>
            </div>
          </div>
          <label class="cti-check-row">
            <input type="checkbox" class="cti-enabled-toggle" />
            <span>Enable typing indicator</span>
          </label>
          <div class="cti-field">
            <span class="cti-label">3 Emojis</span>
            <div class="cti-emoji-row">
              <input type="text" class="cti-input cti-emoji-input" data-slot="0" maxlength="8" />
              <input type="text" class="cti-input cti-emoji-input" data-slot="1" maxlength="8" />
              <input type="text" class="cti-input cti-emoji-input" data-slot="2" maxlength="8" />
            </div>
          </div>
          <div class="cti-field">
            <span class="cti-label">Animation</span>
            <div class="cti-pills cti-anim-pills">
              ${ANIMATIONS.map((a) => `<button type="button" class="cti-pill-btn" data-anim="${a}">${a}</button>`).join('')}
            </div>
          </div>
          <div class="cti-field">
            <span class="cti-label">Status Preset</span>
            <select class="cti-select cti-preset-select">
              ${STATUS_PRESETS.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('')}
            </select>
          </div>
          <div class="cti-field">
            <span class="cti-label">Or Custom Status Text</span>
            <input type="text" class="cti-input cti-custom-status" placeholder="is plotting something…" maxlength="48" />
          </div>
          <label class="cti-check-row">
            <input type="checkbox" class="cti-perchar-toggle" />
            <span class="cti-perchar-label">Save only for current character</span>
          </label>
          <div class="cti-actions">
            <button type="button" class="cti-btn cti-surprise">🎲 Surprise Me</button>
            <button type="button" class="cti-btn cti-btn-primary cti-save">Apply</button>
          </div>
        </div>
      </div>
    `
  );

  const bar = ctx.dom.query('.cti-bar');
  const barEmojis = bar?.querySelector('.cti-emojis');
  const barText = bar?.querySelector('.cti-text');

  const backdrop = ctx.dom.query('.cti-backdrop');
  const closeBtn = backdrop?.querySelector('.cti-close');
  const enabledToggle = backdrop?.querySelector('.cti-enabled-toggle');
  const emojiInputs = Array.from(backdrop?.querySelectorAll('.cti-emoji-input') || []);
  const animBtns = Array.from(backdrop?.querySelectorAll('.cti-pill-btn') || []);
  const presetSelect = backdrop?.querySelector('.cti-preset-select');
  const customStatusInput = backdrop?.querySelector('.cti-custom-status');
  const perCharToggle = backdrop?.querySelector('.cti-perchar-toggle');
  const perCharLabel = backdrop?.querySelector('.cti-perchar-label');
  const surpriseBtn = backdrop?.querySelector('.cti-surprise');
  const saveBtn = backdrop?.querySelector('.cti-save');
  const previewEmojis = backdrop?.querySelector('.cti-preview-emojis');
  const previewText = backdrop?.querySelector('.cti-preview-text');

  function getActiveStyle(charName) {
    const override = charName && config.perCharacter?.[charName];
    return {
      emojis: override?.emojis || config.emojis,
      animation: override?.animation || config.animation,
      status: override?.status || config.status,
    };
  }

  function renderPill(emojiContainer, textContainer, charName, style) {
    if (!emojiContainer || !textContainer) return;
    emojiContainer.className = `cti-emojis cti-anim-${style.animation || 'none'}`;
    emojiContainer.innerHTML = style.emojis
      .map((e) => `<span class="cti-emoji">${escapeHtml(e || '•')}</span>`)
      .join('');
    textContainer.innerHTML = `<span class="cti-name">${escapeHtml(charName)}</span> ${escapeHtml(style.status)}`;
  }

  function updateBar() {
    if (!bar) return;
    const visible = config.enabled && isGenerating;
    if (!visible) {
      bar.classList.remove('is-visible');
      return;
    }
    const style = getActiveStyle(currentChar);
    renderPill(barEmojis, barText, currentChar, style);
    bar.classList.add('is-visible');
  }

  function setGenerating(active, payload) {
    clearTimeout(safetyTimer);
    if (active) {
      currentChar = detectCharacterName(payload);
      isGenerating = true;
      // Auto-hide fallback after 3 min in case a stream disconnects silently
      safetyTimer = setTimeout(() => {
        isGenerating = false;
        updateBar();
      }, 180000);
    } else {
      isGenerating = false;
    }
    updateBar();
  }

  // Modal draft state
  let draft = { emojis: [...config.emojis], animation: config.animation, status: config.status };

  function syncModalPreview() {
    renderPill(previewEmojis, previewText, currentChar || 'Character', draft);
    animBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.anim === draft.animation);
    });
  }

  function openModal() {
    if (!backdrop) return;
    currentChar = detectCharacterName();
    const hasOverride = Boolean(config.perCharacter?.[currentChar]);
    const active = getActiveStyle(currentChar);
    draft = {
      emojis: [...active.emojis],
      animation: active.animation,
      status: active.status,
    };

    if (enabledToggle) enabledToggle.checked = config.enabled;
    emojiInputs.forEach((inp, i) => {
      inp.value = draft.emojis[i] || '';
    });
    if (customStatusInput) customStatusInput.value = draft.status;
    if (presetSelect) {
      presetSelect.value = STATUS_PRESETS.includes(draft.status) ? draft.status : STATUS_PRESETS[0];
    }
    if (perCharToggle) perCharToggle.checked = hasOverride;
    if (perCharLabel) perCharLabel.textContent = `Save only for ${currentChar}`;

    syncModalPreview();
    backdrop.classList.add('is-open');
  }

  function closeModal() {
    backdrop?.classList.remove('is-open');
  }

  bar?.addEventListener('click', openModal);
  closeBtn?.addEventListener('click', closeModal);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  emojiInputs.forEach((inp) => {
    inp.addEventListener('input', () => {
      const slot = Number(inp.dataset.slot);
      draft.emojis[slot] = inp.value.trim() || '•';
      syncModalPreview();
    });
  });

  animBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.animation = btn.dataset.anim;
      syncModalPreview();
    });
  });

  presetSelect?.addEventListener('change', () => {
    draft.status = presetSelect.value;
    if (customStatusInput) customStatusInput.value = draft.status;
    syncModalPreview();
  });

  customStatusInput?.addEventListener('input', () => {
    draft.status = customStatusInput.value.trim() || 'is typing…';
    syncModalPreview();
  });

  surpriseBtn?.addEventListener('click', () => {
    const emojis = SURPRISE_EMOJIS[Math.floor(Math.random() * SURPRISE_EMOJIS.length)];
    const anim = ANIMATIONS[Math.floor(Math.random() * 3)]; // Exclude 'none' for fun
    const status = STATUS_PRESETS[Math.floor(Math.random() * STATUS_PRESETS.length)];
    draft = { emojis: [...emojis], animation: anim, status };
    emojiInputs.forEach((inp, i) => { inp.value = draft.emojis[i]; });
    if (customStatusInput) customStatusInput.value = draft.status;
    if (presetSelect) presetSelect.value = draft.status;
    syncModalPreview();
  });

  saveBtn?.addEventListener('click', () => {
    config.enabled = Boolean(enabledToggle?.checked);
    const cleaned = {
      emojis: draft.emojis.map((e) => e || '•'),
      animation: draft.animation,
      status: draft.status || 'is typing…',
    };

    if (perCharToggle?.checked && currentChar) {
      config.perCharacter[currentChar] = cleaned;
    } else {
      config.emojis = cleaned.emojis;
      config.animation = cleaned.animation;
      config.status = cleaned.status;
      delete config.perCharacter[currentChar];
    }

    saveConfig(config);
    updateBar();
    closeModal();
  });

  // Subscribe to Lumiverse generation lifecycle events
  const unsubStart = ctx.events?.on?.('GENERATION_STARTED', (p) => setGenerating(true, p));
  const unsubToken = ctx.events?.on?.('STREAM_TOKEN_RECEIVED', (p) => {
    if (!isGenerating) setGenerating(true, p);
  });
  const unsubEnd = ctx.events?.on?.('GENERATION_ENDED', () => setGenerating(false));
  const unsubStop = ctx.events?.on?.('GENERATION_STOPPED', () => setGenerating(false));

  // Register button in the input bar Extras menu
  let inputAction = null;
  if (ctx.ui?.registerInputBarAction) {
    inputAction = ctx.ui.registerInputBarAction({
      id: 'customize-typing-indicator',
      label: 'Typing Indicator',
      onClick: openModal,
    });
  }

  return () => {
    clearTimeout(safetyTimer);
    unsubStart?.();
    unsubToken?.();
    unsubEnd?.();
    unsubStop?.();
    if (typeof inputAction === 'function') inputAction();
    else inputAction?.dispose?.();
    removeStyle?.();
    ctx.dom.cleanup();
  };
}
