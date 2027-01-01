# MuleCourt FZ-2: 3-Minute Guided Demo Script (`DEMO.md`)

> **Disclaimer:** All accounts, complaints, devices, sessions, and transfers in `demo-16` and `scale-180-split` are **100% synthetic simulations**. Verdicts are risk indicators for human review, never proof of wrongdoing.

Total runtime: **3 minutes (180 s)**. Click **Start 3-Min Guided Demo (simulated)** in the app, and use **Reset** between runs.

---

## Step 1 — Alert Queue & Complaint (20 s)
- **Screen:** Alert Queue & Look-Alikes (`demo-16`)
- **Spoken points:**
  - "This simulated complaint (`NCRP-2026-88412`) traces **Rs 50,000** from `ACC-VICTIM-01`."
  - "Detectors flag high-velocity bursts — but look-alikes like `ACC-KIRANA-01` (Clear, `U = 0%`) and `ACC-CHIT-01` (Review, `U = 100%`) sit next to camouflage mule `ACC-MULE-B`."

## Step 2 — Money Trail & Cross-Bank Gap (35 s)
- **Screen:** Graph & Time-Slider (seeded on `ACC-MULE-B`)
- **Spoken points:**
  - "Transfers split through `ACC-MULE-A` → `ACC-MULE-B` → `C1/C2` → `D1`."
  - "Tracing stops explicitly at `EXT-BANK-GAP` — MuleCourt marks cross-bank data gaps instead of guessing off-dataset destinations."

## Step 3 — Prosecutor vs Defence (`ACC-MULE-B`) (35 s)
- **Screen:** Case Trial Bench (`ACC-MULE-B`)
- **Spoken points:**
  - "Prosecutor risk is **98/100**; Defence computes **U = 100%** unexplained value with anti-spoof warnings -> **Urgent review**."
  - "Tri-accounting shows the exact certain range: **Rs 40,000–50,000** sent onward and **Rs 0–10,000** still in account. Policy-capped pro-rata lien: **Rs 7,143**."

## Step 4 — Counterfactual "One Question" (`ACC-CHIT-01`) (30 s)
- **Screen:** Case Trial Bench (`ACC-CHIT-01`)
- **Spoken points:**
  - "`ACC-CHIT-01` has low Prosecutor risk (**28/100**) but sits at **Review** (`U = 100%`) solely because its signed member roster (`CORR-CHIT-ROSTER`) is unverified."
  - "The 'One Question' check identifies the exact record with the highest verdict-flip leverage."

## Step 5 — Verify Roster Live (30 s)
- **Screen:** Case Trial Bench (`ACC-CHIT-01`, simulated verification triggered automatically by Step 5)
- **Spoken points:**
  - "Attaching verified proof drops **U** from **100%** to **0%**, flips the verdict from **Review** to **Clear**, and appends a timestamped entry to the appeal audit log."

## Step 6 — Precision Lien Plan & Honest Limits (30 s)
- **Screen:** Precision Freeze Planner
- **Spoken points:**
  - "Across `demo-16`, legacy full-freeze rules lock **Rs 1,46,500**."
  - "MuleCourt recommends **Rs 37,529** in traced liens (**Rs 0** on every account with no traced victim money): **Rs 2,148** (`ACC-MULE-A`), **Rs 7,143** (`ACC-MULE-B`), **Rs 11,800** (`ACC-MULE-C1`), **Rs 16,438** (`ACC-MULE-C2`) — leaving **Rs 1,08,971 not held compared with full freeze**."
  - "Measured on the 180-account synthetic holdout (seeds `202702` & `202799`): Rules `33/49/1/0` (FAR `100%`), ML-only `34/0/0/49` (FAR `0%`), MuleCourt `34/3/0/46` (FAR `6.1%`, the 3 pending-evidence look-alikes). On real PaySim data (`0.13%` fraud, no devices/invoices; see `docs/EVALUATION.md`), Stage 3 falls back to Rules (`1.5%`–`4.5%` precision, `3.5%`–`4.1%` FAR) while the unweighted logistic model predicts `0` positives (`Recall = 0.0%`)."

## Reset check
- Click **Reset** in the Guided Demo bar to restore `CORR-CHIT-ROSTER` to unverified and clear the audit log.
