from app.solver import generate, validate
from copy import deepcopy

def fixture():
    return {"weekStart":"2026-12-21","timezone":"Asia/Kolkata","branches":[{"id":"ho","code":"HO","name":"HO","active":True,"open":"08:00","close":"18:00"}],"subjects":[{"id":"p","name":"Physics","code":"P","active":True}],"teachers":[{"id":"t","name":"Test teacher","code":"T","active":True,"subjectIds":["p"],"batchIds":["b","b2"],"branchIds":["ho"],"weeklyOffs":[1],"maxDailyLectures":3,"maxWeeklyLectures":5,"maxDailyMinutes":300,"maxConsecutive":2,"minBreakMinutes":5,"substituteEligible":True,"aliases":[]}],"batches":[{"id":x,"name":x,"code":x,"active":True,"branchId":"ho","courseId":None,"strength":20,"subjectIds":["p"],"operatingDays":[1,2,3],"maxDailyClasses":3} for x in ("b","b2")],"rooms":[{"id":"r","name":"R","code":"R","active":True,"branchId":"ho","capacity":50,"equipment":[]}],"slots":[{"id":str(i),"branchId":"ho","label":"Slot","startTime":st,"endTime":en,"days":[1,2,3]} for i,(st,en) in enumerate([("08:00","09:20"),("09:30","10:50")])],"sessionTypes":[{"id":"lecture","name":"Lecture","code":"regular","color":"#4F46E5","teacherRequired":True,"roomRequired":True,"batchRequired":True,"blocksResources":True,"countsWorkload":True,"studentVisible":True}],"availability":[],"requirements":[{"id":"q","batchIds":["b","b2"],"subjectId":"p","branchId":"ho","count":3,"durationMinutes":80,"priority":1}],"existing":[],"travel":[],"roomsRequired":True,"timeLimitSeconds":2,"revision":7}
def test_combined_weekly_off_and_valid():
    d=fixture();r=generate(d)
    assert r["status"] in ("optimal","feasible")
    assert len(r["entries"])==3 and all(len(s["batchIds"])==2 for s in r["entries"])
    assert not r["unmet"] and not validate(d,r["entries"])
    assert all(s["start"][:10]!="2026-12-21" for s in r["entries"])
    assert r["revision"]==7
def test_capacity_failure():
    d=fixture();d["rooms"][0]["capacity"]=39;r=generate(d)
    assert not r["entries"] and r["unmet"][0]["count"]==3
def test_approved_leave():
    d=fixture();d["availability"]=[{"id":"a","teacherId":"t","state":"approved_leave","start":"2026-12-22T00:00:00+05:30","end":"2026-12-24T00:00:00+05:30"}]
    r=generate(d);assert not r["entries"] and r["unmet"][0]["count"]==3
def test_overlap_validator():
    d=fixture();s=generate(d)["entries"][0];s2={**s,"id":"duplicate"}
    codes={c["code"] for c in validate(d,[s,s2])}
    assert {"teacher_overlap","batch_overlap","room_overlap"}<=codes
def test_locked_reuse_and_revision():
    d=fixture();s=generate(d)["entries"][0];s["locked"]=True;d["existing"]=[s]
    r=generate(d);assert s in r["entries"] and len(r["entries"])==3
def test_existing_conflict_prevents_generation():
    d=fixture();s=generate(d)["entries"][0];d["existing"]=[s,{**s,"id":"duplicate"}]
    assert generate(d)["status"]=="infeasible"
def test_unverified_eligibility():
    d=fixture();d["teachers"][0]["subjectIds"]=[]
    assert generate(d)["unmet"][0]["count"]==3

def one_day(slots):
    d=fixture();d["teachers"][0].update(minBreakMinutes=0,maxDailyLectures=10,maxWeeklyLectures=10,maxDailyMinutes=600,maxConsecutive=2)
    for b in d["batches"]:b.update(operatingDays=[2],maxDailyClasses=10)
    d["slots"]=[{"id":str(i),"branchId":"ho","label":"Slot","startTime":a,"endTime":b,"days":[2]} for i,(a,b) in enumerate(slots)]
    d["requirements"][0]["count"]=len(slots)
    return d

def test_consecutive_exact_allows_noncontiguous():
    d=one_day([("08:00","09:20"),("09:20","10:40"),("10:50","12:10"),("12:10","13:30")])
    r=generate(d)
    assert len(r["entries"])==4 and not r["unmet"] and not validate(d,r["entries"])

