"""Offline LAN showcase API and static asset server."""
from __future__ import annotations

import json
import mimetypes
import os
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator

APP_ROOT = Path(__file__).resolve().parents[1]
PUBLIC = APP_ROOT / 'public'
PROJECT_PATH = PUBLIC / 'data/project_data.json'
PDF_PATH = APP_ROOT / 'server/data/blueprints.pdf'
FEEDBACK_PATH = Path(os.environ.get('VILLA_FEEDBACK_FILE', str(APP_ROOT / 'server/data/client_feedback.json'))).resolve()
_lock = threading.Lock()

for ext, media_type in {'.glb':'model/gltf-binary','.wasm':'application/wasm','.ktx2':'image/ktx2','.webp':'image/webp','.js':'text/javascript','.json':'application/json'}.items():
    mimetypes.add_type(media_type, ext, strict=True)


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def asset_urls(value):
    if isinstance(value, dict):
        for child in value.values():
            yield from asset_urls(child)
    elif isinstance(value, list):
        for child in value:
            yield from asset_urls(child)
    elif isinstance(value, str) and value.startswith('/assets/') and not value.endswith('/'):
        yield value


def verify_assets(project):
    if not PDF_PATH.is_file():
        return False
    for entry in set(asset_urls(project)):
        path = (PUBLIC / entry.lstrip('/')).resolve()
        if not path.is_relative_to(PUBLIC) or not path.is_file() or not path.stat().st_size:
            return False
    return True


project = read_json(PROJECT_PATH)
if not verify_assets(project):
    raise RuntimeError('Required showcase assets are missing. Run ingest_assets.py.')
chapter_ids = {chapter['id'] for chapter in project['chapters']}


class Feedback(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    client_name: str = Field(min_length=1, max_length=120)
    status: Literal['approved', 'revision_requested']
    chapter: str = Field(min_length=1, max_length=40)
    comment: str = Field(default='', max_length=4000)
    timestamp: datetime | None = None

    @field_validator('chapter')
    @classmethod
    def valid_chapter(cls, value):
        if value not in chapter_ids:
            raise ValueError('Unknown project chapter')
        return value


def load_feedback():
    if not FEEDBACK_PATH.exists():
        return []
    entries = read_json(FEEDBACK_PATH)
    if not isinstance(entries, list):
        raise RuntimeError('Feedback store must contain a JSON array')
    return entries


def atomic_save(entries):
    FEEDBACK_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=FEEDBACK_PATH.parent, prefix='.feedback-', suffix='.tmp', delete=False) as f:
            temporary = Path(f.name)
            json.dump(entries, f, ensure_ascii=False, indent=2)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        os.replace(temporary, FEEDBACK_PATH)
    finally:
        if temporary is not None and temporary.exists():
            temporary.unlink()


with _lock:
    if not FEEDBACK_PATH.exists():
        atomic_save([])


app = FastAPI(title='Villa Dentelle Oblique — Showcase', version='1.0')
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r'https?://(?:localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d+)?',
    allow_methods=['GET','POST','OPTIONS'], allow_headers=['Content-Type'],
)


@app.get('/api/health')
def health():
    verified = verify_assets(project)
    return JSONResponse({'status':'ok' if verified else 'degraded','assets_verified':verified,'glb_mb':project['kpis']['web3d_payload_mb']}, status_code=200 if verified else 503, headers={'Cache-Control':'no-store'})


@app.get('/api/project')
def get_project():
    return JSONResponse(project, headers={'Cache-Control':'no-cache'})


@app.get('/api/downloads/blueprints')
def download_blueprints():
    return FileResponse(PDF_PATH, filename='Villa_Dentelle_Oblique_Blueprints.pdf', media_type='application/pdf')


@app.get('/api/client-feedback')
def get_feedback():
    with _lock:
        entries = load_feedback()
    return JSONResponse(entries, headers={'Cache-Control':'no-store'})


@app.post('/api/client-feedback')
def post_feedback(payload: Feedback):
    timestamp = payload.timestamp or datetime.now(timezone.utc)
    if timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=timezone.utc)
    entry = payload.model_dump(mode='json')
    entry['timestamp'] = timestamp.astimezone(timezone.utc).isoformat()
    try:
        with _lock:
            entries = load_feedback()
            atomic_save([*entries, entry])
    except OSError as error:
        raise HTTPException(status_code=503, detail='Unable to save feedback. Please retry.') from error
    return JSONResponse(entry, headers={'Cache-Control':'no-store'})


class ShowcaseStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if path.startswith('assets/'):
            response.headers['Cache-Control'] = 'public, max-age=3600'
        else:
            response.headers['Cache-Control'] = 'no-cache'
        return response


app.mount('/', ShowcaseStaticFiles(directory=PUBLIC, html=True), name='public')
