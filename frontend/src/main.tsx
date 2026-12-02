import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./design-system/tokens.css";
import "./design-system/typography.css";
import "./design-system/motion.css";
import "./design-system/base.css";
import "./marketing/marketing.css";
import "./workspace/workspace.css";

import { App } from "./app/App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
