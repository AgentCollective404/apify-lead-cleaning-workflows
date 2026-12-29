'use strict';

function primaryChannel(checks) {
  if (checks.includes('email')) return 'email';
  if (checks.includes('phone')) return 'phone';
  return 'website';
}

function emailOutcome(result) {
  const action = String((result && result.action) || '').trim();
  const status = String((result && result.status) || '').toLowerCase();
  const reason = String((result && result.reason) || '').toLowerCase();
  if (action === 'Send') return 'pass';
  const riskyHint = [action, status, reason].join(' ');
  if (
    action === 'Review' ||
    riskyHint.includes('risky') ||
    riskyHint.includes('catch') ||
    riskyHint.includes('role') ||
    riskyHint.includes('unknown') ||
    riskyHint.includes('accept_all')
  ) {
    return 'risky';
  }
  return 'fail';
}

function channelOutcome(check, values, resultsByValue, checkRan) {
  if (!values || !values.length) return 'missing';
  if (!checkRan) return 'unchecked';
  const outcomes = values.map((value) => {
    const result = (resultsByValue && resultsByValue[value]) || null;
    if (!result) return 'fail';
    if (check === 'email') return emailOutcome(result);
    return result.action === 'keep' ? 'pass' : 'fail';
  });
  if (outcomes.every((item) => item === 'pass')) return 'pass';
  if (outcomes.some((item) => item === 'pass') || outcomes.some((item) => item === 'partial')) {
    return outcomes.some((item) => item === 'risky') ? 'risky' : 'partial';
  }
  if (outcomes.some((item) => item === 'risky')) return 'risky';
  return 'fail';
}

function classifyRecord(input) {
  const checks = input.checks || [];
  const channelOutcomes = input.channelOutcomes || {};
  const reasons = Array.isArray(input.reasons) ? input.reasons.slice() : [];
  const primary = primaryChannel(checks);
  const outcomes = checks.map((check) => channelOutcomes[check] || 'missing');
  const anyPass = outcomes.some((item) => item === 'pass' || item === 'partial');
  const allPass = checks.length > 0 && outcomes.every((item) => item === 'pass');
  const primaryOutcome = channelOutcomes[primary] || 'missing';
  const websiteFailed = checks.includes('website') && channelOutcomes.website === 'fail';
  const contactPassed = ['email', 'phone'].some((check) => {
    const outcome = channelOutcomes[check];
    return outcome === 'pass' || outcome === 'partial';
  });
  const conflict = Boolean(input.closed) || (websiteFailed && contactPassed);

  if (input.closed) reasons.push('Business permanently closed');
  if (input.sourceUnavailable) reasons.push(input.sourceReason || 'source page not available');
  if (input.duplicateEmail) reasons.push('email: duplicate');
  if (websiteFailed && contactPassed) {
    reasons.push('conflicting signals: website check failed while email or phone passed');
  }
  if (primaryOutcome === 'risky') {
    reasons.push(primary + ': risky result on the primary channel');
  }

  let record_status = 'requires_review';
  if (input.closed || input.sourceUnavailable || input.duplicateEmail || conflict || primaryOutcome === 'risky' || !anyPass) {
    record_status = 'requires_review';
  } else if (allPass) {
    record_status = 'clean';
  } else {
    record_status = 'partially_verified';
  }

  return { record_status, reasons, primary };
}

function normalizeUrl(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '');
}

function stableKey(row, template) {
  const sourceId = String((row && row.source_id) || '').trim();
  if (sourceId) return 'id:' + sourceId;
  const email = String((row && row.email) || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (email) return 'email:' + email;
  const website = String((row && row.website) || '')
    .split(';')[0]
    .trim();
  if (website) return 'website:' + normalizeUrl(website);
  const phone = String((row && row.phone) || '')
    .split(';')[0]
    .replace(/[^\d+]/g, '');
  if (phone) return 'phone:' + phone;
  const profile = String((row && (row.profile_url || row.input_url || row.url)) || '').trim();
  if (profile) return 'url:' + normalizeUrl(profile);
  const fingerprint = [
    row && row.name,
    row && row.first_name,
    row && row.last_name,
    row && row.company,
    row && row.address,
    row && row.review_reason,
  ]
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean)
    .join('|');
  if (fingerprint) return 'row:' + fingerprint;
  return 'row:' + String(template || 'unknown') + ':unidentified';
}

