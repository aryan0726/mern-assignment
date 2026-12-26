import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { api, errorText } from "./api";
import Shell, { Brand } from "./Shell";
import Auth from "./Auth";
const Dashboard = lazy(() => import("./Dashboard"));
const Resource = lazy(() => import("./Resource"));
const detail = (name) =>
  lazy(() => import("./Details").then((m) => ({ default: m[name] })));
const details = {
  services: detail("ServiceDetails"),
  deployments: detail("DeploymentDetails"),
  incidents: detail("IncidentDetails"),
};
import "./index.css";

const Analytics = lazy(() =>
  import("./Insights").then((m) => ({ default: m.Analytics })),
);
const Activity = lazy(() =>
  import("./Insights").then((m) => ({ default: m.Activity })),
);
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
function App() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api("get", "/auth/me"),
  });
  if (me.isLoading)
    return <p className="p-8 text-sm text-zinc-500">Loading...</p>;
  if (me.error && me.error.response?.status !== 401)
    return <p className="p-8">{errorText(me.error)}</p>;
  if (!me.data || me.error)
    return (
      <div className="signin">
        <Brand />
        <Auth />
      </div>
    );
  const logout = () =>
    api("post", "/auth/logout")
      .then(() => {
        client.clear();
        location.assign("/");
      })
      .catch((e) => toast.error(errorText(e)));
  return (
    <Shell user={me.data} logout={logout}>
      <Suspense
        fallback={<div className="h-40 animate-pulse rounded-lg bg-zinc-900" />}
      >
        <Routes>
          {Object.entries(details).map(([k, Page]) => (
            <Route key={k} path={`/${k}/:id`} element={<Page />} />
          ))}
          <Route path="/" element={<Dashboard />} />
          {["services", "deployments", "incidents"].map((k) => (
            <Route
              key={k}
              path={`/${k}`}
              element={<Resource key={k} kind={k} />}
            />
          ))}
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Suspense>
    </Shell>
  );
}

createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    <Toaster theme="light" />
  </QueryClientProvider>,
);
