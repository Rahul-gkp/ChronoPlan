from copy import deepcopy
from threading import Event
from time import monotonic,sleep
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from app import main
from app.modes import preview,signature
from app.solver import generate,validate
from test_solver import fixture

def test_alternatives_are_distinct_and_valid():
    d=fixture();d.update(mode='alternatives',alternativeCount=3,timeLimitSeconds=6)
    r=preview(d)
    assert r['status'] in ('optimal','feasible')
    options=r['alternatives'];assert 1<=len(options)<=3
    assert len({signature(x['entries']) for x in options})==len(options)
    for opt in options:
        assert opt['revision']==d['revision'] and not validate(d,opt['entries'])

def test_repair_unlocked_requirement_only_manual_review():
    d=fixture();r=generate(d);s=r['entries'][0]
    d['existing']=[s]
    d['availability']=[{'id':'leave','teacherId':s['teacherIds'][0],'state':'approved_leave','start':s['start'],'end':s['end']}]
    assert validate(d,d['existing'])
    d['mode']='repair';r=preview(d)
    assert r['requiresManualReview'] and r['repairRemovedIds']==[s['id']]
    assert r['status'] in ('optimal','feasible') and not validate(d,r['entries'])
    assert all(e['id']!=s['id'] for e in r['entries'])

def test_repair_never_removes_locked_or_manual():
    d=fixture();s=generate(d)['entries'][0];s['locked']=True;d['existing']=[s]
    d['availability']=[{'id':'leave','teacherId':s['teacherIds'][0],'state':'approved_leave','start':s['start'],'end':s['end']}]
    d['mode']='repair';r=preview(d)
    assert r['status']=='infeasible' and r['entries']==[s] and r['repairRemovedIds']==[]
    s['locked']=False;s.pop('requirementId');r=preview(d)
    assert r['status']=='infeasible' and r['entries']==[s]

def test_explicit_model_limit(monkeypatch):
    monkeypatch.setenv('SCHEDULER_MAX_OCCURRENCES','1')
    r=generate(fixture())
    assert r['status']=='error' and r['solverStats']['limitReason']=='configured_worker_model_limit'
    assert r['unmet'] and not r['entries']

def auth(org,job=None,lease=None):
    token='test-only-secret-chronoplan-durable-1234567'
    h={'Authorization':'Bearer '+token,'X-Organization-Id':org}
    if job:h['X-Scheduler-Job-Id']=job
    if lease:h['X-Scheduler-Lease']=lease
    return h

def config(monkeypatch,mode='durable'):
    monkeypatch.setenv('SCHEDULER_INTERNAL_TOKEN','test-only-secret-chronoplan-durable-1234567')
    monkeypatch.setenv('SCHEDULER_MODE',mode)
    monkeypatch.setenv('SCHEDULER_CALLBACK_URL','https://abcdefghijklmnopqrst.supabase.co/functions/v1/scheduler-proxy')
    monkeypatch.setenv('SCHEDULER_CALLBACK_API_KEY','sb_publishable_fictional_test_only_key')

def test_durable_worker_callback_and_idempotent_lease(monkeypatch):
    config(monkeypatch);updates=[]
    def fake(job,phase,progress,result=None,error=None):
        updates.append((job['org'],job['id'],job['lease'],phase,progress,result));return True
    monkeypatch.setattr(main,'callback',fake)
    org,job,lease,draft=(str(uuid4()) for _ in range(4))
    d=fixture();d['draftId']=draft
    with TestClient(main.app) as c:
        h=auth(org,job,lease)
        first=c.post('/v1/jobs',json=d,headers=h);assert first.status_code==202
        again=c.post('/v1/jobs',json=d,headers=h);assert again.status_code==202 and again.json()['id']==job
        assert c.get('/v1/jobs/'+job,headers=auth(str(uuid4()),job,lease)).status_code==404
        assert c.delete('/v1/jobs/'+job,headers=auth(org,job,str(uuid4()))).status_code==404
        deadline=monotonic()+15
        while monotonic()<deadline and not any(x[3] in ('optimal','feasible') for x in updates):sleep(.05)
        terminal=[x for x in updates if x[3] in ('optimal','feasible')]
        assert len(terminal)==1
        assert terminal[0][:3]==(org,job,lease)
        r=terminal[0][-1];assert r['revision']==d['revision'] and not validate(d,r['entries'])
        assert c.get('/health').json()['durableConfigured'] is True
        # Authoritative result is delivered to database callback, not retained
        # in an instance-local public response.
        assert 'result' not in c.get('/v1/jobs/'+job,headers=h).json()

