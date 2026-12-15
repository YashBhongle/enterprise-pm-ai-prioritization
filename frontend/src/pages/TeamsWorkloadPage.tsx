import { useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StatusFeedback";
import { useAuth } from "../context/AuthContext";
import { ApiError, teamsApi } from "../lib/api";
import type { Team } from "../types/pm";

export function TeamsWorkloadPage() {
  const { token } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTeams = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const res = await teamsApi.list(token, signal);
        setTeams(res.teams);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof ApiError ? err.message : "Failed to load teams");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadTeams(controller.signal);
    return () => controller.abort();
  }, [loadTeams]);

  const maxMemberHours = Math.max(
    40,
    ...teams.flatMap((t) => t.members.map((m) => m.active_workload_hours))
  );

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Teams & Workload Management</h1>
          <p className="muted">
            Permitted teams, reporting managers, and active estimated workload hours.
          </p>
        </div>
      </div>

      {error ? (
        <ErrorBanner message={error} onRetry={() => void loadTeams()} />
      ) : null}

      {loading ? (
        <LoadingState label="Loading team rosters and workload..." />
      ) : teams.length === 0 ? (
        <EmptyState
          title="No teams found"
          description="Your account is not currently assigned to or managing any teams."
        />
      ) : (
        <div className="teams-grid">
          {teams.map((team) => (
            <section key={team.id} className="panel team-panel">
              <header className="team-header">
                <div>
                  <h2>{team.name}</h2>
                  <p className="muted">
                    Manager: <strong>{team.manager_name}</strong> ({team.manager_email})
                  </p>
                </div>
                <div className="team-kpis">
                  <div className="mini-stat">
                    <span>Members</span>
                    <strong>{team.member_count}</strong>
                  </div>
                  <div className="mini-stat">
                    <span>Active Tasks</span>
                    <strong>{team.total_active_tasks}</strong>
                  </div>
                  <div className="mini-stat">
                    <span>Active Hours</span>
                    <strong>{team.total_active_hours}h</strong>
                  </div>
                </div>
              </header>

              {team.members.length === 0 ? (
                <EmptyState
                  title="No team members"
                  description="This team currently has no assigned members."
                />
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label={`${team.name} workload table`}
                  className="table-wrapper"
                >
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Member</th>
                        <th scope="col">Active Tasks</th>
                        <th scope="col">Overdue</th>
                        <th scope="col">Active Workload</th>
                      </tr>
                    </thead>
                    <tbody>
                      {team.members.map((member) => {
                        const pct = Math.min(
                          100,
                          Math.round((member.active_workload_hours / maxMemberHours) * 100)
                        );
                        return (
                          <tr key={member.id}>
                            <th scope="row">
                              <div>{member.name}</div>
                              <div className="muted small-text">{member.email}</div>
                            </th>
                            <td>{member.active_tasks}</td>
                            <td>
                              {member.overdue_tasks > 0 ? (
                                <span className="pill pill-overdue">
                                  {member.overdue_tasks}
                                </span>
                              ) : (
                                "0"
                              )}
                            </td>
                            <td>
                              <div className="workload-bar-cell">
                                <div className="progress-track">
                                  <div
                                    className="progress-fill"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span>{member.active_workload_hours}h</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
