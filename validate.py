#!/usr/bin/env python3
"""Offline checks for the workflow template repository."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TEMPLATE_DIRS = [
    "01-google-maps-to-google-sheets",
    "02-facebook-pages-contact-checks",
    "03-leads-email-verification-csv",
    "04-contact-details-all-checks",
    "05-linkedin-companies-phone-website",
]
PLACEHOLDER_CREDENTIAL_IDS = {
    "REPLACE_WITH_APIFY_CREDENTIAL_ID",
    "REPLACE_WITH_WEBHOOK_CREDENTIAL_ID",
    "REPLACE_WITH_GOOGLE_CREDENTIAL_ID",
}
SECRET_PATTERNS = [
    re.compile(r"apify_api_[A-Za-z0-9]+", re.I),
    re.compile("/" + "workspace" + r"\b"),
    re.compile("/" + "home/" + r"[A-Za-z0-9._-]+"),
    re.compile("/" + "Users/" + r"[A-Za-z0-9._-]+"),
    re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}"),
]


def fail(message: str) -> None:
    print(f"FAIL: {message}")
    raise SystemExit(1)


def load_json(path: Path):
    try:
        return json.loads(path.read_text())
    except Exception as exc:  # noqa: BLE001
        fail(f"{path.relative_to(ROOT)} is not valid JSON: {exc}")


def scan_text(path: Path) -> None:
    text = path.read_text(errors="replace")
    for pattern in SECRET_PATTERNS:
        match = pattern.search(text)
        if match:
            fail(f"{path.relative_to(ROOT)} contains {match.group(0)!r}")


def check_workflow(path: Path) -> None:
    data = load_json(path)
    if data.get("active") is not False:
        fail(f"{path.relative_to(ROOT)} must import inactive")
    nodes = data.get("nodes") or []
    names = {node.get("name") for node in nodes}
    connections = data.get("connections") or {}
    for source, outputs in connections.items():
        if source not in names:
            fail(f"{path.relative_to(ROOT)} connection source missing: {source}")
        for branch in outputs.get("main") or []:
            for target in branch or []:
                dest = target.get("node")
                if dest not in names:
                    fail(f"{path.relative_to(ROOT)} connection target missing: {dest}")
    for node in nodes:
        for cred in (node.get("credentials") or {}).values():
            cred_id = cred.get("id")
            if cred_id not in PLACEHOLDER_CREDENTIAL_IDS:
                fail(
                    f"{path.relative_to(ROOT)} node {node.get('name')!r} "
                    f"has non-placeholder credential id {cred_id!r}"
                )


def check_integration(path: Path) -> None:
    data = load_json(path)
    text = path.read_text()
    if '"isEnabled": true' in text or '"isEnabled":true' in text:
        fail(f"{path.relative_to(ROOT)} has an enabled webhook")
    safe = data.get("safeApifyToN8n") or {}
    headers = ((safe.get("body") or {}).get("headersTemplate")) or ""
    if "REPLACE_WITH_SECRET_WHEN_CONFIGURING" not in headers:
        fail(f"{path.relative_to(ROOT)} webhook secret is not a placeholder")
    bodies = [safe.get("body") or {}]
    for item in data.get("directActorIntegrations") or []:
        bodies.append(((item.get("webhookRequest") or {}).get("body")) or {})
        console = ((item.get("consoleSetup") or {}).get("actorInput")) or {}
        if console.get("datasetId") != "{{resource.defaultDatasetId}}":
            fail(f"{path.relative_to(ROOT)} console input is missing datasetId")
    for body in bodies:
        if body.get("shouldInterpolateStrings") is not True:
            fail(f"{path.relative_to(ROOT)} webhook must interpolate strings")
        try:
            payload = json.loads(body.get("payloadTemplate") or "")
        except Exception:
            fail(f"{path.relative_to(ROOT)} payloadTemplate is not valid JSON")
        if payload.get("datasetId") != "{{resource.defaultDatasetId}}":
            fail(f"{path.relative_to(ROOT)} payload is missing datasetId")


def main() -> None:
    json_files = sorted(ROOT.rglob("*.json"))
    if not json_files:
        fail("no JSON files found")
    for path in json_files:
        load_json(path)
        scan_text(path)
        print(f"JSON OK  {path.relative_to(ROOT)}")

    for path in sorted(ROOT.rglob("*")):
        if not path.is_file() or ".git" in path.parts:
            continue
        if path.name == "test_classification.js":
            continue
        if path.suffix in {".md", ".py", ".js", ".json"} or path.name in {"LICENSE", ".gitignore"}:
            scan_text(path)

    manifest = load_json(ROOT / "field-manifest.json")
    for folder in TEMPLATE_DIRS:
        directory = ROOT / folder
        if not directory.is_dir():
            fail(f"missing folder {folder}")
        for name in ("README.md", "n8n-workflow.json", "apify-integration.json"):
            if not (directory / name).is_file():
                fail(f"missing {folder}/{name}")
        if folder not in manifest:
            fail(f"field-manifest.json missing {folder}")
        check_workflow(directory / "n8n-workflow.json")
        check_integration(directory / "apify-integration.json")
        workflow = load_json(directory / "n8n-workflow.json")
        combine = next(node for node in workflow["nodes"] if node["name"] == "Combine results")
        code = combine["parameters"]["jsCode"]
        for token in ("partially_verified", "requires_review", "classifyRecord"):
            if token not in code:
                fail(f"{folder} Combine results is missing {token}")
        names = {node["name"] for node in workflow["nodes"]}
        if "Check duplicate delivery" not in names:
            fail(f"{folder} is missing Check duplicate delivery")
        workflow_text = json.dumps(workflow)
        if "$getWorkflowStaticData" in workflow_text:
            fail(f"{folder} still uses workflow static data for dedupe")
        if "agent-assurance-processed-datasets" not in workflow_text:
            fail(f"{folder} must use the named processed dataset store")
        if "Mark dataset done" not in names or "Write processing marker" not in names or "Write scrape processing marker" not in names:
            fail(f"{folder} must claim a dataset before paid checks and mark it done after")
        mark_done = next(node for node in workflow["nodes"] if node["name"] == "Mark dataset done")
        if mark_done.get("type") != "n8n-nodes-base.httpRequest":
            fail(f"{folder} Mark dataset done must be an HTTP Request node")
        combine_targets = [
            target.get("node")
            for branch in ((workflow.get("connections") or {}).get("Combine results") or {}).get("main") or []
            for target in branch or []
        ]
        if "Mark dataset done" in combine_targets:
            fail(f"{folder} must not mark the dataset done before the outputs run")
        if "Outputs finished" not in names:
            fail(f"{folder} must wait for the output branches before marking the dataset done")
        for node in workflow["nodes"]:
            if node.get("type") != "n8n-nodes-base.code":
                continue
            code = str((node.get("parameters") or {}).get("jsCode") or "")
            for banned in ("helpers.httpRequest", "httpRequestWithAuthentication", "require(", "fetch("):
                if banned in code:
                    fail(f"{folder} Code node {node['name']} must not use {banned}")
        configure_node = next(node for node in workflow["nodes"] if node["name"] == "Configure workflow")
        configure_names = {
            assignment.get("name")
            for assignment in configure_node["parameters"]["assignments"]["assignments"]
        }
        if "forceRecheck" not in configure_names:
            fail(f"{folder} Configure workflow must include forceRecheck")
        timeout_value = next(
            (
                assignment.get("value")
                for assignment in configure_node["parameters"]["assignments"]["assignments"]
                if assignment.get("name") == "processingTimeoutMinutes"
            ),
            None,
        )
        if timeout_value != 120:
            fail(f"{folder} Configure workflow must default processingTimeoutMinutes to 120")
        capture = next(node for node in workflow["nodes"] if node["name"] == "Capture scraper run")
        capture_code = capture["parameters"]["jsCode"]
        if "claimDatasetId" not in capture_code or "defaultDatasetId" not in capture_code:
            fail(f"{folder} Capture scraper run must claim the scraper dataset before paid checks")
        duplicate = next(node for node in workflow["nodes"] if node["name"] == "Check duplicate delivery")
        duplicate_code = duplicate["parameters"]["jsCode"]
        if "claimDatasetId" not in duplicate_code:
            fail(f"{folder} Check duplicate delivery must pass the dataset ID to the persistent claim")
        collect = next(node for node in workflow["nodes"] if node["name"] == "Collect source")
        collect_code = collect["parameters"]["jsCode"]
        if "filterSourceRecords" not in collect_code or "s.reader.items.length > s.config.maxRecords" not in collect_code:
            fail(f"{folder} Collect source must drop non-records before the maxRecords check")
        combine_code = next(node for node in workflow["nodes"] if node["name"] == "Combine results")["parameters"]["jsCode"]
        if "template:" in combine_code.split("function stableKey", 1)[-1][:900]:
            fail(f"{folder} stableKey still falls back to a shared template key")
        configure = next(node for node in workflow["nodes"] if node["name"] == "Configure workflow")
        if configure.get("type") != "n8n-nodes-base.set":
            fail(f"{folder} Configure workflow must be an Edit Fields Set node")
        scraper_cap = next(
            (
                assignment.get("value")
                for assignment in configure["parameters"]["assignments"]["assignments"]
                if assignment.get("name") == "scraperMaxTotalChargeUsd"
            ),
            None,
        )
        if scraper_cap != 1:
            fail(f"{folder} default scraper spending cap must be 1")
        if "Overview" not in names:
            fail(f"{folder} is missing the overview sticky note")
        for node in workflow["nodes"]:
            if node.get("type") != "n8n-nodes-base.stickyNote" or node.get("name") == "Overview":
                continue
            words = str((node.get("parameters") or {}).get("content") or "").split()
            if len(words) > 50:
                fail(f"{folder} sticky note {node['name']} is {len(words)} words; section notes must be 50 words or fewer")
        if folder == "01-google-maps-to-google-sheets":
            if workflow.get("name") != "Find and Validate Google Maps Business Leads with Apify and Google Sheets":
                fail("template 01 workflow name is out of date")
            update = next((node for node in workflow["nodes"] if node["name"] == "Update deteriorated leads in Google Sheets"), None)
            if not update or update.get("type") != "n8n-nodes-base.googleSheets":
                fail("template 01 is missing the Google Sheets update for deteriorated leads")
            params = update.get("parameters") or {}
            matching = ((params.get("columns") or {}).get("matchingColumns")) or []
            if params.get("operation") != "update" or matching != ["dedupe_key"]:
                fail("template 01 deteriorated-lead write must be an update matched on dedupe_key")
            prepare_update = next(node for node in workflow["nodes"] if node["name"] == "Prepare deteriorated sheet rows")
            prepare_upsert = next(node for node in workflow["nodes"] if node["name"] == "Prepare sheet rows")
            update_code = prepare_update["parameters"]["jsCode"]
            mapped = ((update.get("parameters") or {}).get("columns") or {}).get("value") or {}
            for field in ("email", "email_status", "phone", "phone_status", "website", "website_status", "source_dataset", "record_status", "review_reason", "last_checked_at"):
                if field not in update_code or field not in mapped:
                    fail(f"template 01 deteriorated update must write current {field}")
            if "requires_review" not in update_code:
                fail("template 01 deteriorated sheet rows must set last_checked_at for requires_review")
            if "last_checked_at" not in prepare_upsert["parameters"]["jsCode"]:
                fail("template 01 upserted sheet rows must set last_checked_at")
        for node in workflow["nodes"]:
            if node.get("name", "").startswith("Start ") and node.get("type") == "n8n-nodes-base.httpRequest":
                url = str((node.get("parameters") or {}).get("url") or "")
                if "maxTotalChargeUsd" not in url or "maxItems" not in url:
                    fail(f"{folder} {node['name']} is missing spending caps")
        ready = (workflow.get("connections") or {}).get("Ready to use") or {}
        seen_targets = []
        for branch in ready.get("main") or []:
            for target in branch or []:
                dest = target.get("node")
                if dest in seen_targets:
                    fail(f"{folder} Ready to use connects more than one branch to {dest}")
                seen_targets.append(dest)
        print(f"TEMPLATE OK  {folder}")

    print("All checks passed.")


if __name__ == "__main__":
    main()
