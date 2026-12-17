window.__RERESHARED__ = (function () {
    'use strict';

    const QUERY_MODES = ['title', 'titleYear', 'titleAuthor', 'titleStudio', 'titleBy', 'series', 'configured'];

    function ensureQueryPlaceholder(url) {
        const trimmed = (url || '').trim();
        if (!trimmed || trimmed === '__DEFAULT_ENGINE__') {
            return trimmed;
        }
        if (/\{(?:query|title|year|authors?|studios?|by|series|vol(?:ume)?)\}/i.test(trimmed)) return trimmed;
        return `${trimmed}{query}`;
    }

    function normalizeQueryMode(mode, fallback = 'titleYear') {
        return QUERY_MODES.includes(mode) ? mode : fallback;
    }

    function normalizeSearchEngine(raw, fallback = {}) {
        return {
            id: raw?.id || fallback.id || `engine_${Date.now()}`,
            name: raw?.name || fallback.name || 'Search Engine',
            url: ensureQueryPlaceholder(raw?.url || fallback.url || ''),
            builtIn: Boolean(raw?.builtIn ?? fallback.builtIn)
        };
    }

    function normalizeMenuItem(raw, fallback = {}) {
        const url = raw?.usesSelectedEngine ? '__DEFAULT_ENGINE__' : raw?.url ?? fallback.url ?? '';
        const rawMalMode = raw?.malApiMode || fallback.malApiMode || 'none';
        const rawImdbMode = raw?.imdbApiMode || fallback.imdbApiMode || 'none';
        return {
            id: raw?.id || fallback.id || `menu_${Date.now()}`,
            name: raw?.name || fallback.name || 'Quick Search Item',
            url: url === '__DEFAULT_ENGINE__' ? '__DEFAULT_ENGINE__' : ensureQueryPlaceholder(url),
            queryMode: normalizeQueryMode(raw?.queryMode, fallback.queryMode || 'titleYear'),
            usesSelectedEngine: url === '__DEFAULT_ENGINE__' || Boolean(raw?.usesSelectedEngine ?? fallback.usesSelectedEngine),
            iconUrl: raw?.iconUrl || '',
            malApiMode: ['none', 'split', 'always'].includes(rawMalMode) ? rawMalMode : 'none',
            imdbApiMode: ['none', 'split', 'always'].includes(rawImdbMode) ? rawImdbMode : 'none'
        };
    }

    function normalizeCustomEngine(raw) {
        return {
            id: raw?.id || `custom_${Date.now()}`,
            name: raw?.name || 'Custom Search',
            url: ensureQueryPlaceholder(raw?.url || ''),
            queryMode: normalizeQueryMode(raw?.queryMode, 'titleYear'),
            iconUrl: raw?.iconUrl || '',
            malApiMode: ['none', 'split', 'always'].includes(raw?.malApiMode) ? raw.malApiMode : 'none',
            imdbApiMode: ['none', 'split', 'always'].includes(raw?.imdbApiMode) ? raw.imdbApiMode : 'none'
        };
    }

    function getSelectedEngine(settings) {
        return settings.searchEngines.find((engine) => engine.id === settings.searchEngineId) || settings.searchEngines[0];
    }

    function buildQuery(title, year, mode, suffix = '', meta = {}) {
        const author = (meta.author || '').trim();
        const studio = (meta.studio || '').trim();
        const by = author || studio;
        const series = (meta.series || '').trim();
        const vol = (meta.vol || '').trim();
        const effectiveMode = mode === 'configured' ? 'titleYear' : mode;
        let parts;
        switch (effectiveMode) {
            case 'title':
                parts = [title];
                break;
            case 'titleAuthor':
                parts = [title, author];
                break;
            case 'titleStudio':
                parts = [title, studio];
                break;
            case 'titleBy':
                parts = [title, by];
                break;
            case 'series':
                parts = [series || title];
                break;
            case 'titleYear':
            default:
                parts = [title, year];
                break;
        }
        return [...parts].filter(Boolean).join(' ').trim();
    }

    function buildUrl(url, query, title, year, settings, mode, meta = {}) {
        let targetUrl = url;
        let effectiveMode = mode;
        if (url === '__DEFAULT_ENGINE__') {
            const selectedEngine = getSelectedEngine(settings);
            targetUrl = selectedEngine?.url || 'https://www.google.com/search?q={query}';
            effectiveMode = mode === 'configured' ? settings.searchQueryMode : mode;
        }
        const author = (meta.author || '').trim();
        const studio = (meta.studio || '').trim();
        const by = author || studio;
        const series = (meta.series || '').trim();
        const vol = (meta.vol || '').trim();
        return ensureQueryPlaceholder(targetUrl)
            .replace(/\{query\}/gi, encodeURIComponent(query))
            .replace(/\{title\}/gi, encodeURIComponent(title || ''))
            .replace(/\{year\}/gi, encodeURIComponent(year || ''))
            .replace(/\{authors?\}/gi, encodeURIComponent(author))
            .replace(/\{studios?\}/gi, encodeURIComponent(studio))
            .replace(/\{by\}/gi, encodeURIComponent(by))
            .replace(/\{series\}/gi, encodeURIComponent(series))
            .replace(/\{vol(?:ume)?\}/gi, encodeURIComponent(vol));
    }

    function extractTargetDomainFromQuery(url) {
        try {
            const testUrl = url.replace(/\{[^}]*\}/g, "test");
            const parsed = new URL(testUrl);
            const queryParams = new URLSearchParams(parsed.search);
            for (const param of ['q', 'query', 'p', 's']) {
                const value = queryParams.get(param);
                if (!value) continue;
                const siteMatch = value.match(/site:([^+\s&]+)/i);
                if (siteMatch && siteMatch[1]) {
                    return siteMatch[1];
                }
                const domainMatch = value.match(/(https?:\/\/)?(www\.)?([a-zA-Z0-9-]+\.[a-zA-Z.]{2,})/);
                if (domainMatch && domainMatch[3]) {
                    const domain = domainMatch[3].toLowerCase();
                    const searchDomains = ['google.com', 'duckduckgo.com', 'bing.com'];
                    if (!searchDomains.some(sd => domain.endsWith(sd))) {
                        return domain;
                    }
                }
            }
        } catch (e) {
        }
        return null;
    }

    function getFaviconUrl(url, settings) {
        const targetUrl = url === '__DEFAULT_ENGINE__'
            ? getSelectedEngine(settings)?.url
            : url;
        if (!targetUrl) return '';
        const targetDomain = extractTargetDomainFromQuery(targetUrl);
        if (targetDomain) {
            const protocol = targetUrl.startsWith('https://') ? 'https:' : 'http:';
            return `${protocol}//${targetDomain}/favicon.ico`;
        }
        try {
            const parsed = new URL(targetUrl.replace(/\{[^}]*\}/g, 'test'));
            return `${parsed.origin}/favicon.ico`;
        } catch (error) {
            return '';
        }
    }

    async function jikanSearchAnime(title) {
        try {
            const json = await browser.runtime.sendMessage({
                type: "apiFetch",
                url: `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=10`
            });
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

    async function _jikanSearchCached(title, cache) {
        if (cache[title]) return cache[title];
        const url = await jikanSearchAnime(title);
        cache[title] = url;
        return url;
    }

    function buildImdbSearchUrl(title, year) {
        if (year) {
            const y = parseInt(year, 10);
            if (!isNaN(y)) {
                return `https://www.imdb.com/search/title/?title=${encodeURIComponent(title)}&release_date=${y}-01-01,${y}-12-31&adult=include`;
            }
        }
        return `https://www.imdb.com/search/title/?title=${encodeURIComponent(title)}&adult=include`;
    }

    async function imdbSearchTitle(title, year) {
        const searchUrl = buildImdbSearchUrl(title, year);
        try {
            const firstLetter = encodeURIComponent(title.charAt(0).toLowerCase());
            const json = await browser.runtime.sendMessage({
                type: "apiFetch",
                url: `https://v3.sg.media-imdb.com/suggestion/${firstLetter}/${encodeURIComponent(title)}.json`
            });
            if (json && json.d && json.d.length > 0) {
                const items = json.d.filter(item => item.id);
                if (items.length === 0) return searchUrl;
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
        return searchUrl;
    }

    async function _imdbSearchCached(title, year, cache) {
        if (cache[title]) return cache[title];
        const url = await imdbSearchTitle(title, year);
        cache[title] = url;
        return url;
    }

    function isGoodreadsUrl(url) {
        try {
            const probe = String(url || '')
                .replace(/\{query\}/g, 'test')
                .replace(/\{title\}/g, 'test')
                .replace(/\{year\}/g, '2000');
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

    async function grSearchTitle(title, preferSeries) {
        try {
            const url = await browser.runtime.sendMessage({
                type: "resolveGoodreads",
                title,
                preferSeries: preferSeries === true
            });
            return url || null;
        } catch {
            return null;
        }
    }

    const _grPrefetchCache = new Map();

    function _grPrefetchKey(title, preferSeries) {
        return (preferSeries ? "s:" : "b:") + title;
    }

    function prefetchGoodreads(title, settings) {
        try {
            if (!title || !settings || settings.grQuickLink === false) return;
            const items = [...(settings.menuItems || []), ...(settings.customEngines || [])];
            if (!items.some(item => item && isGoodreadsUrl(item.url))) return;
            const preferSeries = settings.grSeriesLink !== false;
            const key = _grPrefetchKey(title, preferSeries);
            const existing = _grPrefetchCache.get(key);
            if (existing) return existing.promise;
            const promise = grSearchTitle(title, preferSeries).then(url => {
                const entry = _grPrefetchCache.get(key);
                if (entry) entry.url = url;
                return url;
            });
            _grPrefetchCache.set(key, { promise, url: undefined });
            return promise;
        } catch {}
    }

    async function _grSearchCached(title, cache, preferSeries) {
        const cacheKey = (preferSeries ? "s:" : "b:") + title;
        if (cache[cacheKey] !== undefined) return cache[cacheKey];
        const prefetched = _grPrefetchCache.get(cacheKey);
        const url = prefetched ? await prefetched.promise : await grSearchTitle(title, preferSeries);
        cache[cacheKey] = url;
        return url;
    }

    function createIconBtn(svgPath, title, url, theme) {
        if (!url) return null;
        const t = theme || {};
        const btn = document.createElement('button');
        btn.className = 'rere-icon-btn';
        btn.title = title;
        btn.style.cssText = t.iconBtnStyle || '';
        if (!t.iconBtnStyle) {
            t.iconBtnNormalBg = t.iconBtnNormalBg || 'rgba(255,255,255,0.05)';
            t.iconBtnHoverBg = t.iconBtnHoverBg || 'rgba(255,255,255,0.15)';
            t.iconBtnNormalColor = t.iconBtnNormalColor || '#999';
            t.iconBtnHoverColor = t.iconBtnHoverColor || '#fff';
            btn.style.cssText = 'width:26px;height:26px;border-radius:50%;border:1px solid rgba(255,255,255,0.15);background:' + t.iconBtnNormalBg + ';cursor:pointer;color:' + t.iconBtnNormalColor + ';display:flex;align-items:center;justify-content:center;padding:0;transition:all 0.15s;';
        }
        btn.onmouseenter = () => { btn.style.background = t.iconBtnHoverBg; btn.style.color = t.iconBtnHoverColor; };
        btn.onmouseleave = () => { btn.style.background = t.iconBtnNormalBg; btn.style.color = t.iconBtnNormalColor; };
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '13');
        svg.setAttribute('height', '13');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'currentColor');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', svgPath);
        svg.appendChild(path);
        btn.appendChild(svg);
        return btn;
    }

    function createMenuLink(item, closeMenuFn, theme) {
        const t = theme || {};
        const container = document.createElement('div');
        container.className = 'rere-menu-item';
        container.style.cssText = 'display:flex;align-items:center;padding:0 24px;transition:background 0.2s;';
        container.onmouseenter = () => { container.style.background = t.menuHoverBg || '#333'; };
        container.onmouseleave = () => { container.style.background = 'transparent'; };

        const link = document.createElement('a');
        link.href = '#';
        link.style.cssText = 'display:flex;align-items:center;gap:12px;padding:14px 0;color:' + (t.linkColor || '#fff') + ';text-decoration:none;cursor:pointer;font-size:14px;font-family:' + (t.fontFamily || '-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,sans-serif') + ';flex:1;min-width:0;';
        if (item.iconUrl) {
            const icon = document.createElement('img');
            icon.src = item.iconUrl;
            icon.alt = '';
            icon.referrerPolicy = 'no-referrer';
            icon.className = 'rere-menu-icon';
            icon.style.cssText = 'width:18px;height:18px;border-radius:4px;flex-shrink:0;background:' + (t.iconBg || 'rgba(255,255,255,0.08)') + ';';
            icon.onerror = () => { icon.style.display = 'none'; };
            link.appendChild(icon);
        }
        const text = document.createElement('span');
        text.textContent = item.text;
        link.appendChild(text);
        if (item.isResolving) {
            const waiting = document.createElement('span');
            waiting.textContent = '…';
            waiting.style.cssText = 'margin-left:6px;opacity:0.6;';
            link.appendChild(waiting);
            link.style.cursor = 'default';
            link.title = 'Resolving link…';
            link.onclick = (e) => { e.preventDefault(); e.stopPropagation(); };
            container.appendChild(link);
            return container;
        }
        link.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            closeMenuFn();
            window.open(item.url, '_blank');
        };

        const btnGroup = document.createElement('div');
        btnGroup.className = 'rere-menu-actions';
        btnGroup.style.cssText = 'display:flex;gap:4px;flex-shrink:0;margin-left:auto;padding-left:12px;';

        const iconBtns = [];
        const seenIconUrls = new Set();
        if (item.malApiUrl) {
            iconBtns.push({ svgPath: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z', title: 'Open on MyAnimeList (API)', url: item.malApiUrl });
        }
        if (item.imdbApiUrl) {
            iconBtns.push({ svgPath: 'M18 4v1h-2V4H8v1H6V4H4v16h2v-1h2v1h8v-1h2v1h2V4h-2zM8 15H6v-2h2v2zm0-4H6V9h2v2zm10 4h-2v-2h2v2zm0-4h-2V9h2v2z', title: 'Open on IMDb (API)', url: item.imdbApiUrl });
        }
        iconBtns.push({ svgPath: 'M5 4h14v3h-5.5v13h-3V7H5V4z', title: 'Search by title only', url: item.urlTitle });
        iconBtns.push({ svgPath: 'M19 3h-1V1h-2v2H8V1H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z', title: 'Search by title and year', url: item.urlTitleYear });
        if (item.urlTitleAuthor && item.urlTitleAuthor !== item.urlTitle) {
            iconBtns.push({ svgPath: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z', title: 'Search by title and author', url: item.urlTitleAuthor });
        }
        if (item.urlTitleStudio && item.urlTitleStudio !== item.urlTitle) {
            iconBtns.push({ svgPath: 'M12 7V3H2v18h20V7H12zM6 19H4v-2h2v2zm0-4H4v-2h2v2zm0-4H4V9h2v2zm0-4H4V5h2v2zm4 12H8v-2h2v2zm0-4H8v-2h2v2zm0-4H8V9h2v2zm0-4H8V5h2v2zm10 12h-8v-2h2v-2h-2v-2h2v-2h-2V9h8v10zm-2-8h-2v2h2v-2zm0 4h-2v2h2v-2z', title: 'Search by title and studio', url: item.urlTitleStudio });
        }
        if (item.urlSeries && item.urlSeries !== item.urlTitle) {
            iconBtns.push({ svgPath: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z', title: 'Search by series only', url: item.urlSeries });
        }


        for (const ib of iconBtns) {
            if (!ib.url) continue;
            if (seenIconUrls.has(ib.url)) continue;
            seenIconUrls.add(ib.url);
            const btn = createIconBtn(ib.svgPath, ib.title, ib.url, t);
            if (btn) {
                btn.onclick = (e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    closeMenuFn();
                    window.open(ib.url, '_blank');
                };
                btnGroup.appendChild(btn);
            }
        }

        container.appendChild(link);
        container.appendChild(btnGroup);
        return container;
    }

    function getMenuItems(title, year, overrideProfileId, settings, apiConfig, meta = {}) {
        const apiField = apiConfig?.apiField || 'malApiMode';
        const apiSearchFn = apiConfig?.searchFn || _jikanSearchCached;
        const malQuickLink = apiConfig?.malQuickLink !== false;
        const isApiUrl = apiConfig?.isApiUrl || ((url) => (url || '').toLowerCase().includes('myanimelist.net'));
        const metaInfo = {
            author: (meta.author || '').trim(),
            studio: (meta.studio || '').trim(),
            series: (meta.series || '').trim(),
            vol: (meta.vol || '').trim()
        };

        const items = [];
        const apiTasks = [];
        const apiCache = {};
        const grCache = {};
        let hasApiItem = false;

        function processItem(rawItem) {
            const mode = rawItem.queryMode === 'configured' ? settings.searchQueryMode : rawItem.queryMode;
            const query = buildQuery(title, year, mode, '', metaInfo);
            const titleQuery = buildQuery(title, year, 'title', '', metaInfo);
            const titleYearQuery = buildQuery(title, year, 'titleYear', '', metaInfo);
            const titleAuthorQuery = buildQuery(title, year, 'titleAuthor', '', metaInfo);
            const titleStudioQuery = buildQuery(title, year, 'titleStudio', '', metaInfo);
            const seriesQuery = buildQuery(title, year, 'series', '', metaInfo);
            const resolvedUrl = buildUrl(rawItem.url, query, title, year, settings, rawItem.queryMode, metaInfo);
            const resolvedUrlTitle = buildUrl(rawItem.url, titleQuery, title, year, settings, rawItem.queryMode, metaInfo);
            const resolvedUrlYear = buildUrl(rawItem.url, titleYearQuery, title, year, settings, rawItem.queryMode, metaInfo);

            const normalItem = {
                text: rawItem.name,
                url: resolvedUrl,
                urlTitle: resolvedUrlTitle,
                urlTitleYear: resolvedUrlYear,
                urlTitleAuthor: metaInfo.author
                    ? buildUrl(rawItem.url, titleAuthorQuery, title, year, settings, rawItem.queryMode, metaInfo) : '',
                urlTitleStudio: metaInfo.studio
                    ? buildUrl(rawItem.url, titleStudioQuery, title, year, settings, rawItem.queryMode, metaInfo) : '',
                urlSeries: metaInfo.series
                    ? buildUrl(rawItem.url, seriesQuery, title, year, settings, rawItem.queryMode, metaInfo) : '',
                iconUrl: rawItem.iconUrl || getFaviconUrl(rawItem.url, settings)
            };
            items.push(normalItem);

            const shouldUseApi = isApiUrl(rawItem.url) && ['split', 'always'].includes(rawItem[apiField]);
            if (shouldUseApi) {
                const apiMode = rawItem[apiField];
                if (apiMode === 'always') normalItem.isResolving = true;
                apiTasks.push(apiSearchFn(title, year, apiCache).then(url => {
                    if (url) {
                        hasApiItem = true;
                        if (apiMode === 'always') normalItem.url = url;
                        else if (apiField === 'malApiMode') normalItem.malApiUrl = url;
                        else normalItem.imdbApiUrl = url;
                    }
                }));
            }

            const shouldResolveGoodreads = settings.grQuickLink !== false &&
                isGoodreadsUrl(normalItem.url) &&
                !isGoodreadsBookUrl(normalItem.url) &&
                !isGoodreadsSeriesUrl(normalItem.url);
            if (shouldResolveGoodreads) {
                const prefetched = _grPrefetchCache.get(_grPrefetchKey(title, settings.grSeriesLink !== false));
                if (prefetched && prefetched.url) {
                    normalItem.url = prefetched.url;
                } else {
                    normalItem.isResolving = true;
                    apiTasks.push(_grSearchCached(title, grCache, settings.grSeriesLink !== false).then(url => {
                        if (url) normalItem.url = url;
                    }));
                }
            }
        }

        for (const rawItem of settings.menuItems) processItem(rawItem);
        if (settings.customEngines.length > 0 && items.length > 0) items.push({ isDivider: true });
        for (const rawItem of settings.customEngines) processItem(rawItem);

        if (malQuickLink && apiField === 'malApiMode') {
            apiTasks.push(_jikanSearchCached(title, apiCache).then(url => {
                if (url && !hasApiItem) {
                    items.unshift({
                        text: 'Open on MyAnimeList',
                        url: url,
                        urlTitle: url,
                        urlTitleYear: url,
                        iconUrl: 'https://myanimelist.net/favicon.ico'
                    });
                }
            }));
        }

        return {
            items,
            resolve: () => Promise.allSettled(apiTasks).then(() => {
                items.forEach((item) => { item.isResolving = false; });
                return items;
            })
        };
    }

    function normalizeSettingsCommon(data, getRequestedProfileId, defaults, extraFields) {
        const DEFAULT_SEARCH_ENGINES = defaults?.searchEngines || [
            { id: 'google', name: 'Google', url: 'https://www.google.com/search?q={query}', builtIn: true },
            { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q={query}', builtIn: true },
            { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q={query}', builtIn: true }
        ];
        const DEFAULT_MENU_ITEMS = defaults?.menuItems || [];

        const searchEngines = Array.isArray(data.searchEngines) && data.searchEngines.length > 0
            ? data.searchEngines.map((item, index) => normalizeSearchEngine(item, DEFAULT_SEARCH_ENGINES[index] || DEFAULT_SEARCH_ENGINES[0]))
            : DEFAULT_SEARCH_ENGINES.map((item) => normalizeSearchEngine(item, item));

        let searchEngineId = data.searchEngineId || data.searchEngine || searchEngines[0]?.id || 'google';
        if (!searchEngines.some((engine) => engine.id === searchEngineId)) {
            searchEngineId = searchEngines[0]?.id || 'google';
        }

        let suffix = '';
        let searchQueryMode = normalizeQueryMode(data.searchQueryMode, 'titleYear');
        let menuItems = Array.isArray(data.menuItems) && data.menuItems.length > 0
            ? data.menuItems.map((item, index) => normalizeMenuItem(item, DEFAULT_MENU_ITEMS[index] || DEFAULT_MENU_ITEMS[0]))
            : DEFAULT_MENU_ITEMS.map((item) => normalizeMenuItem(item, item));
        let customEngines = Array.isArray(data.customEngines)
            ? data.customEngines.map(normalizeCustomEngine)
            : [];

        if (data.profiles) {
            const requestedId = getRequestedProfileId();
            const matchedId = typeof findProfileIdForPage === 'function'
                ? findProfileIdForPage(data.profiles, typeof window !== 'undefined' ? window.location : null)
                : null;
            const profile = data.profiles[requestedId] ||
                (matchedId ? data.profiles[matchedId] : null) ||
                data.profiles[data.activeProfileId] ||
                data.profiles[Object.keys(data.profiles)[0]];
            if (profile) {
                suffix = '';
                if (profile.searchEngineId && searchEngines.some((engine) => engine.id === profile.searchEngineId)) {
                    searchEngineId = profile.searchEngineId;
                }
                searchQueryMode = normalizeQueryMode(profile.searchQueryMode, searchQueryMode);
                menuItems = Array.isArray(profile.menuItems)
                    ? profile.menuItems.map((item, index) => normalizeMenuItem(item, DEFAULT_MENU_ITEMS[index] || DEFAULT_MENU_ITEMS[0]))
                    : menuItems;
                customEngines = Array.isArray(profile.customEngines)
                    ? profile.customEngines.map(normalizeCustomEngine)
                    : customEngines;
                if (profile.engineUrls && typeof profile.engineUrls === 'object' && !Array.isArray(profile.engineUrls)) {
                    searchEngines.forEach((engine) => {
                        const override = profile.engineUrls[engine.id];
                        if (typeof override === 'string' && override.trim()) {
                            engine.url = ensureQueryPlaceholder(override.trim());
                        }
                    });
                }
            }
        }

        const result = {
            suffix: '',
            searchEngineId,
            searchQueryMode,
            searchEngines,
            menuItems,
            customEngines
        };

        if (extraFields) {
            Object.assign(result, extraFields(data));
        }

        return result;
    }

    function populateProfileSelect(profileSelect, profiles, currentProfileId, storageGetFn, renderMenuItemsFn) {
        storageGetFn(null).then((data) => {
            const allProfiles = profiles || data.profiles || {};
            let selectedId = currentProfileId;
            if (!selectedId || !allProfiles[selectedId]) {
                selectedId = (typeof findProfileIdForPage === 'function'
                    ? findProfileIdForPage(allProfiles, typeof window !== 'undefined' ? window.location : null)
                    : null) || data.activeProfileId || Object.keys(allProfiles)[0];
            }
            const allIds = Object.keys(allProfiles);
            if (allIds.length > 0) {
                allIds.forEach((id) => {
                    const option = document.createElement('option');
                    option.value = id;
                    option.textContent = allProfiles[id]?.name || id;
                    if (id === selectedId) option.selected = true;
                    profileSelect.appendChild(option);
                });
            } else {
                const option = document.createElement('option');
                option.value = selectedId || '';
                option.textContent = selectedId || '';
                option.selected = true;
                profileSelect.appendChild(option);
            }
            if (renderMenuItemsFn) renderMenuItemsFn(profileSelect.value);
        });
    }

    function createModalStructure(title, year, posterUrl, theme) {
        const t = theme || {};
        const overlay = document.createElement('div');
        overlay.className = 'rere-modal-overlay';
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:' + (t.overlayBg || 'rgba(0,0,0,0.85)') + ';z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;font-family:' + (t.fontFamily || '-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,sans-serif') + ';';

        const modal = document.createElement('div');
        modal.className = 'rere-modal';
        modal.style.cssText = 'background:' + (t.bgColor || '#1a1a1a') + ';border-radius:8px;max-width:640px;width:100%;max-height:90vh;position:relative;box-shadow:0 8px 32px rgba(0,0,0,0.6);border:1px solid ' + (t.borderColor || '#333') + ';display:flex;overflow:hidden;';

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '\u2715';
        closeBtn.className = 'rere-modal-close';
        closeBtn.style.cssText = 'position:absolute;top:12px;right:12px;background:' + (t.closeBg || 'rgba(255,255,255,0.1)') + ';border:none;border-radius:50%;width:32px;height:32px;cursor:pointer;color:' + (t.closeColor || '#fff') + ';font-size:18px;line-height:1;z-index:10;display:flex;align-items:center;justify-content:center;transition:background 0.2s;';
        const closeHoverBg = t.closeHoverBg || 'rgba(255,255,255,0.2)';
        closeBtn.onmouseenter = () => { closeBtn.style.background = closeHoverBg; };
        closeBtn.onmouseleave = () => { closeBtn.style.background = t.closeBg || 'rgba(255,255,255,0.1)'; };

        const leftPanel = document.createElement('div');
        leftPanel.className = 'rere-modal-left';
        leftPanel.style.cssText = 'width:220px;flex-shrink:0;display:flex;flex-direction:column;align-items:center;padding:20px 0 20px 20px;';

        const coverContainer = document.createElement('div');
        coverContainer.className = 'rere-cover';
        coverContainer.style.cssText = 'width:200px;position:relative;border-radius:6px;overflow:hidden;cursor:pointer;transform-style:preserve-3d;transition:transform 0.1s ease-out;';
        coverContainer.style.perspective = '600px';

        const coverImg = document.createElement('img');
        coverImg.className = 'rere-cover-img';
        if (posterUrl) {
            coverImg.src = posterUrl;
        } else {
            coverImg.style.display = 'none';
        }
        coverImg.alt = title;
        coverImg.style.cssText = 'display:block;width:100%;height:auto;border-radius:6px;background:' + (t.coverBg || '#2a2a2a') + ';';
        coverImg.onerror = () => { coverImg.style.display = 'none'; };
        coverContainer.appendChild(coverImg);

        const glare = document.createElement('div');
        glare.className = 'rere-cover-glare';
        glare.style.cssText = 'position:absolute;top:0;left:0;right:0;bottom:0;border-radius:6px;pointer-events:none;transition:background 0.1s ease-out;';
        coverContainer.appendChild(glare);

        const shine = document.createElement('div');
        shine.className = 'rere-cover-shine';
        shine.style.cssText = 'position:absolute;top:0;left:0;right:0;bottom:0;border-radius:6px;pointer-events:none;background:linear-gradient(135deg, rgba(255,255,255,0.08) 0%, transparent 50%, rgba(0,0,0,0.04) 100%);';
        coverContainer.appendChild(shine);

        coverContainer.addEventListener('mouseenter', () => {
            coverContainer.style.transform = 'perspective(600px) translateY(-2px) scale3d(1.03,1.03,1.03)';
            coverContainer.style.transition = 'transform 0.2s ease-out';
        });
        coverContainer.addEventListener('mousemove', (e) => {
            const rect = coverContainer.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width;
            const y = (e.clientY - rect.top) / rect.height;
            const rotX = (y - 0.5) * -20;
            const rotY = (x - 0.5) * 20;
            coverContainer.style.transform = 'perspective(600px) rotateX(' + rotX + 'deg) rotateY(' + rotY + 'deg) scale3d(1.03,1.03,1.03)';
            const glareX = x * 100;
            const glareY = y * 100;
            glare.style.background = 'radial-gradient(circle at ' + glareX + '% ' + glareY + '%, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.05) 30%, transparent 60%)';
        });

        coverContainer.addEventListener('mouseleave', () => {
            coverContainer.style.transform = 'perspective(600px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)';
            glare.style.background = 'transparent';
        });

        leftPanel.appendChild(coverContainer);

        const profileSelect = document.createElement('select');
        profileSelect.className = 'rere-profile-select';
        profileSelect.style.cssText = 'margin-top:14px;width:200px;font-size:12px;padding:2px 6px;border-radius:3px;border:1px solid ' + (t.borderColor || '#333') + ';background:' + (t.bgColor || '#1a1a1a') + ';color:' + (t.textColor || '#fff') + ';cursor:pointer;outline:none;';
        leftPanel.appendChild(profileSelect);

        const rightPanel = document.createElement('div');
        rightPanel.className = 'rere-modal-right';
        rightPanel.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;overflow-y:auto;';

        const header = document.createElement('div');
        header.className = 'rere-modal-header';
        header.style.cssText = 'padding:20px 48px 14px 24px;border-bottom:1px solid ' + (t.borderColor || '#333') + ';';

        return { overlay, modal, closeBtn, leftPanel, coverContainer, coverImg, glare, shine, profileSelect, rightPanel, header };
    }

    function normalizeTitleKey(title) {
        return (title || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 200);
    }

    function deriveNameFromUrl(url) {
        try {
            const probe = String(url || '').replace(/\{[^}]*\}/g, 'test');
            if (!probe || probe === '__DEFAULT_ENGINE__') return '';
            const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(probe) ? probe : 'https://' + probe);
            return parsed.hostname.replace(/^www\./, '').toLowerCase();
        } catch (e) {
            return '';
        }
    }

    function normalizePageKeyLocal(value) {
        const raw = String(value || '').trim();
        if (!raw) return '';
        if (typeof normalizePageKey === 'function') return normalizePageKey(raw);
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
            try {
                const u = new URL(raw);
                if (u.hostname && u.hostname.includes('.')) {
                    return (u.hostname.replace(/^www\./, '') + u.pathname).toLowerCase().replace(/\/+$/, '');
                }
            } catch (e) {}
        }
        return normalizeTitleKey(raw);
    }

    function getPageDataKey(location, title) {
        const loc = location || (typeof window !== "undefined" ? window.location : null);
        if (loc) {
            const raw = String(loc.hostname || "") + String(loc.pathname || "");
            const key = normalizePageKeyLocal(raw);
            if (key) return key;
        }
        const tk = normalizeTitleKey(title);
        return tk ? "title:" + tk : "";
    }

    function normalizePageEntryLite(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { engines: [], sources: [], wiki: [], notes: "" };
        const engines = Array.isArray(raw.engines) ? raw.engines.filter(e => e && typeof e === "object").map(e => {
            const url = ensureQueryPlaceholder(e.url || "");
            return {
                id: e.id || `pengine_${Date.now()}`,
                name: (e.name || deriveNameFromUrl(url) || "Search Engine").trim(),
                url,
                queryMode: normalizeQueryMode(e.queryMode || "titleYear"),
                iconUrl: e.iconUrl || "",
                usesSelectedEngine: url === "__DEFAULT_ENGINE__" || Boolean(e.usesSelectedEngine),
                malApiMode: ['none', 'split', 'always'].includes(e.malApiMode) ? e.malApiMode : 'none',
                imdbApiMode: ['none', 'split', 'always'].includes(e.imdbApiMode) ? e.imdbApiMode : 'none'
            };
        }).filter(e => e.url) : [];
        const srcRaw = Array.isArray(raw.sources) ? raw.sources : [];
        const wikiRaw = Array.isArray(raw.wiki) ? raw.wiki : [];
        // Merge legacy wiki items into sources for display simplicity.
        const sources = [...srcRaw, ...wikiRaw].filter(s => s && typeof s === "object").map(s => {
            const url = (s.url || "").trim();
            return {
                id: s.id || `source_${Date.now()}`,
                name: (s.name || s.title || deriveNameFromUrl(url) || "Source").trim(),
                url,
                iconUrl: s.iconUrl || ""
            };
        }).filter(s => s.url);
        return {
            engines,
            sources,
            wiki: [],
            notes: typeof raw.notes === 'string' ? raw.notes : '',
            cover: typeof raw.cover === 'string' ? raw.cover.trim() : ''
        };
    }

    function getProfileForData(data, profileId, location) {
        const profiles = data && data.profiles && typeof data.profiles === "object" ? data.profiles : {};
        if (profileId && profiles[profileId]) return profiles[profileId];
        const matchedId = typeof findProfileIdForPage === "function"
            ? findProfileIdForPage(profiles, location || (typeof window !== "undefined" ? window.location : null))
            : null;
        if (matchedId && profiles[matchedId]) return profiles[matchedId];
        return profiles[data && data.activeProfileId] || profiles[Object.keys(profiles)[0]] || null;
    }

    function getTitleData(data, title, location) {
        const loc = location || (typeof window !== "undefined" ? window.location : null);
        const all = data && data.titleData && typeof data.titleData === "object" ? data.titleData : {};
        const pageKey = getPageDataKey(loc, "");
        const titleKey = normalizeTitleKey(title);
        const candidates = [pageKey, titleKey, titleKey ? "title:" + titleKey : ""].filter(Boolean);
        let key = candidates.find(k => all[k]) || pageKey || titleKey;
        const raw = all[key] || {};
        const entry = normalizePageEntryLite(raw);
        const notes = typeof raw.notes === "string" ? raw.notes : "";
        return { key, pageKey, titleKey, entry, notes, all };
    }

    function resolvePageLink(item, settings, title, year, meta) {
        const query = buildQuery(title, year, item.queryMode || "title", "", meta || {});
        return buildUrl(item.url, query, title, year, settings || {}, item.queryMode || "title", meta || {});
    }

    function resolveSourceLink(url, title, year, meta) {
        const m = meta || {};
        const author = (m.author || '').trim();
        const studio = (m.studio || '').trim();
        const by = author || studio;
        const series = (m.series || '').trim();
        const vol = (m.vol || '').trim();
        const target = String(url || '').trim();
        if (!target) return '';
        if (!/\{(?:query|title|year|authors?|studios?|by|series|vol(?:ume)?)\}/i.test(target)) return target;
        const query = buildQuery(title, year, 'title', '', m);
        return target
            .replace(/\{query\}/gi, encodeURIComponent(query))
            .replace(/\{title\}/gi, encodeURIComponent(title || ''))
            .replace(/\{year\}/gi, encodeURIComponent(year || ''))
            .replace(/\{authors?\}/gi, encodeURIComponent(author))
            .replace(/\{studios?\}/gi, encodeURIComponent(studio))
            .replace(/\{by\}/gi, encodeURIComponent(by))
            .replace(/\{series\}/gi, encodeURIComponent(series))
            .replace(/\{vol(?:ume)?\}/gi, encodeURIComponent(vol));
    }

    function normalizeCompareUrl(url) {
        return String(url || "")
            .replace(/\{[^}]*\}/gi, "{x}")
            .replace(/^https?:\/\//i, "")
            .replace(/^www\./i, "")
            .replace(/\/+$/, "")
            .toLowerCase();
    }

    function getEngineSuggestions(entry, settings) {
        const suggestions = [];
        const known = [
            ...(settings.searchEngines || []).map(e => ({ name: e.name, url: e.url, target: "searchEngines" })),
            ...(settings.menuItems || []).map(e => ({ name: e.name, url: e.url, target: "menuItems" })),
            ...(settings.customEngines || []).map(e => ({ name: e.name, url: e.url, target: "customEngines" }))
        ];
        for (const pageEngine of entry.engines || []) {
            const pageUrl = normalizeCompareUrl(pageEngine.url);
            for (const knownItem of known) {
                if (!knownItem.url || !pageUrl) continue;
                if (normalizeCompareUrl(knownItem.url) !== pageUrl) continue;
                if (!suggestions.some(s => s.url === pageEngine.url && s.target === knownItem.target)) {
                    suggestions.push({
                        name: pageEngine.name,
                        url: pageEngine.url,
                        iconUrl: pageEngine.iconUrl || "",
                        target: knownItem.target,
                        matchesName: knownItem.name === pageEngine.name,
                        knownName: knownItem.name
                    });
                }
            }
        }
        return suggestions;
    }

    function ruleMatches(rule, location, title) {
        if (rule.enabled === false) return false;
        const site = typeof normalizeSitePattern === "function" ? normalizeSitePattern(rule.site || "") : String(rule.site || "").toLowerCase();
        const key = getPageDataKey(location);
        if (site && !(key === site || key.startsWith(site + "/") || (typeof matchesSitePattern === "function" && matchesSitePattern(site, key)))) return false;
        const pattern = String(rule.titlePattern || "").trim();
        if (!pattern) return true;
        try {
            if (new RegExp(pattern, "i").test(title || "")) return true;
        } catch (e) {}
        return String(title || "").toLowerCase().includes(pattern.toLowerCase());
    }

    function getRuleItems(data, profileId, location, title, year, settings, meta) {
        const rules = data && Array.isArray(data.rules) ? data.rules : [];
        return rules.filter(r => ruleMatches(r, location, title)).map(rule => ({
            id: rule.id,
            text: rule.name,
            url: resolvePageLink(rule, settings, title, year, meta),
            iconUrl: rule.iconUrl || "",
            isRule: true
        }));
    }

    async function addRuleButtons(options) {
        const container = options.container;
        if (!container) return [];
        const location = options.location || (typeof window !== "undefined" ? window.location : null);
        const data = options.data || await storageGet(null);
        const profileId = options.profileId || (typeof findProfileIdForPage === "function" ? findProfileIdForPage(data.profiles || {}, location) : null);
        const settings = options.settings || normalizeSettingsCommon(data, () => profileId || "", {});
        const items = getRuleItems(data, profileId, location, options.title || "", options.year || "", settings, options.meta || {});
        const theme = options.theme || {};
        const added = [];
        for (const item of items) {
            const elId = `rere-rule-${item.id}`;
            if (document.getElementById(elId)) continue;
            const link = document.createElement("a");
            link.id = elId;
            link.href = item.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.title = `reré rule: ${item.text}`;
            link.textContent = item.text;
            link.style.cssText = options.style || (
                "display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:8px 14px;margin:0 0 8px 0;" +
                "font-size:12px;font-weight:600;text-decoration:none;cursor:pointer;box-sizing:border-box;" +
                "border:1px solid " + (theme.borderColor || "#888") + ";border-radius:999px;" +
                "background:" + (theme.ruleBg || theme.bgColor || "#fff") + ";color:" + (theme.ruleColor || theme.textColor || "#333") + ";"
            );
            if (item.iconUrl) {
                const img = document.createElement("img");
                img.src = item.iconUrl;
                img.alt = "";
                img.referrerPolicy = "no-referrer";
                img.style.cssText = "width:16px;height:16px;object-fit:contain;";
                link.prepend(img);
            }
            container.insertBefore(link, options.insertBefore || null);
            added.push(link);
        }
        return added;
    }

    function createDataSection(titleText, theme, emptyText) {
        const section = document.createElement("div");
        section.style.cssText = "margin-bottom:18px;";
        const heading = document.createElement("div");
        heading.textContent = titleText;
        heading.style.cssText = "font-size:11px;color:" + (theme.mutedColor || "#999") + ";margin-bottom:6px;";
        section.appendChild(heading);
        const body = document.createElement("div");
        body.style.cssText = "display:flex;flex-direction:column;gap:4px;";
        if (emptyText) {
            const empty = document.createElement("div");
            empty.textContent = emptyText;
            empty.style.cssText = "font-size:12px;color:" + (theme.mutedColor || "#999") + ";";
            body.appendChild(empty);
        }
        section.appendChild(body);
        return { section, body };
    }

    function createDataLink(item, theme, closeMenuFn) {
        const row = document.createElement("a");
        row.href = item.url;
        row.target = "_blank";
        row.rel = "noopener noreferrer";
        row.style.cssText = "display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:5px;text-decoration:none;color:" + (theme.linkColor || theme.textColor || "#fff") + ";background:" + (theme.iconBtnNormalBg || "rgba(255,255,255,0.04)") + ";font-size:13px;";
        row.onmouseenter = () => { row.style.background = theme.menuHoverBg || theme.iconBtnHoverBg || "rgba(255,255,255,0.12)"; };
        row.onmouseleave = () => { row.style.background = theme.iconBtnNormalBg || "rgba(255,255,255,0.04)"; };
        row.onclick = () => { if (closeMenuFn) closeMenuFn(); };
        const iconUrl = item.iconUrl || getFaviconUrl(item.url, {});
        if (iconUrl) {
            const img = document.createElement("img");
            img.src = iconUrl;
            img.alt = "";
            img.referrerPolicy = "no-referrer";
            img.style.cssText = "width:16px;height:16px;object-fit:contain;flex-shrink:0;";
            img.onerror = () => { img.style.display = "none"; };
            row.appendChild(img);
        }
        const text = document.createElement("span");
        text.textContent = item.text;
        text.style.cssText = "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
        row.appendChild(text);
        if (item.subtitle) {
            const sub = document.createElement("span");
            sub.textContent = item.subtitle;
            sub.style.cssText = "font-size:10px;color:" + (theme.mutedColor || "#999") + ";flex-shrink:0;";
            row.appendChild(sub);
        }
        return row;
    }

    function hasTitleData(data, title, location) {
        const page = getTitleData(data || {}, title || "", location);
        return !!(page.key && ((page.entry.engines && page.entry.engines.length) || (page.entry.sources && page.entry.sources.length) || (page.notes && page.notes.trim())));
    }

    async function renderDataPanel(container, options) {
        if (!container) return { hasData: false };
        const theme = options.theme || {};
        const location = options.location || (typeof window !== "undefined" ? window.location : null);
        const title = options.title || "";
        const year = options.year || "";
        const meta = options.meta || {};
        const data = options.data || await storageGet(null);
        const profileId = options.profileId || (typeof findProfileIdForPage === "function" ? findProfileIdForPage(data.profiles || {}, location) : null);
        const settings = normalizeSettingsCommon(data, () => profileId || "", {}, (d) => ({
            malQuickLink: d.malQuickLink,
            grQuickLink: d.grQuickLink,
            grSeriesLink: d.grSeriesLink
        }));
        const page = getTitleData(data, title, location);
        const hasData = !!(page.key && ((page.entry.engines && page.entry.engines.length) || (page.entry.sources && page.entry.sources.length) || (page.notes && page.notes.trim())));
        container.innerHTML = "";
        container.style.padding = "12px 24px 24px";
        if (!hasData) {
            const empty = document.createElement("div");
            empty.style.cssText = "font-size:12px;color:" + (theme.mutedColor || "#999") + ";";
            empty.textContent = "no saved data for this page.";
            container.appendChild(empty);
            return { hasData: false, key: page.key };
        }
        const suggestions = getEngineSuggestions(page.entry, settings);

        if (page.entry.engines.length) {
            const enginesSection = createDataSection("search links", theme, "");
            const closeFn = options.closeMenuFn || (() => {});
            const host = String((location && location.hostname) || "").toLowerCase();
            const isMalPage = host.includes("myanimelist.net");
            const apiConfig = isMalPage
                ? {
                    apiField: "imdbApiMode",
                    searchFn: _imdbSearchCached,
                    malQuickLink: false,
                    isApiUrl: (url) => (url || "").toLowerCase().includes("imdb.com")
                }
                : {
                    apiField: "malApiMode",
                    searchFn: _jikanSearchCached,
                    malQuickLink: false,
                    isApiUrl: (url) => (url || "").toLowerCase().includes("myanimelist.net")
                };
            const pageSettings = { ...settings, menuItems: page.entry.engines, customEngines: [] };
            const pageMenu = getMenuItems(title, year, profileId || "", pageSettings, apiConfig, meta);
            const renderSearchItems = (items) => {
                enginesSection.body.innerHTML = "";
                items.forEach((item) => {
                    if (!item || item.isDivider) return;
                    enginesSection.body.appendChild(createMenuLink(item, closeFn, theme));
                });
            };
            renderSearchItems(pageMenu.items);
            pageMenu.resolve().then((updated) => renderSearchItems(updated)).catch(() => {});
            container.appendChild(enginesSection.section);
        }

        if (page.entry.sources.length) {
            const sourcesSection = createDataSection("sources", theme, "");
            for (const source of page.entry.sources) {
                const url = resolveSourceLink(source.url, title, year, meta);
                sourcesSection.body.appendChild(createDataLink({ text: source.name, url, iconUrl: source.iconUrl }, theme, options.closeMenuFn));
            }
            container.appendChild(sourcesSection.section);
        }

        if (suggestions.length) {
            const s = createDataSection("suggestions", theme, "");
            for (const suggestion of suggestions) {
                const row = document.createElement("div");
                row.style.cssText = "display:flex;align-items:center;gap:8px;padding:6px 0;font-size:12px;";
                const label = document.createElement("span");
                label.textContent = suggestion.matchesName
                    ? `"${suggestion.name}" is already in your ${suggestion.target}.`
                    : `"${suggestion.name}" matches "${suggestion.knownName}" in ${suggestion.target}.`;
                label.style.cssText = "flex:1;color:" + (theme.mutedColor || "#999") + ";";
                row.appendChild(label);
                const btn = document.createElement("button");
                btn.type = "button";
                btn.textContent = "add to menu";
                btn.style.cssText = "font-size:11px;padding:4px 8px;border-radius:4px;border:1px solid " + (theme.borderColor || "#555") + ";background:transparent;color:" + (theme.linkColor || theme.textColor || "#fff") + ";cursor:pointer;";
                btn.onclick = async () => {
                    const current = await storageGet(null);
                    const p = getProfileForData(current, profileId, location);
                    if (!p) return;
                    if (!Array.isArray(p.menuItems)) p.menuItems = [];
                    if (!p.menuItems.some(i => normalizeCompareUrl(i.url) === normalizeCompareUrl(suggestion.url))) {
                        p.menuItems.push({
                            id: `menu_${Date.now()}`,
                            name: suggestion.name,
                            url: suggestion.url,
                            queryMode: "titleYear",
                            usesSelectedEngine: false,
                            builtIn: false,
                            iconUrl: suggestion.iconUrl || ""
                        });
                        await storageSet(current);
                        btn.textContent = "added";
                        btn.disabled = true;
                    } else {
                        btn.textContent = "already added";
                    }
                };
                row.appendChild(btn);
                s.body.appendChild(row);
            }
            container.appendChild(s.section);
        }

        if (page.notes && page.notes.trim()) {
            const notesSection = createDataSection("notes", theme, "");
            const notes = document.createElement("div");
            notes.textContent = page.notes;
            notes.style.cssText = "font-size:12px;white-space:pre-wrap;line-height:1.5;color:" + (theme.textColor || "#fff") + ";opacity:0.9;";
            notesSection.body.appendChild(notes);
            container.appendChild(notesSection.section);
        }

        const openSettings = document.createElement("button");
        openSettings.type = "button";
        openSettings.textContent = "edit page data in settings";
        openSettings.style.cssText = "font-size:11px;padding:6px 10px;border-radius:4px;border:1px solid " + (theme.borderColor || "#555") + ";background:transparent;color:" + (theme.linkColor || theme.textColor || "#fff") + ";cursor:pointer;margin-top:4px;";
        openSettings.onclick = () => {
            const key = page.key || normalizeTitleKey(title);
            const fallback = () => { try { browser.runtime.openOptionsPage(); } catch (e) {} };
            try {
                const p = browser.runtime.sendMessage({ type: "openPageData", key });
                if (p && typeof p.then === "function") {
                    p.then((ok) => { if (!ok) fallback(); }).catch(fallback);
                } else {
                    fallback();
                }
            } catch (e) {
                fallback();
            }
        };
        container.appendChild(openSettings);
        return { hasData: true, key: page.key };
    }

    return {
        ensureQueryPlaceholder,
        normalizeQueryMode,
        normalizeSearchEngine,
        normalizeMenuItem,
        normalizeCustomEngine,
        getSelectedEngine,
        buildQuery,
        buildUrl,
        extractTargetDomainFromQuery,
        getFaviconUrl,
        jikanSearchAnime,
        _jikanSearchCached,
        imdbSearchTitle,
        _imdbSearchCached,
        isGoodreadsUrl,
        isGoodreadsBookUrl,
        isGoodreadsSeriesUrl,
        grSearchTitle,
        prefetchGoodreads,
        _grSearchCached,
        createIconBtn,
        createMenuLink,
        getMenuItems,
        normalizeSettingsCommon,
        populateProfileSelect,
        createModalStructure,
        getPageDataKey,
        getEngineSuggestions,
        hasTitleData,
        getTitleData,
        getRuleItems,
        addRuleButtons,
        renderDataPanel
    };
})();
