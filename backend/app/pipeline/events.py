import asyncio
from collections import defaultdict
from collections.abc import AsyncGenerator

from app.schemas import StageEvent


class EventBus:
    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[StageEvent]]] = defaultdict(set)
        self._latest: dict[str, StageEvent] = {}

    def publish(self, event: StageEvent) -> None:
        self._latest[event.scan_id] = event
        for queue in list(self._subscribers.get(event.scan_id, ())):
            queue.put_nowait(event)

    def get_latest(self, scan_id: str) -> StageEvent | None:
        return self._latest.get(scan_id)

    async def subscribe(self, scan_id: str) -> AsyncGenerator[StageEvent, None]:
        queue: asyncio.Queue[StageEvent] = asyncio.Queue()
        self._subscribers[scan_id].add(queue)
        try:
            latest = self._latest.get(scan_id)
            if latest is not None:
                yield latest
                if latest.status in ("complete", "failed"):
                    return
            while True:
                event = await queue.get()
                yield event
                if event.status in ("complete", "failed"):
                    return
        finally:
            self._subscribers[scan_id].discard(queue)
            if not self._subscribers[scan_id]:
                self._subscribers.pop(scan_id, None)
