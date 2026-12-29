// What counts as new: the dates What's New goes by (whatsnew.js, browse.js,
// photospots.js). No imports, so any file can use it.
//
// Each photo has the day it first turned up on the site (Photos.json "added",
// kept by tools/build_photo_copies.py; photos from before that was kept have
// none). This browser remembers the days it visited the site
// (localStorage "hampsteadHistory.visits": { last, prev }):
//   - a returning visitor: photos added since their last visit, on a day
//     before today, are new ("New since your last visit")
//   - a first visit, or nothing added since: the last RECENT_DAYS days'
//     photos are "Recently added", and the last TAG_DAYS days' are tagged New
// A ?since=YYYY-MM-DD link sets the last visit instead (to try it, or to send
// someone "what's new since...").
// The editor neither counts as a visit nor shows any of this.

const KEY = "hampsteadHistory.visits";
const DAY = 24 * 3600 * 1000;
export const RECENT_DAYS = 30;
export const TAG_DAYS = 7;

function iso(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export const today = iso(new Date());
export function daysAgo(n) { return iso(new Date(Date.now() - n * DAY)); }
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const editing = document.documentElement.dataset.preset === "edit";
let visits = {};
try { visits = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { visits = {}; }
if (!editing && visits.last !== today) {
    if (visits.last) visits.prev = visits.last;
    visits.last = today;
    try { localStorage.setItem(KEY, JSON.stringify(visits)); } catch (e) { /* Private browsing: no memory */ }
}
const asked = new URLSearchParams(location.search).get("since");

// The visitor's last visit before today (or the ?since= date), or null
export const lastVisit = !editing && asked && DATE.test(asked) ? asked : (!editing && DATE.test(visits.prev || "") ? visits.prev : null);
export const sinceAsked = Boolean(asked && DATE.test(asked));

// Added on or after the last visit (that day too: it may have come after they left)
export function isSinceVisit(added) { return Boolean(lastVisit && added && added >= lastVisit); }
export function isRecent(added) { return Boolean(added && added >= daysAgo(RECENT_DAYS)); }

// Tagged New: since the last visit; failing any, the last TAG_DAYS days
let anySinceVisit = false;
export function noteAddedDates(dates) {
    anySinceVisit = dates.some(isSinceVisit);
}
export function isNew(added) {
    if (editing || !added) return false;
    return anySinceVisit ? isSinceVisit(added) : added >= daysAgo(TAG_DAYS);
}
export function hasSinceVisit() { return anySinceVisit; }

// "Wed, Dec 24" (this year: no year) or "Dec 24, 2025"
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function dayLabel(date, withWeekday) {
    const [y, m, d] = date.split("-").map(Number);
    const wd = DAYS[new Date(y, m - 1, d).getDay()];
    const md = MONTHS[m - 1] + " " + d;
    return (withWeekday ? wd + ", " : "") + md + (String(y) === today.slice(0, 4) ? "" : ", " + y);
}
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function monthLabel(date) {
    const [y, m] = date.split("-").map(Number);
    return LONG_MONTHS[m - 1] + " " + y;
}

// Photos.json's own copies (the Then & Now halves) aren't photos in their own right
export function isPairHalf(file) { return /-(Then|Now)\.[^.]+$/i.test(file); }
