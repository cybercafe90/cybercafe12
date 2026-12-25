import { expect, test } from "@playwright/test";

test("Smart Shop QR routes resolve and public profiles fail closed", async ({ page }) => {
  await page.goto("/smart-shop-qr");
  await expect(page).toHaveURL(/\/smart-shop-qr$/);
  await expect(page.locator(".smartqr-brand")).toBeVisible();
  await expect(page.getByRole("link", { name: "Main portal" })).toHaveAttribute("href", "/");

  await page.goto("/shop/this-shop-does-not-exist");
  await expect(page.getByRole("heading", { name: "Shop not found" })).toBeVisible();
  await expect(page.getByText(/may be unavailable or the shop is not currently published/i)).toBeVisible();

  await page.goto("/admin/smart-shop-qr");
  await expect(page).toHaveURL(/\/admin\/smart-shop-qr$/);
  await expect(page.getByRole("heading", { name: "Smart Shop QR Admin" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open owner sign-in" })).toHaveAttribute("href", "/admin/login");
});
