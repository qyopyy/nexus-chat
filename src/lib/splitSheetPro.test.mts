import assert from "node:assert/strict";
import test from "node:test";
import { emptyPerson, emptySheet, evenSplit, payouts, shareTotal, sheetToCsv, sheetToText, validateSheet } from "./splitSheetPro.ts";

test("shareTotal rounds to one decimal", () => {
  const people = [emptyPerson(), emptyPerson(), emptyPerson()];
  people[0].share = 33.3;
  people[1].share = 33.3;
  people[2].share = 33.4;
  assert.equal(shareTotal(people), 100);
});

test("validateSheet flags a sheet that does not total 100", () => {
  const sheet = emptySheet();
  sheet.title = "Song";
  sheet.people[0].name = "A";
  sheet.people[0].share = 60;
  sheet.people[1].name = "B";
  sheet.people[1].share = 30;
  const issues = validateSheet(sheet);
  assert.ok(issues.some((i) => i.message.includes("90%")));
});

test("validateSheet passes a complete sheet", () => {
  const sheet = emptySheet();
  sheet.title = "Song";
  sheet.people[0].name = "A";
  sheet.people[0].share = 50;
  sheet.people[1].name = "B";
  sheet.people[1].share = 50;
  assert.deepEqual(validateSheet(sheet), []);
});

test("evenSplit totals exactly 100 for 3 people", () => {
  const out = evenSplit([emptyPerson(), emptyPerson(), emptyPerson()]);
  assert.equal(shareTotal(out), 100);
});

test("payouts split money by share", () => {
  const sheet = emptySheet();
  sheet.people[0].share = 75;
  sheet.people[1].share = 25;
  const rows = payouts(sheet, 1000);
  assert.equal(rows[0].amount, 750);
  assert.equal(rows[1].amount, 250);
});

test("exports include names, shares and signature lines", () => {
  const sheet = emptySheet();
  sheet.title = "Midnight Drive";
  sheet.people[0].name = "Martin";
  sheet.people[0].share = 100;
  sheet.people = [sheet.people[0]];
  const text = sheetToText(sheet);
  assert.ok(text.includes("SPLIT SHEET — Midnight Drive"));
  assert.ok(text.includes("Signatures:"));
  const csv = sheetToCsv(sheet);
  assert.ok(csv.split("\n").length === 2);
  assert.ok(csv.includes("Martin"));
});
