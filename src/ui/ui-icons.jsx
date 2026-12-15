// Menu icons (R25): Lucide (https://lucide.dev, ISC licence), via lucide-react. Credits: assets/CREDITS-ui.md.
import React from "react";
import { Globe, Crosshair, MonitorCog, Volume2, Camera, CloudSun, Keyboard, User, Play, RotateCcw, Flag, Undo2, Users, Radio, Copy, Check, LogOut } from "lucide-react";

export const TAB_ICONS = { online: Globe, loadout: Crosshair, graphics: MonitorCog, audio: Volume2, display: Camera, world: CloudSun, controls: Keyboard, character: User };
export const UiIcon = { Play, RotateCcw, Flag, Undo2, Users, Radio, Copy, Check, LogOut };
// one size and stroke for every icon in the menus
export function Ico({ as: C, size = 16, style }) {
  return C ? <C size={size} strokeWidth={1.75} style={{ flexShrink: 0, display: "block", ...style }} aria-hidden="true" /> : null;
}
