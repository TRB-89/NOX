"""
NØX - System Telemetry Service
Collects real OS-level host measurements (CPU, RAM, Disk, Uptime, GPU, Runtime)
using Python standard library APIs with graceful fallback when sensors are unavailable.
Never fabricates or substitutes mock telemetry values.
"""

import os
import sys
import time
import shutil
import socket
import platform
import datetime
from pathlib import Path
from typing import Dict, Any, Optional, Tuple

_PROCESS_START_MONOTONIC = time.monotonic()
_PREV_CPU_TIMES: Optional[Tuple[int, int]] = None


def _read_windows_cpu_times() -> Optional[Tuple[int, int]]:
    """Returns (idle_ticks, total_ticks) via Windows GetSystemTimes."""
    import ctypes
    from ctypes import wintypes

    class FILETIME(ctypes.Structure):
        _fields_ = [
            ("dwLowDateTime", wintypes.DWORD),
            ("dwHighDateTime", wintypes.DWORD),
        ]

    idle_time = FILETIME()
    kernel_time = FILETIME()
    user_time = FILETIME()

    if not ctypes.windll.kernel32.GetSystemTimes(
        ctypes.byref(idle_time),
        ctypes.byref(kernel_time),
        ctypes.byref(user_time),
    ):
        return None

    def _to_int(ft: FILETIME) -> int:
        return (ft.dwHighDateTime << 32) | ft.dwLowDateTime

    idle = _to_int(idle_time)
    total = _to_int(kernel_time) + _to_int(user_time)
    return idle, total


def _read_linux_cpu_times() -> Optional[Tuple[int, int]]:
    """Returns (idle_ticks, total_ticks) from /proc/stat."""
    with open("/proc/stat", "r", encoding="utf-8") as f:
        first_line = f.readline().strip()
    if not first_line.startswith("cpu "):
        return None
    parts = [int(x) for x in first_line.split()[1:]]
    idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
    total = sum(parts)
    return idle, total


def get_cpu_percent() -> Optional[float]:
    """Measures host CPU utilization percentage over the interval since the previous sample."""
    global _PREV_CPU_TIMES
    try:
        reader = (
            _read_windows_cpu_times
            if sys.platform == "win32"
            else _read_linux_cpu_times
            if sys.platform.startswith("linux")
            else None
        )
        if reader is None:
            return None

        current = reader()
        if current is None:
            return None

        if _PREV_CPU_TIMES is None:
            _PREV_CPU_TIMES = current
            time.sleep(0.05)
            current = reader()
            if current is None:
                return None

        prev_idle, prev_total = _PREV_CPU_TIMES
        cur_idle, cur_total = current
        _PREV_CPU_TIMES = current

        delta_total = cur_total - prev_total
        delta_idle = cur_idle - prev_idle
        if delta_total <= 0:
            return None

        busy = max(0, delta_total - delta_idle)
        return round((busy / delta_total) * 100.0, 1)
    except Exception:
        return None


def get_memory_stats() -> Dict[str, Optional[float]]:
    """Measures host RAM utilization using OS-native APIs."""
    try:
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            class MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", wintypes.DWORD),
                    ("dwMemoryLoad", wintypes.DWORD),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            stat = MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                total_mb = stat.ullTotalPhys / (1024 * 1024)
                used_mb = (stat.ullTotalPhys - stat.ullAvailPhys) / (1024 * 1024)
                pct = (used_mb / total_mb) * 100.0 if total_mb > 0 else None
                return {
                    "ram_total_mb": round(total_mb, 1),
                    "ram_used_mb": round(used_mb, 1),
                    "ram_percent": round(pct, 1) if pct is not None else None,
                }
        elif sys.platform.startswith("linux"):
            meminfo: Dict[str, int] = {}
            with open("/proc/meminfo", "r", encoding="utf-8") as f:
                for line in f:
                    if ":" in line:
                        k, v = line.split(":", 1)
                        val = v.strip().split()[0]
                        if val.isdigit():
                            meminfo[k] = int(val)
            total_kb = meminfo.get("MemTotal")
            avail_kb = meminfo.get("MemAvailable", meminfo.get("MemFree"))
            if total_kb and avail_kb is not None:
                total_mb = total_kb / 1024.0
                used_mb = max(0.0, (total_kb - avail_kb) / 1024.0)
                pct = (used_mb / total_mb) * 100.0 if total_mb > 0 else None
                return {
                    "ram_total_mb": round(total_mb, 1),
                    "ram_used_mb": round(used_mb, 1),
                    "ram_percent": round(pct, 1) if pct is not None else None,
                }
    except Exception:
        pass
    return {"ram_total_mb": None, "ram_used_mb": None, "ram_percent": None}


