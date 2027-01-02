# Forse Cycles — Canonical (integrated, for Simon sign-off)

Status: integrated per Simon rulings 2027-01-02 (relayed by Goby). Not canonical until Simon signs off.
Rulings: A) 20 cycles merged, Close & Reporting joins minimum → 12 minimum + 8 conditional. B) Starreveld (correct spelling; consistency questions with clearly right answer are decided without asking Simon). C) All 50 Typology Risk Focus risks mapped into 12×20 matrix below; Pax reviews placement. D) Close & Reporting full cycle.

## 1. Cycle catalogue (20 = 3 always-applicable + 9 minimum-expected + 8 conditional)
Simon scoping correction 2027-01-02: all minimum cycles have one condition — FS must contain related elements (O2C revenue/receivables, P2P cost/expenditure/inventory/payables, etc.), so in that sense all conditional. HOWEVER journals (RJ/NRJ) and Close & Reporting need no testing — existence of financial data makes them applicable. Most minimums expected always present.
Scoping rule: RJ/NRJ/CLOSE always applicable when financial data exists (no presence test). The other 9 minimum cycles are expected present, conditional on FS element presence with cited evidence: Leader tests presence (FS line/element cited), Confirmation challenges, absent minimum recorded with citation, never silently skipped. 8 conditional cycles run only when detected.
Minimum-expected (9) + always-applicable (3): O2C Order-to-Cash (code O2C; Pax Space alias O2R retired, mapped O2R→O2C), P2P Purchase-to-Pay, CASH Cash & Bank, INVST Investment, PPE Fixed Assets, INTANG Intangible Assets, PAY Personnel/Payroll, OPEX Other Expenses, INV Inventory, RJ Routine Journals, NRJ Non-Routine Journals, CLOSE Close & Reporting.
Conditional (run only when Team Leader detects them in data, Confirmation-challenged): FIN Loans & Financing, TAX Tax, EQ Equity, PROV Provisions & Estimates, LEASE Leases, RP Related Parties/Intercompany & Consolidation, CTR Contracts/M&A, MFG Manufacturing/Production.
Codes CTR/MFG are new unique codes. Order above is catalogue order; typology core/conditional/absent lists, risk owner cycles and exports reference these codes only.
Boundary handovers: MFG owns WIP/costing/yield, INV owns stock existence/valuation/NRV; CTR owns contract terms/M&A accounting, O2C/P2P own transaction execution under those terms; CLOSE owns cut-off integrity/subsequent events/going-concern consistency, RJ/NRJ own journal testing, FS Math/Cast own cast/call.

## 2. Typology gate
Team Leader determines Starreveld typology upfront (12 typologies, §5), Confirmation challenges agree/disagree only, Coordinator cannot release cycle bots without agreed typology (D13 hard gate). Human override in Decisions only with rationale logged, Confirmation still gates after override. Output: typology, confidence, evidence signals, expected minimum/conditional/absent cycles, verbandcontroles, expected controls, inherent risks. Typology memorandum skeleton retained.

## 3. Typology risk: one 12×20 matrix, two level systems mapped
Matrix cell level (inherent risk): Critical / Elevated / Standard / Not expected.
Risk Focus level (response obligation): mandatory / default / optional.
Mapping: Critical→mandatory focus risks locked; Elevated→default (mandatory where risk is fraud/significant-flagged); Standard→optional/default per setting; Not expected→cycle absent unless detected, then re-rate.
Settings › Audit Methodology is the app-wide UI over the matrix (D14/D15): defaults editable app-wide, inherited snapshot pinned at engagement creation, mandatory risks cannot be switched off at engagement, company/engagement override only for non-mandatory with reason logged and shown in report, reset to shipped defaults, change log. Firm-specific risks may be added; no silent lowering below mandatory; self-improver proposes, never activates (D15). Disposition per risk: applicable / not applicable (cite) / applicable but immaterial (materiality rule §7). Confirmation gates dispositions.
Base risks: one per cycle, 20 total (18→20 with CTR/MFG), same semantics.
Risk toggles on the prototype page are in-memory only, not a persisted firm setting.

## 4. Per-cycle record (union)
Objective/assertions; theoretical-best flow (actor/system/document); SoD matrix (Initiate/Authorise/Execute/Record/Custody/Reconcile/Review) with forbidden never-pairs + risk, minimum headcount, compensating controls; what-can-go-wrong; ideal manual controls; application controls (ID, objective, exact rule/tolerance, block vs warning, frequency, evidence/log, assertion; 6 types); monitoring controls; preventative/detective/corrective measures; ITGC dependencies (7 domains) + 3-leg reliance rule (design + operating + ITGC, else no reliance); evidence to demand/reference style; Worker tests; blind Reviewer challenge (re-derive from primary rows, no worker reasoning); fraud indicators/red-flag analytics (indicators only, no fraud assertion without chain); Pass/Finding/Blocked rules with design/operating/blocked labels; typology variations; open decision.
Bot Never boundaries, human sign-off, never show Simon as RA unless qualified. Instruction-file skeleton retained.

