import { expect, test } from "@playwright/test";

test("a full practice interview produces a report and shows up in progress", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Practise the interview out loud");

  await page.getByText("My own questions").click();
  await page.getByRole("textbox").fill("Tell me about a team project.\nWhy this company?");
  await page.getByText("Read each question aloud").click();
  await page.getByText("Review what I said and ask follow-up questions").click();
  await page.getByRole("button", { name: "Start interview" }).click();

  await expect(page.getByRole("heading", { name: "Tell me about a team project." })).toBeVisible();
  const startButton = page.getByRole("button", { name: "Start answering" });
  await expect(startButton).toBeEnabled();
  await startButton.click();
  await expect(page.getByText("Recording")).toBeVisible();
  await page.waitForTimeout(6000);
  await page.getByRole("button", { name: "Finish answer" }).click();

  await expect(page.getByRole("heading", { name: "Why this company?" })).toBeVisible();
  await page.getByRole("button", { name: "Skip question" }).click();

  await expect(page.getByRole("heading", { name: /practice/ })).toBeVisible();
  await expect(page.locator("mark.filler").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".answer video")).toHaveCount(1);
  // Eye contact (mock tracker: a two-second glance away from 2 s to 4 s).
  await expect(page.locator(".metric", { hasText: "Eye contact" })).toBeVisible();
  await expect(page.locator(".gaze-away")).toHaveCount(1);
  await expect(page.getByText(/Saved to this browser/)).toBeVisible();
  const fillers = await page.locator(".answer mark.filler").allTextContents();
  expect(fillers.map((f) => f.toLowerCase())).toEqual(["um", "like", "you know"]);

  await page.getByRole("button", { name: "Progress" }).first().click();
  await expect(page.getByRole("heading", { name: "Your progress" })).toBeVisible();
  await expect(page.locator(".sessions tbody tr")).toHaveCount(1);
});

test("the interview explains what to do without a microphone", async ({ browser }) => {
  const context = await browser.newContext({ permissions: [] });
  const page = await context.newPage();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start interview" }).click();
  await expect(page.getByRole("alert")).toContainText("needs your microphone");
  await context.close();
});

test("the AI interviewer asks a follow-up and leaves notes", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Behavioural").click();
  await page.getByText("Read each question aloud").click();
  await page.getByRole("button", { name: "Start interview" }).click();

  await expect(page.getByText("AI interviewer ready")).toBeVisible();
  await page.getByRole("button", { name: "Start answering" }).click();
  await page.waitForTimeout(6000);
  await page.getByRole("button", { name: "Finish answer" }).click();

  // The interviewer reads the answer, then asks about it.
  await expect(
    page.getByRole("heading", { name: "How did you decide how to split the work between teammates?" }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Follow-up to question 1 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Start answering" }).click();
  await page.waitForTimeout(6000);
  await page.getByRole("button", { name: "Finish answer" }).click();

  // A follow-up never gets its own follow-up: question 2 comes next.
  await expect(page.getByText("Question 2 of 3")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "End interview" }).click();

  await expect(page.getByText("AI follow-up question")).toBeVisible();
  const notes = page.locator(".interviewer").first();
  await expect(notes).toBeVisible({ timeout: 20_000 });
  await expect(notes.locator(".rubric li.covered")).toHaveCount(3);
  await expect(notes.locator(".rubric li.missing .rubric-label")).toHaveText("Task");
  await expect(notes.locator("q").first()).toHaveText("in my second year I led a team project");
});
