"""Optional FastAPI entrypoint wrapping mulecourt_engine (uvicorn app_fastapi:app --reload)."""
from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from mulecourt_engine.bench import export_graphml
from mulecourt_engine.dataset import (
    generate_scale_scenario_pack,
    get_core_demo_pack,
    load_organizer_payload,
)
from server import STATE

app = FastAPI(title="MuleCourt FZ-2 API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class PackReq(BaseModel):
    packId: str = "demo-16"


class AppealToggleReq(BaseModel):
    corroborationId: str


class UploadReq(BaseModel):
    filename: str = "upload.csv"
    content: str


@app.get("/api/health")
def health():
    return {"status": "ok", "pack": STATE.pack["id"]}


@app.get("/api/analyze")
def analyze():
    return STATE.payload()


@app.get("/api/case/{account_id}")
def get_case(account_id: str):
    match = next((a for a in STATE.result["analyses"] if a["account"]["id"] == account_id), None)
    if not match:
        raise HTTPException(status_code=404, detail=f"Account {account_id} not found")
    return match


@app.post("/api/pack")
def switch_pack(req: PackReq):
    pack = generate_scale_scenario_pack() if req.packId == "scale-180-split" else get_core_demo_pack()
    return STATE.set_pack(pack)


@app.post("/api/appeal/toggle")
def toggle_appeal(req: AppealToggleReq):
    return STATE.toggle_corroboration(req.corroborationId)


@app.post("/api/upload")
def upload(req: UploadReq):
    try:
        pack = load_organizer_payload(req.content, req.filename)
        return STATE.set_pack(pack)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/freeze-plan")
def freeze_plan():
    return STATE.result["freezePlan"]


@app.get("/api/benchmarks")
def benchmarks():
    return STATE.result["benchmarkReport"]


@app.get("/api/export/graphml")
def export_xml():
    xml = export_graphml(STATE.result["analyses"], STATE.pack["transactions"])
    return Response(content=xml, media_type="application/xml")
