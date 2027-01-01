# Agent Assurance: Find and Validate Google Maps Business Leads with Apify and Google Sheets

**Featured workflow — start here:** [01 — Google Maps to Google Sheets template](https://github.com/AgentCollective404/apify-lead-cleaning-workflows/tree/main/01-google-maps-to-google-sheets). Find local businesses through Apify, check their websites, email addresses and phone number formats, and save the results to Google Sheets without duplicate businesses.

The template is free. Running it charges your Apify account. See the setup guide for costs, setup steps and testing limits.

This repository contains ready-made n8n and Apify workflows that clean scraped leads. Each folder is one importable n8n workflow, plus Apify integration settings and a setup guide.

**Tried the template?** [Open a GitHub issue](https://github.com/AgentCollective404/apify-lead-cleaning-workflows/issues/new) and tell us, if you wish, where you found it, whether it worked, and whether you ran it more than once. Please don't include passwords, access tokens or anyone's contact details.

## Templates

Validation cost is per 1,000 records and covers the checks only. Scraping costs are separate and extra. Optional enrichment, other Apify charges, and n8n hosting are also extra. The figures assume one value per check.

| Template | Folder | Checks | n8n workflow | Standalone Apify integration | Validation cost per 1,000 records |
|---|---|---|---|---|---:|
| **Featured:** Find and Validate Google Maps Business Leads with Apify and Google Sheets | [01-google-maps-to-google-sheets](01-google-maps-to-google-sheets/) | website, email, phone | Full path: field mapping, three-way classification, duplicate skip, Sheets upsert, and an update-only flag when a saved lead later needs review | Email and phone only. Website checks need n8n because a missing website must not fall back to the Google Maps listing URL. Email checks also need scraper contact enrichment. | $2.54 |
| Facebook Pages contact checks | [02-facebook-pages-contact-checks](02-facebook-pages-contact-checks/) | website, email, phone | Full path: mapping, classification, duplicate skip, three CSV files | Can start the three checks on the raw dataset. Does not classify rows or write one combined file. | $2.54 |
| Leads email verification CSV | [03-leads-email-verification-csv](03-leads-email-verification-csv/) | email | Full path: email check, classification, duplicate skip, three CSV files | Can start the email check. Does not classify rows or drop duplicate emails. | $0.99 |
| Contact details, all checks | [04-contact-details-all-checks](04-contact-details-all-checks/) | website, email, phone | Full path: mapping, classification, duplicate skip, three CSV files | Email and phone only. Website checks need n8n because the recommended field is `originalStartUrl`. | $2.54 |
| LinkedIn companies, phone and website | [05-linkedin-companies-phone-website](05-linkedin-companies-phone-website/) | website, phone | Full path: mapping, classification, duplicate skip, three CSV files | Can start the phone and website checks. Does not classify rows or combine results. | $1.55 |

Open a folder README for field mapping, classification rules, output columns, and the full cost breakdown.

## Validation Actors

These Apify account URLs stay on the `agentcollective` handle:

- [Email Verifier Lead Cleaner](https://apify.com/agentcollective/email-verifier-lead-cleaner)
- [Bulk Phone Number Validator](https://apify.com/agentcollective/bulk-phone-number-validator)
- [Lead Website Status Checker](https://apify.com/agentcollective/lead-website-status-checker)

## Quick setup

1. Open the template folder and read its README.
2. In n8n, import that folder's `n8n-workflow.json`.
3. Create an n8n **Header Auth** credential named `Apify API token`. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_APIFY_TOKEN`. Select it on every HTTP Request node and on **Mark dataset done**. Keep the token out of the workflow file.
4. Edit the **Configure workflow** Edit Fields node: replace any `REPLACE_WITH_...` values, adjust the search or page inputs, and review `maxRecords` and the spending caps.
5. Leave `approvedToRunPaidChecks` as `false` until you are ready. Set it to `true` only when you want the workflow to start paid Apify runs. Start with a small list.

Workflows import inactive. No credentials are included. `apify-integration.json` in each folder holds disabled webhook and Actor-to-Actor settings if you want to connect an existing scraper in Apify.

The n8n workflows map website fields explicitly. Google Maps records without a business website are not checked using their Google Maps listing URL.

## Classification

n8n writes one of three `record_status` values:

- `clean`: every check that ran for that record passed.
- `partially_verified`: some contact channels passed, but others failed or were not checked. A valid-format phone with an invalid or missing email is `partially_verified`, not `clean`.
- `requires_review`: no channel passed, the primary channel is risky, or the record has conflicting signals.

Standalone Apify integrations do not apply these categories.

## Duplicate protection

Apify can deliver a success webhook more than once. n8n does not keep workflow static data after a manual or test execution, so the workflows do not use it for dedupe. Before any paid check, both the manual path and the webhook path read the named Apify key-value store `agent-assurance-processed-datasets` for the dataset ID. The store is created on first use with the same Apify credential. If a done record is already there, the run is skipped unless `forceRecheck` is `true`. A processing marker also skips the run until `processingTimeoutMinutes` has passed. The default is 120 minutes. After that, the stale processing marker can be claimed again. If the dataset is absent, the workflow writes a processing marker with a timestamp and source before the paid checks, so a webhook that arrives mid-run is also skipped. The dataset is marked done only after the output branches succeed. A failed Sheets write leaves the marker at processing, so it stays reclaimable after the timeout. Set `forceRecheck` to `true` in **Configure workflow** only when you intentionally want to check the same dataset again. The named store costs effectively nothing.

Google Sheets rows are upserted on `dedupe_key`. In the Google Maps workflow, a saved lead that later needs review is updated in place, including the current contact fields and statuses, and is not appended again. CSV files drop later rows with the same `dedupe_key` inside that download.

Standalone Apify integrations do not share that store. A repeated delivery can start another paid validation run. Details are in each folder README.

## Limits

- Phone validation checks **format only**. It does not confirm that a line is live, active, or assigned.
- The website check reports whether a site responded at that moment. It is not a trust guarantee, and it does not prove ownership.
- Email verification cannot guarantee deliverability. Role-based and catch-all addresses can be marked risky.
- Scraping costs are separate and extra to the validation prices in the table.
- Every Actor start sends `maxTotalChargeUsd`, which is the spending control. Default validation caps are `maxRecords` times the documented per-item price, plus a 20 percent buffer. The default scraper spending cap is $1.00. Raise it if a scrape needs more.
- `maxItems` does not limit spending on these pay-per-event Actors. It is only a result or record-count hint where the Actor respects it.
- Standalone Apify integrations pass the scraper dataset ID in `datasetId`. The checker Actors get read-only access to only the dataset passed to them.

## Testing status

All 5 templates passed capped live tests on Dec 29, 2026, in n8n manual mode, webhook mode, duplicate replays, secret rejection, and the Apify-only route. Template 01 passed a live retest on Dec 29, 2026. That retest covered the Google Sheets write, duplicate skip, forced reprocess, deterioration update, and manual-start-then-webhook check-once. The retest used a service-account credential; the template ships with OAuth2.

Run `python3 validate.py` and `node test_classification.js` from the repository root to parse every JSON file and check the classification samples without network access.

## License

[MIT](LICENSE) © 2026 United In Nature Ventures LLC
