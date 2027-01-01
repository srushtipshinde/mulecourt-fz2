# MuleCourt — FZ-2 MuleTrace India Prototype

> **"Detectors accuse. MuleCourt also defends, then holds only what it can trace."**
> Built for **Incursion 2027 · Firewall Zero · FZ-2 (MuleTrace India)**.

## Key Features & Unique Innovations

1. **Four-Stage Adversarial Trial Pipeline (`Prosecutor × Money-Level Defence × Money Accountant × Bench`)**
   - **Prosecutor**: Evaluates velocity, rapid pass-through, fan-in/fan-out, dormancy wake-ups, shared device fingerprints, and NCRP complaint links with directional SHAP-style feature attributions.
   - **Money-Level Defence (`U`)**: Computes the **Money-Level Unexplained Share** `U = 1 - (supported flagged value / total flagged value)` across 6 honest profiles (*Small Merchant, Chit-Fund Organiser, Rent/PG Collector, Salary/Vendor Payout, Family/Hostel Pooling, Marketplace/Freelancer*) along three axes (**Behaviour, Relationships, Independent Corroboration**), with **Anti-Spoof Camouflage Guards**.
   - **Money Accountant (Tri-Accounting Certain Range)**: Computes **FIFO, Pro-Rata, and LIFO** bounds simultaneously to expose the exact certain range of victim funds sent onward vs. remaining in account, recommending a policy-capped proportional lien (capped at balance and traced disputed amount).
   - **Bench**: Combines all three into `Clear`, `Watch`, `Review`, or `Urgent review`, naming missing evidence.

2. **Counterfactual "One Question" Optimizer**
   - Simulates toggling each missing corroboration record (`Verified` vs `Unverified`) and identifies the single check with the highest verdict-flip and `ΔU` leverage.

3. **Live Appeal & Corroboration Replay with Audit Log**
   - Analysts or account holders can attach/verify/revoke independent records live and watch `U`, profile fits, and the Bench Verdict recompute instantaneously alongside an immutable timestamped audit log.

4. **Bounded Evidence-Triggered Recursive Tracer & Cross-Bank Data Gaps**
   - Expands upstream and downstream from flagged transfers only when one of 6 candidate triggers fires, bounded by depth and branch budget, and explicitly renders **Cross-Bank Data Gaps** rather than inferring off-dataset destinations.

5. **Collateral-Minimizing Precision Lien Planner**
   - Compares **Legacy 100% Full Account Freeze** against **MuleCourt Precision Lien Plan**, quantifying **funds not held compared with full freeze** (note: this difference includes balances on both honest and flagged accounts).

6. **Time-Slider Replay, Multilingual Case Summary (EN / हिन्दी / मराठी) & Graph Export**
   - Interactive network graph with shared-device overlay, animated Time-Slider playback, fact-only summaries in English/Hindi/Marathi, and one-click **GraphML**, **GEXF**, and **JSON** export.

## Synthetic Data, Assumptions & Limitations

- **100% Synthetic Dataset**: All accounts, handles, devices, IP/session logs, NCRP complaint IDs, and transactions in `src/data/syntheticDataset.ts` are synthetic simulations created for FZ-2 demonstration. No real personal or banking data is used.
- **Benchmark Disclaimer**: PaySim, IEEE-CIS, and Elliptic are referenced solely as methodological benchmarks and are not actual Indian UPI records.
- **Safeguard Notice**: All verdicts and risk scores are investigative risk indicators for human review, never proof of wrongdoing or legal advice.
- **Limitations**: Profile tests cover only the modelled honest archetypes; unusual legitimate accounts still require human judgment; cross-bank visibility ends at the dataset boundary.

- **Items requiring human verification:** Earlier drafts referenced an MHA SOP (2 Jan 2026) and Allahabad High Court lien-limit guidance without source links. Those citations were removed until a human reviewer verifies primary sources.

## Running Locally

```powershell
cd frontend
npm install
npm test
npm run dev
```
