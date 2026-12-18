// Then & Now: two photos of the same view, years apart, shown three ways.
//
//   import { mountCompare } from ".../assets/gallery/compare.js";
//   const view = mountCompare(container, {
//       then: "then.webp", now: "now.webp",   // the two pictures (the same view, lined up)
//       width: 1688, height: 1140,            // their shape (only the ratio counts)
//       mode: "fade",                         // one of COMPARE_MODES (below)
//       hold: 1.6, fade: 4,                   // seconds, for "fade"
//       onSwipe: dir => ...                   // optional: a finger swiped it (1 next, -1 previous)
//   });
//   view.setMode("vertical");   view.destroy();
//
//   "fade":       starts on Then, fades to Now, holds, fades back, holds, and
//                 so on (like the GIFs). A click pauses or plays it.
//   "vertical":   Then on the left of a slider, Now on the right: drag it (or
//                 anywhere on the picture) left to see more of Now, right to
//                 see more of Then. It starts in the middle.
//   "horizontal": the same with the line across: Then above, Now below.
//   "peek":       Then, and Now while the picture is pressed (or Space held).
//   "spotlight":  Then, with Now seen through a circle that follows the
//                 mouse (the wheel sizes it); while the mouse button is held
//                 the two swap (Now, with Then in the circle). On a touch
//                 screen a finger on the circle drags it; two fingers pinch to
//                 size it; a tap on the circle swaps the two (and back).
//   "blend":      a slider under the picture fades it from Then to Now by hand.
//   The arrow keys move the sliders too.
//   With onSwipe, a finger dragged sideways moves the picture along with it
//   and, let go far or fast enough (swipeGoes), swipes to the next or previous
//   picture, in the ways where a sideways drag means nothing else: fade,
//   horizontal, peek and blend (not vertical or spotlight, which drag).
//
// The container must be positioned (relative or absolute); the pictures are
// fitted inside it, centred, keeping their shape. Used by the gallery
// (gallery.js) and the editor's Then & Now dialog (app/js/edit.js), which
// makes GIFs with the same timing.

export const DEFAULT_TIMING = { hold: 1.6, fade: 4 };

// Whether a sideways drag let go is a swipe to the next picture: a fifth of
// the width (at most 90 px), or a quick flick. The gallery uses it too.
export function swipeGoes(dx, ms, width) {
    const a = Math.abs(dx);
    return a > Math.min(90, width * 0.18) || (a > 25 && a / Math.max(ms, 1) > 0.35);
}
const SWIPE_MODES = ["fade", "vertical", "horizontal", "spotlight", "peek", "blend"];

