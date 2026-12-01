(() => {
  const options = {
    theme: { dark: 'Графит', oled: 'Чёрный OLED', light: 'Тёплый свет', sage: 'Шалфей' },
    font: { dm: 'DM Sans', system: 'Системный', serif: 'Playfair Display', mono: 'IBM Plex Mono', condensed: 'Roboto Narrow', file: 'Мой шрифт' },
    accent: { ice: 'Ледяной', coral: 'Коралловый', violet: 'Ирис', lime: 'Лайм', amber: 'Янтарный', custom: 'Свой цвет' },
    density: { cozy: 'Свободно', compact: 'Компактно' },
    wallpaper: { none: 'Однотонный', gradient: 'Градиент', aurora: 'Северное сияние', media: 'Мой файл' },
    effect: { none: 'Нет', glow: 'Свечение', grain: 'Зерно', scan: 'Линии' },
    particles: { off: 'Выключены', snow: 'Снег', stars: 'Звёзды', bubbles: 'Пузырьки', custom: 'Мой символ' },
    cover: { rounded: 'Скруглённая', square: 'Квадратная', disc: 'Круглая' },
    artwork: { all: 'Показывать', player: 'Только в плеере', none: 'Скрыть' },
    visualizer: { off: 'Выключен', bars: 'Полосы', wave: 'Волна' }
  };
  const sliders = {
    fontScale: [90, 125, 100, '%'],
    panelOpacity: [0, 50, 0, '%'],
    navOpacity: [0, 50, 0, '%'],
    playerOpacity: [0, 50, 0, '%'],
    artOpacity: [0, 90, 0, '%'],
    wallpaperOpacity: [0, 100, 10, '%'],
    wallpaperDim: [0, 90, 45, '%'],
    wallpaperBlur: [0, 25, 0, ' пкс']
  };
  const defaults = {
    theme: 'dark', font: 'dm', accent: 'ice', density: 'cozy', wallpaper: 'none',
    effect: 'none', particles: 'off', particleSymbol: '✦', cover: 'rounded', artwork: 'all', visualizer: 'bars',
    customAccent: '#94a1bf', motion: !matchMedia('(prefers-reduced-motion: reduce)').matches
  };
  const palette = { bg: '#111418', paper: '#181c25', ink: '#edf0f5', nav: '#181c25', player: '#181c25' };
  const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  function luminance(hex) {
    const channels = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255);
    const linear = channels.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  }
  const allowedTypes = new Set([
    'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]);
  let database;

  function normalize(value) {
    const settings = { ...defaults };
    for (const [name, choices] of Object.entries(options)) {
      if (Object.hasOwn(choices, value?.[name])) settings[name] = value[name];
    }
    for (const [name, [min, max, initial]] of Object.entries(sliders)) {
      const current = value?.[name];
      settings[name] = Number.isFinite(current) ? Math.min(max, Math.max(min, Math.round(current))) : initial;
    }
    if (validColor(value?.customAccent)) settings.customAccent = value.customAccent;
    settings.customColors = value?.customColors === true;
    settings.colors = Object.fromEntries(Object.entries(palette).map(([field, initial]) => [
      field, validColor(value?.colors?.[field]) ? value.colors[field] : initial
    ]));
    if (typeof value?.particleSymbol === 'string' && value.particleSymbol.trim()) {
      const symbol = value.particleSymbol.trim().slice(0, 16);
      settings.particleSymbol = typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter().segment(symbol)[Symbol.iterator]().next().value.segment
        : Array.from(symbol)[0];
    }
    if (typeof value?.motion === 'boolean') settings.motion = value.motion;
    return settings;
  }

  function bind(onChange) {
    for (const [name, choices] of Object.entries(options)) {
      const select = document.getElementById(name + 'Select');
      for (const [value, label] of Object.entries(choices)) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        select.append(option);
      }
      select.addEventListener('change', () => onChange(name, select.value));
    }
    for (const name of Object.keys(sliders)) {
      const input = document.getElementById(name + 'Input');
      input.addEventListener('input', () => onChange(name, input.valueAsNumber, false));
      input.addEventListener('change', () => onChange(name, input.valueAsNumber, true));
    }
    const accent = document.getElementById('customAccentInput');
    accent.addEventListener('input', () => onChange('customAccent', accent.value, false));
    accent.addEventListener('change', () => onChange('customAccent', accent.value));
    const particleSymbol = document.getElementById('particleSymbolInput');
    particleSymbol.addEventListener('change', () => onChange('particleSymbol', particleSymbol.value));
    const customColors = document.getElementById('customColorsToggle');
    customColors.addEventListener('change', () => onChange('customColors', customColors.checked));
    for (const input of document.querySelectorAll('[data-color]')) {
      input.addEventListener('input', () => onChange(input.dataset.color, input.value, false, 'colors'));
      input.addEventListener('change', () => onChange(input.dataset.color, input.value, true, 'colors'));
    }
    const motion = document.getElementById('motionToggle');
    motion.addEventListener('change', () => onChange('motion', motion.checked));
  }

  function apply(settings) {
    const body = document.body;
    for (const [name, choices] of Object.entries(options)) {
      body.dataset[name] = settings[name];
      document.getElementById(name + 'Select').value = settings[name];
      document.getElementById(name + 'Value').textContent = choices[settings[name]];
    }
    for (const [name, [, , , unit]] of Object.entries(sliders)) {
      const id = name + 'Input';
      document.getElementById(id).value = settings[name];
      document.querySelector(`output[for="${id}"]`).textContent = settings[name] + unit;
    }
    body.classList.toggle('reduce-motion', !settings.motion);
    body.style.setProperty('--custom-accent', settings.customAccent);
    body.style.setProperty('--font-scale', settings.fontScale / 100);
    body.style.setProperty('--panel-opacity', 1 - settings.panelOpacity / 100);
    body.style.setProperty('--nav-opacity', 1 - settings.navOpacity / 100);
    body.style.setProperty('--player-opacity', 1 - settings.playerOpacity / 100);
    body.style.setProperty('--art-opacity', 1 - settings.artOpacity / 100);
    body.dataset.customColors = String(settings.customColors);
    document.getElementById('customColorsToggle').checked = settings.customColors;
    document.getElementById('customColorGrid').hidden = !settings.customColors;
    const text = luminance(settings.colors.ink);
    let lowContrast = false;
    for (const input of document.querySelectorAll('[data-color]')) {
      const name = input.dataset.color;
      const color = settings.colors[name];
      input.value = color;
      body.style.setProperty('--custom-' + name, color);
      const shade = luminance(color);
      lowContrast ||= name !== 'ink' && (Math.max(shade, text) + .05) / (Math.min(shade, text) + .05) < 4.5;
    }
    document.getElementById('contrastStatus').hidden = !settings.customColors || !lowContrast;
    body.style.setProperty('--wallpaper-opacity', 1 - settings.wallpaperOpacity / 100);
    body.style.setProperty('--wallpaper-dim', settings.wallpaperDim / 100);
    body.style.setProperty('--wallpaper-blur', settings.wallpaperBlur + 'px');
    document.getElementById('motionToggle').checked = settings.motion;
    document.getElementById('customAccentInput').value = settings.customAccent;
    document.getElementById('particleSymbolInput').value = settings.particleSymbol;
    document.getElementById('particleSymbolRow').hidden = settings.particles !== 'custom';
    window.HiiroParticles?.apply({ type: settings.particles, symbol: settings.particleSymbol, motion: settings.motion, color: getComputedStyle(body).getPropertyValue('--accent-text').trim() });
    document.getElementById('customColorRow').hidden = settings.accent !== 'custom';
    const visualizer = document.getElementById('visualizer');
    visualizer.dataset.style = settings.visualizer;
    visualizer.hidden = settings.visualizer === 'off';
    const themeColors = { dark: '#111418', oled: '#080809', light: '#e8e7e4', sage: '#202922' };
    document.querySelector('meta[name=theme-color]').content = settings.customColors ? settings.colors.bg : themeColors[settings.theme];
  }

  function openDatabase() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        if (!window.indexedDB) throw new Error('В этом браузере хранилище файлов недоступно.');
        const request = indexedDB.open('hiiro-private-media', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('files');
        request.onsuccess = () => {
          request.result.onversionchange = () => { request.result.close(); database = null; };
          resolve(request.result);
        };
        request.onerror = () => reject(new Error('Не удалось открыть хранилище файлов.'));
        request.onblocked = () => reject(new Error('Закрой другие вкладки Hiiro и попробуй снова.'));
      }).catch(error => { database = null; throw error; });
    }
    return database;
  }

  async function transaction(mode, action) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const handle = db.transaction('files', mode);
      const request = action(handle.objectStore('files'));
      handle.oncomplete = () => resolve(request.result);
      handle.onabort = handle.onerror = () => reject(new Error('Хранилище недоступно или на устройстве мало места.'));
    });
  }

  const getMedia = key => transaction('readonly', store => store.get(key));
  const setMedia = (key, file) => transaction('readwrite', store => file ? store.put(file, key) : store.delete(key));

  async function validate(file, maxMb) {
    if (!file || !allowedTypes.has(file.type)) throw new Error('Выбери JPG, PNG, GIF, WebP, AVIF, MP4, MOV или WebM.');
    if (!file.size || file.size > maxMb * 1024 * 1024) throw new Error(`Размер файла должен быть до ${maxMb} МБ.`);
    const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
    const isIsoMedia = ascii(4, 8) === 'ftyp';
    const brands = ascii(8, bytes.length);
    const valid = {
      'image/jpeg': bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
      'image/png': bytes[0] === 137 && ascii(1, 4) === 'PNG' && bytes[4] === 13 && bytes[5] === 10,
      'image/gif': ['GIF87a', 'GIF89a'].includes(ascii(0, 6)),
      'image/webp': ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP',
      'image/avif': isIsoMedia && /avif|avis/.test(brands),
      'video/mp4': isIsoMedia && !/avif|avis/.test(brands),
      'video/quicktime': isIsoMedia && !/avif|avis/.test(brands),
      'video/webm': bytes[0] === 26 && bytes[1] === 69 && bytes[2] === 223 && bytes[3] === 163
    };
    if (!valid[file.type]) throw new Error('Содержимое файла не соответствует его формату.');
    return file;
  }

  async function fontFace(file) {
    if (!file?.size || file.size > 5 * 1024 * 1024) throw new Error('Выбери WOFF2, WOFF, TTF или OTF до 5 МБ.');
    if (typeof FontFace !== 'function' || !document.fonts) throw new Error('Этот браузер не поддерживает пользовательские шрифты.');
    const buffer = await file.arrayBuffer();
    const signature = new DataView(buffer);
    const valid = [0x774f4632, 0x774f4646, 0x00010000, 0x4f54544f];
    if (buffer.byteLength < 16 || !valid.includes(signature.getUint32(0))) throw new Error('Файл не похож на поддерживаемый шрифт.');
    try { return await new FontFace('HiiroCustom', buffer).load(); }
    catch { throw new Error('Браузер не смог открыть этот шрифт.'); }
  }

  function objectSource(file) {
    return { type: file.type, url: URL.createObjectURL(file) };
  }

  function mediaNode(source, motion, onError) {
    const video = source.type.startsWith('video/');
    const frozenImage = !motion && /\/(gif|webp|avif|png)$/.test(source.type);
    const element = document.createElement(video ? 'video' : 'img');
    if (onError) element.addEventListener('error', onError, { once: true });
    element.setAttribute('aria-hidden', 'true');
    if (video) {
      element.preload = motion ? 'auto' : 'metadata';
      element.muted = true;
      element.defaultMuted = true;
      element.setAttribute('muted', '');
      element.playsInline = true;
      element.loop = motion;
      element.autoplay = motion;
      element.disablePictureInPicture = true;
    } else {
      element.alt = '';
      element.decoding = 'async';
    }
    if (frozenImage) {
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      element.addEventListener('load', () => {
        const scale = Math.min(1, 1280 / Math.max(element.naturalWidth, element.naturalHeight));
        canvas.width = Math.max(1, Math.round(element.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(element.naturalHeight * scale));
        canvas.getContext('2d')?.drawImage(element, 0, 0, canvas.width, canvas.height);
      }, { once: true });
      element.src = source.url;
      return canvas;
    }
    element.src = source.url;
    return element;
  }

  window.HiiroAppearance = { normalize, bind, apply, getMedia, setMedia, validate, fontFace, objectSource, mediaNode };
})();
