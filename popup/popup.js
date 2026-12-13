const DEFAULT_STANDARD_ENGINES = [
    { id: "google", name: "Google", url: "https://www.google.com/search?q={query}" },
    { id: "duckduckgo", name: "DuckDuckGo", url: "https://duckduckgo.com/?q={query}" },
    { id: "bing", name: "Bing", url: "https://www.bing.com/search?q={query}" }
];

function normalizeSettings(raw) {
    const searchEngines = Array.isArray(raw.searchEngines) && raw.searchEngines.length > 0
        ? raw.searchEngines
        : DEFAULT_STANDARD_ENGINES;
    const searchEngineId = raw.searchEngineId || raw.searchEngine || searchEngines[0]?.id || "google";

    let suffix = typeof raw.suffix === "string" ? raw.suffix : "watch";
    const QUERY_MODES = ["title", "titleYear", "titleAuthor", "titleStudio", "titleBy"];
    let searchQueryMode = QUERY_MODES.includes(raw.searchQueryMode) ? raw.searchQueryMode : "titleYear";
    let activeProfileId = raw.activeProfileId || Object.keys(raw.profiles || {})[0] || "";
    let profileCount = 0;

    if (raw.profiles) {
        const profile = raw.profiles[activeProfileId] || raw.profiles[Object.keys(raw.profiles)[0]];
        if (profile) {
            suffix = typeof profile.suffix === "string" ? profile.suffix : suffix;
            searchQueryMode = QUERY_MODES.includes(profile.searchQueryMode) ? profile.searchQueryMode : "titleYear";
        }
        profileCount = Object.keys(raw.profiles).length;
    }

    return {
        suffix,
        searchEngineId,
        searchQueryMode,
        searchEngines,
        profileCount
    };
}

document.addEventListener("DOMContentLoaded", async () => {
    try {
        const settings = normalizeSettings(await storageGet(null));
        const currentEngine = settings.searchEngines.find((engine) => engine.id === settings.searchEngineId);

        document.getElementById("profileCount").textContent = settings.profileCount;
        document.getElementById("currentEngine").textContent = currentEngine?.name || "Google";
        document.getElementById("currentQueryMode").textContent =
            {
                title: "title",
                titleAuthor: "title+author",
                titleStudio: "title+studio",
                titleBy: "title+by",
                titleYear: "title+year"
            }[settings.searchQueryMode] || "title+year";
        document.getElementById("currentSuffix").textContent = settings.suffix || "None";
    } catch (error) {
        console.error("Error loading settings:", error);
    }

    document.getElementById("openOptions").onclick = () => {
        browser.runtime.openOptionsPage();
    };

    document.getElementById("resetDefaults").onclick = async () => {
        if (confirm("Reset all settings to defaults?")) {
            await storageClear();
            location.reload();
        }
    };
});
