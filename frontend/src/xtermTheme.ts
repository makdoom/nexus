import type { ITheme } from "@xterm/xterm";

// The Signal xterm.js theme mapping from design-system/nexus/MASTER.md.
// Per ADR-0001 the terminal surface is themed through xterm options only —
// never with component classes.
export const xtermTheme: ITheme = {
  background: "#0f0f13",
  foreground: "#d4d4dc",
  cursor: "#a78bfa",
  cursorAccent: "#0c0c0f",
  selectionBackground: "rgba(139, 92, 246, 0.28)",
  black: "#0f0f13",
  red: "#f87171",
  green: "#34d399",
  yellow: "#facc15",
  blue: "#60a5fa",
  magenta: "#a78bfa",
  cyan: "#22d3ee",
  white: "#f4f4f6",
  brightBlack: "#6b6b7d",
  brightRed: "#fca5a5",
  brightGreen: "#6ee7b7",
  brightYellow: "#fde047",
  brightBlue: "#93c5fd",
  brightMagenta: "#c4b5fd",
  brightCyan: "#67e8f9",
  brightWhite: "#ffffff",
};