## 5. The 50 Typology Risk Focus risks mapped into the matrix
Owner-first cycles are the matrix cells carrying the focus flag; level/fraud flag per Pax Space. Placement review by Pax. Full why/signal/required-response text in §5a (standalone; source shared Forse Cycles Space).
| ID | Typology | Risk | Focus level | Fraud candidate | Owner cycles (matrix cells) |
|---|---|---|---|---|---|
| R01 | Wholesale trading | Period-end sales push: channel stuffing, returns and rebates landing after year-end | mandatory | yes | O2C · INV · NRJ |
| R02 | Wholesale trading | Slow-moving and obsolete stock carried at full cost | mandatory | no | INV · PROV |
| R03 | Wholesale trading | Supplier rebates and bonuses recognised early, or netted against cost incorrectly | default | no | P2P · O2C · TAX |
| R04 | Wholesale trading | Customer credit concentration and limits quietly exceeded | default | no | O2C · PROV |
| R05 | Wholesale trading | Consignment and dropship cut-off: stock and sales recorded that were never the company's | optional | no | INV · O2C |
| R06 | Retail trading | Cash skimming, voids and refunds abused at the till | mandatory | yes | O2C · CASH · PAY |
| R07 | Retail trading | Shrinkage and stock theft hidden in stock adjustments | mandatory | no | INV |
| R08 | Retail trading | Gift-card, loyalty and returns liabilities understated | default | no | O2C · PROV |
| R09 | Retail trading | E-commerce cut-off: paid-not-delivered sales and returns in transit | default | no | O2C · INV · TAX |
| R10 | Retail trading | Store leases and fit-out: onerous stores and impaired assets carried too long | optional | no | LEASE · PPE · PROV |
| R11 | Intermediary / commission | Principal vs agent: commission presented gross as revenue (or the reverse) | mandatory | no | O2C · CLOSE |
| R12 | Intermediary / commission | Commission calculated on incomplete or wrong underlying volume | mandatory | no | O2C · RP |
| R13 | Intermediary / commission | Client money commingled with own cash; amounts owed to principals incomplete | mandatory | yes | CASH · O2C |
| R14 | Intermediary / commission | Fictitious or round-tripped transactions created to earn commission | default | yes | O2C · CASH · RP · NRJ |
| R15 | Homogeneous mass production | Yield loss and process variance hiding theft, waste or unrecorded by-product sales | mandatory | yes | MFG · INV · O2C |
| R16 | Homogeneous mass production | Overhead absorption and standard costs inflating inventory value | mandatory | no | MFG · INV · PPE |
| R17 | Homogeneous mass production | Environmental, decommissioning and major-maintenance obligations underprovided | mandatory | no | PROV · PPE · MFG |
| R18 | Homogeneous mass production | Raw-material and energy purchase commitments turning onerous; hedging misapplied | default | no | P2P · PROV · FIN |
| R19 | Heterogeneous / series production | Work in progress parked: costs capitalised in series that will never complete profitably | mandatory | no | MFG · INV · PROV |
| R20 | Heterogeneous / series production | Bills of material and routing changes shifting cost between products and periods | default | no | MFG · INV · NRJ |
| R21 | Heterogeneous / series production | Obsolete components after model or customer changes | mandatory | no | INV · PROV |
| R22 | Heterogeneous / series production | Scrap and rework unrecorded, or scrap sold off-book | default | yes | MFG · INV · O2C |
| R23 | Job-order / project production | Percentage-of-completion optimism: profit taken ahead of physical progress | mandatory | no | CTR · O2C · PROV |
| R24 | Job-order / project production | Loss-making projects unprovided; costs shifted between jobs to hide them | mandatory | yes | PROV · INV · PAY |
| R25 | Job-order / project production | Unapproved variations and claims recognised as revenue | default | no | CTR · O2C · RP |
| R26 | Job-order / project production | Subcontractor and materials cut-off; retentions and guarantees misstated | default | no | CTR · P2P · O2C · FIN |
| R27 | Agricultural / extractive | Unrecorded cash and private sales of produce or output | mandatory | yes | O2C · CASH · INV |
| R28 | Agricultural / extractive | Biological assets, standing crop and livestock: count and valuation manipulated | mandatory | no | INV · PROV |
| R29 | Agricultural / extractive | Subsidy and quota income recognised before conditions are met; clawback unprovided | default | no | O2C · PROV · TAX |
| R30 | Agricultural / extractive | Restoration obligations and seasonal cut-off: harvest in store, settlements pending | default | no | PROV · INV · O2C |
| R31 | Services with goods movement | Services performed not invoiced — or invoiced not performed | mandatory | no | O2C |
| R32 | Services with goods movement | Customer goods lost, damaged or misappropriated; liability unprovided | mandatory | yes | PROV · O2C · CASH |
| R33 | Services with goods movement | Fuel theft, private use and subcontractor overbilling | default | yes | OPEX · P2P · PPE |
| R34 | Services with goods movement | Tariffs, surcharges and indexation misapplied; in-transit cut-off | default | no | O2C |
| R35 | Services with fixed capacity | Occupancy and funded volume overstated for tariffs or subsidy | mandatory | yes | O2C · PROV |
| R36 | Services with fixed capacity | Advance payments and deferred income released before capacity is delivered | mandatory | no | O2C · CLOSE |
| R37 | Services with fixed capacity | Cash and card sales bypassing the booking/capacity system | default | yes | O2C · CASH |
| R38 | Services with fixed capacity | Capacity assets impaired or lease/fixed-cost commitments hidden | default | no | PPE · LEASE · FIN |
| R39 | Knowledge / professional services | WIP that will never be billed carried as an asset | mandatory | no | O2C · PROV |
| R40 | Knowledge / professional services | Fixed-fee revenue recognised ahead of work performed | mandatory | no | O2C |
| R41 | Knowledge / professional services | Time shifted between clients or periods; write-offs hidden | default | yes | PAY · O2C · NRJ |
| R42 | Knowledge / professional services | Partner/shareholder remuneration and related entities distorting profit | default | no | PAY · EQ · RP · TAX |
| R43 | Financial institutions | Illiquid instruments and loan books valued on stale or model marks | mandatory | no | INVST · PROV |
| R44 | Financial institutions | Credit-loss and insurance technical provisions understated | mandatory | no | PROV · INVST |
| R45 | Financial institutions | Regulatory capital and solvency window-dressed at reporting dates | mandatory | yes | FIN · EQ · NRJ · CLOSE |
| R46 | Financial institutions | Client assets/money segregation shortfalls; conduct and mis-selling liabilities | default | yes | CASH · PROV |
| R47 | Non-profit / public / households | Earmarked subsidy and donor funds spent outside conditions; clawback unprovided | mandatory | no | O2C · PROV · CLOSE |
| R48 | Non-profit / public / households | Donations, collections and membership income skimmed or incomplete | default | yes | O2C · CASH |
| R49 | Non-profit / public / households | Reserves masking a structural deficit; continuity assumed, not evidenced | default | no | EQ · CLOSE · FIN |
| R50 | Non-profit / public / households | Procurement, grants and board conflicts: spending directed to related parties | default | yes | P2P · RP · PAY |

