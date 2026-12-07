(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  document.documentElement.classList.add('ready');

  const reveals = document.querySelectorAll('.reveal');
  if (!reduce && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      entries =>
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }),
      { threshold: 0.14, rootMargin: '0px 0px -30px' }
    );
    reveals.forEach(el => observer.observe(el));
  } else {
    reveals.forEach(el => el.classList.add('is-visible'));
  }

  if (!reduce) {
    const parallax = document.querySelector('.parallax');
    if (parallax) {
      let scheduled = false;
      window.addEventListener(
        'scroll',
        () => {
          if (!scheduled) {
            scheduled = true;
            window.requestAnimationFrame(() => {
              parallax.style.transform = `translateY(${(window.innerHeight - parallax.getBoundingClientRect().top) * 0.045}px) scale(1.06)`;
              scheduled = false;
            });
          }
        },
        { passive: true }
      );
    }
  }

  if (!touch && !reduce) {
    const light = document.querySelector('.cursor-light');
    const trail = document.querySelector('.cursor-trail');
    if (light && trail) {
      let x = window.innerWidth / 2;
      let y = window.innerHeight / 2;
      let tx = x;
      let ty = y;
      let rafId = 0;

      const follow = () => {
        x += (tx - x) * 0.14;
        y += (ty - y) * 0.14;
        trail.style.transform = `translate(${x}px, ${y}px)`;
        if (Math.abs(tx - x) > 0.5 || Math.abs(ty - y) > 0.5) {
          rafId = window.requestAnimationFrame(follow);
        } else {
          rafId = 0;
        }
      };

      window.addEventListener(
        'pointermove',
        e => {
          tx = e.clientX;
          ty = e.clientY;
          light.style.setProperty('--x', `${tx}px`);
          light.style.setProperty('--y', `${ty}px`);
          if (!rafId && document.visibilityState === 'visible') {
            rafId = window.requestAnimationFrame(follow);
          }
        },
        { passive: true }
      );

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      });
    }
  }

  // Pause continuous marquee/ticker CSS animations when scrolled out of viewport.
  const marquees = document.querySelectorAll('.marquee, .ticker');
  if (!reduce && 'IntersectionObserver' in window && marquees.length) {
    const mqObs = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const track = entry.target.firstElementChild;
        if (track) track.style.animationPlayState = entry.isIntersecting ? 'running' : 'paused';
      });
    });
    marquees.forEach(el => mqObs.observe(el));
  }
})();
