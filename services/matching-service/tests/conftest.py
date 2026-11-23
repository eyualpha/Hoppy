"""Pytest configuration and environment patches."""

from typing import Any, Callable, Set

try:
    import fakeredis._clients._setup as _setup

    _orig_get_args_to_warn = _setup._get_args_to_warn

    def _safe_get_args_to_warn(method: Callable[..., Any]) -> Set[str]:
        if not hasattr(method, "__closure__") or method.__closure__ is None:
            return set()
        return _orig_get_args_to_warn(method)

    _setup._get_args_to_warn = _safe_get_args_to_warn
except (ImportError, AttributeError):
    pass
