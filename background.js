browser.runtime.onInstalled.addListener(() => {
    setTimeout(() => updateContextMenus(), 500);
    setTimeout(syncAddonContentScripts, 500);
});
browser.storage.onChanged.addListener((changes, areaName) => {
    storageInvalidateSyncCache();
    storageGetSyncEnabled().then(syncEnabled => {
        if (syncEnabled && areaName === "sync") {
            storagePullFromSync().then(() => { updateContextMenus(); syncAddonContentScripts(); });
        } else if (!syncEnabled && areaName === "local") {
            updateContextMenus();
            syncAddonContentScripts();
        }
    });
});

async function updateContextMenus() {
    await browser.contextMenus.removeAll();

    const data = await storageGet(null);
    if (data.contextMenuEnabled === false) return;
    const profiles = data.profiles || {};
    const entries = Object.entries(profiles);
    if (entries.length === 0) return;

    browser.contextMenus.create({
        id: "rere-root",
        title: "rer\u00e9:Search",
        contexts: ["selection"]
    });

    for (const [id, profile] of entries) {
        const allItems = [...(profile.menuItems || []), ...(profile.customEngines || [])];
        const profileMenuId = "rere|p|" + id;

        if (allItems.length === 0) {
            browser.contextMenus.create({
                id: profileMenuId,
                parentId: "rere-root",
                title: profile.name || id,
                contexts: ["selection"]
            });
            continue;
        }

        browser.contextMenus.create({
            id: profileMenuId,
            parentId: "rere-root",
            title: profile.name || id,
            contexts: ["selection"]
        });

        for (const item of allItems) {
            browser.contextMenus.create({
                id: "rere|m|" + id + "|" + item.id,
                parentId: profileMenuId,
                title: item.name,
                contexts: ["selection"]
            });
        }
    }
}

function resolveUrl(itemUrl, data, query) {
    let url = itemUrl;
    if (url === "__DEFAULT_ENGINE__") {
        const engineId = data.searchEngineId || data.searchEngine || "google";
        const engines = data.searchEngines || [];
        const engine = engines.find(e => e.id === engineId);
        url = (engine ? engine.url : "https://www.google.com/search?q={query}");
    }
    let result = url
        .replace(/\{query\}/g, query)
        .replace(/\{title\}/g, query);
    if (result.includes('{year}')) {
        result = result.replace(/\{year\}/g, '').replace(/&release_date=[^&]*/g, '');
    }
    return result;
}

let _jikanQueue = Promise.resolve();
let _imdbQueue = Promise.resolve();
let _goodreadsQueue = Promise.resolve();

const _grBookCache = new Map();
const _grSeriesCache = new Map();
const _grPending = new Map();
const GR_CACHE_TTL = 30 * 60 * 1000;

function _withCacheBuster(url, attempt) {
    try {
        const u = new URL(url);
        u.searchParams.set("_rere", Date.now() + "-" + attempt);
        return u.toString();
    } catch {
        return url + (url.includes("?") ? "&" : "?") + "_rere=" + Date.now() + "-" + attempt;
    }
}

async function _rateLimitedFetch(url, responseType = "json", options = {}) {
    const isJikan = url.includes('api.jikan.moe');
    const isGoodreads = url.includes('goodreads.com');
    const minGap = isJikan ? 1100 : (isGoodreads ? 250 : 500);
    const prev = isJikan ? _jikanQueue : (isGoodreads ? _goodreadsQueue : _imdbQueue);
    const attempts = options.attempts || 3;
    const headers = options.headers || (isGoodreads
        ? { "Accept": responseType === "text"
            ? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
            : "application/json,text/plain,*/*" }
        : undefined);

    let requestUrl = url;

    const next = (async () => {
        await prev;
        await new Promise(r => setTimeout(r, minGap));

        for (let attempt = 0; attempt < attempts; attempt++) {
            try {
                const res = await fetch(requestUrl, {
                    credentials: isGoodreads ? "include" : "omit",
                    referrerPolicy: "no-referrer",
                    ...(headers ? { headers } : {})
                });
                const wafAction = res.headers.get("x-amzn-waf-action");
                if (wafAction || res.status === 202) {
                    requestUrl = _withCacheBuster(url, attempt);
                    await new Promise(r => setTimeout(r, 300 * (attempt + 1)));
                    continue;
                }
                if (res.status === 429 || res.status === 504) {
                    requestUrl = _withCacheBuster(url, attempt);
                    await new Promise(r => setTimeout(r, (1 << attempt) * 1000));
                    continue;
                }
                if (!res.ok) return null;
                const body = responseType === "text" ? await res.text() : await res.json();
                if (options.validate && !options.validate(body)) {
                    requestUrl = _withCacheBuster(url, attempt);
                    await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
                    continue;
                }
                return body;
            } catch {
                requestUrl = _withCacheBuster(url, attempt);
                await new Promise(r => setTimeout(r, (1 << attempt) * 1000));
            }
        }
        return null;
    })();

    if (isJikan) _jikanQueue = next;
    else if (isGoodreads) _goodreadsQueue = next;
    else _imdbQueue = next;

    return next;
}

