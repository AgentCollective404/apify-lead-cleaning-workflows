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
  if (input.duplicateEmail) reasons.push('email: duplicate');
  if (websiteFailed && contactPassed) {
    reasons.push('conflicting signals: website check failed while email or phone passed');
  }
  if (primaryOutcome === 'risky') {
    reasons.push(primary + ': risky result on the primary channel');
  }

  let record_status = 'requires_review';
  if (input.closed || input.duplicateEmail || conflict || primaryOutcome === 'risky' || !anyPass) {
    record_status = 'requires_review';
  } else if (allPass) {
    record_status = 'clean';
  } else {
    record_status = 'partially_verified';
  }

  return { record_status, reasons, primary };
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
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '');
  if (website) return 'website:' + website;
  const phone = String((row && row.phone) || '')
    .split(';')[0]
    .replace(/[^\d+]/g, '');
  if (phone) return 'phone:' + phone;
  return 'template:' + String(template || 'unknown');
}

module.exports = {
  primaryChannel,
  emailOutcome,
  channelOutcome,
  classifyRecord,
  stableKey,
};
