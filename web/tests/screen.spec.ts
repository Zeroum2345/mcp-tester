import { type Page, expect, test } from "@playwright/test";
import { wordDiff } from "../src/components/wordDiff";

const STATES = {
  Improved: "Improved",
  "Got worse": "Got worse",
  "Too close": "Inconclusive",
  "Too few tasks": "Inconclusive",
  "Missing answers": "Inconclusive",
  "No answers yet": "Inconclusive",
};

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const path of ["/", "/design.html"]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} opens cleanly in ${colorScheme}`, async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
      page.on("requestfailed", (request) => problems.push(request.url()));
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      await expect(page.locator(".verdict").first()).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect(problems).toEqual([]);
    });
  }
}

test("the page never scrolls sideways while the font loads", async ({ page }) => {
  await page.route("**/*.woff2", (route) => route.abort());
  await page.goto("/");
  // Stands for the widest substitute fonts, so the test does not depend on the computer's own.
  await page.addStyleTag({ content: ".verdict { letter-spacing: 0.1em !important }" });
  expect(await page.locator(".verdict").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("every color pair has enough contrast in both themes", async ({ page }) => {
  await page.goto("/design.html");
  await expect(page.locator("[data-ratio]").first()).toBeVisible();
  const pairs = await page.locator("[data-ratio]").evaluateAll((all) =>
    all.map((e) => ({
      name: e.closest(".strip")!.querySelector("small")!.textContent,
      ratio: Number(e.getAttribute("data-ratio")),
      least: Number(e.getAttribute("data-least")),
    })),
  );
  expect(pairs).toHaveLength(28);
  // The dark half must really be dark, not a copy of the light one.
  expect(pairs.slice(14).map((p) => p.ratio)).not.toEqual(pairs.slice(0, 14).map((p) => p.ratio));
  expect(pairs.filter((p) => !(p.ratio >= p.least))).toEqual([]);
});

test("every state shows its verdict and fits the screen", async ({ page }) => {
  await page.goto("/design.html");
  for (const [state, verdict] of Object.entries(STATES)) {
    await page.getByRole("button", { name: state, exact: true }).first().click();
    await expect(page.locator(".verdict")).toHaveText(verdict);
    expect(await overflow(page), state).toBeLessThanOrEqual(0);
  }
});

test("picking a model changes the whole page and its address", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /qwen3:1.7b/ }).click();
  await expect(page.getByRole("heading", { name: "14 tasks got worse" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /qwen3:1.7b/ })).toHaveAttribute("aria-pressed", "true");
});

test("the words that changed are marked, and the texts stay whole", () => {
  const { a, b } = wordDiff("Read a file as text.", "Read one file as plain text.");
  const only = (parts: typeof a) => parts.filter((p) => p.changed).map((p) => p.text.trim());
  expect(only(a)).toEqual(["a"]);
  expect(only(b)).toEqual(["one", "plain"]);
  expect(b.map((p) => p.text).join("")).toBe("Read one file as plain text.");
});

test("the squares move from A to B", async ({ page }) => {
  await page.goto("/");
  const square = page.locator(".dot.better").first();
  const spot = () => square.evaluate((e) => getComputedStyle(e).translate);
  const before = await spot();
  await page.locator(".switch").first().scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: /B, new/ }).first().click();
  await expect.poll(spot).not.toBe(before);
});

test("reduced motion goes straight to the result", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /B, new/ }).first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".interval").first()).toBeVisible();
  // Only the heap's own animations: nothing may be running.
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("a missing result file is explained", async ({ page }) => {
  await page.route("**/result.json", (route) => route.fulfill({ status: 404 }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "No result to show" })).toBeVisible();
});
