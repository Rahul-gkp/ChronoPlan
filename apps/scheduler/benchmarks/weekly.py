"""Reproducible synthetic two-branch benchmark (no private institute data).

Run from apps/scheduler: PYTHONPATH=. python benchmarks/weekly.py [size] [seconds]
Size controls batches; each batch requires 4 weekly lectures (two subjects ×2).
Each branch has ceil(batches/8) classrooms, plus spare room capacity.
"""
import json,sys,math
from app.solver import generate,validate
from datetime import time
from time import monotonic

def dataset(n=30,limit=20):
    branches=[{"id":str(k),"name":f"Branch {k}","code":f"B{k}","active":True,"open":"08:00","close":"18:00"} for k in range(2)]
    subjects=[{"id":f"s{i}","name":f"Subject {i}","code":f"S{i}","active":True} for i in range(4)]
    batches=[];teachers=[];rooms=[];slots=[];requirements=[]
    for k in range(2):
        b_ids=[]
        for i in range(n//2+(k==0 and n%2)):
            b=f"b{k}-{i}";b_ids.append(b);s=[f"s{i%4}",f"s{(i+1)%4}"]
            batches.append({"id":b,"name":b,"code":b,"active":True,"branchId":str(k),"courseId":None,"strength":30+i%3*10,"subjectIds":s,"operatingDays":[1,2,3,4,5,6],"maxDailyClasses":5})
            requirements.extend({"id":b+"-"+q,"batchIds":[b],"subjectId":q,"branchId":str(k),"count":2,"durationMinutes":80,"priority":1} for q in s)
        # One teacher serves at most 4 eligible batches for the subject.
        for q in subjects:
            eligible=[b["id"] for b in batches if b["branchId"]==str(k) and q["id"] in b["subjectIds"]]
            for i in range(0,len(eligible),4):
                tid=f"t{k}-{q['id']}-{i}"
                teachers.append({"id":tid,"name":tid,"code":tid,"active":True,"subjectIds":[q["id"]],"batchIds":eligible[i:i+4],"branchIds":[str(k)],"weeklyOffs":[7],"maxDailyLectures":5,"maxWeeklyLectures":25,"maxDailyMinutes":400,"maxConsecutive":3,"minBreakMinutes":5,"substituteEligible":True,"aliases":[]})
        for i in range(max(2,math.ceil(len(b_ids)/7))):
            rid=f"r{k}-{i}";rooms.append({"id":rid,"name":rid,"code":rid,"active":True,"branchId":str(k),"capacity":60+i%3*10,"equipment":[]})
        for p in range(6):
            start=8*60+p*90;end=start+80
            slots.append({"id":f"slot{k}-{p}","branchId":str(k),"label":str(p),"startTime":time(start//60,start%60).isoformat(timespec="minutes"),"endTime":time(end//60,end%60).isoformat(timespec="minutes"),"days":[1,2,3,4,5,6]})
    return {"weekStart":"2026-12-21","timezone":"Asia/Kolkata","branches":branches,"subjects":subjects,"teachers":teachers,"batches":batches,"rooms":rooms,"slots":slots,"sessionTypes":[{"id":"regular","name":"Regular","code":"regular","color":"#4F46E5","teacherRequired":True,"roomRequired":True,"batchRequired":True,"blocksResources":True,"countsWorkload":True,"studentVisible":True}],"availability":[],"requirements":requirements,"existing":[],"travel":[{"fromBranchId":"0","toBranchId":"1","minutes":25},{"fromBranchId":"1","toBranchId":"0","minutes":25}],"roomsRequired":True,"timeLimitSeconds":limit,"revision":1}

if __name__=="__main__":
    n=int(sys.argv[1]) if len(sys.argv)>1 else 30
    limit=float(sys.argv[2]) if len(sys.argv)>2 else 20
    d=dataset(n,limit);begin=monotonic();r=generate(d)
    print(json.dumps({"batches":n,"teachers":len(d["teachers"]),"rooms":len(d["rooms"]),"target":sum(q["count"] for q in d["requirements"]),"scheduled":len(r["entries"]),"unmet":sum(x["count"] for x in r["unmet"]),"timeLimitSeconds":limit,"wallSeconds":round(monotonic()-begin,3),"status":r["status"],"hardConflicts":len(validate(d,r["entries"])),"stats":r["solverStats"],"quality":r.get("quality")},indent=2))
