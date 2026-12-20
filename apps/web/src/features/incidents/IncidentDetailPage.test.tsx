import type { AlertDto, IncidentDto } from '@opswatch/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/apiError';
import { makeIncident, makeTeam, makeTimelineEvent, page } from '../../test/incidents';
import { makeAuth, makeUser, renderWithProviders } from '../../test/render';
import { IncidentDetailPage } from './IncidentDetailPage';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: mocks }));

const team = makeTeam([
  ['u-resp', 'responder'],
  ['u-viewer', 'viewer'],
]);

let incident: IncidentDto;

let alerts: AlertDto[];

beforeEach(() => {
  vi.clearAllMocks();
  incident = makeIncident();
  alerts = [];
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/incidents/i1') return { data: { data: incident } };
    if (url === '/teams/t1') return { data: { data: team } };
    if (url === '/incidents/i1/timeline') return { data: page([makeTimelineEvent()], 200) };
    if (url === '/incidents/i1/alerts') return { data: { data: alerts } };
    if (url === '/incidents/i1/postmortem') {
      throw new ApiError(404, 'NOT_FOUND', 'This incident has no postmortem yet');
    }
    throw new Error(`Unexpected GET ${url}`);
  });
});

function renderAs(userId: string, globalRole: 'member' | 'admin' = 'member') {
  return renderWithProviders(<IncidentDetailPage />, {
    auth: makeAuth({ user: makeUser({ id: userId, globalRole }) }),
    path: '/incidents/:id',
    route: '/incidents/i1',
  });
}

describe('IncidentDetailPage', () => {
  it('shows the incident, its details and its timeline', async () => {
    renderAs('u-viewer');
    expect(await screen.findByRole('heading', { name: 'Checkout errors' })).toBeInTheDocument();
    expect(screen.getByText('INC-7')).toBeInTheDocument();
    expect(screen.getByText('Lots of 500s')).toBeInTheDocument();
    expect(screen.getByText('api-gateway')).toBeInTheDocument();
    expect(await screen.findByText('Declared SEV2: Checkout errors')).toBeInTheDocument();
    expect(screen.getByText('No postmortem yet.')).toBeInTheDocument();
  });

  it('offers viewers no actions', async () => {
    renderAs('u-viewer');
    expect(
      await screen.findByText('Only responders of Platform can update this incident.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Change status' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add a note')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start a draft' })).not.toBeInTheDocument();
  });

  it('lets a responder move the incident along its lifecycle', async () => {
    mocks.patch.mockResolvedValue({
      data: { data: makeIncident({ status: 'acknowledged', acknowledgedAt: '2026-12-19T10:05:00.000Z' }) },
    });
    renderAs('u-resp');
    const actions = await screen.findByRole('group', { name: 'Change status' });
    expect(within(actions).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Acknowledge',
      'Mark investigating',
      'Mark identified',
      'Mark monitoring',
      'Resolve',
    ]);

    fireEvent.click(within(actions).getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith('/incidents/i1/status', {
        status: 'acknowledged',
        note: undefined,
      }),
    );
    // The page shows the returned incident without waiting for a refetch.
    expect(await screen.findByRole('button', { name: 'Resolve' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
  });

  it('escalates on request, after confirming', async () => {
    mocks.post.mockResolvedValue({ data: { data: makeIncident({ escalationLevel: 1 }) } });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderAs('u-resp');
    expect(await screen.findByText('Not escalated')).toBeInTheDocument();
    const button = await screen.findByRole('button', { name: 'Escalate' });

    fireEvent.click(button);
    expect(mocks.post).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/incidents/i1/escalate'));
    expect(await screen.findByText('Level 1')).toBeInTheDocument();
    confirm.mockRestore();
  });

  it('lists the alerts behind an incident', async () => {
    alerts = [
      {
        id: 'a1',
        source: 'alertmanager',
        dedupKey: 'fp-1',
        status: 'firing',
        title: 'Latency over 2s',
        severity: 'SEV1',
        service: 'api-gateway',
        incident: 'i1',
        occurrences: 3,
        firstSeenAt: '2026-12-19T10:00:00.000Z',
        lastSeenAt: '2026-12-19T10:10:00.000Z',
      },
    ];
    renderAs('u-viewer');
    const panel = await screen.findByRole('region', { name: 'Alerts' });
    expect(within(panel).getByText('Latency over 2s')).toBeInTheDocument();
    expect(within(panel).getByText('Firing')).toBeInTheDocument();
    expect(within(panel).getByText(/alertmanager · 3×/)).toBeInTheDocument();
  });

  it('lets admins act on any team’s incident', async () => {
    renderAs('u-admin', 'admin');
    expect(await screen.findByRole('group', { name: 'Change status' })).toBeInTheDocument();
  });

  it('adds a note to the timeline', async () => {
    mocks.post.mockResolvedValue({
      data: {
        data: makeTimelineEvent({ id: 'e2', type: 'note', message: 'Rolled back deploy 42' }),
      },
    });
    renderAs('u-resp');
    const box = await screen.findByLabelText('Add a note');
    fireEvent.change(box, { target: { value: '  Rolled back deploy 42 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    expect(await screen.findByText('Rolled back deploy 42')).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith('/incidents/i1/timeline', {
      message: 'Rolled back deploy 42',
    });
    expect(box).toHaveValue('');
  });

  it('shows no lifecycle actions once resolved, and opens the postmortem form', async () => {
    incident = makeIncident({ status: 'resolved', resolvedAt: '2026-12-19T11:00:00.000Z' });
    renderAs('u-resp');
    expect(await screen.findByRole('heading', { name: 'Postmortem' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Change status' })).not.toBeInTheDocument();
    expect(await screen.findByLabelText('Summary')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
  });

  it("can't publish a postmortem while the incident is open", async () => {
    mocks.put.mockResolvedValue({
      data: {
        data: {
          id: 'p1',
          incident: 'i1',
          summary: 'Cert expired',
          rootCause: '',
          impact: '',
          actionItems: [],
          status: 'draft',
          publishedAt: null,
          updatedBy: null,
          createdAt: '2026-12-19T10:30:00.000Z',
          updatedAt: '2026-12-19T10:30:00.000Z',
        },
      },
    });
    renderAs('u-resp');
    fireEvent.click(await screen.findByRole('button', { name: 'Start a draft' }));
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
    expect(screen.getByText('You can publish once the incident is resolved.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Summary'), { target: { value: 'Cert expired' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add action item' }));
    fireEvent.change(screen.getByLabelText('Action item 1'), { target: { value: 'Automate renewal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add action item' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() =>
      expect(mocks.put).toHaveBeenCalledWith('/incidents/i1/postmortem', {
        summary: 'Cert expired',
        impact: '',
        rootCause: '',
        // The empty second item is dropped.
        actionItems: [{ text: 'Automate renewal', done: false, owner: null, dueDate: null }],
        status: 'draft',
      }),
    );
    expect(await screen.findByText('Draft')).toBeInTheDocument();
    expect(screen.getByText('Cert expired')).toBeInTheDocument();
  });
});
