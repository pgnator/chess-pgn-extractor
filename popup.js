const scanBtn = document.getElementById("scan-btn");
const signInView = document.getElementById("sign-in-view");
const userInfo = document.getElementById("user-info");
const usernameEl = document.getElementById("username");
const avatarEl = document.getElementById("avatar-letter");
const errorEl = document.getElementById("error");
const signInBtn = document.getElementById("sign-in-btn");
const signOutBtn = document.getElementById("sign-out-btn");
const coursePanel = document.getElementById("course-panel");
const courseNameEl = document.getElementById("course-name");
const courseChaptersEl = document.getElementById("course-chapters");
const extractBtn = document.getElementById("extract-btn");
const downloadBtn = document.getElementById("download-btn");
const selectAllBtn = document.getElementById("select-all-btn");
const courseProgress = document.getElementById("course-progress");
const courseLoading = document.getElementById("course-loading");
const orientationSelect = document.getElementById("orientation-select");
const importBtn = document.getElementById("import-btn");
const studyPicker = document.getElementById("study-picker");
const studySelect = document.getElementById("study-select");
const studyConfirmBtn = document.getElementById("study-confirm-btn");
const importStatus = document.getElementById("import-status");

let courseData = null; // { tabId, url, studyName, chapters }
let extractionResults = null;

function showError(msg) {
  errorEl.textContent = msg;
  errorEl.style.display = "block";
}

function showSignIn() {
  signInView.style.display = "block";
  userInfo.style.display = "none";
  errorEl.style.display = "none";
}

function showUser(username) {
  signInView.style.display = "none";
  userInfo.style.display = "block";
  usernameEl.textContent = username;
  avatarEl.textContent = username.charAt(0).toUpperCase();
  errorEl.style.display = "none";
}

function renderCourse(data) {
  courseData = data;
  courseNameEl.textContent = data.studyName;
  courseChaptersEl.innerHTML = "";

  data.chapters.forEach((ch, i) => {
    const row = document.createElement("label");
    row.className = "course-chapter";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.dataset.index = i;

    const title = document.createElement("span");
    title.className = "course-chapter-title";
    title.textContent = ch.title;

    row.appendChild(checkbox);
    row.appendChild(title);
    courseChaptersEl.appendChild(row);
  });

  coursePanel.style.display = "block";
  scanBtn.textContent = "Cancel";
  scanBtn.disabled = false;
}

function resetCourse() {
  courseData = null;
  extractionResults = null;
  coursePanel.style.display = "none";
  courseProgress.style.display = "none";
  downloadBtn.style.display = "none";
  importBtn.style.display = "none";
  studyPicker.style.display = "none";
  importStatus.style.display = "none";
  errorEl.style.display = "none";
  courseChaptersEl.innerHTML = "";
  scanBtn.textContent = "Scan course";
}

async function loadCourse() {
  const COURSE_PATTERN = /\/course\/\d+\/?(\?.*)?$/;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !COURSE_PATTERN.test(tab.url)) {
    scanBtn.disabled = true;
    scanBtn.textContent = "Navigate to a course page";
    return;
  }

  courseLoading.style.display = "block";
  try {
    const res = await chrome.runtime.sendMessage({ action: "getCourse" });
    if (res.ok && res.chapters) {
      renderCourse({
        tabId: res.tabId,
        url: res.url,
        studyName: res.studyName,
        chapters: res.chapters,
      });
    }
  } catch {
    // Not on a course page or content script not ready
  } finally {
    courseLoading.style.display = "none";
  }
}

selectAllBtn.addEventListener("click", () => {
  const checkboxes = courseChaptersEl.querySelectorAll('input[type="checkbox"]');
  const allChecked = Array.from(checkboxes).every((cb) => cb.checked);
  checkboxes.forEach((cb) => (cb.checked = !allChecked));
  selectAllBtn.textContent = allChecked ? "Select all" : "Deselect all";
});

