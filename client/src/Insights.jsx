import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Server, Rocket, TriangleAlert } from "lucide-react";
import { api, errorText } from "./api";

const icons = { service: Server, deployment: Rocket, incident: TriangleAlert };
const relative = (date) => {
  const minutes = Math.round((new Date(date) - Date.now()) / 60000);
  const [value, unit] =
    Math.abs(minutes) < 60
      ? [minutes, "minute"]
      : Math.abs(minutes) < 1440
        ? [Math.round(minutes / 60), "hour"]
        : [Math.round(minutes / 1440), "day"];
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(
    value,
    unit,
  );
};
const Skeleton = () => (
  <div className="h-24 animate-pulse rounded-lg bg-zinc-900" />
);
const Chart = ({ title, data }) => (
  <section className="panel">
    <h2 className="mb-2 text-sm font-medium">{title}</h2>
    {data.every((d) => !d.count) ? (
      <p className="text-sm text-zinc-500">No data in this period.</p>
    ) : (
      <div className="h-52">
        <ResponsiveContainer>
          <BarChart data={data}>
            <XAxis dataKey="label" fontSize={11} />
            <YAxis allowDecimals={false} fontSize={11} width={28} />
            <Tooltip
              cursor={{ fill: "#eae9fb" }}
              contentStyle={{
                background: "#ffffff",
                border: "1px solid #eae9fb",
              }}
            />
            <Bar dataKey="count" fill="#694be2" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    )}
  </section>
);

export function Analytics() {
  const [days, setDays] = useState(30);
  const { data, error } = useQuery({
    queryKey: ["overview", days],
    queryFn: () => api("get", "/analytics/overview", null, { days }),
  });
  if (error) return <p className="text-red-400">{errorText(error)}</p>;
  if (!data) return <Skeleton />;
  const counts = Object.fromEntries(data.daily.map((d) => [d.date, d.count]));
  // The API omits empty days; fill them so gaps are visible (UTC, like the API).
  const daily = Array.from({ length: days + 1 }, (_, i) =>
    new Date(Date.now() - (days - i) * 86400000).toISOString().slice(0, 10),
  ).map((date) => ({ label: date.slice(5), count: counts[date] ?? 0 }));
  const list = (keys, source) =>
    keys.map((label) => ({ label, count: source[label] ?? 0 }));
  const or = (v, format) => (v === null ? "No data" : format(v));
  return (
    <div className="space-y-4">
      <div className="flex justify-between">
        <h1 className="font-semibold">Analytics</h1>
        <select
          aria-label="Date range"
          className="input !w-auto"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              Last {d} days
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Success rate", or(data.successRate, (v) => `${v.toFixed(1)}%`)],
          ["Failed deployments", data.failedDeployments],
          [
            "Average duration",
            or(data.avgDurationMs, (v) => `${(v / 60000).toFixed(1)} min`),
          ],
          [
            "Mean time to resolve",
            or(data.mttrMs, (v) => `${(v / 3600000).toFixed(1)} h`),
          ],
        ].map(([k, v]) => (
          <div key={k} className="panel">
            <p className="text-xs text-zinc-500">{k}</p>
            <p className="text-xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <Chart title="Daily deployments (UTC)" data={daily} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Chart
          title="Deployment status"
          data={list(
            ["pending", "in_progress", "success", "failed", "cancelled"],
            data.byStatus,
          )}
        />
        <Chart
          title="Incident severity"
          data={list(["critical", "high", "medium", "low"], data.bySeverity)}
        />
      </div>
      <Chart
        title="Current service health"
        data={["healthy", "degraded", "down"].map((label) => ({
          label,
          count: data.health.filter((s) => s.state === label).length,
        }))}
      />
    </div>
  );
}

export function Events({ items }) {
  return (
    <ul className="divide-y divide-zinc-800">
      {items.map((a) => {
        const Icon = icons[a.resourceType] ?? Server;
        return (
          <li key={a._id} className="flex items-center gap-3 py-2 text-sm">
            <Icon size={15} className="text-indigo-400" />
            <Link
              to={`/${a.resourceType}s/${a.resourceId}`}
              className="mr-auto hover:text-indigo-400"
            >
              {a.action}
            </Link>
            <time
              dateTime={a.createdAt}
              className="text-right text-xs text-zinc-500"
            >
              {relative(a.createdAt)}
              <br />
              {new Date(a.createdAt).toLocaleString()}
            </time>
          </li>
        );
      })}
    </ul>
  );
}

export function Activity() {
  const [params, setParams] = useState({ page: 1 });
  const { data, error } = useQuery({
    queryKey: ["activities", params],
    queryFn: () => api("get", "/activities", null, params),
  });
  return (
    <div className="space-y-4">
      <h1 className="font-semibold">Activity</h1>
      <input
        aria-label="Search activity"
        placeholder="Search actions"
        className="input"
        onChange={(e) => setParams({ page: 1, q: e.target.value || undefined })}
      />
      {error ? (
        <p className="text-red-400">{errorText(error)}</p>
      ) : !data ? (
        <Skeleton />
      ) : data.items.length === 0 ? (
        <p className="panel text-sm text-zinc-500">No activity found.</p>
      ) : (
        <Events items={data.items} />
      )}
      {data && (
        <div className="flex items-center gap-2 text-xs">
          <button
            className="ghost"
            disabled={params.page === 1}
            onClick={() => setParams({ ...params, page: params.page - 1 })}
          >
            Previous
          </button>
          Page {params.page}
          <button
            className="ghost"
            disabled={params.page * data.limit >= data.total}
            onClick={() => setParams({ ...params, page: params.page + 1 })}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
