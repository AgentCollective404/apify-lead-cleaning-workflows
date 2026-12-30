# Peaky Dev Leads Scraper → contact validation

Get sales leads, verify their email addresses, and export three CSV files: clean, partially verified, and requires review.

Source: [peakydev/leads-scraper-ppe](https://apify.com/peakydev/leads-scraper-ppe).

Validation Actor from Agent Assurance: [Email Verifier Lead Cleaner](https://apify.com/agentcollective/email-verifier-lead-cleaner). The Apify URL keeps the `agentcollective` account handle.

## What runs where

| Feature | Full n8n workflow | Standalone Apify integration |
|---|---|---|
| Verify emails | Yes | Yes, as a separate Actor run on the raw dataset |
| Check phone or website | No. Those columns are copied only. | No |
| Three-way classification | Yes | No |
| Keep one row per email | Yes | The Actor can dedupe its own input. It does not write the three CSV files. |
| Skip a repeated webhook before the paid check | Yes | No |

Use n8n when you need classification, CRM columns, or duplicate protection. The standalone route can start the email check only.

## Files

- `n8n-workflow.json`: import into n8n. Uses built-in HTTP Request and Code nodes; no extra Apify node is needed.
- `apify-integration.json`: settings for Apify integrations and webhooks.

## Set up n8n

1. In n8n, choose **Import from File** and select `n8n-workflow.json`.
2. Create a **Header Auth** credential named `Apify API token`. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_APIFY_TOKEN`. Select it in every HTTP Request node and in **Mark dataset done**. Never put the token in the workflow file.
3. Edit the **Configure workflow** Edit Fields node. Leave `forceRecheck` false unless you intentionally want to check a dataset that was already processed. `processingTimeoutMinutes` defaults to 120. Replace the company domain and review `maxRecords` and the spending caps.
4. After a run, download **Download clean CSV**, **Download partially verified CSV**, and **Download review CSV**.
5. Set `approvedToRunPaidChecks` to `true` and run manually. It is initially false, which stops the workflow before any Apify run. Start with a small list.
6. To reuse an existing scrape, enter its dataset ID in `existingDatasetId`. This skips the scraper.

## Checks and limits

This template runs one check: email verification.

- Email verification cannot guarantee deliverability. Role-based and catch-all addresses can be marked risky.
- Phone and website columns are copied from the scraper for CRM use and are not checked. Phone format and website status limits still apply if you check those fields later: phone validation is format only and does not check whether a line is live, and website status is not a trust guarantee.
- Scraping costs are separate and extra to the validation price. This scraper also has its own minimum lead charge.

## Classification

`Combine results` sets `record_status` with these rules:

- `clean`: the email check ran and the address was recommended as **Send**.
- `partially_verified`: this email-only template does not use this category for a single address, because there is no second channel that can pass.
- `requires_review`: the email is missing, invalid, or risky; or the same Send address already appeared earlier in the run.

Email is the primary channel. A risky result requires review.

## Duplicate protection

Protected:

- Before any paid check, the manual path and the webhook path read the named Apify key-value store `agent-assurance-processed-datasets` for the dataset ID. The store is created on first use with the same Apify credential and costs effectively nothing.
- If that dataset is already marked `done`, the run is skipped unless `forceRecheck` is `true`.
- If the dataset is marked `processing`, the run is skipped until `processingTimeoutMinutes` has passed. The default is 120 minutes. After that, the stale marker can be claimed again. This covers a webhook delivered twice, and a webhook that arrives while a manual run is still checking the same dataset.
- If the dataset is absent, the workflow writes a `processing` marker with a timestamp and source before the paid checks. It marks the dataset `done` only after the CSV outputs succeed.
- Set `forceRecheck` to `true` in **Configure workflow** only when you intentionally want to check the same dataset again.
- Each CSV keeps the first row for each `dedupe_key`, which is the normalized email when present.
- A later copy of the same Send email is marked `requires_review` as a duplicate.

Not protected:

- If a run fails after the processing marker is written, the dataset stays reclaimable after `processingTimeoutMinutes`. Set `forceRecheck` to `true` to check it again immediately.
- Standalone Apify integrations can start another paid run if the success webhook is delivered more than once.

## Input field mapping

| Check | Scraper output fields | Input sent by n8n | Rule |
|---|---|---|---|
| Email | `email` | `agentcollective/email-verifier-lead-cleaner` → `leads[].email` | Use this address. |

Other copied fields:

- `first_name` ← `firstName`
- `last_name` ← `lastName`
- `company` ← `organizationName`
- `job_title` ← `title`
- `profile_url` ← `linkedinUrl`
- `city` ← `city`
- `country` ← `country`
- `phone` ← `phone`
- `website` ← `organizationWebsite`

Output columns: `name`, `first_name`, `last_name`, `company`, `job_title`, `profile_url`, `city`, `country`, `email`, `email_status`, `email_suggestion`, `phone`, `phone_status`, `website`, `website_status`, `record_status`, `review_reason`, `source_dataset`, `dedupe_key`.

## Connect an existing scraper in Apify

**Option A: n8n (recommended).** Follow the webhook steps in `apify-integration.json`. The payload includes the dataset ID and run ID.

**Option B: direct Actor-to-Actor integration.** Connect to `agentcollective/email-verifier-lead-cleaner` using `consoleSetup.actorInput`. This starts the email check only. It does not classify rows or skip a repeated paid run.

## Spending caps

Every HTTP request that starts an Apify Actor run passes `maxTotalChargeUsd` and `maxItems` as query parameters. `maxTotalChargeUsd` is the spending control. `maxItems` does not limit spending on these pay-per-event Actors. It is only a result or record-count hint where the Actor respects it.

Default caps for `maxRecords` = 1,000, using the documented validation price plus a 20 percent buffer:

| Run | maxTotalChargeUsd | maxItems hint |
|---|---:|---:|
| Email check | 1.19 | 1000 |
| Leads scraper | 1.00 | 1000 |

The scraper cap is a starting limit, not a quoted scrape price. Scraping costs are separate and extra. If you raise `maxRecords`, raise the email spending cap with the same formula. The same query parameters are on the direct Actor run URL in `apify-integration.json`.

The checker Actor receives the source dataset ID in `datasetId`. It gets read-only access to only the dataset passed to it.

## Cost per 1,000 records

| Check | Validation price |
|---|---:|
| Email | $0.99 |
| **Total** | **$0.99** |

Assumes 1,000 records with one value per check. Scraping costs are separate and extra. Prices recorded December 29, 2026.

## Notes

- The scraper charges a minimum of 100 leads per run, and its default result count is 50,000. This template sets `totalResults` to 100. Keep `countOnly` and `companyMode` false so the run returns individual leads.
- The scraper remembers where a search stopped. Set `startPage` to 1 in `scraperInput` if you want to restart the same search.
- Notice rows, such as a scraper "please leave a review" message, are dropped before the `maxRecords` check. The limit applies to real lead records only.
- The Apify-only path receives the raw scraper dataset, including notice rows. Use the n8n workflow when those rows must be dropped before validation.
- CSV export adds an apostrophe before potentially unsafe spreadsheet formulas, except standard international phone numbers.

## Testing status

All 5 templates passed capped live tests on Dec 29, 2026, in n8n manual mode, webhook mode, duplicate replays, secret rejection, and the Apify-only route. The shared check-once logic passed live in template 01. This template passed the earlier live tests and a local n8n run against a stub on the current version.
