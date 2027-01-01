# Layer 2 — Cycle Instruction: Order to Receipt / Order to Cash (O2C) v1.0
Detection: run if sales/revenue, AR ledger, customer master, or receipts present. Absent →
"Not present — not run", reason logged.
Objective: only real sales to approved customers, delivered before revenue, invoiced completely
at agreed price, collected to company bank, credited only with valid reason.
Assertions: occurrence, completeness, accuracy, cut-off, classification, valuation (receivables), presentation.

## Theoretical perfect flow
1. Customer onboarded (credit check, master approved ≠ sales) → 2. Order accepted, price from
approved price list, credit limit check → 3. Pick/dispatch, delivery note signed by customer/
carrier (DAP/Incoterm determines transfer) → 4. Invoice system-generated from delivery, sequence
controlled → 5. Revenue recognised on transfer of control, cut-off locked at period end →
6. Receipt matched to invoice, banked intact daily, cashier ≠ AR clerk → 7. Credit notes:
reason + evidence + approver ≠ sales/AR clerk → 8. AR ageing, dunning, provision review by
finance ≠ sales → 9. Customer master/bank-refund changes callback + approve ≠ requester.

## SoD matrix (ideal)
| Function | Role | Must differ from |
|---|---|---|
| Initiate order/price | Sales | Customer-master maintainer, credit approver |
| Authorise credit/discount/credit note | Finance/sales mgr per DoA | Salesperson, AR clerk |
| Execute dispatch | Warehouse/logistics | Sales, invoicing |
| Record invoice/AR | AR clerk / system | Cashier, credit-note approver |
| Custody receipts | Cashier/bank | AR clerk, sales |
| Reconcile AR/bank | Accountant | Cashier, AR clerk |
| Review ageing/provision | Finance manager | Sales for own customers |
Forbidden: O2C-SOD-01 customer create+credit approve same user (fictitious customer);
SOD-02 order+dispatch same user (fake delivery); SOD-03 invoice+credit note approve same user
(revenue reversal concealment); SOD-04 receipt custody+AR recording same user (lapping);
SOD-05 price master change+order same user (unauthorised discount); SOD-06 refund request+
approve+pay same user (refund diversion); SOD-07 sales+AR reconciliation same user.
Minimum headcount 4; smaller: compensating = owner review credit notes/refunds/ageing weekly,
bank receipts direct to bank (no cash), system sequence + exception reports to second person.

## Application controls catalogue
- O2C-AC-01 Customer creation: registry/tax check, duplicate name/address/IBAN check,
  creator ≠ credit approver, credit limit mandatory before first order. Block.
- O2C-AC-02 Price/discount: invoice price = approved price list/contract, discount >DoA blocks,
  price-master changes logged old/new/user, approver ≠ changer.
- O2C-AC-03 Delivery-before-invoice: invoice requires signed delivery/acceptance unless contract
  terms state otherwise (cite term); invoice date < delivery date blocks/flags cut-off.
- O2C-AC-04 Invoice sequence: system numbering, gaps/duplicates report, cancelled invoices retained.
- O2C-AC-05 Cut-off lock: dispatch/revenue period by transfer date (Incoterm), manual revenue
  journals require second approver + delivery evidence, year-end shipments in transit listed.
- O2C-AC-06 Credit notes: linked original invoice, reason code, return/acceptance evidence,
  approver ≠ creator/sales, credit note after payment → refund only to original payer IBAN.
- O2C-AC-07 Receipt allocation: bank receipt matched invoice/customer, unallocated >7d escalate,
  cash receipts banked intact, no netting cash expenses against receipts.
- O2C-AC-08 Credit limit/overdue block: order blocks if limit exceeded or >30d overdue (parameter),
  override approver + reason logged. O2C-AC-09 AR ageing + provision policy applied consistently,
  write-off approver ≠ AR clerk/sales. O2C-AC-10 Customer refund bank change: callback + hold
  mirroring P2P-AC-02. O2C-AC-11 Revenue analytics interface: orders→dispatch→invoice→GL→bank rec.
- O2C-AC-12 Related-party / intercompany sales flagged, transfer price documented.

## Monitoring controls
O2C-MC-01 Weekly credit-note + refund report reviewed. MC-02 Monthly AR ageing/DSO/overdue
review with actions. MC-03 Invoice gap/duplicate + manual invoice report monthly. MC-04
Dispatch-not-invoiced + invoiced-not-dispatched ageing weekly. MC-05 Discount/price override
log monthly. Any item reviewed (G6), missing review evidence = operating failure.

## Preventative / detective / corrective
Preventative: credit block, price-list enforcement, delivery-before-invoice block, sequence
control, refund-to-original-payer. Detective: cut-off testing, credit-note analytics, DSO/
ageing, lapping tests (receipt delay/allocation shifts), customer confirmations where available.
Corrective: revenue reversal, collection escalation, credit freeze, access removal, root cause.

## Fraud schemes to look for
Fictitious revenue/customer; premature cut-off (invoice before delivery, esp. year-end);
channel stuffing / side agreements / bill-and-hold; credit-note concealment after cash theft;
lapping of receipts; unauthorised discounts/kickbacks; refund diversion to employee IBAN;
duplicate invoice to customer; sales to related party at non-market price; cash sales skimmed
(invoice sequence gaps, cash % drop).

## Analytics formulas (full population, fraud/SoD no threshold)
Cut-off: invoice_date < delivery_date; revenue in last 5 days of period with delivery after
period-end; manual revenue JE without delivery ref. Credit notes: % of sales per customer/
salesperson, credit note ≤30d after invoice, after payment, round amounts, approver=creator.
DSO = AR/revenue×365 by customer + total, trend; ageing buckets vs provision %.
Sequence gaps: missing invoice numbers. Price variance: (invoice price−list price)/list price,
every negative beyond DoA. Lapping indicators: receipt allocation date − bank date lag,
allocation to different customer than payer name. Refund IBAN ∈ employee IBAN set.
Report every fraud/SoD instance, rank amount + % benchmark if materiality set (G6).

## Typology variations
Trading: delivery/Inventory link Critical. Manufacturing: milestone/acceptance revenue.
Services: timesheet/project acceptance, WIP/unbilled. Construction: percentage-of-completion,
certificates, retention receivable. Retail/cash: POS Z-readings, cash completeness, sequence.
SaaS: deferred revenue, contract term allocation.
