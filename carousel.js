/*
 * Carousel
 *
 * A small replacement for Owl Carousel built on native scroll-snap.
 * The element with the "carousel" class is the scrolling track itself and its
 * children are the slides, so the layout is the same before and after this
 * script runs. How many slides are visible is set in style.css (--per-view).
 *
 * Extra classes on the element:
 *   carousel-single  always 1 slide
 *   carousel-duo     1, then 2 from 700px
 *   carousel-pair    1, 2 from 700px, 1 from 881px, 2 from 1150px
 *
 * Infinite loop: when there are more slides than fit, a copy of all slides is
 * put before and after the real ones. Whenever the carousel comes to rest on a
 * copy, it jumps to the same spot among the real slides. The copies look
 * exactly the same, so the jump can't be seen.
 */
(function () {
    "use strict";

    var AUTOPLAY_DELAY = 5000;   // ms between automatic slides
    var AUTOPLAY_STAGGER = 600;  // ms offset between carousels on the same page
    var SLIDE_DURATION = 500;    // ms for one step
    var DRAG_THRESHOLD = 5;      // px of mouse movement before it counts as a drag
    var FLICK_DISTANCE = 30;     // px of mouse drag that is enough to change slide
    var SETTLE_DELAY = 150;      // ms without scroll events before a swipe counts as finished

    var reduced_motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function Carousel(track, index) {
        this.track = track;
        this.originals = Array.prototype.slice.call(track.children);
        this.count = this.originals.length;
        this.clones = [];
        this.offset = 0;            // index of the first real slide (0 without copies)
        this.own_scroll = null;     // last scrollLeft we set ourselves
        this.anim = null;
        this.drag = null;
        this.hovered = false;
        this.focused = false;
        this.visible = false;
        this.timer = null;
        this.stagger = index * AUTOPLAY_STAGGER;

        this.build_nav();
        this.track.classList.add("is-ready");
        this.update();
        this.bind_events();
        this.schedule();
    }

    // ---- measuring -----------------------------------------------------------

    Carousel.prototype.per_view = function () {
        var value = parseInt(getComputedStyle(this.track).getPropertyValue("--per-view"), 10);
        return value > 0 ? value : 1;
    };

    // distance between the left edges of two neighbouring slides
    Carousel.prototype.step = function () {
        var slides = this.track.children;
        if (slides.length < 2) {
            return this.track.clientWidth;
        }
        return slides[1].getBoundingClientRect().left - slides[0].getBoundingClientRect().left;
    };

    // position in slides, counted over everything in the track (copies included)
    Carousel.prototype.position = function () {
        return this.track.scrollLeft / this.step();
    };

    // which real slide is first in view (0 .. count - 1)
    Carousel.prototype.real_index = function () {
        var i = Math.round(this.position()) - this.offset;
        return ((i % this.count) + this.count) % this.count;
    };

    // ---- building --------------------------------------------------------------

    Carousel.prototype.build_nav = function () {
        var nav = document.createElement("div");
        nav.className = "carousel-nav";
        nav.innerHTML =
            '<button type="button" class="carousel-prev" aria-label="Previous"><span aria-hidden="true">&#x2039;</span></button>' +
            '<button type="button" class="carousel-next" aria-label="Next"><span aria-hidden="true">&#x203a;</span></button>';

        // the nav lives next to the track (not inside it) so it doesn't scroll away.
        // The wrapper also takes over the layout classes (bd-grid, video-carousel, ...),
        // since it is now the element that sits in the page layout
        var frame = document.createElement("div");
        var layout_classes = [];
        for (var i = 0; i < this.track.classList.length; i++) {
            var name = this.track.classList[i];
            if (name.indexOf("carousel") !== 0) {
                layout_classes.push(name);
            }
        }
        frame.className = ["carousel-frame"].concat(layout_classes).join(" ");
        this.track.parentNode.insertBefore(frame, this.track);
        frame.appendChild(this.track);
        frame.appendChild(nav);

        this.frame = frame;
        this.nav = nav;
        nav.querySelector(".carousel-prev").addEventListener("click", this.prev.bind(this));
        nav.querySelector(".carousel-next").addEventListener("click", this.next.bind(this));
    };

    Carousel.prototype.make_clone = function (slide) {
        var clone = slide.cloneNode(true);
        clone.classList.add("carousel-clone");
        // copies stay clickable (they are on screen near the ends), but are
        // skipped by screen readers and the Tab key so nothing is there twice
        clone.setAttribute("aria-hidden", "true");
        clone.removeAttribute("id");
        var focusable = [clone].concat(Array.prototype.slice.call(
            clone.querySelectorAll("a, button, iframe, video, input, select, textarea, [tabindex]")));
        for (var k = 0; k < focusable.length; k++) {
            if (focusable[k].matches("a, button, iframe, video, input, select, textarea, [tabindex]")) {
                focusable[k].setAttribute("tabindex", "-1");
            }
        }
        var with_id = clone.querySelectorAll("[id]");
        for (var i = 0; i < with_id.length; i++) {
            with_id[i].removeAttribute("id");
        }
        // don't load extra video players for the copies until they come near
        var frames = clone.querySelectorAll("iframe");
        for (var j = 0; j < frames.length; j++) {
            frames[j].setAttribute("loading", "lazy");
        }
        return clone;
    };

    Carousel.prototype.set_looping = function (looping) {
        if (looping === (this.clones.length > 0)) {
            return;
        }
        var i;
        if (looping) {
            var before = document.createDocumentFragment();
            var after = document.createDocumentFragment();
            for (i = 0; i < this.count; i++) {
                var a = this.make_clone(this.originals[i]);
                var b = this.make_clone(this.originals[i]);
                before.appendChild(a);
                after.appendChild(b);
                this.clones.push(a, b);
            }
            this.track.insertBefore(before, this.track.firstChild);
            this.track.appendChild(after);
            this.offset = this.count;
        } else {
            for (i = 0; i < this.clones.length; i++) {
                this.clones[i].remove();
            }
            this.clones = [];
            this.offset = 0;
        }
    };

    // called at start and whenever the width changes
    Carousel.prototype.update = function () {
        var keep = this.count ? this.real_index() : 0;
        var per_view = this.per_view();
        var gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;

        // exact pixel width per slide (the CSS calc() fallback can be off by a fraction of a pixel)
        var width = Number(((this.track.clientWidth + gap) / per_view).toFixed(3)) - gap;
        this.track.style.setProperty("--slide-width", width + "px");

        // loop and arrows only when there is something to scroll to
        var looping = this.count > per_view;
        this.set_looping(looping);
        this.nav.hidden = !looping;

        this.stop_animation();
        this.set_scroll((this.offset + keep) * this.step());
    };

    // if we are resting on a copy, jump to the same place among the real slides
    Carousel.prototype.recenter = function () {
        if (!this.offset || this.anim || this.drag) {
            return;
        }
        var i = Math.round(this.position());
        if (i < this.offset || i >= this.offset + this.count) {
            this.set_scroll((this.offset + this.real_index()) * this.step());
        }
    };

    // every scroll change made by this script goes through here, so the scroll
    // listener can tell it apart from the user swiping
    Carousel.prototype.set_scroll = function (value) {
        this.track.scrollLeft = value;
        this.own_scroll = this.track.scrollLeft;
    };

    // ---- animation ---------------------------------------------------------------
    //
    // The animation keeps its speed when it gets a new target (a second click
    // during a slide), so fast clicking flows instead of stopping and starting.

    Carousel.prototype.animate_to = function (target_index) {
        var step = this.step();
        var now = performance.now();
        var from = this.track.scrollLeft;
        var velocity = 0;

        if (this.anim) {
            var state = this.sample(this.anim, now);
            from = state.position;
            velocity = state.velocity;
            cancelAnimationFrame(this.anim.frame);
        }

        this.anim = {
            from: from,
            to: target_index * step,
            index: target_index,
            velocity: velocity,
            start: now,
            duration: SLIDE_DURATION,
            frame: 0
        };
        this.track.classList.add("is-animating");
        this.anim.frame = requestAnimationFrame(this.tick.bind(this));
    };

    // cubic curve from (from, velocity) to (to, standing still)
    Carousel.prototype.sample = function (anim, now) {
        var d = anim.duration;
        var s = Math.min(1, Math.max(0, (now - anim.start) / d));
        var s2 = s * s, s3 = s2 * s;
        var position = (2 * s3 - 3 * s2 + 1) * anim.from + (s3 - 2 * s2 + s) * d * anim.velocity + (3 * s2 - 2 * s3) * anim.to;
        var velocity = ((6 * s2 - 6 * s) * anim.from + (3 * s2 - 4 * s + 1) * d * anim.velocity + (6 * s - 6 * s2) * anim.to) / d;
        return { position: position, velocity: velocity, done: s >= 1 };
    };

    Carousel.prototype.tick = function (now) {
        var anim = this.anim;
        var state = this.sample(anim, now);
        this.set_scroll(state.position);
        if (state.done) {
            this.anim = null;
            this.track.classList.remove("is-animating");
            this.recenter();
        } else {
            anim.frame = requestAnimationFrame(this.tick.bind(this));
        }
    };

    Carousel.prototype.stop_animation = function () {
        if (this.anim) {
            cancelAnimationFrame(this.anim.frame);
            this.anim = null;
        }
        this.track.classList.remove("is-animating");
    };

    // move the whole scroll position (and a running animation) by one full set
    // of slides; the copies are identical, so nothing visible happens
    Carousel.prototype.shift = function (sets) {
        var distance = sets * this.count * this.step();
        this.set_scroll(this.track.scrollLeft + distance);
        if (this.anim) {
            this.anim.from += distance;
            this.anim.to += distance;
            this.anim.index += sets * this.count;
        }
    };

    Carousel.prototype.move = function (direction) {
        if (!this.offset) {
            return;
        }
        var current = this.anim ? this.anim.index : Math.round(this.position());
        var target = current + direction;

        // stay inside the middle set so there are always copies to scroll into
        if (target >= this.offset + this.count) {
            this.shift(-1);
            target -= this.count;
        } else if (target < this.offset) {
            this.shift(1);
            target += this.count;
        }
        this.animate_to(target);
        this.schedule();
    };

    Carousel.prototype.next = function () {
        this.move(1);
    };

    Carousel.prototype.prev = function () {
        this.move(-1);
    };

    // ---- autoplay -------------------------------------------------------------

    Carousel.prototype.can_autoplay = function () {
        return this.offset > 0 && this.visible && !this.hovered && !this.focused && !this.drag
            && !document.hidden && !reduced_motion.matches;
    };

    // (re)start the countdown; called after every interaction too, so the
    // carousel never moves right after the user did something
    Carousel.prototype.schedule = function () {
        var self = this;
        clearTimeout(this.timer);
        this.timer = setTimeout(function () {
            self.stagger = 0;
            if (self.can_autoplay()) {
                self.next();
            } else {
                self.schedule();
            }
        }, AUTOPLAY_DELAY + this.stagger);
    };

    // ---- mouse dragging (touch uses native scrolling) --------------------------

    Carousel.prototype.on_pointer_down = function (event) {
        if (event.pointerType !== "mouse" || event.button !== 0 || !this.offset) {
            return;
        }
        this.pending_drag = {
            id: event.pointerId,
            start_x: event.clientX,
            start_scroll: this.track.scrollLeft
        };
    };

    Carousel.prototype.on_pointer_move = function (event) {
        var pending = this.pending_drag;
        if (!this.drag && pending && event.pointerId === pending.id) {
            if (Math.abs(event.clientX - pending.start_x) < DRAG_THRESHOLD) {
                return;
            }
            this.stop_animation();
            pending.start_scroll = this.track.scrollLeft;
            pending.start_x = event.clientX;
            this.drag = pending;
            this.track.setPointerCapture(pending.id);
            this.frame.classList.add("is-dragging");
        }
        if (this.drag && event.pointerId === this.drag.id) {
            this.drag.dx = event.clientX - this.drag.start_x;
            this.set_scroll(this.drag.start_scroll - this.drag.dx);
        }
    };

    Carousel.prototype.on_pointer_up = function (event) {
        var drag = this.drag;
        this.pending_drag = null;
        if (!drag || event.pointerId !== drag.id) {
            return;
        }
        this.drag = null;

        // work out the target while snapping is still off; switching it back on
        // first would let the browser snap back before we read the position
        var dx = drag.dx || 0;
        var position = this.position();
        var index;
        if (dx <= -FLICK_DISTANCE) {
            index = Math.ceil(position - 0.001);
        } else if (dx >= FLICK_DISTANCE) {
            index = Math.floor(position + 0.001);
        } else {
            index = Math.round(position);
        }
        this.animate_to(index);
        this.frame.classList.remove("is-dragging");

        // the click that follows a drag must not open a link or zoom an image
        var self = this;
        this.suppress_click = true;
        setTimeout(function () {
            self.suppress_click = false;
        }, 0);
        this.schedule();
    };

    // ---- events -----------------------------------------------------------------

    Carousel.prototype.bind_events = function () {
        var self = this;
        var track = this.track;

        track.addEventListener("pointerdown", this.on_pointer_down.bind(this));
        track.addEventListener("pointermove", this.on_pointer_move.bind(this));
        track.addEventListener("pointerup", this.on_pointer_up.bind(this));
        track.addEventListener("pointercancel", this.on_pointer_up.bind(this));
        track.addEventListener("dragstart", function (event) {
            event.preventDefault();
        });
        track.addEventListener("click", function (event) {
            if (self.suppress_click) {
                event.preventDefault();
                event.stopPropagation();
            }
        }, true);

        // a swipe on a phone or a trackpad scroll: once it has settled,
        // recenter and restart the autoplay countdown
        var settle = null;
        track.addEventListener("scroll", function () {
            if (self.anim || self.drag) {
                return;
            }
            if (self.own_scroll !== null && Math.abs(track.scrollLeft - self.own_scroll) < 1) {
                return;
            }
            self.own_scroll = null;
            clearTimeout(settle);
            settle = setTimeout(function () {
                self.recenter();
                self.schedule();
            }, SETTLE_DELAY);
        }, { passive: true });

        this.frame.addEventListener("mouseenter", function () {
            self.hovered = true;
        });
        this.frame.addEventListener("mouseleave", function () {
            self.hovered = false;
            self.schedule();
        });

        // pause while something inside has focus, e.g. a YouTube player
        this.frame.addEventListener("focusin", function () {
            self.focused = true;
        });
        this.frame.addEventListener("focusout", function () {
            self.focused = false;
            self.schedule();
        });
        window.addEventListener("blur", function () {
            // clicking into an iframe blurs the window and focuses the iframe
            setTimeout(function () {
                if (self.frame.contains(document.activeElement)) {
                    self.focused = true;
                }
            }, 0);
        });
        window.addEventListener("focus", function () {
            if (!self.frame.contains(document.activeElement)) {
                self.focused = false;
            }
        });

        // only run while the carousel is on screen
        if ("IntersectionObserver" in window) {
            new IntersectionObserver(function (entries) {
                self.visible = entries[entries.length - 1].isIntersecting;
            }, { threshold: 0.5 }).observe(this.frame);
        } else {
            this.visible = true;
        }

        // keep the current slide in place when the width changes
        var last_width = track.clientWidth;
        new ResizeObserver(function () {
            if (track.clientWidth !== last_width) {
                last_width = track.clientWidth;
                self.update();
            }
        }).observe(track);
    };

    function init() {
        var tracks = document.querySelectorAll(".carousel:not(.is-ready)");
        for (var i = 0; i < tracks.length; i++) {
            new Carousel(tracks[i], i);
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
