"""Explicit scheduling preview modes; no database writes or automatic deletions."""
from collections import Counter
from copy import deepcopy
from time import monotonic
from .solver import generate,validate,REGULAR,_limit_env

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
                if sig not in seen:seen.add(sig);candidates.append(r)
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
                e['status']=='scheduled' and e['typeId'] in reg and e.get('requirementId') in req]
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
