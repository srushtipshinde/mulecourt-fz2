"""Optional FastAPI entrypoint wrapping mulecourt_engine (uvicorn app_fastapi:app --reload)."""
from __future__ import annotations

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

from mulecourt_engine.bench import export_graphml
from mulecourt_engine.dataset import (
    generate_scale_scenario_pack,
    get_core_demo_pack,
    load_organizer_payload,
)
from server import STATE, VALID_PACK_IDS, get_allowed_cors_origins

app = FastAPI(title="MuleCourt FZ-2 API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_cors_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception):
    return JSONResponse(status_code=500, content={"error": "Internal server error."})


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=400,
        content={"error": "Invalid JSON or request body.", "detail": str(exc.errors())},
    )


@app.middleware("http")
async def validate_content_length(request: Request, call_next):
    raw_len = request.headers.get("content-length")
    if raw_len is not None and raw_len != "":
        try:
            if int(raw_len) < 0:
                return JSONResponse(status_code=400, content={"error": "Invalid Content-Length header."})
        except ValueError:
            return JSONResponse(status_code=400, content={"error": "Invalid Content-Length header."})
    return await call_next(request)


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
    if not req.packId.strip():
        raise HTTPException(status_code=400, detail="Field 'packId' must be a non-empty string.")
    if req.packId not in VALID_PACK_IDS:
        raise HTTPException(status_code=404, detail=f"Unknown packId '{req.packId}'.")
    pack = generate_scale_scenario_pack() if req.packId == "scale-180-split" else get_core_demo_pack()
    return STATE.set_pack(pack)


@app.post("/api/appeal/toggle")
def toggle_appeal(req: AppealToggleReq):
    try:
        return STATE.toggle_corroboration(req.corroborationId)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc).strip("'")) from exc


@app.post("/api/upload")
def upload(req: UploadReq):
    if not req.content.strip():
        raise HTTPException(status_code=400, detail="Field 'content' must be a non-empty string.")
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
