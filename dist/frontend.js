const STORAGE_KEY = 'spindle_discord_typing_indicator_v1';
const FONT_LINK_ID = 'dti-google-fonts-link';
const MAX_GIF_BYTES = 400 * 1024; // ~400 KB limit to stay safe inside localStorage

const DEFAULT_CONFIG = {
  enabled: true,
  emojis: ['✨', '🌙', '✨'],
  animation: 'wave', // 'pulse' | 'wave' | 'ring' | 'none'
  font: 'bubbly', // 'default' | 'bubbly' | 'soft' | 'handwritten' | 'pixel' | 'dreamy'
  status: 'typing',
  customStatus: '',
  positionOffset: 76,
  perChar: {},
};

const FONT_STYLES = {
  default: {
    label: 'Theme Default',
    family: 'inherit',
    size: '0.84rem',
    style: 'normal',
  },
  bubbly: {
    label: 'Bubbly (Fredoka)',
    family: "'Fredoka', 'Nunito', ui-rounded, sans-serif",
    size: '0.88rem',
    style: 'normal',
  },
  soft: {
    label: 'Soft Rounded (Nunito)',
    family: "'Nunito', ui-rounded, sans-serif",
    size: '0.86rem',
    style: 'normal',
  },
  handwritten: {
    label: 'Handwritten (Gaegu)',
    family: "'Gaegu', cursive",
    size: '1.05rem',
    style: 'normal',
  },
  pixel: {
    label: 'Cute Pixel (Silkscreen)',
    family: "'Silkscreen', monospace",
    size: '0.72rem',
    style: 'normal',
  },
  dreamy: {
    label: 'Dreamy Serif (Playfair)',
    family: "'Playfair Display', Georgia, serif",
    size: '0.88rem',
    style: 'italic',
  },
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
  ['🍓', '🍰', '🎀'],
  ['🐾', '☁️', '🐾'],
  ['🫧', '🪼', '💧'],
  ['🥀', '🖤', '🥀'],
  ['🍵', '📖', '🕯️'],
  ['⭐', '💫', '🌟'],
  ['🦋', '🌸', '🦋'],
];

