import type { ListTimelineQuery, Paginated, TimelineEventDto, TimelineEventType } from '@opswatch/shared';
import type { Types } from 'mongoose';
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
  return TimelineEventModel.create({
    incident: entry.incident,
    type: entry.type,
    actor: entry.actorId ?? null,
    message: entry.message,
    payload: entry.payload ?? {},
  });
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
