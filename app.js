(() => {
  const $ = selector => document.querySelector(selector);
  const localLibraryKey = 'hiiro-library-v1';
  const localSettingsKey = 'hiiro-settings-v1';
  const legacyKeys = { [localLibraryKey]: 'melo-library-v1', [localSettingsKey]: 'melo-settings-v1' };
  const appearance = window.HiiroAppearance;
  const normalizeSettings = appearance.normalize;
  const defaults = normalizeSettings({});
  const demos = [
    { id: 'demo-1', url: 'https://soundcloud.com/forss/flickermood', title: 'Flickermood', artist: 'Forss', kind: 'track' },
    { id: 'demo-2', url: 'https://soundcloud.com/forss/sets/soulhack', title: 'Soulhack', artist: 'Forss', kind: 'playlist' }
  ];
  const fields = 'id,user_id,url,title,artist,kind,cover_url,created_at';
  const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character]);
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const config = window.SUPABASE_CONFIG;
  let client;
  let profile = null;
  let accountState = config ? 'loading' : 'local';
  let identity = 0;
  let items = readLocal(localLibraryKey, demos);
  let settings = normalizeSettings(readLocal(localSettingsKey, {}));
  let preferencesQueue = Promise.resolve();
  let view = 'library';
  let filter = 'all';
  let shared = [];
  let sharedItems = [];
  let sharedOwner = null;
  let sharedRequest = 0;
  let activeItem;
  let playerState;
  let toastTimer;
  let wallpaperSource;
  let customFont;
  let fontVersion = 0;
  let wallpaperVersion = 0;
  let renderedWallpaper;
  let coverView = null;
  const coverSources = new Map();
  const coverRenderIds = new WeakMap();
  let coverVersion = 0;

  const mediaOwner = () => profile ? 'profile:' + profile.user_id : 'local';
  const wallpaperKey = () => mediaOwner() + ':wallpaper';
  const fontKey = () => mediaOwner() + ':font';
  const coverKey = item => mediaOwner() + ':cover:' + item.id;

  function forgetSources() {
    wallpaperVersion++;
    fontVersion++;
    showFont(null);
    coverVersion++;
    if (wallpaperSource) URL.revokeObjectURL(wallpaperSource.url);
    wallpaperSource = null;
    for (const source of coverSources.values()) URL.revokeObjectURL(source.url);
    coverSources.clear();
    renderWallpaper();
    $('#coverModal').close();
    coverView = null;
  }

  function showFont(face) {
    if (customFont) document.fonts.delete(customFont);
    customFont = face;
    if (face) document.fonts.add(face);
    document.body.style.setProperty('--custom-font', face ? 'HiiroCustom, sans-serif' : 'system-ui, sans-serif');
    $('#removeFont').disabled = !face || !allowLibrary();
  }

  async function loadFont() {
    const request = ++fontVersion;
    try {
      const file = await appearance.getMedia(fontKey());
      if (!file || request !== fontVersion) return;
      const face = await appearance.fontFace(file);
      if (request === fontVersion) {
        showFont(face);
        setNotice('#fontFileStatus', '');
      }
    } catch { /* The browser continues to use its system font. */ }
  }

  async function changeFont(file) {
    if (!allowLibrary()) return;
    const request = ++fontVersion;
    const key = fontKey();
    $('#fontFileInput').disabled = true;
    $('#removeFont').disabled = true;
    try {
      const face = file ? await appearance.fontFace(file) : null;
      if (request !== fontVersion) return;
      await appearance.setMedia(key, file);
      if (request !== fontVersion) return;
      showFont(face);
      updateSettings('font', file ? 'file' : 'system');
      setNotice('#fontFileStatus', file ? 'Шрифт сохранён на устройстве.' : 'Свой шрифт удалён.');
    } catch (error) {
      if (request === fontVersion) setNotice('#fontFileStatus', error.message);
    } finally {
      if (request === fontVersion) {
        $('#fontFileInput').disabled = !allowLibrary();
        $('#removeFont').disabled = !customFont || !allowLibrary();
      }
    }
  }

  function renderWallpaper() {
    const host = $('#wallpaper');
    const source = settings.wallpaper === 'media' && wallpaperSource;
    const key = source ? source.url + ':' + settings.motion : '';
    $('#removeWallpaper').disabled = !wallpaperSource || !allowLibrary();
    if (settings.wallpaper === 'media' && !source && !$('#appearanceStatus').textContent) {
      setNotice('#appearanceStatus', 'Выбери файл фона на этом устройстве.');
    }
    if (key === renderedWallpaper) return;
    renderedWallpaper = key;
    host.replaceChildren();
    if (source) host.append(appearance.mediaNode(source, settings.motion, () => {
      if (renderedWallpaper !== key) return;
      setNotice('#appearanceStatus', 'Safari не смог показать этот фон. Для видео попробуй MP4.');
    }));
  }

  async function loadWallpaper() {
    const current = ++wallpaperVersion;
    try {
      const file = await appearance.getMedia(wallpaperKey());
      if (!file || current !== wallpaperVersion) return;
      wallpaperSource = appearance.objectSource(file);
      if (settings.wallpaper === 'media') setNotice('#appearanceStatus', '');
      renderWallpaper();
    } catch { /* The built-in appearance remains usable without local file storage. */ }
  }

  async function changeWallpaper(file) {
    const revision = identity;
    const version = ++wallpaperVersion;
    const key = wallpaperKey();
    $('#wallpaperInput').disabled = true;
    $('#removeWallpaper').disabled = true;
    try {
      if (file) await appearance.validate(file, 24);
      if (revision !== identity || version !== wallpaperVersion) return;
      await appearance.setMedia(key, file);
      if (revision !== identity || version !== wallpaperVersion) return;
      if (wallpaperSource) URL.revokeObjectURL(wallpaperSource.url);
      wallpaperSource = file ? appearance.objectSource(file) : null;
      updateSettings('wallpaper', file ? 'media' : 'none');
      setNotice('#appearanceStatus', file ? 'Фон сохранён на устройстве.' : 'Фон удалён.');
    } catch (error) {
      if (revision === identity) setNotice('#appearanceStatus', error.message);
    } finally {
      if (revision === identity) {
        $('#wallpaperInput').disabled = !allowLibrary();
        renderWallpaper();
      }
    }
  }

  async function hydrateCover(node, item) {
    const key = coverKey(item);
    const version = coverVersion;
    const request = {};
    coverRenderIds.set(node, request);
    try {
      let source = coverSources.get(key);
      if (!source) {
        const file = await appearance.getMedia(key);
        if (!file || version !== coverVersion) return;
        source = coverSources.get(key);
        if (!source) {
          source = appearance.objectSource(file);
          coverSources.set(key, source);
        }
      }
      if (!node.isConnected || version !== coverVersion || coverRenderIds.get(node) !== request) return;
      const custom = appearance.mediaNode(source, settings.motion, () => {
        if (custom.parentNode === node) custom.remove();
      });
      // Keep SoundCloud artwork behind the custom cover as a fallback.
      node.append(custom);
    } catch { /* The original artwork remains visible. */ }
  }

  function renderNowArt() {
    const artHost = $('#nowArt');
    coverRenderIds.delete(artHost);
    if (!activeItem) return;
    artHost.innerHTML = art(activeItem, settings.artwork !== 'none');
    if (settings.artwork !== 'none' && items.includes(activeItem)) hydrateCover(artHost, activeItem);
  }

  function showCover(item) {
    coverView = item;
    $('#coverTitle').textContent = item.title;
    setNotice('#coverStatus', '');
    $('#coverModal').showModal();
  }

  async function changeCover(file) {
    const item = coverView;
    if (!item || !items.includes(item)) return;
    const revision = identity;
    const key = coverKey(item);
    if ($('#coverInput').disabled) return;
    $('#coverInput').disabled = true;
    $('#removeCover').disabled = true;
    $('#deleteTrack').disabled = true;
    try {
      if (file) await appearance.validate(file, 8);
      if (revision !== identity) return;
      await appearance.setMedia(key, file);
      if (revision !== identity) return;
      coverVersion++;
      const original = coverSources.get(key);
      if (original) URL.revokeObjectURL(original.url);
      coverSources.delete(key);
      renderLibrary();
      renderNowArt();
      if (coverView === item) setNotice('#coverStatus', file ? 'Обложка сохранена на устройстве.' : 'Исходная обложка восстановлена.');
    } catch (error) {
      if (revision === identity && coverView === item) setNotice('#coverStatus', error.message);
    } finally {
      $('#coverInput').disabled = false;
      $('#removeCover').disabled = false;
      $('#deleteTrack').disabled = false;
    }
  }

  function readLocal(key, fallback) {
    try {
      const saved = localStorage.getItem(key) ?? localStorage.getItem(legacyKeys[key]);
      return JSON.parse(saved) ?? fallback;
    }
    catch { return fallback; }
  }

  function storeLocal(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
  }

  function setNotice(id, message) {
    const element = $(id);
    element.textContent = message;
    element.hidden = !message;
  }

  function applySettings() {
    appearance.apply(settings);
    if (settings.font === 'file' && !customFont && !$('#fontFileStatus').textContent) {
      setNotice('#fontFileStatus', 'Выбери свой шрифт на этом устройстве.');
    }
    renderWallpaper();
  }

  function allowLibrary() {
    return ['local', 'guest', 'active', 'unavailable'].includes(accountState);
  }

  function initials(name) {
    return Array.from(String(name || 'M').trim())[0]?.toLocaleUpperCase('ru') || 'M';
  }

  function art(item, show = settings.artwork === 'all') {
    const cover = show && /^https:\/\/[a-z0-9-]+\.sndcdn\.com\//i.test(item.cover_url || '');
    return cover ? `<img alt="" loading="lazy" referrerpolicy="no-referrer" src="${esc(item.cover_url)}">` : item.kind === 'playlist' ? '◒' : '♪';
  }

  function libraryCards(records, editable) {
    return records.map(item => `
      <article class="library-card" data-id="${esc(item.id)}">
        <div class="art">${art(item)}</div>
        <div class="card-copy"><strong>${esc(item.title)}</strong><small>${esc(item.artist || 'SoundCloud')} · <span class="kind">${item.kind === 'playlist' ? 'плейлист' : 'трек'}</span></small></div>
        <div class="card-actions">
          <button type="button" class="icon-button play-mini" data-action="play" aria-label="Воспроизвести ${esc(item.title)}">▶</button>
          ${editable ? `<button type="button" class="icon-button" data-action="cover" aria-label="Настроить ${esc(item.title)}">⋯</button>` : ''}
        </div>
      </article>`).join('');
  }

  function renderLibrary() {
    const allowed = allowLibrary();
    const filtered = filter === 'all' ? items : items.filter(item => item.kind === filter);
    const playlists = items.filter(item => item.kind === 'playlist').length;
    $('#addButton').disabled = !allowed;
    $('#libraryList').innerHTML = allowed ? libraryCards(filtered, true) : '';
    if (allowed && settings.artwork === 'all') {
      $('#libraryList').querySelectorAll('article .art').forEach((node, index) => hydrateCover(node, filtered[index]));
    }
    $('#emptyLibrary').hidden = !allowed || items.length > 0;
    $('#statsRow').hidden = !allowed;
    $('#statsRow').innerHTML = `<div class="stat"><b>${items.length}</b><span>записей</span></div><div class="stat"><b>${items.length - playlists}</b><span>треков</span></div><div class="stat"><b>${playlists}</b><span>плейлистов</span></div>`;
    setNotice('#libraryStatus', allowed && items.length && !filtered.length ? 'Записей этого типа пока нет.' :
      accountState === 'loading' ? 'Загружаем библиотеку…' :
      accountState === 'suspended' ? 'Доступ к аккаунту приостановлен.' :
      accountState === 'error' ? 'Не удалось загрузить аккаунт. Попробуй обновить страницу.' : '');
  }

  function resetPlayback() {
    HiiroWidget.destroy();
    activeItem = null;
    playerState = null;
    $('#nowTitle').textContent = 'Выбери сохранённый трек';
    $('#nowArtist').textContent = 'SoundCloud Widget';
    $('#nowType').textContent = 'готово к музыке';
    $('#playButton').textContent = '▶';
    coverRenderIds.delete($('#nowArt'));
    $('#nowArt').textContent = '♪';
    $('#visualizer').dataset.playing = 'false';
    showPlayer(false);
  }

  function showPlayer(show) {
    $('#playerPanel').hidden = !show;
    $('#playButton').setAttribute('aria-expanded', String(show));
    $('#playButton').setAttribute('aria-label', show ? 'Свернуть плеер' : 'Открыть плеер');
  }

  function playItem(item) {
    if (item === activeItem) {
      showPlayer(true);
      return;
    }
    let permalink;
    try { permalink = HiiroWidget.normalize(item.url); }
    catch (error) { return showToast(error.message); }
    HiiroLocalEq.pause();
    activeItem = item;
    $('#nowTitle').textContent = item.title;
    $('#nowArtist').textContent = item.artist || 'SoundCloud';
    $('#nowType').textContent = item.kind === 'playlist' ? 'плейлист' : 'трек';
    renderNowArt();
    $('#soundcloudLink').href = permalink;
    showPlayer(true);
    updatePlayer('loading');
    HiiroWidget.load(item, $('#widgetHost'), updatePlayer);
  }

  function updatePlayer(state) {
    if (state === 'play') HiiroLocalEq.pause();
    playerState = state;
    $('#visualizer').dataset.playing = String(state === 'play');
    const messages = {
      loading: 'Загружаем SoundCloud…',
      ready: 'Нажми «Слушать» или кнопку в виджете.',
      native: 'Запусти музыку кнопкой в виджете.',
      slow: 'SoundCloud загружается дольше обычного. Можно открыть запись по ссылке ниже.',
      error: 'SoundCloud не смог воспроизвести запись. Проверь её по ссылке ниже.'
    };
    $('#widgetStatus').textContent = messages[state] || '';
    $('#widgetStatus').hidden = !messages[state];
    $('#widgetPlay').disabled = !['ready', 'play', 'pause', 'finish'].includes(state);
    $('#widgetPlay').textContent = state === 'play' ? 'Пауза' : 'Слушать';
    $('#playButton').textContent = state === 'play' ? '♫' : '▶';
  }

  function closeShared() {
    sharedRequest++;
    if (sharedItems.includes(activeItem)) resetPlayback();
    sharedOwner = null;
    sharedItems = [];
    $('#sharedLibrary').hidden = true;
    $('#sharedList').replaceChildren();
  }

  function renderFriends() {
    const online = accountState === 'active';
    $('#refreshFriends').hidden = !online;
    $('#friendsList').innerHTML = shared.map(friend => `
      <article class="friend-card"><span class="friend-avatar">${esc(initials(friend.display_name))}</span>
      <div><strong>${esc(friend.display_name)}</strong><small>Открыл доступ к библиотеке</small></div>
      <button type="button" data-owner="${esc(friend.owner_id)}">Открыть</button></article>`).join('');
    $('#emptyFriends').hidden = shared.length > 0;
    $('#emptyFriends p').textContent = online ? 'Библиотека появится здесь, когда друг откроет тебе доступ.' :
      config ? 'Войди, чтобы смотреть открытые тебе библиотеки.' : 'Профили друзей появятся после подключения аккаунтов.';
  }

  async function rpc(name, args) {
    const { data, error } = await client.rpc(name, args);
    if (error) throw error;
    return data;
  }

  async function loadFriends() {
    if (accountState !== 'active') return;
    const current = identity;
    try {
      const updated = await rpc('list_shared_libraries');
      if (current !== identity) return;
      shared = updated || [];
      if (sharedOwner && !shared.some(friend => friend.owner_id === sharedOwner)) closeShared();
      renderFriends();
      setNotice('#friendsStatus', '');
    } catch {
      if (current !== identity) return;
      closeShared();
      shared = [];
      renderFriends();
      setNotice('#friendsStatus', 'Не удалось обновить доступы. Попробуй ещё раз.');
    }
  }

  async function openShared(ownerId) {
    const current = identity;
    closeShared();
    const request = sharedRequest;
    await loadFriends();
    if (current !== identity || request !== sharedRequest || view !== 'friends') return;
    const friend = shared.find(row => row.owner_id === ownerId);
    if (!friend) return;
    const { data, error } = await client.from('library_items').select(fields).eq('user_id', ownerId).order('created_at', { ascending: false });
    if (current !== identity || request !== sharedRequest || view !== 'friends') return;
    if (error) return setNotice('#friendsStatus', 'Не удалось открыть библиотеку.');
    sharedOwner = ownerId;
    sharedItems = data || [];
    $('#sharedTitle').textContent = friend.display_name;
    $('#sharedList').innerHTML = sharedItems.length ? libraryCards(sharedItems, false) : '<p class="modal-copy">Библиотека пока пуста.</p>';
    $('#sharedLibrary').hidden = false;
  }

  function setView(name) {
    view = name;
    if (name !== 'friends') closeShared();
    document.querySelectorAll('[data-view]').forEach(section => section.classList.toggle('active', section.dataset.view === name));
    document.querySelectorAll('[data-nav]').forEach(button => {
      button.classList.toggle('active', button.dataset.nav === name);
      if (button.dataset.nav === name) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (name === 'friends') loadFriends();
    window.scrollTo(0, 0);
  }

  function showAccount() {
    renderAccount();
    $('#accountModal').showModal();
    if (accountState === 'active') listGrants();
  }

  function renderAccount() {
    const name = profile?.display_name || 'Локальный режим';
    const statuses = {
      local: 'Данные на этом устройстве', guest: 'Можно войти или создать аккаунт',
      loading: 'Проверяем вход…', active: 'Синхронизация через Supabase',
      suspended: 'Аккаунт приостановлен', unavailable: 'Сервис аккаунтов недоступен', error: 'Не удалось загрузить аккаунт'
    };
    $('#accountName').textContent = name;
    $('#accountStatus').textContent = statuses[accountState];
    $('#accountButton').textContent = initials(profile?.display_name);
    let account = `<div class="account-box"><h3>${esc(name)}</h3><p>${statuses[accountState]}</p></div>`;
    if (accountState === 'local') {
      account += '<div class="account-box"><p>Библиотека и оформление хранятся в этом браузере. Для друзей нужны подключённый Supabase и отдельные аккаунты.</p></div>';
    } else if (accountState === 'guest') {
      account += `<div class="account-box"><form id="authForm">
        <label class="field-label">Имя <span>для регистрации</span><input name="displayName" autocomplete="nickname" maxlength="80"></label>
        <label class="field-label">Электронная почта<input type="email" name="email" required autocomplete="email"></label>
        <label class="field-label">Пароль<input type="password" name="password" required autocomplete="current-password"></label>
        <div class="form-actions"><button class="primary-button" value="login">Войти</button><button class="secondary-button" value="signup">Создать аккаунт</button></div>
      </form><p id="authResult" class="form-error" role="status"></p></div>`;
    } else if (profile) {
      account += '<div class="form-actions"><button type="button" class="secondary-button" data-action="signout">Выйти</button></div>';
    }
    if (accountState === 'active') {
      account += `<div class="account-box"><h3>Профиль</h3><form id="profileForm"><label class="field-label">Имя<input name="displayName" required maxlength="80" value="${esc(name)}"></label><button class="secondary-button">Сохранить имя</button></form>
        <p class="profile-code">Твой код для друзей <code>${esc(profile.user_id)}</code></p><button class="account-link" data-action="copy-id" type="button">Скопировать код</button></div>
        <div class="account-box"><h3>Кто видит мою библиотеку</h3><p>Ты открываешь другу всю коллекцию, включая будущие записи. Оформление остаётся приватным.</p>
        <form id="grantForm"><label class="field-label">Код профиля друга<input name="viewerId" required maxlength="36" autocomplete="off"></label><button class="secondary-button">Найти профиль</button></form>
        <div id="grantCandidate"></div><div id="grantsList"></div></div>`;
      if (profile.is_admin) {
        account += `<div class="account-box"><h3>Администрирование</h3><div class="form-actions"><button type="button" class="secondary-button" data-action="admin">Профили</button><button type="button" class="secondary-button" data-action="audit">Журнал действий</button></div><div id="adminList"></div></div>`;
      }
    }
    $('#accountPanel').innerHTML = account;
    $('#addButton').disabled = !allowLibrary();
    document.querySelectorAll('#appearanceControls input, #appearanceControls select, #appearanceControls button').forEach(input => { input.disabled = !allowLibrary(); });
    renderWallpaper();
    $('#removeFont').disabled = !customFont || !allowLibrary();
  }

  async function changeSession(session) {
    const current = ++identity;
    forgetSources();
    HiiroLocalEq.clear();
    closeShared();
    resetPlayback();
    shared = [];
    profile = null;
    accountState = session ? 'loading' : 'guest';
    items = session ? [] : readLocal(localLibraryKey, demos);
    setNotice('#appearanceStatus', '');
    setNotice('#fontFileStatus', '');
    settings = session ? { ...defaults } : normalizeSettings(readLocal(localSettingsKey, {}));
    applySettings();
    renderLibrary();
    renderFriends();
    renderAccount();
    if (!session) { loadWallpaper(); loadFont(); return; }
    try {
      const [access] = await rpc('get_my_access') || [];
      if (current !== identity) return;
      if (!access || access.user_id !== session.user.id) throw new Error('Access unavailable');
      profile = access;
      if (access.is_suspended) {
        accountState = 'suspended';
      } else {
        const [library, preferences] = await Promise.all([
          client.from('library_items').select(fields).eq('user_id', access.user_id).order('created_at', { ascending: false }),
          client.from('preferences').select('settings').eq('user_id', access.user_id).maybeSingle()
        ]);
        if (current !== identity) return;
        if (library.error || preferences.error) throw library.error || preferences.error;
        items = library.data || [];
        settings = normalizeSettings(preferences.data?.settings);
        accountState = 'active';
      }
      applySettings();
      if (view === 'friends') loadFriends();
    } catch {
      if (current !== identity) return;
      profile ||= { user_id: session.user.id };
      accountState = 'error';
    }
    renderAccount();
    renderLibrary();
    renderFriends();
    if (accountState === 'active') {
      loadWallpaper();
      loadFont();
      if ($('#accountModal').open) listGrants();
    }
  }

  async function checkAccess() {
    if (!profile || !['active', 'suspended'].includes(accountState)) return;
    const user = profile;
    const current = identity;
    try {
      const [access] = await rpc('get_my_access') || [];
      if (current !== identity) return;
      if (!access || access.is_suspended !== user.is_suspended || access.is_admin !== user.is_admin) {
        const { data } = await client.auth.getSession();
        if (current === identity) await changeSession(data.session);
        return;
      }
    } catch {
      if (current === identity && view === 'friends') closeShared();
    }
    if (view === 'friends') loadFriends();
  }

  async function bootAccounts() {
    if (!config) return;
    try {
      const project = new URL(config.url);
      if (project.protocol !== 'https:' || typeof config.anonKey !== 'string' || /^(sb_secret_|YOUR_)/.test(config.anonKey)) throw new Error('Invalid public config');
      if (config.anonKey.startsWith('eyJ')) {
        const payload = JSON.parse(atob(config.anonKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (payload.role !== 'anon') throw new Error('Invalid public key');
      } else if (!config.anonKey.startsWith('sb_publishable_')) {
        throw new Error('Invalid public key');
      }
      const sdk = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
      client = sdk.createClient(project.origin, config.anonKey);
      client.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION' || event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && session?.user.id !== profile?.user_id)) {
          setTimeout(() => changeSession(session), 0);
        }
      });
      setInterval(() => { if (!document.hidden) checkAccess(); }, 15000);
    } catch {
      accountState = 'unavailable';
      renderAccount();
      renderLibrary();
      renderFriends();
    }
  }

  async function withForm(form, task, showError = showToast) {
    if (form.dataset.busy) return;
    form.dataset.busy = 'true';
    const buttons = [...form.querySelectorAll('button')];
    buttons.forEach(button => { button.disabled = true; });
    try { await task(); }
    catch (error) { showError(error); }
    finally {
      delete form.dataset.busy;
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  async function addItem(event) {
    event.preventDefault();
    if (!allowLibrary()) return;
    const form = event.target;
    const revision = identity;
    const data = new FormData(form);
    const error = $('#addError');
    error.textContent = '';
    await withForm(form, async () => {
      const url = HiiroWidget.normalize(String(data.get('url')));
      if (items.some(item => item.url === url)) throw new Error('Эта ссылка уже в библиотеке.');
      const metadata = await HiiroWidget.getMetadata(url);
      if (revision !== identity) return;
      const slug = url.split('/').pop().replaceAll('-', ' ');
      const title = String(data.get('title')).trim() || metadata?.title || slug;
      const kind = metadata?.kind || (data.get('kind') === 'auto' ? (url.includes('/sets/') ? 'playlist' : 'track') : data.get('kind'));
      let item = { url, title: title.slice(0, 300), artist: metadata?.artist || '', kind, cover_url: metadata?.cover_url || null };
      if (accountState === 'active') {
        const result = await client.from('library_items').insert({ ...item, user_id: profile.user_id }).select(fields).single();
        if (result.error?.code === '23505') throw new Error('Эта ссылка уже в библиотеке.');
        if (result.error) throw new Error('Сохранить в аккаунт не удалось. Попробуй ещё раз.');
        item = result.data;
      } else {
        item.id = globalThis.crypto?.randomUUID?.() || `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        storeLocal(localLibraryKey, [item, ...items]);
      }
      if (revision !== identity) return;
      items = [item, ...items];
      filter = 'all';
      $('#filterSelect').value = filter;
      renderLibrary();
      $('#addModal').close();
      form.reset();
      showToast(metadata ? 'Сохранено в библиотеку' : 'Ссылка сохранена. Доступность проверится при открытии.');
    }, reason => { error.textContent = reason.message || 'Не удалось сохранить ссылку.'; });
  }

  async function removeItem(item, button) {
    if (button.disabled) return;
    button.disabled = true;
    const current = identity;
    try {
      if (accountState === 'active') {
        const { data, error } = await client.from('library_items').delete().eq('user_id', profile.user_id).eq('id', item.id).select('id');
        if (error || !data?.length) throw new Error('Удаление не выполнено');
      } else {
        storeLocal(localLibraryKey, items.filter(record => record.id !== item.id));
      }
      if (current !== identity) return;
      items = items.filter(record => record.id !== item.id);
      if (coverView === item) $('#coverModal').close();
      const savedCover = coverKey(item);
      const oldSource = coverSources.get(savedCover);
      if (oldSource) URL.revokeObjectURL(oldSource.url);
      coverVersion++;
      coverSources.delete(savedCover);
      appearance.setMedia(savedCover, null).catch(() => {});
      if (item === activeItem) resetPlayback();
      renderLibrary();
      showToast('Запись удалена');
    } catch {
      showToast('Не удалось удалить запись.');
    } finally { button.disabled = false; }
  }

  function handleLibrary(event, records, editable) {
    const button = event.target.closest('[data-action]');
    const item = records.find(record => record.id === button?.closest('article')?.dataset.id);
    if (!item) return;
    if (button.dataset.action === 'play') playItem(item);
    if (editable && button.dataset.action === 'cover') showCover(item);
  }

  function updateSettings(field, value, persist = true, group) {
    if (!allowLibrary()) return;
    const change = group ? { [group]: { ...settings[group], [field]: value } } : { [field]: value };
    settings = normalizeSettings(field ? { ...settings, ...change } : {});
    applySettings();
    if (!field || field === 'motion' || field === 'artwork') {
      renderLibrary();
      renderNowArt();
      if (sharedOwner) $('#sharedList').innerHTML = sharedItems.length ? libraryCards(sharedItems, false) : '<p class="modal-copy">Библиотека пока пуста.</p>';
    }
    if (!persist) return;
    if (accountState !== 'active') {
      try { storeLocal(localSettingsKey, settings); }
      catch { showToast('Браузер не сохранил настройки.'); }
      return;
    }
    const current = identity;
    const preference = { user_id: profile.user_id, settings };
    preferencesQueue = preferencesQueue.then(async () => {
      if (current !== identity) return;
      const { error } = await client.from('preferences').upsert(preference);
      if (error && current === identity) showToast('Не удалось сохранить оформление в аккаунте.');
    }).catch(() => { if (current === identity) showToast('Не удалось сохранить оформление в аккаунте.'); });
  }

  async function listGrants() {
    const target = $('#grantsList');
    if (!target) return;
    try {
      const grants = await rpc('list_my_library_grants');
      target.innerHTML = grants?.length ? grants.map(row => `<div class="grant-row"><span>${esc(row.display_name)}</span><button type="button" class="account-link" data-action="revoke" data-id="${esc(row.viewer_id)}">Отозвать</button></div>`).join('') :
        '<p>Сейчас доступ есть только у тебя.</p>';
    } catch { target.textContent = 'Не удалось загрузить список доступов.'; }
  }

  async function showAdmin(audit) {
    const target = $('#adminList');
    const self = profile;
    if (!target || !self?.is_admin) return;
    target.textContent = 'Загрузка…';
    try {
      const rows = await rpc(audit ? 'list_admin_audit' : 'list_admin_profiles');
      const names = { admin_list_profiles: 'Просмотр профилей', admin_list_audit: 'Просмотр журнала', admin_set_account_status: 'Статус аккаунта изменён' };
      target.innerHTML = rows?.map(row => audit ? `<div class="admin-entry"><strong>${esc(names[row.action] || row.action)}</strong><small>${esc(row.actor_display_name || 'Профиль удалён')} · ${esc(new Date(row.created_at).toLocaleString('ru-RU'))}</small>${row.subject_id ? `<small>${esc(row.subject_id)} · ${row.details?.status === 'suspended' ? 'приостановлен' : 'активен'}</small>` : ''}</div>` :
        `<div class="admin-entry"><strong>${esc(row.display_name)}</strong><small>${row.status === 'active' ? 'Активен' : 'Приостановлен'} · ${esc(row.id)}</small>${row.id !== self.user_id ? `<button type="button" class="account-link" data-action="status" data-id="${esc(row.id)}" data-status="${row.status === 'active' ? 'suspended' : 'active'}">${row.status === 'active' ? 'Приостановить' : 'Восстановить'}</button>` : ''}</div>`).join('') || '<p>Записей пока нет.</p>';
    } catch { target.textContent = 'Операция недоступна.'; }
  }

  async function accountSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    const current = identity;
    if (form.id === 'authForm') {
      const status = $('#authResult');
      const signup = event.submitter?.value === 'signup';
      status.textContent = '';
      return withForm(form, async () => {
        const email = String(data.get('email')).trim();
        const password = String(data.get('password'));
        const displayName = String(data.get('displayName')).trim();
        if (signup && (!displayName || password.length < 8)) throw new Error('Для регистрации укажи имя и пароль от 8 символов.');
        const callback = new URL('./', location.href).href;
        const result = signup ? await client.auth.signUp({ email, password, options: { data: { display_name: displayName }, emailRedirectTo: callback } }) :
          await client.auth.signInWithPassword({ email, password });
        if (result.error) throw new Error(signup ? 'Регистрация сейчас недоступна. Проверь адрес и попробуй позже.' : 'Не удалось войти. Проверь данные и подтверждение почты.');
        if (result.data.session) $('#accountModal').close();
        else status.textContent = 'Если регистрация доступна для этого адреса, на него придёт письмо подтверждения.';
        form.reset();
      }, error => { status.textContent = error.message; });
    }
    if (accountState !== 'active') return;
    return withForm(form, async () => {
      if (form.id === 'profileForm') {
        const name = String(data.get('displayName')).trim();
        if (!name) return showToast('Укажи имя.');
        const { data: updated, error } = await client.from('profiles').update({ display_name: name }).eq('id', profile.user_id).select('display_name').single();
        if (error) throw error;
        if (current !== identity) return;
        profile.display_name = updated.display_name;
        renderAccount();
        listGrants();
        showToast('Имя сохранено');
      }
      if (form.id === 'grantForm') {
        const code = String(data.get('viewerId')).trim();
        const target = $('#grantCandidate');
        target.replaceChildren();
        if (!uuid.test(code)) return showToast('Проверь код профиля друга.');
        const [recipient] = await rpc('lookup_library_grantee', { p_viewer_id: code }) || [];
        if (current !== identity) return;
        if (!recipient) {
          target.textContent = 'Активный профиль с этим кодом не найден.';
          return;
        }
        target.innerHTML = `<div class="grant-confirm"><p>Открыть библиотеку для <strong>${esc(recipient.display_name)}</strong>?</p><button type="button" class="primary-button" data-action="grant" data-id="${esc(recipient.viewer_id)}">Открыть доступ</button></div>`;
      }
    }, () => showToast('Операция не выполнена. Попробуй ещё раз.'));
  }

  async function accountClick(event) {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    if (accountState !== 'active' && action !== 'signout') return;
    button.disabled = true;
    try {
      if (action === 'signout') {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw error;
        await changeSession(null);
        $('#accountModal').close();
      }
      if (action === 'copy-id') {
        await navigator.clipboard.writeText(profile.user_id);
        showToast('Код скопирован');
      }
      if (action === 'admin' || action === 'audit') await showAdmin(action === 'audit');
      if (action === 'grant' || action === 'revoke') {
        await rpc(action === 'grant' ? 'grant_library_access' : 'revoke_library_access', { p_viewer_id: button.dataset.id });
        $('#grantCandidate')?.replaceChildren();
        $('#grantForm')?.reset();
        await listGrants();
        showToast(action === 'grant' ? 'Доступ открыт' : 'Доступ отозван');
      }
      if (action === 'status') {
        await rpc('admin_set_account_status', { p_user_id: button.dataset.id, p_status: button.dataset.status });
        await showAdmin(false);
      }
    } catch { showToast('Операция не выполнена. Попробуй ещё раз.'); }
    finally { button.disabled = false; }
  }

  function showAdd() {
    if (!allowLibrary()) return;
    $('#addError').textContent = '';
    $('#addModal').showModal();
  }

  $('#addButton').onclick = showAdd;
  $('[data-action=add]').onclick = showAdd;
  $('#accountButton').onclick = showAccount;
  document.querySelectorAll('[data-action=account]').forEach(button => { button.onclick = showAccount; });
  document.querySelectorAll('[data-close]').forEach(button => { button.onclick = () => button.closest('dialog').close(); });
  document.querySelectorAll('[data-nav]').forEach(button => { button.onclick = () => setView(button.dataset.nav); });
  $('#addForm').addEventListener('submit', addItem);
  $('#accountPanel').addEventListener('submit', accountSubmit);
  $('#accountPanel').addEventListener('click', accountClick);
  $('#libraryList').onclick = event => handleLibrary(event, items, true);
  $('#sharedList').onclick = event => handleLibrary(event, sharedItems, false);
  $('#friendsList').onclick = event => {
    const owner = event.target.closest('[data-owner]')?.dataset.owner;
    if (owner) openShared(owner);
  };
  $('#refreshFriends').onclick = loadFriends;
  $('#closeShared').onclick = closeShared;
  $('#closePlayer').onclick = () => showPlayer(false);
  $('#playButton').onclick = () => {
    if (!activeItem) return showToast('Выбери трек или плейлист в библиотеке.');
    showPlayer($('#playerPanel').hidden);
  };
  $('#widgetPlay').onclick = () => playerState === 'play' ? HiiroWidget.pause() : HiiroWidget.play();
  $('#filterSelect').onchange = event => { filter = event.target.value; renderLibrary(); };
  appearance.bind(updateSettings);
  $('#fontFileInput').onchange = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) changeFont(file);
  };
  $('#removeFont').onclick = () => changeFont(null);
  $('#wallpaperInput').onchange = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file && allowLibrary()) changeWallpaper(file);
  };
  $('#removeWallpaper').onclick = () => changeWallpaper(null);
  $('#resetAppearance').onclick = async () => {
    if (!allowLibrary()) return;
    updateSettings(null);
    if (wallpaperSource) await changeWallpaper(null);
    if (customFont) { await changeFont(null); updateSettings('font', defaults.font); }
    setNotice('#appearanceStatus', 'Настройки оформления сброшены.');
  };
  $('#coverInput').onchange = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) changeCover(file);
  };
  $('#removeCover').onclick = () => changeCover(null);
  $('#deleteTrack').onclick = event => {
    if (coverView) removeItem(coverView, event.currentTarget);
  };
  $('#coverModal').addEventListener('close', () => { coverView = null; });
  HiiroLocalEq.init(() => HiiroWidget.pause());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAccess(); });

  applySettings();
  renderLibrary();
  renderAccount();
  renderFriends();
  setView('library');
  if (config) bootAccounts();
  else { loadWallpaper(); loadFont(); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
