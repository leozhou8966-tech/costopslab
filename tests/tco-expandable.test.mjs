import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import {
  calculatePlatformTierCost,
  calculateSelfHostingTco,
} from '../lib/pricing.mjs';

const platformsData = JSON.parse(
  fs.readFileSync(new URL('../data/platforms.json', import.meta.url), 'utf8')
);
const make = platformsData.platforms.find((p) => p.id === 'make');
const buildSiteSource = fs.readFileSync(
  new URL('../scripts/build-site.mjs', import.meta.url),
  'utf8'
);

test('TCO fixed sample: P=116.47 V=6 B=0 H=2 R=25 D=0 K=29', () => {
  const r = calculateSelfHostingTco({
    platformMonthlyFeeUsd: 116.47,
    vpsMonthlyUsd: 6,
    backupAndExtraServicesMonthlyUsd: 0,
    maintenanceHoursPerMonth: 2,
    hourlyRateUsd: 25,
    oneTimeMigrationFeeUsd: 0,
    optionalToolkitFeeUsd: 29,
  });
  assert.equal(r.estimated, true);
  assert.equal(r.monthlyNetSavingsUsd, 60.47);
  assert.equal(r.firstYearNetSavingsUsd, 696.64);
  assert.equal(r.canPayBack, true);
  assert.equal(r.paybackMonths, 0.48); // 29 / 60.47 = 0.4796... -> 0.48
});

test('TCO defaults reproduce the sample; toolkit can be set to 0', () => {
  const withDefaults = calculateSelfHostingTco({
    platformMonthlyFeeUsd: 116.47,
    vpsMonthlyUsd: 6,
  });
  assert.equal(withDefaults.maintenanceHoursPerMonth, 2);
  assert.equal(withDefaults.hourlyRateUsd, 25);
  assert.equal(withDefaults.optionalToolkitFeeUsd, 29);
  assert.equal(withDefaults.monthlyNetSavingsUsd, 60.47);
  assert.equal(withDefaults.firstYearNetSavingsUsd, 696.64);

  const noToolkit = calculateSelfHostingTco({
    platformMonthlyFeeUsd: 116.47,
    vpsMonthlyUsd: 6,
    backupAndExtraServicesMonthlyUsd: 0,
    maintenanceHoursPerMonth: 2,
    hourlyRateUsd: 25,
    oneTimeMigrationFeeUsd: 0,
    optionalToolkitFeeUsd: 0, // explicit 0 must not fall back to the $29 default
  });
  assert.equal(noToolkit.optionalToolkitFeeUsd, 0);
  assert.equal(noToolkit.monthlyNetSavingsUsd, 60.47);
  assert.equal(noToolkit.firstYearNetSavingsUsd, 725.64); // 12 * 60.47
  assert.equal(noToolkit.paybackMonths, 0);
});

test('TCO backup/extras and migration fee enter the formulas', () => {
  const r = calculateSelfHostingTco({
    platformMonthlyFeeUsd: 116.47,
    vpsMonthlyUsd: 6,
    backupAndExtraServicesMonthlyUsd: 10,
    maintenanceHoursPerMonth: 2,
    hourlyRateUsd: 25,
    oneTimeMigrationFeeUsd: 120,
    optionalToolkitFeeUsd: 29,
  });
  assert.equal(r.monthlyNetSavingsUsd, 50.47); // 116.47 - 6 - 10 - 50
  assert.equal(r.firstYearNetSavingsUsd, 456.64); // 12*50.47 - 120 - 29
  assert.equal(r.paybackMonths, 2.95); // 149 / 50.47 = 2.9522...
});

test('TCO monthly net <= 0 cannot pay back (no positive payback)', () => {
  // Exactly zero: 56 - 6 - 0 - 2*25 = 0
  const zero = calculateSelfHostingTco({
    platformMonthlyFeeUsd: 56,
    vpsMonthlyUsd: 6,
    backupAndExtraServicesMonthlyUsd: 0,
    maintenanceHoursPerMonth: 2,
    hourlyRateUsd: 25,
    oneTimeMigrationFeeUsd: 0,
    optionalToolkitFeeUsd: 29,
  });
  assert.equal(zero.monthlyNetSavingsUsd, 0);
  assert.equal(zero.canPayBack, false);
  assert.equal(zero.paybackMonths, null);
  assert.equal(zero.firstYearNetSavingsUsd, -29);

  // Negative: Make free tier $0 vs $6 VPS + maintenance
  const negative = calculateSelfHostingTco({
    platformMonthlyFeeUsd: 0,
    vpsMonthlyUsd: 6,
    backupAndExtraServicesMonthlyUsd: 0,
    maintenanceHoursPerMonth: 2,
    hourlyRateUsd: 25,
    oneTimeMigrationFeeUsd: 0,
    optionalToolkitFeeUsd: 29,
  });
  assert.equal(negative.monthlyNetSavingsUsd, -56);
  assert.equal(negative.canPayBack, false);
  assert.equal(negative.paybackMonths, null);
  assert.equal(negative.firstYearNetSavingsUsd, -701); // 12*-56 - 29
});

