import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.js";
import { useDocumentStore } from "./stores/document.js";
import "./styles.css";

if (import.meta.env.DEV) {
  (window as unknown as { __mindmark: unknown }).__mindmark = {
    store: useDocumentStore,
  };
}

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

// React.StrictMode is intentionally OFF in dev for this app: Tiptap's
// useEditor reuses one editor instance and StrictMode's double-invoke of
// effects causes spurious "update during render" warnings under Tiptap's
// internal forceUpdate. The real lifecycle is single-instance.
ReactDOM.createRoot(root).render(<App />);
