"""Deterministic candidate-based CP-SAT scheduling; no external AI service.

A requirement/time occurrence owns separate teacher and room choices (not their
Cartesian product). Fixed entries are never modified. The validator independently
checks the result. All timestamps have offsets and are compared as actual instants.
"""
from collections import defaultdict, Counter
from datetime import date, datetime, time, timedelta
from functools import lru_cache
from itertools import combinations
from uuid import uuid4, uuid5, NAMESPACE_URL
from time import monotonic
import os
from zoneinfo import ZoneInfo
from ortools.sat.python import cp_model

RESOURCE_KEYS = ("teacherIds", "batchIds", "roomIds")
DENIED = {"unavailable", "approved_leave", "reserved", "temporarily_unavailable", "weekly_off"}
REGULAR = {"regular", "lecture", "regular lecture"}
def _limit_env(name,default,upper):
    try:return max(1,min(upper,int(os.environ.get(name,default))))
    except (TypeError,ValueError):return default

DEFAULT_WEIGHTS = {"coverage":45, "balance":10, "distribution":10, "idle":8,
                   "travel":7, "classroom":5, "preferred":10, "stability":5}

@lru_cache(maxsize=32768)
def dt(v):
    x = datetime.fromisoformat(v.replace("Z", "+00:00"))
    if x.tzinfo is None or x.utcoffset() is None:
        raise ValueError("Explicit timezone offset required")
    return x

def seconds(v): return int(dt(v).timestamp())
def duration(s): return seconds(s["end"]) - seconds(s["start"])
def index(rows): return {x["id"]: x for x in rows}
def collision(a, b): return dt(a["start"]) < dt(b["end"]) and dt(b["start"]) < dt(a["end"])
def blocks(s, types): return s.get("status") != "cancelled" and types.get(s["typeId"], {}).get("blocksResources", True)
def workload(s, types): return s.get("status") != "cancelled" and types.get(s["typeId"], {}).get("countsWorkload", True)
def day_of(s, tz): return dt(s["start"]).astimezone(tz).date()
def resources(s):
    for key in RESOURCE_KEYS:
        for uid in s[key]:
            yield key, uid

def teacher_gap(a, b, teacher, travel):
    if dt(a["start"]) > dt(b["start"]):
        a, b = b, a
    distance = 0 if a["branchId"] == b["branchId"] else travel.get((a["branchId"],b["branchId"]))
    # A missing inter-branch travel matrix entry is not safe to infer as zero.
    return distance is not None and (dt(b["start"]) - dt(a["end"])).total_seconds() >= 60 * max(distance, teacher.get("minBreakMinutes",0))

def _weights(data):
    override=data.get("objectiveWeights") or {}
    return {k: max(0,min(100,int(override.get(k,v)))) for k,v in DEFAULT_WEIGHTS.items()}