browser.runtime.onMessage.addListener((msg, sender) => {
    if (msg.type === "apiFetch") {
        return _rateLimitedFetch(msg.url);
    }
    if (msg.type === "resolveGoodreads") {
        return resolveGoodreads(msg.title, { preferSeries: msg.preferSeries !== false });
    }
    if (msg.type === "quick-open-goodreads") {
        return (async () => {
            const target = await resolveGoodreads(msg.title, { preferSeries: msg.preferSeries !== false });
            const url = target ||
                `https://www.goodreads.com/search?q=${encodeURIComponent(msg.title)}`;
            await browser.tabs.create({ url });
            return target;
        })();
    }
});

async function jikanSearchAnime(title) {
    try {
        const json = await _rateLimitedFetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=10`);
        if (json && json.data && json.data.length > 0) {
            const exact = json.data.find(item =>
                item.title === title ||
                (item.title_english && item.title_english === title) ||
                (item.title_synonyms && item.title_synonyms.some(s => s === title))
            );
            if (exact) return exact.url;
            const lower = title.toLowerCase();
            const fuzzy = json.data.find(item =>
                item.title.toLowerCase() === lower ||
                (item.title_english && item.title_english.toLowerCase() === lower) ||
                (item.title_synonyms && item.title_synonyms.some(s => s.toLowerCase() === lower))
            );
            if (fuzzy) return fuzzy.url;
            return json.data[0].url;
        }
    } catch {}
    return null;
}

async function imdbSearchTitle(title, year) {
    try {
        const firstLetter = encodeURIComponent(title.charAt(0).toLowerCase());
        const json = await _rateLimitedFetch(`https://v3.sg.media-imdb.com/suggestion/${firstLetter}/${encodeURIComponent(title)}.json`);
        if (json && json.d && json.d.length > 0) {
            const items = json.d.filter(item => item.id);
            if (items.length === 0) return null;
            if (year) {
                const yearNum = parseInt(year, 10);
                if (!isNaN(yearNum)) {
                    const yearExact = items.find(item => item.y === yearNum && item.l === title);
                    if (yearExact) return `https://www.imdb.com/title/${yearExact.id}/`;
                    const yearFuzzy = items.find(item => item.y === yearNum);
                    if (yearFuzzy) return `https://www.imdb.com/title/${yearFuzzy.id}/`;
                    const yearClose = items.find(item => item.y && Math.abs(item.y - yearNum) <= 1);
                    if (yearClose) return `https://www.imdb.com/title/${yearClose.id}/`;
                }
            }
            const exactTitle = items.find(item => item.l === title);
            if (exactTitle) return `https://www.imdb.com/title/${exactTitle.id}/`;
            const lower = title.toLowerCase();
            const fuzzyTitle = items.find(item => item.l.toLowerCase() === lower);
            if (fuzzyTitle) return `https://www.imdb.com/title/${fuzzyTitle.id}/`;
            return `https://www.imdb.com/title/${items[0].id}/`;
        }
    } catch {}
    return null;
}

function isGoodreadsUrl(url) {
    try {
        const probe = String(url || "")
            .replace(/\{query\}/g, "test")
            .replace(/\{title\}/g, "test")
            .replace(/\{year\}/g, "2000");
        return /(^|\.)goodreads\.com$/i.test(new URL(probe).hostname);
    } catch {
        return false;
    }
}