### 12×20 cell levels (proposed, for Simon sign-off)
C=Critical, E=Elevated, S=Standard, —=Not expected. Derivation: mandatory-risk owner cell = Critical; default/optional-risk owner or typology-core cycle = Elevated; minimum/conditional cycle otherwise = Standard; conditional cycle absent for typology = Not expected. CTR Elevated for Job-order (R23/R25/R26); MFG Critical for mass production typologies.

| Typology | O2C | P2P | CASH | INVST | PPE | INTANG | PAY | OPEX | INV | RJ | NRJ | CLOSE | FIN | TAX | EQ | PROV | LEASE | RP | CTR | MFG |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Wholesale | C | E | E | S | S | S | E | E | C | E | C | E | S | E | S | C | S | S | — | — |
| Retail | C | E | C | S | E | S | C | E | C | S | E | E | S | E | S | E | E | S | — | — |
| Intermediary | C | S | C | S | S | S | E | E | S | S | E | C | S | E | S | S | S | C | — | — |
| Mass homog. | C | E | E | S | C | S | E | E | C | S | E | E | E | E | S | C | S | S | — | C |
| Mass hetero. | E | E | E | S | E | S | E | E | C | S | E | E | S | E | S | C | S | S | — | C |
| Job-order | C | E | E | S | S | S | C | E | C | S | E | E | E | E | S | C | S | E | E | — |
| Agricultural | C | E | C | S | E | S | E | E | C | S | S | E | S | E | S | C | S | S | — | — |
| Serv.+goods | C | E | C | S | E | S | E | E | S | S | E | E | S | E | S | C | S | S | — | — |
| Serv. capacity | C | S | E | S | E | S | E | E | S | S | E | C | E | E | S | C | E | S | — | — |
| Knowledge | C | S | E | S | S | S | E | E | S | S | E | E | S | E | E | C | S | E | — | — |
| Financial | S | S | E | C | S | S | E | E | S | S | C | C | C | E | C | C | S | S | — | — |
| Non-profit | C | E | E | S | S | S | E | E | S | S | E | C | E | S | E | C | S | E | — | — |

