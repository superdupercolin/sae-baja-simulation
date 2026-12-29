// depth: the layers shift a little with the pointer and as each section scrolls by
const still = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement, name = document.querySelector('h1'), movers = [...document.querySelectorAll('.model, .jump')];
let to = [0, 0], at = [0, 0], queued = false;
function settle() {
  queued = false;
  if (still.matches) { for (const e of [root, name, ...movers]) e.style.cssText = ''; return; }
  at = at.map((v, i) => v + (to[i] - v) * 0.12);
  root.style.setProperty('--mx', at[0].toFixed(3)); root.style.setProperty('--my', at[1].toFixed(3));
  if (scrollY < innerHeight * 1.5) name.style.setProperty('--s', (scrollY * 0.16).toFixed(1));
  for (const e of movers) {
    const r = e.parentElement.getBoundingClientRect();
    if (r.bottom < -200 || r.top > innerHeight + 200) continue;
    const p = (innerHeight / 2 - (r.top + r.height / 2)) / ((innerHeight + r.height) / 2);
    e.style.setProperty('--p', Math.max(-1, Math.min(1, p)).toFixed(3));
  }
  if (Math.abs(to[0] - at[0]) + Math.abs(to[1] - at[1]) > 0.004) queue();
}
const queue = () => { if (!queued) { queued = true; requestAnimationFrame(settle); } };
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  addEventListener('pointermove', (e) => { to = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; queue(); }, { passive: true });
}
addEventListener('scroll', queue, { passive: true }); addEventListener('resize', queue); still.addEventListener('change', queue); queue();

// the recording plays by itself while it is on screen, unless the visitor paused it or asks for less motion
const video = document.querySelector('video'), button = document.getElementById('play');
let stopped = false, visible = false;
const label = () => { button.textContent = video.paused ? 'Play' : 'Pause'; };
const play = () => video.play().catch(label);
video.controls = false; // the markup keeps the browser's own controls for a visitor without scripts
video.addEventListener('play', label); video.addEventListener('pause', label);
button.hidden = false; label();
button.addEventListener('click', () => {
  stopped = !video.paused;
  if (stopped) { video.pause(); return; }
  if (!visible) video.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' });
  play();
});
still.addEventListener('change', () => { if (still.matches) video.pause(); else if (visible && !stopped) play(); });
new IntersectionObserver((entries) => {
  visible = entries.at(-1).isIntersecting;
  if (!visible) video.pause(); else if (!stopped && !still.matches) play();
}, { threshold: 0.3 }).observe(video);
