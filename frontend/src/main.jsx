import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { preloadPages, router } from "./router.js";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false },
  },
});

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);

// Fetch the other pages' code once the browser is idle.
(window.requestIdleCallback || ((fn) => setTimeout(fn, 1500)))(preloadPages);

// When a new navigation starts before the last page transition has finished,
// React Router skips the old one and the browser reports an unhandled
// AbortError. That is expected, so it is kept out of the console.
window.addEventListener("unhandledrejection", (event) => {
  if (event.reason?.name === "AbortError" && /Transition was skipped/.test(event.reason.message)) event.preventDefault();
});