class Context:
    def __init__(self, data):
        self.data = data
        self.tz = ZoneInfo(data.get("timezone","Asia/Kolkata"))
        self.week = date.fromisoformat(data["weekStart"])
        self.branches=index(data["branches"]); self.teachers=index(data["teachers"])
        self.batches=index(data["batches"]); self.rooms=index(data["rooms"])
        self.types=index(data["sessionTypes"]); self.subjects=index(data["subjects"])
        self.requirements=index(data["requirements"])
        self.travel={(r["fromBranchId"],r["toBranchId"]): r["minutes"] for r in data["travel"]}
        self.availability=defaultdict(list)
        for a in data["availability"]:
            if dt(a["start"]) >= dt(a["end"]):
                raise ValueError("Invalid teacher availability interval")
            self.availability[a["teacherId"]].append(a)
        # Recurrences are an optional extension; regular app input supplies date-specific rows.
        self.recurring=defaultdict(list)
        for a in data.get("recurringAvailability") or []:
            if time.fromisoformat(a["startTime"])>=time.fromisoformat(a["endTime"]):
                raise ValueError("Recurring availability cannot span midnight")
            self.recurring[a["teacherId"]].append(a)
        self.scope_events=defaultdict(list); self.resource_events=defaultdict(list)
        for e in data.get("blockedEvents") or []:
            if not e["blocksScheduling"]:continue
            if dt(e["start"])>=dt(e["end"]):raise ValueError("Invalid blocked academic event")
            target=False
            for key in RESOURCE_KEYS:
                for uid in e.get(key) or []:
                    self.resource_events[(key,uid)].append(e);target=True
            if not target:self.scope_events[e.get("branchId")].append(e)
        self.room_availability=defaultdict(list)
        for a in data.get("roomAvailability") or []:
            if dt(a["start"])>=dt(a["end"]):
                raise ValueError("Invalid classroom availability interval")
            self.room_availability[a["roomId"]].append(a)
    def _date_rules(self, rows, s):
        # An interval crossing midnight affects both intersected local days.
        d=day_of(s,self.tz)
        a=datetime.combine(d,time.min,self.tz)
        b=datetime.combine(d+timedelta(days=1),time.min,self.tz)
        return [r for r in rows if dt(r["start"])<b and dt(r["end"])>a and
                (not r.get("branchId") or r["branchId"]==s["branchId"])]
    def windows(self, tid, s):
        day=day_of(s,self.tz)
        dated=self._date_rules(self.availability[tid],s)
        recurring=[{**r,"start":datetime.combine(day,time.fromisoformat(r["startTime"]),self.tz).isoformat(),
                    "end":datetime.combine(day,time.fromisoformat(r["endTime"]),self.tz).isoformat()}
                   for r in self.recurring[tid] if day.isoweekday() in r["days"] and
                   (not r.get("branchId") or r["branchId"]==s["branchId"])]
        return dated,recurring
    @staticmethod
    def covered(s, windows):
        return any(dt(a["start"])<=dt(s["start"]) and dt(a["end"])>=dt(s["end"]) for a in windows)
    def event_rule(self, key, uid, s):
        event=next((e for e in self.resource_events[(key,uid)] if (not e.get("branchId") or e["branchId"]==s["branchId"]) and collision(s,e)),None)
        return ("academic_event","Resource blocked by academic event: "+event["title"]) if event else None
    def teacher_rule(self, tid, s):
        event=self.event_rule("teacherIds",tid,s)
        if event:return event
        t=self.teachers.get(tid)
        if not t or not t["active"]:
            return ("teacher","Inactive or unknown teacher")
        if ((s["subjectId"] is not None and s["subjectId"] not in t["subjectIds"])
            or not set(s["batchIds"]).issubset(t["batchIds"]) or s["branchId"] not in t["branchIds"]):
            return ("teacher_eligibility","Teacher subject/batch/branch eligibility not verified")
        if day_of(s,self.tz).isoweekday() in t["weeklyOffs"]:
            return ("weekly_off","Teacher weekly off")
        dated,recurring=self.windows(tid,s)
        if any(r["state"] in DENIED and collision(s,r) for r in dated+recurring):
            return ("unavailable","Teacher unavailable")
        # On a date, explicitly entered positive windows override recurring positives.
        available=[r for r in dated if r["state"]=="available"] or [r for r in recurring if r["state"]=="available"]
        if available and not self.covered(s,available):
            return ("availability","Outside teacher available interval")
        return None
    def preferred(self, tid, s):
        dated,recurring=self.windows(tid,s)
        preferred=[r for r in dated if r["state"]=="preferred"] or [r for r in recurring if r["state"]=="preferred"]
        return None if not preferred else self.covered(s,preferred)
    def room_rule(self,rid,s):
        event=self.event_rule("roomIds",rid,s)
        if event:return event
        r=self.rooms.get(rid)
        if not r or not r["active"] or r["branchId"]!=s["branchId"]:
            return ("room","Invalid classroom")
        windows=self._date_rules(self.room_availability[rid],s)
        if any(a["state"] in DENIED and collision(s,a) for a in windows):
            return ("room_unavailable","Classroom unavailable")
        positives=[a for a in windows if a["state"]=="available"]
        if positives and not self.covered(s,positives):
            return ("room_availability","Classroom outside available interval")
        return None
    def session_location_rule(self,s):
        st,en=dt(s["start"]).astimezone(self.tz),dt(s["end"]).astimezone(self.tz)
        if st>=en or st.date()!=en.date() or st.date()<self.week or st.date()>=self.week+timedelta(days=7):
            return ("time","Invalid, overnight, or outside selected week")
        event=next((e for e in self.scope_events[None]+self.scope_events[s["branchId"]] if collision(s,e)),None)
        if event:return ("academic_event","Schedule blocked by academic event: "+event["title"])
        br=self.branches.get(s["branchId"])
        if not br or not br["active"] or st.time()<time.fromisoformat(br["open"]) or en.time()>time.fromisoformat(br["close"]):
            return ("branch_hours","Branch unavailable or outside operating hours")
        subject=self.subjects.get(s["subjectId"])
        if s["subjectId"] is not None and (not subject or not subject["active"]):
            return ("subject","Inactive or unknown subject")
        for bid in s["batchIds"]:
            event=self.event_rule("batchIds",bid,s)
            if event:return event
            b=self.batches.get(bid)
            if (not b or not b["active"] or b["branchId"]!=s["branchId"] or
                st.isoweekday() not in b["operatingDays"] or
                (s["subjectId"] is not None and s["subjectId"] not in b["subjectIds"])):
                return ("batch_eligibility","Invalid batch or operating day/subject")
        return None

