// Moving between pages. Every in-app link and navigation runs inside a view
// transition: the old page fades as the new one settles in, and a title you
// click is carried across to become the next page's heading. Browsers without
// view transitions simply change page.
import { useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";

import { usePrefetch } from "../api/hooks";

export function useInkNavigate() {
  const navigate = useNavigate();
  return useCallback((to, options) => navigate(to, { viewTransition: true, ...options }), [navigate]);
}

// Called from a click on a link whose text is about to become the next page's
// title: the clicked text takes the title's transition name for this one move.
// Layout gives the name back once the new page is drawn (releaseCarried).
export function carryTitle(event, element) {
  if (!element || !document.startViewTransition) return;
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  releaseCarried();
  const heading = document.querySelector("main h1");
  if (heading && heading !== element) {
    heading.style.viewTransitionName = "none";
    heading.dataset.carried = "";
  }
  element.style.viewTransitionName = "page-title";
  element.dataset.carried = "";
}

export function releaseCarried() {
  for (const named of document.querySelectorAll("[data-carried]")) {
    named.style.viewTransitionName = "";
    delete named.dataset.carried;
  }
}

// Hovering a link for a moment fetches what it opens; clicking it carries the
// text of `selector` across to become the next page's title.
export function useIntent(to, selector = ".title") {
  const prefetch = usePrefetch();
  const timer = useRef(0);
  return {
    onPointerEnter: () => { timer.current = setTimeout(() => prefetch(to), 120); },
    onPointerLeave: () => clearTimeout(timer.current),
    onFocus: () => prefetch(to),
    onClick: (e) => carryTitle(e, e.currentTarget.querySelector(selector)),
  };
}
