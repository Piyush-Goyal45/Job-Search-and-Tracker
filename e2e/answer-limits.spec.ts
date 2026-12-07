import { expect, test } from "@playwright/test";
import { answerLimit, DEFAULT_ANSWER_LIMIT } from "../src/lib/answer-limits";

test("AI answers use the strictest form or question character limit", () => {
  expect(answerLimit("Why this role?")).toBe(DEFAULT_ANSWER_LIMIT);
  expect(answerLimit("Why us? (max 300 characters)", 240)).toBe(240);
  expect(answerLimit("Why us? (max 150 characters)", 240)).toBe(150);
  expect(answerLimit("Why us? Answer in under 20 chars.")).toBe(19);
  expect(answerLimit("Share a story. 250-character limit.")).toBe(250);
  expect(answerLimit("Why do you want to join? (80 characters)")).toBe(80);
  expect(answerLimit("Describe your work. Limit: 1,000 characters.")).toBe(1000);
  expect(answerLimit("Describe your work in 100–200 characters.")).toBe(200);
  expect(answerLimit("Why this role? Character limit: 60. Max 100 characters.")).toBe(60);
  expect(answerLimit("Give an example from the past 20 days (max 25 words).")).toBe(DEFAULT_ANSWER_LIMIT);
  expect(answerLimit("Reply in less than 1 character.")).toBe(0);
  expect(answerLimit("Years of experience?", 1)).toBe(1);
  expect(answerLimit("Do not fill this field", 0)).toBe(0);
});
