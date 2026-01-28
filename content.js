{
  const COURSE_PATTERN = /\/course\/\d+/;

  function waitFor(selector, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const el = document.querySelector(selector);
      if (el) return resolve(el);
      const timer = setTimeout(() => {
        observer.disconnect();
        reject(new Error(`Timeout waiting for ${selector}`));
      }, timeout);
      const observer = new MutationObserver(() => {
        if (document.querySelector(selector)) {
          observer.disconnect();
          clearTimeout(timer);
          resolve(document.querySelector(selector));
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
  }

  function parseCourse() {
    const nameEl = document.querySelector(".courseUI-bookName");
    const studyName = nameEl ? nameEl.textContent.trim() : "Untitled Study";
    const chapterEls = document.querySelectorAll(".chapter");
    const chapters = Array.from(chapterEls).map((el) => {
      const titleEl = el.querySelector(".toBeClamped.title");
      const linkEl = el.querySelector("a.levelBox");
      return {
        title: titleEl ? titleEl.textContent.trim() : "Untitled",
        href: linkEl ? linkEl.getAttribute("href") : null,
      };
    });
    return { studyName, chapters };
  }

  function parseVariations() {
    const cards = document.querySelectorAll(".variation-card");
    return Array.from(cards).map((card) => {
      const nameEl = card.querySelector(".variation-card__name");
      const movesEl = card.querySelector(".variation-card__moves");
      const pgn = movesEl ? movesEl.textContent.replace(/\s+/g, " ").trim() : "";
      return {
        name: nameEl ? nameEl.getAttribute("title") || nameEl.textContent.trim() : "Untitled",
        pgn,
      };
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === "getCourse") {
      waitFor(".chapter")
        .then(() => sendResponse(parseCourse()))
        .catch((e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.action === "getVariations") {
      waitFor(".variation-card")
        .then(() => sendResponse(parseVariations()))
        .catch((e) => sendResponse({ error: e.message }));
      return true;
    }
  });
}
