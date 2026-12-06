import { test, expect, text, routes } from "./fixtures"

test("the public landing switches locale and links to sign-up", async ({ page }) => {
  await page.goto("/")
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/$/)
  await page.getByRole("button", { name: new RegExp(text("locale.label")) }).click()
  await page.getByRole("menuitemradio", { name: text("locale.name.es"), exact: true }).click()
  await expect(page).toHaveURL(/\/es$/)
  await expect(page.getByRole("link", { name: text("nav.sign_in", {}, "es"), exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.locator("html")).toHaveAttribute("lang", "es")
  await page
    .getByRole("link", { name: text("nav.sign_up", {}, "es"), exact: true })
    .first()
    .click()
  await expect(page).toHaveURL(/\/registration\/new/)
})

/** The Googlebot group of robots.txt as [allow, path prefix] rules. */
function googlebotRules(robots: string): [boolean, string][] {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = []
  let current: (typeof groups)[number] | null = null
  for (const line of robots.split("\n")) {
    const [field = "", ...rest] = line.split(":")
    const value = rest.join(":").trim()
    const key = field.trim().toLowerCase()
    if (key === "user-agent") {
      if (!current || current.rules.length) groups.push((current = { agents: [], rules: [] }))
      current.agents.push(value)
    } else if (current && (key === "allow" || key === "disallow") && value) {
      current.rules.push([key === "allow", value])
    }
  }
  const group =
    groups.find((entry) => entry.agents.includes("Googlebot")) ?? groups.find((entry) => entry.agents.includes("*"))
  if (!group) throw new Error("robots.txt has no Googlebot group")
  return group.rules
}
/** Google's matching: the longest matching rule wins; on a tie, Allow wins. */
function allowed(rules: [boolean, string][], path: string) {
  let best: [boolean, string] = [true, ""]
  for (const rule of rules)
    if (path.startsWith(rule[1]) && (rule[1].length > best[1].length || (rule[1].length === best[1].length && rule[0])))
      best = rule
  return best[0]
}

test("a crawler that obeys robots.txt for API calls renders the public pages", async ({ page, api, admin }) => {
  await api.call(
    routes.apiV1AdminLegalDocumentsVersions.create("privacy"),
    {
      titles: { en: "Crawler privacy", es: "Privacidad del rastreador" },
      bodies: { en: "Plain privacy text.", es: "Texto de privacidad." },
      note: "Crawler check",
      publish: true,
    },
    admin.token,
  )
  const robots = await api.context.get("/robots.txt")
  expect(robots.ok()).toBeTruthy()
  const rules = googlebotRules(await robots.text())
  const blocked: string[] = []
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (allowed(rules, path)) return route.continue()
    blocked.push(`${route.request().method()} ${path}`)
    return route.abort("blockedbyclient")
  })
  // "/es" last: visiting it remembers Spanish for the unprefixed pages.
  for (const [path, heading] of [
    ["/legal/privacy", "Crawler privacy"],
    ["/", text("home.hero.title")],
    ["/es", text("home.hero.title", {}, "es")],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible()
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0)
  }
  // The page-view write stays blocked; nothing else a public page needs is.
  expect(blocked.every((request) => request.startsWith("POST /api/v1/events"))).toBe(true)
})
