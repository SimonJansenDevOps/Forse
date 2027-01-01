# Layer 2 — Cycle Instruction: Purchase to Pay (P2P) v1.0
Source: Forse Cycles benchmark (Ideal System). Detection: run if AP ledger, vendor master,
purchases in TB, or bank payments to suppliers present. Absent → "Not present — not run", reason logged.
Objective: only valid goods/services from approved vendors, at agreed price, paid once, to the
vendor's verified bank account, recorded completely in correct period.
Assertions: occurrence, completeness, accuracy, cut-off, classification, rights (payable), presentation.

## Theoretical perfect flow
1. Need raised (requester) → 2. Budget/DoA check → 3. PO issued (buyer, approved vendor/price)
→ 4. Goods/services received, GRN by receiver ≠ requester/buyer → 5. Invoice received, system
3-way match PO/GRN/invoice → 6. Invoice approved per DoA (approver ≠ creator/requester) →
7. Payment proposal system-generated from due approved invoices → 8. Payment released by
treasury (releaser ≠ proposer/approver) to vendor-master IBAN → 9. Bank statement reconciled
by person ≠ payer → 10. Vendor master changes: request → independent callback to known number →
approve (≠ requester) → 7-day hold → effective. Every step system-logged user+timestamp, immutable.

## SoD matrix (ideal)
| Function | Role | Must differ from |
|---|---|---|
| Initiate need/PO | Requester/Buyer | Receiver, invoice approver |
| Authorise PO/invoice | Budget holder per DoA | Requester, vendor-master maintainer |
| Execute receipt | Warehouse/receiver | Buyer, AP clerk |
| Record invoice/AP | AP clerk | Vendor-master maintainer, payer |
| Custody/payment release | Treasury | AP clerk, invoice approver, vendor maintainer |
| Reconcile bank/AP | Accountant | Payer, AP clerk |
| Review/monitor | Finance manager | All above for own items |
Forbidden: P2P-SOD-01 vendor create+approve same user (ghost vendor); SOD-02 vendor bank change
request+approve same user (diversion); SOD-03 invoice create/record+approve same user (fictitious
AP); SOD-04 payment propose+release same user (unauthorised payment); SOD-05 PO create+GRN same
user (fake receipt); SOD-06 AP record+bank reconcile same user (concealment); SOD-07 requester+
approver same user above DoA (self-approval bypass). Minimum headcount 4 (buyer, receiver,
AP/approver split, treasury/reconciler split); smaller: compensating = owner review of vendor
changes + payment list weekly, bank alerts to second person, external accountant reconciliation —
absence of compensating control = design deficiency, severity raised.

## Application controls catalogue
- P2P-AC-01 Vendor creation: mandatory tax ID, address, bank proof; duplicate tax-ID/IBAN/name
  fuzzy check blocks; creator ≠ approver enforced by rights. Block. Evidence: vendor master + log.
- P2P-AC-02 IBAN/bank change: callback to previously known number (not number on request),
  approver ≠ changer, 7-day hold before payment to new IBAN, change-back within 30 days alerts,
  payment during hold blocks. Evidence: change log, callback note, bank statement.
- P2P-AC-03 PO mandatory above user threshold (default €0 = all purchases except defined
  categories list); PO before invoice date; split-PO detection same vendor/requester/day.
- P2P-AC-04 3-way match: invoice qty/price vs PO/GRN, tolerance >1% or €50 blocks payment
  (tolerance is control-design parameter, not materiality; report every block/bypass).
- P2P-AC-05 Duplicate invoice: same vendor+invoice no, or vendor+amount+date±7d, or same
  amount+IBAN different invoice no → block/warn with override reason + approver ≠ AP clerk.
- P2P-AC-06 DoA workflow: approval limits by amount/category, self-approval blocked by rights,
  delegation only documented + time-boxed, emergency bypass logged + next-day review.
- P2P-AC-07 Payment proposal only from approved, due, matched invoices; manual payment requires
  second approver + reason; beneficiary IBAN must equal vendor-master IBAN at release.
- P2P-AC-08 Cut-off: GRN without invoice accrued; invoice after year-end for prior receipt
  flagged; AP ageing + debit balances reviewed. P2P-AC-09 Dormant vendor reactivation = new
  vendor procedure. P2P-AC-10 Employee/director IBAN = vendor IBAN match blocks + alerts.
- P2P-AC-11 Masterfile change log immutable, all fields old/new/user/timestamp/reason.
  P2P-AC-12 Interface AP→GL→bank reconciled, breaks aged >7d escalate.

## Monitoring controls
P2P-MC-01 Weekly vendor-master change report reviewed by finance manager (evidence: sign-off).
MC-02 Monthly duplicate/round/just-below-limit payment analytics reviewed. MC-03 AP ageing,
debit balances, unmatched GRN monthly. MC-04 Blocked-match + override log monthly review.
MC-05 Dormant/new vendor first-payment report. Thresholds: any item (fraud rule G6), review
evidence missing = operating failure of monitoring control.

## Preventative / detective / corrective
Preventative: rights-enforced SoD, 3-way match block, IBAN hold+callback, DoA workflow,
duplicate block. Detective: change-log review, duplicate analytics, bank rec, vendor statement
rec, employee-IBAN correlation. Corrective: payment recall procedure, vendor freeze, access
removal, root-cause + control fix tracked to closure.

## Fraud schemes to look for
Ghost vendor (create+approve, no PO/GRN, rapid first payment); IBAN diversion incl. temporary
change→pay→change-back (current master looks clean — only change log × bank × employee/director
IBAN correlation catches); duplicate payment; split purchases below DoA; fictitious GRN;
kickback pricing; dormant vendor hijack; manual payment bypass; expense-claim IBAN reuse.

## Analytics formulas (full population, no amount threshold for fraud/SoD)
Duplicate: group by (vendor, invoice_no) count>1; (vendor, amount) date diff ≤7d.
Ghost score per vendor: creator=approver + no PO + no GRN + first payment ≤30d after creation
+ IBAN change ≤7d before payment (each flag listed, sum shown, any ≥2 = finding).
IBAN diversion: bank beneficiary IBAN ≠ vendor master IBAN at payment date (reconstruct from
change log timeline); beneficiary IBAN ∈ employee/director IBAN set; change→pay→revert ≤30d.
Bypass: approver=requester OR amount>approver DoA OR no PO/GRN where required.
Just-below-limit: amount in [90%,100%) of DoA limit, count per requester/vendor.
Round amounts, weekend payments, dormant vendor (>180d) paid, vendor = employee address/phone.
Report every instance, rank amount desc, % benchmark if materiality set (G6).

## Typology variations
Trading/manufacturing: inventory-linked P2P Critical, 3-way match core. Services: GRN =
service acceptance by budget holder, timesheet/milestone evidence. Construction: subcontractor
certificates, retention. Holding: related-party vendors flagged RP cycle link. Small entity:
compensating controls above, never waive SOD-01/02/04 testing.