test('Make free-tier logic does not regress', () => {
  const r600 = calculatePlatformTierCost(make, 100, 6);
  assert.equal(r600.billableUnits, 600);
  assert.equal(r600.monthlyUsd, 0);
  assert.equal(r600.freePlan, true);

  const r1000 = calculatePlatformTierCost(make, 200, 5);
  assert.equal(r1000.billableUnits, 1000);
  assert.equal(r1000.monthlyUsd, 0);
  assert.equal(r1000.freePlan, true);

  const r1001 = calculatePlatformTierCost(make, 143, 7);
  assert.equal(r1001.billableUnits, 1001);
  assert.equal(r1001.monthlyUsd, 10.59);
  assert.equal(r1001.freePlan, false);

  // Paid mode must not be free even inside the credit allowance
  const paidMode = calculatePlatformTierCost(make, 100, 6, { makeMode: 'paid' });
  assert.equal(paidMode.monthlyUsd, 10.59);
  assert.equal(paidMode.freePlan, false);
});

test('Browser calcEstimatedTco mirrors the lib formula', () => {
  const start = buildSiteSource.indexOf('function calcEstimatedTco(');
  assert.ok(start > 0, 'build-site must embed calcEstimatedTco');
  const end = buildSiteSource.indexOf('const runsRange', start);
  const fnSource = buildSiteSource.slice(start, end);
  const sandbox = {};
  vm.runInNewContext(fnSource + '\nthis.calcEstimatedTco = calcEstimatedTco;', sandbox);

  const sample = sandbox.calcEstimatedTco(116.47, 6, 0, 2, 25, 0, 29);
  assert.equal(Math.round(sample.monthlyNetSavings * 100) / 100, 60.47);
  assert.equal(Math.round(sample.firstYearNetSavings * 100) / 100, 696.64);
  assert.equal(sample.canPayBack, true);
  assert.ok(Math.abs(sample.paybackMonths - 29 / 60.47) < 1e-9);

  const noPayback = sandbox.calcEstimatedTco(0, 6, 0, 2, 25, 0, 29);
  assert.equal(noPayback.monthlyNetSavings, -56);
  assert.equal(noPayback.canPayBack, false);
  assert.equal(noPayback.paybackMonths, null);

  const zeroMonthly = sandbox.calcEstimatedTco(56, 6, 0, 2, 25, 0, 0);
  assert.equal(zeroMonthly.monthlyNetSavings, 0);
  assert.equal(zeroMonthly.paybackMonths, null);
});

test('Automation page exposes expandable estimated-TCO inputs, no exact-TCO claim', () => {
  // Expandable section with all five requested inputs (+ baseline selector)
  assert.ok(buildSiteSource.includes('<details class="formula-box" id="tcoDetails">'));
  assert.ok(buildSiteSource.includes('Estimated self-hosting TCO — expand'));
  for (const id of [
    'tcoBaseline',
    'tcoMaintenanceHours',
    'tcoHourlyRate',
    'tcoBackupExtra',
    'tcoMigrationFee',
    'tcoToolkitFee',
    'tcoMonthlyNet',
    'tcoFirstYearNet',
    'tcoPayback',
  ]) {
    assert.ok(buildSiteSource.includes(`id="${id}"`), `missing #${id}`);
  }
  // Defaults: 2 h, $25/h, $0 backup, $0 migration, $29 toolkit (editable to 0)
  assert.ok(buildSiteSource.includes('id="tcoMaintenanceHours" type="number" min="0" step="any" value="2"'));
  assert.ok(buildSiteSource.includes('id="tcoHourlyRate" type="number" min="0" step="any" value="25"'));
  assert.ok(buildSiteSource.includes('id="tcoBackupExtra" type="number" min="0" step="any" value="0"'));
  assert.ok(buildSiteSource.includes('id="tcoMigrationFee" type="number" min="0" step="any" value="0"'));
  assert.ok(buildSiteSource.includes('id="tcoToolkitFee" type="number" min="0" step="any" value="29"'));
  assert.ok(buildSiteSource.includes('Set to 0 to exclude it'));

  // Estimated wording; no exact-TCO overclaim in the generator source
  assert.ok(buildSiteSource.includes('estimated monthly &amp; annual TCO'));
  assert.ok(buildSiteSource.includes('Estimated Workflow TCO Benchmark'));
  assert.ok(!/exact (monthly|annual|self-hosting) TCO/i.test(buildSiteSource));
  assert.ok(!buildSiteSource.includes('see exact monthly'));

  // Cannot-pay-back copy is wired for monthly net <= 0
  assert.ok(buildSiteSource.includes("'Cannot pay back'"));
  assert.ok(buildSiteSource.includes('no positive payback period'));
});

