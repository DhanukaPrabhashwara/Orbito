
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Workspace = {
  organizationId: string;
  role: "OWNER" | "MANAGER" | "EMPLOYEE";
  organization: {
    id: string;
    name: string;
    slug: string;
  };
};

type WorkspaceSelectorProps = {
  activeOrganizationId: string;
  workspaces: Workspace[];
};

export default function WorkspaceSelector({
  activeOrganizationId,
  workspaces,
}: WorkspaceSelectorProps) {
  const router = useRouter();

  const [selectedId, setSelectedId] = useState(
    activeOrganizationId
  );

  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState("");

  async function handleWorkspaceChange(
    organizationId: string
  ) {
    if (
      switching ||
      organizationId === activeOrganizationId
    ) {
      return;
    }

    const previousId = selectedId;

    setSelectedId(organizationId);
    setSwitching(true);
    setError("");

    try {
      const response = await fetch(
        "/api/workspaces/active",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "same-origin",
          body: JSON.stringify({
            organizationId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Failed to switch workspace."
        );
      }

      // Return to the dashboard overview so an existing
      // organization-specific project URL isn't reused.
      router.push("/dashboard");

      // Refresh server components to use the new cookie.
      router.refresh();
    } catch (err) {
      setSelectedId(previousId);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to switch workspace."
      );
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <div className="min-w-0">
          <label
            htmlFor="active-workspace"
            className="sr-only"
          >
            Active workspace
          </label>

          <select
            id="active-workspace"
            value={selectedId}
            onChange={(event) =>
              handleWorkspaceChange(event.target.value)
            }
            disabled={switching}
            className="max-w-[180px] cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none transition hover:border-indigo-300 focus:border-indigo-500 disabled:cursor-wait disabled:opacity-60 sm:max-w-[240px]"
          >
            {workspaces.map((workspace) => (
              <option
                key={workspace.organizationId}
                value={workspace.organizationId}
              >
                {workspace.organization.name}
              </option>
            ))}
          </select>
        </div>

        {switching && (
          <span
            role="status"
            className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600"
          >
            <span className="sr-only">
              Switching workspace...
            </span>
          </span>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-1 text-xs text-red-600"
        >
          {error}
        </p>
      )}
    </div>
  );
}