const SOURCE_FIELDS = {
  '01-google-maps-to-google-sheets': ['placeId', 'title', 'url', 'website', 'phone', 'phoneUnformatted', 'emails', 'address'],
  '02-facebook-pages-contact-checks': ['pageId', 'title', 'facebookUrl', 'url', 'website', 'websites', 'email', 'phone', 'address'],
  '03-leads-email-verification-csv': ['email', 'lastName', 'organizationName', 'company', 'linkedinUrl', 'linkedin_url', 'employee_id', 'employeeId', 'phone', 'organizationWebsite'],
  '04-contact-details-all-checks': ['domain', 'originalStartUrl', 'emails', 'phones', 'url'],
  '05-linkedin-companies-phone-website': ['id', 'name', 'linkedinUrl', 'website', 'phone', 'url'],
};

function fieldText(value) {
  if (Array.isArray(value)) return value.map(fieldText).filter(Boolean).join(' ');
  if (value && typeof value === 'object') return '';
  return String(value || '').trim();
}

function sourceInputUrl(item) {
  const fields = ['url', 'facebookUrl', 'pageUrl', 'inputUrl', 'startUrl', 'originalStartUrl', 'linkedinUrl', 'website'];
  for (const field of fields) {
    const value = fieldText(item && item[field]);
    if (value) return value;
  }
  return '';
}

function sourceErrorText(item) {
  return ['error', 'errorMessage', 'errorDescription', '#error', 'status', 'message', 'note', 'warning']
    .map((field) => fieldText(item && item[field]))
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function isNoticeRow(item) {
  const blob = JSON.stringify(item || {});
  if (/leave a .{0,20}review/i.test(blob)) return true;
  if (/feedback matters/i.test(blob)) return true;
  if (/[⭐★]/u.test(blob) && /review/i.test(blob)) return true;
  const keys = Object.keys(item || {});
  const messageOnly = keys.length > 0 && keys.every((key) => ['message', 'notice', 'text', 'warning', 'info'].includes(key));
  return messageOnly;
}

function hasRequiredLeadField(item) {
  const fields = ['email', 'lastName', 'organizationName', 'company', 'linkedinUrl', 'linkedin_url', 'employee_id', 'employeeId'];
  return fields.some((field) => fieldText(item && item[field]));
}

function isUnavailableSource(item) {
  const text = sourceErrorText(item);
  return Boolean(
    text.includes('not available') ||
      text.includes('unavailable') ||
      text.includes('not found') ||
      (item && (item.error || item.errorMessage || item['#error']))
  );
}

function hasIdentifyingField(item, template) {
  const fields = SOURCE_FIELDS[template] || [];
  return fields.some((field) => fieldText(item && item[field]));
}

function keepSourceRecord(item, template) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const leadsTemplate = template === '03-leads-email-verification-csv';
  const hasRequired = leadsTemplate ? hasRequiredLeadField(item) : hasIdentifyingField(item, template);
  if (isNoticeRow(item) && !hasRequired) return false;
  if (leadsTemplate && !hasRequired) return false;
  if (hasIdentifyingField(item, template) || hasRequired) return true;
  return Boolean(isUnavailableSource(item) && sourceInputUrl(item));
}

function filterSourceRecords(items, template) {
  return (items || []).filter((item) => keepSourceRecord(item, template));
}

function deliveryKeys(runId, datasetId) {
  const keys = [];
  const run = String(runId || '').trim();
  const dataset = String(datasetId || '').trim();
  if (run) keys.push('run:' + run);
  if (dataset) keys.push('dataset:' + dataset);
  return keys;
}

function alreadyProcessed(processedIds, runId, datasetId) {
  const store = processedIds || {};
  return deliveryKeys(runId, datasetId).some((key) => Boolean(store[key]));
}

function recordProcessed(processedIds, runId, datasetId, stamped) {
  const store = processedIds || {};
  const when = stamped || new Date().toISOString();
  for (const key of deliveryKeys(runId, datasetId)) store[key] = when;
  return store;
}

