"""Explicit scheduling preview modes; no database writes or automatic deletions."""
from collections import Counter
from copy import deepcopy
from time import monotonic
from itertools import combinations
from uuid import uuid4
from .solver import generate,validate,quality,coverage_counts,Context,collision,REGULAR,_limit_env

def signature(entries):
    # Ignore generated IDs so structurally identical alternatives are not repeated.
    return tuple(sorted((e['branchId'],e['subjectId'] or '',e['typeId'],e['start'],e['end'],
                         tuple(sorted(e['batchIds'])),tuple(sorted(e['teacherIds'])),
                         tuple(sorted(e['roomIds'])),e['status']) for e in entries))

def preview(data,cancel=None,on_solver=None):
    """Fill, generate distinct alternative previews, or explicit repair proposal."""
    mode=data.get('mode','fill')
    if mode=='fill':return generate(data,cancel,on_solver)
    started=monotonic()
    deadline=started+min(float(data['timeLimitSeconds']),_limit_env('SCHEDULER_MAX_TIME_SECONDS',120,120))
    if mode=='alternatives':
        count=min(3,max(1,int(data.get('alternativeCount',3))))
        profiles=[{}, {'balance':55,'distribution':35,'idle':4,'travel':8,'classroom':5,'preferred':6,'stability':2},
                  {'balance':3,'distribution':1,'idle':65,'travel':45,'classroom':20,'preferred':30,'stability':20}]
        candidates=[];seen=set();first=None;attempts=0
        for i in range(count):
            if cancel is not None and cancel.is_set():break
            remaining=deadline-monotonic()
            if remaining<=0:break
            scope={**data,'mode':'fill','timeLimitSeconds':max(.001,remaining/(count-i)),
                   'objectiveWeights':{**(data.get('objectiveWeights') or {}),**profiles[i]}}
            r=generate(scope,cancel,on_solver);attempts+=1
            if first is None:first=r
            if r['status']=='cancelled':return r
            if r['status'] in ('optimal','feasible') and not r['conflicts'] and not validate(data,r['entries']):
                sig=signature(r['entries'])
                if sig not in seen:
                    seen.add(sig)
                    # Compare every option under the same baseline weights;
                    # profile-specific objective scores would be incomparable.
                    r['quality']=quality(data,r['entries'])
                    r['alternativeProfile']=['Balanced','Workload balance','Compact travel'][i]
                    candidates.append(r)
        if cancel is not None and cancel.is_set():
            return {'status':'cancelled','entries':data['existing'],'conflicts':[],
                'unmet':[],'revision':data['revision'],'elapsedSeconds':round(monotonic()-started,3)}
        if not candidates:
            if first is not None:return first
            return {'status':'timeout','entries':data['existing'],'conflicts':[],
                'unmet':[],'revision':data['revision'],'elapsedSeconds':round(monotonic()-started,3)}
        # The main result is the best fulfilled lecture coverage; quality breaks ties.
        candidates.sort(key=lambda r:(-sum(x['count'] for x in r['unmet']),float(r.get('quality',{}).get('score',0))),reverse=True)
        best=deepcopy(candidates[0]);best['alternatives']=candidates
        best['elapsedSeconds']=round(monotonic()-started,3)
        best.setdefault('solverStats',{}).update(alternativeAttempts=attempts,distinctAlternatives=len(candidates))
        return best
    if mode=='repair':
        if data.get('repairTargetIds') is not None:
            return targeted_repair(data,deadline,cancel,started)
        existing=list(data['existing']);conflicts=validate(data,existing);original_conflicts=conflicts
        removed=[];req={r['id']:r for r in data['requirements']}
        reg={t['id'] for t in data['sessionTypes'] if t['code'].lower() in REGULAR}
        while conflicts and monotonic()<deadline and len(removed)<100:
            if cancel is not None and cancel.is_set():break
            frequency=Counter(i for c in conflicts for i in c.get('sessionIds',[]))
            # Only unlocked, uncompleted regular lectures tied to a current
            # requirement can be proposed for removal. Never remove exams,
            # confirmed classes, locks, or unlinked manual sessions.
            eligible=[e for e in existing if frequency[e['id']] and not e['locked'] and
                e['status']=='scheduled' and not e.get('actualStatus') and e['typeId'] in reg and e.get('requirementId') in req]
            if not eligible:break
            victim=min(eligible,key=lambda e:(req[e['requirementId']].get('priority',1),-frequency[e['id']],e['id']))
            removed.append(victim['id']);existing=[e for e in existing if e['id']!=victim['id']]
            conflicts=validate(data,existing)
        if cancel is not None and cancel.is_set():
            return {'status':'cancelled','entries':data['existing'],'conflicts':[],'unmet':[],
                    'revision':data['revision'],'elapsedSeconds':round(monotonic()-started,3)}
        if conflicts:
            return {'status':'infeasible','entries':data['existing'],'conflicts':original_conflicts,'unmet':[],
                'revision':data['revision'],'elapsedSeconds':round(monotonic()-started,3),
                'requiresManualReview':True,'repairRemovedIds':[]}
        scope={**data,'mode':'fill','existing':existing,'timeLimitSeconds':max(.001,deadline-monotonic())}
        r=generate(scope,cancel,on_solver)
        if r['status']=='cancelled':return {**r,'entries':data['existing']}
        r.update(requiresManualReview=bool(removed),repairRemovedIds=removed,
                 elapsedSeconds=round(monotonic()-started,3))
        return r
    raise ValueError('Unknown generation mode')

