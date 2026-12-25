"""Token-protected worker. Durable job authority lives in tenant-scoped Supabase RPCs.

Memory mode is explicit and for local development only. The Render worker never
needs a Supabase service-role key; callbacks carry the separate scheduler token
and per-attempt lease to the authenticated Edge gateway.
"""
from concurrent.futures import ThreadPoolExecutor
from threading import Event, Lock
from uuid import UUID, uuid4
from datetime import datetime, timezone
from time import sleep
from urllib.parse import urlparse
from urllib.request import Request as HTTPRequest, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
import os, hmac, json, base64
from fastapi import FastAPI, Header, HTTPException, Depends
from .schemas import Request
from .solver import validate, _limit_env
from .modes import preview

app=FastAPI(title="ChronoPlan scheduler",version="5.1.0",docs_url=None,redoc_url=None,openapi_url=None)
pool=ThreadPoolExecutor(max_workers=_limit_env("SCHEDULER_WORKERS",2,4))
jobs={};lock=Lock()
def mode():return os.environ.get("SCHEDULER_MODE","disabled")

def valid_uuid(value):
    try:return str(UUID(value))==value.lower()
    except (ValueError,TypeError,AttributeError):return False

def org_scope(authorization:str=Header(default=""),x_organization_id:str=Header(default="")):
    secret=os.environ.get("SCHEDULER_INTERNAL_TOKEN")
    try:allowed=bool(secret and hmac.compare_digest(authorization,"Bearer "+secret))
    except TypeError:allowed=False
    if not allowed:raise HTTPException(401,"Server authentication required")
    if not valid_uuid(x_organization_id):raise HTTPException(400,"Organisation scope required")
    return x_organization_id

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
opener=build_opener(NoRedirect())

def callback_config():
    """Only a public Supabase API key is permitted; reject accidental service keys."""
    url=os.environ.get("SCHEDULER_CALLBACK_URL","");key=os.environ.get("SCHEDULER_CALLBACK_API_KEY","")
    token=os.environ.get("SCHEDULER_INTERNAL_TOKEN","")
    try:
        parsed=urlparse(url);port=parsed.port
    except ValueError:return None
    if (len(token)<32 or parsed.scheme!="https" or not parsed.hostname or
        not parsed.hostname.endswith(".supabase.co") or parsed.username or parsed.password or
        port not in (None,443) or parsed.query or parsed.fragment or parsed.path!="/functions/v1/scheduler-proxy"):
        return None
    if key.startswith("sb_publishable_") and len(key)>25:pass
    else:
        try:
            parts=key.split(".")
            if len(parts)!=3:raise ValueError()
            claims=json.loads(base64.urlsafe_b64decode(parts[1]+"="*(-len(parts[1])%4)))
            if claims.get("role")!="anon" or (claims.get("ref") and claims["ref"]!=parsed.hostname.split(".")[0]):raise ValueError()
        except Exception:return None
    return url,key,token

def callback(job,phase,progress,result=None,error=None):
    """Return True for accepted, False for stale/cancelled lease, None if unavailable."""
    cfg=callback_config()
    if not cfg:return None
    url,key,token=cfg
    body=json.dumps({"action":"workerUpdate","organizationId":job["org"],"jobId":job["id"],
                     "lease":job["lease"],"status":phase,"progress":progress,
                     "result":result,"error":error},separators=(",",":")).encode()
    # Edge and DB have matching bounds. An oversized alternatives result must
    # be recorded as an error rather than silently dropping entries.
    if len(body)>4000000:
        body=json.dumps({"action":"workerUpdate","organizationId":job["org"],"jobId":job["id"],
                         "lease":job["lease"],"status":"error","progress":100,
                         "error":"Solver result exceeds the durable result limit; narrow generation scope"}).encode()
    headers={"Content-Type":"application/json","apikey":key,"X-Scheduler-Token":token}
    if not key.startswith("sb_publishable_"):headers["Authorization"]="Bearer "+key
    tries=3 if phase!="running" else 1
    for i in range(tries):
        try:
            with opener.open(HTTPRequest(url,data=body,headers=headers,method="POST"),timeout=8 if phase!="running" else 3) as response:
                value=json.loads(response.read(4096))
                if isinstance(value.get("accepted"),bool):return value["accepted"]
        except HTTPError as exc:
            # Authorization/validation failure should not be retried. DB lease
            # expires safely; only a new authorized poll can dispatch it again.
            if 400<=exc.code<500:return None
        except Exception:pass
        if i+1<tries:sleep(1+i)
    return None