function acceptDelivery(processedIds, runId, datasetId, stamped) {
  if (alreadyProcessed(processedIds, runId, datasetId)) {
    return { accepted: false, processedIds: processedIds || {} };
  }
  return {
    accepted: true,
    processedIds: recordProcessed(processedIds, runId, datasetId, stamped),
  };
}

function applyLeadSheet(existingRows, incomingRows, checkedAt) {
  const rows = (existingRows || []).map((row) => ({ ...row }));
  const indexByKey = new Map();
  rows.forEach((row, index) => {
    const key = String((row && row.dedupe_key) || '');
    if (key && !indexByKey.has(key)) indexByKey.set(key, index);
  });
  const stampedAt = checkedAt || new Date().toISOString();
  for (const incoming of incomingRows || []) {
    const key = String((incoming && incoming.dedupe_key) || '');
    if (!key) continue;
    const status = String((incoming && incoming.record_status) || '');
    if (status === 'clean' || status === 'partially_verified') {
      const next = { ...incoming, last_checked_at: stampedAt };
      if (indexByKey.has(key)) {
        rows[indexByKey.get(key)] = { ...rows[indexByKey.get(key)], ...next };
      } else {
        indexByKey.set(key, rows.length);
        rows.push(next);
      }
      continue;
    }
    if (status === 'requires_review' && indexByKey.has(key)) {
      const current = rows[indexByKey.get(key)];
      rows[indexByKey.get(key)] = {
        ...current,
        email: incoming.email || '',
        email_status: incoming.email_status || '',
        phone: incoming.phone || '',
        phone_status: incoming.phone_status || '',
        website: incoming.website || '',
        website_status: incoming.website_status || '',
        record_status: 'requires_review',
        review_reason: incoming.review_reason || '',
        last_checked_at: stampedAt,
      };
    }
  }
  return rows;
}

module.exports = {
  primaryChannel,
  emailOutcome,
  channelOutcome,
  classifyRecord,
  stableKey,
  keepSourceRecord,
  filterSourceRecords,
  isUnavailableSource,
  sourceInputUrl,
  deliveryKeys,
  alreadyProcessed,
  recordProcessed,
  acceptDelivery,
  applyLeadSheet,
  claimProcessedDataset,
  confirmProcessedClaim,
  markProcessedDatasetDone,
};

function claimProcessedDataset(store, datasetId, options) {
  const next = { ...(store || {}) };
  const key = String(datasetId || '').trim();
  const settings = options || {};
  if (!key) return { proceed: false, reason: 'missing-dataset', store: next };
  const existing = next[key];
  if (existing && settings.forceRecheck !== true) {
    const timeoutMinutes = Number(settings.processingTimeoutMinutes);
    const timeoutMs = (Number.isFinite(timeoutMinutes) && timeoutMinutes > 0 ? timeoutMinutes : 120) * 60 * 1000;
    const ageMs = Date.parse(settings.now || settings.timestamp || '') - Date.parse(existing.timestamp || '');
    const staleProcessing = existing.status === 'processing' && Number.isFinite(ageMs) && ageMs >= timeoutMs;
    if (!staleProcessing) {
      return { proceed: false, reason: existing.status || 'present', store: next };
    }
  }
  next[key] = {
    status: 'processing',
    timestamp: settings.timestamp || new Date().toISOString(),
    source: settings.source || 'manual',
    claimId: settings.claimId || '',
    runId: settings.runId || '',
  };
  return { proceed: true, store: next, claimId: next[key].claimId };
}

function confirmProcessedClaim(store, datasetId, claimId) {
  const record = (store || {})[String(datasetId || '').trim()];
  return Boolean(record && record.status === 'processing' && record.claimId === claimId);
}

function markProcessedDatasetDone(store, datasetId, timestamp) {
  const next = { ...(store || {}) };
  const key = String(datasetId || '').trim();
  if (!key || !next[key]) return next;
  next[key] = {
    ...next[key],
    status: 'done',
    timestamp: timestamp || new Date().toISOString(),
  };
  return next;
}