def test_durable_mode_fails_closed_without_storage_or_lease(monkeypatch):
    config(monkeypatch);d=fixture();d['draftId']=str(uuid4());org=str(uuid4())
    with TestClient(main.app) as c:
        assert c.post('/v1/jobs',json=d,headers=auth(org)).status_code==400
        monkeypatch.setenv('SCHEDULER_CALLBACK_API_KEY','sb_secret_never_allowed')
        assert main.callback_config() is None
        assert c.post('/v1/jobs',json=d,headers=auth(org,str(uuid4()),str(uuid4()))).status_code==503
        monkeypatch.delenv('SCHEDULER_MODE')
        assert c.post('/v1/jobs',json=d,headers=auth(org)).status_code==503

def test_worker_ingress_rejects_large_payload(monkeypatch):
    config(monkeypatch,'memory')
    monkeypatch.setenv('SCHEDULER_MAX_PAYLOAD_BYTES','100')
    with TestClient(main.app) as c:
        assert c.post('/v1/jobs',json=fixture()).status_code==401
        assert c.post('/v1/jobs',json=fixture(),headers=auth(str(uuid4()))).status_code==413

def test_leave_repair_exact_slot_unlinked_and_protected_scope():
    d=fixture();original=generate(d)['entries']
    target=original[0];target.pop('requirementId',None)
    d['teachers'].append({**deepcopy(d['teachers'][0]),'id':'sub','code':'SUB'})
    d['existing']=original;d['mode']='repair';d['repairTargetIds']=[target['id']]
    d['availability']=[{'id':'leave','teacherId':'t','state':'approved_leave','start':target['start'],'end':target['end']}]
    r=preview(d);assert r['status']=='feasible' and not validate(d,r['entries'])
    assert r['requiresManualReview'] and r['repairRemovedIds']==[target['id']]
    assert all(x in r['entries'] for x in original[1:])
    replacement=next(x for x in r['entries'] if x['id']==r['repairReplacements'][target['id']])
    assert replacement['teacherIds']==['sub'] and replacement['start']==target['start'] and replacement['end']==target['end']
    assert replacement['batchIds']==target['batchIds'] and replacement['roomIds']==target['roomIds']

def test_leave_repair_never_drops_or_replaces_locked_completed_or_uncovered():
    d=fixture();target=generate(d)['entries'][0]
    d['existing']=[target];d['mode']='repair';d['repairTargetIds']=[target['id']]
    d['availability']=[{'id':'leave','teacherId':'t','state':'approved_leave','start':target['start'],'end':target['end']}]
    r=preview(d);assert r['status']=='infeasible' and r['entries']==[target] and not r['repairRemovedIds']
    d['teachers'].append({**deepcopy(d['teachers'][0]),'id':'sub'});target['locked']=True
    r=preview(d);assert r['status']=='infeasible' and r['entries']==[target]
    target['locked']=False;target['actualStatus']='confirmed_completed'
    r=preview(d);assert r['status']=='infeasible' and r['entries']==[target]

def test_alternative_quality_comparable_under_one_profile():
    d=fixture();d['teachers'].append({**deepcopy(d['teachers'][0]),'id':'t2'})
    d.update(mode='alternatives',alternativeCount=3,timeLimitSeconds=5)
    r=preview(d);assert r['status'] in ('optimal','feasible')
    from app.solver import quality
    for option in r['alternatives']:
        assert option['quality']==quality(d,option['entries'])
        assert option['alternativeProfile']

def test_balance_optimisation_spreads_equal_capacity_teachers():
    d=fixture()
    d['teachers'].append({**deepcopy(d['teachers'][0]),'id':'t2','code':'T2'})
    d['timeLimitSeconds']=6
    r=generate(d)
    assert r['status'] in ('optimal','feasible')
    assert not r['conflicts'] and not r['unmet']
    assert len({teacher for e in r['entries'] for teacher in e['teacherIds']})==2
