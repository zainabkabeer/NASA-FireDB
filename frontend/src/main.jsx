import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App.jsx";
import "./index.css";
import { applyTheme, loadPreferences } from "./services/preferences";

// Apply the stored theme before the first paint to avoid a theme flash.
applyTheme(loadPreferences().theme);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
