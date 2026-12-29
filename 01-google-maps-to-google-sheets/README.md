# Find and Validate Google Maps Business Leads with Apify and Google Sheets

Turn Google Maps search results into a qualified business contact list. Automatically check websites, email addresses and phone number formats, separate questionable records, and update Google Sheets without creating duplicate leads.

Agent Assurance validation tools run those website, email, and phone checks after the Google Maps scrape. Rows that need review are also exported as a CSV file.

**Email enrichment is off by default.** `compass/crawler-google-places` does not collect emails unless contact enrichment is enabled. That enrichment is a separate scraper charge, extra to the validation prices below. To turn it on, set `scrapeContacts` to `true` in **Configure workflow**. Without enrichment, this template checks phone numbers and websites only. The email check is skipped when no emails are present.

Source: [compass/crawler-google-places](https://apify.com/compass/crawler-google-places).

Validation Actors from Agent Assurance: [Email Verifier Lead Cleaner](https://apify.com/agentcollective/email-verifier-lead-cleaner), [Bulk Phone Number Validator](https://apify.com/agentcollective/bulk-phone-number-validator), [Lead Website Status Checker](https://apify.com/agentcollective/lead-website-status-checker). The Apify URLs keep the `agentcollective` account handle.

## What runs where

| Feature | Full n8n workflow | Standalone Apify integration |
|---|---|---|
| Scrape Google Maps | Yes | Yes, if you run the scraper yourself |
| Check the business `website` field only | Yes | No. A direct website integration can fall back to the Google Maps listing URL. Use n8n. |
| Check emails | Yes, after enrichment | Yes, after enrichment, as a separate Actor run |
| Check phones | Yes | Yes, as a separate Actor run |
| Three-way classification | Yes | No |
| Skip a repeated webhook before paid checks | Yes | No |
| Upsert Google Sheets on `dedupe_key` | Yes | No |
| Flag a saved lead that later needs review | Yes, update only | No |

The recommended website check needs n8n. Do not treat the standalone Apify route as full coverage for this template.

## Files

- `n8n-workflow.json`: import into n8n. Uses built-in HTTP Request and Code nodes; no extra Apify node is needed.
- `apify-integration.json`: settings for Apify integrations and webhooks.

## Set up n8n

1. In n8n, choose **Import from File** and select `n8n-workflow.json`.
2. Create a **Header Auth** credential named `Apify API token`. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_APIFY_TOKEN`. Select it in every HTTP Request node and in **Mark dataset done**. Never put the token in the workflow file.
3. Edit the **Configure workflow** Edit Fields node. Set the search query, location, `googleSheetId`, and spending caps. Leave `scrapeContacts` false unless you want paid email enrichment. Leave `forceRecheck` false unless you intentionally want to check a dataset that was already processed. `processingTimeoutMinutes` defaults to 120.
4. Open **Upsert leads in Google Sheets** and **Update deteriorated leads in Google Sheets**, and select your Google account on both. The sheet ID and tab come from **Configure workflow**. Create a tab named `Leads`. If the tab already has headers, include `dedupe_key`, `record_status`, `review_reason`, and `last_checked_at`.
5. Set `approvedToRunPaidChecks` to `true` and run manually. It is initially false, which stops the workflow before any Apify run. Start with a small list.
6. To reuse an existing scrape, enter its dataset ID in `existingDatasetId`. This skips the scraper.

## Checks and limits

This template can run three checks:

- Website: Agent Assurance Lead Website Status Checker
- Email: Agent Assurance Email Verifier Lead Cleaner, only when enrichment collected emails
- Phone: Agent Assurance Bulk Phone Number Validator

Limits:

- Phone validation checks **format only**. It does not check whether a line is live, active, or assigned. Numbers without a country code use `defaultCountry`, initially US.
- Website status is not a trust guarantee. A response only shows that the site answered at that moment. It does not prove ownership.
- Email verification cannot guarantee deliverability. Role-based and catch-all addresses can be marked risky.
- Scraping costs are separate and extra to the validation prices. Email enrichment is also extra.

## Classification

`Combine results` sets `record_status` with these rules:

- `clean`: every check that ran for that record passed. For this template that means each checked website, email, and phone value passed. A missing email or website is not a pass.
- `partially_verified`: at least one channel passed, but another check failed or was not checked. A valid-format phone with an invalid or missing email is `partially_verified`, not `clean`.
- `requires_review`: no channel passed; the primary channel is risky; the business is permanently closed; or the website check failed while email or phone passed.

Email is the primary channel when this template checks email. A risky email, such as a catch-all or role address marked Review, goes to `requires_review` even if the phone format is valid.

Clean and partially verified rows are upserted to Google Sheets on `dedupe_key`. Each upserted row gets `last_checked_at`.

`requires_review` rows go to the review CSV. If that same `dedupe_key` is already in the sheet, **Update deteriorated leads in Google Sheets** updates the existing row only. It writes the current `email`, `email_status`, `phone`, `phone_status`, `website`, and `website_status`, sets `record_status` to `requires_review`, writes `review_reason`, and sets `last_checked_at`. It never appends a new row. A review row that was never saved stays out of the sheet and remains in the CSV. `review_reason` lists missing, failed, risky, or conflicting fields. If a group has no rows, its output node produces no file.

## Duplicate protection

Protected:

- Before any paid check, the manual path and the webhook path read the named Apify key-value store `agent-assurance-processed-datasets` for the dataset ID. The payload includes `runId`, `datasetId`, `finishedAt`, and `idempotencyKey`.
- The store is created on first use with the same Apify credential. The named store costs effectively nothing.
- If the dataset is already marked `done`, the run is skipped unless `forceRecheck` is `true`.
- If the dataset is marked `processing`, the run is skipped until `processingTimeoutMinutes` has passed. The default is 120 minutes. After that, the stale marker can be claimed again. This covers a webhook that arrives while a manual run is still checking the same dataset, and a webhook delivered twice.
- If the dataset is absent, the workflow writes a `processing` marker with a timestamp and source before the paid checks. It marks the dataset `done` only after the output branches succeed. A failed Sheets write does not mark the dataset done.
- A manual scrape writes that marker as soon as Apify returns the new dataset ID, before the scrape finishes, so the later success webhook does not start the paid checks again.
- Set `forceRecheck` to `true` in **Configure workflow** only when you intentionally want to check the same dataset again.
- Google Sheets upserts clean and partially verified rows on `dedupe_key`, which is `placeId` when present. A saved row that later needs review is updated in place on the same key, including the current contact fields and statuses.
- The review CSV keeps the first row for each `dedupe_key`.

Not protected:

- If a run fails after the processing marker is written, the dataset stays reclaimable after `processingTimeoutMinutes`. Set `forceRecheck` to `true` to check it again immediately.
- Standalone Apify integrations do not use this store. A repeated delivery can start another paid run.

## Input field mapping

| Check | Scraper output fields | Input sent by n8n | Rule |
|---|---|---|---|
| Website | `website` | `agentcollective/lead-website-status-checker` → `websites[].website` | Use this field only. |
| Email | `emails` | `agentcollective/email-verifier-lead-cleaner` → `leads[].email` | Check all listed addresses. |
| Phone | `phoneUnformatted` → `phone` → `phones` | `agentcollective/bulk-phone-number-validator` → `phones[].phone` | Use the first non-empty value in this order; check one value per record. |

Arrows between scraper fields show fallback order.

Other copied fields:

- `source_id` ← `placeId`
- `name` ← `title`
- `profile_url` ← `url`
- `address` ← `address`
- `city` ← `city`
- `country` ← `countryCode`

Output columns: `source_id`, `name`, `profile_url`, `address`, `city`, `country`, `email`, `email_status`, `email_suggestion`, `phone`, `phone_status`, `website`, `website_status`, `record_status`, `review_reason`, `last_checked_at`, `source_dataset`, `dedupe_key`.

`last_checked_at` is the UTC time of the latest check. Clean and partially verified upserts write the full row, including `last_checked_at`. A later `requires_review` result updates the existing row with the current `email`, `email_status`, `phone`, `phone_status`, `website`, `website_status`, `record_status`, `review_reason`, and `last_checked_at`.

The workflow sends each distinct value once and attaches the result to every matching original record. Missing values are skipped.

## Connect an existing scraper in Apify

**Option A: filter and combine results with n8n (recommended).**

1. Create a separate Header Auth credential with **Name** `X-Workflow-Secret` and a long random secret as **Value**. Select it in **Receive Apify completion**.
2. In **Read Apify completion**, adjust the settings and set its own `approvedToRunPaidChecks` to `true`.
3. Activate the n8n workflow and copy the production URL of **Receive Apify completion**.
4. In Apify, open the scraper → **Integrations** and add a webhook for **Run succeeded**. Use the URL, payload and header from `safeApifyToN8n.body` in `apify-integration.json`, entering your shared secret in Apify. The payload passes `{{resource.defaultDatasetId}}` and `{{resource.id}}`.
5. To use the API instead, send only the chosen `body` object to `POST https://api.apify.com/v2/webhooks`. Set `isEnabled` to true only when ready. The webhook body includes `idempotencyKey` so creating the same webhook twice does not add a second webhook.

**Option B: direct Actor-to-Actor integrations.**

In the scraper's **Integrations** tab, add the target Actor, choose **Run succeeded**, and paste the corresponding input. Enable interpolation of variables if Apify shows that option.

- **Website**: do **not** create a direct website integration on the raw dataset; use option A.
- **Email**: connect to `agentcollective/email-verifier-lead-cleaner` using its `consoleSetup.actorInput` in `apify-integration.json`. This only helps after contact enrichment is on.
- **Phone**: connect to `agentcollective/bulk-phone-number-validator` using its `consoleSetup.actorInput` in `apify-integration.json`.

Direct integrations cannot classify rows, upsert Sheets, or skip a repeated paid run. The payload includes the source run ID. Apify documents that a webhook can be invoked more than once.

## Spending caps

Every HTTP request that starts an Apify Actor run passes `maxTotalChargeUsd` and `maxItems` as query parameters. `maxTotalChargeUsd` is the spending control. `maxItems` does not limit spending on these pay-per-event Actors. It is only a result or record-count hint where the Actor respects it.

Default values for `maxRecords` = 1,000. Validation spending caps use the documented price plus a 20 percent buffer:

| Run | maxTotalChargeUsd | maxItems hint |
|---|---:|---:|
| Website check | 0.90 | 1000 |
| Email check | 1.19 | 1000 |
| Phone check | 0.96 | 1000 |
| Google Maps scraper | 1.00 | 1000 |

The scraper cap is a starting limit, not a quoted scrape price. Scraping costs are separate and extra. If you raise `maxRecords`, raise the validation spending caps with the same formula. The same query parameters are on the direct Actor run URLs in `apify-integration.json`.

The checker Actors receive the source dataset ID in `datasetId`. They get read-only access to only the dataset passed to them.

## Cost per 1,000 records

| Check | Validation price |
|---|---:|
| Website | $0.75 |
| Email | $0.99 |
| Phone | $0.80 |
| **Total** | **$2.54** |

Assumes 1,000 records with one value per check. Scraping costs are separate and extra. Optional enrichment, other Apify charges and n8n hosting are also extra. Missing and duplicate values reduce n8n costs; multiple emails per record increase them. Prices recorded December 29, 2026.

Verified Web Extract is not run by this template. If added separately, it accepts only `url` or up to 50 URLs in `urls`, not `datasetId`. Its price is $0.85 per 1,000 basic pages or $3.00 per 1,000 verified pages.

## Notes

- The n8n workflow sends only the website field. It never uses the Google Maps listing in `url`, which is kept only as the profile link.
- Google Sheets: an empty `Leads` tab gets its headers from the first upsert. If the tab already has headers, they must include `dedupe_key`, `record_status`, `review_reason`, `last_checked_at`, and the other output columns. The review update needs that header row, and it updates a row only when `dedupe_key` already exists.
- Notice and empty non-record rows are dropped before the `maxRecords` check. The limit applies to real place records only. An unavailable place keeps its input URL, gets a unique dedupe key, and lands in `requires_review`.
- The workflow stops before validation if the real source records exceed `maxRecords` (default 1,000; maximum 5,000). The scraper has already run by then, so limit the scraper itself too.
- Checks run sequentially, and a check is skipped when there are no values for it. Failed or aborted runs stop the workflow. Paid start requests are not retried automatically.
- CSV export adds an apostrophe before potentially unsafe spreadsheet formulas, except standard international phone numbers.

## Testing status

All 5 templates passed capped live tests on Dec 29, 2026, in n8n manual mode, webhook mode, duplicate replays, secret rejection, and the Apify-only route. Template 01 passed a live retest on Dec 29, 2026. That retest covered the Google Sheets write, duplicate skip, forced reprocess, deterioration update, and manual-start-then-webhook check-once. The retest used a service-account credential; the template ships with OAuth2.
