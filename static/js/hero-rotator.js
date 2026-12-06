(() => {
  "use strict";

  const HERO_COUNTRIES = ["JPN", "AUS", "NLD", "CHE", "ESP"];
  const INTERVAL_MS = 3000;
  const STAT_LINE_HEIGHT_PX = 26;
  const WORD_LINE_HEIGHT_EM = 1.2;

  const FALLBACK_NAMES = {
    JPN: "일본",
    AUS: "호주",
    NLD: "네덜란드",
    CHE: "스위스",
    ESP: "스페인",
  };

  function initHeroRotator() {
    const heroEl = document.getElementById("heroRotator");
    const mastheadEl = document.getElementById("topMasthead");
    const questionEl = document.getElementById("heroQuestion");
    const wordStackEl = document.getElementById("heroWordStack");
    const statStackEl = document.getElementById("heroStatStack");
    const scrollBtnEl = document.getElementById("heroScrollBtn");
    const workspaceEl = document.querySelector(".dashboard-workspace");

    if (!heroEl || !wordStackEl || !statStackEl) {
      return;
    }

    const wordBoxEl = wordStackEl.parentElement;
    const statBoxEl = statStackEl.parentElement;
    const reducedMotionQuery = window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
    const prefersReducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);

    let items = HERO_COUNTRIES.map((iso) => ({
      iso,
      name: FALLBACK_NAMES[iso] || iso,
      rate: null,
      diff: null,
    }));
    let hasStats = false;
    let fetchDone = false;
    let currentIndex = 0;
    let timerId = null;
    let resetFallbackId = null;
    let isHeroVisible = !("IntersectionObserver" in window);

    function createWordSpan(name) {
      const span = document.createElement("span");
      span.className = "hero-word";
      span.textContent = name;
      return span;
    }

    function createStatSpan(item) {
      const lineSpan = document.createElement("span");
      if (item.rate === null || item.diff === null) {
        return lineSpan;
      }

      const prefix = document.createTextNode(
        `청년 고용률 ${item.rate.toFixed(1)}% · 한국 대비 `
      );
      const deltaSpan = document.createElement("span");

      if (Math.abs(item.diff) < 0.05) {
        deltaSpan.className = "hero-stat-delta flat";
        deltaSpan.textContent = "±0.0%p";
      } else if (item.diff > 0) {
        deltaSpan.className = "hero-stat-delta up";
        deltaSpan.textContent = `▲${item.diff.toFixed(1)}%p`;
      } else {
        deltaSpan.className = "hero-stat-delta down";
        deltaSpan.textContent = `▼${Math.abs(item.diff).toFixed(1)}%p`;
      }

      lineSpan.appendChild(prefix);
      lineSpan.appendChild(deltaSpan);
      return lineSpan;
    }

    function applyTransforms(index, instant) {
      if (instant) {
        wordStackEl.classList.add("is-instant");
        statStackEl.classList.add("is-instant");
      }

      wordStackEl.style.transform =
        index === 0 ? "translateY(0)" : `translateY(-${index * WORD_LINE_HEIGHT_EM}em)`;
      statStackEl.style.transform =
        index === 0 ? "translateY(0)" : `translateY(-${index * STAT_LINE_HEIGHT_PX}px)`;

      if (instant) {
        void wordStackEl.offsetHeight;
        void statStackEl.offsetHeight;
        wordStackEl.classList.remove("is-instant");
        statStackEl.classList.remove("is-instant");
      }
    }

    function updateWordBoxWidth() {
      if (!wordBoxEl) return;
      wordBoxEl.style.width = "";
      const wordEls = wordStackEl.querySelectorAll(".hero-word");
      let maxWidth = 0;
      wordEls.forEach((el) => {
        const w = el.getBoundingClientRect().width;
        if (w > maxWidth) {
          maxWidth = w;
        }
      });
      if (maxWidth > 0) {
        wordBoxEl.style.width = `${Math.ceil(maxWidth + 4)}px`;
      }
    }

    function renderStacks() {
      const renderList = prefersReducedMotion
        ? items.slice(0, 1)
        : items.length > 1
          ? [...items, items[0]]
          : items.slice();

      wordStackEl.textContent = "";
      statStackEl.textContent = "";

      renderList.forEach((item) => {
        wordStackEl.appendChild(createWordSpan(item.name));
        if (hasStats) {
          statStackEl.appendChild(createStatSpan(item));
        }
      });

      if (statBoxEl) {
        statBoxEl.hidden = fetchDone && !hasStats;
      }

      if (questionEl) {
        const labelNames = prefersReducedMotion
          ? items.slice(0, 1).map((item) => item.name)
          : items.map((item) => item.name);
        questionEl.setAttribute("aria-label", `${labelNames.join(", ")}에서 일한다면?`);
      }

      currentIndex = 0;
      applyTransforms(0, true);
      updateWordBoxWidth();
    }

    function clearResetFallback() {
      if (resetFallbackId !== null) {
        window.clearTimeout(resetFallbackId);
        resetFallbackId = null;
      }
    }

    function snapToStartIfCloned() {
      clearResetFallback();
      if (currentIndex >= items.length) {
        currentIndex = 0;
        applyTransforms(0, true);
      }
    }

    function advanceSlide() {
      if (prefersReducedMotion || items.length <= 1) {
        return;
      }
      if (currentIndex >= items.length) {
        snapToStartIfCloned();
      }

      currentIndex += 1;
      applyTransforms(currentIndex, false);

      if (currentIndex === items.length) {
        clearResetFallback();
        resetFallbackId = window.setTimeout(snapToStartIfCloned, 800);
      }
    }

    function stopRotation() {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    }

    function startRotation() {
      if (prefersReducedMotion || items.length <= 1 || document.hidden || !isHeroVisible) {
        return;
      }
      if (currentIndex >= items.length) {
        snapToStartIfCloned();
      }
      if (timerId !== null) {
        return;
      }
      timerId = window.setInterval(advanceSlide, INTERVAL_MS);
    }

    wordStackEl.addEventListener("transitionend", (event) => {
      if (event.target !== wordStackEl || event.propertyName !== "transform") {
        return;
      }
      if (currentIndex === items.length) {
        snapToStartIfCloned();
      }
    });

    if (scrollBtnEl && workspaceEl) {
      scrollBtnEl.addEventListener("click", () => {
        const mastheadHeight = mastheadEl
          ? Math.ceil(mastheadEl.getBoundingClientRect().height)
          : 56;
        const targetTop = Math.max(
          0,
          Math.round(workspaceEl.getBoundingClientRect().top + window.scrollY - mastheadHeight)
        );
        window.scrollTo({
          top: targetTop,
          behavior: prefersReducedMotion ? "auto" : "smooth",
        });
      });
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stopRotation();
      } else {
        startRotation();
      }
    });

    window.addEventListener("resize", () => {
      updateWordBoxWidth();
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        updateWordBoxWidth();
      });
    }

    if ("IntersectionObserver" in window) {
      const mastheadHeight = mastheadEl
        ? Math.ceil(mastheadEl.getBoundingClientRect().height)
        : 56;
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isHeroVisible = entry.isIntersecting;
          if (mastheadEl) {
            mastheadEl.classList.toggle("is-merged", isHeroVisible);
          }
          if (isHeroVisible) {
            startRotation();
          } else {
            stopRotation();
          }
        },
        {
          root: null,
          rootMargin: `-${mastheadHeight}px 0px 0px 0px`,
          threshold: 0.01,
        }
      );
      observer.observe(heroEl);
    } else if (mastheadEl) {
      mastheadEl.classList.add("is-merged");
    }

    renderStacks();

    fetch("/api/overview?metric=employment")
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json();
      })
      .then((payload) => {
        const countries = Array.isArray(payload && payload.countries) ? payload.countries : [];
        const byIso = new Map();
        countries.forEach((row) => {
          if (row && row.iso_code) {
            byIso.set(String(row.iso_code).toUpperCase(), row);
          }
        });

        const korRow = byIso.get("KOR");
        const korRate =
          korRow && Number.isFinite(Number(korRow.youth_employment_rate))
            ? Number(korRow.youth_employment_rate)
            : null;

        const resolved = HERO_COUNTRIES.map((iso) => {
          const row = byIso.get(iso);
          const name = (row && row.country_kr) || FALLBACK_NAMES[iso] || iso;
          const rate =
            row && Number.isFinite(Number(row.youth_employment_rate))
              ? Number(row.youth_employment_rate)
              : null;
          const diff = rate !== null && korRate !== null ? rate - korRate : null;
          return { iso, name, rate, diff };
        });

        const allHaveStats = resolved.every((item) => item.rate !== null && item.diff !== null);
        items = resolved;
        hasStats = allHaveStats;
        fetchDone = true;
        renderStacks();
        startRotation();
      })
      .catch(() => {
        hasStats = false;
        fetchDone = true;
        renderStacks();
        startRotation();
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeroRotator);
  } else {
    initHeroRotator();
  }
})();
