"""Owned Windows process-tree containment; no process-name or port based kills."""
import ctypes
from ctypes import wintypes
import time

class _BasicLimits(ctypes.Structure):
    _fields_=[('user',ctypes.c_longlong),('job',ctypes.c_longlong),('flags',wintypes.DWORD),('min',ctypes.c_size_t),('max',ctypes.c_size_t),('processes',wintypes.DWORD),('affinity',ctypes.c_size_t),('priority',wintypes.DWORD),('scheduling',wintypes.DWORD)]
class _IO(ctypes.Structure):
    _fields_=[(name,ctypes.c_ulonglong) for name in ['readops','writeops','otherops','readbytes','writebytes','otherbytes']]
class _ExtendedLimits(ctypes.Structure):
    _fields_=[('basic',_BasicLimits),('io',_IO),('process_memory',ctypes.c_size_t),('job_memory',ctypes.c_size_t),('peak_process',ctypes.c_size_t),('peak_job',ctypes.c_size_t)]
class _Accounting(ctypes.Structure):
    _fields_=[('user',ctypes.c_longlong),('kernel',ctypes.c_longlong),('period_user',ctypes.c_longlong),('period_kernel',ctypes.c_longlong),('faults',wintypes.DWORD),('total',wintypes.DWORD),('active',wintypes.DWORD),('terminated',wintypes.DWORD)]

class OwnedWindowsJob:
    def __init__(self):
        self.api=ctypes.WinDLL('kernel32',use_last_error=True)
        self.api.CreateJobObjectW.argtypes=[ctypes.c_void_p,wintypes.LPCWSTR];self.api.CreateJobObjectW.restype=wintypes.HANDLE
        for name,args in [
            ('SetInformationJobObject',[wintypes.HANDLE,ctypes.c_int,ctypes.c_void_p,wintypes.DWORD]),
            ('AssignProcessToJobObject',[wintypes.HANDLE,wintypes.HANDLE]),
            ('TerminateJobObject',[wintypes.HANDLE,wintypes.UINT]),
            ('QueryInformationJobObject',[wintypes.HANDLE,ctypes.c_int,ctypes.c_void_p,wintypes.DWORD,ctypes.c_void_p]),
            ('CloseHandle',[wintypes.HANDLE]),
        ]:
            method=getattr(self.api,name);method.argtypes=args;method.restype=wintypes.BOOL
        self.handle=self.api.CreateJobObjectW(None,None)
        if not self.handle:raise RuntimeError('OWNED_JOB_CREATE_REFUSED')
        limits=_ExtendedLimits();limits.basic.flags=0x2000 # KILL_ON_JOB_CLOSE
        if not self.api.SetInformationJobObject(self.handle,9,ctypes.byref(limits),ctypes.sizeof(limits)):
            self.api.CloseHandle(self.handle);self.handle=None
            raise RuntimeError('OWNED_JOB_LIMIT_REFUSED')
    def assign(self,process):
        if not self.api.AssignProcessToJobObject(self.handle,wintypes.HANDLE(int(process._handle))):
            raise RuntimeError('OWNED_JOB_ASSIGN_REFUSED')
    def stop(self):
        if not self.handle:return True
        ok=False
        try:
            if not self.api.TerminateJobObject(self.handle,1):return False
            deadline=time.monotonic()+5
            while time.monotonic()<deadline:
                accounting=_Accounting()
                if not self.api.QueryInformationJobObject(self.handle,1,ctypes.byref(accounting),ctypes.sizeof(accounting),None):return False
                if accounting.active==0:ok=True;break
                time.sleep(.05)
            return ok
        finally:
            self.api.CloseHandle(self.handle);self.handle=None
