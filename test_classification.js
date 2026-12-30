#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { channelOutcome, classifyRecord, stableKey, filterSourceRecords, applyLeadSheet, claimProcessedDataset, confirmProcessedClaim, markProcessedDatasetDone } = require('./classify');

function classify(checks, values, results, extra) {
  const channelOutcomes = {};
  for (const check of checks) {
    const ran = extra && extra.ran ? extra.ran[check] !== false : true;
    channelOutcomes[check] = channelOutcome(check, values[check] || [], results[check] || {}, ran);
  }
  return classifyRecord({
    checks,
    channelOutcomes,
    closed: Boolean(extra && extra.closed),
    duplicateEmail: Boolean(extra && extra.duplicateEmail),
  });
}

const mapsChecks = ['website', 'email', 'phone'];
const emailChecks = ['email'];
const linkedinChecks = ['website', 'phone'];

const cases = [
  {
    name: 'all checks passed is clean',
    result: classify(
      mapsChecks,
      { website: ['https://acme.example'], email: ['hello@acme.example'], phone: ['+12155550100'] },
      {
        website: { 'https://acme.example': { action: 'keep', status: 'ok' } },
        email: { 'hello@acme.example': { action: 'Send', status: 'valid' } },
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      }
    ),
    expected: 'clean',
  },
  {
    name: 'valid phone and invalid email is partially_verified',
    result: classify(
      mapsChecks,
      { website: ['https://acme.example'], email: ['bad@acme.example'], phone: ['+12155550100'] },
      {
        website: { 'https://acme.example': { action: 'keep', status: 'ok' } },
        email: { 'bad@acme.example': { action: 'Do not send', status: 'invalid' } },
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      }
    ),
    expected: 'partially_verified',
  },
  {
    name: 'valid phone and missing email is partially_verified',
    result: classify(
      mapsChecks,
      { website: ['https://acme.example'], email: [], phone: ['+12155550100'] },
      {
        website: { 'https://acme.example': { action: 'keep', status: 'ok' } },
        email: {},
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      }
    ),
    expected: 'partially_verified',
  },
  {
    name: 'risky email on the primary channel requires review',
    result: classify(
      mapsChecks,
      { website: ['https://acme.example'], email: ['info@acme.example'], phone: ['+12155550100'] },
      {
        website: { 'https://acme.example': { action: 'keep', status: 'ok' } },
        email: { 'info@acme.example': { action: 'Review', status: 'catch_all' } },
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      }
    ),
    expected: 'requires_review',
  },
  {
    name: 'no passing channel requires review',
    result: classify(
      mapsChecks,
      { website: ['https://down.example'], email: ['bad@acme.example'], phone: ['123'] },
      {
        website: { 'https://down.example': { action: 'review', status: 'down' } },
        email: { 'bad@acme.example': { action: 'Do not send', status: 'invalid' } },
        phone: { '123': { action: 'review', status: 'invalid' } },
      }
    ),
    expected: 'requires_review',
  },
  {
    name: 'failed website with a passing phone is a conflicting signal',
    result: classify(
      mapsChecks,
      { website: ['https://down.example'], email: [], phone: ['+12155550100'] },
      {
        website: { 'https://down.example': { action: 'review', status: 'down' } },
        email: {},
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      }
    ),
    expected: 'requires_review',
  },
  {
    name: 'permanently closed business requires review',
    result: classify(
      mapsChecks,
      { website: ['https://acme.example'], email: ['hello@acme.example'], phone: ['+12155550100'] },
      {
        website: { 'https://acme.example': { action: 'keep', status: 'ok' } },
        email: { 'hello@acme.example': { action: 'Send', status: 'valid' } },
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      },
      { closed: true }
    ),
    expected: 'requires_review',
  },
  {
    name: 'email-only Send is clean',
    result: classify(
      emailChecks,
      { email: ['lead@acme.example'] },
      { email: { 'lead@acme.example': { action: 'Send', status: 'valid' } } }
    ),
    expected: 'clean',
  },
  {
    name: 'email-only missing address requires review',
    result: classify(emailChecks, { email: [] }, { email: {} }),
    expected: 'requires_review',
  },
  {
    name: 'duplicate Send email requires review',
    result: classify(
      emailChecks,
      { email: ['lead@acme.example'] },
      { email: { 'lead@acme.example': { action: 'Send', status: 'valid' } } },
      { duplicateEmail: true }
    ),
    expected: 'requires_review',
  },
  {
    name: 'LinkedIn phone and website pass is clean',
    result: classify(
      linkedinChecks,
      { website: ['https://acme.example'], phone: ['+12155550100'] },
      {
        website: { 'https://acme.example': { action: 'keep', status: 'ok' } },
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      }
    ),
    expected: 'clean',
  },
  {
    name: 'LinkedIn passing phone and missing website is partially_verified',
    result: classify(
      linkedinChecks,
      { website: [], phone: ['+12155550100'] },
      {
        website: {},
        phone: { '+12155550100': { action: 'keep', status: 'valid' } },
      }
    ),
    expected: 'partially_verified',
  },
];

