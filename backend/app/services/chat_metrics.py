"""Bounded measurements of this API process; never host-wide CPU or visitor data."""
from __future__ import annotations
import os
import sys
import time
import threading
from datetime import timedelta
from sqlalchemy import func,case
from app.models.chat import ChatMessage,ChatRoom
from app.services.chat_service import utcnow

def current_rss_bytes():
    """Current resident/private working set bytes, not peak RSS."""
    try:
        if sys.platform.startswith("linux"):
            with open("/proc/self/statm",encoding="ascii") as info:
                return int(info.read().split()[1])*os.sysconf("SC_PAGE_SIZE")
        if sys.platform=="win32":
            import ctypes
            from ctypes import wintypes
            size=ctypes.c_size_t
            class ProcessMemoryCounters(ctypes.Structure):
                _fields_=[("cb",wintypes.DWORD),("page_fault_count",wintypes.DWORD),
                          ("peak_working_set",size),("working_set",size),
                          ("quota_peak_paged_pool",size),("quota_paged_pool",size),
                          ("quota_peak_nonpaged_pool",size),("quota_nonpaged_pool",size),
                          ("pagefile_usage",size),("peak_pagefile_usage",size)]
            kernel=ctypes.WinDLL("kernel32",use_last_error=True)
            kernel.GetCurrentProcess.restype=wintypes.HANDLE
            psapi=ctypes.WinDLL("psapi",use_last_error=True)
            psapi.GetProcessMemoryInfo.argtypes=[wintypes.HANDLE,ctypes.POINTER(ProcessMemoryCounters),wintypes.DWORD]
            psapi.GetProcessMemoryInfo.restype=wintypes.BOOL
            stats=ProcessMemoryCounters();stats.cb=ctypes.sizeof(stats)
            if psapi.GetProcessMemoryInfo(kernel.GetCurrentProcess(),ctypes.byref(stats),stats.cb):
                return int(stats.working_set)
    except (OSError,ValueError,IndexError,AttributeError,OverflowError):
        pass
    return None

class ProcessSampler:
    def __init__(self):
        self._lock=threading.Lock()
        self._last_wall=None
        self._last_cpu=None
        self._percent=None
        self._interval=None

    def sample(self):
        with self._lock:
            now,cpu=time.monotonic(),time.process_time()
            if self._last_wall is None:
                self._last_wall=now;self._last_cpu=cpu
            elif now-self._last_wall>=1:
                interval=now-self._last_wall
                self._percent=round(max(0,(cpu-self._last_cpu)/interval*100),2)
                self._interval=round(interval,2)
                self._last_wall=now;self._last_cpu=cpu
            return {"cpu_percent_one_core":self._percent,"cpu_sample_seconds":self._interval,
                    "rss_bytes":current_rss_bytes()}

_sampler=ProcessSampler()

def connection_summary(hub):
    # Snapshot references atomically; no connection data is serialized.
    peers=tuple(hub.peers.values())
    identities=set();seats=set();rooms=set()
    for peer in peers:
        ident=peer.identity["id"];room=peer.room_id
        identities.add(ident);seats.add((room,ident));rooms.add(room)
    return {"websockets":len(peers),"unique_identities":len(identities),"room_seats":len(seats),"occupied_rooms":len(rooms)}

def database_summary(db):
    started=time.perf_counter()
    room,active=db.query(func.count(ChatRoom.id),func.coalesce(func.sum(case((ChatRoom.is_active.is_(True),1),else_=0)),0)).one()
    total,retracted,last24=db.query(func.count(ChatMessage.id),
        func.coalesce(func.sum(case((ChatMessage.retracted_at.is_not(None),1),else_=0)),0),
        func.coalesce(func.sum(case((ChatMessage.created_at>=utcnow()-timedelta(hours=24),1),else_=0)),0)).one()
    return {"rooms":int(room),"active_rooms":int(active),"messages_total":int(total),"messages_retracted":int(retracted),
            "messages_24h":int(last24),"query_ms":round(max(0,time.perf_counter()-started)*1000,2)}

def snapshot(db,hub):
    return {"scope":"api_process","sampled_at":utcnow().isoformat()+"Z","connections":connection_summary(hub),
            "process":_sampler.sample(),"database":database_summary(db)}