const ANIMATIONS = ['pulse', 'wave', 'ring', 'none'];

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      ...DEFAULT_CONFIG,
      ...saved,
      emojis: Array.isArray(saved.emojis) && saved.emojis.length === 3 ? saved.emojis : [...DEFAULT_CONFIG.emojis],
      font: FONT_STYLES[saved.font] ? saved.font : DEFAULT_CONFIG.font,
      perChar: saved.perChar && typeof saved.perChar === 'object' ? saved.perChar : {},
    };
  } catch {
    return { ...DEFAULT_CONFIG, emojis: [...DEFAULT_CONFIG.emojis], perChar: {} };
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isImageEmote(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return /^(https?:\/\/|data:image\/)/i.test(trimmed);
}

function isDataImage(val) {
  return typeof val === 'string' && /^data:image\//i.test(val.trim());
}

function sanitizeEmoteInput(raw, fallback = '•') {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  if (isImageEmote(trimmed)) return trimmed;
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
  let statusNotice = '';

  // Load cute Google Fonts cleanly
  let fontLink = document.getElementById(FONT_LINK_ID);
  if (!fontLink) {
    fontLink = document.createElement('link');
    fontLink.id = FONT_LINK_ID;
    fontLink.rel = 'stylesheet';
    fontLink.href =
      'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Gaegu:wght@700&family=Nunito:wght@600;700&family=Playfair+Display:ital,wght@1,600&family=Silkscreen&display=swap';
    document.head.appendChild(fontLink);
  }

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

    const heading = document.querySelector('header h1, header h2, [data-chat-title]');
    if (heading?.textContent?.trim()) return heading.textContent.trim();

    return activeCharName || 'Character';
  }

  function getEffectiveStyle(charName) {
    const override = charName && config.perChar?.[charName];
    return override ? { ...config, ...override } : config;
  }

  function getStatusText(style) {
    const custom = (style.customStatus || '').trim();
    const verb = custom || style.status || 'typing';
    return `is ${verb}…`;
  }

  function getFontInlineStyle(style) {
    const f = FONT_STYLES[style.font] || FONT_STYLES.default;
    return `font-family:${f.family};font-size:${f.size};font-style:${f.style};`;
  }

  function renderSingleEmote(val) {
    if (isImageEmote(val)) {
      return `<img class="dti-emote-img" src="${escapeHtml(val.trim())}" alt="" draggable="false" />`;
    }
    return escapeHtml(val || '•');
  }

  function buildIndicatorHtml(charName, style) {
    const animClass = `dti-anim-${style.animation || 'wave'}`;
    const emojisHtml = style.emojis
      .map((em) => `<span class="dti-emoji">${renderSingleEmote(em)}</span>`)
      .join('');
    return `
      <span class="dti-inner" style="${getFontInlineStyle(style)}">
        <span class="dti-emojis ${animClass}" aria-hidden="true">${emojisHtml}</span>
        <span class="dti-text"><strong>${escapeHtml(charName)}</strong> ${escapeHtml(getStatusText(style))}</span>
      </span>
    `;
  }

  const removeStyle = ctx.dom.addStyle(`
    .dti-pill {
      position: fixed;
      left: 50%;
      bottom: ${config.positionOffset}px;
      transform: translateX(-50%) translateY(6px);
      display: inline-flex;
      align-items: center;
      padding: 6px 14px;
      border-radius: 999px;
      background: var(--lumiverse-surface, rgba(22, 24, 30, 0.92));
      color: var(--lumiverse-text, #e6e8ee);
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      box-shadow: 0 6px 22px rgba(0, 0, 0, 0.35);
      backdrop-filter: blur(10px);
      line-height: 1.2;
      z-index: 44;
      pointer-events: none;
      opacity: 0;
      visibility: hidden;
      transition: opacity 160ms ease, transform 160ms ease, visibility 160ms ease;
      max-width: calc(100vw - 32px);
    }
    .dti-pill.is-visible {
      opacity: 1;
      visibility: visible;
      transform: translateX(-50%) translateY(0);
    }
    .dti-inner {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dti-emojis {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .dti-emoji {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      min-height: 18px;
      font-size: 1rem;
      font-style: normal;
      transform-origin: center center;
      will-change: transform, opacity;
    }
    .dti-emote-img {
      width: 20px;
      height: 20px;
      object-fit: contain;
      display: block;
      border-radius: 4px;
    }
    .dti-text strong {
      font-weight: 600;
      color: var(--lumiverse-accent, #7dd3fc);
    }

    /* Fixed, distinct animation modes with explicit nth-child delays */
    .dti-anim-pulse .dti-emoji {
      animation: dti-pulse-kf 1.15s ease-in-out infinite !important;
    }
    .dti-anim-wave .dti-emoji {
      animation: dti-wave-kf 1.05s ease-in-out infinite !important;
    }
    .dti-anim-ring .dti-emoji {
      animation: dti-ring-kf 1.1s ease-in-out infinite !important;
    }
    .dti-anim-none .dti-emoji {
      animation: none !important;
    }

    .dti-emojis .dti-emoji:nth-child(1) { animation-delay: 0ms !important; }
    .dti-emojis .dti-emoji:nth-child(2) { animation-delay: 160ms !important; }
    .dti-emojis .dti-emoji:nth-child(3) { animation-delay: 320ms !important; }

    @keyframes dti-pulse-kf {
      0%, 100% { opacity: 0.28; transform: scale(0.7); }
      50% { opacity: 1; transform: scale(1.24); }
    }
    @keyframes dti-wave-kf {
      0%, 60%, 100% { transform: translateY(0); opacity: 0.8; }
      30% { transform: translateY(-6px); opacity: 1; }
    }
    @keyframes dti-ring-kf {
      0%, 100% { transform: rotate(0deg) scale(0.95); }
      18% { transform: rotate(-22deg) translateY(-2px) scale(1.14); }
      36% { transform: rotate(22deg) translateY(-2px) scale(1.14); }
      54% { transform: rotate(-14deg) scale(1.06); }
      72% { transform: rotate(12deg) scale(1.03); }
    }

    /* Drawer Tab Settings UI */
    .dti-panel {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 14px;
      color: var(--lumiverse-text, #e6e8ee);
      font-size: 0.85rem;
    }
    .dti-preview-box {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 54px;
      padding: 10px 14px;
      border-radius: 14px;
      background: rgba(0, 0, 0, 0.28);
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.1));
    }
    .dti-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .dti-label {
      font-size: 0.73rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      opacity: 0.7;
      margin-bottom: 6px;
      display: block;
    }
    .dti-slots-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .dti-slot-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .dti-slot-thumb {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      background: rgba(255, 255, 255, 0.05);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      overflow: hidden;
      font-size: 1.05rem;
    }
    .dti-slot-thumb img {
      width: 24px;
      height: 24px;
      object-fit: contain;
    }
    .dti-input, .dti-select {
      width: 100%;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--lumiverse-border, rgba(255, 255, 255, 0.14));
      background: rgba(255, 255, 255, 0.05);
      color: inherit;
      font-size: 0.84rem;
      box-sizing: border-box;
      min-width: 0;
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
      background: rgba(255, 255, 255, 0.06);
      color: inherit;
      cursor: pointer;
      font-size: 0.78rem;
      text-transform: capitalize;
      white-space: nowrap;
    }
    .dti-btn-icon {
      padding: 7px 9px;
      flex-shrink: 0;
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
    .dti-notice {
      font-size: 0.75rem;
      color: #fda4af;
      line-height: 1.35;
    }
    .dti-note {
      font-size: 0.73rem;
      opacity: 0.65;
      line-height: 1.4;
    }
  `);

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

    const slotsHtml = config.emojis
      .map((em, idx) => {
        const uploaded = isDataImage(em);
        const inputVal = uploaded ? '' : escapeHtml(em);
        const placeholder = uploaded ? 'Uploaded GIF (click ✕ to clear)' : 'Emoji or GIF URL…';
        return `
          <div class="dti-slot-row" data-slot-wrap="${idx}">
            <div class="dti-slot-thumb" data-thumb="${idx}">${renderSingleEmote(em)}</div>
            <input
              type="text"
              class="dti-input dti-emoji-input"
              data-slot="${idx}"
              value="${inputVal}"
              placeholder="${placeholder}"
              aria-label="Emote ${idx + 1}"
            />
            <button type="button" class="dti-btn dti-btn-icon dti-upload-btn" data-upload="${idx}" title="Upload small GIF/image">GIF</button>
            ${
              isImageEmote(em)
                ? `<button type="button" class="dti-btn dti-btn-icon dti-clear-slot" data-clear="${idx}" title="Reset slot">✕</button>`
                : ''
            }
            <input type="file" class="dti-file-input" data-file="${idx}" accept="image/gif,image/webp,image/png,image/apng,image/jpeg" style="display:none" />
          </div>
        `;
      })
      .join('');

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
          <span class="dti-label">3 Emote Slots (Emoji, GIF URL, or Upload)</span>
          <div class="dti-slots-list">${slotsHtml}</div>
          ${statusNotice ? `<div class="dti-notice" style="margin-top:6px;">${escapeHtml(statusNotice)}</div>` : ''}
        </div>

        <div>
          <span class="dti-label">Font Style</span>
          <select class="dti-select dti-font-select">
            ${Object.entries(FONT_STYLES)
              .map(
                ([key, info]) =>
                  `<option value="${key}" ${config.font === key ? 'selected' : ''}>${escapeHtml(info.label)}</option>`
              )
              .join('')}
          </select>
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
            placeholder="e.g. scheming cutely"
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
          Tip: If your GIF is already animated, set Animation Style to <strong>None</strong> or <strong>Wave</strong> for the cleanest look.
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
        const val = e.target.value;
        config.emojis[idx] = sanitizeEmoteInput(val, '•');
        statusNotice = '';
        saveConfig(config);

        const thumb = root.querySelector(`[data-thumb="${idx}"]`);
        if (thumb) thumb.innerHTML = renderSingleEmote(config.emojis[idx]);
        updatePreview();
      });
    });

    root.querySelectorAll('.dti-upload-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = btn.dataset.upload;
        root.querySelector(`.dti-file-input[data-file="${idx}"]`)?.click();
      });
    });

    root.querySelectorAll('.dti-file-input').forEach((fileInput) => {
      fileInput.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.file);
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > MAX_GIF_BYTES) {
          statusNotice = `GIF is too large (${Math.round(file.size / 1024)} KB). Keep uploads under 400 KB or paste a direct GIF URL instead.`;
          renderTab();
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          const prev = config.emojis[idx];
          config.emojis[idx] = String(reader.result || '•');
          if (!saveConfig(config)) {
            config.emojis[idx] = prev;
            statusNotice = 'Browser storage is full—try a smaller GIF or paste a direct URL.';
          } else {
            statusNotice = '';
          }
          renderTab();
          refreshPill();
        };
        reader.readAsDataURL(file);
      });
    });

    root.querySelectorAll('.dti-clear-slot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.clear);
        config.emojis[idx] = DEFAULT_CONFIG.emojis[idx] || '✨';
        statusNotice = '';
        saveConfig(config);
        renderTab();
        refreshPill();
      });
    });

    root.querySelector('.dti-font-select')?.addEventListener('change', (e) => {
      config.font = e.target.value;
      saveConfig(config);
      updatePreview();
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
      const fontKeys = Object.keys(FONT_STYLES).filter((k) => k !== 'default');
      config.emojis = [...SURPRISE_EMOJIS[Math.floor(Math.random() * SURPRISE_EMOJIS.length)]];
      config.animation = ANIMATIONS[Math.floor(Math.random() * 3)];
      config.font = fontKeys[Math.floor(Math.random() * fontKeys.length)];
      config.status = PRESET_STATUSES[Math.floor(Math.random() * PRESET_STATUSES.length)];
      config.customStatus = '';
      statusNotice = '';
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
      statusNotice = '';
      saveConfig(config);
      renderTab();
      refreshPill();
    });

    root.querySelector('.dti-save-char')?.addEventListener('click', () => {
      config.perChar[previewName] = {
        emojis: [...config.emojis],
        animation: config.animation,
        font: config.font,
        status: config.status,
        customStatus: config.customStatus,
      };
      if (!saveConfig(config)) {
        delete config.perChar[previewName];
        statusNotice = 'Storage full—use GIF URLs instead of uploaded files for per-character saves.';
      } else {
        statusNotice = '';
      }
      renderTab();
      refreshPill();
    });

    root.querySelector('.dti-clear-char')?.addEventListener('click', () => {
      delete config.perChar[previewName];
      statusNotice = '';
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
    document.getElementById(FONT_LINK_ID)?.remove();
    ctx.dom.cleanup();
  };
}