def validate(data, entries):
    ctx=Context(data); errors=[]; usable=[]; seen=set()
    def add(code,msg,*ss):
        errors.append({"code":code,"severity":"critical","message":msg,"sessionIds":[s.get("id","unknown") for s in ss]})
    for s in entries:
        try:
            st,en=dt(s["start"]),dt(s["end"])
            if st>=en or st.astimezone(ctx.tz).date()!=en.astimezone(ctx.tz).date() or not ctx.week<=day_of(s,ctx.tz)<ctx.week+timedelta(days=7):
                add("time","Invalid, overnight, or outside selected week",s);continue
            # CP-SAT uses integral seconds. Do not silently round subsecond data.
            if st.microsecond or en.microsecond:
                add("time_precision","Subsecond session times are unsupported",s);continue
            if s["id"] in seen:
                add("duplicate_session","Duplicate session ID",s);continue
            seen.add(s["id"])
            if any(len(set(s[k]))!=len(s[k]) for k in RESOURCE_KEYS):
                add("duplicate_resource","Resource assigned more than once in session",s);continue
        except (ValueError,TypeError,KeyError,AttributeError):
            add("time","Invalid session fields or time interval",s);continue
        if s.get("status") not in ("scheduled","confirmed_completed","cancelled"):
            add("status","Unknown session status",s);continue
        if s.get("status")=="cancelled":continue
        typ=ctx.types.get(s["typeId"])
        if not typ:
            add("type","Unknown session type",s);continue
        usable.append(s)
        err=ctx.session_location_rule(s)
        if err: add(*err,s)
        if typ["teacherRequired"] and not s["teacherIds"]:add("teacher_missing","Teacher required",s)
        if typ["batchRequired"] and not s["batchIds"]:add("batch_missing","Batch required",s)
        if (typ["roomRequired"] or (data["roomsRequired"] and typ["blocksResources"])) and not s["roomIds"]:add("room_missing","Classroom required",s)
        for tid in s["teacherIds"]:
            err=ctx.teacher_rule(tid,s)
            if err:add(*err,s)
        capacity=0
        for rid in s["roomIds"]:
            err=ctx.room_rule(rid,s)
            if err:add(*err,s)
            else:capacity+=ctx.rooms[rid]["capacity"]
        if s["roomIds"] and capacity<sum(ctx.batches[b]["strength"] for b in s["batchIds"] if b in ctx.batches):
            add("capacity","Combined batch capacity exceeds rooms",s)
        if s.get("requirementId"):
            r=ctx.requirements.get(s["requirementId"])
            if r and (r["branchId"]!=s["branchId"] or r["subjectId"]!=s["subjectId"] or
                      set(r["batchIds"])!=set(s["batchIds"]) or duration(s)!=60*r["durationMinutes"] or
                      (r.get("eligibleTeacherIds") and not set(s["teacherIds"]).issubset(r["eligibleTeacherIds"]))):
                add("requirement_mismatch","Session does not satisfy linked lecture requirement",s)
    active=defaultdict(list); by_t=defaultdict(list); by_b=defaultdict(list)
    for s in usable:
        if blocks(s,ctx.types):
            for k in resources(s):active[k].append(s)
            for b in s["batchIds"]:by_b[b].append(s)
        if workload(s,ctx.types):
            for t in s["teacherIds"]:by_t[t].append(s)
    # Sweep resource-local intervals instead of comparing every session pair.
    for (key,uid), ss in active.items():
        by_day=defaultdict(list)
        for s in ss:by_day[day_of(s,ctx.tz)].append(s)
        for ds in by_day.values():
            ordered=sorted(ds,key=lambda s:dt(s["start"]))
            for pos,a in enumerate(ordered):
                for b in ordered[pos+1:]:
                    if key!="teacherIds" and dt(b["start"])>=dt(a["end"]):break
                    if collision(a,b):
                        add({"teacherIds":"teacher_overlap","batchIds":"batch_overlap","roomIds":"room_overlap"}[key],
                            "Overlapping resource assignments",a,b)
                    elif key=="teacherIds" and uid in ctx.teachers and not teacher_gap(a,b,ctx.teachers[uid],ctx.travel):
                        add("teacher_travel_break","Insufficient teacher travel/break or missing travel matrix entry",a,b)
    for tid,ss in by_t.items():
        t=ctx.teachers.get(tid)
        if not t:continue
        if len(ss)>t["maxWeeklyLectures"]:add("weekly_workload","Teacher weekly limit exceeded",*ss)
        daily=defaultdict(list)
        for s in ss:daily[day_of(s,ctx.tz)].append(s)
        for ds in daily.values():
            if len(ds)>t["maxDailyLectures"] or sum(duration(s) for s in ds)>60*t["maxDailyMinutes"]:
                add("daily_workload","Teacher daily limit exceeded",*ds)
            run=[]
            for s in sorted((s for s in ds if blocks(s,ctx.types)),key=lambda s:dt(s["start"])):
                if run and dt(s["start"])>dt(run[-1]["end"]):run=[]
                run.append(s)
                if len(run)>t["maxConsecutive"]:add("consecutive_limit","Teacher consecutive class limit exceeded",*run)
    for bid,ss in by_b.items():
        b=ctx.batches.get(bid)
        if not b:continue
        daily=defaultdict(list)
        for s in ss:daily[day_of(s,ctx.tz)].append(s)
        for ds in daily.values():
            if len(ds)>b["maxDailyClasses"]:add("batch_workload","Batch daily limit exceeded",*ds)
    return errors

def coverage_counts(data, entries):
    """Count linked and equivalent manual regular lectures exactly once."""
    reqs={r["id"]:r for r in data["requirements"]}
    type_ids={t["id"] for t in data["sessionTypes"] if t["code"].lower() in REGULAR}
    done=Counter()
    def matches(r,s):
        return (r["branchId"]==s["branchId"] and r["subjectId"]==s["subjectId"] and
                set(r["batchIds"])==set(s["batchIds"]) and duration(s)==r["durationMinutes"]*60 and
                (not r.get("eligibleTeacherIds") or set(s["teacherIds"]).issubset(r["eligibleTeacherIds"])))
    manual=[]
    for s in entries:
        if s["status"]=="cancelled" or s["typeId"] not in type_ids:continue
        if s.get("requirementId") in reqs:
            r=reqs[s["requirementId"]]
            if matches(r,s):
                done[r["id"]]+=1
        else:manual.append(s)
    by_key=defaultdict(list)
    for r in sorted(reqs.values(),key=lambda r:(-r.get("priority",1),r["id"])):
        by_key[(r["branchId"],r["subjectId"],frozenset(r["batchIds"]),r["durationMinutes"]*60)].append(r)
    for s in manual:
        opts=by_key.get((s["branchId"],s["subjectId"],frozenset(s["batchIds"]),duration(s)),[])
        for r in opts:
            if done[r["id"]]<r["count"] and matches(r,s):
                done[r["id"]]+=1;break
    return done

