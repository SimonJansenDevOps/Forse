# Forse Data Ingestion + ERP Connectors (Simon 2026-12-31)
## Upload now (hackathon)
Drag-drop / file picker per engagement: PDF, XLSX, CSV, .eml, ZIP of set. Document register: filename, type, pages/rows, hash, uploaded by/time, completeness checklist vs required evidence (TB, JE, AP, vendor master+change log, bank, contracts, delivery, process description, approvals). Missing piece -> incomplete/escalate, never hallucinate. Parse to evidence store with refs; originals immutable.
## Future ERP direct links (read-only, permissioned)
SAP (S/4HANA/Business One), Exact Online, AFAS Profit, plus Europe majors: Microsoft Dynamics 365 Business Central, Oracle NetSuite, Sage, Unit4, Visma, Twinfield/Wolters Kluwer, Yuki, Twinfield, DATEV (DE), Pennylane/Cegid (FR).
## Permission model
Client admin grants read-only OAuth/API user, scoped company/period/modules (GL, AP, vendor master change log, bank, sales/delivery), expiry/revoke, least privilege, no write-back. Every query logged bot/user/time/scope. Credentials in vault/proxy, never browser/GitHub. Data residency EU, retention/delete per engagement.
## Connector abstraction
Common evidence schema regardless source: upload or ERP -> same refs, bots source-agnostic. Connector health/test connection, sync status, last extract hash.
## UI
Engagement setup: Upload documents OR Connect ERP, completeness traffic lights, permission scope shown, human approves scope before first pull.
