/* All instructions and navigation are generated HTML; this file is optional. */
(() => {
  document.documentElement.classList.add("js");
  document
    .querySelector(".print-button")
    ?.addEventListener("click", () => window.print());

  const menu = document.querySelector(".journey-menu");
  const mobile = window.matchMedia("(max-width: 760px)");
  const adaptMenu = () => {
    if (menu) menu.open = !mobile.matches;
  };
  adaptMenu();
  mobile.addEventListener("change", adaptMenu);

  const sections = [...document.querySelectorAll("[data-section]")];
  const links = [...document.querySelectorAll("[data-section-link]")];
  const progress = document.querySelector(".reading-progress span");
  let scheduled = false;
  const update = () => {
    scheduled = false;
    const distance = document.documentElement.scrollHeight - innerHeight;
    if (progress)
      progress.style.width = `${distance > 0 ? Math.min(100, Math.max(0, (scrollY / distance) * 100)) : 0}%`;
    const active = sections
      .filter((section) => section.getBoundingClientRect().top <= 160)
      .at(-1);
    for (const link of links) {
      if (link.dataset.sectionLink === active?.id)
        link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  };
  const schedule = () => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(update);
    }
  };
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  addEventListener("pageshow", schedule);
  update();

  const checks = [...document.querySelectorAll("[data-check]")];
  if (!checks.length) return;
  const key = `ab-help:${document.body.dataset.page}:v${document.body.dataset.revision}:checklist`;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    for (const check of checks)
      check.checked = saved?.[check.dataset.check] === true;
  } catch {
    /* Storage is optional. */
  }
  const save = () => {
    try {
      localStorage.setItem(
        key,
        JSON.stringify(
          Object.fromEntries(
            checks.map((check) => [check.dataset.check, check.checked]),
          ),
        ),
      );
    } catch {
      /* The checklist still works for the current page. */
    }
  };
  checks.forEach((check) => check.addEventListener("change", save));
  document.querySelector(".reset-checklist")?.addEventListener("click", () => {
    checks.forEach((check) => {
      check.checked = false;
    });
    save();
    document.querySelector(".checklist-status").textContent =
      "Checklist reset.";
  });
})();
