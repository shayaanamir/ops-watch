import {
  REALTIME_EVENTS,
  type ListTimelineQuery,
  type Paginated,
  type TimelineEventDto,
  type TimelineEventType,
} from '@opswatch/shared';
import type { Types } from 'mongoose';
import { broadcast, emitToIncident } from '../../realtime/emitter';
import { pageMeta, skipFor } from '../../utils/pagination';
import { toTimelineDtos } from './incidents.dto';
import { TimelineEventModel, type TimelineEventDocument } from './timelineEvent.model';

export interface TimelineEntry {
  incident: Types.ObjectId | string;
  type: TimelineEventType;
  /** Omit or null for system events. */
  actorId?: string | null;
  message: string;
  payload?: Record<string, unknown>;
}

/** Appends to an incident's timeline. Every change to an incident goes through here. */
export async function addTimelineEvent(entry: TimelineEntry): Promise<TimelineEventDocument> {
  const event = await TimelineEventModel.create({
    incident: entry.incident,
    type: entry.type,
    actor: entry.actorId ?? null,
    message: entry.message,
    payload: entry.payload ?? {},
  });
  // Only browsers viewing this incident need its timeline.
  await broadcast(REALTIME_EVENTS.timelineAdded, async () => {
    const [dto] = await toTimelineDtos([event]);
    emitToIncident(String(entry.incident), REALTIME_EVENTS.timelineAdded, { event: dto! });
  });
  return event;
}

/** Oldest first, as a timeline reads. */
export async function listTimeline(
  incidentId: string,
  query: ListTimelineQuery,
): Promise<Paginated<TimelineEventDto>> {
  const filter = { incident: incidentId };
  const [events, total] = await Promise.all([
    TimelineEventModel.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .skip(skipFor(query))
      .limit(query.limit),
    TimelineEventModel.countDocuments(filter),
  ]);
  return { data: await toTimelineDtos(events), meta: pageMeta(query, total) };
}
