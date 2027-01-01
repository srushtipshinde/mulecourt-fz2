/**
 * Optional REST API client connecting the React frontend to the Python backend (`backend/server.py` or `app_fastapi.py`).
 * When offline (`MuleCourt.html`), the frontend falls back cleanly to its deterministic in-browser TypeScript engine.
 */

const BASE = '/api';

function getSessionId(): string {
  try {
    const key = 'mulecourt_session_id';
    let sid = sessionStorage.getItem(key);
    if (!sid) {
      sid =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? `sess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
          : `sess_${Math.random().toString(36).slice(2, 12)}`;
      sessionStorage.setItem(key, sid);
    }
    return sid;
  } catch {
    return 'default';
  }
}

function apiHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = { 'X-Session-Id': getSessionId() };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

export async function checkBackendHealth(): Promise<{ status: string; pack: string } | null> {
  try {
    const res = await fetch(`${BASE}/health`, { headers: apiHeaders() });
    if (!res.ok) return null;
    return (await res.json()) as { status: string; pack: string };
  } catch {
    return null;
  }
}

export async function fetchBackendAnalysis() {
  const res = await fetch(`${BASE}/analyze`, { headers: apiHeaders() });
  if (!res.ok) throw new Error(`Backend /api/analyze failed: ${res.status}`);
  return res.json();
}

export async function switchBackendPack(packId: 'demo-16' | 'scale-180-split') {
  const res = await fetch(`${BASE}/pack`, {
    method: 'POST',
    headers: apiHeaders(true),
    body: JSON.stringify({ packId }),
  });
  if (!res.ok) throw new Error(`Backend /api/pack failed: ${res.status}`);
  return res.json();
}

export async function toggleBackendAppeal(corroborationId: string) {
  const res = await fetch(`${BASE}/appeal/toggle`, {
    method: 'POST',
    headers: apiHeaders(true),
    body: JSON.stringify({ corroborationId }),
  });
  if (!res.ok) throw new Error(`Backend /api/appeal/toggle failed: ${res.status}`);
  return res.json();
}

export async function uploadToBackend(filename: string, content: string) {
  const res = await fetch(`${BASE}/upload`, {
    method: 'POST',
    headers: apiHeaders(true),
    body: JSON.stringify({ filename, content }),
  });
  if (!res.ok) throw new Error(`Backend /api/upload failed: ${res.status}`);
  return res.json();
}

export async function fetchBackendDecisions() {
  const res = await fetch(`${BASE}/decisions`, { headers: apiHeaders() });
  if (!res.ok) throw new Error(`Backend /api/decisions failed: ${res.status}`);
  return res.json();
}

export async function saveBackendDecision(decision: {
  accountId: string;
  disposition: string;
  analystNote: string;
  decidedAt: string;
  reviewerName: string;
}) {
  const res = await fetch(`${BASE}/decisions`, {
    method: 'POST',
    headers: apiHeaders(true),
    body: JSON.stringify(decision),
  });
  if (!res.ok) throw new Error(`Backend /api/decisions POST failed: ${res.status}`);
  return res.json();
}

export async function fetchBackendAuditLog() {
  const res = await fetch(`${BASE}/audit-log`, { headers: apiHeaders() });
  if (!res.ok) throw new Error(`Backend /api/audit-log failed: ${res.status}`);
  return res.json();
}
