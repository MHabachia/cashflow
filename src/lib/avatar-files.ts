import fs from "node:fs";
import path from "node:path";

const AVATAR_URL_PREFIX = "/api/profile/avatar/";

/** Pfad der Profilbild-Datei zu `user.image`, oder `null`, wenn es kein hochgeladenes Bild ist. */
export function avatarFilePath(image: string | null | undefined): string | null {
  if (!image?.startsWith(AVATAR_URL_PREFIX)) return null;
  const filename = path.basename(image);
  if (!filename || filename === "." || filename === "..") return null;
  const uploadsRoot = path.resolve(process.env.UPLOADS_DIR || "./data/uploads");
  return path.join(uploadsRoot, "avatars", filename);
}

/** Löscht ein hochgeladenes Profilbild; Fehler (z. B. Datei schon weg) werden ignoriert. */
export function removeAvatarFile(image: string | null | undefined): void {
  const filePath = avatarFilePath(image);
  if (!filePath) return;
  try {
    fs.rmSync(filePath, { force: true });
  } catch {
    // Datei nicht erreichbar
  }
}
