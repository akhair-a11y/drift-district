import React from "react";
import { createRoot } from "react-dom/client";
import DriftDistrict from "./DriftDistrict.jsx";
import "./ui/touch-controls.js";   // R26: phone-only touch controls (does nothing on desktop)

createRoot(document.getElementById("root")).render(<DriftDistrict />);
