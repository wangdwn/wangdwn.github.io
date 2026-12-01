(function () {
  const body = document.body;
  const toc = document.querySelector("#toc");
  const lightbox = document.querySelector("#lightbox");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.querySelectorAll("[data-open='toc']").forEach((button) => {
    button.addEventListener("click", () => toc.showModal());
  });
  toc.querySelectorAll("[data-close]").forEach((button) => {
    button.addEventListener("click", () => toc.close());
  });
  toc.addEventListener("click", (event) => {
    if (event.target === toc) toc.close();
  });

  const lightImg = lightbox.querySelector("img");
  const lightCap = lightbox.querySelector("p");

  function captionFor(button) {
    const fig = button.closest("figure");
    if (fig) {
      const cap = fig.querySelector("figcaption");
      return cap ? cap.innerText.replace(/\s+/g, " ").trim() : "";
    }
    const card = button.closest(".card");
    if (card) {
      const title = card.querySelector("h3");
      const credit = card.querySelector(".credit");
      return [title, credit].filter(Boolean).map((el) => el.innerText.replace(/\s+/g, " ").trim()).join(" ");
    }
    const img = button.querySelector("img");
    return img ? img.alt : "";
  }

  document.querySelectorAll(".zoom").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.suppress === "1") {
        button.dataset.suppress = "";
        return;
      }
      const img = button.querySelector("img");
      lightImg.src = img.currentSrc || img.src;
      lightImg.alt = img.alt;
      lightCap.textContent = captionFor(button);
      lightbox.showModal();
    });
  });

  lightbox.addEventListener("click", (event) => {
    if (event.target === lightbox) lightbox.close();
  });
  lightbox.querySelector(".dialog-close").addEventListener("click", () => lightbox.close());

  document.querySelectorAll("[data-gallery]").forEach((gallery) => {
    const track = gallery.querySelector(".gallery__track");
    const slides = [...track.querySelectorAll(".slide")];
    const count = gallery.querySelector(".gallery__count");
    const dots = gallery.querySelector(".gallery__dots");
    const prev = gallery.querySelector(".gallery__arrow--prev");
    const next = gallery.querySelector(".gallery__arrow--next");
    if (!slides.length) return;

    slides.forEach((_, index) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.setAttribute("aria-label", "第 " + (index + 1) + " 张");
      dot.addEventListener("click", () => go(index));
      dots.appendChild(dot);
    });

    function indexOf() {
      const width = track.clientWidth || 1;
      return Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / width)));
    }

    function paint() {
      const index = indexOf();
      count.textContent = (index + 1) + " / " + slides.length;
      dots.querySelectorAll("button").forEach((dot, n) => {
        if (n === index) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      prev.setAttribute("aria-disabled", index === 0 ? "true" : "false");
      next.setAttribute("aria-disabled", index === slides.length - 1 ? "true" : "false");
    }

    function go(index) {
      const slide = slides[Math.max(0, Math.min(slides.length - 1, index))];
      track.scrollTo({ left: slide.offsetLeft, behavior: reduced ? "auto" : "smooth" });
    }

    prev.addEventListener("click", () => go(indexOf() - 1));
    next.addEventListener("click", () => go(indexOf() + 1));
    track.addEventListener("scroll", () => window.requestAnimationFrame(paint), { passive: true });

    let originX = 0;
    let originY = 0;
    let sideways = null;
    track.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) return;
      originX = event.touches[0].clientX;
      originY = event.touches[0].clientY;
      sideways = null;
    }, { passive: true });
    track.addEventListener("touchmove", (event) => {
      if (event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - originX;
      const dy = event.touches[0].clientY - originY;
      if (sideways === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        sideways = Math.abs(dx) > Math.abs(dy);
      }
      if (sideways) event.preventDefault();
    }, { passive: false });
    track.addEventListener("touchend", (event) => {
      const dx = event.changedTouches[0].clientX - originX;
      if (!sideways || Math.abs(dx) < 36) return;
      go(indexOf() + (dx < 0 ? 1 : -1));
    });
    track.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(indexOf() - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        go(indexOf() + 1);
      }
    });
    paint();
  });

  function dialogOpen() {
    return (toc && toc.open) || (lightbox && lightbox.open);
  }

  let startX = 0;
  let startY = 0;
  let tracking = false;
  let swiped = false;

  function blocked(target) {
    return !!target.closest(".gallery, .pager, .topbar, dialog, a, button:not(.zoom), input, textarea, select");
  }

  document.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1 || dialogOpen() || blocked(event.target)) {
      tracking = false;
      return;
    }
    tracking = true;
    swiped = false;
    startX = event.touches[0].clientX;
    startY = event.touches[0].clientY;
  }, { passive: true });

  document.addEventListener("touchend", (event) => {
    if (!tracking) return;
    tracking = false;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    const href = dx < 0 ? body.dataset.next : body.dataset.prev;
    if (!href) return;
    swiped = true;
    const zoom = event.target.closest ? event.target.closest(".zoom") : null;
    if (zoom) zoom.dataset.suppress = "1";
    window.location.href = href;
  }, { passive: true });

  document.addEventListener("keydown", (event) => {
    if (dialogOpen()) return;
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target.closest(".gallery, input, textarea, select")) return;
    if (event.key === "ArrowLeft" && body.dataset.prev) window.location.href = body.dataset.prev;
    if (event.key === "ArrowRight" && body.dataset.next) window.location.href = body.dataset.next;
  });

  window.addEventListener("resize", () => {
    document.querySelectorAll("[data-gallery] .gallery__track").forEach((track) => {
      track.dispatchEvent(new Event("scroll"));
    });
  });
})();
