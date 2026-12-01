(() => {
  const scriptUrl = 'https://w.soundcloud.com/player/api.js';
  const playerUrl = 'https://w.soundcloud.com/player/';
  const allowedHosts = new Set(['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com']);
  let scriptLoad;
  let widget;
  let timer;
  let pending;
  let generation = 0;

  function normalize(value) {
    let url;
    try {
      url = new URL(value.trim());
    } catch {
      throw new Error('Вставь ссылку на трек или плейлист SoundCloud.');
    }
    const parts = url.pathname.split('/').filter(Boolean);
    const short = url.hostname === 'on.soundcloud.com';
    const playlist = parts.length === 3 && parts[1] === 'sets';
    const track = parts.length === 2 && !['sets', 'tracks', 'reposts', 'albums', 'popular-tracks', 'likes'].includes(parts[1]);
    if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname) || url.username || url.password || url.port ||
        url.href.length > 2048 || !(short ? parts.length === 1 : track || playlist)) {
      throw new Error('Нужна HTTPS-ссылка на трек или плейлист SoundCloud.');
    }
    return `https://${short ? url.hostname : 'soundcloud.com'}/${parts.join('/')}`;
  }

  async function getMetadata(url) {
    const endpoint = new URL('https://soundcloud.com/oembed');
    endpoint.search = new URLSearchParams({ format: 'json', url });
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 6500);
    try {
      const response = await fetch(endpoint, { signal: abort.signal, credentials: 'omit' });
      if ([401, 403, 404].includes(response.status)) throw new Error('SoundCloud не предоставил виджет для этой ссылки.');
      if (!response.ok) return null;
      const data = await response.json();
      const preview = document.createElement('template');
      preview.innerHTML = typeof data.html === 'string' ? data.html : '';
      const embed = preview.content.querySelector('iframe')?.getAttribute('src');
      if (!embed) return null;
      const source = new URL(embed, playerUrl);
      if (source.origin !== 'https://w.soundcloud.com' || source.pathname !== '/player/') return null;
      const target = new URL(source.searchParams.get('url'));
      if (target.origin !== 'https://api.soundcloud.com' && target.origin !== 'http://api.soundcloud.com') return null;
      const type = target.pathname.split('/')[1];
      if (!['tracks', 'playlists'].includes(type)) throw new Error('Это ссылка на профиль. Выбери отдельный трек или плейлист.');
      const artist = typeof data.author_name === 'string' ? data.author_name.slice(0, 200) : '';
      const title = typeof data.title === 'string' ? data.title : '';
      const credit = ` by ${artist}`;
      const trackTitle = artist && title.endsWith(credit) ? title.slice(0, -credit.length) : title;
      let cover = null;
      try {
        const image = new URL(data.thumbnail_url);
        if (image.protocol === 'https:' && /^[a-z0-9-]+\.sndcdn\.com$/.test(image.hostname)) cover = image.href;
      } catch {
        // A cover is optional.
      }
      return { title: trackTitle.slice(0, 300), artist, kind: type === 'playlists' ? 'playlist' : 'track', cover_url: cover };
    } catch (error) {
      if (error.message.startsWith('SoundCloud не предоставил') || error.message.startsWith('Это ссылка')) throw error;
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  function loadApi() {
    if (window.SC?.Widget) return Promise.resolve(window.SC.Widget);
    if (!scriptLoad) {
      scriptLoad = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = scriptUrl;
        script.onload = () => window.SC?.Widget ? resolve(window.SC.Widget) : reject(new Error('Widget API unavailable'));
        script.onerror = reject;
        document.head.append(script);
      }).catch(error => {
        scriptLoad = null;
        throw error;
      });
    }
    return scriptLoad;
  }

  function destroy() {
    generation++;
    clearTimeout(timer);
    widget?.pause();
    if (widget && window.SC?.Widget) {
      for (const event of [SC.Widget.Events.PLAY, SC.Widget.Events.PAUSE, SC.Widget.Events.FINISH, SC.Widget.Events.ERROR, SC.Widget.Events.READY]) {
        widget.unbind(event);
      }
    }
    widget = null;
    pending?.remove();
    pending = null;
  }

  function load(item, host, onState) {
    destroy();
    const request = generation;
    const url = new URL(playerUrl);
    url.search = new URLSearchParams({ url: item.url, auto_play: 'false', show_comments: 'false', show_user: 'true', visual: 'false' });
    const iframe = document.createElement('iframe');
    iframe.id = `soundcloud-widget-${request}`;
    iframe.title = 'SoundCloud Widget';
    iframe.allow = 'autoplay';
    iframe.referrerPolicy = 'no-referrer';
    iframe.src = url.href;
    iframe.height = item.kind === 'playlist' ? '285' : '166';
    pending = iframe;
    host.replaceChildren(iframe);
    timer = setTimeout(() => { if (request === generation) onState('slow'); }, 10000);

    loadApi().then(Widget => {
      if (request !== generation) return;
      widget = Widget(iframe);
      for (const name of ['READY', 'PLAY', 'PAUSE', 'FINISH', 'ERROR']) {
        widget.bind(Widget.Events[name], () => {
          if (request !== generation) return;
          clearTimeout(timer);
          onState(name.toLowerCase());
        });
      }
    }).catch(() => { if (request === generation) onState('native'); });
  }

  window.HiiroWidget = { normalize, getMetadata, load, destroy, play: () => widget?.play(), pause: () => widget?.pause() };
})();
