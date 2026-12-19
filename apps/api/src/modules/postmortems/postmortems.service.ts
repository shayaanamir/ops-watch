import type {
  PostmortemDto,
  UpdatePostmortemInput,
  UpsertPostmortemInput,
} from '@opswatch/shared';
import { ConflictError, NotFoundError, ValidationError } from '../../errors/AppError';
import { getIncident, getIncidentForChange } from '../incidents/incidents.service';
import { addTimelineEvent } from '../incidents/timeline.service';
import { UserModel } from '../users/user.model';
import { loadUserSummaries, unknownUser } from '../users/userSummaries';
import { PostmortemModel, type PostmortemDocument } from './postmortem.model';

type Actor = Express.AuthenticatedUser;

export async function getPostmortem(incidentId: string): Promise<PostmortemDocument> {
  await getIncident(incidentId);
  const postmortem = await PostmortemModel.findOne({ incident: incidentId });
  if (!postmortem) throw new NotFoundError('This incident has no postmortem yet');
  return postmortem;
}

async function assertOwnersExist(input: UpdatePostmortemInput) {
  const owners = [...new Set((input.actionItems ?? []).flatMap((a) => (a.owner ? [a.owner] : [])))];
  if (owners.length === 0) return;
  if ((await UserModel.countDocuments({ _id: { $in: owners } })) !== owners.length) {
    throw new ValidationError('Some action item owners do not exist', [
      { path: 'actionItems', message: 'Unknown owner' },
    ]);
  }
}

/**
 * Creates (PUT, `replace`) or edits (PATCH) the postmortem. Responders of the incident's
 * team only. Publishing needs the incident resolved: the story isn't finished before that.
 */
async function save(
  incidentId: string,
  input: UpdatePostmortemInput,
  actor: Actor,
  replace: boolean,
): Promise<{ postmortem: PostmortemDocument; created: boolean }> {
  const { incident } = await getIncidentForChange(incidentId, actor);
  await assertOwnersExist(input);

  let postmortem = await PostmortemModel.findOne({ incident: incident._id });
  if (!postmortem && !replace) throw new NotFoundError('This incident has no postmortem yet');

  const before = postmortem?.status ?? null;
  const after = input.status ?? before ?? 'draft';
  if (after === 'published' && incident.status !== 'resolved') {
    throw new ConflictError('Resolve the incident before publishing its postmortem');
  }

  const created = !postmortem;
  postmortem ??= new PostmortemModel({ incident: incident._id });
  postmortem.set({ ...input, updatedBy: actor.id });
  if (after === 'published' && before !== 'published') postmortem.publishedAt = new Date();
  if (after === 'draft') postmortem.publishedAt = null;
  await postmortem.save();

  if (created || after !== before) {
    await addTimelineEvent({
      incident: incident._id,
      type: 'postmortem',
      actorId: actor.id,
      message:
        after === 'published'
          ? 'Postmortem published'
          : created
            ? 'Postmortem draft started'
            : 'Postmortem moved back to draft',
      payload: { status: after },
    });
  }
  return { postmortem, created };
}

export const upsertPostmortem = (id: string, input: UpsertPostmortemInput, actor: Actor) =>
  save(id, input, actor, true);

export const updatePostmortem = async (id: string, input: UpdatePostmortemInput, actor: Actor) =>
  (await save(id, input, actor, false)).postmortem;

export async function toPostmortemDto(p: PostmortemDocument): Promise<PostmortemDto> {
  const users = await loadUserSummaries([
    ...p.actionItems.flatMap((a) => (a.owner ? [a.owner] : [])),
    ...(p.updatedBy ? [p.updatedBy] : []),
  ]);
  const user = (id: unknown) => users.get(String(id)) ?? unknownUser(String(id));
  return {
    id: p.id as string,
    incident: String(p.incident),
    summary: p.summary,
    rootCause: p.rootCause,
    impact: p.impact,
    actionItems: p.actionItems.map((a) => ({
      text: a.text,
      owner: a.owner ? user(a.owner) : null,
      dueDate: a.dueDate ? a.dueDate.toISOString() : null,
      done: a.done,
    })),
    status: p.status,
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    updatedBy: p.updatedBy ? user(p.updatedBy) : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}
