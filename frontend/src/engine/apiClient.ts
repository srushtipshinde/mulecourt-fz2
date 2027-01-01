/**
 * Optional REST API client connecting the React frontend to the Python backend (`backend/server.py` or `app_fastapi.py`).
 * When offline (`MuleCourt.html`), the frontend falls back cleanly to its deterministic in-browser TypeScript engine.
 */

const BASE = '/api';

export async function checkBackendHealth(): Promise<{ status: string; pack: string } | null> {
  try {
    const res = await fetch(`${BASE}/health`);
    if (!res.ok) return null;
    return (await res.json()) as { status: string; pack: string };
  } catch {
    return null;
  }
}

export async function fetchBackendAnalysis() {
  const res = await fetch(`${BASE}/analyze`);
  if (!res.ok) throw new Error(`Backend /api/analyze failed: ${res.status}`);
  return res.json();
}

export async function switchBackendPack(packId: 'demo-16' | 'scale-180-split') {
  const res = await fetch(`${BASE}/pack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ packId }),
  });
  if (!res.ok) throw new Error(`Backend /api/pack failed: ${res.status}`);
  return res.json();
}

export async function toggleBackendAppeal(corroborationId: string) {
  const res = await fetch(`${BASE}/appeal/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ corroborationId }),
  });
  if (!res.ok) throw new Error(`Backend /api/appeal/toggle failed: ${res.status}`);
  return res.json();
}

export async function uploadToBackend(filename: string, content: string) {
  const res = await fetch(`${BASE}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, content }),
  });
  if (!res.ok) throw new Error(`Backend /api/upload failed: ${res.status}`);
  return res.json();
}

export async function fetchBackendDecisions() {
  const res = await fetch(`${BASE}/decisions`);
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(decision),
  });
  if (!res.ok) throw new Error(`Backend /api/decisions POST failed: ${res.status}`);
  return res.json();
}

export async function fetchBackendAuditLog() {
  const res = await fetch(`${BASE}/audit-log`);
  if (!res.ok) throw new Error(`Backend /api/audit-log failed: ${res.status}`);
  return res.json();
}
