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
        _orig_writer_init = _fa.FakeWriter.__init__

        def _patched_writer_init(
            self: Any, socket: Any, _orig: Callable[..., Any] = _orig_writer_init
        ) -> None:
            _orig(self, socket)
            if not hasattr(self, "transport"):
                self.transport = _FakeTransport()
            if not hasattr(self, "is_closing"):
                self.is_closing = lambda: False
            if not hasattr(self, "get_extra_info"):
                self.get_extra_info = lambda name, default=None: default

        _fa.FakeWriter.__init__ = _patched_writer_init

        if not hasattr(_fa.FakeWriter, "is_closing"):
            _fa.FakeWriter.is_closing = lambda self: False
        if not hasattr(_fa.FakeWriter, "get_extra_info"):
            _fa.FakeWriter.get_extra_info = lambda self, name, default=None: default
except (ImportError, AttributeError):
    pass