def test_consecutive_exact_blocks_three_touching():
    d=one_day([("08:00","09:20"),("09:20","10:40"),("10:40","12:00")])
    r=generate(d)
    assert len(r["entries"])==2 and r["unmet"][0]["count"]==1
    # Fix the first two touching sessions. Third cannot be added.
    existing=[]
    for i,(a,b) in enumerate([("08:00","09:20"),("09:20","10:40")]):
        existing.append({**r["entries"][0],"id":"fixed"+str(i),"start":f"2026-12-22T{a}:00+05:30","end":f"2026-12-22T{b}:00+05:30","locked":True})
    d["existing"]=existing
    r=generate(d)
    assert r["entries"]==existing and r["unmet"][0]["count"]==1

def test_manual_lecture_counts_once():
    d=fixture();s=generate(d)["entries"][0];s.pop("requirementId");d["existing"]=[s]
    r=generate(d);assert len(r["entries"])==3 and not r["unmet"]
    assert r["quality"]["fulfilled"]==3

def test_positive_availability_and_recurring_override():
    d=one_day([("08:00","09:20"),("10:00","11:20"),("12:00","13:20")])
    d["recurringAvailability"]=[{"id":"a","teacherId":"t","state":"available","days":[2],"startTime":"08:00","endTime":"09:20"}]
    r=generate(d);assert len(r["entries"])==1 and "08:00:00" in r["entries"][0]["start"]
    d["availability"]=[{"id":"b","teacherId":"t","state":"available","start":"2026-12-22T10:00:00+05:30","end":"2026-12-22T11:20:00+05:30"}]
    r=generate(d);assert len(r["entries"])==1 and "10:00:00" in r["entries"][0]["start"]
    d["recurringAvailability"].append({"id":"c","teacherId":"t","state":"reserved","days":[2],"startTime":"10:00","endTime":"10:01"})
    assert not generate(d)["entries"]

def test_room_maintenance_and_capacity():
    d=one_day([("08:00","09:20"),("10:00","11:20")])
    d["roomAvailability"]=[{"id":"a","roomId":"r","state":"unavailable","start":"2026-12-22T08:00:00+05:30","end":"2026-12-22T08:01:00+05:30"}]
    r=generate(d)
    assert len(r["entries"])==1 and "10:00:00" in r["entries"][0]["start"]

def test_travel_matrix_missing_and_configured():
    d=one_day([("08:00","09:20"),("09:30","10:50")])
    d["branches"].append({**d["branches"][0],"id":"k","code":"K"})
    d["teachers"][0]["branchIds"].append("k")
    d["batches"][1]["branchId"]="k"
    d["rooms"].append({**d["rooms"][0],"id":"r2","branchId":"k"})
    d["slots"][1]["branchId"]="k"
    d["requirements"]=[{**d["requirements"][0],"id":"q1","batchIds":["b"],"count":1},
                       {**d["requirements"][0],"id":"q2","branchId":"k","batchIds":["b2"],"count":1}]
    r=generate(d);assert len(r["entries"])==1
    d["travel"]=[{"fromBranchId":"ho","toBranchId":"k","minutes":10}]
    r=generate(d);assert len(r["entries"])==2 and not validate(d,r["entries"])
    d["travel"][0]["minutes"]=11
    assert len(generate(d)["entries"])==1

def test_exam_blocks_same_batch_even_without_teacher():
    d=one_day([("08:00","09:20"),("10:00","11:20")])
    d["sessionTypes"].append({**d["sessionTypes"][0],"id":"exam","code":"exam","teacherRequired":False,"countsWorkload":False})
    d["existing"]=[{"id":"exam1","typeId":"exam","branchId":"ho","subjectId":"p","batchIds":["b"],"teacherIds":[],"roomIds":["r"],"title":"Exam","status":"scheduled","locked":True,"start":"2026-12-22T07:50:00+05:30","end":"2026-12-22T09:20:00+05:30"}]
    # Branch opens 08:00. The exam spans the regular slot and starts when branch opens.
    d["existing"][0]["start"]="2026-12-22T08:00:00+05:30"
    r=generate(d);assert len(r["entries"])==2 and r["entries"][0]["id"]=="exam1" and r["unmet"][0]["count"]==1