## 5a. Full risk text (why / signal / required response)

**R01 Period-end sales push: channel stuffing, returns and rebates landing after year-end** (Wholesale trading; mandatory; fraud candidate; owner O2C · INV · NRJ)
- Why: Volume targets and bonus thresholds reward shipping before period-end; the reversal arrives as January credit notes, returns and rebate settlements.
- Signal: Sales spike in final days; post-period credit notes/returns to period-end customers; margin dip after year-end.
- Required response: Dispatch-based cut-off on 100% population; post-period credit-note and returns analysis; rebate accrual recomputed from contracts.

**R02 Slow-moving and obsolete stock carried at full cost** (Wholesale trading; mandatory; owner INV · PROV)
- Why: Wide assortments age quietly; purchasing for volume discounts builds stock that sales never clears.
- Signal: Ageing buckets growing; turnover falling while stock rises; SKUs with no movement in 12 months.
- Required response: Ageing and turnover analysis; provision vs actual write-off history; NRV checked against post-period selling prices.

**R03 Supplier rebates and bonuses recognised early, or netted against cost incorrectly** (Wholesale trading; default; owner P2P · O2C · TAX)
- Why: Rebate tiers are complex and often settled long after purchase; optimism pulls income forward.
- Signal: Rebate receivable growing faster than purchases; year-end purchases spike just over a tier threshold.
- Required response: Recompute from contract terms on eligible purchases only; trace settlement after period-end; challenge tier assumptions.

**R04 Customer credit concentration and limits quietly exceeded** (Wholesale trading; default; owner CTR · O2C · PROV)
- Why: A few large customers dominate; commercial pressure overrides credit limits and insurance caps.
- Signal: Overdue balances concentrated; receivable days beyond stated terms; limits raised near period-end.
- Required response: Ageing and subsequent-cash test; exposure vs credit limit/insurance per customer; bad-debt provision challenge.

**R05 Consignment and dropship cut-off: stock and sales recorded that were never the company's** (Wholesale trading; optional; owner INV · O2C)
- Why: Goods held for or shipped directly by third parties blur ownership and dispatch timing.
- Signal: Stock at third parties; sales without warehouse movement; consignment stock in count.
- Required response: Ownership and cut-off per arrangement; third-party confirmations; sales-without-dispatch listing explained.

**R06 Cash skimming, voids and refunds abused at the till** (Retail trading; mandatory; fraud candidate; owner O2C · CASH · PAY)
- Why: High cash volume and many operators make small, repeated extraction hard to see in totals.
- Signal: Void/refund/no-sale rates by operator and store; cash share of sales falling without explanation.
- Required response: POS exception analytics by operator/store; Z-readings to cash/card/bank; refund authorisation inspection.

**R07 Shrinkage and stock theft hidden in stock adjustments** (Retail trading; mandatory; owner INV)
- Why: Open shelves and staff access guarantee some shrinkage; excess shrinkage is theft or process failure until proven otherwise.
- Signal: Shrinkage % above norm or diverging between comparable stores; adjustments by custodian.
- Required response: Shrinkage vs norm per store/category; adjustment log analysis; count evidence quality review.

**R08 Gift-card, loyalty and returns liabilities understated** (Retail trading; default; owner CTR · O2C · PROV)
- Why: Cards sold are cash now, obligation later; breakage assumptions flatter revenue if set optimistically.
- Signal: Gift-card liability flat while sales grow; breakage income recognised early; returns rate rising.
- Required response: Liability roll-forward from sales/redemptions; breakage policy vs redemption history; returns provision vs actuals.

**R09 E-commerce cut-off: paid-not-delivered sales and returns in transit** (Retail trading; default; owner O2C · INV · TAX)
- Why: Payment, dispatch, delivery and return happen on different days; revenue follows cash too easily.
- Signal: Deferred income small vs orders in transit; January returns spike; payment-provider balances unreconciled.
- Required response: Order-to-delivery cut-off; payment-provider reconciliation; returns provision from post-period data.

**R10 Store leases and fit-out: onerous stores and impaired assets carried too long** (Retail trading; optional; owner LEASE · PPE · PROV)
- Why: Long leases outlive store profitability; closing costs are deferred by hope.
- Signal: Loss-making stores with long remaining leases; capex continuing in declining locations.
- Required response: Store-level profitability vs lease term; impairment and onerous-lease assessment challenged.

