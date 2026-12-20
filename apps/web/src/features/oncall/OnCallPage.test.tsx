import type { OnCallScheduleDto, TeamDto } from '@opswatch/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '../../test/incidents';
import { makeAuth, makeUser, renderWithProviders } from '../../test/render';
import { OnCallPage } from './OnCallPage';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: mocks }));

// Real-looking ids: the schedule form validates them before sending.
const PLATFORM = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const PAYMENTS = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const OLIVIA = 'cccccccccccccccccccccccc';
const RAMI = 'dddddddddddddddddddddddd';
const VERA = 'eeeeeeeeeeeeeeeeeeeeeeee';

const person = (id: string, name: string) => ({ id, name, email: `${name}@example.com` });

function team(id: string, name: string, members: [string, string, 'owner' | 'responder' | 'viewer'][]): TeamDto {
  return {
    id,
    name,
    slug: name.toLowerCase(),
    description: null,
    members: members.map(([uid, uname, role]) => ({
      user: person(uid, uname),
      role,
      addedAt: '2026-01-01T00:00:00.000Z',
    })),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const teams = [
  team(PLATFORM, 'Platform', [
    [OLIVIA, 'Olivia', 'owner'],
    [RAMI, 'Rami', 'responder'],
  ]),
  team(PAYMENTS, 'Payments', [
    [OLIVIA, 'Olivia', 'owner'],
    [RAMI, 'Rami', 'responder'],
    [VERA, 'Vera', 'viewer'],
  ]),
];

const platformSchedule: OnCallScheduleDto = {
  id: 's1',
  name: 'Platform primary',
  team: { id: PLATFORM, name: 'Platform', slug: 'platform' },
  timezone: 'UTC',
  rotation: {
    users: [person(RAMI, 'Rami'), person(OLIVIA, 'Olivia')],
    shiftLengthHours: 168,
    startsAt: '2026-12-01T09:00:00.000Z',
  },
  overrides: [],
  escalationPolicy: [
    { delayMinutes: 5, targetType: 'schedule', targetUser: null },
    { delayMinutes: 15, targetType: 'user', targetUser: person(OLIVIA, 'Olivia') },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (url: string, config?: { params?: { team?: string } }) => {
    if (url === '/oncall/schedules') return { data: { data: [platformSchedule] } };
    if (url === '/teams') return { data: page(teams, 100) };
    if (url === '/oncall/current') {
      return {
        data: {
          data: {
            team: platformSchedule.team,
            scheduleId: 's1',
            user: person(RAMI, 'Rami'),
            override: false,
            until: '2026-12-22T09:00:00.000Z',
          },
        },
      };
    }
    throw new Error(`Unexpected GET ${url} ${JSON.stringify(config)}`);
  });
});

const renderAs = (id: string, globalRole: 'member' | 'admin' = 'member') =>
  renderWithProviders(<OnCallPage />, { auth: makeAuth({ user: makeUser({ id, globalRole }) }) });

describe('OnCallPage', () => {
  it("shows each team's schedule, who is on call and the escalation steps", async () => {
    renderAs(VERA);
    const card = await screen.findByRole('article', { name: 'Platform' });
    expect(await within(card).findByText('Rami', { selector: 'span' })).toBeInTheDocument();
    expect(within(card).getByText('after 5 min, page whoever is on call')).toBeInTheDocument();
    expect(within(card).getByText('after 15 min, page Olivia')).toBeInTheDocument();
    // Vera owns nothing: no management.
    expect(within(card).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New schedule' })).not.toBeInTheDocument();
  });

  it('lets a team owner create a schedule for a team without one', async () => {
    mocks.post.mockResolvedValue({ data: { data: platformSchedule } });
    renderAs(OLIVIA);
    fireEvent.click(await screen.findByRole('button', { name: 'New schedule' }));
    const dialog = await screen.findByRole('dialog', { name: 'New on-call schedule' });

    // Only Payments lacks a schedule, and only responders can go in the rotation.
    expect(within(dialog).getByLabelText('Team')).toHaveValue(PAYMENTS);
    const add = within(dialog).getByLabelText('Add to rotation');
    expect(within(add).queryByText('Vera')).not.toBeInTheDocument();

    // An empty rotation is caught before sending.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create schedule' }));
    expect(await within(dialog).findByText(/at least 1|too small/i)).toBeInTheDocument();
    expect(mocks.post).not.toHaveBeenCalled();

    fireEvent.change(add, { target: { value: RAMI } });
    fireEvent.change(within(dialog).getByLabelText('Add to rotation'), { target: { value: OLIVIA } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move Olivia up' }));
    fireEvent.change(within(dialog).getByLabelText('Shift length (hours)'), { target: { value: '24' } });
    fireEvent.change(within(dialog).getByLabelText('First shift starts'), {
      target: { value: '2027-01-04T09:00' },
    });
    fireEvent.change(within(dialog).getByLabelText('Time zone'), { target: { value: 'UTC' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add step' }));
    fireEvent.change(within(dialog).getByLabelText('Step 2 target'), { target: { value: OLIVIA } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith('/oncall/schedules', {
        name: 'Payments on-call',
        team: PAYMENTS,
        timezone: 'UTC',
        rotation: {
          users: [OLIVIA, RAMI],
          shiftLengthHours: 24,
          startsAt: new Date('2027-01-04T09:00').toISOString(),
        },
        overrides: [],
        escalationPolicy: [
          { delayMinutes: 5, targetType: 'schedule' },
          { delayMinutes: 10, targetType: 'user', targetUser: OLIVIA },
        ],
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('lets the owner edit a schedule, sending only what the form holds', async () => {
    mocks.patch.mockResolvedValue({ data: { data: platformSchedule } });
    renderAs(OLIVIA);
    const card = await screen.findByRole('article', { name: 'Platform' });
    fireEvent.click(within(card).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Platform primary' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove step 2' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled());
    const [url, body] = mocks.patch.mock.calls[0]!;
    expect(url).toBe('/oncall/schedules/s1');
    expect(body).not.toHaveProperty('team');
    expect(body.escalationPolicy).toEqual([{ delayMinutes: 5, targetType: 'schedule' }]);
    expect(body.rotation.users).toEqual([RAMI, OLIVIA]);
  });

  it('explains what happens with no schedules', async () => {
    mocks.get.mockImplementation(async (url: string) =>
      url === '/oncall/schedules' ? { data: { data: [] } } : { data: page(teams, 100) },
    );
    renderAs(OLIVIA);
    expect(await screen.findByText('No on-call schedules yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New schedule' })).toBeInTheDocument();
  });
});
