import { test, expect, type Page } from "@playwright/test";

/**
 * Seite aufrufen und warten, bis die Skripte geladen sind. Jeder Test startet
 * mit leerem Cache; Eingaben vor der Hydration setzt React sonst zurück.
 */
async function gotoReady(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

test.describe("Cashflow PWA – UI & End-to-End Tests", () => {
  test("1. Healthcheck-Endpunkt (/api/health) und PWA-Manifest (/manifest.webmanifest) sind erreichbar", async ({
    request,
  }) => {
    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBeTruthy();
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe("ok");
    expect(healthJson.database).toBe("connected");

    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.ok()).toBeTruthy();
    const manifestJson = await manifestRes.json();
    expect(manifestJson.display).toBe("standalone");
  });

  // Prüft die Anmeldung selbst, daher ohne gespeicherte Sitzung
  test.describe("ohne Sitzung", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("2. Login, Dashboard, Schnellerfassung (Variable Vorlage & Neueintrag), Fixkosten & Admin-Panel", async ({
      page,
    }) => {
      // Unauthentifizierter Aufruf leitet auf /login weiter
      await page.goto("/");
      await expect(page).toHaveURL(/\/login/);
      await page.waitForLoadState("domcontentloaded");

      // Login mit Seed-Admin
      await page.fill('input[type="email"]', "admin@kosten.local");
      await page.fill('input[type="password"]', "AdminPassword123!");
      await page.click('button[type="submit"]');

      // Dashboard lädt mit aktuellem Monat, Fixkosten & Variablen Kosten (erhöhter Timeout für CI-Runner)
      await expect(page).toHaveURL("/", { timeout: 15000 });
      await expect(page.getByText("Budgets").first()).toBeVisible();
      await expect(
        // Nur sichtbare Treffer: Die Seitenleiste (am Handy versteckt) enthält auch „Fixkosten“
        page.getByText("Fixkosten", { exact: true }).filter({ visible: true }).first()
      ).toBeVisible();
      await expect(
        page.getByText("Ausgaben", { exact: true }).filter({ visible: true }).first()
      ).toBeVisible();

      // Schnellerfassung über den großen "+"-Button in der Bottom-Navigation öffnen
      await page.click('button[aria-label="Buchung erfassen"]');
      await expect(
        page.getByText("Vorlagen", { exact: true })
      ).toBeVisible();

      // 1-Tap-Vorlage "Bäcker & Kaffee" antippen und speichern
      await page.click('button:has-text("Bäcker & Kaffee")');
      await page.click('button:has-text("Jetzt speichern")');

      // Navigation zu Einträgen (/transactions)
      // Nur den sichtbaren Link (Kopf-Navigation ist auf dem Handy per CSS ausgeblendet)
      await page.locator('a[href="/transactions"]:visible').first().click();
      await expect(page).toHaveURL(/\/transactions/);
      await expect(page.getByText("Bäcker & Kaffee").first()).toBeVisible();

      // Navigation zu Monatlichen Fixkosten (/recurring)
      // Nur den sichtbaren Link (Kopf-Navigation ist auf dem Handy per CSS ausgeblendet)
      await page.locator('a[href="/recurring"]:visible').first().click();
      await expect(page).toHaveURL(/\/recurring/);
      await expect(page.getByRole("heading", { name: "Fixkosten und feste Einnahmen" })).toBeVisible();
      await expect(page.getByText("Warmmiete Wohnung")).toBeVisible();
      await expect(page.getByRole("button", { name: "Einnahme", exact: true })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Feste Einnahmen", exact: true })
      ).toBeVisible();

      // Navigation zum dedizierten Banking-Hub (/banking) über Bottom-Nav
      // Nur den sichtbaren Link (Kopf-Navigation ist auf dem Handy per CSS ausgeblendet)
      await page.locator('a[href="/banking"]:visible').first().click();
      await expect(page).toHaveURL(/\/banking/);
      await expect(page.getByRole("heading", { name: "Konten", exact: true })).toBeVisible();
      await expect(page.getByText(/^Gesamt · \d+ Konten?$/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Bank verbinden" }).first()).toBeVisible();

      // Modal zum Verbinden einer Bank öffnen
      await page.getByRole("button", { name: "Bank verbinden" }).first().click();
      await expect(
        page.getByPlaceholder("Bankname suchen")
      ).toBeVisible();
      // Nur sichtbare Treffer: „ING“ steckt sonst auch in „Bank·ing“ der (auf dem Handy versteckten) Kopf-Navigation
      await expect(page.getByText(/^ING\b/).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText("C24 Bank").filter({ visible: true }).first()).toBeVisible();

      // Navigation zum Admin-Panel (/admin)
      await page.goto("/admin");
      await expect(
        page.getByRole("heading", { name: "Administration", exact: true })
      ).toBeVisible();
      await expect(page.getByText("Benutzerkonten verwalten")).toBeVisible();

      // Tab-Wechsel zu Branding & App-Einstellungen im Admin-Panel
      await page.click('button:has-text("Branding & App")');
      await expect(
        page.getByRole("heading", { name: "Erscheinungsbild", exact: true })
      ).toBeVisible();

      // Info-Seite (/info) über Header-Button öffnen und Techstack + API-Routes prüfen
      // System-Info liegt im Profilmenü
      await page.click('button[aria-label="Benutzerprofil & Menü öffnen"]');
      await page.click('a[aria-label="System-Info (nur Admins)"]');
      await expect(page).toHaveURL(/\/info/);
      await expect(page.getByText("Techstack und Architektur")).toBeVisible();
      await expect(page.getByText("API-Endpunkte")).toBeVisible();
      await expect(page.getByText("GitHub Repository")).toBeVisible();
    });
  });

  test("3. Löschen in der Umsatzliste blendet die Zeile sofort aus, „Rückgängig“ holt sie zurück", async ({
    page,
  }) => {
    // Angemeldet über die gespeicherte Sitzung (auth.setup.ts)
    await gotoReady(page, "/");
    await expect(page).toHaveURL("/");

    // Eigene Buchung mit eindeutigem Text über die Vorlage anlegen
    const description = `E2E Löschtest ${Date.now()}`;
    await page.click('button[aria-label="Buchung erfassen"]');
    await page.click('button:has-text("Bäcker & Kaffee")');
    // Über das Label statt über den Platzhalter: prüft die Verknüpfung (htmlFor)
    await page.getByLabel("Beschreibung / Verwendungszweck").fill(description);
    await page.click('button:has-text("Jetzt speichern")');
    // Dialog schließt erst nach erfolgreichem Speichern
    await expect(page.getByRole("dialog", { name: "Buchung erfassen" })).toBeHidden({ timeout: 10000 });

    await gotoReady(page, "/transactions");
    // Nur sichtbare Treffer: Die Desktop-Tabelle (am Handy versteckt) steht auch im DOM
    const text = page.getByText(description, { exact: true }).filter({ visible: true }).first();
    await expect(text).toBeVisible();
    // Jede Zeile hat einen eigenen „Löschen“-Button (auf dem Handy erst nach „Aktionen anzeigen“ sichtbar);
    // „Aktionen anzeigen“ selbst verschwindet nach dem Klick und taugt nicht zum Abgrenzen der Zeile
    const row = text.locator('xpath=ancestor::div[.//button[@title="Löschen"]][1]');
    await row.getByRole("button", { name: "Aktionen anzeigen" }).click();
    await row.getByTitle("Löschen").click();

    // Sofort ausgeblendet, nicht erst nach Ablauf der 6-Sekunden-Frist
    await expect(text).toBeHidden({ timeout: 3000 });

    await page.getByRole("button", { name: "Rückgängig" }).click();
    await expect(page.getByText(description, { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 3000 });
  });

  test("4. Suche und Monatsfilter der Umsatzliste laufen über die Adresse und den Server", async ({ page }) => {
    // Angemeldet über die gespeicherte Sitzung (auth.setup.ts)
    await gotoReady(page, "/");
    await expect(page).toHaveURL("/");

    // Seed-Buchung „Frischeinkauf & Getränke“ über alle Monate suchen
    await gotoReady(page, "/transactions?month=all");
    await page.fill('input[placeholder^="Suche nach"]', "frischeinkauf");
    await expect(page).toHaveURL(/q=frischeinkauf/, { timeout: 5000 });
    await expect(page.getByText("Frischeinkauf & Getränke").first()).toBeVisible();
    await expect(page.getByText("Bäcker & Kaffee")).toHaveCount(0);

    // Direkter Aufruf mit Filtern in der Adresse liefert dasselbe Ergebnis
    await gotoReady(page, "/transactions?month=all&q=frischeinkauf");
    await expect(page.getByText("Frischeinkauf & Getränke").first()).toBeVisible();
    await expect(page.getByText("Bäcker & Kaffee")).toHaveCount(0);
  });

  test("5. Dialoge: Fokus, Escape und App-Rückfrage statt Browser-confirm", async ({ page }) => {
    const browserDialogs: string[] = [];
    page.on("dialog", (d) => {
      browserDialogs.push(d.message());
      void d.dismiss();
    });
    // Angemeldet über die gespeicherte Sitzung (auth.setup.ts)
    await gotoReady(page, "/");
    await expect(page).toHaveURL("/");

    // Dialog: Fokus im Dialog, Escape schließt, Fokus zurück auf dem Auslöser
    const trigger = page
      .getByRole("navigation", { name: "Hauptnavigation" })
      .filter({ visible: true })
      .getByRole("button", { name: "Mehr" });
    await trigger.click();
    const sheet = page.getByRole("dialog", { name: "Mehr" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect.poll(() => sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();

    // Rückfrage beim Löschen eines Sparziels im App-Dialog (Sparziele liegen unter Konten)
    await gotoReady(page, "/banking");
    const goalName = `E2E Ziel ${Date.now()}`;
    await page.getByRole("button", { name: "Ziel anlegen" }).click();
    await page.fill('input[placeholder^="z. B. Notgroschen"]', goalName);
    await page.fill('input[placeholder="3.000,00"]', "500");
    await page.getByRole("button", { name: "Anlegen", exact: true }).click();
    await expect(page.getByText(goalName)).toBeVisible();

    const confirmDialog = page.getByRole("dialog", { name: "Sparziel löschen?" });
    await page.getByRole("button", { name: `${goalName} löschen` }).click();
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Abbrechen" }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(page.getByText(goalName)).toBeVisible();

    await page.getByRole("button", { name: `${goalName} löschen` }).click();
    await confirmDialog.getByRole("button", { name: "Löschen", exact: true }).click();
    await expect(confirmDialog).toBeHidden();
    // Meldung zuerst prüfen: Zeigt bei einem Fehlschlag, ob der Server gelöscht hat
    await expect(page.getByText("Sparziel gelöscht.")).toBeVisible();
    await expect(page.getByText(goalName)).toBeHidden({ timeout: 10000 });
    expect(browserDialogs).toEqual([]);
  });

  test("7. Erster Besuch: Das Einrichten des Service Workers lädt die Seite nicht neu", async ({ page }) => {
    // Jeder Test hat einen frischen Browser-Kontext, der Service Worker wird hier also neu eingerichtet
    const documentLoads: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "document" && request.frame() === page.mainFrame()) {
        documentLoads.push(request.url());
      }
    });
    await page.goto("/transactions?month=all");
    // Ein Neuladen würde diese Markierung verwerfen
    await page.evaluate(() => {
      (window as unknown as { __firstVisitMarker?: boolean }).__firstVisitMarker = true;
    });

    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15000 });
    // Kurz warten, damit ein durch controllerchange ausgelöstes Neuladen sichtbar würde
    await page.waitForTimeout(1500);

    const markerKept = await page.evaluate(
      () => (window as unknown as { __firstVisitMarker?: boolean }).__firstVisitMarker === true
    );
    expect(markerKept).toBe(true);
    expect(documentLoads).toHaveLength(1);
  });

  // Ohne Service Worker: Von ihm bediente Skripte ließen sich nicht verzögern
  test("8. Admin legt einen Benutzer an und bleibt selbst angemeldet", async ({ page, browser }) => {
    const email = `e2e-${Date.now()}@kosten.local`;
    const password = "E2E-Testpasswort-125";

    await gotoReady(page, "/admin");
    await page.getByRole("button", { name: "Benutzer anlegen" }).click();
    await page.getByLabel("Name", { exact: true }).fill("E2E Benutzer");
    await page.getByLabel("E-Mail-Adresse").fill(email);
    await page.getByLabel(/Initiales Passwort/).fill(password);
    await page.getByRole("button", { name: /Benutzer jetzt erstellen/ }).click();
    await expect(page.getByText(/erfolgreich angelegt/)).toBeVisible({ timeout: 10000 });

    // Die Sitzung dieses Browsers gehört weiter dem Admin
    const session = await page.request.get("/api/auth/get-session").then((r) => r.json());
    expect(session?.user?.email).toBe("admin@kosten.local");
    await gotoReady(page, "/admin");
    await expect(page.getByText("Benutzerkonten verwalten")).toBeVisible();

    // Der neue Benutzer kann sich mit seinem Passwort anmelden
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      storageState: { cookies: [], origins: [] },
    });
    const other = await context.newPage();
    await gotoReady(other, "/login");
    await other.fill('input[type="email"]', email);
    await other.fill('input[type="password"]', password);
    await other.click('button[type="submit"]');
    await expect(other).toHaveURL("/", { timeout: 15000 });
    const otherSession = await other.request.get("/api/auth/get-session").then((r) => r.json());
    expect(otherSession?.user?.email).toBe(email);
    await context.close();
  });

  test("9. Untere Leiste: „Mehr“ öffnet die übrigen Bereiche", async ({ page }) => {
    await gotoReady(page, "/");
    const bar = page.getByRole("navigation", { name: "Hauptnavigation" }).filter({ visible: true });
    await expect(bar.getByRole("link", { name: "Übersicht" })).toHaveAttribute("aria-current", "page");
    await bar.getByRole("button", { name: "Mehr" }).click();
    const sheet = page.getByRole("dialog", { name: "Mehr" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("link", { name: "Kategorien" }).click();
    await expect(page).toHaveURL(/\/categories/);
    await expect(sheet).toBeHidden();
  });

  // Die Größenlimits setzt erst der Next.js-Server. Beide Dateien sind absichtlich
  // ungültig: Kommt die Datei vollständig an, lehnt die App sie mit der fachlichen
  // Meldung ab, und der Datenbestand bleibt unverändert.
  test("10. Sicherungen über 10 MB kommen vollständig an", async ({ page }) => {
    const res = await page.request.post("/api/backup", {
      multipart: {
        file: {
          name: "gross.sqlite",
          mimeType: "application/octet-stream",
          buffer: Buffer.alloc(12 * 1024 * 1024, 1),
        },
      },
    });
    expect((await res.json()).error).toContain("Ungültiges Dateiformat");
    expect(res.status()).toBe(400);
  });

  test("11. Import: Dateien über 1 MB kommen an, über 5 MB meldet der Dialog die Grenze", async ({ page }) => {
    await gotoReady(page, "/transactions?import=1");
    const dialog = page.getByRole("dialog", { name: "Kontoauszug importieren" });
    const upload = async (sizeMb: number) => {
      await dialog.locator('input[type="file"]').setInputFiles({
        name: "auszug.xml",
        mimeType: "application/xml",
        buffer: Buffer.alloc(sizeMb * 1024 * 1024, " "),
      });
      await dialog.getByRole("button", { name: "Jetzt importieren" }).click();
    };

    await upload(3);
    await expect(page.getByText("Die XML-Datei ist kein CAMT-Kontoauszug")).toBeVisible({ timeout: 15000 });
    await upload(6);
    await expect(page.getByText("Die Datei ist zu groß (höchstens 5 MB).")).toBeVisible();
  });

  test.describe("ohne Service Worker", () => {
    test.use({ serviceWorkers: "block" });

    test("6. Suche, die vor dem vollständigen Laden getippt wird, wird ausgeführt", async ({ page }) => {
      // Skripte der App verzögern, damit die Eingabe sicher vor der Hydration liegt
      await page.route("**/_next/static/chunks/**", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await route.continue();
      });
      await page.goto("/transactions?month=all", { waitUntil: "domcontentloaded" });
      await page.fill('input[placeholder^="Suche nach"]', "frischeinkauf");
      await expect(page.locator('input[placeholder^="Suche nach"]')).toHaveValue("frischeinkauf");

      // Nach der Hydration muss die schon getippte Suche greifen
      await expect(page).toHaveURL(/q=frischeinkauf/, { timeout: 15000 });
      await expect(page.getByText("Bäcker & Kaffee")).toHaveCount(0);
    });
  });
});
