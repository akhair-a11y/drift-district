import React from "react";
import "@fontsource-variable/inter";   // R25: Inter (SIL OFL 1.1), self-hosted; credits in assets/CREDITS-ui.md
import { createRoot } from "react-dom/client";
import DriftDistrict from "./DriftDistrict.jsx";
import "./ui/touch-controls.js";   // R26: phone-only touch controls (does nothing on desktop)

createRoot(document.getElementById("root")).render(<DriftDistrict />);