def quality(data, entries):
    """Human-readable heuristic components. Conflicts are reported separately."""
    ctx=Context(data); counts=coverage_counts(data,entries); weights=_weights(data)
    total=sum(r["count"] for r in data["requirements"])
    fulfilled=sum(min(r["count"],counts[r["id"]]) for r in data["requirements"])
    active=[s for s in entries if blocks(s,ctx.types)]
    by_teacher=defaultdict(list); by_subject=defaultdict(set); subjects_count=Counter()
    preference=[]; occupied=0; capacity_seconds=0; travel_seconds=0; idle=0; teaching=0
    for s in active:
        d=day_of(s,ctx.tz)
        if workload(s,ctx.types):
            for t in s["teacherIds"]:
                by_teacher[t].append(s)
                p=ctx.preferred(t,s)
                if p is not None:preference.append(p)
        if s["subjectId"] is not None:
            for b in s["batchIds"]:
                k=(b,s["subjectId"]);by_subject[k].add(d);subjects_count[k]+=1
        if s["roomIds"]:
            seats=sum(ctx.rooms[q]["capacity"] for q in s["roomIds"] if q in ctx.rooms)
            people=sum(ctx.batches[b]["strength"] for b in s["batchIds"] if b in ctx.batches)
            occupied+=min(seats,people)*duration(s);capacity_seconds+=seats*duration(s)
    for ss in by_teacher.values():
        daily=defaultdict(list)
        for s in ss:daily[day_of(s,ctx.tz)].append(s);teaching+=duration(s)
        for ds in daily.values():
            ds.sort(key=lambda s:dt(s["start"]))
            for a,b in zip(ds,ds[1:]):
                gap=max(0,seconds(b["start"])-seconds(a["end"]))
                travel=0 if a["branchId"]==b["branchId"] else 60*ctx.travel.get((a["branchId"],b["branchId"]),0)
                travel_seconds+=travel;idle+=max(0,gap-travel)
    eligible={t["id"] for t in data["teachers"] if t["active"] and any(set(r["batchIds"]).issubset(t["batchIds"]) and r["subjectId"] in t["subjectIds"] and r["branchId"] in t["branchIds"] for r in data["requirements"])}
    ratios=[len(by_teacher[t])/max(1,ctx.teachers[t]["maxWeeklyLectures"]) for t in eligible]
    # Difference between highest and lowest share of teaching capacity.
    balance=100*(1-min(1,max(ratios)-min(ratios))) if ratios else 100
    distribution=sum(len(by_subject[k]) for k in subjects_count)/sum(min(7,n) for n in subjects_count.values()) if subjects_count else 1
    by_id={s["id"]:s for s in entries}
    unchanged=sum(by_id.get(s["id"])==s for s in data["existing"])
    components={
      "coverage":100*fulfilled/total if total else 100,"balance":balance,
      "distribution":100*min(1,distribution),"idle":100*teaching/(teaching+idle) if teaching+idle else 100,
      "travel":100*teaching/(teaching+travel_seconds) if teaching+travel_seconds else 100,
      "classroom":100*occupied/capacity_seconds if capacity_seconds else 100,
      "preferred":100*sum(preference)/len(preference) if preference else 100,
      "stability":100*unchanged/len(data["existing"]) if data["existing"] else 100,
    }
    components={k:round(v,1) for k,v in components.items()}
    applicable={"coverage":bool(total),"balance":bool(ratios and teaching),"distribution":bool(subjects_count),
                "idle":bool(teaching),"travel":bool(teaching),"classroom":bool(capacity_seconds),
                "preferred":bool(preference),"stability":bool(data["existing"])}
    denominator=sum(weights[k] for k in components if applicable[k])
    score=round(sum(weights[k]*v for k,v in components.items() if applicable[k])/denominator,1) if denominator else 0.0
    return {"score":score,"components":components,"applicable":applicable,"weights":weights,"fulfilled":fulfilled,"required":total,
            "teacherIdleMinutes":round(idle/60,1),"teacherTravelMinutes":round(travel_seconds/60,1)}

def _make_choice_intervals(model, resource_choices, room_pools, stopped):
    # One interval for each identical time/resource aggregate, reducing pairwise checks.
    groups={}
    for key, choices in resource_choices.items():
        if stopped():return None
        by_interval=defaultdict(list)
        for s,x in choices:by_interval[(seconds(s["start"]),seconds(s["end"]))].append(x)
        gs={};pool_size=len(room_pools.get(key[1],[])) if key[0]=="roomIds" else 1
        pool_size=max(1,pool_size)
        for (a,b),xs in by_interval.items():
            if stopped():return None
            y=(model.new_bool_var(f"res_{len(groups)}_{len(gs)}") if pool_size==1 else
               model.new_int_var(0,min(pool_size,len(xs)),f"pool_{len(groups)}_{len(gs)}"))
            model.add(sum(xs)==y)
            gs[(a,b)]=y
        if pool_size==1:
            model.add_no_overlap([model.new_optional_fixed_size_interval_var(a,b-a,y,f"ri_{len(groups)}_{i}")
                                  for i,((a,b),y) in enumerate(gs.items())])
        else:
            # Identical, currently unreserved rooms can be treated as a pool. A
            # cumulative bound is sufficient for interval coloring into individuals.
            intervals=[model.new_fixed_size_interval_var(a,b-a,f"pi_{len(groups)}_{i}")
                       for i,(a,b) in enumerate(gs)]
            model.add_cumulative(intervals,list(gs.values()),pool_size)
        groups[key]=gs
    return groups


def _consecutive(model, groups, fixed, cap):
    """Exact contiguous run lengths, reset after a gap. Fixed sessions participate."""
    # Workload-bearing blocking sessions only. Each end instant is either unused
    # (run length 0) or ends a single selected interval whose run follows its start.
    arcs=dict(groups)
    for s in fixed:
        arcs[(seconds(s["start"]),seconds(s["end"]))]=1
    if not arcs:return
    ends=defaultdict(list)
    for (a,b),y in arcs.items():ends[b].append((a,y))
    state={b:model.new_int_var(0,cap,f"run_{i}") for i,b in enumerate(sorted(ends))}
    for b,pairs in ends.items():
        ys=[]
        for a,y in pairs:
            if isinstance(y,int):
                model.add(state[b]==state.get(a,0)+1)
                ys.append(1)
            else:
                model.add(state[b]==state.get(a,0)+1).only_enforce_if(y)
                ys.append(y)
        model.add(state[b]<=cap*sum(ys))