let failed = 0;
for (const testCase of cases) {
  try {
    assert.strictEqual(testCase.result.record_status, testCase.expected);
    console.log('PASS', testCase.name);
  } catch (error) {
    failed += 1;
    console.error('FAIL', testCase.name, 'got', testCase.result.record_status, 'expected', testCase.expected);
  }
}

assert.strictEqual(stableKey({ source_id: 'ChIJ123' }, 'maps'), 'id:ChIJ123');
assert.strictEqual(stableKey({ email: 'Lead@Acme.Example' }, 'email'), 'email:lead@acme.example');
assert.strictEqual(stableKey({ website: 'https://Acme.Example/' }, 'site'), 'website:acme.example');
console.log('PASS stable keys');

const leads = Array.from({ length: 100 }, (_, index) => ({
  email: `lead${index}@acme.example`,
  firstName: 'Lead',
  lastName: String(index),
}));
const liveNotice = {
  firstName: '🟢 Your feedback matters alot! Please leave a 5-star review to support ⭐⭐⭐⭐⭐',
};
const reviewCompanyLead = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  organizationName: 'Review Analytics LLC',
  organizationDescription: 'We help shops collect customer review feedback.',
};
const withNotice = leads.concat([
  { message: 'Please leave a review for this Actor.' },
  liveNotice,
  reviewCompanyLead,
]);
const keptLeads = filterSourceRecords(withNotice, '03-leads-email-verification-csv');
assert.strictEqual(keptLeads.length, 101);
assert.ok(!keptLeads.includes(liveNotice));
assert.ok(keptLeads.includes(reviewCompanyLead));
assert.strictEqual(filterSourceRecords(leads.concat([liveNotice]), '03-leads-email-verification-csv').length, 100);
console.log('PASS notice rows are dropped before the maxRecords count');

assert.strictEqual(
  filterSourceRecords(
    [{ placeId: 'ChIJ1', title: 'Corner Cafe', description: 'Customers leave glowing review comments.' }],
    '01-google-maps-to-google-sheets'
  ).length,
  1
);
assert.strictEqual(
  filterSourceRecords(
    [{ pageId: '123', title: 'Corner Cafe', facebookUrl: 'https://www.facebook.com/corner' }],
    '02-facebook-pages-contact-checks'
  ).length,
  1
);
assert.strictEqual(
  filterSourceRecords(
    [{ domain: 'example.com', originalStartUrl: 'https://example.com', emails: ['hello@example.com'] }],
    '04-contact-details-all-checks'
  ).length,
  1
);
assert.strictEqual(
  filterSourceRecords(
    [{ id: '99', name: 'Example Co', linkedinUrl: 'https://www.linkedin.com/company/example' }],
    '05-linkedin-companies-phone-website'
  ).length,
  1
);
console.log('PASS valid records from the other templates are kept');

