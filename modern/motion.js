(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  document.documentElement.classList.add('ready');

  const reveals = document.querySelectorAll('.reveal');
  if (!reduce && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }), { threshold: .14, rootMargin: '0px 0px -30px' });
    reveals.forEach(el => observer.observe(el));
  } else reveals.forEach(el => el.classList.add('is-visible'));

  if (!reduce) {
    const parallax = document.querySelector('.parallax');
    let scheduled = false;
    addEventListener('scroll', () => { if (!scheduled) requestAnimationFrame(() => { if (parallax) parallax.style.transform = `translateY(${(innerHeight - parallax.getBoundingClientRect().top) * .045}px) scale(1.06)`; scheduled = false; }); scheduled = true; }, { passive: true });
  }

  if (!touch && !reduce) {
    const light = document.querySelector('.cursor-light'), trail = document.querySelector('.cursor-trail');
    let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y;
    addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; light.style.setProperty('--x', `${tx}px`); light.style.setProperty('--y', `${ty}px`); }, { passive: true });
    const follow = () => { x += (tx - x) * .12; y += (ty - y) * .12; trail.style.transform = `translate(${x}px, ${y}px)`; requestAnimationFrame(follow); }; follow();
  }
})();

const commerceStyles = document.createElement('link');
commerceStyles.rel = 'stylesheet';
commerceStyles.href = '../commerce.css';
document.head.append(commerceStyles);
const commerceScript = document.createElement('script');
commerceScript.src = '../commerce.js';
document.body.append(commerceScript);
