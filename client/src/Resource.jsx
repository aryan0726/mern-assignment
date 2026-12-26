import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText } from "./api";

const pick = z.string().min(1, "Required");
const config = {
  services: {
    title: "name",
    schema: z.object({
      name: z.string().trim().min(2),
      description: z.string().trim().optional(),
    }),
    fields: [["name"], ["description"]],
  },
  deployments: {
    title: "version",
    schema: z.object({
      serviceId: pick,
      version: pick,
      environment: pick,
      branch: z.string().trim().optional(),
      commitHash: z.string().trim().optional(),
    }),
    fields: [
      ["serviceId"],
      ["version"],
      ["environment", ["development", "staging", "production"]],
      ["commitHash"],
      ["branch"],
    ],
    statuses: ["pending", "in_progress", "success", "failed", "cancelled"],
  },
  incidents: {
    title: "title",
    schema: z.object({
      serviceId: pick,
      title: z.string().trim().min(3),
      severity: pick,
      description: z.string().trim().optional(),
      deploymentId: z.string().optional(),
    }),
    fields: [
      ["serviceId"],
      ["title"],
      ["severity", ["critical", "high", "medium", "low"]],
      ["description"],
    ],
    statuses: ["open", "investigating", "monitoring", "resolved"],
  },
};
const next = {
  pending: ["in_progress", "cancelled"],
  in_progress: ["success", "failed"],
};