function isGoodreadsBookUrl(url) {
    try {
        return /^\/book\/show\//.test(new URL(url).pathname);
    } catch {
        return false;
    }
}

function isGoodreadsSeriesUrl(url) {
    try {
        return /^\/series\//.test(new URL(url).pathname);
    } catch {
        return false;
    }
}

async function resolveGoodreads(title, options = {}) {
    const query = String(title || "").trim();
    if (!query) return null;

    const preferSeries = options.preferSeries === true;
    const pendingKey = (preferSeries ? "s:" : "b:") + query;
    if (_grPending.has(pendingKey)) return _grPending.get(pendingKey);

    const pending = (async () => {
        let book = _grCacheGet(_grBookCache, query);
        if (book === undefined) {
            book = await grSearchBook(query);
            if (book) _grCacheSet(_grBookCache, query, book);
        }
        if (!book) return null;

        const bookUrl = typeof book === "string" ? book : book.bookUrl;
        const workId = typeof book === "object" ? book.workId : null;
        if (!preferSeries) return bookUrl;

        const cachedSeries = _grCacheGet(_grSeriesCache, bookUrl);
        if (cachedSeries !== undefined) return cachedSeries || bookUrl;

        let seriesUrl = null;
        let resolved = false;
        if (workId) {
            const workResult = await findGoodreadsWorkSeries(workId);
            if (workResult.ok) {
                seriesUrl = workResult.url;
                resolved = true;
            }
        }
        if (!resolved) {
            const bookResult = await findGoodreadsSeriesFromBook(bookUrl);
            if (bookResult.ok) {
                seriesUrl = bookResult.url;
                resolved = true;
            }
        }
        if (resolved) _grCacheSet(_grSeriesCache, bookUrl, seriesUrl);
        return seriesUrl || bookUrl;
    })().finally(() => {
        _grPending.delete(pendingKey);
    });

    _grPending.set(pendingKey, pending);
    return pending;
}

function _grCacheGet(map, key) {
    const entry = map.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.time > GR_CACHE_TTL) {
        map.delete(key);
        return undefined;
    }
    return entry.value;
}

function _grCacheSet(map, key, value) {
    map.set(key, { value, time: Date.now() });
    return value;
}

async function grSearchBook(title) {
    try {
        const json = await _rateLimitedFetch(
            `https://www.goodreads.com/book/auto_complete?format=json&q=${encodeURIComponent(title)}`
        );
        const items = Array.isArray(json) ? json : (Array.isArray(json?.results) ? json.results : []);
        const hit = items.find(item => item && item.bookUrl);
        if (!hit) return null;
        return {
            bookUrl: new URL(hit.bookUrl, "https://www.goodreads.com").toString(),
            workId: hit.workId ? String(hit.workId) : null
        };
    } catch {
        return null;
    }
}

function extractGoodreadsSeriesFromWorkPage(html) {
    if (!html) return null;
    const match = String(html).match(/href="([^"]*\/series\/\d+[^"]*)"/i);
    if (!match) return null;
    try {
        return new URL(match[1], "https://www.goodreads.com").toString();
    } catch {
        return null;
    }
}

async function findGoodreadsWorkSeries(workId) {
    if (!workId) return { ok: false, url: null };
    try {
        const html = await _rateLimitedFetch(
            `https://www.goodreads.com/work/${encodeURIComponent(workId)}/series`,
            "text",
            {
                attempts: 2,
                validate: (body) => typeof body === "string" && body.length > 3000
            }
        );
        if (!html) return { ok: false, url: null };
        return { ok: true, url: extractGoodreadsSeriesFromWorkPage(html) };
    } catch {
        return { ok: false, url: null };
    }
}

function extractSeriesFromApolloState(state, bookId) {
    if (!state || typeof state !== "object") return null;
    let ref = null;
    for (const value of Object.values(state)) {
        if (!value || typeof value !== "object" || value.__typename !== "Book") continue;
        const matches = bookId
            ? String(value.legacyId) === String(bookId)
            : Array.isArray(value.bookSeries) && value.bookSeries.length > 0;
        if (!matches) continue;
        ref = (value.bookSeries || [])[0]?.series?.__ref || null;
        if (ref) break;
    }
    return ref && state[ref] && typeof state[ref].webUrl === "string" ? state[ref].webUrl : null;
}