**R11 Principal vs agent: commission presented gross as revenue (or the reverse)** (Intermediary / commission; mandatory; owner O2C · CLOSE)
- Why: Gross presentation inflates scale and growth; the assessment is judgemental and commercially sensitive.
- Signal: Revenue large vs headcount/costs; margin % implausibly low or volatile; contracts ambiguous on risk.
- Required response: Contract-by-contract principal/agent assessment: stock, credit and pricing risk; presentation vs framework.

**R12 Commission calculated on incomplete or wrong underlying volume** (Intermediary / commission; mandatory; owner CTR · O2C · RP)
- Why: The fee base sits in the principal's systems; errors and side agreements never reach the intermediary's ledger.
- Signal: Commission % of volume drifting from contract rate; manual commission journals; missing principal statements.
- Required response: Recompute commission from principal transaction data; rate vs contract; side-agreement enquiry and minutes scan.

**R13 Client money commingled with own cash; amounts owed to principals incomplete** (Intermediary / commission; mandatory; fraud candidate; owner CASH · O2C)
- Why: Third-party funds passing through own accounts are tempting working capital and easy to misstate.
- Signal: Client-money balances used for own payments; liabilities to principals aged or unreconciled.
- Required response: Segregation test per account; client-money reconciliation; liability completeness from transaction volume.

**R14 Fictitious or round-tripped transactions created to earn commission** (Intermediary / commission; default; fraud candidate; owner O2C · CASH · RP · NRJ)
- Why: When income is a % of volume, manufactured volume pays — especially with related principals.
- Signal: Volume spike near period-end; circular payments; new principal with immediate large volume.
- Required response: Volume analytics vs principal evidence; related-party scan; cash round-trip tracing on flagged transactions.

**R15 Yield loss and process variance hiding theft, waste or unrecorded by-product sales** (Homogeneous mass production; mandatory; fraud candidate; owner INV · O2C)
- Why: Continuous processes lose material by design; excess loss blends into the norm unless yield is policed.
- Signal: Yield % drifting from technical norm; energy per unit rising; by-product income falling.
- Required response: Yield recomputation input vs output vs norm; variance investigation evidence; by-product/waste sales completeness.

**R16 Overhead absorption and standard costs inflating inventory value** (Homogeneous mass production; mandatory; owner INV · PPE)
- Why: Fixed production cost capitalised into stock flatters profit when volumes fall or rates are stale.
- Signal: Stock value rising while sales fall; absorption rate unchanged despite utilisation change.
- Required response: Costing build-up re-performance; absorption vs actual capacity utilisation; variance treatment review.

**R17 Environmental, decommissioning and major-maintenance obligations underprovided** (Homogeneous mass production; mandatory; owner PROV · PPE)
- Why: Obligations are long-dated and estimate-heavy; underproviding is painless until closure or shutdown.
- Signal: Provision flat while production/permits expand; shutdown costs expensed irregularly.
- Required response: Provision method vs permits and engineering estimates; retrospective review of prior estimates.

**R18 Raw-material and energy purchase commitments turning onerous; hedging misapplied** (Homogeneous mass production; default; owner P2P · PROV · FIN)
- Why: Forward buying locks in prices; market falls make contracts loss-making and hedge accounting judgemental.
- Signal: Committed purchases above market; hedge gains/losses parked in equity or stock.
- Required response: Commitment register vs market prices; onerous-contract test; hedge documentation and effectiveness.

**R19 Work in progress parked: costs capitalised in series that will never complete profitably** (Heterogeneous / series production; mandatory; owner INV · PROV)
- Why: Open production orders absorb cost indefinitely; closing a loss-making series forces the write-off nobody wants.
- Signal: WIP ageing beyond lead times; production orders open with no movement; margin recognised only at completion.
- Required response: WIP ageing and order-level margin forecast; loss-making series provided; stale orders challenged.

**R20 Bills of material and routing changes shifting cost between products and periods** (Heterogeneous / series production; default; owner INV · NRJ)
- Why: Master-data changes are invisible in totals but move margin exactly where it is wanted.
- Signal: BOM/routing changes near period-end; product margins moving without price or mix change.
- Required response: Master-data change log vs approvals; margin bridge by product family; efficiency variance analysis.

**R21 Obsolete components after model or customer changes** (Heterogeneous / series production; mandatory; owner INV · PROV)
- Why: Series production stocks components per variant; one discontinued model strands its parts.
- Signal: Component ageing by product family; stock for discontinued models; provision % falling.
- Required response: Ageing vs product lifecycle; provision vs write-off history; post-period usage/sales check.

