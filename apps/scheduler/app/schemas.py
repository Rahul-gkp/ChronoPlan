"""Typed, bounded scheduler HTTP input. Master records may contain forward-compatible fields."""
from datetime import date,time
from typing import Annotated,Literal
from zoneinfo import ZoneInfo
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from .solver import dt

Id=Annotated[str,Field(min_length=1,max_length=160)]
Weekday=Annotated[int,Field(ge=1,le=7)]
Nonnegative=Annotated[int,Field(ge=0,le=100000)]
TimeState=Literal['available','unavailable','preferred','reserved','approved_leave','temporarily_unavailable','weekly_off']

class Model(BaseModel):
    model_config=ConfigDict(extra='ignore')
class Named(Model):
    id:Id
    name:str=Field(max_length=300)
    code:str=Field(max_length=100)
    active:bool
class Branch(Named):
    open:str
    close:str
    @model_validator(mode='after')
    def hours(self):
        if time.fromisoformat(self.open)>=time.fromisoformat(self.close):raise ValueError('Invalid branch opening hours')
        return self
class Teacher(Named):
    subjectIds:list[Id]=Field(max_length=300)
    batchIds:list[Id]=Field(max_length=1000)
    branchIds:list[Id]=Field(max_length=100)
    weeklyOffs:list[Weekday]=Field(max_length=7)
    maxDailyLectures:int=Field(ge=0,le=1440)
    maxWeeklyLectures:int=Field(ge=0,le=10080)
    maxDailyMinutes:int=Field(ge=0,le=1440)
    maxConsecutive:int=Field(ge=0,le=1440)
    minBreakMinutes:int=Field(ge=0,le=1440)
    substituteEligible:bool
    aliases:list[str]=Field(default_factory=list,max_length=100)
class Batch(Named):
    branchId:Id
    courseId:Id|None=None
    strength:Nonnegative
    subjectIds:list[Id]=Field(max_length=300)
    operatingDays:list[Weekday]=Field(max_length=7)
    maxDailyClasses:int=Field(ge=0,le=1440)
class Room(Named):
    branchId:Id
    capacity:Nonnegative
    equipment:list[str]=Field(default_factory=list,max_length=100)
class Slot(Model):
    id:Id
    branchId:Id
    label:str=Field(max_length=300)
    startTime:str
    endTime:str
    days:list[Weekday]=Field(max_length=7)
    @model_validator(mode='after')
    def times(self):
        if time.fromisoformat(self.startTime)>=time.fromisoformat(self.endTime):raise ValueError('Invalid time slot')
        return self
class Interval(Model):
    start:str
    end:str
    @model_validator(mode='after')
    def interval(self):
        if dt(self.start)>=dt(self.end):raise ValueError('Invalid interval')
        return self
class Availability(Interval):
    id:Id
    teacherId:Id
    branchId:Id|None=None
    state:TimeState
class RecurringAvailability(Model):
    id:Id
    teacherId:Id
    branchId:Id|None=None
    state:TimeState
    days:list[Weekday]=Field(min_length=1,max_length=7)
    startTime:str
    endTime:str
    @model_validator(mode='after')
    def times(self):
        if time.fromisoformat(self.startTime)>=time.fromisoformat(self.endTime):raise ValueError('Invalid recurring interval')
        return self
class RoomAvailability(Interval):
    id:Id
    roomId:Id
    state:TimeState
class Requirement(Model):
    id:Id
    batchIds:list[Id]=Field(min_length=1,max_length=50)
    subjectId:Id
    branchId:Id
    count:int=Field(ge=0,le=1000)
    durationMinutes:int=Field(ge=1,le=1440)
    eligibleTeacherIds:list[Id]|None=Field(default=None,max_length=2000)
    priority:int=Field(default=1,ge=0,le=100)
    @field_validator('batchIds')
    @classmethod
    def unique_batches(cls,v):
        if len(v)!=len(set(v)):raise ValueError('Duplicate batches')
        return v