export default function Resource({ kind }) {
  const [params, setParams] = useSearchParams();
  const creating = params.has("new");
  const action = {
    services: "Register service",
    deployments: "New deployment",
    incidents: "Report incident",
  }[kind];
  const { title, schema, fields, statuses } = config[kind];
  const [filters, setFilters] = useState({ page: 1 });
  const [dialog, setDialog] = useState(null);
  const [summary, setSummary] = useState("");
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema) });
  const list = useQuery({
    queryKey: [kind, filters],
    queryFn: () => api("get", `/${kind}`, null, filters),
  });
  const services = useQuery({
    queryKey: ["services", "options"],
    queryFn: () => api("get", "/services", null, { limit: 100 }),
  });
  const save = useMutation({
    mutationFn: ({ method, url, body }) => api(method, url, body),
    onSuccess: () => {
      qc.invalidateQueries();
      setDialog(null);
      setSummary("");
      toast.success("Saved");
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const create = (data) =>
    save.mutate(
      {
        method: "post",
        url: `/${kind}`,
        body: Object.fromEntries(Object.entries(data).filter(([, v]) => v)),
      },
      {
        onSuccess: () => {
          reset();
          setParams({});
          setFilters({ page: 1 });
        },
      },
    );
  const setStatus = (item, status) => {
    const request = {
      method: "patch",
      url: `/${kind}/${item._id}/status`,
      body: { status },
    };
    if (["resolved", "failed", "cancelled"].includes(status))
      setDialog({
        text: `Mark "${item[title]}" as ${status}?`,
        request,
        needsSummary: status === "resolved",
      });
    else save.mutate(request);
  };
  const serviceId = watch("serviceId");
  const linkable = useQuery({
    queryKey: ["deployments", "link", serviceId],
    enabled: kind === "incidents" && !!serviceId,
    queryFn: () => api("get", "/deployments", null, { serviceId, limit: 100 }),
  });
  const filter = (key, value) =>
    setFilters({ ...filters, page: 1, [key]: value || undefined });
  const nameOf = (id) =>
    services.data?.items.find((s) => s._id === id)?.name ?? "Archived service";

  return (
    <div className="space-y-4">
      <div className="titlebar">
        <h1 className="font-semibold capitalize">{kind}</h1>
        <button
          className="btn"
          aria-expanded={creating}
          onClick={() => setParams(creating ? {} : { new: "1" })}
        >
          {creating ? "Close form" : "+ " + action}
        </button>
      </div>
      {creating && (
        <form
          onSubmit={handleSubmit(create)}
          className="panel grid gap-2 sm:grid-cols-3"
        >
          {fields.map(([name, options]) => {
            const choices =
              name === "serviceId"
                ? (services.data?.items.map((s) => [s._id, s.name]) ?? [])
                : options?.map((o) => [o, o]);
            return (
              <label key={name} className="text-xs text-zinc-400">
                {name === "serviceId"
                  ? "service"
                  : name === "commitHash"
                    ? "commit hash"
                    : name}
                {choices ? (
                  <select
                    {...register(name, {
                      onChange: () => {
                        if (name === "serviceId") setValue("deploymentId", "");
                      },
                    })}
                    className="input mt-1"
                  >
                    <option value="">Select</option>
                    {choices.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input {...register(name)} className="input mt-1" />
                )}
                <span className="text-red-400">{errors[name]?.message}</span>
              </label>
            );
          })}
          {kind === "incidents" && (
            <label className="text-xs text-zinc-400">
              deployment (optional)
              <select {...register("deploymentId")} className="input mt-1">
                <option value="">None</option>
                {linkable.data?.items.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.version} · {d.environment}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="btn self-end" disabled={save.isPending}>
            Add
          </button>
        </form>
      )}
      <div className="flex gap-2">
        <input
          aria-label="Search"
          placeholder="Search"
          className="input"
          onChange={(e) => filter("q", e.target.value)}
        />
        {statuses && (
          <select
            aria-label="Status"
            className="input !w-auto"
            onChange={(e) => filter("status", e.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
      </div>
      {list.isLoading && (
        <div className="h-24 animate-pulse rounded-lg bg-zinc-900" />
      )}
      {list.error && <p className="text-red-400">{errorText(list.error)}</p>}
      {list.data?.items.length === 0 && (
        <p className="panel text-sm text-zinc-500">Nothing found.</p>
      )}
      <ul className="divide-y divide-zinc-800">
        {list.data?.items.map((item) => (
          <li
            key={item._id}
            className="flex flex-wrap items-center gap-2 py-2 text-sm"
          >
            <span className="mr-auto">
              <Link
                className="hover:text-indigo-400"
                to={`/${kind}/${item._id}`}
              >
                {item[title]}
              </Link>{" "}
              <span className="text-xs text-zinc-500">
                {[item.serviceId && nameOf(item.serviceId), item.environment]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {[item.severity, item.status].filter(Boolean).map((v) => (
              <span key={v} className={"badge " + v}>
                {v.replace("_", " ")}
              </span>
            ))}
            {(kind === "deployments"
              ? (next[item.status] ?? [])
              : kind === "incidents" && item.status !== "resolved"
                ? statuses.filter((s) => s !== item.status)
                : []
            ).map((s) => (
              <button
                key={s}
                className="ghost"
                disabled={save.isPending}
                onClick={() => setStatus(item, s)}
              >
                {s}
              </button>
            ))}
            {kind === "services" && (
              <button
                className="ghost"
                onClick={() =>
                  setDialog({
                    text: `Archive ${item.name}?`,
                    request: {
                      method: "patch",
                      url: `/services/${item._id}/archive`,
                    },
                  })
                }
              >
                Archive
              </button>
            )}
          </li>
        ))}
      </ul>
      {list.data && (
        <div className="flex items-center gap-2 text-xs">
          <button
            className="ghost"
            disabled={filters.page === 1}
            onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
          >
            Previous
          </button>
          Page {filters.page}
          <button
            className="ghost"
            disabled={filters.page * list.data.limit >= list.data.total}
            onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
          >
            Next
          </button>
        </div>
      )}
      {dialog && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 grid place-items-center bg-black/60 p-4"
        >
          <div className="panel w-full max-w-sm space-y-3 bg-zinc-950">
            <p className="text-sm">{dialog.text}</p>
            {dialog.needsSummary && (
              <textarea
                aria-label="Resolution summary"
                placeholder="Resolution summary (min 5 characters)"
                className="input"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            )}
            <div className="flex justify-end gap-2">
              <button
                className="ghost"
                onClick={() => {
                  setDialog(null);
                  setSummary("");
                }}
              >
                Cancel
              </button>
              <button
                className="btn"
                disabled={
                  save.isPending ||
                  (dialog.needsSummary && summary.trim().length < 5)
                }
                onClick={() =>
                  save.mutate({
                    ...dialog.request,
                    body: dialog.needsSummary
                      ? { ...dialog.request.body, resolutionSummary: summary }
                      : dialog.request.body,
                  })
                }
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
