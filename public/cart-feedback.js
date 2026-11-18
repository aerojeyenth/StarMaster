(() => {
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function play(el) {
    if (!el.textContent?.trim()) return;
    for (const anim of el.getAnimations()) anim.cancel();
    el.animate(
      [
        { opacity: 0, transform: "translateY(-0.5rem)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      {
        duration: reduceMotion() ? 1 : 500,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "both",
      },
    );
  }

  function bind(el) {
    if (!el || el.dataset.cartFeedbackBound === "1") return;
    el.dataset.cartFeedbackBound = "1";
    new MutationObserver(() => play(el)).observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  function boot() {
    bind(document.getElementById("add-to-cart-msg"));
  }

  boot();
  new MutationObserver(boot).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