def get_disk_stats() -> Dict[str, Optional[float]]:
    """Measures disk utilization for the workspace/app filesystem."""
    try:
        usage = shutil.disk_usage(Path(__file__).resolve().parent)
        total_gb = usage.total / (1024 ** 3)
        used_gb = usage.used / (1024 ** 3)
        pct = (usage.used / usage.total) * 100.0 if usage.total > 0 else None
        return {
            "disk_total_gb": round(total_gb, 2),
            "disk_used_gb": round(used_gb, 2),
            "disk_percent": round(pct, 1) if pct is not None else None,
        }
    except Exception:
        return {"disk_total_gb": None, "disk_used_gb": None, "disk_percent": None}


def get_system_uptime_seconds() -> Optional[int]:
    """Returns OS uptime in seconds, or None if unavailable."""
    try:
        if sys.platform == "win32":
            import ctypes
            return int(ctypes.windll.kernel32.GetTickCount64() // 1000)
        if sys.platform.startswith("linux"):
            with open("/proc/uptime", "r", encoding="utf-8") as f:
                return int(float(f.read().split()[0]))
    except Exception:
        pass
    return None


def get_gpu_status() -> Dict[str, Any]:
    """Checks CUDA GPU availability via PyTorch."""
    try:
        import torch
        if torch.cuda.is_available():
            return {
                "available": True,
                "device_count": int(torch.cuda.device_count()),
                "name": torch.cuda.get_device_name(0),
            }
    except Exception:
        pass
    return {"available": False, "device_count": 0, "name": None}


def collect_system_telemetry(model_service=None, event_dao=None) -> Dict[str, Any]:
    """Aggregates real host and IDS engine telemetry."""
    mem = get_memory_stats()
    disk = get_disk_stats()

    is_loaded = bool(model_service is not None and getattr(model_service, "is_loaded", False))
    info = model_service.get_info() if is_loaded else {}

    total_events: Optional[int] = None
    if event_dao is not None:
        try:
            stats = event_dao.get_telemetry_stats()
            total_events = int(stats.get("total_records_analyzed", 0))
        except Exception:
            total_events = None

    is_cloud = bool(os.getenv("RENDER") or os.getenv("PORT"))

    return {
        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "host_scope": "remote_server" if is_cloud else "local_host",
        "environment": {
            "os": platform.system(),
            "os_release": platform.release(),
            "architecture": platform.machine(),
            "python_version": platform.python_version(),
            "hostname": socket.gethostname(),
        },
        "cpu_percent": get_cpu_percent(),
        "cpu_count": os.cpu_count(),
        **mem,
        **disk,
        "system_uptime_seconds": get_system_uptime_seconds(),
        "process_uptime_seconds": int(time.monotonic() - _PROCESS_START_MONOTONIC),
        "gpu": get_gpu_status(),
        "ids_engine": {
            "status": "ready" if is_loaded else "uninitialized",
            "model_loaded": is_loaded,
            "model_version": info.get("model_version", "Unavailable"),
            "threshold": info.get("threshold"),
            "device": info.get("device"),
            "total_events_logged": total_events,
        },
    }