test('Browser update flow: default sample, free tier cannot pay back, paid mode not free', async () => {
  // Extract the automation page's inline script from the generator and run it
  // against a minimal DOM stub (same approach as calculator-boundaries.test.mjs,
  // but without needing a built dist/).
  const fnStart = buildSiteSource.indexOf('function buildAutomationCostPage');
  const scriptStart =
    buildSiteSource.indexOf('const extraScript = `', fnStart) + 'const extraScript = `'.length;
  const scriptEnd = buildSiteSource.indexOf('`;\n\n  return renderLayout({', scriptStart);
  assert.ok(scriptStart > 0 && scriptEnd > scriptStart);
  const script = buildSiteSource
    .slice(scriptStart, scriptEnd)
    .replace(
      '${JSON.stringify(platformsData.platforms)}',
      JSON.stringify(platformsData.platforms)
    )
    .replaceAll('\\\\n', '\\n');

  const elements = {};
  const document = {
    getElementById: (id) =>
      (elements[id] ??= {
        value: '',
        style: {},
        textContent: '',
        hidden: false,
        addEventListener(k, fn) {
          this[k] = fn;
        },
      }),
    createElement: () => ({ click() {} }),
  };
  const preset = {
    runsInput: '15000', runsExact: '15000', stepsInput: '6', makeMode: 'unknown',
    makeCredits: '', tcoBaseline: 'make', tcoMaintenanceHours: '2', tcoHourlyRate: '25',
    tcoBackupExtra: '0', tcoMigrationFee: '0', tcoToolkitFee: '29',
  };
  for (const [id, value] of Object.entries(preset)) document.getElementById(id).value = value;
  vm.runInNewContext(script, {
    document,
    location: new URL('https://example.org/calculators/automation-cost/'),
    history: { replaceState() {} },
    URL,
    URLSearchParams,
    Blob,
    setTimeout() {},
    navigator: { clipboard: { writeText: async () => {} } },
  });
  const e = elements;

  // Default 15,000 x 6: Make $116.47 vs VPS $6 -> fixed sample
  assert.equal(e['cost-make'].textContent, '$116.47/mo');
  assert.equal(e.tcoMonthlyNet.textContent, '$60.47/mo');
  assert.equal(e.tcoFirstYearNet.textContent, '$696.64');
  assert.equal(e.tcoPayback.textContent, '0.48 months');

  // Toolkit set to 0 excludes it from first-year net and payback
  e.tcoToolkitFee.value = '0';
  e.tcoToolkitFee.input();
  assert.equal(e.tcoFirstYearNet.textContent, '$725.64');
  assert.equal(e.tcoPayback.textContent, '0 months');
  e.tcoToolkitFee.value = '29';
  e.tcoToolkitFee.input();

  // Make free tier 100 x 6: $0 hosted fee, monthly net negative, cannot pay back
  e.runsExact.value = '100';
  e.stepsInput.value = '6';
  e.makeMode.value = 'eligible';
  e.stepsInput.input();
  assert.equal(e['cost-make'].textContent, '$0.00/mo');
  assert.equal(e.tcoMonthlyNet.textContent, '-$56.00/mo');
  assert.equal(e.tcoPayback.textContent, 'Cannot pay back');
  assert.doesNotMatch(e.tcoPayback.textContent, /\d/);

  // 200 x 5 boundary still free; 143 x 7 paid; paid mode never free
  e.runsExact.value = '200';
  e.stepsInput.value = '5';
  e.stepsInput.input();
  assert.equal(e['cost-make'].textContent, '$0.00/mo');
  e.runsExact.value = '143';
  e.stepsInput.value = '7';
  e.stepsInput.input();
  assert.match(e['cost-make'].textContent, /10\.59/);
  e.runsExact.value = '100';
  e.stepsInput.value = '6';
  e.makeMode.value = 'paid';
  e.makeMode.input();
  assert.match(e['cost-make'].textContent, /10\.59/);
  assert.equal(e.tcoPayback.textContent, 'Cannot pay back');
});
