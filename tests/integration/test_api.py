"""Isolated FastAPI integration with fictional entities; no external credentials or live data."""
import sys
from pathlib import Path
from time import monotonic, sleep
from uuid import UUID
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "apps" / "scheduler"))
from app.main import app
from app.solver import validate


def uid(n: int) -> str:
    return str(UUID(int=n))


def payload():
    ho, t, b, b2, p, room, lecture, req = (uid(i) for i in range(1,9))
    return {
        "weekStart":"2026-12-21", "timezone":"Asia/Kolkata",
        "branches":[{"id":ho,"name":"Test Branch","code":"TB","active":True,"open":"08:00","close":"18:00"}],
        "teachers":[{"id":t,"name":"Synthetic teacher","code":"T","active":True,"subjectIds":[p],"batchIds":[b,b2],"branchIds":[ho],"weeklyOffs":[1],"maxDailyLectures":3,"maxWeeklyLectures":5,"maxDailyMinutes":300,"maxConsecutive":2,"minBreakMinutes":5,"substituteEligible":True,"aliases":[]}],
        "subjects":[{"id":p,"name":"Synthetic Physics","code":"P","active":True}],
        "batches":[{"id":x,"name":n,"code":n,"active":True,"branchId":ho,"courseId":None,"strength":20,"subjectIds":[p],"operatingDays":[1,2,3],"maxDailyClasses":3} for x,n in [(b,"B1"),(b2,"B2")]],
        "rooms":[{"id":room,"name":"Synthetic room","code":"R","active":True,"branchId":ho,"capacity":50,"equipment":[]}],
        "slots":[{"id":uid(i+20),"branchId":ho,"label":"Slot","startTime":st,"endTime":en,"days":[1,2,3]} for i,(st,en) in enumerate([("08:00","09:20"),("09:30","10:50")])],
        "availability":[], "travel":[], "existing":[],
        "sessionTypes":[{"id":lecture,"name":"Lecture","code":"regular","color":"#4F46E5","teacherRequired":True,"roomRequired":True,"batchRequired":True,"blocksResources":True,"countsWorkload":True,"studentVisible":True}],
        "requirements":[{"id":req,"batchIds":[b,b2],"subjectId":p,"branchId":ho,"count":3,"durationMinutes":80,"priority":1}],
        "roomsRequired":True,"timeLimitSeconds":3,"revision":11
    }

TOKEN = "test-only-secret-chronoplan-integration"
ORG_A, ORG_B = uid(100), uid(200)
def headers(org=ORG_A, token=TOKEN):
    return {"Authorization":"Bearer "+token,"X-Organization-Id":org}

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("SCHEDULER_INTERNAL_TOKEN", TOKEN)
    with TestClient(app) as c:
        yield c

def wait(client, job, org=ORG_A):
    end=monotonic()+15
    while monotonic()<end:
        r=client.get("/v1/jobs/"+job,headers=headers(org))
        assert r.status_code==200,r.text
        data=r.json()
        if data["status"] not in ("queued","running"):
            return data
        sleep(0.05)
    pytest.fail("Generation did not finish within 15 seconds")

def launch(client, data):
    r=client.post("/v1/jobs",json=data,headers=headers())
    assert r.status_code==202,r.text
    return r.json()["id"]

def test_public_health_and_private_generation(client):
    assert client.get("/health").status_code==200
    assert client.post("/v1/jobs",json=payload()).status_code==401
    assert client.post("/v1/jobs",json=payload(),headers=headers(token="wrong")).status_code==401
    assert client.post("/v1/jobs",json=payload(),headers={"Authorization":"Bearer "+TOKEN}).status_code in (400,422)
    assert client.post("/v1/validate",json=payload()).status_code==401

def test_generation_job_revision_and_tenant(client):
    d=payload(); job=launch(client,d)
    assert client.get("/v1/jobs/"+job,headers=headers(ORG_B)).status_code==404
    assert client.delete("/v1/jobs/"+job,headers=headers(ORG_B)).status_code==404
    out=wait(client,job)
    assert out["status"] in ("optimal","feasible"),out
    result=out["result"]
    assert result["revision"]==11
    assert len(result["entries"])==3 and all(len(e["batchIds"])==2 for e in result["entries"])
    assert all(e["start"][:10]!="2026-12-21" for e in result["entries"])
    assert result["unmet"]==[] and validate(d,result["entries"])==[]
    assert "org" not in out and "solver" not in out

def test_validate_detects_conflict_and_keeps_revision(client):
    d=payload(); out=wait(client,launch(client,d));entry=out["result"]["entries"][0]
    d["existing"]=[entry,{**entry,"id":uid(500)}]
    res=client.post("/v1/validate",json=d,headers=headers())
    assert res.status_code==200,res.text
    codes={c["code"] for c in res.json()["conflicts"]}
    assert {"teacher_overlap","batch_overlap","room_overlap"}<=codes
    bad=wait(client,launch(client,d))
    assert bad["status"]=="infeasible",bad
    assert bad["result"]["revision"]==11

def test_generation_shortage_not_fake_solution(client):
    d=payload()
    d["rooms"][0]["capacity"]=39
    result=wait(client,launch(client,d))["result"]
    assert result["entries"]==[]
    assert result["unmet"][0]["count"]==3

def test_no_internal_token_fails_closed(client,monkeypatch):
    monkeypatch.delenv("SCHEDULER_INTERNAL_TOKEN",raising=False)
    assert client.post("/v1/jobs",json=payload(),headers=headers()).status_code==401

def test_malformed_revision_is_rejected(client):
    data=payload()
    data["revision"]=-1
    assert client.post("/v1/jobs",json=data,headers=headers()).status_code==422
