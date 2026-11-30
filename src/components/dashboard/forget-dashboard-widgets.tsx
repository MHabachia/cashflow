"use client";

import { useEffect } from "react";

/** Schlüssel der Widget-Auswahl des früheren, anpassbaren Dashboards */
export const LEGACY_WIDGETS_KEY = "cashflow_dashboard_widgets_v1";

/**
 * Das Dashboard hat seit ADR 0005 eine feste Anordnung. Die gespeicherte
 * Widget-Auswahl ist wirkungslos und wird beim ersten Aufruf entfernt.
 */
export function ForgetDashboardWidgets() {
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_WIDGETS_KEY);
    } catch {
      // Speicher nicht verfügbar (privater Modus): nichts zu entfernen
    }
  }, []);
  return null;
}
