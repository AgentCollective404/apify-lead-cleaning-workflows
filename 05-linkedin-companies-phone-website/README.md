# LinkedIn Company Details Scraper → contact validation

Check company phone numbers and websites from LinkedIn company pages and export three CSV files: clean, partially verified, and requires review.

Source: [harvestapi/linkedin-company](https://apify.com/harvestapi/linkedin-company).

Validation Actors from Agent Assurance: [Bulk Phone Number Validator](https://apify.com/agentcollective/bulk-phone-number-validator), [Lead Website Status Checker](https://apify.com/agentcollective/lead-website-status-checker). The Apify URLs keep the `agentcollective` account handle.

## What runs where

| Feature | Full n8n workflow | Standalone Apify integration |
|---|---|---|
| Check company website and phone | Yes, with explicit field mapping | Yes, as two separate Actor runs |
| Check email | No | No |
| Three-way classification | Yes | No |
| Combined CSV files | Yes | No. Each Actor writes its own dataset. |
| Skip a repeated webhook before paid checks | Yes | No |

Use n8n when you need classification, one row per company, or duplicate protection. The standalone route can start the phone and website checks, but it does not produce the classified files.

## Files

- `n8n-workflow.json`: import into n8n. Uses built-in HTTP Request and Code nodes; no extra Apify node is needed.
- `apify-integration.json`: settings for Apify integrations and webhooks.

## Set up n8n

1. In n8n, choose **Import from File** and select `n8n-workflow.json`.
2. Create a **Header Auth** credential named `Apify API token`. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_APIFY_TOKEN`. Select it in every HTTP Request node and in **Mark dataset done**. Never put the token in the workflow file.
3. Edit the **Configure workflow** Edit Fields node. Leave `forceRecheck` false unless you intentionally want to check a dataset that was already processed. `processingTimeoutMinutes` defaults to 120. Replace the company URL and review `maxRecords` and the spending caps.
4. After a run, download **Download clean CSV**, **Download partially verified CSV**, and **Download review CSV**.
5. Set `approvedToRunPaidChecks` to `true` and run manually. It is initially false, which stops the workflow before any Apify run. Start with a small list.
6. To reuse an existing scrape, enter its dataset ID in `existingDatasetId`. This skips the scraper.

## Checks and limits

This template runs website and phone checks. It does not check email.

- Phone validation checks **format only**. It does not check whether a line is live, active, or assigned. Numbers without a country code use `defaultCountry`, initially US.
- Website status is not a trust guarantee. A response only shows that the site answered at that moment. It does not prove ownership.
- Email verification is not part of this template. If you add it later, it cannot guarantee deliverability.
- Scraping costs are separate and extra to the validation prices.

## Classification

`Combine results` sets `record_status` with these rules:

- `clean`: every check that ran for that record passed. Both the phone format and the website check must pass.
- `partially_verified`: at least one channel passed, but the other failed or was not checked. A valid-format phone with a missing website is `partially_verified`, not `clean`.
- `requires_review`: no channel passed, or the website check failed while the phone passed.

Phone is the primary channel. This template has no email check, so there is no risky-email path.

## Duplicate protection

Protected:

- Before any paid check, the manual path and the webhook path read the named Apify key-value store `agent-assurance-processed-datasets` for the dataset ID. The store is created on first use with the same Apify credential and costs effectively nothing.
- If that dataset is already marked `done`, the run is skipped unless `forceRecheck` is `true`.
- If the dataset is marked `processing`, the run is skipped until `processingTimeoutMinutes` has passed. The default is 120 minutes. After that, the stale marker can be claimed again. This covers a webhook delivered twice, and a webhook that arrives while a manual run is still checking the same dataset.
- If the dataset is absent, the workflow writes a `processing` marker with a timestamp and source before the paid checks. It marks the dataset `done` only after the CSV outputs succeed.
- Set `forceRecheck` to `true` in **Configure workflow** only when you intentionally want to check the same dataset again.
- Each CSV keeps the first row for each `dedupe_key`, which is the LinkedIn company `id` when present.

Not protected:

- If a run fails after the processing marker is written, the dataset stays reclaimable after `processingTimeoutMinutes`. Set `forceRecheck` to `true` to check it again immediately.
- Standalone Apify integrations can start another paid run if the success webhook is delivered more than once.

## Input field mapping

| Check | Scraper output fields | Input sent by n8n | Rule |
|---|---|---|---|
| Website | `website` | `agentcollective/lead-website-status-checker` → `websites[].website` | Use this field only. |
| Phone | `phone` | `agentcollective/bulk-phone-number-validator` → `phones[].phone` | Use this field only. |

Other copied fields:

- `source_id` ← `id`
- `name` ← `name`
- `profile_url` ← `linkedinUrl`

Output columns: `source_id`, `name`, `profile_url`, `phone`, `phone_status`, `website`, `website_status`, `record_status`, `review_reason`, `source_dataset`, `dedupe_key`.

The LinkedIn profile URL is never used as a substitute for a missing company website.

## Connect an existing scraper in Apify

**Option A: n8n (recommended).** Follow the webhook steps in `apify-integration.json`.

**Option B: direct Actor-to-Actor integrations.**

- **Website**: connect to `agentcollective/lead-website-status-checker`.
- **Phone**: connect to `agentcollective/bulk-phone-number-validator`.

Direct integrations cannot classify rows, combine results, or prevent a repeated paid run.

## Spending caps

Every HTTP request that starts an Apify Actor run passes `maxTotalChargeUsd` and `maxItems` as query parameters. `maxTotalChargeUsd` is the spending control. `maxItems` does not limit spending on these pay-per-event Actors. It is only a result or record-count hint where the Actor respects it.

Default caps for `maxRecords` = 1,000, using the documented validation price plus a 20 percent buffer:

| Run | maxTotalChargeUsd | maxItems hint |
|---|---:|---:|
| Website check | 0.90 | 1000 |
| Phone check | 0.96 | 1000 |
| LinkedIn company scraper | 1.00 | 1000 |

The scraper cap is a starting limit, not a quoted scrape price. Scraping costs are separate and extra. If you raise `maxRecords`, raise the validation spending caps with the same formula. The same query parameters are on the direct Actor run URLs in `apify-integration.json`.

The checker Actors receive the source dataset ID in `datasetId`. They get read-only access to only the dataset passed to them.

## Cost per 1,000 records

| Check | Validation price |
|---|---:|
| Website | $0.75 |
| Phone | $0.80 |
| **Total** | **$1.55** |

Assumes 1,000 records with one value per check. Scraping costs are separate and extra. Prices recorded December 29, 2026.

## Notes

- This template checks companies, not individual profiles.
- Notice and empty non-record rows are dropped before the `maxRecords` check. An unavailable company keeps its input URL, gets a unique dedupe key, and lands in `requires_review`.
- CSV export adds an apostrophe before potentially unsafe spreadsheet formulas, except standard international phone numbers.

## Testing status

All 5 templates passed capped live tests on Dec 29, 2026, in n8n manual mode, webhook mode, duplicate replays, secret rejection, and the Apify-only route. The shared check-once logic passed live in template 01. This template passed the earlier live tests and a local n8n run against a stub on the current version.
