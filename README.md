# Apify lead cleaning workflows

Ready-made n8n and Apify workflows that clean scraped leads by checking emails, phone numbers, and websites.

Each folder is one importable n8n workflow, plus Apify integration settings and a setup guide. The workflows collect business or lead records with a scraper, then send contact fields to Agent Collective validation Actors.

## Templates

Validation cost is per 1,000 records and covers the checks only. Scraping, optional enrichment, other Apify charges, and n8n hosting are extra. The figures assume one value per check.

| Template | Folder | Scraper | Checks | Output | Validation cost per 1,000 records |
|---|---|---|---|---|---:|
| Google Maps to Google Sheets | [01-google-maps-to-google-sheets](01-google-maps-to-google-sheets/) | `compass/crawler-google-places` | website, email, phone | Google Sheets + review CSV | $2.54 |
| Facebook Pages contact checks | [02-facebook-pages-contact-checks](02-facebook-pages-contact-checks/) | `apify/facebook-pages-scraper` | website, email, phone | Clean CSV + review CSV | $2.54 |
| Leads email verification CSV | [03-leads-email-verification-csv](03-leads-email-verification-csv/) | `peakydev/leads-scraper-ppe` | email | Clean CSV + review CSV | $0.99 |
| Contact details, all checks | [04-contact-details-all-checks](04-contact-details-all-checks/) | `vdrmota/contact-info-scraper` | website, email, phone | Clean CSV + review CSV | $2.54 |
| LinkedIn companies, phone and website | [05-linkedin-companies-phone-website](05-linkedin-companies-phone-website/) | `harvestapi/linkedin-company` | website, phone | Clean CSV + review CSV | $1.55 |

Open a folder README for field mapping, output columns, and the full cost breakdown.

## Validation Actors

- [Email Verifier Lead Cleaner](https://apify.com/agentcollective/email-verifier-lead-cleaner)
- [Bulk Phone Number Validator](https://apify.com/agentcollective/bulk-phone-number-validator)
- [Lead Website Status Checker](https://apify.com/agentcollective/lead-website-status-checker)

## Quick setup

1. Open the template folder and read its README.
2. In n8n, import that folder's `n8n-workflow.json`.
3. Create an n8n **Header Auth** credential named `Apify API token`. Set **Name** to `Authorization` and **Value** to `Bearer YOUR_APIFY_TOKEN`. Select it on every HTTP Request node. Keep the token out of the workflow file.
4. Edit **Configure workflow**: replace any `REPLACE_WITH_...` values and adjust the scraper input and output destination.
5. Leave `approvedToRunPaidChecks` as `false` until you are ready. Set it to `true` only when you want the workflow to start paid Apify runs. Start with a small list.

Workflows import inactive. No credentials are included. `apify-integration.json` in each folder holds disabled webhook and Actor-to-Actor settings if you want to connect an existing scraper in Apify.

The n8n workflows map website fields explicitly. Google Maps records without a business website are not checked using their Google Maps listing URL.

Run `python3 validate.py` from the repository root to parse every JSON file and check workflow connections and credential placeholders without network access.

## Limits

- Phone validation checks **format only**. It does not confirm that a line is live, active, or assigned.
- The website check reports whether a site responded at that moment. It is not a trust guarantee, and it does not prove ownership.
- Email verification does not guarantee delivery. Role-based and catch-all addresses can be marked risky.
- These templates were checked offline. They were not imported into a live n8n instance or executed on Apify as part of publishing this repository.

## License

[MIT](LICENSE) © 2026 United In Nature Ventures LLC
