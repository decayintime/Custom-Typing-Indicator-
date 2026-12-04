const STORAGE_KEY = 'spindle_discord_typing_indicator_v1';

const DEFAULT_CONFIG = {
  enabled: true,
  emojis: ['•', '•', '•'],
  animation: 'wave', // 'pulse' | 'wave' | 'ring' | 'none'
  status: 'typing',
  customStatus: '',
  positionOffset: 76, // px from bottom
  perChar: {}, // { [charName]: { emojis, animation, status, customStatus } }
};

const PRESET_STATUSES = [
  'typing',
  'yapping',
  'daydreaming',
  'cooking',
  'scheming',
  'brooding',
  'overthinking',
  'monologuing',
  'plotting',
  'whispering',
  'babbling',
];

const SURPRISE_EMOJIS = [
  ['✨', '🌙', '✨'],
  ['🔥', '⚔️', '🔥'],
  ['🐍', '💧', '🌊'],
  ['💭', '🫧', '☁️'],
  ['🐾', '⚡', '🐾'],
  ['🥀', '🖤', '🥀'],
  ['🍵', '📖', '🕯️'],
  ['👀', '💬', '👀'],
  ['⭐', '💫', '🌟'],
];

const ANIMATIONS = ['pulse', 'wave', 'ring', 'none'];

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      ...DEFAULT_CONFIG,
      ...saved,
      emojis: Array.isArray(saved.emojis) && saved.emojis.length === 3 ? saved.emojis : [...DEFAULT_CONFIG.emojis],
      perChar: saved.perChar && typeof saved.perChar === 'object' ? saved.perChar : {},
    };
  } catch {
    return { ...DEFAULT_CONFIG, emojis: [...DEFAULT_CONFIG.emojis], perChar: {} };
  }
}

function saveConfig(cfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function firstGrapheme(str, fallback = '•') {
  const trimmed = (str || '').trim();
  if (!trimmed) return fallback;
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const first = seg.segment(trimmed)[Symbol.iterator]().next().value;
    return first?.segment || fallback;
  }
  return Array.from(trimmed)[0] || fallback;
}

