from concurrent.futures import ThreadPoolExecutor
from threading import Event, Lock
from uuid import uuid4
from datetime import datetime, timezone
import os, hmac
from fastapi import FastAPI, Header, HTTPException, Depends
from .schemas import Request
from .solver import generate, validate

app=FastAPI(title="ChronoPlan scheduler",version="5.0.0")
pool=ThreadPoolExecutor(max_workers=2);jobs={};lock=Lock()

def org_scope(authorization:str=Header(default=""),x_organization_id:str=Header(default="")):
    secret=os.environ.get("SCHEDULER_INTERNAL_TOKEN")
    if not secret or not hmac.compare_digest(authorization,"Bearer "+secret):raise HTTPException(401,"Server authentication required")
    if not x_organization_id or len(x_organization_id)>100:raise HTTPException(400,"Organisation scope required")
    return x_organization_id

@app.get("/health")
def health():return {"status":"ok","engine":"OR-Tools CP-SAT"}

def projection(j):
    return {k:v for k,v in j.items() if k in ("id","status","progress","result","error","createdAt")}

def job_scoped(org,id):
    with lock:j=jobs.get(id)
    if not j or j["org"]!=org:raise HTTPException(404,"Job not found")
    return j

@app.post("/v1/jobs",status_code=202)
def create_job(request:Request,org:str=Depends(org_scope)):
    data=request.model_dump()
    if len(data["requirements"])>10000 or len(data["teachers"])>2000:raise HTTPException(413,"Generation input too large")
    with lock:
        if sum(j["org"]==org and j["status"] in ("queued","running") for j in jobs.values())>=2:raise HTTPException(429,"Two active jobs allowed")
        if sum(j["status"] in ("queued","running") for j in jobs.values())>=32:raise HTTPException(429,"Scheduler queue busy")
        if len(jobs)>=1000:
            for key,j in list(jobs.items()):
                if j["status"] not in ("queued","running"):del jobs[key]
                if len(jobs)<500:break
        jid=str(uuid4());j={"id":jid,"org":org,"status":"queued","progress":0,"createdAt":datetime.now(timezone.utc).isoformat(),"cancel":Event(),"solver":None};jobs[jid]=j
    def run():
        if j["cancel"].is_set():j.update(status="cancelled",progress=100);return
        j.update(status="running",progress=10)
        def capture(s):
            j.update(solver=s,progress=50)
            if j["cancel"].is_set():s.stop_search()
        try:
            r=generate(data,j["cancel"],capture)
            j.update(status=r["status"],progress=100,result=r)
        except (ValueError,KeyError,TypeError) as e:j.update(status="error",progress=100,error="Invalid scheduling input: "+str(e))
        except Exception:j.update(status="error",progress=100,error="Scheduling engine failed")
        finally:j["solver"]=None
    pool.submit(run)
    return projection(j)

@app.get("/v1/jobs/{id}")
def status(id:str,org:str=Depends(org_scope)):return projection(job_scoped(org,id))

@app.delete("/v1/jobs/{id}")
def cancel(id:str,org:str=Depends(org_scope)):
    j=job_scoped(org,id)
    if j["status"] in ("queued","running"):
        j["cancel"].set()
        if j["solver"]:j["solver"].stop_search()
    return projection(j)

@app.post("/v1/validate")
def check(request:Request,org:str=Depends(org_scope)):
    try:return {"conflicts":validate(request.model_dump(),[s.model_dump() for s in request.existing])}
    except (ValueError,KeyError,TypeError) as exc:raise HTTPException(422,str(exc))