def _greedy_incumbent(ctx,occ,existing,done,deadline,cancel,room_pools):
    """Construct a deterministic hard-valid incumbent and matching CP-SAT hints.

    This is not claimed as a CP optimum. It provides a result when the mathematical
    search reaches its limit before producing a better solution.
    """
    used=defaultdict(list);work=defaultdict(list);batch_days=defaultdict(int)
    for s in existing:
        if blocks(s,ctx.types):
            for key in resources(s):used[key].append(s)
            for b in s["batchIds"]:batch_days[(b,day_of(s,ctx.tz))]+=1
        if workload(s,ctx.types):
            for tid in s["teacherIds"]:work[tid].append(s)
    by_req=defaultdict(list); selected=[]; picked={}
    for s,x,ys,zs in occ:by_req[s["requirementId"]].append((s,x,ys,zs))
    ordered=sorted(ctx.requirements.values(),key=lambda r:(-r.get("priority",1),len(by_req[r["id"]]),r["id"]))
    # Spread classes across days as feasible. Re-check all hard constraints below.
    for r in ordered:
        remaining=max(0,r["count"]-done[r["id"]]);used_days=Counter()
        for k in range(remaining):
            if monotonic()>=deadline or (cancel and cancel.is_set()):return selected,picked
            ranked=sorted(by_req[r["id"]],key=lambda o:(used_days[day_of(o[0],ctx.tz)],o[0]["start"]))
            found=False
            for s,x,ys,zs in ranked:
                if s["id"] in picked:continue
                d=day_of(s,ctx.tz)
                if any(batch_days[(b,d)]>=ctx.batches[b]["maxDailyClasses"] or any(collision(s,p) for p in used[("batchIds",b)]) for b in s["batchIds"]):continue
                for tid in sorted(ys,key=lambda t:(ctx.preferred(t,s) is not True,len(work[t])/max(1,ctx.teachers[t]["maxWeeklyLectures"]),t)):
                    teacher=ctx.teachers[tid];daily=[p for p in work[tid] if day_of(p,ctx.tz)==d]
                    if len(work[tid])>=teacher["maxWeeklyLectures"] or len(daily)>=teacher["maxDailyLectures"] or sum(duration(p) for p in daily)+duration(s)>60*teacher["maxDailyMinutes"]:continue
                    if any(day_of(p,ctx.tz)==d and not teacher_gap(s,p,teacher,ctx.travel) for p in used[("teacherIds",tid)]):continue
                    run=0;end=None;bad=False
                    for p in sorted([p for p in daily if blocks(p,ctx.types)]+[s],key=lambda p:seconds(p["start"])):
                        run=run+1 if end is not None and seconds(p["start"])<=end else 1
                        end=seconds(p["end"])
                        if run>teacher["maxConsecutive"]:bad=True;break
                    if bad:continue
                    rid=None;pool=None
                    if zs:
                        for q in sorted(zs,key=lambda q:(ctx.rooms[q]["capacity"],q)):
                            rid=next((r for r in room_pools[q] if not any(collision(s,p) for p in used[("roomIds",r)])),None)
                            if rid is not None:pool=q;break
                        if rid is None:continue
                    new={**s,"id":str(uuid4()),"teacherIds":[tid],"roomIds":[rid] if rid else []}
                    selected.append(new);picked[s["id"]]=(tid,pool)
                    for key in resources(new):used[key].append(new)
                    work[tid].append(new)
                    for bid in s["batchIds"]:batch_days[(bid,d)]+=1
                    used_days[d]+=1;found=True;break
                if found:break
            if not found:break
    return selected,picked

