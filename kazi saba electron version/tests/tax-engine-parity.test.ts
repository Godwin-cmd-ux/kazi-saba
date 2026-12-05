/**
 * The offline estimate values with a copy of the website's tax engine
 * (`src/lib/finance/tax.ts`). A hand copy can drift silently, so every case in
 * `tests/fixtures/company-tax-parity.json` is run through both engines here and
 * their results, errors and snapshots must match exactly. The website suite
 * (`tests/unit/company-tax.test.ts`) still owns correctness of the figures;
 * this test owns parity between the two copies.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as desktop from "../src/desktop/tax-engine.js";
import * as website from "../../src/lib/finance/tax.js";

type TaxType = desktop.CompanyTaxType;

type FixtureCase = {
  id: string;
  name: string;
  taxType: TaxType;
  ruleKey: string;
  profile?: string;
  inputs: Record<string, unknown>;
  expect:
    | { ok: true; baseAmount: number; taxableAmount: number; estimatedAmount: number }
    | { ok: false; message: string };
};

type PeriodCase = {
  name: string;
  taxType: TaxType;
  periodStart: string;
  periodEnd: string;
  taxYearStartMonth?: number | null;
  expect: { ok: true } | { ok: false; code: string };
};

type RuleSelectionCase = {
  name: string;
  rules: string[];
  taxType: TaxType;
  periodStart: string;
  periodEnd: string;
  ruleKey?: string;
  expect: { ok: true; key: string } | { ok: false; code: string };
};

type ProfileMissingCase = {
  name: string;
  profile?: string;
  taxType?: TaxType;
  ruleKey?: string;
  expected: string[];
};

type SnapshotCase = { name: string; case: string; expectAmounts: Record<string, string> };

type Fixtures = {
  engine: { version: number; verifiedOn: string };
  keys: { inputs: string[]; checks: string[]; text: string[] };
  profiles: Record<string, desktop.CompanyTaxProfile>;
  rules: Record<string, desktop.EffectiveTaxRule>;
  cases: FixtureCase[];
  periodCases: PeriodCase[];
  ruleSelectionCases: RuleSelectionCase[];
  profileMissingCases: ProfileMissingCase[];
  snapshotCases: SnapshotCase[];
};

const fixtures = JSON.parse(
  readFileSync(new URL("../../tests/fixtures/company-tax-parity.json", import.meta.url), "utf8"),
) as Fixtures;

type Calculation = ReturnType<typeof desktop.calculateCompanyTax>;
type Outcome = { ok: true; calculation: Calculation } | { ok: false; message: string };

function profile(name = "default"): desktop.CompanyTaxProfile {
  const found = fixtures.profiles[name];
  assert.ok(found, `fixture profile ${name} exists`);
  return found;
}

function rule(key: string): desktop.EffectiveTaxRule {
  const found = fixtures.rules[key];
  assert.ok(found, `fixture rule ${key} exists`);
  return found;
}

function fixtureCase(id: string): FixtureCase {
  const found = fixtures.cases.find((item) => item.id === id);
  assert.ok(found, `fixture case ${id} exists`);
  return found;
}

function day(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function runLocally(item: FixtureCase): Outcome {
  try {
    return {
      ok: true,
      calculation: desktop.calculateCompanyTax(item.taxType, rule(item.ruleKey), profile(item.profile), item.inputs),
    };
  } catch (error) {
    return { ok: false, message: message(error) };
  }
}

function runOnServer(item: FixtureCase): Outcome {
  try {
    return {
      ok: true,
      calculation: website.calculateCompanyTax(item.taxType, rule(item.ruleKey), profile(item.profile), item.inputs),
    };
  } catch (error) {
    return { ok: false, message: message(error) };
  }
}

test("the mirror declares the same engine version, verification date and field lists as the website", () => {
  assert.equal(desktop.TAX_ENGINE_VERSION, fixtures.engine.version);
  assert.equal(website.TAX_ENGINE_VERSION, fixtures.engine.version);
  assert.equal(desktop.TAX_VERIFIED_ON, fixtures.engine.verifiedOn);
  assert.equal(website.TAX_VERIFIED_ON, fixtures.engine.verifiedOn);
  assert.deepEqual([...desktop.COMPANY_TAX_TYPES], [...website.COMPANY_TAX_TYPES]);
  assert.deepEqual([...desktop.COMPANY_TAX_INPUT_KEYS], [...website.COMPANY_TAX_INPUT_KEYS]);
  assert.deepEqual([...desktop.COMPANY_TAX_INPUT_KEYS], fixtures.keys.inputs);
  assert.deepEqual([...desktop.COMPANY_TAX_CHECK_KEYS], [...website.COMPANY_TAX_CHECK_KEYS]);
  assert.deepEqual([...desktop.COMPANY_TAX_CHECK_KEYS], fixtures.keys.checks);
  assert.deepEqual([...desktop.COMPANY_TAX_TEXT_KEYS], [...website.COMPANY_TAX_TEXT_KEYS]);
  assert.deepEqual([...desktop.COMPANY_TAX_TEXT_KEYS], fixtures.keys.text);
});

for (const item of fixtures.cases) {
  test(`both engines value ${item.name} identically`, () => {
    const local = runLocally(item);
    const server = runOnServer(item);

    if (item.expect.ok) {
      assert.equal(local.ok, true, `the mirror refused ${item.name}: ${local.ok ? "" : local.message}`);
      assert.equal(server.ok, true, `the website refused ${item.name}: ${server.ok ? "" : server.message}`);
      if (!local.ok || !server.ok) return;
      assert.deepEqual(local.calculation, server.calculation);
      assert.equal(local.calculation.baseAmount, item.expect.baseAmount);
      assert.equal(local.calculation.taxableAmount, item.expect.taxableAmount);
      assert.equal(local.calculation.estimatedAmount, item.expect.estimatedAmount);
      return;
    }

    assert.equal(local.ok, false, `the mirror accepted ${item.name}`);
    assert.equal(server.ok, false, `the website accepted ${item.name}`);
    if (local.ok || server.ok) return;
    assert.equal(local.message, item.expect.message);
    assert.equal(server.message, local.message);
  });
}

for (const item of fixtures.periodCases) {
  test(`both engines validate the period for ${item.name} identically`, () => {
    const local = desktop.validateTaxPeriod(item.taxType, item.periodStart, item.periodEnd, item.taxYearStartMonth ?? null);
    const server = website.validateTaxPeriod(item.taxType, item.periodStart, item.periodEnd, item.taxYearStartMonth ?? null);
    assert.deepEqual(local, server);
    assert.equal(local.ok, item.expect.ok);
    if (item.expect.ok) {
      assert.equal(local.ok, true);
      return;
    }
    if (local.ok) return;
    assert.equal(local.code, item.expect.code);
  });
}

for (const item of fixtures.ruleSelectionCases) {
  test(`both engines select the rule for ${item.name} identically`, () => {
    const rules = item.rules.map(rule);
    const period = { periodStart: day(item.periodStart), periodEnd: day(item.periodEnd) };
    const local = desktop.selectEffectiveRule(rules, item.taxType, period, item.ruleKey);
    const server = website.selectEffectiveRule(rules, item.taxType, period, item.ruleKey);
    assert.deepEqual(local, server);
    assert.equal(local.ok, item.expect.ok);
    if (item.expect.ok) {
      if (!local.ok) return;
      assert.equal(local.rule.key, item.expect.key);
      return;
    }
    if (local.ok) return;
    assert.equal(local.code, item.expect.code);
  });
}

for (const item of fixtures.profileMissingCases) {
  test(`both engines report the same missing profile fields for ${item.name}`, () => {
    const target = profile(item.profile);
    const local = desktop.taxProfileMissing(target, item.taxType, item.ruleKey);
    const server = website.taxProfileMissing(target, item.taxType, item.ruleKey);
    assert.deepEqual(local, item.expected);
    assert.deepEqual(server, local);
  });
}

for (const item of fixtures.snapshotCases) {
  test(`both engines snapshot ${item.name} identically`, () => {
    const source = fixtureCase(item.case);
    const selectedRule = rule(source.ruleKey);
    const selectedProfile = profile(source.profile);
    const local = desktop.buildTaxSnapshot(
      selectedRule,
      selectedProfile,
      desktop.calculateCompanyTax(source.taxType, selectedRule, selectedProfile, source.inputs),
    );
    const server = website.buildTaxSnapshot(
      selectedRule,
      selectedProfile,
      website.calculateCompanyTax(source.taxType, selectedRule, selectedProfile, source.inputs),
    );
    assert.deepEqual(local, server);
    const amounts = local.ruleSnapshot.amounts as Record<string, string>;
    for (const [key, value] of Object.entries(item.expectAmounts)) {
      assert.equal(amounts[key], value, `${item.name} ${key}`);
    }
    assert.equal((local.ruleSnapshot.rule as Record<string, unknown>).key, selectedRule.key);
  });
}

test("the mirror reads the ISO timestamps its local mirror stores", () => {
  // The desktop store keeps dates as full ISO timestamps, which the website's
  // own parser never sees. The mirror widens the date parsing for that reason;
  // this pins the intended divergence so it cannot be deleted by accident.
  const mirrored: desktop.EffectiveTaxRule = { ...rule("cit_standard"), effectiveFrom: "2026-07-01T00:00:00.000Z" };
  const selected = desktop.selectEffectiveRule(
    [mirrored],
    "CIT",
    { periodStart: day("2026-07-01"), periodEnd: day("2027-06-30") },
    "cit_standard",
  );
  assert.equal(selected.ok, true);
  assert.equal(desktop.taxDateValue(mirrored.effectiveFrom), "2026-07-01");
  const calculation = desktop.calculateCompanyTax("CIT", mirrored, profile(), fixtureCase("cit-basic").inputs);
  assert.equal(calculation.estimatedAmount, 71);
});
