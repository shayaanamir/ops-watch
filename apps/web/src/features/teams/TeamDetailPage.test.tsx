import type { TeamDto } from '@opswatch/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeAuth, makeUser, renderWithProviders } from '../../test/render';
import { TeamDetailPage } from './TeamDetailPage';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock('../../lib/api', () => ({ api: mocks }));

const me = makeUser({ id: 'u-owner', name: 'Olivia Owner' });

function team(overrides: Partial<TeamDto> = {}): TeamDto {
  return {
    id: 't1',
    name: 'Platform',
    slug: 'platform',
    description: 'Core infrastructure',
    members: [
      {
        user: { id: 'u-owner', name: 'Olivia Owner', email: 'olivia@example.com' },
        role: 'owner',
        addedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const emptyPage = { data: [], meta: { page: 1, limit: 100, total: 0 } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/teams/t1') return { data: { data: team() } };
    if (url === '/services') return { data: emptyPage };
    if (url === '/users') {
      return {
        data: {
          data: [
            makeUser({ id: 'u-owner', name: 'Olivia Owner' }),
            makeUser({ id: 'u-rita', name: 'Rita Responder', email: 'rita@example.com' }),
          ],
          meta: { page: 1, limit: 8, total: 2 },
        },
      };
    }
    throw new Error(`Unexpected GET ${url}`);
  });
});

function renderPage(user = me) {
  return renderWithProviders(<TeamDetailPage />, {
    auth: makeAuth({ user }),
    path: '/teams/:id',
    route: '/teams/t1',
  });
}

describe('TeamDetailPage', () => {
  it('shows the team and its members', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Platform' })).toBeInTheDocument();
    expect(screen.getByText('olivia@example.com')).toBeInTheDocument();
    expect(screen.getByText('No services yet')).toBeInTheDocument();
  });

  it('lets an owner search for a user and add them', async () => {
    const added = team({
      members: [
        ...team().members,
        {
          user: { id: 'u-rita', name: 'Rita Responder', email: 'rita@example.com' },
          role: 'responder',
          addedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    });
    mocks.post.mockResolvedValue({ data: { data: added } });

    renderPage();
    fireEvent.change(await screen.findByLabelText('Search users to add'), {
      target: { value: 'rit' },
    });

    // Existing members are not offered.
    const results = await screen.findByRole('list', { name: 'Matching users' });
    await within(results).findByText(/Rita Responder/);
    expect(within(results).queryByText(/Olivia Owner/)).not.toBeInTheDocument();

    fireEvent.click(within(results).getByRole('button', { name: /Rita Responder/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith('/teams/t1/members', {
        user: 'u-rita',
        role: 'responder',
      }),
    );
    expect(await screen.findByText('rita@example.com')).toBeInTheDocument();
  });

  it('hides management controls from non-owners', async () => {
    mocks.get.mockImplementation(async (url: string) => {
      if (url === '/teams/t1') {
        return {
          data: {
            data: team({
              members: [
                ...team().members,
                {
                  user: { id: 'u-viewer', name: 'Vic Viewer', email: 'vic@example.com' },
                  role: 'viewer',
                  addedAt: '2026-01-01T00:00:00.000Z',
                },
              ],
            }),
          },
        };
      }
      return { data: emptyPage };
    });

    renderPage(makeUser({ id: 'u-viewer', name: 'Vic Viewer' }));
    await screen.findByRole('heading', { name: 'Platform' });

    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Search users to add')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeInTheDocument();
  });

  it('shows a friendly message for an unknown team', async () => {
    const { ApiError } = await import('../../lib/apiError');
    mocks.get.mockImplementation(async (url: string) => {
      if (url === '/teams/t1') throw new ApiError(404, 'NOT_FOUND', 'Team not found');
      return { data: emptyPage };
    });
    renderPage();
    expect(await screen.findByText('Team not found')).toBeInTheDocument();
  });
});