export function mountCompare(container, options) {
    const opts = Object.assign({ mode: "fade" }, DEFAULT_TIMING, options);
    const root = document.createElement("div");
    root.className = "tn";
    root.innerHTML = `
        <div class="tn-frame" tabindex="0">
            <img class="tn-now" alt="Now" draggable="false">
            <img class="tn-then" alt="Then" draggable="false">
            <div class="tn-line"><span class="tn-knob"></span></div>
            <span class="tn-label tn-label-then">Then</span>
            <span class="tn-label tn-label-now">Now</span>
            <span class="tn-paused" hidden>Paused: click to play</span>
            <span class="tn-ring"></span>
            <span class="tn-hint"></span>
            <label class="tn-blend"><span>Then</span><input type="range" min="0" max="100" step="1" value="50" aria-label="Then to Now"><span>Now</span></label>
        </div>`;
    container.appendChild(root);
    const frame = root.querySelector(".tn-frame");
    const thenImg = root.querySelector(".tn-then");
    const nowImg = root.querySelector(".tn-now");
    const labelThen = root.querySelector(".tn-label-then");
    const labelNow = root.querySelector(".tn-label-now");
    const pausedNote = root.querySelector(".tn-paused");
    const ring = root.querySelector(".tn-ring");
    const hint = root.querySelector(".tn-hint");
    const blendInput = root.querySelector(".tn-blend input");
    thenImg.src = opts.then;
    nowImg.src = opts.now;

    let ratio = opts.width && opts.height ? opts.width / opts.height : 0;
    let mode = null;
    let split = 50;          // Percent: where the slider is (from the left, or the top)
    let spot = { x: 50, y: 50, r: 18 };   // The spotlight: its centre (percent of the frame) and radius (percent of the width)
    let spotSwap = false;   // Swapped: Now, with Then in the circle (else Then, with Now in it)
    let spotTap = null;     // A finger down on the circle that may be a tap (swaps): { id, x, y, t }
    let raf = 0, start = 0, paused = false, pausedAt = 0;

    // The frame: as big as fits, keeping the pictures' shape
    function fit() {
        if (!ratio && thenImg.naturalWidth) ratio = thenImg.naturalWidth / thenImg.naturalHeight;
        if (!ratio) return;
        const w = container.clientWidth, h = container.clientHeight;
        let fw = w, fh = w / ratio;
        if (fh > h) { fh = h; fw = h * ratio; }
        frame.style.width = Math.round(fw) + "px";
        frame.style.height = Math.round(fh) + "px";
        if (mode === "spotlight") showSpot();
    }
    const sizer = new ResizeObserver(fit);
    sizer.observe(container);
    thenImg.addEventListener("load", fit);
    fit();

    // ---------- Fade ----------
    function opacityAt(t) {
        const { hold, fade } = opts;
        const period = 2 * (hold + fade);
        const s = t % period;
        if (s < hold) return 1;
        if (s < hold + fade) return 1 - (s - hold) / fade;
        if (s < 2 * hold + fade) return 0;
        return (s - 2 * hold - fade) / fade;
    }
    function tick(now) {
        if (!start) start = now;
        const o = opacityAt((now - start) / 1000);
        thenImg.style.opacity = o;
        labelThen.style.opacity = o > 0.5 ? 1 : 0;
        labelNow.style.opacity = o > 0.5 ? 0 : 1;
        raf = requestAnimationFrame(tick);
    }
    function play() {
        paused = false;
        pausedNote.hidden = true;
        start = performance.now() - pausedAt;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
    }
    function pause() {
        paused = true;
        pausedAt = performance.now() - start;
        cancelAnimationFrame(raf);
        pausedNote.hidden = false;
    }

    // ---------- Sliders ----------
    function showSplit() {
        const p = split.toFixed(2) + "%";
        const rest = (100 - split).toFixed(2) + "%";
        thenImg.style.opacity = 1;
        thenImg.style.clipPath = mode === "vertical" ? `inset(0 ${rest} 0 0)` : `inset(0 0 ${rest} 0)`;
        const line = root.querySelector(".tn-line");
        line.style.left = mode === "vertical" ? p : "";
        line.style.top = mode === "horizontal" ? p : "";
        // A label shows while there's room for it on its side
        labelThen.style.opacity = split > 12 ? 1 : 0;
        labelNow.style.opacity = split < 88 ? 1 : 0;
    }
    // A press on (or near) the slider's line, in over/under or side by side:
    // that drags the line, never a swipe to the next picture
    function onSplitter(e) {
        const r = frame.getBoundingClientRect();
        if (mode === "horizontal") return Math.abs(e.clientY - (r.top + split / 100 * r.height)) < 44;
        if (mode === "vertical") return Math.abs(e.clientX - (r.left + split / 100 * r.width)) < 44;
        if (mode === "spotlight") {   // On or near the circle: that drags it
            const cx = r.left + spot.x / 100 * r.width, cy = r.top + spot.y / 100 * r.height;
            return Math.hypot(e.clientX - cx, e.clientY - cy) < spot.r / 100 * r.width + 30;
        }
        return false;
    }

    function splitAt(e) {
        const r = frame.getBoundingClientRect();
        const v = mode === "vertical" ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
        split = Math.max(0, Math.min(100, v * 100));
        showSplit();
    }

    // ---------- Peek, spotlight, blend ----------
    function showPeek(on) {   // on: pressed, showing Now (Then otherwise)
        thenImg.style.opacity = on ? 0 : 1;
        labelThen.style.opacity = on ? 0 : 1;
        labelNow.style.opacity = on ? 1 : 0;
        hint.style.opacity = on ? 0 : 1;
    }
    function showSpot() {
        const w = frame.clientWidth || 1, h = frame.clientHeight || 1;
        const rpx = spot.r / 100 * w;
        const cx = spot.x / 100 * w, cy = spot.y / 100 * h;
        thenImg.style.opacity = 1;
        // Then (on top) inside the circle only (swapped), or everywhere but the circle, Now showing through it
        thenImg.style.clipPath = spotSwap
            ? `circle(${rpx.toFixed(1)}px at ${spot.x.toFixed(2)}% ${spot.y.toFixed(2)}%)`
            : `path(evenodd, "M0 0H${w}V${h}H0Z M${(cx - rpx).toFixed(1)} ${cy.toFixed(1)}a${rpx.toFixed(1)} ${rpx.toFixed(1)} 0 1 0 ${(2 * rpx).toFixed(1)} 0a${rpx.toFixed(1)} ${rpx.toFixed(1)} 0 1 0 ${(-2 * rpx).toFixed(1)} 0Z")`;
        labelThen.style.opacity = spotSwap ? 0 : 1;
        labelNow.style.opacity = spotSwap ? 1 : 0;
        ring.style.width = ring.style.height = (2 * rpx).toFixed(1) + "px";
        ring.style.left = (spot.x / 100 * w - rpx).toFixed(1) + "px";
        ring.style.top = (spot.y / 100 * h - rpx).toFixed(1) + "px";
    }
    // Touch: the circle moves with the finger(s), from wherever they start
    const touches = new Map();   // Pointer id -> { x, y }
    let pinch = null;
    function spotTouchDown(e) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
            const [a, b] = [...touches.values()];
            pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, r: spot.r };
        }
    }
    function spotTouchMove(e) {
        const was = touches.get(e.pointerId);
        if (!was) return;
        if (spotTap && (e.pointerId !== spotTap.id || Math.hypot(e.clientX - spotTap.x, e.clientY - spotTap.y) > 8)) spotTap = null;
        const now = { x: e.clientX, y: e.clientY };
        touches.set(e.pointerId, now);
        if (touches.size >= 2 && pinch) {
            const [a, b] = [...touches.values()];
            spot.r = Math.max(5, Math.min(60, pinch.r * Math.hypot(a.x - b.x, a.y - b.y) / pinch.dist));
        } else {
            const r = frame.getBoundingClientRect();
            spot.x = Math.max(0, Math.min(100, spot.x + (now.x - was.x) / r.width * 100));
            spot.y = Math.max(0, Math.min(100, spot.y + (now.y - was.y) / r.height * 100));
        }
        showSpot();
    }
    function spotTouchUp(e) {
        touches.delete(e.pointerId);
        if (touches.size < 2) pinch = null;
    }

    function spotAt(e) {
        const r = frame.getBoundingClientRect();
        spot.x = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100));
        spot.y = Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100));
        showSpot();
    }
    function showBlend() {
        const v = Number(blendInput.value) / 100;
        thenImg.style.opacity = 1 - v;
        labelThen.style.opacity = v < 0.5 ? 1 : 0;
        labelNow.style.opacity = v < 0.5 ? 0 : 1;
    }
    blendInput.addEventListener("input", showBlend);
    blendInput.addEventListener("keydown", e => e.stopPropagation());   // Its own arrows, not the gallery's

    // Presses, drags and pinches count anywhere in the view, not only on the
    // picture (a pinch's fingers can start or end beside it)
    let dragging = false;
    let swipe = null;   // A finger that may be swiping: { id, x, y, t, dx, on }
    root.addEventListener("pointerdown", function (e) {
        if (e.button !== 0 || e.target.closest(".tn-blend")) return;
        const touch = e.pointerType !== "mouse";
        if (touch && opts.onSwipe && SWIPE_MODES.includes(mode) && !swipe && !onSplitter(e)) {
            swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, on: false };
            root.style.transition = "";
            try { root.setPointerCapture(e.pointerId); } catch (err) { /* Not a live pointer */ }
        } else if (swipe) {
            // A second finger: not a swipe (a spotlight's pinch: the first finger counts too)
            if (mode === "spotlight") touches.set(swipe.id, { x: swipe.x + swipe.dx, y: swipe.y });
            swipe = null;
            root.style.transform = "";
        }
        if (mode === "fade") {
            if (!touch) { if (paused) play(); else pause(); }   // A finger: on letting go, if it wasn't a swipe
            return;
        }
        if (mode === "blend") return;
        e.preventDefault();
        if ((mode === "horizontal" || mode === "vertical" || mode === "spotlight") && swipe) {   // Off the line (circle): which way the finger goes decides (pointermove)
            swipe.split = true;
            return;
        }
        dragging = true;
        try { root.setPointerCapture(e.pointerId); } catch (err) { /* Not a live pointer */ }
        if (mode === "peek") showPeek(true);
        else if (mode === "spotlight") {
            if (e.pointerType === "mouse") { spotSwap = true; spotAt(e); }   // Held: Now, with Then in the circle
            else {
                spotTap = touches.size ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
                spotTouchDown(e);
            }
        }
        else splitAt(e);
    });
    root.addEventListener("pointermove", function (e) {
        if (swipe && e.pointerId === swipe.id) {
            const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
            if (!swipe.on && swipe.split && mode === "horizontal" && Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
                swipe = null;   // Up or down, in over/under: it moves the line after all
                root.style.transform = "";
                dragging = true;
                splitAt(e);
                return;
            }
            if (!swipe.on && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                swipe.on = true;
                dragging = false;
                if (mode === "peek") showPeek(false);
            }
            if (swipe.on) {
                swipe.dx = dx;
                root.style.transform = `translateX(${dx}px)`;   // Follows the finger
                return;
            }
        }
        if (mode === "spotlight") {
            if (e.pointerType === "mouse") spotAt(e);   // A mouse just hovers
            else spotTouchMove(e);
        } else if (dragging && (mode === "vertical" || mode === "horizontal")) splitAt(e);
    });
    // A swipe let go: on to the next picture, or back into place
    root.addEventListener("pointerup", function (e) {
        if (!swipe || e.pointerId !== swipe.id) return;
        const s = swipe;
        swipe = null;
        if (!s.on) {
            if (mode === "fade" && e.type === "pointerup") { if (paused) play(); else pause(); }   // A tap
            if (s.split) { if (mode === "spotlight") spotAt(e); else splitAt(e); }   // A tap off the line (circle): it comes there
            return;
        }
        if (swipeGoes(s.dx, performance.now() - s.t, root.clientWidth)) {
            opts.onSwipe(s.dx < 0 ? 1 : -1);   // Left: the next one (it slides on from here: gallery.js)
        } else {
            root.style.transition = "transform 0.2s ease-out";
            root.style.transform = "";
        }
    }, true);
    root.addEventListener("pointercancel", function () {
        if (!swipe) return;
        swipe = null;
        root.style.transition = "transform 0.2s ease-out";
        root.style.transform = "";
    }, true);
    const stopDrag = function (e) {
        if (mode === "spotlight" && e && e.pointerType === "mouse" && spotSwap) { spotSwap = false; showSpot(); }   // Let go: back
        if (mode === "spotlight" && e && e.pointerType !== "mouse" && e.type === "pointerup" && spotTap && spotTap.id === e.pointerId &&
            performance.now() - spotTap.t < 400 && touches.size <= 1) {
            spotSwap = !spotSwap;   // A tap on the circle: the two swap
            showSpot();
        }
        if (e && e.pointerId === (spotTap && spotTap.id)) spotTap = null;
        if (e && e.pointerType !== "mouse") spotTouchUp(e);
        if (mode === "spotlight" && touches.size) return;   // A finger still down
        dragging = false;
        if (mode === "peek") showPeek(false);
    };
    root.addEventListener("pointerup", stopDrag);
    root.addEventListener("pointercancel", stopDrag);
    root.addEventListener("lostpointercapture", stopDrag);
    root.addEventListener("wheel", function (e) {
        if (mode !== "spotlight") return;
        e.preventDefault();
        spot.r = Math.max(5, Math.min(60, spot.r * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        showSpot();
    }, { passive: false });
    frame.addEventListener("keyup", function (e) {
        if (mode === "peek" && e.key === " ") { e.preventDefault(); e.stopPropagation(); showPeek(false); }
    });
    frame.addEventListener("keydown", function (e) {
        if (mode === "fade") {
            if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (paused) play(); else pause(); }
            return;
        }
        if (mode === "peek") {
            if (e.key === " ") { e.preventDefault(); e.stopPropagation(); showPeek(true); }
            return;
        }
        if (mode === "blend") {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                e.stopPropagation();
                blendInput.value = Number(blendInput.value) + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 2);
                showBlend();
            }
            return;
        }
        if (mode === "spotlight") {
            const moves = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] };
            if (!moves[e.key]) return;
            e.preventDefault();
            e.stopPropagation();
            const k = e.shiftKey ? 5 : 1;
            spot.x = Math.max(0, Math.min(100, spot.x + moves[e.key][0] * k));
            spot.y = Math.max(0, Math.min(100, spot.y + moves[e.key][1] * k));
            showSpot();
            return;
        }
        const back = mode === "vertical" ? "ArrowLeft" : "ArrowUp";
        const fwd = mode === "vertical" ? "ArrowRight" : "ArrowDown";
        if (e.key !== back && e.key !== fwd) return;
        e.preventDefault();
        e.stopPropagation();   // Not the gallery's next/previous
        split = Math.max(0, Math.min(100, split + (e.key === fwd ? 1 : -1) * (e.shiftKey ? 10 : 2)));
        showSplit();
    });

    function setMode(next) {
        mode = next;
        root.dataset.mode = mode;
        cancelAnimationFrame(raf);
        pausedNote.hidden = true;
        dragging = false;
        touches.clear();
        pinch = null;
        thenImg.style.clipPath = "";
        hint.textContent = mode === "peek" ? "Press and hold to see Now" :
            mode === "spotlight" ? (window.matchMedia("(hover: hover)").matches ? "Move over the picture to see Now · Hold the button to swap · Mouse wheel changes size" :
                "Drag the circle to move it · Tap it to swap Then and Now · Pinch to change its size") : "";
        hint.style.opacity = 1;
        if (mode === "fade") {
            pausedAt = 0;
            play();
        } else if (mode === "peek") {
            showPeek(false);
        } else if (mode === "spotlight") {
            spot = { x: 50, y: 50, r: spot.r };
            spotSwap = false;
            spotTap = null;
            showSpot();
        } else if (mode === "blend") {
            blendInput.value = 50;
            showBlend();
        } else {
            split = 50;
            showSplit();
        }
    }
    setMode(opts.mode);

    return {
        setMode: setMode,
        get mode() { return mode; },
        setTiming: function (timing) {
            Object.assign(opts, timing);
            if (mode === "fade") { pausedAt = 0; play(); }
        },
        destroy: function () {
            cancelAnimationFrame(raf);
            sizer.disconnect();
            root.remove();
        }
    };
}

// The ways, in the order their buttons show, with icons (24x24 paths) and titles
export const COMPARE_MODES = ["fade", "blend", "vertical", "horizontal", "spotlight", "peek"];
export const COMPARE_ICONS = {
    fade: "M8 5v14l11-7z",
    vertical: "M3 4h18v16H3zm2 2v12h6V6zm8 0v12h6V6z",
    horizontal: "M3 4h18v16H3zm2 2v5h14V6zm0 7v5h14v-5z",
    peek: "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    spotlight: "M3 4h18v16H3zm2 2v12h14V6zm7 2.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z",
    blend: "M3 17h18v2H3zm0-6h18v2H3zm6-5h6v4h-6zM14 15h4v6h-4z"
};
export const COMPARE_TITLES = {
    fade: "Animated fade",
    blend: "Fade with slider",
    vertical: "Side by side",
    horizontal: "Over/under",
    spotlight: "Spotlight",
    peek: "Press to switch"
};