**R22 Scrap and rework unrecorded, or scrap sold off-book** (Heterogeneous / series production; default; fraud candidate; owner INV · O2C)
- Why: Scrap has value and leaves through the back door; recording it admits quality failure.
- Signal: Scrap % below norm while material usage is above BOM; scrap income missing or round-sum.
- Required response: Material usage vs BOM norm; scrap registration vs sales proceeds; rework hours analysis.

**R23 Percentage-of-completion optimism: profit taken ahead of physical progress** (Job-order / project production; mandatory; owner CTR · O2C · PROV)
- Why: Completion % is an estimate with a profit lever attached; optimism is rewarded every period.
- Signal: Margin recognised early then fading; forecast-to-complete repeatedly rising late in projects.
- Required response: Progress vs certified/physical evidence; forecast-to-complete challenge; margin fade analysis per project.

**R24 Loss-making projects unprovided; costs shifted between jobs to hide them** (Job-order / project production; mandatory; fraud candidate; owner PROV · INV · PAY)
- Why: One bad project threatens the result; moving its costs to healthy jobs spreads the pain invisibly.
- Signal: Projects with costs but no revenue, or revenue with no costs; labour hours moved after period-end.
- Required response: Project margin tender vs forecast vs final; cost-transfer journal scan; immediate loss provision test.

**R25 Unapproved variations and claims recognised as revenue** (Job-order / project production; default; owner CTR · O2C · RP)
- Why: Work done on instruction but not yet agreed feels earned; customers dispute it later.
- Signal: Contract balances growing; variations aged unsigned; claims recognised at full value.
- Required response: Variation register vs signed approval; recoverability evidence; post-period settlement check.

**R26 Subcontractor and materials cut-off; retentions and guarantees misstated** (Job-order / project production; default; owner CTR · P2P · O2C · FIN)
- Why: Site deliveries and subcontractor progress are hard to cut off; retentions sit forgotten in receivables/payables.
- Signal: GRNI ageing per project; retention balances old; guarantee exposure undisclosed.
- Required response: Project-level cut-off; retention ageing and release testing; guarantee register vs contracts.

**R27 Unrecorded cash and private sales of produce or output** (Agricultural / extractive; mandatory; fraud candidate; owner O2C · CASH · INV)
- Why: Produce is saleable off-record and buyers pay cash; completeness has no invoice trail.
- Signal: Yield per hectare/animal below regional norm while inputs are normal; cash deposits irregular.
- Required response: Yield vs norm and vs cooperative/auction settlements; input-to-output reconciliation; bank deposit analysis.

**R28 Biological assets, standing crop and livestock: count and valuation manipulated** (Agricultural / extractive; mandatory; owner INV · PROV)
- Why: Living stock is hard to count and fair value is judgemental; both levers move profit.
- Signal: Livestock numbers vs feed/vet records diverging; valuation per head above market.
- Required response: Count evidence vs movement records; valuation vs market prices; mortality/birth reconciliation.

**R29 Subsidy and quota income recognised before conditions are met; clawback unprovided** (Agricultural / extractive; default; owner O2C · PROV · TAX)
- Why: Scheme conditions are detailed and inspections lag payment; income is taken on receipt.
- Signal: Subsidy income vs eligible hectares/units; inspection findings unprovided.
- Required response: Income vs scheme rates and conditions; correspondence and clawback provision review.

**R30 Restoration obligations and seasonal cut-off: harvest in store, settlements pending** (Agricultural / extractive; default; owner PROV · INV · O2C)
- Why: Reporting date falls mid-season; stored harvest and cooperative settlements straddle periods.
- Signal: Stock quantities vs storage capacity; settlements after year-end for pre-year-end deliveries.
- Required response: Quantity reconciliation harvest-storage-sales; settlement cut-off; restoration provision method.

**R31 Services performed not invoiced — or invoiced not performed** (Services with goods movement; mandatory; owner O2C)
- Why: Trips, storage days and work orders live in operational systems; invoicing depends on that feed being complete.
- Signal: Operational volume vs invoiced volume diverging; revenue per km/pallet-day below tariff.
- Required response: Operational-to-invoice reconciliation; tariff re-performance; uninvoiced-services ageing.

**R32 Customer goods lost, damaged or misappropriated; liability unprovided** (Services with goods movement; mandatory; fraud candidate; owner PROV · O2C · CASH)
- Why: Third-party goods on premises create custody liability that only surfaces on claim.
- Signal: Warehouse in/out differences; claims history vs provision; customer stock records unreconciled.
- Required response: Goods in/out reconciliation per customer; claims provision vs history; period-end customer stock agreement.