export function setup(ctx) {
  let config = loadConfig();
  let isGenerating = false;
  let activeCharName = 'Character';

  function resolveCharName(payload) {
    const fromPayload =
      payload?.characterName ||
      payload?.character?.name ||
      payload?.senderName ||
      payload?.name;
    if (fromPayload) return String(fromPayload);

    const activeChat = ctx.state?.get?.('chat.active');
    if (activeChat?.characterName) return String(activeChat.characterName);
    if (activeChat?.character?.name) return String(activeChat.character.name);

    // Fallback to chat header title if available
    const heading = document.querySelector('header h1, header h2, [data-chat-title]');
    if (heading?.textContent?.trim()) return heading.textContent.trim();

    return activeCharName || 'Character';
  }

  function getEffectiveStyle(charName) {
    const override = charName && config.perChar?.[charName];
    return override
      ? { ...config, ...override }
      : config;
  }

  function getStatusText(style) {
    const custom = (style.customStatus || '').trim();
    const verb = custom || style.status || 'typing';
    return `is ${verb}…`;
  }

  function buildIndicatorHtml(charName, style) {
    const animClass = `dti-anim-${style.animation || 'wave'}`;
    const emojisHtml = style.emojis
      .map((em, i) => `<span class="dti-emoji" style="--dti-i:${i}">${escapeHtml(em)}</span>`)
      .join('');
    return `
      <span class="dti-emojis ${animClass}" aria-hidden="true">${emojisHtml}</span>
      <span class="dti-text"><strong>${escapeHtml(charName)}</strong> ${escapeHtml(getStatusText(style))}</span>
    `;
  }

  // 1. Styles (inherits active Lumiverse theme variables)
  const removeStyle = ctx.dom.addStyle(`
    .dti-pill {
      position: fixed;
      left: 50%;
      bottom: ${config.positionOffset}px;
      transform: translateX(-50%) translateY(6px);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--lumiverse-surface, rgba(22, 24, 30, 0.92));
      color: var(--lumiverse-text, #e6e8ee);
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.12));
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
      backdrop-filter: blur(10px);
      font-size: 0.82rem;
      line-height: 1.2;
      z-index: 44;
      pointer-events: none;
      opacity: 0;
      visibility: hidden;
      transition: opacity 160ms ease, transform 160ms ease, visibility 160ms ease;
      max-width: calc(100vw - 32px);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dti-pill.is-visible {
      opacity: 1;
      visibility: visible;
      transform: translateX(-50%) translateY(0);
    }
    .dti-emojis {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 0.95rem;
    }
    .dti-emoji {
      display: inline-block;
      will-change: transform, opacity;
    }
    .dti-text strong {
      font-weight: 600;
      color: var(--lumiverse-accent, #7dd3fc);
    }

    /* Discord-inspired animation modes */
    .dti-anim-pulse .dti-emoji {
      animation: dti-pulse 1.2s ease-in-out infinite;
      animation-delay: calc(var(--dti-i) * 180ms);
    }
    .dti-anim-wave .dti-emoji {
      animation: dti-wave 1.1s ease-in-out infinite;
      animation-delay: calc(var(--dti-i) * 140ms);
    }
    .dti-anim-ring .dti-emoji {
      animation: dti-ring 1.35s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
      animation-delay: calc(var(--dti-i) * 160ms);
    }
    .dti-anim-none .dti-emoji {
      animation: none;
    }

    @keyframes dti-pulse {
      0%, 100% { opacity: 0.35; transform: scale(0.85); }
      50% { opacity: 1; transform: scale(1.12); }
    }
    @keyframes dti-wave {
      0%, 60%, 100% { transform: translateY(0); opacity: 0.75; }
      30% { transform: translateY(-4px); opacity: 1; }
    }
    @keyframes dti-ring {
      0% { transform: rotate(0deg) scale(0.92); opacity: 0.65; }
      35% { transform: rotate(-14deg) scale(1.12); opacity: 1; }
      65% { transform: rotate(14deg) scale(1.06); opacity: 1; }
      100% { transform: rotate(0deg) scale(0.92); opacity: 0.65; }
    }

    /* Drawer Tab Settings UI */
    .dti-panel {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 14px;
      color: var(--lumiverse-text, #e6e8ee);
      font-size: 0.86rem;
    }
    .dti-preview-box {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 52px;
      padding: 10px 14px;
      border-radius: 12px;
      background: rgba(0, 0, 0, 0.28);
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.1));
      gap: 8px;
    }
    .dti-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .dti-label {
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      opacity: 0.7;
      margin-bottom: 6px;
      display: block;
    }
    .dti-emoji-slots {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .dti-input, .dti-select {
      width: 100%;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      background: rgba(255, 255, 255, 0.05);
      color: inherit;
      font-size: 0.88rem;
      box-sizing: border-box;
    }
    .dti-emoji-input {
      text-align: center;
      font-size: 1.15rem;
      padding: 8px 4px;
    }
    .dti-seg {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }
    .dti-btn {
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      background: rgba(255, 255, 255, 0.05);
      color: inherit;
      cursor: pointer;
      font-size: 0.8rem;
      text-transform: capitalize;
    }
    .dti-btn.is-active {
      background: var(--lumiverse-accent, #7dd3fc);
      color: #0b0e14;
      border-color: transparent;
      font-weight: 600;
    }
    .dti-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .dti-note {
      font-size: 0.74rem;
      opacity: 0.65;
      line-height: 1.4;
    }
  `);

  // 2. Floating typing indicator pill above the chat input bar
  const pillHost = ctx.dom.inject('body', `<div class="dti-pill" role="status" aria-live="polite"></div>`);
  const pillEl = pillHost?.querySelector('.dti-pill') || ctx.dom.query('.dti-pill');

  function refreshPill() {
    if (!pillEl) return;
    pillEl.style.bottom = `${config.positionOffset}px`;
    if (!config.enabled || !isGenerating) {
      pillEl.classList.remove('is-visible');
      return;
    }
    const style = getEffectiveStyle(activeCharName);
    pillEl.innerHTML = buildIndicatorHtml(activeCharName, style);
    pillEl.classList.add('is-visible');
  }

  // 3. Subscribe to Lumiverse generation lifecycle events
  const unsubStart = ctx.events.on('GENERATION_STARTED', (payload) => {
    activeCharName = resolveCharName(payload);
    isGenerating = true;
    refreshPill();
  });

  const handleStop = () => {
    isGenerating = false;
    refreshPill();
  };
  const unsubEnd = ctx.events.on('GENERATION_ENDED', handleStop);
  const unsubStop = ctx.events.on('GENERATION_STOPPED', handleStop);

  // 4. Register settings inside a ViewportDrawer Tab (not the composer)
  const tab = ctx.ui.registerDrawerTab({
    id: 'discord-typing-indicator',
    title: 'Typing Indicator',
    shortName: 'Typing',
    description: 'Customize Discord-style character typing indicators',
  });

  function renderTab() {
    if (!tab?.root) return;
    const previewName = resolveCharName();
    const hasCharOverride = Boolean(config.perChar?.[previewName]);

    tab.root.innerHTML = `
      <div class="dti-panel">
        <div class="dti-row">
          <strong>Enable Typing Indicator</strong>
          <input type="checkbox" class="dti-toggle" ${config.enabled ? 'checked' : ''} />
        </div>

        <div>
          <span class="dti-label">Live Preview</span>
          <div class="dti-preview-box">${buildIndicatorHtml(previewName, config)}</div>
        </div>

        <div>
          <span class="dti-label">3 Emoji Slots</span>
          <div class="dti-emoji-slots">
            ${config.emojis
              .map(
                (em, idx) =>
                  `<input type="text" class="dti-input dti-emoji-input" data-slot="${idx}" value="${escapeHtml(em)}" aria-label="Emoji ${idx + 1}" />`
              )
              .join('')}
          </div>
        </div>

        <div>
          <span class="dti-label">Animation Style</span>
          <div class="dti-seg">
            ${ANIMATIONS.map(
              (mode) =>
                `<button type="button" class="dti-btn ${config.animation === mode ? 'is-active' : ''}" data-anim="${mode}">${mode}</button>`
            ).join('')}
          </div>
        </div>

        <div>
          <span class="dti-label">Status Word</span>
          <select class="dti-select dti-status-select">
            ${PRESET_STATUSES.map(
              (word) => `<option value="${word}" ${config.status === word ? 'selected' : ''}>is ${word}…</option>`
            ).join('')}
          </select>
        </div>

        <div>
          <span class="dti-label">Custom Status (Overrides preset)</span>
          <input
            type="text"
            class="dti-input dti-custom-status"
            placeholder="e.g. sharpening their blade"
            value="${escapeHtml(config.customStatus)}"
          />
        </div>

        <div>
          <span class="dti-label">Vertical Offset (${config.positionOffset}px)</span>
          <input type="range" class="dti-offset" min="52" max="150" value="${config.positionOffset}" style="width:100%" />
        </div>

        <div class="dti-actions">
          <button type="button" class="dti-btn dti-surprise">✨ Surprise Me</button>
          <button type="button" class="dti-btn dti-reset">Reset Default</button>
        </div>

        <div class="dti-actions">
          <button type="button" class="dti-btn dti-save-char">Save for ${escapeHtml(previewName)}</button>
          <button type="button" class="dti-btn dti-clear-char" ${hasCharOverride ? '' : 'disabled style="opacity:0.45"'}>Clear Override</button>
        </div>

        <div class="dti-note">
          Settings apply globally unless a per-character override is saved for the active chat.
        </div>
      </div>
    `;

    const root = tab.root;
    const previewBox = root.querySelector('.dti-preview-box');
    const updatePreview = () => {
      if (previewBox) previewBox.innerHTML = buildIndicatorHtml(previewName, config);
      refreshPill();
    };

    root.querySelector('.dti-toggle')?.addEventListener('change', (e) => {
      config.enabled = e.target.checked;
      saveConfig(config);
      refreshPill();
    });

    root.querySelectorAll('.dti-emoji-input').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.slot);
        config.emojis[idx] = firstGrapheme(e.target.value, '•');
        saveConfig(config);
        updatePreview();
      });
    });

    root.querySelectorAll('[data-anim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        config.animation = btn.dataset.anim;
        saveConfig(config);
        renderTab();
        refreshPill();
      });
    });

    root.querySelector('.dti-status-select')?.addEventListener('change', (e) => {
      config.status = e.target.value;
      saveConfig(config);
      updatePreview();
    });

    root.querySelector('.dti-custom-status')?.addEventListener('input', (e) => {
      config.customStatus = e.target.value;
      saveConfig(config);
      updatePreview();
    });

    root.querySelector('.dti-offset')?.addEventListener('input', (e) => {
      config.positionOffset = Number(e.target.value);
      const label = e.target.previousElementSibling;
      if (label) label.textContent = `Vertical Offset (${config.positionOffset}px)`;
      saveConfig(config);
      refreshPill();
    });

    root.querySelector('.dti-surprise')?.addEventListener('click', () => {
      config.emojis = [...SURPRISE_EMOJIS[Math.floor(Math.random() * SURPRISE_EMOJIS.length)]];
      config.animation = ANIMATIONS[Math.floor(Math.random() * 3)]; // pulse, wave, or ring
      config.status = PRESET_STATUSES[Math.floor(Math.random() * PRESET_STATUSES.length)];
      config.customStatus = '';
      saveConfig(config);
      renderTab();
      refreshPill();
    });

    root.querySelector('.dti-reset')?.addEventListener('click', () => {
      config = {
        ...DEFAULT_CONFIG,
        emojis: [...DEFAULT_CONFIG.emojis],
        perChar: config.perChar,
      };
      saveConfig(config);
      renderTab();
      refreshPill();
    });

    root.querySelector('.dti-save-char')?.addEventListener('click', () => {
      config.perChar[previewName] = {
        emojis: [...config.emojis],
        animation: config.animation,
        status: config.status,
        customStatus: config.customStatus,
      };
      saveConfig(config);
      renderTab();
      refreshPill();
    });

    root.querySelector('.dti-clear-char')?.addEventListener('click', () => {
      delete config.perChar[previewName];
      saveConfig(config);
      renderTab();
      refreshPill();
    });
  }

  renderTab();

  return () => {
    unsubStart?.();
    unsubEnd?.();
    unsubStop?.();
    tab?.dispose?.();
    tab?.remove?.();
    removeStyle?.();
    ctx.dom.cleanup();
  };
}
