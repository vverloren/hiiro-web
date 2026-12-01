(() => {
  const bands = [
    { type: 'lowshelf', hz: 60 },
    { type: 'peaking', hz: 250 },
    { type: 'peaking', hz: 1000 },
    { type: 'peaking', hz: 4000 },
    { type: 'highshelf', hz: 12000 }
  ];
  const presets = {
    flat: [0, 0, 0, 0, 0],
    bass: [6, 3, 0, -1, 0],
    voice: [-4, -2, 4, 3, 0],
    air: [-1, 0, 0, 3, 5]
  };
  const formats = new Set([
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav',
    'audio/ogg', 'audio/flac', 'audio/x-flac', 'audio/webm'
  ]);
  let audio;
  let context;
  let filters = [];
  let headroom;
  let sourceUrl;

  function init(onPlay) {
    audio = document.getElementById('eqAudio');
    const file = document.getElementById('eqFile');
    const preset = document.getElementById('eqPreset');
    const container = document.getElementById('eqBands');
    const status = document.getElementById('eqStatus');
    const remove = document.getElementById('removeEqFile');
    remove.onclick = () => window.HiiroLocalEq.clear();
    const show = message => {
      status.textContent = message;
      status.hidden = !message;
    };
    const inputs = bands.map(({ hz }) => {
      const row = document.createElement('label');
      row.className = 'range-row';
      const text = hz >= 1000 ? hz / 1000 + ' кГц' : hz + ' Гц';
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '-10';
      input.max = '10';
      input.step = '1';
      input.value = '0';
      input.setAttribute('aria-label', text);
      const output = document.createElement('output');
      row.append(text, output, input);
      container.append(row);
      return input;
    });

    function apply() {
      const values = inputs.map(input => input.valueAsNumber);
      inputs.forEach((input, i) => { input.previousElementSibling.textContent = (values[i] > 0 ? '+' : '') + values[i] + ' дБ'; });
      if (!context) return;
      const time = context.currentTime;
      const boost = Math.max(0, ...values);
      headroom.gain.setTargetAtTime(10 ** (-boost / 20), time, 0.02);
      filters.forEach((filter, i) => filter.gain.setTargetAtTime(values[i], time, 0.02));
    }

    function connect() {
      if (!context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) throw new Error('В этом браузере эквалайзер недоступен.');
        context = new AudioContext();
        headroom = context.createGain();
        context.createMediaElementSource(audio).connect(headroom);
        filters = bands.map(({ type, hz }) => {
          const filter = context.createBiquadFilter();
          filter.type = type;
          filter.frequency.value = hz;
          if (type === 'peaking') filter.Q.value = 0.86;
          return filter;
        });
        let previous = headroom;
        for (const filter of filters) { previous.connect(filter); previous = filter; }
        previous.connect(context.destination);
        apply();
      }
      return context.resume();
    }

    preset.onchange = () => {
      const values = presets[preset.value];
      if (!values) return;
      inputs.forEach((input, i) => { input.value = values[i]; });
      apply();
    };
    inputs.forEach(input => {
      input.oninput = () => { preset.value = 'custom'; apply(); };
    });
    file.onchange = () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen) return;
      if (!formats.has(chosen.type) || !chosen.size || chosen.size > 200 * 1024 * 1024) {
        show('Выбери MP3, M4A, AAC, WAV, FLAC, OGG или WebM до 200 МБ.');
        return;
      }
      try {
        const nextUrl = URL.createObjectURL(chosen);
        audio.pause();
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        sourceUrl = nextUrl;
        audio.src = sourceUrl;
        audio.hidden = false;
        remove.hidden = false;
        show('Файл готов. Нажми ▶ в аудиоплеере.');
        connect().catch(() => show('Нажми ▶, чтобы разрешить звук.'));
      } catch (error) {
        show(error.message || 'Не удалось открыть аудиофайл.');
      }
    };
    audio.onplay = () => {
      onPlay();
      try { connect().catch(() => show('Safari не разрешил запуск звука.')); }
      catch (error) { show(error.message); }
    };
    audio.onplaying = () => show('');
    audio.onerror = () => show('Этот аудиофайл не удалось воспроизвести. На iPhone попробуй MP3 или M4A.');
    apply();
  }

  window.HiiroLocalEq = {
    init,
    pause: () => { if (audio?.src && !audio.paused) audio.pause(); },
    clear: () => {
      if (!sourceUrl) return;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.hidden = true;
      document.getElementById('removeEqFile').hidden = true;
      URL.revokeObjectURL(sourceUrl);
      sourceUrl = null;
      const status = document.getElementById('eqStatus');
      status.textContent = '';
      status.hidden = true;
    }
  };
})();
