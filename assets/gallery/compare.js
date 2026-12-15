// Then & Now: two photos of the same view, years apart, shown three ways.
//
//   import { mountCompare } from ".../assets/gallery/compare.js";
//   const view = mountCompare(container, {
//       then: "then.webp", now: "now.webp",   // the two pictures (the same view, lined up)
//       width: 1688, height: 1140,            // their shape (only the ratio counts)
//       mode: "fade",                         // "fade", "vertical" or "horizontal"
//       hold: 1.6, fade: 4                    // seconds, for "fade"
//   });
//   view.setMode("vertical");   view.destroy();
//
//   "fade":       starts on Then, fades to Now, holds, fades back, holds, and
//                 so on (like the GIFs). A click pauses or plays it.
//   "vertical":   Then on the left of a slider, Now on the right: drag it (or
//                 anywhere on the picture) left to see more of Now, right to
//                 see more of Then. It starts in the middle.
//   "horizontal": the same with the line across: Then above, Now below.
//   The arrow keys move the slider too.
//
// The container must be positioned (relative or absolute); the pictures are
// fitted inside it, centred, keeping their shape. Used by the gallery
// (gallery.js) and the editor's Then & Now dialog (app/js/edit.js), which
// makes GIFs with the same timing.

export const DEFAULT_TIMING = { hold: 1.6, fade: 4 };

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
        </div>`;
    container.appendChild(root);
    const frame = root.querySelector(".tn-frame");
    const thenImg = root.querySelector(".tn-then");
    const nowImg = root.querySelector(".tn-now");
    const labelThen = root.querySelector(".tn-label-then");
    const labelNow = root.querySelector(".tn-label-now");
    const pausedNote = root.querySelector(".tn-paused");
    thenImg.src = opts.then;
    nowImg.src = opts.now;

    let ratio = opts.width && opts.height ? opts.width / opts.height : 0;
    let mode = null;
    let split = 50;          // Percent: where the slider is (from the left, or the top)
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
    function splitAt(e) {
        const r = frame.getBoundingClientRect();
        const v = mode === "vertical" ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
        split = Math.max(0, Math.min(100, v * 100));
        showSplit();
    }

    let dragging = false;
    frame.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        if (mode === "fade") { if (paused) play(); else pause(); return; }
        e.preventDefault();
        dragging = true;
        frame.setPointerCapture(e.pointerId);
        splitAt(e);
    });
    frame.addEventListener("pointermove", function (e) { if (dragging) splitAt(e); });
    const stopDrag = () => { dragging = false; };
    frame.addEventListener("pointerup", stopDrag);
    frame.addEventListener("pointercancel", stopDrag);
    frame.addEventListener("keydown", function (e) {
        if (mode === "fade") {
            if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (paused) play(); else pause(); }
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
        if (mode === "fade") {
            thenImg.style.clipPath = "";
            pausedAt = 0;
            play();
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

// Icons for the three ways (24x24 paths), for buttons that choose them
export const COMPARE_ICONS = {
    fade: "M8 5v14l11-7z",
    vertical: "M3 4h18v16H3zm2 2v12h6V6zm8 0v12h6V6z",
    horizontal: "M3 4h18v16H3zm2 2v5h14V6zm0 7v5h14v-5z"
};
export const COMPARE_TITLES = {
    fade: "Then & Now: fade between them",
    vertical: "Then & Now: side by side, with a slider",
    horizontal: "Then & Now: one above the other, with a slider"
};
