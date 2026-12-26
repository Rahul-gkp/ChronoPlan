"""Same fictional input used by the Logic Edition native test."""
import json
from pathlib import Path
from app.solver import generate, validate, dt
from app.schemas import Request

DATA = Path(__file__).resolve().parents[3] / "tests" / "fixtures" / "v7-two-branch.json"

def run(d):
    return generate(Request.model_validate(d).model_dump())

def test_v7_multi_stage_combined_exam_travel():
    data=json.loads(DATA.read_text())
    first=run({**data, "requirements":[data["requirements"][0]]})
    assert first["status"] in ("optimal","feasible") and first["unmet"]==[]
    second=run({**data,"requirements":[data["requirements"][1]],"existing":first["entries"]})
    assert second["status"] in ("optimal","feasible") and second["unmet"]==[]
    a=next(e for e in second["entries"] if e.get("requirementId")=="a-combined")
    b=next(e for e in second["entries"] if e.get("requirementId")=="b-other")
    assert set(a["batchIds"])=={"B1","B2"}
    assert dt(a["start"])==dt("2027-01-04T09:00:00+05:30")
    assert dt(b["start"])==dt("2027-01-04T11:30:00+05:30")
    assert next(e for e in second["entries"] if e["id"]=="locked-exam")["locked"]
    assert not validate(Request.model_validate(data).model_dump(),second["entries"])
    partial=run({**data,"slots":[s for s in data["slots"] if s["startTime"]!="11:30"],"requirements":[data["requirements"][1]],"existing":first["entries"]})
    assert partial["status"] in ("optimal","feasible") and partial["unmet"][0]["count"]==1
    assert len(partial["entries"])==2
    assert not validate(Request.model_validate(data).model_dump(),partial["entries"])