extractBtn.addEventListener("click", async () => {
  if (!courseData) return;

  const checkboxes = courseChaptersEl.querySelectorAll('input[type="checkbox"]');
  const selected = courseData.chapters.filter((_, i) => checkboxes[i].checked);
  if (selected.length === 0) return;

  extractBtn.disabled = true;
  downloadBtn.style.display = "none";
  importBtn.style.display = "none";
  studyPicker.style.display = "none";
  importStatus.style.display = "none";
  courseProgress.style.display = "block";
  courseProgress.textContent = `Extracting 0/${selected.length}...`;

  try {
    const res = await chrome.runtime.sendMessage({
      action: "extractChapters",
      tabId: courseData.tabId,
      baseUrl: courseData.url,
      chapters: selected,
    });

    if (res.ok) {
      extractionResults = res.results;
      courseProgress.textContent = `Done! Extracted ${res.results.length} chapters.`;
      downloadBtn.style.display = "block";
      importBtn.style.display = "block";

    } else {
      courseProgress.textContent = "Extraction failed.";
      showError(res.error);
    }
  } catch (e) {
    courseProgress.textContent = "Extraction failed.";
    showError(e.message);
  }

  extractBtn.disabled = false;
});

function buildPgnString(results) {
  const orientation = orientationSelect.value;
  return results.map((chapter) => {
    const movetext = mergeVariations(chapter.variations);
    return formatPgn({
      event: chapter.title,
      extra: { Orientation: orientation },
      movetext,
    });
  });
}

// --- Download ---

downloadBtn.addEventListener("click", () => {
  if (!extractionResults || !courseData) return;

  const chapters = buildPgnString(extractionResults);

  const blob = new Blob([chapters.join("\n")], { type: "application/x-chess-pgn" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${courseData.studyName}.pgn`;
  a.click();
  URL.revokeObjectURL(url);
});

// --- Import to Lichess ---

importBtn.addEventListener("click", async () => {
  importBtn.disabled = true;
  importStatus.style.display = "block";
  importStatus.textContent = "Loading studies...";
  studyPicker.style.display = "none";

  try {
    const res = await chrome.runtime.sendMessage({ action: "listStudies" });
    if (!res.ok) {
      importStatus.textContent = res.error || "Failed to load studies.";
      importBtn.disabled = false;
      return;
    }
    if (res.studies.length === 0) {
      importStatus.textContent = "No studies found. Create one on Lichess first.";
      importBtn.disabled = false;
      return;
    }

    studySelect.innerHTML = "";
    for (const study of res.studies) {
      const opt = document.createElement("option");
      opt.value = study.id;
      opt.textContent = study.name;
      studySelect.appendChild(opt);
    }

    studyPicker.style.display = "block";
    importStatus.style.display = "none";
  } catch (e) {
    importStatus.textContent = "Error: " + e.message;
  }
  importBtn.disabled = false;
});

studyConfirmBtn.addEventListener("click", async () => {
  if (!extractionResults || !courseData) return;
  const studyId = studySelect.value;
  if (!studyId) return;

  studyConfirmBtn.disabled = true;
  importStatus.style.display = "block";
  importStatus.textContent = "Importing...";

  const pgn = buildPgnString(extractionResults).join("\n\n");

  try {
    const res = await chrome.runtime.sendMessage({
      action: "importToStudy",
      studyId,
      pgn,
    });

    if (res.ok) {
      importStatus.innerHTML = `Imported ${extractionResults.length} chapters. <a href="https://lichess.org/study/${studyId}" target="_blank">Open study</a>`;
      studyPicker.style.display = "none";
    } else {
      importStatus.textContent = "Import failed: " + (res.error || "Unknown error");
    }
  } catch (e) {
    importStatus.textContent = "Import failed: " + e.message;
  }
  studyConfirmBtn.disabled = false;
});

// Listen for progress updates from background
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "extractionProgress") {
    courseProgress.textContent = `Extracting ${msg.current}/${msg.total}...`;
  }
});

async function init() {
  try {
    const res = await chrome.runtime.sendMessage({ action: "getAccount" });
    if (res.ok && res.account) {
      showUser(res.account.username);
    } else {
      showSignIn();
    }
  } catch {
    showSignIn();
  }

}

scanBtn.addEventListener("click", () => {
  if (courseData) {
    chrome.runtime.sendMessage({ action: "cancelExtraction" }).catch(() => {});
    resetCourse();
  } else {
    scanBtn.disabled = true;
    loadCourse();
  }
});

signInBtn.addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ action: "login" });
  if (res.ok) {
    showUser(res.account.username);
  } else {
    showError("Sign in failed: " + res.error);
  }
});

signOutBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ action: "logout" });
  showSignIn();
});

init();