const unavailable = [
  { url: 'https://www.facebook.com/missing-one', error: 'not available' },
  { url: 'https://www.facebook.com/missing-two', error: 'Page not available' },
];
const keptPages = filterSourceRecords(unavailable, '02-facebook-pages-contact-checks');
assert.strictEqual(keptPages.length, 2);
const reviewRows = keptPages.map((item) => {
  const classified = classifyRecord({
    checks: ['website', 'email', 'phone'],
    channelOutcomes: { website: 'missing', email: 'missing', phone: 'missing' },
    sourceUnavailable: true,
    sourceReason: 'source page not available',
  });
  return {
    profile_url: item.url,
    record_status: classified.record_status,
    review_reason: classified.reasons.join('; '),
    dedupe_key: stableKey({ profile_url: item.url }, '02-facebook-pages-contact-checks'),
  };
});
assert.strictEqual(reviewRows[0].record_status, 'requires_review');
assert.strictEqual(reviewRows[1].record_status, 'requires_review');
assert.ok(reviewRows[0].review_reason.includes('source page not available'));
assert.notStrictEqual(reviewRows[0].dedupe_key, reviewRows[1].dedupe_key);
assert.ok(reviewRows[0].dedupe_key.startsWith('url:'));
assert.ok(!reviewRows[0].dedupe_key.startsWith('template:'));
assert.notStrictEqual(
  stableKey({}, '01-google-maps-to-google-sheets'),
  'template:01-google-maps-to-google-sheets'
);
console.log('PASS unavailable pages keep unique url keys and require review');

let processedStore = {};
const manualClaim = claimProcessedDataset(processedStore, 'dataset-manual-1', {
  source: 'manual',
  timestamp: '2026-12-29T00:00:00.000Z',
  claimId: 'manual-1',
  runId: 'run-manual-1',
});
assert.strictEqual(manualClaim.proceed, true);
processedStore = manualClaim.store;
assert.strictEqual(confirmProcessedClaim(processedStore, 'dataset-manual-1', 'manual-1'), true);
const webhookDuringProcessing = claimProcessedDataset(processedStore, 'dataset-manual-1', {
  source: 'webhook',
  timestamp: '2026-12-29T00:01:00.000Z',
  claimId: 'webhook-mid',
  runId: 'run-manual-1',
});
assert.strictEqual(webhookDuringProcessing.proceed, false);
assert.strictEqual(webhookDuringProcessing.reason, 'processing');
processedStore = markProcessedDatasetDone(processedStore, 'dataset-manual-1', '2026-12-29T00:02:00.000Z');
assert.strictEqual(processedStore['dataset-manual-1'].status, 'done');
const webhookAfterManual = claimProcessedDataset(processedStore, 'dataset-manual-1', {
  source: 'webhook',
  timestamp: '2026-12-29T00:03:00.000Z',
  claimId: 'webhook-after',
  runId: 'run-manual-1',
});
assert.strictEqual(webhookAfterManual.proceed, false);
assert.strictEqual(webhookAfterManual.reason, 'done');
console.log('PASS a manual run blocks a webhook for the same dataset, including while processing');

let webhookStore = {};
const firstWebhook = claimProcessedDataset(webhookStore, 'dataset-hook-1', {
  source: 'webhook',
  timestamp: '2026-12-29T01:00:00.000Z',
  claimId: 'hook-1',
  runId: 'run-hook-1',
});
assert.strictEqual(firstWebhook.proceed, true);
webhookStore = markProcessedDatasetDone(firstWebhook.store, 'dataset-hook-1', '2026-12-29T01:01:00.000Z');
const secondWebhook = claimProcessedDataset(webhookStore, 'dataset-hook-1', {
  source: 'webhook',
  timestamp: '2026-12-29T01:02:00.000Z',
  claimId: 'hook-2',
  runId: 'run-hook-1',
});
assert.strictEqual(secondWebhook.proceed, false);
const forced = claimProcessedDataset(webhookStore, 'dataset-hook-1', {
  source: 'manual',
  forceRecheck: true,
  timestamp: '2026-12-29T01:03:00.000Z',
  claimId: 'force-1',
});
assert.strictEqual(forced.proceed, true);
assert.strictEqual(forced.store['dataset-hook-1'].status, 'processing');
console.log('PASS a webhook delivered twice is skipped, and forceRecheck can claim the dataset again');

