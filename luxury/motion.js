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
    let scheduled = false;
    window.addEventListener(
      'scroll',
      () => {
        if (!scheduled && parallax) {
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

  if (!touch && !reduce) {
    const light = document.querySelector('.cursor-light');
    const trail = document.querySelector('.cursor-trail');
    if (light && trail) {
      let x = window.innerWidth / 2;
      let y = window.innerHeight / 2;
      let tx = x;
      let ty = y;
      window.addEventListener(
        'pointermove',
        e => {
          tx = e.clientX;
          ty = e.clientY;
          light.style.setProperty('--x', `${tx}px`);
          light.style.setProperty('--y', `${ty}px`);
        },
        { passive: true }
      );
      const follow = () => {
        x += (tx - x) * 0.12;
        y += (ty - y) * 0.12;
        trail.style.transform = `translate(${x}px, ${y}px)`;
        window.requestAnimationFrame(follow);
      };
      follow();
    }
  }
})();