def test_workload_counts_nonblocking_fixed():
    d=one_day([("08:00","09:20"),("10:00","11:20")])
    d["teachers"][0]["maxDailyLectures"]=2
    d["sessionTypes"].append({**d["sessionTypes"][0],"id":"admin","code":"admin","batchRequired":False,"roomRequired":False,"blocksResources":False})
    d["existing"]=[{"id":"admin1","typeId":"admin","branchId":"ho","subjectId":None,"batchIds":[],"teacherIds":["t"],"roomIds":[],"title":"Admin","status":"scheduled","locked":True,"start":"2026-12-22T12:00:00+05:30","end":"2026-12-22T12:30:00+05:30"}]
    r=generate(d);assert len(r["entries"])==2 and r["unmet"][0]["count"]==1

def test_timeout_and_pre_cancel_return_existing_and_unmet():
    from threading import Event
    d=fixture();e=Event();e.set()
    assert generate(d,e)["status"]=="cancelled"
    d["timeLimitSeconds"]=0.00001
    r=generate(d)
    # Under the intentionally tiny budget, either a checked optimum or timeout is safe.
    assert r["status"] in ("timeout","optimal","feasible") and not validate(d,r["entries"])

def test_bad_time_does_not_crash_validation():
    d=fixture();s=generate(d)["entries"][0];s["start"]="not-a-time"
    assert validate(d,[s])[0]["code"]=="time"

def test_preferred_and_weighted_quality():
    d=one_day([("08:00","09:20"),("10:00","11:20")]);d["requirements"][0]["count"]=1
    d["availability"]=[{"id":"a","teacherId":"t","state":"preferred","start":"2026-12-22T10:00:00+05:30","end":"2026-12-22T11:20:00+05:30"}]
    r=generate(d);assert len(r["entries"])==1
    assert r["quality"]["components"]["preferred"]==100
    assert 0<=r["quality"]["score"]<=100

def test_independent_drafts_get_independent_ids():
    d=fixture()
    assert not ({s["id"] for s in generate(d)["entries"]}&{s["id"] for s in generate(d)["entries"]})

def test_academic_event_branch_and_targeted_resources():
    d=one_day([("08:00","09:20"),("10:00","11:20")])
    event={"id":"holiday","title":"Holiday","start":"2026-12-22T08:00:00+05:30","end":"2026-12-22T09:20:00+05:30","branchId":"ho","blocksScheduling":True}
    d["blockedEvents"]=[event]
    r=generate(d);assert len(r["entries"])==1 and "10:00:00" in r["entries"][0]["start"]
    event["branchId"]="other"
    assert len(generate(d)["entries"])==2
    event["teacherIds"]=["t"]
    assert len(generate(d)["entries"])==2
    event["branchId"]=None
    assert len(generate(d)["entries"])==1
    event["blocksScheduling"]=False
    assert len(generate(d)["entries"])==2

def test_identical_room_pool_assigns_unique_actual_rooms():
    d=one_day([("08:00","09:20")]);d["requirements"]=[{**d["requirements"][0],"id":"q1","batchIds":["b"]},{**d["requirements"][0],"id":"q2","batchIds":["b2"]}]
    d["teachers"].append({**d["teachers"][0],"id":"t2","code":"T2","batchIds":["b2"]})
    d["teachers"][0]["batchIds"]=["b"]
    d["rooms"].append({**d["rooms"][0],"id":"r2","code":"R2"})
    r=generate(d)
    assert len(r["entries"])==2 and {s["roomIds"][0] for s in r["entries"]}=={"r","r2"}
    assert not validate(d,r["entries"]) and r["solverStats"]["roomPools"]==1

def test_rooms_with_fixed_bookings_are_not_pooled():
    d=one_day([("08:00","09:20")])
    d["rooms"].append({**d["rooms"][0],"id":"r2","code":"R2"})
    d["sessionTypes"].append({**d["sessionTypes"][0],"id":"block","code":"block","teacherRequired":False,"batchRequired":False,"countsWorkload":False})
    d["existing"]=[{"id":"fixed","branchId":"ho","subjectId":None,"batchIds":[],"teacherIds":[],"roomIds":["r"],"typeId":"block","title":"Reserved","status":"scheduled","locked":True,"start":"2026-12-22T08:00:00+05:30","end":"2026-12-22T09:20:00+05:30"}]
    r=generate(d)
    assert r["solverStats"]["roomPools"]==2 and r["entries"][1]["roomIds"]==["r2"]