@app.get("/health")
def health():
    # Do not expose secret values, IDs, or callback URLs. This health endpoint
    # checks process startup; readiness also reports whether durable configuration
    # is present without calling the database on every health check.
    return {"status":"ok","engine":"OR-Tools CP-SAT","mode":mode(),
            "durableConfigured":mode()=="durable" and bool(callback_config())}

def projection(j):
    return {k:v for k,v in j.items() if k in ("id","status","progress","result","error","createdAt")}

def job_scoped(org,id,lease):
    with lock:j=jobs.get((org,id,lease))
    if not j:raise HTTPException(404,"Job not found")
    return j

def request_limit(request):
    if len(request.model_dump_json().encode())>_limit_env("SCHEDULER_MAX_PAYLOAD_BYTES",4000000,10000000):
        raise HTTPException(413,"Scheduling payload too large; narrow scope")
    data=request.model_dump()
    data["timeLimitSeconds"]=min(data["timeLimitSeconds"],_limit_env("SCHEDULER_MAX_TIME_SECONDS",120,120))
    return data

@app.post("/v1/jobs",status_code=202)
def create_job(request:Request,org:str=Depends(org_scope),
               x_scheduler_job_id:str=Header(default=""),x_scheduler_lease:str=Header(default="")):
    storage=mode();durable=storage=="durable"
    if storage not in ("durable","memory"):raise HTTPException(503,"Explicit scheduler storage mode is required")
    if durable:
        if not callback_config():raise HTTPException(503,"Durable worker callback is not configured")
        if not valid_uuid(x_scheduler_job_id) or not valid_uuid(x_scheduler_lease) or not valid_uuid(request.draftId):
            raise HTTPException(400,"Durable job, lease and draft identifiers required")
        jid=x_scheduler_job_id;lease=x_scheduler_lease
    else:
        if x_scheduler_job_id or x_scheduler_lease:raise HTTPException(400,"Durable identifiers require durable mode")
        jid=str(uuid4());lease=""
    data=request_limit(request);key=(org,jid,lease)
    with lock:
        # Repeated delivery of the same durable lease is idempotent.
        if key in jobs:return projection(jobs[key])
        if sum(j["org"]==org and j["status"] in ("queued","running") for j in jobs.values())>=2:raise HTTPException(429,"Two active jobs allowed")
        if sum(j["status"] in ("queued","running") for j in jobs.values())>=_limit_env("SCHEDULER_MAX_QUEUE",32,64):raise HTTPException(429,"Scheduler queue busy")
        # Bound instance-local tombstones. Durable authoritative results remain
        # in Supabase; memory mode is intentionally disposable.
        if len(jobs)>=100:
            for k,j in list(jobs.items()):
                if j["status"] not in ("queued","running"):del jobs[k]
                if len(jobs)<50:break
        # Cancel an older local attempt for the same durable job if it is still running.
        for k,j in list(jobs.items()):
            if durable and j["org"]==org and j["id"]==jid and j["lease"]!=lease and j["status"] in ("queued","running"):
                j["cancel"].set()
                if j["solver"]:j["solver"].stop_search()
        j={"id":jid,"org":org,"lease":lease,"status":"queued","progress":0,
           "createdAt":datetime.now(timezone.utc).isoformat(),"cancel":Event(),"solver":None}
        jobs[key]=j
    def update(phase,progress,result=None,error=None):
        j.update(status=phase,progress=progress)
        if result is not None and not durable:j["result"]=result
        if error:j["error"]=error
        if durable:return callback(j,phase,progress,result,error)
        return True
    def run():
        if j["cancel"].is_set():update("cancelled",100);return
        if update("running",10) is False:return j.update(status="cancelled",progress=100)
        if j["cancel"].is_set():update("cancelled",100);return
        def capture(s):
            j.update(solver=s,progress=50)
            # Solver progress is coarse; avoid making every callback dependent on
            # another network round trip. The terminal callback is durable.
            if j["cancel"].is_set():s.stop_search()
        try:
            r=preview(data,j["cancel"],capture)
            if j["cancel"].is_set() and r["status"]!="cancelled":
                update("cancelled",100)
            else:update(r["status"],100,r)
        except (ValueError,KeyError,TypeError):
            update("error",100,error="Invalid scheduling input")
        except Exception:
            update("error",100,error="Scheduling engine failed")
        finally:j["solver"]=None
    pool.submit(run)
    return projection(j)

