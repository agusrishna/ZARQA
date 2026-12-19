"""Measure checkout stages without collecting order or customer data."""
from contextlib import contextmanager
from time import perf_counter_ns, thread_time_ns


class CheckoutTiming:
    def __init__(self, enabled=False):
        self.enabled = enabled
        self.stages = {}

    @contextmanager
    def measure(self, stage):
        if not self.enabled:
            yield
            return
        start = perf_counter_ns()
        cpu = thread_time_ns()
        try:
            yield
        finally:
            self.stages[stage] = {
                'wallMs': round((perf_counter_ns() - start) / 1_000_000, 3),
                'threadCpuMs': round((thread_time_ns() - cpu) / 1_000_000, 3),
            }
