window.__RERE_OPTIONS_STATE__ = (function () {
    'use strict';

    const DEFAULT_SEARCH_ENGINES = [
        { id: "google", name: "Google", url: "https://www.google.com/search?q={query}", builtIn: true },
        { id: "duckduckgo", name: "DuckDuckGo", url: "https://duckduckgo.com/?q={query}", builtIn: true },
        { id: "bing", name: "Bing", url: "https://www.bing.com/search?q={query}", builtIn: true }
    ];

    const DEFAULT_MENU_ITEMS = [
        { id: "menu_search", name: "Search in new tab", url: "__DEFAULT_ENGINE__", queryMode: "titleYear", builtIn: true, usesSelectedEngine: true },
        { id: "menu_youtube", name: "Search YouTube", url: "https://www.youtube.com/results?search_query={query}", queryMode: "title", builtIn: true },
        { id: 'menu_mal', name: 'Search MyAnimeList', url: 'https://myanimelist.net/search/all?q={query}', queryMode: 'title', builtIn: true, malApiMode: 'none' },
        { id: "menu_archive", name: "Search Archive.org", url: "https://archive.org/search?tab=all&query={query}", queryMode: "title", builtIn: true },
        { id: "menu_rutracker", name: "Search RuTracker", url: "https://rutracker.org/forum/tracker.php?nm={query}", queryMode: "title", builtIn: true }
    ];

    const LEGACY_PROFILE_SITES = {
        "imdb": "imdb.com",
        "mal-anime": "myanimelist.net/anime",
        "mal-manga": "myanimelist.net/manga",
        "goodreads": "goodreads.com"
    };

    function normalizeProfileSite(site) {
        let value = String(site || "").trim();
        if (!value || value === "\u2014") return "";
        if (typeof normalizeSitePattern === "function") return normalizeSitePattern(value);
        const legacy = LEGACY_PROFILE_SITES[value.toLowerCase()];
        if (legacy) return legacy;
        value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
        value = value.replace(/^www\./i, "");
        value = value.replace(/[?#].*$/, "");
        value = value.replace(/\/+$/, "");
        return value.replace(/\/{2,}/g, "/");
    }

    const DEFAULT_PROFILE_ID = "default";

    const DEFAULT_SETTINGS = {
        suffix: "",
        searchEngineId: "google",
        searchQueryMode: "titleYear",
        searchEngines: DEFAULT_SEARCH_ENGINES,
        menuItems: DEFAULT_MENU_ITEMS,
        customEngines: []
    };

    function createEmptyProfile(id, name) {
        return {
            id,
            name: name || "Default",
            site: "",
            suffix: "",
            searchEngineId: DEFAULT_SETTINGS.searchEngineId,
            engineUrls: {},
            searchQueryMode: DEFAULT_SETTINGS.searchQueryMode,
            menuItems: [],
            customEngines: [],
            pageData: {},
            notes: ""
        };
    }

    function createDefaultState() {
        const profile = createEmptyProfile(DEFAULT_PROFILE_ID, "Default");
        return {
            suffix: "",
            searchEngineId: DEFAULT_SETTINGS.searchEngineId,
            searchQueryMode: profile.searchQueryMode,
            searchEngines: DEFAULT_SEARCH_ENGINES.map((item) => ({ ...item })),
            menuItems: profile.menuItems,
            customEngines: profile.customEngines,
            profiles: { [DEFAULT_PROFILE_ID]: profile },
            activeProfileId: DEFAULT_PROFILE_ID,
            emptyProfilesByDefault: true,
            collapseDefaultEngines: true,
            collapseQuickSearchMenu: false,
            imdbEnabled: true,
            malEnabled: true,
            grEnabled: true,
            contextMenuEnabled: true,
            imdbButtonLabel: "reresearch",
            malButtonLabel: "reresearch",
            malQuickLink: true,
            grQuickLink: true,
            grSeriesLink: true,
            searchTitleMode: "original",
            searchTitleModeGR: "edition",
            grSubtleBorder: false,
            rules: [],
            titleData: {}
        };
    }

    function deriveNameFromUrl(url) {
        try {
            const probe = String(url || '')
                .replace(/\{[^}]*\}/g, 'test')
                .replace(/^__DEFAULT_ENGINE__$/, '');
            if (!probe) return '';
            const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(probe) ? probe : 'https://' + probe);
            return parsed.hostname.replace(/^www\./, '').toLowerCase();
        } catch (e) {
            return '';
        }
    }

    function normalizeDataKey(value) {
        if (typeof normalizePageKey === 'function') return normalizePageKey(value);
        const raw = String(value || '').trim();
        if (!raw) return '';
        return raw.toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
    }

    function normalizeApiMode(mode) {
        return ['none', 'split', 'always'].includes(mode) ? mode : 'none';
    }

    function normalizePageDataEntry(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { engines: [], sources: [], wiki: [] };
        const engines = Array.isArray(raw.engines) ? raw.engines
            .filter(e => e && typeof e === "object")
            .map(e => {
                const url = ensureQueryPlaceholder(e.url || "");
                return {
                    id: e.id || makeId("pengine"),
                    name: (e.name || deriveNameFromUrl(url) || "Search Engine").trim(),
                    url,
                    iconUrl: e.iconUrl || "",
                    queryMode: normalizeQueryMode(e.queryMode || "titleYear", "titleYear"),
                    usesSelectedEngine: url === "__DEFAULT_ENGINE__" || Boolean(e.usesSelectedEngine),
                    malApiMode: normalizeApiMode(e.malApiMode),
                    imdbApiMode: normalizeApiMode(e.imdbApiMode)
                };
            })
            .filter(e => e.url) : [];
        const sources = Array.isArray(raw.sources) ? raw.sources
            .filter(s => s && typeof s === "object")
            .map(s => {
                const url = (s.url || "").trim();
                return { id: s.id || makeId("source"), name: (s.name || deriveNameFromUrl(url) || "Source").trim(), url, iconUrl: s.iconUrl || "" };
            })
            .filter(s => s.url) : [];
        const wiki = Array.isArray(raw.wiki) ? raw.wiki
            .filter(w => w && typeof w === "object")
            .map(w => ({ id: w.id || makeId("wiki"), title: (w.title || w.name || "Wiki page").trim(), url: (w.url || "").trim(), slug: (w.slug || "").trim(), summary: (w.summary || "").trim() }))
            .filter(w => w.title) : [];
        return { engines, sources, wiki };
    }

    function normalizePageEntry(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
        const e = normalizePageDataEntry(raw);
        if (!e.engines.length && !e.sources.length && !e.wiki.length) return null;
        return e;
    }

    function normalizePageData(raw) {
        const out = {};
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
        Object.keys(raw).forEach((key) => {
            const entry = normalizePageEntry(raw[key]);
            if (entry) out[key] = entry;
        });
        return out;
    }

    function serializePageData(raw) {
        const out = {};
        Object.entries(normalizePageData(raw)).forEach(([key, entry]) => {
            out[key] = {
                engines: entry.engines.map(e => ({ id: e.id, name: e.name, url: e.url, iconUrl: e.iconUrl })),
                sources: entry.sources.map(s => ({ id: s.id, name: s.name, url: s.url, iconUrl: s.iconUrl })),
                wiki: entry.wiki.map(w => ({ id: w.id, title: w.title, url: w.url, slug: w.slug, summary: w.summary }))
            };
        });
        return out;
    }

    function normalizeTitleDataEntry(raw) {
        const e = normalizePageDataEntry(raw || {});
        const sources = (Array.isArray(e.sources) ? e.sources : []).concat(
            (Array.isArray(e.wiki) ? e.wiki : []).map(w => ({ id: w.id, name: w.title || deriveNameFromUrl(w.url) || 'Source', url: w.url || '', iconUrl: '' }))
        ).filter(s => s && s.url);
        return {
            engines: e.engines || [],
            sources,
            wiki: [],
            notes: typeof (raw && raw.notes) === 'string' ? raw.notes : '',
            cover: typeof (raw && raw.cover) === 'string' ? raw.cover.trim() : ''
        };
    }
    function hasTitleDataEntry(v) {
        return !!((v.engines && v.engines.length) || (v.sources && v.sources.length) || (v.notes && v.notes.trim()) || (v.cover && v.cover.trim()));
    }
    function serializeTitleDataEntry(v) {
        return {
            engines: (v.engines || []).map(e => ({
                id: e.id, name: e.name, url: e.url, iconUrl: e.iconUrl || '',
                queryMode: normalizeQueryMode(e.queryMode || 'titleYear', 'titleYear'),
                usesSelectedEngine: Boolean(e.usesSelectedEngine),
                malApiMode: normalizeApiMode(e.malApiMode),
                imdbApiMode: normalizeApiMode(e.imdbApiMode)
            })),
            sources: (v.sources || []).map(s => ({ id: s.id, name: s.name, url: s.url, iconUrl: s.iconUrl || '' })),
            wiki: [],
            notes: v.notes || '',
            cover: v.cover || ''
        };
    }
    function normalizeTitleData(raw) {
        const out = {};
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        Object.keys(raw).forEach((k) => {
            const key = normalizeDataKey(k);
            if (!key) return;
            const v = normalizeTitleDataEntry(raw[k]);
            if (hasTitleDataEntry(v)) out[key] = v;
        });
        return out;
    }
    function serializeTitleData(map) {
        const out = {};
        if (!map || typeof map !== 'object') return out;
        Object.keys(map).forEach((k) => {
            const key = normalizeDataKey(k);
            if (!key) return;
            const v = normalizeTitleDataEntry(map[k]);
            if (hasTitleDataEntry(v)) out[key] = serializeTitleDataEntry(v);
        });
        return out;
    }

    function normalizeRule(raw) {
        if (!raw || typeof raw !== "object") return null;
        const name = (raw.name || "").trim();
        const url = (raw.url || "").trim();
        if (!name || !url) return null;
        return {
            id: raw.id || makeId("rule"),
            name,
            site: normalizeProfileSite(raw.site || ""),
            titlePattern: (raw.titlePattern || "").trim(),
            url,
            iconUrl: raw.iconUrl || "",
            enabled: raw.enabled !== false
        };
    }

    function normalizeRules(raw) {
        return Array.isArray(raw) ? raw.map(normalizeRule).filter(Boolean) : [];
    }

    function makeId(prefix) {
        return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    function ensureQueryPlaceholder(url) {
        const trimmed = (url || "").trim();
        if (!trimmed || trimmed === "__DEFAULT_ENGINE__") {
            return trimmed;
        }
        if (/\{(?:query|title|year|authors?|studios?|by|series|vol(?:ume)?)\}/i.test(trimmed)) return trimmed;
        return `${trimmed}{query}`;
    }

    function getQueryText(mode) {
        switch (mode) {
            case "title":
                return "Movie Title";
            case "titleAuthor":
                return "Movie Title Author Name";
            case "titleStudio":
                return "Movie Title Studio Name";
            case "titleBy":
                return "Movie Title Author Name";
            case "series":
                return "Book Series";
            case "configured":
            case "titleYear":
            default:
                return "Movie Title 2024";
        }
    }

    function buildSearchUrl(url, mode, suffix = "") {
        if (url === "__DEFAULT_ENGINE__") {
            const selected = getSearchEngineById(state.searchEngineId);
            if (!selected) return "";
            url = selected.url;
            mode = mode === "configured" ? state.searchQueryMode : mode;
        }
        const queryText = getQueryText(mode);
        const sampleTitle = "Movie Title";
        const sampleYear = "2009";
        const sampleAuthor = "Author Name";
        const sampleStudio = "Studio Name";
        const sampleSeries = "Book Series";
        const sampleVol = "Vol. 2";
        return ensureQueryPlaceholder(url)
            .replace(/\{query\}/gi, encodeURIComponent(queryText.trim()))
            .replace(/\{title\}/gi, encodeURIComponent(sampleTitle))
            .replace(/\{year\}/gi, encodeURIComponent(sampleYear))
            .replace(/\{authors?\}/gi, encodeURIComponent(sampleAuthor))
            .replace(/\{studios?\}/gi, encodeURIComponent(sampleStudio))
            .replace(/\{by\}/gi, encodeURIComponent(sampleAuthor))
            .replace(/\{series\}/gi, encodeURIComponent(sampleSeries))
            .replace(/\{vol(?:ume)?\}/gi, encodeURIComponent(sampleVol));
    }

    function replaceUrlPlaceholders(url, queryVal, titleVal, yearVal) {
        return url
            .replace(/\{query\}/gi, queryVal)
            .replace(/\{title\}/gi, titleVal)
            .replace(/\{year\}/gi, yearVal)
            .replace(/\{authors?\}/gi, "")
            .replace(/\{studios?\}/gi, "")
            .replace(/\{by\}/gi, "")
            .replace(/\{series\}/gi, "")
            .replace(/\{vol(?:ume)?\}/gi, "");
    }

    function getOriginFromUrl(url) {
        const normalized = url === "__DEFAULT_ENGINE__"
            ? getSearchEngineById(state.searchEngineId)?.url || ""
            : ensureQueryPlaceholder(url);
        try {
            const parsed = new URL(replaceUrlPlaceholders(normalized, "test", "test", "2000"));
            return parsed.origin;
        } catch (error) {
            return "";
        }
    }

    function extractTargetDomainFromQuery(url) {
        try {
            const testUrl = replaceUrlPlaceholders(url, "test", "test", "2000");
            const parsed = new URL(testUrl);
            const queryParams = new URLSearchParams(parsed.search);
            for (const param of ['q', 'query', 'p', 's']) {
                const value = queryParams.get(param);
                if (!value) continue;
                const siteMatch = value.match(/site:([^+\s&]+)/i);
                if (siteMatch && siteMatch[1]) return siteMatch[1];
                const domainMatch = value.match(/(https?:\/\/)?(www\.)?([a-zA-Z0-9-]+\.[a-zA-Z.]{2,})/);
                if (domainMatch && domainMatch[3]) {
                    const domain = domainMatch[3].toLowerCase();
                    const searchDomains = ['google.com', 'duckduckgo.com', 'bing.com'];
                    if (!searchDomains.some(sd => domain.endsWith(sd))) return domain;
                }
            }
        } catch (e) {}
        return null;
    }

    function getFaviconUrl(url) {
        const targetDomain = extractTargetDomainFromQuery(url);
        if (targetDomain) {
            const protocol = url.startsWith('https://') ? 'https:' : 'http:';
            return `${protocol}//${targetDomain}/favicon.ico`;
        }
        const normalized = url === "__DEFAULT_ENGINE__"
            ? getSearchEngineById(state.searchEngineId)?.url || ""
            : ensureQueryPlaceholder(url);
        try {
            const parsed = new URL(replaceUrlPlaceholders(normalized, "test", "test", "2000"));
            return `${parsed.origin}/favicon.ico`;
        } catch (error) {
            return "";
        }
    }

    function extractDomainsFromUrl(url) {
        const domains = [];
        try {
            const testUrl = replaceUrlPlaceholders(url, "test", "test", "2000");
            const parsed = new URL(testUrl);
            const mainDomain = parsed.hostname.replace(/^www\./, "");
            if (mainDomain) domains.push(mainDomain);
            const queryParams = new URLSearchParams(parsed.search);
            for (const [, value] of queryParams) {
                const siteMatch = value.match(/site:([^+\s&]+)/i);
                if (siteMatch && siteMatch[1]) {
                    const d = siteMatch[1].replace(/^www\./, "").toLowerCase();
                    if (!domains.includes(d)) domains.push(d);
                }
                const urlMatches = value.matchAll(/(https?:\/\/)?(www\.)?([a-zA-Z0-9-]+\.[a-zA-Z.]{2,})/g);
                for (const match of urlMatches) {
                    const d = match[3].toLowerCase().replace(/^www\./, "");
                    if (!domains.includes(d)) domains.push(d);
                }
            }
        } catch (e) {}
        return domains;
    }

    function isValidHttpUrl(url) {
        const normalized = ensureQueryPlaceholder(url);
        if (!normalized || normalized === "__DEFAULT_ENGINE__") return false;
        try {
            const parsed = new URL(replaceUrlPlaceholders(normalized, "test", "test", "2000"));
            return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch (error) {
            return false;
        }
    }

    function normalizeQueryMode(mode, fallback = "titleYear") {
        return ["title", "titleYear", "titleAuthor", "titleStudio", "titleBy", "series", "configured"].includes(mode) ? mode : fallback;
    }

    function normalizeSearchEngine(raw, fallback = {}) {
        return {
            id: raw?.id || fallback.id || makeId("engine"),
            name: (raw?.name || fallback.name || "Search Engine").trim(),
            url: ensureQueryPlaceholder(raw?.url || fallback.url || ""),
            builtIn: Boolean(raw?.builtIn ?? fallback.builtIn),
            iconUrl: raw?.iconUrl || ""
        };
    }

    function normalizeMenuItem(raw, fallback = {}) {
        const url = raw?.usesSelectedEngine ? "__DEFAULT_ENGINE__" : raw?.url ?? fallback.url ?? "";
        const rawMalMode = raw?.malApiMode || fallback.malApiMode || "none";
        const rawImdbMode = raw?.imdbApiMode || fallback.imdbApiMode || "none";
        return {
            id: raw?.id || fallback.id || makeId("menu"),
            name: (raw?.name || fallback.name || "Quick Search Item").trim(),
            url: url === "__DEFAULT_ENGINE__" ? "__DEFAULT_ENGINE__" : ensureQueryPlaceholder(url),
            queryMode: normalizeQueryMode(raw?.queryMode, fallback.queryMode || "titleYear"),
            builtIn: Boolean(raw?.builtIn ?? fallback.builtIn),
            usesSelectedEngine: url === "__DEFAULT_ENGINE__" || Boolean(raw?.usesSelectedEngine ?? fallback.usesSelectedEngine),
            iconUrl: raw?.iconUrl || "",
            malApiMode: ["none", "split", "always"].includes(rawMalMode) ? rawMalMode : "none",
            imdbApiMode: ["none", "split", "always"].includes(rawImdbMode) ? rawImdbMode : "none"
        };
    }

    function normalizeCustomEngine(raw) {
        return {
            id: raw?.id || makeId("custom"),
            name: (raw?.name || "Custom Search").trim(),
            url: ensureQueryPlaceholder(raw?.url || ""),
            queryMode: normalizeQueryMode(raw?.queryMode, "titleYear"),
            iconUrl: raw?.iconUrl || "",
            malApiMode: ["none", "split", "always"].includes(raw?.malApiMode) ? raw.malApiMode : "none",
            imdbApiMode: ["none", "split", "always"].includes(raw?.imdbApiMode) ? raw.imdbApiMode : "none"
        };
    }

    function normalizeEngineUrls(raw) {
        const out = {};
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        Object.keys(raw).forEach((id) => {
            const value = typeof raw[id] === 'string' ? raw[id].trim() : '';
            if (id && value) out[id] = ensureQueryPlaceholder(value);
        });
        return out;
    }

    function normalizeSettings(raw) {
        const next = createDefaultState();
        const rawSearchEngines = Array.isArray(raw.searchEngines) && raw.searchEngines.length > 0
            ? raw.searchEngines
            : DEFAULT_SEARCH_ENGINES;
        next.searchEngines = rawSearchEngines.map((item, index) =>
            normalizeSearchEngine(item, DEFAULT_SEARCH_ENGINES[index] || DEFAULT_SEARCH_ENGINES[0])
        );
        if (!Array.isArray(raw.searchEngines) && raw.searchEngine === "custom" && raw.customSearchUrl) {
            const migratedId = "custom_migrated_default";
            next.searchEngines.push({
                id: migratedId, name: "Migrated Custom URL",
                url: ensureQueryPlaceholder(raw.customSearchUrl), builtIn: false
            });
            next.searchEngineId = migratedId;
        } else {
            const fallbackId = raw.searchEngineId || raw.searchEngine || DEFAULT_SETTINGS.searchEngineId;
            next.searchEngineId = next.searchEngines.some((engine) => engine.id === fallbackId)
                ? fallbackId
                : next.searchEngines[0]?.id || DEFAULT_SETTINGS.searchEngineId;
        }
        next.profiles = {};
        if (raw.profiles && typeof raw.profiles === "object") {
            Object.keys(raw.profiles).forEach((id) => {
                const rp = raw.profiles[id];
                if (!rp) return;
                next.profiles[id] = {
                    id,
                    name: rp.name || id,
                    site: normalizeProfileSite(rp.site),
                    suffix: "", 
                    searchEngineId: rp.searchEngineId && typeof rp.searchEngineId === "string" ? rp.searchEngineId : "",
                    engineUrls: normalizeEngineUrls(rp.engineUrls),
                    searchQueryMode: normalizeQueryMode(rp.searchQueryMode, DEFAULT_SETTINGS.searchQueryMode),
                    menuItems: Array.isArray(rp.menuItems)
                        ? rp.menuItems.map((item, index) => normalizeMenuItem(item, DEFAULT_MENU_ITEMS[index] || DEFAULT_MENU_ITEMS[0]))
                        : [],
                    customEngines: Array.isArray(rp.customEngines)
                        ? rp.customEngines.map(normalizeCustomEngine) : [],
                    pageData: normalizePageData(rp.pageData),
                    notes: typeof rp.notes === "string" ? rp.notes : ""
                };
            });
        }
        if (Object.keys(next.profiles).length === 0) {
            const profile = createEmptyProfile(DEFAULT_PROFILE_ID, "Default");
            const hasLegacyFields = Array.isArray(raw.menuItems) || Array.isArray(raw.customEngines) ||
                typeof raw.searchQueryMode === "string";
            if (hasLegacyFields) {
                const rawMenuItems = Array.isArray(raw.menuItems) && raw.menuItems.length > 0
                    ? raw.menuItems : DEFAULT_MENU_ITEMS;
                const rawCustomEngines = Array.isArray(raw.customEngines) ? raw.customEngines : [];
                profile.suffix = "";
                profile.searchQueryMode = normalizeQueryMode(raw.searchQueryMode, DEFAULT_SETTINGS.searchQueryMode);
                profile.menuItems = rawMenuItems.map((item, index) =>
                    normalizeMenuItem(item, DEFAULT_MENU_ITEMS[index] || DEFAULT_MENU_ITEMS[0])
                );
                profile.customEngines = rawCustomEngines.map(normalizeCustomEngine);
            }
            profile.pageData = normalizePageData(raw.pageData);
            profile.notes = typeof raw.notes === "string" ? raw.notes : "";
            next.profiles[DEFAULT_PROFILE_ID] = profile;
        }
        next.activeProfileId = next.profiles[raw.activeProfileId]
            ? raw.activeProfileId
            : Object.keys(next.profiles)[0];
        if (typeof raw.emptyProfilesByDefault === "boolean") next.emptyProfilesByDefault = raw.emptyProfilesByDefault;
        if (typeof raw.collapseDefaultEngines === "boolean") next.collapseDefaultEngines = raw.collapseDefaultEngines;
        if (typeof raw.collapseQuickSearchMenu === "boolean") next.collapseQuickSearchMenu = raw.collapseQuickSearchMenu;
        if (typeof raw.imdbEnabled === "boolean") next.imdbEnabled = raw.imdbEnabled;
        if (typeof raw.malEnabled === "boolean") next.malEnabled = raw.malEnabled;
        if (typeof raw.grEnabled === "boolean") next.grEnabled = raw.grEnabled;
        if (typeof raw.grSubtleBorder === "boolean") next.grSubtleBorder = raw.grSubtleBorder;
        if (typeof raw.contextMenuEnabled === "boolean") next.contextMenuEnabled = raw.contextMenuEnabled;
        if (raw.imdbButtonLabel === "search" || raw.imdbButtonLabel === "reresearch") next.imdbButtonLabel = raw.imdbButtonLabel;
        if (raw.malButtonLabel === "search" || raw.malButtonLabel === "reresearch") next.malButtonLabel = raw.malButtonLabel;
        if (typeof raw.malQuickLink === "boolean") next.malQuickLink = raw.malQuickLink;
        if (typeof raw.grQuickLink === "boolean") next.grQuickLink = raw.grQuickLink;
        if (typeof raw.grSeriesLink === "boolean") next.grSeriesLink = raw.grSeriesLink;
        if (raw.searchTitleMode === "original" || raw.searchTitleMode === "english") next.searchTitleMode = raw.searchTitleMode;
        if (raw.searchTitleModeGR === "edition" || raw.searchTitleModeGR === "original") next.searchTitleModeGR = raw.searchTitleModeGR;
        next.rules = normalizeRules(raw.rules);
        next.titleData = normalizeTitleData(raw.titleData);
        const active = next.profiles[next.activeProfileId];
        if (active) {
            next.suffix = "";
            if (active.searchEngineId && next.searchEngines.some(e => e.id === active.searchEngineId)) {
                next.searchEngineId = active.searchEngineId;
            }
            next.searchQueryMode = active.searchQueryMode;
            next.menuItems = active.menuItems;
            next.customEngines = active.customEngines;
        }
        return next;
    }

    function serializeSettings() {
        const profile = getActiveProfile();
        if (profile) {
            profile.suffix = "";
            profile.searchEngineId = state.searchEngineId || "";
            profile.searchQueryMode = state.searchQueryMode;
            profile.menuItems = state.menuItems;
            profile.customEngines = state.customEngines;
        }
        const serializedProfiles = {};
        Object.keys(state.profiles).forEach((id) => {
            const p = state.profiles[id];
            serializedProfiles[id] = {
                id: p.id, name: p.name, site: normalizeProfileSite(p.site),
                suffix: "", searchEngineId: p.searchEngineId || "",
                engineUrls: normalizeEngineUrls(p.engineUrls),
                searchQueryMode: p.searchQueryMode,
                menuItems: p.menuItems.map((item) => ({
                    id: item.id, name: item.name.trim(),
                    url: item.usesSelectedEngine ? "__DEFAULT_ENGINE__" : ensureQueryPlaceholder(item.url),
                    queryMode: normalizeQueryMode(item.queryMode),
                    builtIn: Boolean(item.builtIn),
                    usesSelectedEngine: Boolean(item.usesSelectedEngine),
                    iconUrl: item.iconUrl || "",
                    malApiMode: item.malApiMode || "none",
                    imdbApiMode: item.imdbApiMode || "none"
                })),
                customEngines: p.customEngines.map((item) => ({
                    id: item.id, name: item.name.trim(),
                    url: ensureQueryPlaceholder(item.url),
                    queryMode: normalizeQueryMode(item.queryMode),
                    iconUrl: item.iconUrl || "",
                    malApiMode: item.malApiMode || "none",
                    imdbApiMode: item.imdbApiMode || "none"
                })),
                pageData: serializePageData(p.pageData),
                notes: typeof p.notes === "string" ? p.notes : ""
            };
        });
        return {
            searchEngineId: state.searchEngineId,
            searchEngine: state.searchEngineId,
            searchEngines: state.searchEngines.map((item) => ({
                id: item.id, name: item.name.trim(),
                url: ensureQueryPlaceholder(item.url),
                builtIn: Boolean(item.builtIn)
            })),
            activeProfileId: state.activeProfileId,
            profiles: serializedProfiles,
            suffix: "",
            searchQueryMode: state.searchQueryMode,
            menuItems: state.menuItems.map((item) => ({
                id: item.id, name: item.name.trim(),
                url: item.usesSelectedEngine ? "__DEFAULT_ENGINE__" : ensureQueryPlaceholder(item.url),
                queryMode: normalizeQueryMode(item.queryMode),
                builtIn: Boolean(item.builtIn),
                usesSelectedEngine: Boolean(item.usesSelectedEngine),
                iconUrl: item.iconUrl || "",
                malApiMode: item.malApiMode || "none",
                imdbApiMode: item.imdbApiMode || "none"
            })),
            customEngines: state.customEngines.map((item) => ({
                id: item.id, name: item.name.trim(),
                url: ensureQueryPlaceholder(item.url),
                queryMode: normalizeQueryMode(item.queryMode),
                iconUrl: item.iconUrl || "",
                malApiMode: item.malApiMode || "none",
                imdbApiMode: item.imdbApiMode || "none"
            })),
            customSearchUrl: "",
            emptyProfilesByDefault: state.emptyProfilesByDefault,
            collapseDefaultEngines: state.collapseDefaultEngines,
            collapseQuickSearchMenu: state.collapseQuickSearchMenu,
            imdbEnabled: state.imdbEnabled,
            malEnabled: state.malEnabled,
            grEnabled: state.grEnabled,
            contextMenuEnabled: state.contextMenuEnabled,
            imdbButtonLabel: state.imdbButtonLabel,
            malButtonLabel: state.malButtonLabel,
            malQuickLink: state.malQuickLink,
            grQuickLink: state.grQuickLink,
            grSeriesLink: state.grSeriesLink,
            searchTitleMode: state.searchTitleMode,
            searchTitleModeGR: state.searchTitleModeGR,
            grSubtleBorder: state.grSubtleBorder,
            rules: (state.rules || []).map(r => ({
                id: r.id, name: r.name, site: r.site || "",
                titlePattern: r.titlePattern || "",
                url: r.url || "", iconUrl: r.iconUrl || "",
                enabled: r.enabled !== false
            })),
            titleData: serializeTitleData(state.titleData || {})
        };
    }

    function moveItem(items, index, direction) {
        const nextIndex = index + direction;
        if (nextIndex < 0 || nextIndex >= items.length) return items;
        const nextItems = [...items];
        [nextItems[index], nextItems[nextIndex]] = [nextItems[nextIndex], nextItems[index]];
        return nextItems;
    }

    let _searchEngines = DEFAULT_SEARCH_ENGINES;

    let state = null;

    function initState(s) { state = s; }

    function getSearchEngineById(id) {
        const engines = state ? state.searchEngines : _searchEngines;
        const engine = engines.find((item) => item.id === id) || engines[0];
        if (!engine) return engine;
        const profile = getActiveProfile();
        const override = profile && profile.engineUrls && typeof profile.engineUrls === 'object'
            ? profile.engineUrls[engine.id]
            : '';
        if (typeof override === 'string' && override.trim()) {
            return { ...engine, url: ensureQueryPlaceholder(override.trim()) };
        }
        return engine;
    }

    function getActiveProfile() {
        if (!state || !state.profiles) return null;
        return state.profiles[state.activeProfileId] || state.profiles[Object.keys(state.profiles)[0]] || null;
    }

    function saveCurrentProfileToState() {
        const profile = getActiveProfile();
        if (!profile) return;
        profile.suffix = "";
        profile.searchEngineId = state.searchEngineId || "";
        profile.searchQueryMode = state.searchQueryMode;
        profile.menuItems = state.menuItems;
        profile.customEngines = state.customEngines;
    }

    function loadProfileIntoState(profile) {
        if (!profile) return;
        state.suffix = "";
        if (profile.searchEngineId && Array.isArray(state.searchEngines) &&
            state.searchEngines.some(e => e.id === profile.searchEngineId)) {
            state.searchEngineId = profile.searchEngineId;
        }
        state.searchQueryMode = profile.searchQueryMode;
        state.menuItems = profile.menuItems;
        state.customEngines = profile.customEngines;
    }

    function createFallbackIcon(label) {
        const fallback = document.createElement("div");
        fallback.className = "engine-icon-fallback";
        fallback.textContent = (label || "?").trim().charAt(0) || "?";
        return fallback;
    }

    function createFaviconElement(url, label) {
        const iconUrl = getFaviconUrl(url);
        if (!iconUrl) return createFallbackIcon(label);
        const img = document.createElement("img");
        img.className = "engine-icon";
        img.src = iconUrl;
        img.alt = `${label} favicon`;
        img.referrerPolicy = "no-referrer";
        img.onerror = () => img.replaceWith(createFallbackIcon(label));
        return img;
    }

    function isProfileDuplicate(profile) {
        const normalized = {
            site: normalizeProfileSite(profile.site),
            suffix: "",
            engineUrls: normalizeEngineUrls(profile.engineUrls),
            searchQueryMode: normalizeQueryMode(profile.searchQueryMode, state.searchQueryMode),
            menuItems: Array.isArray(profile.menuItems)
                ? profile.menuItems.map(m => normalizeMenuItem(m, DEFAULT_MENU_ITEMS[0])) : null,
            customEngines: Array.isArray(profile.customEngines)
                ? profile.customEngines.map(normalizeCustomEngine) : []
        };
        const needle = JSON.stringify(normalized);
        return Object.values(state.profiles).some(p => {
            const existing = { site: normalizeProfileSite(p.site), suffix: "", engineUrls: normalizeEngineUrls(p.engineUrls), searchQueryMode: p.searchQueryMode, menuItems: p.menuItems, customEngines: p.customEngines };
            return JSON.stringify(existing) === needle;
        });
    }

    function addImportedProfile(profile) {
        if (isProfileDuplicate(profile)) return null;
        let newName = profile.name || "Imported";
        const existingNames = Object.values(state.profiles).map(p => p.name);
        if (existingNames.includes(newName)) {
            let counter = 2;
            while (existingNames.includes(newName + " (" + counter + ")")) counter++;
            newName = newName + " (" + counter + ")";
        }
        const newId = makeId("imported");
        const engineValid = profile.searchEngineId && Array.isArray(state.searchEngines) &&
            state.searchEngines.some(e => e.id === profile.searchEngineId);
        state.profiles[newId] = {
            id: newId, name: newName,
            site: normalizeProfileSite(profile.site),
            suffix: "",
            searchEngineId: engineValid ? profile.searchEngineId : "",
            engineUrls: normalizeEngineUrls(profile.engineUrls),
            searchQueryMode: normalizeQueryMode(profile.searchQueryMode, state.searchQueryMode),
            menuItems: Array.isArray(profile.menuItems)
                ? profile.menuItems.map(m => normalizeMenuItem(m, DEFAULT_MENU_ITEMS[0]))
                : state.menuItems.map(i => ({ ...i })),
            customEngines: Array.isArray(profile.customEngines)
                ? profile.customEngines.map(normalizeCustomEngine) : []
        };
        return newId;
    }

    function importData(data) {
        let firstNewId = null;
        let added = 0;
        let skipped = 0;
        if (Array.isArray(data.searchEngines)) {
            for (const engine of data.searchEngines) {
                if (!state.searchEngines.some(e => e.id === engine.id)) {
                    state.searchEngines.push(normalizeSearchEngine(engine, engine));
                }
            }
        }
        if (data.profiles && typeof data.profiles === "object") {
            for (const [, profile] of Object.entries(data.profiles)) {
                const newId = addImportedProfile(profile);
                if (newId) { added++; if (!firstNewId) firstNewId = newId; }
                else skipped++;
            }
        }
        if (data.name && !data.profiles) {
            const newId = addImportedProfile(data);
            if (newId) { added++; if (!firstNewId) firstNewId = newId; }
            else skipped++;
        }
        return { firstNewId, added, skipped };
    }

    return {
        DEFAULT_SEARCH_ENGINES, DEFAULT_MENU_ITEMS,
        DEFAULT_SETTINGS, DEFAULT_PROFILE_ID,
        normalizeProfileSite, createEmptyProfile, createDefaultState, makeId,
        ensureQueryPlaceholder, getQueryText, buildSearchUrl,
        replaceUrlPlaceholders, getOriginFromUrl, extractTargetDomainFromQuery,
        getFaviconUrl, extractDomainsFromUrl, isValidHttpUrl,
        normalizeQueryMode, normalizeSearchEngine, normalizeMenuItem, normalizeCustomEngine,
        normalizeEngineUrls, normalizeSettings, serializeSettings, moveItem,
        getSearchEngineById, getActiveProfile, saveCurrentProfileToState, loadProfileIntoState,
        createFallbackIcon, createFaviconElement,
        isProfileDuplicate, addImportedProfile, importData,
        normalizePageData, normalizeRule, normalizeRules,
        normalizeDataKey, deriveNameFromUrl,
        normalizeTitleData, serializeTitleData,
        initState, get state() { return state; }, set state(s) { state = s; }
    };
})();
