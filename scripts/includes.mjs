// Stitches the game's feature files (src/game/*.js) into src/DriftDistrict.jsx wherever a line reads
//   // @include ./game/<file>.js
// They're plain text includes, so every feature shares the one game scope.
import fs from "fs";
import path from "path";

export const INCLUDE_RE = /^[ \t]*\/\/ @include (\S+)[ \t]*$/gm;

export function inlineIncludes(code, dir, onFile) {
  return code.replace(INCLUDE_RE, (_, rel) => {
    const file = path.resolve(dir, rel);
    if (onFile) onFile(file);
    return fs.readFileSync(file, "utf8").replace(/\n$/, "");
  });
}

// vite plugin
export function gameIncludes() {
  return {
    name: "game-includes",
    enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("DriftDistrict.jsx")) return null;
      return { code: inlineIncludes(code, path.dirname(id), (f) => this.addWatchFile(f)), map: null };
    },
  };
}
