# PulseMetrics Cloud — Billing Recovery Walkthrough

6-step inside-the-app SaaS workflow compiled directly from Playwright + DemoCI in CI, featuring automatic PII & API key masking, modal automation, and cubic-eased video zooms.

> Auto-generated from Playwright UI state via `DemoCI` on `2026-12-04T05:17:45.381Z`.

## Quick Navigation

1. [Live Revenue & Overdue Pipeline](#step-1-workspace-kpis)
2. [Filter Overdue Enterprise Accounts](#step-2-filter-overdue)
3. [Automatic Pre-Capture PII Redaction](#step-3-pii-masking-table)
4. [Launch Billing Recovery Rule Builder](#step-4-open-rule-modal)
5. [Configure Enterprise Dunning Rule](#step-5-fill-rule-name)
6. [Activate Rule & Confirm Live State](#step-6-activate-rule-toast)

---

### Step 1: Live Revenue & Overdue Pipeline {#step-1-workspace-kpis}

DemoCI captures real inside-the-app SaaS states on every merge while redacting customer emails and signing secrets pre-capture.

- **Target UI Selector:** `[data-testid="kpi-strip"]`

![Live Revenue & Overdue Pipeline](assets/step-01-workspace-kpis.png)

### Step 2: Filter Overdue Enterprise Accounts {#step-2-filter-overdue}

Click interactive controls right inside your live staging UI to focus walkthroughs on high-urgency workflows.

- **Target UI Selector:** `[data-testid="filter-overdue"]`

![Filter Overdue Enterprise Accounts](assets/step-02-filter-overdue.png)

### Step 3: Automatic Pre-Capture PII Redaction {#step-3-pii-masking-table}

Sensitive selectors (.customer-email, .api-secret) are masked inside Playwright before PNG or MP4 frames ever hit disk.

- **Target UI Selector:** `[data-testid="invoice-table"]`

![Automatic Pre-Capture PII Redaction](assets/step-03-pii-masking-table.png)

### Step 4: Launch Billing Recovery Rule Builder {#step-4-open-rule-modal}

Spotlight buttons and advance real application modals cleanly via DOM bounding boxes anchored to Playwright locators.

- **Target UI Selector:** `[data-testid="btn-new-rule"]`

![Launch Billing Recovery Rule Builder](assets/step-04-open-rule-modal.png)

### Step 5: Configure Enterprise Dunning Rule {#step-5-fill-rule-name}

Automatically fill realistic workflow inputs inside modals and record updated state transitions deterministically in CI.

- **Target UI Selector:** `[data-testid="input-rule-name"]`

![Configure Enterprise Dunning Rule](assets/step-05-fill-rule-name.png)

### Step 6: Activate Rule & Confirm Live State {#step-6-activate-rule-toast}

Trigger form submission, close modals automatically, and capture final production confirmation badges with smooth cubic zoom.

- **Target UI Selector:** `[data-testid="btn-save-rule"]`

![Activate Rule & Confirm Live State](assets/step-06-activate-rule-toast.png)
