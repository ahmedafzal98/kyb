"""A sliding-window rate limiter for the Companies House API.

Companies House allows 600 requests per 5 minutes per key. The limit used here (550 by
default, in data/thresholds.json) leaves a safety margin.

One limiter is shared by every client in this process. Separate processes (for example
two CLI runs at the same time) do not share it.
"""
import threading
import time
from collections import deque


class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: float, clock=time.monotonic):
        self.max_requests = max_requests
        self.window = window_seconds
        self.clock = clock
        self._sent: deque[float] = deque()
        self._lock = threading.Lock()

    def _prune(self, now: float) -> None:
        while self._sent and self._sent[0] <= now - self.window:
            self._sent.popleft()

    def wait_time(self) -> float:
        """Seconds until a request may be sent (0 if a slot is free now)."""
        with self._lock:
            now = self.clock()
            self._prune(now)
            if len(self._sent) < self.max_requests:
                return 0.0
            return self._sent[0] + self.window - now

    def time_until_oldest_expires(self) -> float:
        """Seconds until the oldest request leaves the window (0 if there is none)."""
        with self._lock:
            now = self.clock()
            self._prune(now)
            return self._sent[0] + self.window - now if self._sent else 0.0

    def record(self) -> None:
        with self._lock:
            self._sent.append(self.clock())

    def __len__(self) -> int:
        with self._lock:
            self._prune(self.clock())
            return len(self._sent)