@app.get("/v1/jobs/{id}")
def status(id:str,org:str=Depends(org_scope),x_scheduler_lease:str=Header(default="")):
    return projection(job_scoped(org,id,x_scheduler_lease))

@app.delete("/v1/jobs/{id}")
def cancel(id:str,org:str=Depends(org_scope),x_scheduler_lease:str=Header(default="")):
    j=job_scoped(org,id,x_scheduler_lease)
    if j["status"] in ("queued","running"):
        j["cancel"].set()
        if j["solver"]:j["solver"].stop_search()
    return projection(j)

@app.post("/v1/validate")
def check(request:Request,org:str=Depends(org_scope)):
    data=request_limit(request)
    try:return {"conflicts":validate(data,[s.model_dump() for s in request.existing])}
    except (ValueError,KeyError,TypeError):raise HTTPException(422,"Invalid scheduling input")

# Reject oversized or unauthenticated worker traffic before buffering/parsing
# a request body. The public health endpoint needs no credentials.
class WorkerIngress:
    def __init__(self,application):self.application=application
    async def __call__(self,scope,receive,send):
        if scope["type"]!="http" or not scope["path"].startswith("/v1/"):
            return await self.application(scope,receive,send)
        headers=dict(scope.get("headers",[]))
        secret=os.environ.get("SCHEDULER_INTERNAL_TOKEN","")
        async def reject(status,message):
            raw=json.dumps({"detail":message}).encode()
            await send({"type":"http.response.start","status":status,"headers":[(b"content-type",b"application/json")]})
            await send({"type":"http.response.body","body":raw})
        if not secret or not hmac.compare_digest(headers.get(b"authorization",b""),("Bearer "+secret).encode()):
            return await reject(401,"Server authentication required")
        cap=_limit_env("SCHEDULER_MAX_PAYLOAD_BYTES",4000000,10000000)
        try:
            if int(headers.get(b"content-length",b"0"))>cap:return await reject(413,"Scheduling payload too large")
        except ValueError:return await reject(400,"Invalid content length")
        if scope["method"]=="POST":
            chunks=[];length=0
            while True:
                chunk=await receive()
                if chunk["type"]=="http.disconnect":return
                body=chunk.get("body",b"");length+=len(body)
                if length>cap:return await reject(413,"Scheduling payload too large")
                chunks.append(body)
                if not chunk.get("more_body",False):break
            raw=b"".join(chunks);sent=False
            async def replay():
                nonlocal sent
                if not sent:sent=True;return {"type":"http.request","body":raw,"more_body":False}
                return await receive()
            return await self.application(scope,replay,send)
        return await self.application(scope,receive,send)

app.add_middleware(WorkerIngress)