**R33 Fuel theft, private use and subcontractor overbilling** (Services with goods movement; default; fraud candidate; owner OPEX · P2P · PPE)
- Why: Fuel and subcontracted capacity are consumable, mobile and hard to verify after the fact.
- Signal: Litres per 100 km outliers by vehicle/driver; subcontractor invoices without trip evidence.
- Required response: Fuel analytics per vehicle; subcontractor invoice-to-trip matching; private-use policy testing.

**R34 Tariffs, surcharges and indexation misapplied; in-transit cut-off** (Services with goods movement; default; owner O2C)
- Why: Fuel surcharges and annual indexation are formulaic — errors compound across every invoice.
- Signal: Effective rate per unit drifting from tariff; surcharge % unchanged while fuel prices move.
- Required response: Tariff and surcharge re-performance on population; services in transit at period-end cut-off.

**R35 Occupancy and funded volume overstated for tariffs or subsidy** (Services with fixed capacity; mandatory; fraud candidate; owner CTR · O2C · PROV)
- Why: Income follows beds, places or seats filled; the volume register is both operational record and claim.
- Signal: Occupancy above physical capacity on some days; volume growth without staffing growth.
- Required response: Capacity register vs revenue/funding claim; occupancy plausibility vs staffing and costs.

**R36 Advance payments and deferred income released before capacity is delivered** (Services with fixed capacity; mandatory; owner O2C · CLOSE)
- Why: Bookings and funding arrive early; releasing them early rescues a weak period.
- Signal: Deferred income falling while forward bookings rise; releases via manual journal.
- Required response: Deferred-income roll-forward; release vs delivery dates; manual-journal scan on deferred accounts.

**R37 Cash and card sales bypassing the booking/capacity system** (Services with fixed capacity; default; fraud candidate; owner O2C · CASH)
- Why: Walk-in and incidental sales never enter the capacity register, so completeness has no anchor.
- Signal: Settlement income without bookings; cash share anomalies by location/shift.
- Required response: Settlements vs bookings reconciliation; exception analytics by location and operator.

**R38 Capacity assets impaired or lease/fixed-cost commitments hidden** (Services with fixed capacity; default; owner PPE · LEASE · FIN)
- Why: Fixed capacity means fixed cost; underused locations and long leases are carried on hope.
- Signal: Utilisation falling at locations with long leases; maintenance capex deferred.
- Required response: Utilisation vs asset carrying value and lease term; impairment/onerous assessment challenged.

**R39 WIP that will never be billed carried as an asset** (Knowledge / professional services; mandatory; owner CTR · O2C · PROV)
- Why: Hours recorded feel like value; writing them off admits the engagement went wrong.
- Signal: WIP ageing and days rising; write-offs concentrated after year-end; realisation falling.
- Required response: WIP ageing per engagement/partner; recoverability vs subsequent invoicing; write-off history.

**R40 Fixed-fee revenue recognised ahead of work performed** (Knowledge / professional services; mandatory; owner O2C)
- Why: Progress on intangible work is judgemental; billing milestones are mistaken for earning.
- Signal: Revenue vs hours incurred diverging; engagements profitable early, loss-making late.
- Required response: Progress vs hours and deliverables; engagement margin fade; deferred income on upfront billing.

**R41 Time shifted between clients or periods; write-offs hidden** (Knowledge / professional services; default; fraud candidate; owner PAY · O2C · NRJ)
- Why: Hours are movable after the fact and every move changes client profitability or period result.
- Signal: Time entries edited after period close; hours moved from fixed-fee to hourly clients.
- Required response: Time-registration change log; lock-after-close test; billable % and realisation by person.

**R42 Partner/shareholder remuneration and related entities distorting profit** (Knowledge / professional services; default; owner PAY · EQ · RP · TAX)
- Why: Owners take value as salary, dividend, rent or management fee through related entities; profit is a choice.
- Signal: Management fees/rent to related parties growing; drawings vs distributable profit.
- Required response: Related-party terms vs market; total owner remuneration analysis; distribution legality.

**R43 Illiquid instruments and loan books valued on stale or model marks** (Financial institutions; mandatory; owner INVST · PROV)
- Why: No market price means the model is the price; small assumption changes move results materially.
- Signal: Manual prices unchanged for months; valuation gains concentrated in illiquid holdings.
- Required response: Independent price challenge; model assumption sensitivity; stale-price report.

**R44 Credit-loss and insurance technical provisions understated** (Financial institutions; mandatory; owner PROV · INVST)
- Why: Provisioning is the profit lever of financial institutions and the hardest estimate to falsify quickly.
- Signal: Coverage falling while arrears/claims rise; provision releases supporting result.
- Required response: Coverage vs arrears/default and claims development; retrospective provision review.