def targeted_repair(data,deadline,cancel,started):
    """Bounded deterministic exact-slot substitution proposal for approved leave.

    Protect all unrelated, locked, examination and teacher-confirmed sessions.
    Try the complete affected group, never silently drop a class. Every candidate
    and final solution is independently validated; a failed search leaves the
    original timetable unchanged. CP-SAT remains the full-week optimiser.
    """
    ctx=Context(data);original=list(data['existing']);targets=set(data['repairTargetIds'])
    regular={t['id'] for t in data['sessionTypes'] if t['code'].lower() in REGULAR}
    conflicts=validate(data,original)
    def result(status,entries,removed=None,replacements=None):
        done=coverage_counts(data,entries)
        unmet=[{'requirementId':r['id'],'count':r['count']-done[r['id']],
                'reason':'Current weekly lecture requirement is not fully allocated'}
               for r in data['requirements'] if done[r['id']]<r['count']]
        return {'status':status,'entries':entries,'conflicts':validate(data,entries),'unmet':unmet,
                'revision':data['revision'],'elapsedSeconds':round(monotonic()-started,3),
                'quality':quality(data,entries),'requiresManualReview':True,'repairRemovedIds':removed or [],
                'repairReplacements':replacements or {},
                'solverStats':{'solutionSource':'validated_exact_slot_substitutions','candidateChecks':checks}}
    checks=0
    selected=[e for e in original if e['id'] in targets]
    if not targets or len(selected)!=len(targets) or len(selected)>50:return result('infeasible',original)
    if any(e['locked'] or e['status']!='scheduled' or e.get('actualStatus') or e['typeId'] not in regular for e in selected):
        return result('infeasible',original)
    base=[e for e in original if e['id'] not in targets]
    if validate(data,base):return result('infeasible',original)
    prepared=[]
    for e in selected:
        bad=[tid for tid in e['teacherIds'] if any(a['teacherId']==tid and a['state']=='approved_leave'
             and (not a.get('branchId') or a['branchId']==e['branchId']) and
             collision(a,e) for a in data['availability'])]
        if not bad:
            # Leave repairs should never alter a teacher unaffected by availability.
            return result('infeasible',original)
        unaffected=[t for t in e['teacherIds'] if t not in bad]
        choices=[]
        for t in sorted(data['teachers'],key=lambda t:t['id']):
            if t['id'] in e['teacherIds'] or not t.get('substituteEligible') or ctx.teacher_rule(t['id'],e):continue
            choices.append(t['id'])
        if len(choices)<len(bad) or len(bad)>3:return result('infeasible',original)
        prepared.append((e,unaffected,choices,len(bad)))
    # Most constrained classes first; preserve original timings and resource scope.
    prepared.sort(key=lambda p:(len(p[2]),p[0]['start'],p[0]['id']))
    def stopped():
        return monotonic()>=deadline or (cancel is not None and cancel.is_set()) or checks>=1000
    def search(i,entries,mapping):
        nonlocal checks
        if stopped():return None
        if i==len(prepared):return entries,mapping
        old,unaffected,choices,n=prepared[i]
        # Rank by existing workload and incremental inter-branch commuting.
        def rank(tid):
            ss=[s for s in entries if tid in s['teacherIds'] and s['status']!='cancelled']
            util=len(ss)/max(1,ctx.teachers[tid]['maxWeeklyLectures'])
            visited={s['branchId'] for s in ss if s['start'][:10]==old['start'][:10]}
            travel=min([ctx.travel.get((b,old['branchId']),1440) for b in visited],default=0)
            return (util,0 if old['branchId'] in visited else travel,tid)
        ordered=sorted(choices,key=rank)
        for ts in combinations(ordered,n):
            if stopped():break
            new={**old,'id':str(uuid4()),'teacherIds':unaffected+list(ts),'actualStatus':None}
            checks+=1
            attempt=entries+[new]
            if validate(data,attempt):continue
            found=search(i+1,attempt,{**mapping,old['id']:new['id']})
            if found:return found
        return None
    solved=search(0,base,{})
    if cancel is not None and cancel.is_set():return result('cancelled',original)
    if solved:
        entries,mapping=solved
        return result('feasible',entries,sorted(targets),mapping)
    return result('timeout' if stopped() else 'infeasible',original)
