import crypto from 'node:crypto';
import type { ErpConnector, ErpQueryLog } from '../../shared/schemas.js';

const DEFAULT_MODULES = [
  'GL (Trial Balance & Journal Entries)',
  'AP (Subledger & Invoices)',
  'Vendor Master + Change Log',
  'Bank Feeds (Read-Only)',
  'Sales / Delivery (O2C)',
];

const INITIAL_CONNECTORS: Array<Pick<ErpConnector, 'id' | 'name' | 'vendor' | 'region'>> = [
  { id: 'sap', name: 'SAP S/4HANA / Business One', vendor: 'SAP SE', region: 'EU / Global' },
  { id: 'exact-online', name: 'Exact Online', vendor: 'Exact Software', region: 'NL / BE / EU' },
  { id: 'afas', name: 'AFAS Profit', vendor: 'AFAS Software', region: 'NL / BE' },
  { id: 'dynamics-bc', name: 'Microsoft Dynamics 365 Business Central', vendor: 'Microsoft', region: 'EU / Global' },
  { id: 'netsuite', name: 'Oracle NetSuite', vendor: 'Oracle', region: 'EU / Global' },
  { id: 'sage', name: 'Sage Intacct / Business Cloud', vendor: 'Sage Group', region: 'UK / EU' },
  { id: 'unit4', name: 'Unit4 ERP (ERPx)', vendor: 'Unit4', region: 'NL / Nordics / EU' },
  { id: 'visma', name: 'Visma.net / eAccounting', vendor: 'Visma', region: 'Nordics / NL / EU' },
  { id: 'twinfield', name: 'Twinfield Accounting', vendor: 'Wolters Kluwer', region: 'NL / EU' },
  { id: 'yuki', name: 'Yuki (Visma)', vendor: 'Visma Yuki', region: 'NL / BE' },
  { id: 'datev', name: 'DATEV Unternehmen online', vendor: 'DATEV eG', region: 'DE / DACH' },
  { id: 'cegid', name: 'Cegid / Pennylane', vendor: 'Cegid / Pennylane', region: 'FR / EU' },
  { id: 'custom-rest', name: 'Custom REST / OData API', vendor: 'Custom Client Endpoint', region: 'Any / EU' },
];

export class ErpConnectorManager {
  private connectors: Map<string, ErpConnector> = new Map();
  private queryLog: ErpQueryLog[] = [];
  private logSeq = 0;

  constructor() {
    const expiry = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    for (const c of INITIAL_CONNECTORS) {
      this.connectors.set(c.id, {
        ...c,
        auth_mode: 'Read-Only OAuth 2.0 / API Token (Server Vault Only)',
        status: 'not_configured',
        live_status_label: 'Roadmap — not connected (Read-Only Stub)',
        company: 'Noordwind Trading BV (NL001)',
        period: 'FY 2025 (2025-01-01 to 2025-12-31)',
        modules: [...DEFAULT_MODULES],
        available_modules: [...DEFAULT_MODULES],
        expires_at: expiry,
        eu_data_residency: true,
        write_back_allowed: false,
        human_approved_scope: false,
        approved_by: null,
        last_sync_at: null,
        last_extract_hash: null,
      });
    }
  }

  public list(): { connectors: ErpConnector[]; query_log: ErpQueryLog[] } {
    return {
      connectors: Array.from(this.connectors.values()),
      query_log: this.queryLog.slice().reverse(),
    };
  }

  public configureScope(
    id: string,
    patch: {
      company?: string;
      period?: string;
      modules?: string[];
      expires_at?: string;
      approve_scope?: boolean;
      approved_by?: string;
    },
  ): ErpConnector {
    const c = this.connectors.get(id);
    if (!c) throw new Error(`Unknown ERP connector: ${id}`);

    if (patch.company) c.company = patch.company;
    if (patch.period) c.period = patch.period;
    if (patch.modules && patch.modules.length > 0) c.modules = patch.modules;
    if (patch.expires_at) c.expires_at = patch.expires_at;

    if (patch.approve_scope) {
      c.human_approved_scope = true;
      c.approved_by = patch.approved_by || 'Engagement Reviewer';
      c.status = 'scope_pending_human';
      this.addLog(
        id,
        c.approved_by,
        `${c.company} | ${c.period} | ${c.modules.join(', ')}`,
        'scope_approved',
        null,
        'Human approved read-only least-privilege OAuth scope (EU residency, zero write-back).',
      );
    }

    return c;
  }

  public testConnectionStub(id: string, actor: string): { connector: ErpConnector; log: ErpQueryLog } {
    const c = this.connectors.get(id);
    if (!c) throw new Error(`Unknown ERP connector: ${id}`);

    if (!c.human_approved_scope) {
      const blocked = this.addLog(
        id,
        actor,
        `${c.company} | ${c.period}`,
        'blocked_unapproved',
        null,
        'Blocked: Human must explicitly approve read-only OAuth scope before first test/pull.',
      );
      return { connector: c, log: blocked };
    }

    const extractHash = crypto
      .createHash('sha256')
      .update(`${id}|${c.company}|${c.period}|${c.modules.join(',')}|stub`)
      .digest('hex');

    c.status = 'sandbox_stub_connected';
    c.last_sync_at = new Date().toISOString();
    c.last_extract_hash = extractHash;
    c.live_status_label =
      'SANDBOX STUB OK — Not Live Until Client OAuth Credentials Provisioned in Server Vault';

    const log = this.addLog(
      id,
      actor,
      `${c.company} | ${c.period} | ${c.modules.join(', ')}`,
      'stub_ok',
      extractHash,
      'Sandbox connector abstraction verified (maps directly into EngagementEvidenceStore). NOT live ERP traffic.',
    );

    return { connector: c, log };
  }

  public revoke(id: string, actor: string): ErpConnector {
    const c = this.connectors.get(id);
    if (!c) throw new Error(`Unknown ERP connector: ${id}`);
    c.status = 'revoked';
    c.human_approved_scope = false;
    c.approved_by = null;
    c.live_status_label = 'REVOKED — Read-Only OAuth Token Revoked by Human Admin';
    this.addLog(
      id,
      actor,
      `${c.company} | ${c.period}`,
      'revoked',
      null,
      'Access immediately revoked; zero tokens retained.',
    );
    return c;
  }

  private addLog(
    connectorId: string,
    actor: string,
    scope: string,
    status: ErpQueryLog['status'],
    extractHash: string | null,
    note: string,
  ): ErpQueryLog {
    this.logSeq += 1;
    const entry: ErpQueryLog = {
      id: `ERPLOG-${String(this.logSeq).padStart(3, '0')}`,
      timestamp: new Date().toISOString(),
      connector_id: connectorId,
      actor,
      scope,
      status,
      extract_hash: extractHash,
      note,
    };
    this.queryLog.push(entry);
    return entry;
  }
}