def generate(data, cancel=None, on_solver=None):
    started=monotonic();ctx=Context(data);existing=data["existing"];weights=_weights(data)
    deadline=started+max(0.001,min(_limit_env("SCHEDULER_MAX_TIME_SECONDS",120,120),data["timeLimitSeconds"]))
    max_occurrences=_limit_env("SCHEDULER_MAX_OCCURRENCES",50000,100000)
    max_choices=_limit_env("SCHEDULER_MAX_CHOICES",300000,1000000)
    stats={"occurrences":0,"teacherChoices":0,"roomChoices":0}
    def result(status, entries, conflicts, unmet):
        payload={"status":status,"entries":entries,"conflicts":conflicts,"unmet":unmet,
                 "elapsedSeconds":round(monotonic()-started,3),"revision":data["revision"],"solverStats":stats}
        if not conflicts:payload["quality"]=quality(data,entries)
        return payload
    initial=validate(data,existing)
    if initial:return result("infeasible",existing,initial,[])
    done=coverage_counts(data,existing)
    def missing(counts,by_req,reason=None):
        return [{"requirementId":r["id"],"count":r["count"]-counts[r["id"]],
                 "reason":reason or ("No eligible candidate time/teacher/room" if not by_req.get(r["id"]) else "Not scheduled within constraints or optimisation time")}
                for r in data["requirements"] if counts[r["id"]]<r["count"]]
    fallback=[]
    def timeout_result(by_req):
        stats["solverStatus"]="timeout"
        if fallback:
            stats["solutionSource"]="deterministic_incumbent"
            entries=existing+fallback
            return result("feasible",entries,[],missing(coverage_counts(data,entries),by_req,"Optimisation time limit reached"))
        return result("timeout",existing,[],missing(done,by_req,"Time limit reached before solver produced a new schedule"))
    def interrupted(by_req):
        if cancel and cancel.is_set():return result("cancelled",existing,[],missing(done,by_req,"Generation cancelled"))
        if monotonic()>=deadline:return timeout_result(by_req)
        return None
    typ=next((t for t in data["sessionTypes"] if t["code"].lower() in REGULAR),None)
    if not typ:return result("error",existing,[],missing(done,{},"Configure a regular session type with code regular"))
    if not typ["blocksResources"] or not typ["countsWorkload"]:
        return result("error",existing,[],missing(done,{},"Regular session type must block resources and count teacher workload"))
    model=cp_model.CpModel();occ=[];by_req=defaultdict(list);choices=defaultdict(list)
    fixed=defaultdict(list); past_work=defaultdict(list)
    for s in existing:
        if blocks(s,ctx.types):
            for k in resources(s):fixed[k].append(s)
        if workload(s,ctx.types):
            for tid in s["teacherIds"]:past_work[tid].append(s)
    require_rooms=data["roomsRequired"] or typ["roomRequired"]
    # Room pooling avoids a huge number of interchangeable choices. Never pool
    # rooms with independent fixed bookings, explicit availability or events.
    by_room_signature=defaultdict(list)
    for room in data["rooms"]:
        if not room["active"]:continue
        rid=room["id"]
        if fixed[("roomIds",rid)] or ctx.room_availability[rid] or ctx.resource_events[("roomIds",rid)]:
            signature=("individual",rid)
        else:signature=("pool",room["branchId"],room["capacity"],tuple(sorted(room.get("equipment",[]))))
        by_room_signature[signature].append(rid)
    room_pools={sorted(rs)[0]:sorted(rs) for rs in by_room_signature.values()}
    stats["roomPools"]=len(room_pools)
    room_representatives=[ctx.rooms[rid] for rid in room_pools]
    def stopped():return bool((cancel and cancel.is_set()) or monotonic()>=deadline)
    # Reuse branch slots and eligibility lists for each requirement.
    slots=defaultdict(list)
    for slot in data["slots"]:slots[slot["branchId"]].append(slot)
    for r in data["requirements"]:
        stop=interrupted(by_req)
        if stop:return stop
        remain=max(0,r["count"]-done[r["id"]])
        if not remain or not r["batchIds"] or r["durationMinutes"]<=0:continue
        teachers=[t for t in data["teachers"] if t["active"] and r["subjectId"] in t["subjectIds"] and
                  set(r["batchIds"]).issubset(t["batchIds"]) and r["branchId"] in t["branchIds"] and
                  (not r.get("eligibleTeacherIds") or t["id"] in r["eligibleTeacherIds"])]
        strength=sum(ctx.batches[b]["strength"] for b in r["batchIds"] if b in ctx.batches)
        rooms=[q for q in room_representatives if q["branchId"]==r["branchId"] and q["capacity"]>=strength]
        if not teachers or (require_rooms and not rooms):continue
        intervals=set()
        for slot in slots[r["branchId"]]:
            for offset in range(7):
                d=ctx.week+timedelta(days=offset)
                if d.isoweekday() in slot["days"]:
                    st=datetime.combine(d,time.fromisoformat(slot["startTime"]),ctx.tz)
                    en=st+timedelta(minutes=r["durationMinutes"])
                    if en<=datetime.combine(d,time.fromisoformat(slot["endTime"]),ctx.tz):
                        intervals.add((st.isoformat(),en.isoformat()))
        for st,en in sorted(intervals):
            stop=interrupted(by_req)
            if stop:return stop
            s={"id":str(uuid5(NAMESPACE_URL,f"chronoplan:{r['id']}:{st}:{en}")),"branchId":r["branchId"],
               "subjectId":r["subjectId"],"batchIds":r["batchIds"],"teacherIds":[],"roomIds":[],
               "typeId":typ["id"],"start":st,"end":en,"title":"Regular lecture","locked":False,
               "status":"scheduled","requirementId":r["id"]}
            if ctx.session_location_rule(s) or any(collision(s,p) for b in s["batchIds"] for p in fixed[("batchIds",b)]):continue
            tids=[t["id"] for t in teachers if not ctx.teacher_rule(t["id"],s) and
                  all(day_of(s,ctx.tz)!=day_of(p,ctx.tz) or teacher_gap(s,p,t,ctx.travel) for p in fixed[("teacherIds",t["id"])])]
            rids=[q["id"] for q in rooms if not ctx.room_rule(q["id"],s) and
                  not any(collision(s,p) for p in fixed[("roomIds",q["id"])])] if require_rooms else []
            if not tids or (require_rooms and not rids):continue
            if stats["occurrences"]+1>max_occurrences or stats["teacherChoices"]+stats["roomChoices"]+len(tids)+len(rids)>max_choices:
                stats["limitReason"]="configured_worker_model_limit"
                return result("error",existing,[],missing(done,by_req,"Worker model limit reached; narrow generation scope"))
            # One selected occurrence links exactly one teacher and, if enabled, one room.
            x=model.new_bool_var(f"occ{len(occ)}")
            ys={tid:model.new_bool_var(f"t{len(occ)}_{i}") for i,tid in enumerate(tids)}
            zs={rid:model.new_bool_var(f"r{len(occ)}_{i}") for i,rid in enumerate(rids)}
            model.add(sum(ys.values())==x)
            if require_rooms:model.add(sum(zs.values())==x)
            for bid in s["batchIds"]:choices[("batchIds",bid)].append((s,x))
            for tid,y in ys.items():choices[("teacherIds",tid)].append((s,y))
            for rid,z in zs.items():choices[("roomIds",rid)].append((s,z))
            occ.append((s,x,ys,zs));by_req[r["id"]].append(x)
            stats["occurrences"]+=1;stats["teacherChoices"]+=len(ys);stats["roomChoices"]+=len(zs)
        if by_req[r["id"]]:model.add(sum(by_req[r["id"]])<=remain)
    stop=interrupted(by_req)
    if stop:return stop
    # Greedy work is bounded to a fraction of remaining time; independently
    # validate before using it as the incumbent/hints. It never bypasses validation.
    greedy_end=monotonic()+max(0,min(5,(deadline-monotonic())*.25))
    proposed,picked=_greedy_incumbent(ctx,occ,existing,done,greedy_end,cancel,room_pools)
    if proposed and not validate(data,existing+proposed):fallback=proposed
    else:picked={}
    stats["incumbentSessions"]=len(fallback)
    for s,x,ys,zs in occ:
        if stopped():return interrupted(by_req)
        chosen=picked.get(s["id"])
        model.add_hint(x,int(chosen is not None))
        for tid,y in ys.items():model.add_hint(y,int(chosen is not None and tid==chosen[0]))
        for rid,z in zs.items():model.add_hint(z,int(chosen is not None and rid==chosen[1]))
    groups=_make_choice_intervals(model,choices,room_pools,stopped)
    if groups is None:return interrupted(by_req)
    soft=[];soft_bound=0
    def term(coefficient,var,bound=1):
        nonlocal soft_bound
        if coefficient:soft.append(coefficient*var);soft_bound+=abs(coefficient)*bound
    # Teacher-specific daily workloads and gap/travel constraints.
    peak=model.new_int_var(0,100,"peak_teacher_utilization_percent")
    peak_daily=model.new_int_var(0,100,"peak_daily_workload_percent")
    for (key,uid),cs in choices.items():
        stop=interrupted(by_req)
        if stop:return stop
        daily=defaultdict(list)
        for s,x in cs:daily[day_of(s,ctx.tz)].append((s,x))
        if key=="teacherIds":
            t=ctx.teachers[uid];past=past_work[uid]
            load=sum(x for s,x in cs)+len(past)
            model.add(load<=t["maxWeeklyLectures"])
            model.add(100*load<=peak*max(1,t["maxWeeklyLectures"]))
            if weights["balance"]:
                # Convex capacity-relative load spreads classes beyond simply
                # minimising the busiest teacher. Keep the extra model bounded.
                load_var=model.new_int_var(0,t["maxWeeklyLectures"],f"week_load_{uid}")
                model.add(load_var==load)
                util=model.new_int_var(0,100,f"week_util_{uid}")
                model.add_division_equality(util,100*load_var,max(1,t["maxWeeklyLectures"]))
                squared=model.new_int_var(0,10000,f"week_util_sq_{uid}")
                model.add_multiplication_equality(squared,[util,util])
                scaled=model.new_int_var(0,100,f"week_fair_{uid}")
                model.add_division_equality(scaled,squared,100)
                term(-max(1,weights["balance"]//4),scaled,100)
            for d,ds in daily.items():
                ps=[s for s in past if day_of(s,ctx.tz)==d]
                model.add(sum(x for s,x in ds)+len(ps)<=t["maxDailyLectures"])
                minutes=sum(duration(s)*x for s,x in ds)+sum(duration(p) for p in ps)
                model.add(minutes<=60*t["maxDailyMinutes"])
                model.add(100*minutes<=peak_daily*max(1,60*t["maxDailyMinutes"]))
                # Group equal branch/time choices: only one can be selected. Add
                # travel inequalities between unique candidate intervals, skipping overlaps
                # (already covered by NoOverlap).
                g=defaultdict(list)
                for s,x in ds:g[(s["branchId"],s["start"],s["end"])].append(x)
                gs=[({"branchId":br,"start":a,"end":b},sum(xs)) for (br,a,b),xs in g.items()]
                for (a,x),(b,y) in combinations(gs,2):
                    if stopped():return interrupted(by_req)
                    if not collision(a,b) and not teacher_gap(a,b,t,ctx.travel):model.add(x+y<=1)
                group_day={(a,b):y for (a,b),y in groups[(key,uid)].items()
                           if datetime.fromtimestamp(a,ctx.tz).date()==d}
                _consecutive(model,group_day,[p for p in ps if blocks(p,ctx.types)],t["maxConsecutive"])
                branch_choices=defaultdict(list)
                for key3,xs in g.items():branch_choices[key3[0]].extend(xs)
                fixed_branches={p["branchId"] for p in fixed[(key,uid)] if day_of(p,ctx.tz)==d}
                branch_presence={}
                for branch,xs in branch_choices.items():
                    if branch in fixed_branches:branch_presence[branch]=1
                    else:
                        present=model.new_bool_var(f"teacher_branch_{uid}_{d}_{branch}")
                        model.add_max_equality(present,xs)
                        branch_presence[branch]=present
                for branch in fixed_branches:branch_presence.setdefault(branch,1)
                # A teacher's first branch incurs no travel. Penalise additional
                # branches weighted by configured distance, not branch attendance.
                if weights["travel"] and len(branch_presence)>1:
                    for b1,b2 in combinations(sorted(branch_presence),2):
                        x,y=branch_presence[b1],branch_presence[b2]
                        if isinstance(x,int) and isinstance(y,int):continue
                        minutes=[ctx.travel[k] for k in ((b1,b2),(b2,b1)) if k in ctx.travel]
                        distance=min(minutes) if minutes else 1440
                        if isinstance(x,int):both=y
                        elif isinstance(y,int):both=x
                        else:
                            both=model.new_bool_var(f"visit_pair_{uid}_{d}_{b1}_{b2}")
                            model.add(both<=x);model.add(both<=y);model.add(both>=x+y-1)
                        # Bounded pairwise proxy (not exact route mileage).
                        term(-weights["travel"]*max(1,min(24,(distance+14)//15)),both)
                for s,x in ds:
                    if ctx.preferred(uid,s) is True:term(2*weights["preferred"],x)
                # Exact span-based teacher idle proxy (scale to minutes).
                if weights["idle"]:
                    base=int(datetime.combine(d,time.min,ctx.tz).timestamp())
                    day_seconds=int(datetime.combine(d+timedelta(days=1),time.min,ctx.tz).timestamp())-base
                    first_candidates=[];last_candidates=[]
                    for (a,b),y in group_day.items():
                        first_candidates.append((a-base)*y+day_seconds*(1-y))
                        last_candidates.append((b-base)*y)
                    for p in ps:
                        if blocks(p,ctx.types):
                            first_candidates.append(seconds(p["start"])-base);last_candidates.append(seconds(p["end"])-base)
                    first=model.new_int_var(0,day_seconds,f"first_{uid}_{d}")
                    last=model.new_int_var(0,day_seconds,f"last_{uid}_{d}")
                    model.add_min_equality(first,first_candidates);model.add_max_equality(last,last_candidates)
                    idle=model.new_int_var(0,day_seconds,f"idle_{uid}_{d}")
                    model.add_max_equality(idle,[0,last-first-sum(duration(s)*x for s,x in ds)-sum(duration(p) for p in ps if blocks(p,ctx.types))])
                    idle_minutes=model.new_int_var(0,day_seconds//60,f"idle_min_{uid}_{d}")
                    model.add_division_equality(idle_minutes,idle,60)
                    # Cap total contribution for lexicographic coverage; minutes
                    # weighted less than full preferred windows.
                    term(-max(1,weights["idle"]//4),idle_minutes,day_seconds//60)
        elif key=="batchIds":
            for d,ds in daily.items():
                prior=sum(day_of(s,ctx.tz)==d for s in fixed[(key,uid)])
                model.add(sum(x for s,x in ds)+prior<=ctx.batches[uid]["maxDailyClasses"])
    term(-weights["balance"],peak,100)
    term(-weights["balance"],peak_daily,100)
    # Reward distribution of each subject across days (not merely more classes).
    by_subject_day=defaultdict(list)
    fixed_days={(bid,s["subjectId"],day_of(s,ctx.tz)) for s in existing if blocks(s,ctx.types) for bid in s["batchIds"]}
    previous=defaultdict(list)
    def stability_key(s):
        t=dt(s["start"]).astimezone(ctx.tz)
        return (s["branchId"],s["subjectId"],frozenset(s["batchIds"]),t.isoweekday(),t.time(),duration(s))
    for s in data.get("previousWeek") or []:
        if s["status"]!="cancelled":previous[stability_key(s)].append(s)
    for s,x,ys,zs in occ:
        if stopped():return interrupted(by_req)
        for p in previous.get(stability_key(s),[]):
            for tid,y in ys.items():
                if tid in p["teacherIds"]:term(weights["stability"],y)
            for rid,z in zs.items():
                if set(room_pools[rid])&set(p["roomIds"]):term(weights["stability"],z)
        for bid in s["batchIds"]:
            k=(bid,s["subjectId"],day_of(s,ctx.tz))
            if k not in fixed_days:by_subject_day[k].append(x)
        for rid,z in zs.items():
            seats=max(1,ctx.rooms[rid]["capacity"])
            people=sum(ctx.batches[b]["strength"] for b in s["batchIds"])
            term(round(10*weights["classroom"]*people/seats),z)
    for k,xs in by_subject_day.items():
        y=model.new_bool_var(f"subject_day_{len(soft)}")
        model.add_max_equality(y,xs);term(weights["distribution"],y)
    priorities={r["id"]:max(1,min(100,r.get("priority",1))) for r in data["requirements"]}
    # Coverage is lexicographic first; no aggregate soft reward can displace
    # one priority unit of coverage.
    model.maximize(sum((soft_bound+1)*priorities[s["requirementId"]]*x for s,x,ys,zs in occ)+sum(soft))
    stop=interrupted(by_req)
    if stop:return stop
    if not occ:return result("optimal",existing,[],missing(done,by_req))
    solver=cp_model.CpSolver();solver.parameters.max_time_in_seconds=max(0.001,deadline-monotonic())
    solver.parameters.num_search_workers=1;solver.parameters.random_seed=0
    if on_solver:on_solver(solver)
    if cancel and cancel.is_set():return result("cancelled",existing,[],missing(done,by_req,"Generation cancelled"))
    # Polling thread ensures cancellation during a no-solution search, not only
    # on the next feasible callback. API also calls StopSearch directly.
    from threading import Thread,Event
    finished=Event()
    def watcher():
        if cancel is not None:
            while not finished.wait(.04):
                if cancel.is_set():solver.stop_search();return
    thread=Thread(target=watcher,daemon=True);thread.start()
    try:st=solver.solve(model)
    finally:finished.set();thread.join(timeout=.2)
    stats.update(solverWallSeconds=round(solver.wall_time,3), branches=solver.num_branches, conflicts=solver.num_conflicts)
    if cancel and cancel.is_set():return result("cancelled",existing,[],missing(done,by_req,"Generation cancelled"))
    status={cp_model.OPTIMAL:"optimal",cp_model.FEASIBLE:"feasible",cp_model.INFEASIBLE:"infeasible",
            cp_model.UNKNOWN:"timeout",cp_model.MODEL_INVALID:"error"}.get(st,"error")
    stats["solverStatus"]=status
    if st==cp_model.UNKNOWN:return timeout_result(by_req)
    selected=[]
    if st in (cp_model.OPTIMAL,cp_model.FEASIBLE):
        stats["solutionSource"]="cp_sat"
        room_used=defaultdict(list)
        for (key,rid),ss in fixed.items():
            if key=="roomIds":room_used[rid].extend(ss)
        for s,x,ys,zs in sorted(occ,key=lambda c:seconds(c[0]["start"])):
            if solver.value(x):
                rid=None
                for pool,z in zs.items():
                    if solver.value(z):
                        rid=next((q for q in room_pools[pool] if not any(collision(s,p) for p in room_used[q])),None)
                        if rid is None:
                            return result("error",existing,[],missing(done,by_req,"Unable to color classroom pool"))
                        room_used[rid].append(s);break
                selected.append({**s,"id":str(uuid4()),"teacherIds":[tid for tid,y in ys.items() if solver.value(y)],
                                 "roomIds":[rid] if rid else []})
    entries=existing+selected;conflicts=validate(data,entries)
    if conflicts:return result("error",existing,conflicts,missing(done,by_req,"Generated solution did not pass validation"))
    final=coverage_counts(data,entries)
    return result(status,entries,[],missing(final,by_req))