class SessionType(Model):
    id:Id
    name:str=Field(max_length=300)
    code:str=Field(max_length=100)
    color:str=Field(max_length=100)
    teacherRequired:bool
    roomRequired:bool
    batchRequired:bool
    blocksResources:bool
    countsWorkload:bool
    studentVisible:bool
class Session(Interval):
    id:Id
    branchId:Id
    subjectId:Id|None=None
    batchIds:list[Id]=Field(max_length=100)
    teacherIds:list[Id]=Field(max_length=100)
    roomIds:list[Id]=Field(max_length=100)
    typeId:Id
    title:str=Field(max_length=300)
    locked:bool
    status:Literal['scheduled','confirmed_completed','cancelled']
    requirementId:Id|None=None
    actualStatus:str|None=Field(default=None,max_length=100)
class BlockedEvent(Interval):
    id:Id
    title:str=Field(max_length=300)
    branchId:Id|None=None
    teacherIds:list[Id]=Field(default_factory=list,max_length=2000)
    batchIds:list[Id]=Field(default_factory=list,max_length=2000)
    roomIds:list[Id]=Field(default_factory=list,max_length=2000)
    blocksScheduling:bool=True
class Travel(Model):
    fromBranchId:Id
    toBranchId:Id
    minutes:int=Field(ge=0,le=1440)
class Request(Model):
    model_config=ConfigDict(extra='forbid')
    draftId:Id|None=None
    mode:Literal['fill','alternatives','repair']='fill'
    alternativeCount:int=Field(default=3,ge=1,le=3)
    repairTargetIds:list[Id]|None=Field(default=None,max_length=100)
    weekStart:str
    timezone:str='Asia/Kolkata'
    branches:list[Branch]=Field(max_length=100)
    teachers:list[Teacher]=Field(max_length=2000)
    batches:list[Batch]=Field(max_length=2000)
    rooms:list[Room]=Field(max_length=2000)
    slots:list[Slot]=Field(max_length=3000)
    subjects:list[Named]=Field(max_length=1000)
    sessionTypes:list[SessionType]=Field(max_length=200)
    availability:list[Availability]=Field(max_length=50000)
    requirements:list[Requirement]=Field(max_length=10000)
    existing:list[Session]=Field(max_length=30000)
    travel:list[Travel]=Field(max_length=10000)
    roomsRequired:bool=False
    timeLimitSeconds:float=Field(default=15,gt=0,le=120)
    revision:int=Field(ge=0)
    recurringAvailability:list[RecurringAvailability]=Field(default_factory=list,max_length=50000)
    roomAvailability:list[RoomAvailability]=Field(default_factory=list,max_length=50000)
    previousWeek:list[Session]=Field(default_factory=list,max_length=30000)
    blockedEvents:list[BlockedEvent]=Field(default_factory=list,max_length=10000)
    objectiveWeights:dict[Literal['coverage','balance','distribution','idle','travel','classroom','preferred','stability'],Annotated[int,Field(ge=0,le=100)]]|None=None
    @field_validator('weekStart')
    @classmethod
    def week(cls,v):
        date.fromisoformat(v)
        return v
    @field_validator('timezone')
    @classmethod
    def zone(cls,v):
        try:ZoneInfo(v)
        except Exception:raise ValueError('Unknown timezone')
        return v
    @model_validator(mode='after')
    def unique_master_ids(self):
        for name in ('branches','teachers','batches','rooms','slots','subjects','sessionTypes','availability','requirements','recurringAvailability','roomAvailability','blockedEvents'):
            ids=[r.id for r in getattr(self,name)]
            if len(ids)!=len(set(ids)):raise ValueError(f'Duplicate IDs in {name}')
        travel=[(r.fromBranchId,r.toBranchId) for r in self.travel]
        if len(travel)!=len(set(travel)):raise ValueError('Duplicate travel matrix relationship')
        return self
