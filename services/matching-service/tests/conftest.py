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

try:
    import fakeredis._clients._async as _fa

    class _FakeTransport:
        def is_closing(self) -> bool:
            return False

        def close(self) -> None:
            pass

        def abort(self) -> None:
            pass

        def get_extra_info(self, name: str, default: Any = None) -> Any:
            return default

    if hasattr(_fa, "FakeWriter"):
        if not hasattr(_fa.FakeWriter, "transport"):
            _fa.FakeWriter.transport = property(lambda self: _FakeTransport())
        if not hasattr(_fa.FakeWriter, "is_closing"):
            _fa.FakeWriter.is_closing = lambda self: False
        if not hasattr(_fa.FakeWriter, "get_extra_info"):
            _fa.FakeWriter.get_extra_info = lambda self, name, default=None: default
except (ImportError, AttributeError):
    pass
