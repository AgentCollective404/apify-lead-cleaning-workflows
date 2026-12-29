# Facebook Pages Scraper → contact validation

Check the email, phone and website listed on Facebook business pages and export three CSV files: clean, partially verified, and requires review.

Source: [apify/facebook-pages-scraper](https://apify.com/apify/facebook-pages-scraper).

Validation Actors from Agent Assurance: [Email Verifier Lead Cleaner](https://apify.com/agentcollective/email-verifier-lead-cleaner), [Bulk Phone Number Validator](https://apify.com/agentcollective/bulk-phone-number-validator), [Lead Website Status Checker](https://apify.com/agentcollective/lead-website-status-checker). The Apify URLs keep the `agentcollective` account handle.

## What runs where

| Feature | Full n8n workflow | Standalone Apify integration |
|---|---|---|
| Check website, email, and phone | Yes, with explicit field mapping | Yes, as three separate Actor runs on the raw dataset |
| Three-way classification | Yes | No |
| Combined clean / partial / review files | Yes | No. Each Actor writes its own dataset. |
| Skip a repeated webhook before paid checks | Yes | No |
| Dedupe CSV rows on `dedupe_key` | Yes | No |

Use n8n when you need classification, one row per page, or duplicate protection. The standalone route can start the checks, but it is not the full workflow.

## Files

- `n8n-workflow.json`: import into n8n. Uses built-in HTTP Request and Code nodes; no extra Apify node is needed.
- `apify-integration.json`: settings for Apify integrations and webhooks.

## Set up n8n

1. In n8n, choose **Import from File** and select `n8n-workflow.json`.
2. Create a **Header Auth** credential named `Apify API token`. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_APIFY_TOKEN`. Select it in every HTTP Request node and in **Mark dataset done**. Never put the token in the workflow file.
3. Edit the **Configure workflow** Edit Fields node. Leave `forceRecheck` false unless you intentionally want to check a dataset that was already processed. `processingTimeoutMinutes` defaults to 120. Replace the Facebook page URL and review `maxRecords` and the spending caps.
4. After a run, download **Download clean CSV**, **Download partially verified CSV**, and **Download review CSV**.
5. Set `approvedToRunPaidChecks` to `true` and run manually. It is initially false, which stops the workflow before any Apify run. Start with a small list.
6. To reuse an existing scrape, enter its dataset ID in `existingDatasetId`. This skips the scraper.

## Checks and limits

This template runs website, email, and phone checks.

- Phone validation checks **format only**. It does not check whether a line is live, active, or assigned. Numbers without a country code use `defaultCountry`, initially US.
- Website status is not a trust guarantee. A response only shows that the site answered at that moment. It does not prove ownership.
- Email verification cannot guarantee deliverability. Role-based and catch-all addresses can be marked risky.
- Scraping costs are separate and extra to the validation prices.

## Classification

`Combine results` sets `record_status` with these rules:

- `clean`: every check that ran for that record passed.
- `partially_verified`: at least one channel passed, but another check failed or was not checked. A valid-format phone with an invalid or missing email is `partially_verified`, not `clean`.
- `requires_review`: no channel passed; the primary channel is risky; or the website check failed while email or phone passed.

Email is the primary channel. A risky email goes to `requires_review` even if the phone format is valid.

`review_reason` lists missing, failed, risky, or conflicting fields. If a group has no rows, its output node produces no file.

## Duplicate protection

Protected:

- Before any paid check, the manual path and the webhook path read the named Apify key-value store `agent-assurance-processed-datasets` for the dataset ID. The store is created on first use with the same Apify credential and costs effectively nothing.
- If that dataset is already marked `done`, the run is skipped unless `forceRecheck` is `true`.
- If the dataset is marked `processing`, the run is skipped until `processingTimeoutMinutes` has passed. The default is 120 minutes. After that, the stale marker can be claimed again. This covers a webhook delivered twice, and a webhook that arrives while a manual run is still checking the same dataset.
- If the dataset is absent, the workflow writes a `processing` marker with a timestamp and source before the paid checks. It marks the dataset `done` only after the CSV outputs succeed.
- Set `forceRecheck` to `true` in **Configure workflow** only when you intentionally want to check the same dataset again.
- Each CSV keeps the first row for each `dedupe_key`, which is the Facebook `pageId` when present.

Not protected:

- If a run fails after the processing marker is written, the dataset stays reclaimable after `processingTimeoutMinutes`. Set `forceRecheck` to `true` to check it again immediately.
- A CSV download is a snapshot. It does not update a previous file on disk.
- Standalone Apify integrations can start another paid run if the success webhook is delivered more than once.

## Input field mapping

| Check | Scraper output fields | Input sent by n8n | Rule |
|---|---|---|---|
| Website | `website` → `websites` | `agentcollective/lead-website-status-checker` → `websites[].website` | Use the first non-empty value in this order; check one value per record. |
| Email | `email` | `agentcollective/email-verifier-lead-cleaner` → `leads[].email` | Use this address. |
| Phone | `phone` | `agentcollective/bulk-phone-number-validator` → `phones[].phone` | Use this field only. |

Other copied fields:

- `source_id` ← `pageId`
- `name` ← `title`
- `profile_url` ← `facebookUrl`
- `address` ← `address`

Output columns: `source_id`, `name`, `profile_url`, `address`, `email`, `email_status`, `email_suggestion`, `phone`, `phone_status`, `website`, `website_status`, `record_status`, `review_reason`, `source_dataset`, `dedupe_key`.

## Connect an existing scraper in Apify

**Option A: filter and combine results with n8n (recommended).**

1. Create a separate Header Auth credential with **Name** `X-Workflow-Secret` and a long random secret as **Value**. Select it in **Receive Apify completion**.
2. In **Read Apify completion**, adjust the settings and set its own `approvedToRunPaidChecks` to `true`.
3. Activate the n8n workflow and copy the production URL of **Receive Apify completion**.
4. In Apify, open the scraper → **Integrations** and add a webhook for **Run succeeded**. Use the URL, payload and header from `safeApifyToN8n.body` in `apify-integration.json`.
5. To use the API instead, send only the chosen `body` object to `POST https://api.apify.com/v2/webhooks`. The webhook body includes `idempotencyKey` so creating the same webhook twice does not add a second webhook.

**Option B: direct Actor-to-Actor integrations.**

- **Website**: connect to `agentcollective/lead-website-status-checker` using its `consoleSetup.actorInput`.
- **Email**: connect to `agentcollective/email-verifier-lead-cleaner` using its `consoleSetup.actorInput`.
- **Phone**: connect to `agentcollective/bulk-phone-number-validator` using its `consoleSetup.actorInput`.

Direct integrations cannot filter or rename fields, classify rows, or prevent a repeated paid run. Use only one connection option.

## Spending caps

Every HTTP request that starts an Apify Actor run passes `maxTotalChargeUsd` and `maxItems` as query parameters. `maxTotalChargeUsd` is the spending control. `maxItems` does not limit spending on these pay-per-event Actors. It is only a result or record-count hint where the Actor respects it.

Default caps for `maxRecords` = 1,000, using the documented validation price plus a 20 percent buffer:

| Run | maxTotalChargeUsd | maxItems hint |
|---|---:|---:|
| Website check | 0.90 | 1000 |
| Email check | 1.19 | 1000 |
| Phone check | 0.96 | 1000 |
| Facebook Pages scraper | 1.00 | 1000 |

The scraper cap is a starting limit, not a quoted scrape price. Scraping costs are separate and extra. If you raise `maxRecords`, raise the validation spending caps with the same formula. The same query parameters are on the direct Actor run URLs in `apify-integration.json`.

The checker Actors receive the source dataset ID in `datasetId`. They get read-only access to only the dataset passed to them.

## Cost per 1,000 records

| Check | Validation price |
|---|---:|
| Website | $0.75 |
| Email | $0.99 |
| Phone | $0.80 |
| **Total** | **$2.54** |

Assumes 1,000 records with one value per check. Scraping costs are separate and extra. Prices recorded December 29, 2026.

## Notes

- Use Facebook business pages, not personal profiles. The website check uses `website` first and the `websites` list only if that is empty; it never checks the Facebook page URL.
- Notice and empty non-record rows are dropped before the `maxRecords` check. The limit applies to real page records only.
- An unavailable page keeps its input URL, gets a unique `url:` dedupe key, and lands in `requires_review` with the reason `source page not available`.
- The Apify-only path receives the raw scraper dataset. Use the n8n workflow to drop notice rows and keep unavailable pages as review rows.
- The workflow stops before validation if the real source records exceed `maxRecords` (default 1,000; maximum 5,000).
- CSV export adds an apostrophe before potentially unsafe spreadsheet formulas, except standard international phone numbers.

## Testing status

All 5 templates passed capped live tests on Dec 29, 2026, in n8n manual mode, webhook mode, duplicate replays, secret rejection, and the Apify-only route. The shared check-once logic passed live in template 01. This template passed the earlier live tests and a local n8n run against a stub on the current version.