let staleStore = {
  'dataset-stale': {
    status: 'processing',
    timestamp: '2026-12-29T02:00:00.000Z',
    claimId: 'old-claim',
  },
};
const freshProcessing = claimProcessedDataset(staleStore, 'dataset-stale', {
  source: 'webhook',
  now: '2026-12-29T03:00:00.000Z',
  timestamp: '2026-12-29T03:00:00.000Z',
  processingTimeoutMinutes: 120,
  claimId: 'new-claim',
});
assert.strictEqual(freshProcessing.proceed, false);
const expiredProcessing = claimProcessedDataset(staleStore, 'dataset-stale', {
  source: 'webhook',
  now: '2026-12-29T04:00:00.000Z',
  timestamp: '2026-12-29T04:00:00.000Z',
  processingTimeoutMinutes: 120,
  claimId: 'reclaim',
});
assert.strictEqual(expiredProcessing.proceed, true);
assert.strictEqual(expiredProcessing.store['dataset-stale'].claimId, 'reclaim');
const doneStillBlocks = claimProcessedDataset(
  { 'dataset-done': { status: 'done', timestamp: '2026-12-29T00:00:00.000Z' } },
  'dataset-done',
  { now: '2026-12-29T08:00:00.000Z', processingTimeoutMinutes: 120, claimId: 'late' }
);
assert.strictEqual(doneStillBlocks.proceed, false);
assert.strictEqual(doneStillBlocks.reason, 'done');
console.log('PASS a processing marker older than the timeout can be reclaimed, and a done marker still blocks');

const savedSheet = applyLeadSheet(
  [],
  [
    {
      dedupe_key: 'id:place-1',
      name: 'Acme Dental',
      record_status: 'clean',
      review_reason: '',
      email: 'old@acme.example',
      email_status: 'valid',
      phone: '+12155550100',
      phone_status: 'valid',
      website: 'https://acme.example',
      website_status: 'ok',
    },
  ],
  '2026-12-01T00:00:00.000Z'
);
assert.strictEqual(savedSheet.length, 1);
assert.strictEqual(savedSheet[0].record_status, 'clean');
assert.strictEqual(savedSheet[0].last_checked_at, '2026-12-01T00:00:00.000Z');
const deteriorated = applyLeadSheet(
  savedSheet,
  [
    {
      dedupe_key: 'id:place-1',
      name: 'Acme Dental',
      record_status: 'requires_review',
      review_reason: 'website: https://acme.example (down)',
      email: 'new@acme.example',
      email_status: 'invalid',
      phone: '+12155550199',
      phone_status: 'invalid',
      website: 'https://acme.example',
      website_status: 'down',
    },
    {
      dedupe_key: 'id:place-new',
      name: 'New Review Only',
      record_status: 'requires_review',
      review_reason: 'email: not provided',
    },
  ],
  '2026-12-29T12:00:00.000Z'
);
assert.strictEqual(deteriorated.length, 1);
assert.strictEqual(deteriorated[0].dedupe_key, 'id:place-1');
assert.strictEqual(deteriorated[0].record_status, 'requires_review');
assert.strictEqual(deteriorated[0].review_reason, 'website: https://acme.example (down)');
assert.strictEqual(deteriorated[0].last_checked_at, '2026-12-29T12:00:00.000Z');
assert.strictEqual(deteriorated[0].name, 'Acme Dental');
assert.strictEqual(deteriorated[0].email, 'new@acme.example');
assert.strictEqual(deteriorated[0].email_status, 'invalid');
assert.strictEqual(deteriorated[0].phone, '+12155550199');
assert.strictEqual(deteriorated[0].phone_status, 'invalid');
assert.strictEqual(deteriorated[0].website, 'https://acme.example');
assert.strictEqual(deteriorated[0].website_status, 'down');
console.log('PASS a saved lead that later requires review is flagged in place and is not appended');

if (failed) {
  console.error(failed + ' classification tests failed');
  process.exit(1);
}
console.log('All classification tests passed.');
