# Contact Details Scraper → contact validation

Collect contact details from a list of websites, check every listed email and phone number and each website, and export clean and review CSV files.

Source: [vdrmota/contact-info-scraper](https://apify.com/vdrmota/contact-info-scraper).

Validation Actors: [Email Verifier Lead Cleaner](https://apify.com/agentcollective/email-verifier-lead-cleaner), [Bulk Phone Number Validator](https://apify.com/agentcollective/bulk-phone-number-validator), [Lead Website Status Checker](https://apify.com/agentcollective/lead-website-status-checker).

## Files

- `n8n-workflow.json`: import into n8n. Uses built-in HTTP Request and Code nodes; no extra Apify node is needed.
- `apify-integration.json`: settings for Apify integrations and webhooks.

## Set up n8n

1. In n8n, choose **Import from File** and select `n8n-workflow.json`.
2. Create a **Header Auth** credential named `Apify API token`. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_APIFY_TOKEN`. Select it in every HTTP Request node. Never put the token in the workflow file.
3. Edit **Configure workflow**, replace any `REPLACE_WITH_...` values, and adjust `scraperInput`.
4. After a run, download files from **Download clean CSV** and **Download review CSV**.
5. Set `approvedToRunPaidChecks` to `true` and run manually. It is initially false, which stops the workflow before any Apify run. Start with a small list.
6. To reuse an existing scrape, enter its dataset ID in `existingDatasetId`. This skips the scraper.

A clean row has at least one email recommended as **Send** or at least one phone number marked **keep**. Clean rows leave out checked contact values that did not pass. Review rows retain the original contact values. `review_reason` lists any missing or questionable fields. If a group has no rows, its output node produces no file.

## Input field mapping

| Check | Scraper output fields | Input sent by n8n | Rule |
|---|---|---|---|
| Website | `originalStartUrl` → `domain` | `agentcollective/lead-website-status-checker` → `websites[].website` | Use the first non-empty value in this order; check one value per record. |
| Email | `emails` | `agentcollective/email-verifier-lead-cleaner` → `leads[].email` | Check all listed addresses. |
| Phone | `phones` | `agentcollective/bulk-phone-number-validator` → `phones[].phone` | Use this field only. |

Arrows between scraper fields show fallback order.

Other copied fields:

- `source_id` ← `domain`
- `name` ← `domain`
- `profile_url` ← `originalStartUrl`

Output columns: `source_id`, `name`, `profile_url`, `email`, `email_status`, `email_suggestion`, `phone`, `phone_status`, `website`, `website_status`, `record_status`, `review_reason`, `source_dataset`.

The workflow sends each distinct value once and attaches the result to every matching original record. Missing values are skipped.

## Connect an existing scraper in Apify

**Option A: filter and combine results with n8n (recommended).**

1. Create a separate Header Auth credential with **Name** `X-Workflow-Secret` and a long random secret as **Value**. Select it in **Receive Apify completion**.
2. In **Read Apify completion**, adjust the settings and set its own `approvedToRunPaidChecks` to `true`.
3. Activate the n8n workflow and copy the production URL of **Receive Apify completion**.
4. In Apify, open the scraper → **Integrations** and add a webhook for **Run succeeded**. Use the URL, payload and header from `safeApifyToN8n.body` in `apify-integration.json`, entering your shared secret in Apify. The payload passes `{{resource.defaultDatasetId}}`.
5. To use the API instead, send only the chosen `body` object to `POST https://api.apify.com/v2/webhooks`. Set `isEnabled` to true only when ready.

**Option B: direct Actor-to-Actor integrations.**

In the scraper's **Integrations** tab, add the target Actor, choose **Run succeeded**, and paste the corresponding input. Enable interpolation of variables if Apify shows that option.

- **Website**: do **not** create a direct website integration on the raw dataset; use option A.
- **Email**: connect to `agentcollective/email-verifier-lead-cleaner` using its `consoleSetup.actorInput` in `apify-integration.json`.
- **Phone**: connect to `agentcollective/bulk-phone-number-validator` using its `consoleSetup.actorInput` in `apify-integration.json`.

Example input:

```json
{
  "datasetId": "{{resource.defaultDatasetId}}",
  "enableSmtpCheck": true,
  "fixCommonTypos": true,
  "deduplicateBy": "email",
  "removeDuplicates": true,
  "removeInvalid": false
}
```

The JSON file also contains API webhook requests. These send only the validation input and omit the extra `payload` used by the Console integration screen. Apify documents that such webhooks still work but may appear as regular webhooks. All supplied webhooks are disabled.

Direct integrations run independently from the original scraper. They cannot filter or rename fields, create separate result datasets, and may charge for missing values. Use only one connection option to avoid duplicate charges.

## Cost per 1,000 records

| Check | Validation price |
|---|---:|
| Website | $0.75 |
| Email | $0.99 |
| Phone | $0.80 |
| **Total** | **$2.54** |

Assumes 1,000 records with one value per check. Excludes scraping, optional enrichment, other Apify charges and n8n hosting. Missing and duplicate values reduce n8n costs; multiple emails per record increase them. Prices recorded December 29, 2026.

Verified Web Extract is not run by this template. If added separately, it accepts only `url` or up to 50 URLs in `urls`, not `datasetId`. Its price is $0.85 per 1,000 basic pages or $3.00 per 1,000 verified pages.

## Notes and limits

- The website check uses originalStartUrl, falling back to domain. Both contact email and phone arrays are checked in full, with duplicate values checked only once per workflow run.
- Numbers in phonesUncertain are not sent for checking. Optional paid leadsEnrichment contacts are nested and are not included.
- Keep mergeContacts true to get one row per starting website.
- Phone validation checks **format only**. It does not confirm that a number is active or assigned. Numbers without a country code use `defaultCountry`, initially US.
- Email verification does not guarantee delivery. Role-based and catch-all addresses can be marked risky.
- Website checking shows whether a site responded at that moment. It is not a trust guarantee and does not prove ownership.
- The workflow stops before validation if the source has more than `maxRecords` records (default 1,000; maximum 5,000). The scraper has already run by then, so limit the scraper itself too.
- Checks run sequentially, and a check is skipped when there are no values for it. Failed or aborted runs stop the workflow. Paid start requests are not retried automatically.
- Rerunning creates new CSV files. Apify can deliver a webhook more than once.
- CSV export adds an apostrophe before potentially unsafe spreadsheet formulas, except standard international phone numbers.
- Checked offline with sample data. Not imported into a live n8n instance or executed on Apify.
