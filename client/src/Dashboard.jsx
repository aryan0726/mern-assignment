import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import {
  CheckCircle2,
  GitMerge,
  Timer,
  TriangleAlert,
  Plus,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Box,
  Globe,
  Shield,
  Mail,
  ShoppingBag,
  CreditCard,
  Package,
} from "lucide-react";
import { api, errorText } from "./api";
import { Events } from "./Insights";

const day = 86400000;
function Trend({ data, days }) {
  const daily = Object.fromEntries(data.daily.map((x) => [x.date, x.count]));
  const today = new Date().toISOString().slice(0, 10);
  const start = new Date(today).getTime() - days * day;
  let total = 0;
  const rows = Array.from({ length: days + 1 }, (_, i) => {
    const date = new Date(start + i * day);
    const n = daily[date.toISOString().slice(0, 10)] || 0;
    total += n;
    return {
      label: date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
      total,
      n,
    };
  });
  return (
    <div className="trend">
      {total === 0 ? (
        <p>No deployments in this period.</p>
      ) : (
        <ResponsiveContainer>
          <AreaChart
            data={rows}
            margin={{ top: 12, right: 20, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id="ink" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#7655f5" stopOpacity=".32" />
                <stop offset="100%" stopColor="#7655f5" stopOpacity=".015" />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="4 4"
              vertical={false}
              stroke="#e4e5ec"
            />
            <XAxis
              dataKey="label"
              minTickGap={29}
              tickMargin={10}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              allowDecimals={false}
              width={37}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="tip">
                    {payload[0].payload.label} UTC
                    <br />
                    {payload[0].payload.n} recorded · {payload[0].value} total
                  </div>
                ) : null
              }
            />
            <Area
              dataKey="total"
              strokeWidth={2.6}
              stroke="#6747e8"
              fill="url(#ink)"
              type="monotone"
              isAnimationActive={false}
              dot={({ cx, cy, index }) =>
                index === days ? (
                  <circle
                    key={index}
                    cx={cx}
                    cy={cy}
                    r="5"
                    fill="#6747e8"
                    stroke="white"
                    strokeWidth="2"
                  />
                ) : (
                  <g key={index} />
                )
              }
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
function useList(kind, params = { limit: 5 }) {
  return useQuery({
    queryKey: ["home", kind, params],
    queryFn: () => api("get", "/" + kind, null, params),
  });
}
function Heading({ children, path }) {
  return (
    <div className="head">
      <h2>{children}</h2>
      <Link to={"/" + path}>
        View all <ArrowUpRight size={14} />
      </Link>
    </div>
  );
}
function Badge({ value }) {
  return <span className={"badge " + value}>{value.replace("_", " ")}</span>;
}
function ServiceIcon({ name }) {
  const I =
    {
      api: Globe,
      auth: Shield,
      notification: Mail,
      order: ShoppingBag,
      payment: CreditCard,
      inventory: Package,
    }[name.split("-")[0]] || Box;
  return <I size={16} />;
}
function List({ query, children }) {
  return query.isLoading ? (
    "Loading…"
  ) : query.error ? (
    errorText(query.error)
  ) : query.data.items.length ? (
    children(query.data.items)
  ) : (
    <p className="p-5">No records yet.</p>
  );
}
export default function Dashboard() {
  const [days, set] = useState(30);
  const { data: d, error } = useQuery({
    queryKey: ["overview", days],
    queryFn: () => api("get", "/analytics/overview", null, { days }),
  });
  const deploy = useList("deployments"),
    events = useList("activities");
  const pending = useList("incidents", { status: "open", limit: 10 }),
    invest = useList("incidents", { status: "investigating", limit: 10 }),
    monitor = useList("incidents", { status: "monitoring", limit: 10 });
  if (error) return <p>{errorText(error)}</p>;
  if (!d) return <div className="panel animate-pulse h-64" />;
  const service = (id) => d.health.find((s) => s.id === id)?.name;
  const groups = [pending, invest, monitor];
  const incidents = groups
    .flatMap((r) => r.data?.items || [])
    .filter((i) => service(i.serviceId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4);

  const metrics = [
    [GitMerge, "Deployments", d.totalDeployments, "deployments"],
    [
      CheckCircle2,
      "Success rate",
      d.successRate == null ? "—" : d.successRate.toFixed(1) + "%",
      "analytics",
    ],
    [TriangleAlert, "Open incidents", d.openIncidents, "incidents"],
    [
      Timer,
      "Mean time to resolve",
      d.mttrMs == null ? "—" : (d.mttrMs / 3600000).toFixed(1) + " h",
      "analytics",
    ],
  ];
  return (
    <div className="home">
      <div className="titlebar">
        <h1>Overview</h1>
        <div className="line">
          <label className="range">
            <CalendarDays size={16} />
            <select
              aria-label="Date range"
              value={days}
              onChange={(e) => set(+e.target.value)}
            >
              {[7, 30, 90].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </select>
          </label>
          <Link to="/deployments?new=1" className="btn">
            <Plus size={17} />
            New deployment
          </Link>
        </div>
      </div>
      <div className="metrics">
        {metrics.map(([I, label, val, path]) => (
          <Link key={label} to={"/" + path}>
            <div className="line">
              <I size={17} />
              {label}
            </div>
            <strong>{val}</strong>
          </Link>
        ))}
      </div>
      <div className="spread">
        <section>
          <Heading path="analytics">Deployment trend</Heading>
          <div className="legend">
            <i />
            Cumulative deployments · UTC
          </div>
          <Trend days={days} data={d} />
        </section>
        <section>
          <Heading path="services">Service health</Heading>
          <div className="healthbar">
            {d.health.map((s) => (
              <i
                className={s.state}
                key={s.id}
                title={s.name + " · " + s.state}
              />
            ))}
          </div>
          <div className="health">
            {d.health.map((s) => (
              <Link className="row" key={s.id} to={"/services/" + s.id}>
                <ServiceIcon name={s.name} />
                <strong>{s.name}</strong>
                <Badge value={s.state} />
              </Link>
            ))}
            {!d.health.length && (
              <Link className="row" to="/services?new=1">
                Register your first service →
              </Link>
            )}
          </div>
        </section>
        <section>
          <Heading path="deployments">Recent deployments</Heading>
          <List query={deploy}>
            {(items) => (
              <div className="releaseList">
                <div className="release">
                  <span>Service</span>
                  <span>Version</span>
                  <span>Environment</span>
                  <span>Status</span>
                </div>
                {items.map((x) => (
                  <Link
                    className="release"
                    key={x._id}
                    to={"/deployments/" + x._id}
                  >
                    <strong>
                      {service(x.serviceId) || "Archived service"}
                    </strong>
                    <code>{x.version}</code>
                    <span>{x.environment}</span>
                    <Badge value={x.status} />
                  </Link>
                ))}
              </div>
            )}
          </List>
        </section>
        <section>
          <Heading path="incidents">Open incidents</Heading>
          {incidents.map((i) => (
            <Link key={i._id} to={"/incidents/" + i._id} className="issue">
              <TriangleAlert size={17} className={i.severity} />
              <div>
                <strong>{i.title}</strong>
                <small>
                  {service(i.serviceId)} · {i.status}
                </small>
              </div>
              <ChevronRight size={16} />
            </Link>
          ))}
          {!incidents.length && (
            <p className="px-5">
              {groups.some((g) => g.error)
                ? "Unable to load incidents"
                : groups.some((g) => g.isLoading)
                  ? "Loading…"
                  : d.openIncidents
                    ? "See all incidents for older records."
                    : "No open incidents"}
            </p>
          )}
          <Link className="report" to="/incidents?new=1">
            <Plus size={15} />
            Report incident
          </Link>
        </section>
      </div>
      <section>
        <Heading path="activity">Recent activity</Heading>
        <div className="px-5 pb-3">
          <List query={events}>{(items) => <Events items={items} />}</List>
        </div>
      </section>
    </div>
  );
}