function extractGoodreadsSeriesUrl(html, bookUrl) {
    if (!html) return null;

    const bookId = (String(bookUrl || "").match(/\/book\/show\/(\d+)/) || [])[1] || null;

    // Primary: parse the embedded Next.js data and follow the book's series ref.
    const nextMatch = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (nextMatch) {
        try {
            const data = JSON.parse(nextMatch[1]);
            const state = findApolloState(data);
            const series = extractSeriesFromApolloState(state, bookId);
            if (series) return series;
        } catch {}
    }

    // Prefer Apollo state: bookSeries -> Series ref -> Series.webUrl.
    const refMatch = html.match(/"bookSeries":\[\{[\s\S]*?"series":\{"__ref":"(Series:[^"]+)"\}/);
    if (refMatch) {
        const ref = refMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const seriesMatch = html.match(new RegExp(
            '"' + ref + '":\\{[\\s\\S]*?"webUrl":"(https:\\/\\/www\\.goodreads\\.com\\/series\\/[^"]+)"'
        ));
        if (seriesMatch) return seriesMatch[1].replace(/\\\//g, "/");
    }

    // Fallback: the "Book N in the ... series" link in the page header.
    const anchor = html.match(/href="([^"]*\/series\/\d+[^"]*)"[^>]*aria-label="Book [^"]*series"/i)
        || html.match(/aria-label="Book [^"]*series"[^>]*href="([^"]*\/series\/\d+[^"]*)"/i);
    if (anchor) {
        try {
            return new URL(anchor[1], "https://www.goodreads.com").toString();
        } catch {}
    }

    return null;
}

function findApolloState(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 8) return null;
    for (const [key, child] of Object.entries(value)) {
        if (/apollo/i.test(key) && child && typeof child === "object") return child;
    }
    for (const child of Object.values(value)) {
        const found = findApolloState(child, depth + 1);
        if (found) return found;
    }
    return null;
}

async function findGoodreadsSeriesFromBook(bookUrl) {
    try {
        const html = await _rateLimitedFetch(bookUrl, "text", {
            attempts: 2,
            validate: (body) => typeof body === "string" &&
                body.length > 5000 &&
                /__NEXT_DATA__|bookSeries/.test(body)
        });
        if (!html) return { ok: false, url: null };
        return { ok: true, url: extractGoodreadsSeriesUrl(html, bookUrl) };
    } catch {
        return { ok: false, url: null };
    }
}

function normalizeAddonDomain(domain) {
    let d = String(domain || "").toLowerCase().trim();
    d = d.replace(/^https?:\/\//, "");
    d = d.replace(/^www\./, "");
    d = d.split("/")[0];
    d = d.split(":")[0];
    return d.trim();
}

function domainToMatchPatterns(domain) {
    const d = normalizeAddonDomain(domain);
    if (!d || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d)) return [];
    return [`*://${d}/*`, `*://*.${d}/*`];
}

function samePatterns(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    return a.every((p, i) => p === b[i]);
}

async function syncAddonContentScripts() {
    if (!browser.scripting || !browser.scripting.registerContentScripts) return;
    try {
        const data = await storageGet(null);
        const addons = Array.isArray(data.addons) ? data.addons : [];
        const wanted = {};
        addons.forEach((addon) => {
            if (!addon || addon.enabled === false) return;
            const patterns = domainToMatchPatterns(addon.domain);
            if (patterns.length > 0) wanted[`rere-addon-${addon.id}`] = patterns;
        });

        let registered = [];
        try { registered = await browser.scripting.getRegisteredContentScripts(); } catch (e) { registered = []; }
        const current = registered.filter(s => s.id && s.id.startsWith("rere-addon-"));
        const currentIds = current.map(s => s.id);

        const removeIds = current.filter(s => !wanted[s.id]).map(s => s.id);
        for (const id of removeIds) {
            try { await browser.scripting.unregisterContentScripts({ ids: [id] }); }
            catch (e) { console.warn("Failed to unregister addon content script", id, e); }
        }

        const toAdd = [];
        for (const [id, patterns] of Object.entries(wanted)) {
            const existing = current.find(s => s.id === id);
            if (existing && samePatterns(existing.matches, patterns)) continue;
            if (existing) {
                try { await browser.scripting.unregisterContentScripts({ ids: [id] }); }
                catch (e) { console.warn("Failed to re-register addon content script", id, e); }
            }
            toAdd.push({
                id,
                matches: patterns,
                js: ["storage.js", "addons-content.js"],
                runAt: "document_idle",
                allFrames: false
            });
        }
        for (const cs of toAdd) {
            try { await browser.scripting.registerContentScripts([cs]); }
            catch (e) {
                try {
                    await browser.permissions.request({ origins: cs.matches });
                    await browser.scripting.registerContentScripts([cs]);
                } catch (e2) {
                    console.warn("Failed to register addon content script (permission needed)", cs.id, e2);
                }
            }
        }
    } catch (e) {
        console.warn("syncAddonContentScripts failed", e);
    }
}

browser.contextMenus.onClicked.addListener((info, tab) => {
    if (!info.selectionText) return;
    const rawText = info.selectionText.trim();
    const query = encodeURIComponent(rawText);
    const parts = info.menuItemId.split("|");

    if (parts[0] !== "rere" || parts.length < 3) return;

    const type = parts[1];
    const profileId = parts[2];

    if (type !== "p" && type !== "m") return;

    storageGet(null).then(async data => {
        const profiles = data.profiles || {};
        const profile = profiles[profileId];
        if (!profile) return;

        const allItems = [...(profile.menuItems || []), ...(profile.customEngines || [])];

        let item;

        if (type === "p") {
            item = allItems.find(m => m.url === "__DEFAULT_ENGINE__" || m.usesSelectedEngine) || allItems[0];
        } else {
            const itemId = parts.slice(3).join("|");
            item = allItems.find(m => m.id === itemId);
        }

        if (!item || !item.url) return;

        const isMalUrl = (item.url || "").toLowerCase().includes("myanimelist.net");
        const isImdbUrl = (item.url || "").toLowerCase().includes("imdb.com");
        const malMode = item.malApiMode || "none";
        const imdbMode = item.imdbApiMode || "none";
        const fallbackUrl = resolveUrl(item.url, data, query);
        const isGrUrl = isGoodreadsUrl(fallbackUrl) &&
            !isGoodreadsBookUrl(fallbackUrl) && !isGoodreadsSeriesUrl(fallbackUrl);

        let resolvedUrl = null;

        if (isMalUrl && (malMode === "always" || malMode === "split")) {
            resolvedUrl = await jikanSearchAnime(rawText);
        } else if (isImdbUrl && (imdbMode === "always" || imdbMode === "split")) {
            resolvedUrl = await imdbSearchTitle(rawText, null);
        } else if (isGrUrl && data.grQuickLink !== false) {
            resolvedUrl = await resolveGoodreads(rawText, { preferSeries: data.grSeriesLink !== false });
        }

        if (resolvedUrl) {
            browser.tabs.create({ url: resolvedUrl });
        } else if (fallbackUrl) {
            browser.tabs.create({ url: fallbackUrl });
        }
    });
});

browser.commands.onCommand.addListener(async (command) => {
  if (command === "quick-search") {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;

    try {
      const response = await browser.tabs.sendMessage(tab.id, { type: "quickSearch" });
      if (response && response.url) {
        browser.tabs.create({ url: response.url });
        return;
      }
    } catch {}

    try {
      const results = await browser.tabs.executeScript(tab.id, {
        code: "window.getSelection().toString()"
      });
      const selected = (results[0] || "").trim();
      if (selected) {
        const data = await storageGet(null);
        const suffix = data.suffix || "";
        const rawQuery = selected + (suffix ? " " + suffix : "");
        const url = resolveUrl("__DEFAULT_ENGINE__", data, encodeURIComponent(rawQuery));
        if (url) browser.tabs.create({ url });
      }
    } catch (e) {
      console.error("Quick search fallback failed:", e);
    }
  }

  if (command === "detailed-search") {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;

    try {
      await browser.tabs.sendMessage(tab.id, { type: "openModal" });
    } catch {}
  }
});
