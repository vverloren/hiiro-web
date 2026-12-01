(() => {
  const canvas = document.getElementById('particles');
  let context;
  let previous;
  let frame;
  let time = 0;
  let width;
  let height;
  let particles = [];

  function draw(now = 0) {
    const { type, symbol, motion, color } = previous;
    const step = Math.min(2, (now - time) / 16.7);
    time = now;
    context.clearRect(0, 0, width, height);
    context.fillStyle = color || '#d5e0ee';
    context.textAlign = 'center';
    for (const particle of particles) {
      context.globalAlpha = particle.alpha;
      if (type === 'snow') {
        context.beginPath();
        context.arc(particle.x, particle.y, particle.size / 2, 0, Math.PI * 2);
        context.fill();
      } else {
        context.font = `${particle.size * 3}px system-ui`;
        context.fillText(type === 'custom' ? symbol : type === 'stars' ? '✦' : '○', particle.x, particle.y);
      }
      if (!motion) continue;
      particle.y += particle.speed * step;
      particle.x += particle.drift * step;
      if (particle.y > height + 12) particle.y = -10;
      if (particle.y < -12) particle.y = height + 10;
      if (particle.x < -15) particle.x = width + 15;
      if (particle.x > width + 15) particle.x = -15;
    }
    context.globalAlpha = 1;
    frame = motion && !document.hidden ? requestAnimationFrame(draw) : undefined;
  }

  function start() {
    cancelAnimationFrame(frame);
    frame = undefined;
    if (!previous || previous.type === 'off') return;
    context ||= canvas.getContext('2d');
    if (!context) return;
    width = innerWidth;
    height = innerHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    particles = Array.from({ length: 42 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 2 + Math.random() * 5,
      speed: (.16 + Math.random() * .52) * (previous.type === 'bubbles' ? -1 : 1),
      drift: (Math.random() - .5) * .38,
      alpha: .19 + Math.random() * .48
    }));
    time = performance.now();
    draw(time);
  }

  addEventListener('resize', start, { passive: true });
  document.addEventListener('visibilitychange', start);
  window.HiiroParticles = {
    apply(settings) {
      if (previous && Object.keys(settings).every(key => settings[key] === previous[key])) return;
      previous = settings;
      canvas.hidden = settings.type === 'off';
      start();
    }
  };
})();
