import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Eigene Theme-Tokens bekannt machen, sonst hält tailwind-merge `text-figure`
// für eine Textfarbe und entfernt es neben z. B. `text-brand` (ADR 0005)
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["figure"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
