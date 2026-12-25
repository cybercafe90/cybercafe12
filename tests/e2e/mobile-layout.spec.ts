import { expect, test } from "@playwright/test";

const publicRoutes = [
  "/",
  "/services",
  "/services/insurance",
  "/challan",
  "/insurance",
  "/apply",
  "/track",
  "/dashboard",
  "/contact",
  "/privacy",
  "/terms",
  "/pay",
  "/admin/login",
  "/grievance",
  "/insurance/admin",
];

test("all public and restricted portal routes avoid horizontal overflow", async ({ page }) => {
  for (const route of publicRoutes) {
    await page.goto(route);
    await expect(page.locator("body")).toBeVisible();
    const dimensions = await page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      const offenders = [...document.querySelectorAll("body *")]
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            tag: element.tagName.toLowerCase(),
            className: typeof element.className === "string" ? element.className : "",
            id: element.id,
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            width: Math.round(rect.width),
            position: style.position,
            overflowX: style.overflowX,
          };
        })
        .filter((element) => element.right > viewport + 1 || element.left < -1)
        .sort((a, b) => b.right - a.right)
        .slice(0, 12);
      return {
        viewport,
        document: document.documentElement.scrollWidth,
        offenders,
      };
    });
    expect(
      dimensions.document,
      `Unexpected horizontal overflow on ${route}: ${dimensions.document}px > ${dimensions.viewport}px; offenders=${JSON.stringify(dimensions.offenders)}`,
    ).toBeLessThanOrEqual(dimensions.viewport);
  }
});

test("WhatsApp and Ask Assistant remain independently clickable on opposite sides", async ({ page }) => {
  await page.goto("/");
  const whatsapp = page.locator(".floating-whatsapp");
  const assistant = page.locator(".customer-chat-launcher");
  await expect(whatsapp).toBeVisible();
  await expect(assistant).toBeVisible();

  const assertOppositeEdges = async () => {
    const positions = await page.evaluate(() => {
      const wa = document.querySelector(".floating-whatsapp")?.getBoundingClientRect();
      const chat = document.querySelector(".customer-chat-launcher")?.getBoundingClientRect();
      return {
        viewportWidth: window.innerWidth,
        whatsapp: wa ? { left: wa.left, right: wa.right } : null,
        assistant: chat ? { left: chat.left, right: chat.right } : null,
      };
    });
    expect(positions.whatsapp).not.toBeNull();
    expect(positions.assistant).not.toBeNull();
    expect(positions.whatsapp!.left).toBeLessThan(positions.viewportWidth / 2);
    expect(positions.assistant!.right).toBeGreaterThan(positions.viewportWidth / 2);
    expect(positions.whatsapp!.right).toBeLessThan(positions.assistant!.left);
  };

  await assertOppositeEdges();
  await assistant.click();
  await expect(page.getByRole("dialog", { name: "BABA'S CYBER CAFE customer assistant" })).toBeVisible();
  const chatInput = page.getByRole("textbox", { name: "Ask about BABA'S CYBER CAFE services" });
  await expect(chatInput).toBeVisible();
  await chatInput.fill("What services do you offer?");
  await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled();
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("What services do you offer?")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Close customer assistant" }).click();
  await assertOppositeEdges();
  await assistant.click();
  await expect(page.getByRole("dialog", { name: "BABA'S CYBER CAFE customer assistant" })).toBeVisible();
});
