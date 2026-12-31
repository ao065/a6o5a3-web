import { expect, test, type Page } from "@playwright/test";

const uniqueBody = (label: string) =>
  `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const activePosts = (page: Page) => page.locator("section[aria-labelledby='posts-heading'] li");

const trashedPosts = (page: Page) => page.locator("section[aria-labelledby='trash-heading'] li");

test.describe("chiraura", () => {
  test("creates, shows on the feed and permalink, then deletes and restores a text post", async ({
    page,
  }) => {
    const body = uniqueBody("public");

    await page.goto("/admin/chiraura");
    await page.getByLabel("本文").fill(body);
    await page.getByRole("button", { name: "投稿する" }).click();

    await expect(page).toHaveURL(/\/chiraura$/);
    const article = page.locator("article", { hasText: body });
    await expect(article).toBeVisible();

    // permalink
    await article.locator("footer a").click();
    await expect(page).toHaveURL(/\/chiraura\/[A-Za-z0-9_-]+$/);
    await expect(page.locator("article .body")).toHaveText(body);

    // soft delete
    await page.goto("/admin/chiraura");
    const item = activePosts(page).filter({ hasText: body });
    await expect(item).toHaveCount(1);
    await item.getByRole("button", { name: "削除" }).click();
    await expect(activePosts(page).filter({ hasText: body })).toHaveCount(0);

    // no longer public
    await page.goto("/chiraura");
    await expect(page.locator("article", { hasText: body })).toHaveCount(0);

    // restore from trash
    await page.goto("/admin/chiraura");
    const trashed = trashedPosts(page).filter({ hasText: body });
    await expect(trashed).toHaveCount(1);
    await trashed.getByRole("button", { name: "元に戻す" }).click();
    await expect(trashedPosts(page).filter({ hasText: body })).toHaveCount(0);
    await expect(activePosts(page).filter({ hasText: body })).toHaveCount(1);

    await page.goto("/chiraura");
    await expect(page.locator("article", { hasText: body })).toBeVisible();
  });

  test("converts an uploaded image to WebP, serves it publicly and keeps private posts out of the public area", async ({
    page,
  }) => {
    const body = uniqueBody("private-image");

    await page.goto("/admin/chiraura");
    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 1200;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no 2d context");
      context.fillStyle = "#336699";
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });

    await page.getByLabel("本文").fill(body);
    await page.getByRole("radio", { name: "非公開" }).check();
    await page.locator("#images").setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from(pngBase64, "base64"),
    });
    await page.getByRole("button", { name: "投稿する" }).click();

    await expect(page).toHaveURL(/\/admin\/chiraura\?posted=1$/);
    const item = activePosts(page).filter({ hasText: body });
    await expect(item).toHaveCount(1);
    const adminImageUrl = await item.locator("img").getAttribute("src");
    expect(adminImageUrl).toMatch(/^\/admin\/chiraura\/images\/[A-Za-z0-9_-]+$/);

    // admin image route works and is not cached by shared caches
    const adminImage = await page.request.get(adminImageUrl!);
    expect(adminImage.status()).toBe(200);
    expect(adminImage.headers()["content-type"]).toBe("image/webp");
    expect(adminImage.headers()["cache-control"]).toBe("private, no-store");

    // the same image id must not be served through the public route
    const publicImageUrl = adminImageUrl!.replace("/admin/chiraura/images/", "/chiraura/images/");
    const publicImage = await page.request.get(publicImageUrl);
    expect(publicImage.status()).toBe(404);

    // private post is absent from the public feed
    await page.goto("/chiraura");
    await expect(page.locator("article", { hasText: body })).toHaveCount(0);
  });

  test("converts a large PNG to a 1600px WebP and serves it with no-cache + ETag", async ({
    page,
  }) => {
    const body = uniqueBody("public-image");

    await page.goto("/admin/chiraura");
    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 1200;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no 2d context");
      context.fillStyle = "#996633";
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });

    await page.getByLabel("本文").fill(body);
    await page.locator("#images").setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from(pngBase64, "base64"),
    });
    await page.getByRole("button", { name: "投稿する" }).click();

    await expect(page).toHaveURL(/\/chiraura$/);
    const article = page.locator("article", { hasText: body });
    const img = article.locator("img");
    await expect(img).toBeVisible();
    expect(await img.getAttribute("width")).toBe("1600");
    expect(await img.getAttribute("height")).toBe("800");

    const src = await img.getAttribute("src");
    const response = await page.request.get(src!);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/webp");
    expect(response.headers()["cache-control"]).toBe("public, no-cache");
    const etag = response.headers()["etag"];
    expect(etag).toBeTruthy();

    const notModified = await page.request.get(src!, { headers: { "If-None-Match": etag } });
    expect(notModified.status()).toBe(304);
  });

  test("rejects non-WebP uploads and empty bodies", async ({ page }) => {
    await page.goto("/admin/chiraura");

    const empty = await page.request.post("/admin/chiraura?/create", {
      multipart: { body: "   ", visibility: "public" },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(empty.status()).toBe(400);
    const emptyResult = await empty.json();
    expect(emptyResult.type).toBe("failure");
    expect(JSON.stringify(emptyResult.data)).toContain("本文を入力してください");

    const notWebp = await page.request.post("/admin/chiraura?/create", {
      multipart: {
        body: uniqueBody("bad-image"),
        visibility: "public",
        images: {
          name: "fake.webp",
          mimeType: "image/webp",
          buffer: Buffer.from("this is not a webp file"),
        },
      },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(notWebp.status()).toBe(400);
    const badResult = await notWebp.json();
    expect(badResult.type).toBe("failure");
    expect(JSON.stringify(badResult.data)).toContain("画像を検証できませんでした");
  });
});
