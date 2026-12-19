import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeIncident, makeTeam, page } from '../../test/incidents';
import { LocationProbe, renderWithProviders } from '../../test/render';
import { DashboardPage } from './DashboardPage';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: mocks }));

const TEAM_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SERVICE_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const summary = {
  open: 3,
  bySeverity: { SEV1: 1, SEV2: 2, SEV3: 0, SEV4: 0 },
  byStatus: { triggered: 2, acknowledged: 1, investigating: 0, identified: 0, monitoring: 0 },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/incidents/summary') return { data: { data: summary } };
    if (url === '/incidents') {
      return {
        data: page([
          makeIncident(),
          makeIncident({ id: 'i2', ref: 'INC-8', title: 'Search is slow', severity: 'SEV1' }),
        ]),
      };
    }
    if (url === '/teams') return { data: page([{ ...makeTeam([]), id: TEAM_ID }], 100) };
    if (url === '/services') return { data: page([{ id: SERVICE_ID, name: 'api-gateway' }], 100) };
    throw new Error(`Unexpected GET ${url}`);
  });
});

function renderPage() {
  return renderWithProviders(<DashboardPage />, {
    extraRoutes: <Route path="/incidents/:id" element={<LocationProbe label="Incident page" />} />,
  });
}

describe('DashboardPage', () => {
  it('shows counts and open incidents, worst first', async () => {
    renderPage();
    expect(await screen.findByRole('link', { name: 'Checkout errors' })).toHaveAttribute(
      'href',
      '/incidents/i1',
    );
    expect(screen.getByRole('link', { name: 'Search is slow' })).toBeInTheDocument();
    const tile = screen.getByText('Unacknowledged').parentElement!;
    expect(within(tile).getByText('2')).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith('/incidents', {
      params: expect.objectContaining({
        status: 'triggered,acknowledged,investigating,identified,monitoring',
        sort: 'severity',
        page: 1,
      }),
    });
  });

  it('filters by view and severity', async () => {
    renderPage();
    await screen.findByText('Checkout errors');
    fireEvent.change(screen.getByLabelText('Which incidents'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Filter by severity'), { target: { value: 'SEV1' } });
    await waitFor(() =>
      expect(mocks.get).toHaveBeenLastCalledWith('/incidents', {
        params: expect.objectContaining({ status: undefined, severity: 'SEV1', sort: '-createdAt' }),
      }),
    );
  });

  it('says so when nothing is open', async () => {
    mocks.get.mockImplementation(async (url: string) =>
      url === '/incidents/summary' ? { data: { data: summary } } : { data: page([]) },
    );
    renderPage();
    expect(await screen.findByText('No open incidents')).toBeInTheDocument();
  });

  it('declares an incident and opens it', async () => {
    mocks.post.mockResolvedValue({ data: { data: makeIncident({ id: 'i9' }) } });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Declare incident' }));
    const dialog = await screen.findByRole('dialog', { name: 'Declare an incident' });

    // Validated in the browser first.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Declare incident' }));
    await waitFor(() =>
      expect(within(dialog).getByLabelText("What's happening?")).toHaveAttribute(
        'aria-invalid',
        'true',
      ),
    );
    expect(mocks.post).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText("What's happening?"), {
      target: { value: 'Payments failing' },
    });
    fireEvent.change(within(dialog).getByLabelText('Severity'), { target: { value: 'SEV1' } });
    await waitFor(() => expect(within(dialog).getByLabelText('Responding team')).toHaveValue(TEAM_ID));
    fireEvent.click(await within(dialog).findByLabelText('api-gateway'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Declare incident' }));

    expect(await screen.findByText('Incident page')).toBeInTheDocument();
    expect(mocks.post).toHaveBeenCalledWith('/incidents', {
      title: 'Payments failing',
      severity: 'SEV1',
      team: TEAM_ID,
      services: [SERVICE_ID],
      assignees: [],
    });
  });
});