**R45 Regulatory capital and solvency window-dressed at reporting dates** (Financial institutions; mandatory; fraud candidate; owner FIN · EQ · NRJ · CLOSE)
- Why: Ratios are watched by regulators and markets; reporting-date transactions can flatter them briefly.
- Signal: Transactions reversed shortly after period-end; ratio just above threshold.
- Required response: Reporting-date transaction scan and reversals; ratio recomputation from locked data.

**R46 Client assets/money segregation shortfalls; conduct and mis-selling liabilities** (Financial institutions; default; fraud candidate; owner CASH · PROV)
- Why: Client assets are a temptation in stress and conduct claims arrive years after the sale.
- Signal: Segregated account reconciliations aged; complaints rising without provision.
- Required response: Segregation reconciliation; complaints/claims data vs provision; regulatory correspondence.

**R47 Earmarked subsidy and donor funds spent outside conditions; clawback unprovided** (Non-profit / public / households; mandatory; owner O2C · PROV · CLOSE)
- Why: Restricted money is spent under pressure and conditions are checked afterwards by the funder.
- Signal: Earmarked reserves falling without programme spend; subsidy spent faster than conditions allow.
- Required response: Fund-by-fund spend vs conditions; clawback exposure and provision; funder correspondence.

**R48 Donations, collections and membership income skimmed or incomplete** (Non-profit / public / households; default; fraud candidate; owner O2C · CASH)
- Why: Voluntary income has no invoice; completeness depends on collection controls that are often informal.
- Signal: Donation income vs campaigns/members diverging; cash collections unbanked or delayed.
- Required response: Income vs member/campaign records; collection-to-bank reconciliation; dual-count evidence.

**R49 Reserves masking a structural deficit; continuity assumed, not evidenced** (Non-profit / public / households; default; owner EQ · CLOSE · FIN)
- Why: Reserves absorb deficits quietly until they run out; going concern is asserted from habit.
- Signal: Reserves falling year after year; budget deficits repeated; continuity buffer below policy.
- Required response: Reserve movement vs result and policy norm; forecast and funding certainty challenge.

**R50 Procurement, grants and board conflicts: spending directed to related parties** (Non-profit / public / households; default; fraud candidate; owner P2P · RP · PAY)
- Why: Governance is voluntary and conflicts are personal; procurement discipline is weaker than in companies.
- Signal: Suppliers linked to board/staff; grants without assessment records; single-quote awards.
- Required response: Related-party scan of suppliers/grantees; award procedure inspection; declarations register.

## 6. Versioned Ideal System + self-improver
Ideal System app-wide: draft → publish/activate, diff vs previous, change log (who/when/why), rollback; engagement pins version at run start, report shows it; findings cite Ideal System control IDs + client evidence refs, classified design deficiency / operating failure / fraud suspected / missing evidence. No hard delete of controls referenced by past runs (deprecate only).
Self-improver (proposer under lock, kill switch): convert Ideal System to candidate bot instructions with control-ID traceability, diff vs active, Confirmation review, quantified old-vs-new comparison on fixed blind corpus (ground truth in scoring module only, inaccessible to bots), hard pass gate (candidate ≥ current every case composite, better on target weakness, hallucinations accepted = 0), human approval in Decisions, backup-then-activate keeping last 5 backups with restore, immutable guardrails never auto-changed. One bot/one change for manual proposals; full conversion only bulk path.

## 7. Evidence, verdict, materiality
Exact source references; uncited = blocked/auto-reject; reviewer independence; 0 hallucinations accepted. Materiality: no default; fraud/SoD/bypass findings never suppressed/downgraded by materiality; rating only vs Leader materiality when provided. Human overturns blocked hypotheses/false alarms/misses, logged.

## 8. Decision register + counts
D1–D15 carried over, updated: D1 lock catalogue at 20 (12 minimum + 8 conditional); D11 test set 4 scenarios/cycle = 80 scenarios (proposal, not Simon ruling); grep hard-coded hero/filter counts (they drift). Blueprint markdown download retained.
Registry link: 11 worker/reviewer pairs (Tier 1+2 v3.1; Investment/Intangible/Other Expenses/Close & Reporting are minimum cycles, the other 7 conditional) in Detail Process Workers / Reviewers Workers, registry 49→71, groups 18; catalogue and registry name the same cycles. Remaining verify-first: P2P pair home, FS Notes/Directors/Ratios vs FS Math/Outlook, Cash Transactions vs CPI/Cash & Bank.

## Not in scope
Bot-instructions-v2 install (unconfirmed; P3/P4 pilot set passed/active), UI refactor (superseded, not done), War Room Corrective 3 (held for Simon's Monolith Placer placements).