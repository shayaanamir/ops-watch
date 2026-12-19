import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/Button';
import { EmptyState, PageHeader, QueryError, Spinner } from '../../components/Feedback';
import { toApiError } from '../../lib/apiError';
import { useAuth } from '../auth/AuthContext';
import { ServiceFormModal } from '../services/ServiceFormModal';
import { ServicesTable } from '../services/ServicesTable';
import { useServices } from '../services/api';
import { useDeleteTeam, useTeam } from './api';
import { MembersSection } from './MembersSection';
import { canInTeam } from './permissions';
import { TeamFormModal } from './TeamFormModal';

export function TeamDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const team = useTeam(id);
  const services = useServices({ team: id, limit: 100 });
  const deleteTeam = useDeleteTeam();
  const [editing, setEditing] = useState(false);
  const [addingService, setAddingService] = useState(false);

  if (team.isPending) return <Spinner />;
  if (team.isError) {
    if (toApiError(team.error).code === 'NOT_FOUND') {
      return (
        <EmptyState title="Team not found">
          <Link to="/teams" className="text-rose-600 hover:underline">
            Back to teams
          </Link>
        </EmptyState>
      );
    }
    return <QueryError error={team.error} onRetry={() => void team.refetch()} />;
  }

  const data = team.data;
  const isOwner = canInTeam(data, user, 'owner');

  function onDelete() {
    if (!window.confirm(`Delete ${data.name}? This cannot be undone.`)) return;
    deleteTeam.mutate(data.id, { onSuccess: () => navigate('/teams') });
  }

  return (
    <div className="space-y-10">
      <PageHeader
        title={data.name}
        description={
          <>
            <span className="text-slate-500">{data.slug}</span>
            {data.description && <span className="mt-1 block">{data.description}</span>}
          </>
        }
        actions={
          isOwner && (
            <>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button variant="danger" onClick={onDelete} loading={deleteTeam.isPending}>
                Delete
              </Button>
            </>
          )
        }
      />

      <MembersSection team={data} />

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Services</h2>
          {isOwner && (
            <Button variant="secondary" onClick={() => setAddingService(true)}>
              Add service
            </Button>
          )}
        </div>
        {services.isPending ? (
          <Spinner />
        ) : services.isError ? (
          <QueryError error={services.error} onRetry={() => void services.refetch()} />
        ) : services.data.data.length === 0 ? (
          <EmptyState title="No services yet" />
        ) : (
          <ServicesTable services={services.data.data} teams={[data]} hideTeamColumn />
        )}
      </section>

      <TeamFormModal open={editing} onClose={() => setEditing(false)} team={data} />
      <ServiceFormModal
        open={addingService}
        onClose={() => setAddingService(false)}
        teamOptions={[data]}
      />
    </div>
  );
}
