const LICHESS_HOST = "https://lichess.org";
const CLIENT_ID = "pgn-extractor-chrome-extension";
const SCOPES = "study:read study:write";

/** Encode a Uint8Array as a base64url string (no padding). */
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function generateCodeVerifier() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

async function generateCodeChallenge(verifier) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return base64url(new Uint8Array(digest));
}

async function login() {
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  const redirectUri = chrome.identity.getRedirectURL();
  const state = crypto.randomUUID();

  const authUrl =
    `${LICHESS_HOST}/oauth?` +
    new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: redirectUri,
      scope: SCOPES,
      code_challenge_method: "S256",
      code_challenge: codeChallenge,
      state,
    });

  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl,
    interactive: true,
  });

  const params = new URL(responseUrl).searchParams;
  if (params.get("state") !== state) {
    throw new Error("State mismatch");
  }

  const code = params.get("code");
  if (!code) {
    throw new Error("No authorization code received");
  }

  const tokenRes = await fetch(`${LICHESS_HOST}/api/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error("Token exchange failed");
  }

  const { access_token } = await tokenRes.json();
  await chrome.storage.local.set({ lichessToken: access_token });
  return access_token;
}

async function logout() {
  const { lichessToken } = await chrome.storage.local.get("lichessToken");
  if (lichessToken) {
    await fetch(`${LICHESS_HOST}/api/token`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${lichessToken}` },
    }).catch(() => {});
  }
  await chrome.storage.local.remove("lichessToken");
}

async function getToken() {
  const { lichessToken } = await chrome.storage.local.get("lichessToken");
  return lichessToken || null;
}

async function fetchAccount(token) {
  const res = await fetch(`${LICHESS_HOST}/api/account`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to fetch account");
  return res.json();
}

let extractionCancelled = false;

function delay(min, max) {
  const ms = Math.floor(Math.random() * (max - min)) + min;
  return new Promise((r) => setTimeout(r, ms));
}

function waitForTabLoad(tabId) {
  return new Promise((resolve) => {
    function listener(id, info) {
      if (id === tabId && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function extractChapters({ tabId, baseUrl, chapters }) {
  extractionCancelled = false;
  const indexed = chapters.map((ch, i) => ({ ...ch, _idx: i }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }
  const results = [];
  for (let i = 0; i < indexed.length; i++) {
    if (extractionCancelled) break;
    const chapter = indexed[i];
    const url = new URL(chapter.href, baseUrl).href;

    // Navigate to chapter
    await chrome.tabs.update(tabId, { url });
    await waitForTabLoad(tabId);

    // Small extra delay for content to render
    await delay(500, 1000);

    // Extract variations
    let variations;
    try {
      variations = await chrome.tabs.sendMessage(tabId, { action: "getVariations" });
    } catch (e) {
      variations = { error: e.message };
    }

    results.push({ _idx: chapter._idx, title: chapter.title, variations });

    // Report progress to popup
    chrome.runtime.sendMessage({
      action: "extractionProgress",
      current: i + 1,
      total: indexed.length,
      chapterTitle: chapter.title,
    }).catch(() => {}); // popup may be closed

    // Random delay between chapters
    if (i < indexed.length - 1) {
      await delay(1000, 15000);
    }
  }

  // Navigate back to course page
  await chrome.tabs.update(tabId, { url: baseUrl });

  results.sort((a, b) => a._idx - b._idx);
  return results.map(({ _idx, ...rest }) => rest);
}

async function handleMessage(msg, sender) {
  switch (msg.action) {
    case "login": {
      const token = await login();
      const account = await fetchAccount(token);
      return { ok: true, account };
    }
    case "logout": {
      await logout();
      return { ok: true };
    }
    case "getAccount": {
      const token = await getToken();
      const account = token ? await fetchAccount(token) : null;
      return { ok: true, account };
    }
    case "getCourse": {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return { ok: false, error: "No active tab" };
      try {
        const data = await chrome.tabs.sendMessage(tab.id, { action: "getCourse" });
        return { ok: true, tabId: tab.id, url: tab.url, ...data };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    }
    case "cancelExtraction": {
      extractionCancelled = true;
      return { ok: true };
    }
    case "extractChapters": {
      const results = await extractChapters(msg);
      return { ok: true, results };
    }
    case "listStudies": {
      const token = await getToken();
      if (!token) return { ok: false, error: "Not signed in" };
      const account = await fetchAccount(token);
      const res = await fetch(`${LICHESS_HOST}/api/study/by/${account.username}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/x-ndjson" },
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Failed to fetch studies (${res.status}): ${errText}`);
      }
      const text = await res.text();
      const lines = text.trim().split("\n").filter(Boolean);
      const studies = lines.map((line) => {
        const s = JSON.parse(line);
        return { id: s.id, name: s.name };
      });
      return { ok: true, studies };
    }
    case "importToStudy": {
      const token = await getToken();
      if (!token) return { ok: false, error: "Not signed in" };
      const res = await fetch(`${LICHESS_HOST}/api/study/${msg.studyId}/import-pgn`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ pgn: msg.pgn }),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || "Import failed");
      }
      return { ok: true, result: await res.json() };
    }
    default:
      return { ok: false, error: `Unknown action: ${msg.action}` };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg, sender)
    .catch((e) => ({ ok: false, error: e.message }))
    .then(sendResponse);
  return true;
});
