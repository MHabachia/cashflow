/** Tabs der Kategorien-Seite; per `/categories?tab=…` direkt ansteuerbar (#97). */
export const CATEGORIES_TABS = ["presets", "categories", "rules", "budgets"] as const;

export type CategoriesTab = (typeof CATEGORIES_TABS)[number];

/** Gültiger Tab aus dem URL-Parameter, sonst „Vorlagen“. */
export function parseCategoriesTab(value: string | string[] | undefined): CategoriesTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return (CATEGORIES_TABS as readonly string[]).includes(raw ?? "") ? (raw as CategoriesTab) : "presets";
}
