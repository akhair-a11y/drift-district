import React from "react";
import "@fontsource-variable/inter";   // R25: Inter (SIL OFL 1.1), self-hosted; credits in assets/CREDITS-ui.md
import { createRoot } from "react-dom/client";
import DriftDistrict from "./DriftDistrict.jsx";
import "./ui/touch-controls.js";   // R26: phone-only touch controls (does nothing on desktop)
import "./ui/job-board.jsx";   // 37.2: the job board (O) and contact calls; its own root and key listener
import "./game/tutorial.js";   // 40.5: first-time tips for a new signed-in account (its own card on the left)

createRoot(document.getElementById("root")).render(<DriftDistrict />);
