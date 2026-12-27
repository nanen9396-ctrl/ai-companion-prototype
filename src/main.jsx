import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import { registerPwa } from "./pwa.js";
import "./styles.css";
import "./living-house.css";

registerPwa();

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
