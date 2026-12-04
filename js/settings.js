// Saved settings: remembered in this browser between visits (localStorage).
// Storage can be unavailable (private browsing, blocked by settings), so every
// read and write is wrapped in try/catch and the map falls back to the defaults.

const SETTINGS_KEY = "hampsteadHistory.settings";

export function loadSettings() {
    try {
        return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    } catch (err) {
        return {};
    }
}

export function saveSettings(changes) {
    try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(Object.assign(loadSettings(), changes)));
    } catch (err) {
        // Not saved; the map still works for this visit
    }
}

// The settings as they were when the page loaded
export const saved = loadSettings();

