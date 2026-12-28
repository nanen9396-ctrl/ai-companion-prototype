export function observeViewport() {
  const viewport = window.visualViewport;
  const root = document.documentElement;
  function update() {
    root.classList.toggle("paused", document.hidden);
    const inset = viewport && viewport.scale === 1
      ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    root.style.setProperty("--keyboard", inset + "px");
  }
  update();
  document.addEventListener("visibilitychange", update);
  viewport?.addEventListener("resize", update);
  viewport?.addEventListener("scroll", update);
}
