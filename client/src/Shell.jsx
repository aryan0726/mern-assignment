import { useState, useEffect, useRef } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutGrid,
  Boxes,
  GitMerge,
  TriangleAlert,
  ChartNoAxesColumn,
  History,
  LogOut,
  Menu,
  Search,
  ChevronRight,
  X,
  PanelLeft,
} from "lucide-react";
import { api } from "./api";
const routes = [
  ["/", "Overview", LayoutGrid],
  ["/services", "Services", Boxes],
  ["/deployments", "Deployments", GitMerge],
  ["/incidents", "Incidents", TriangleAlert],
  ["/analytics", "Analytics", ChartNoAxesColumn],
  ["/activity", "Activity", History],
];
export function Brand() {
  return (
    <div className="brand">
      <svg width="31" height="31" viewBox="0 0 32 32" fill="currentColor">
        <path d="M1 10 16 2l15 8-15 8zM1 16l4-2.2L16 20l11-6.2 4 2.2-15 8zM1 22l4-2.2L16 26l11-6.2 4 2.2-15 8z" />
      </svg>
      DeployTrack
    </div>
  );
}
function Finder({ close }) {
  const ref = useRef(null),
    [q, set] = useState("");
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="p-5">
        <div className="line">
          <Search size={18} />
          <input
            autoFocus
            className="grow min-w-0 outline-none"
            placeholder="Search resources or pages"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          <button aria-label="Close" onClick={close}>
            <X size={17} />
          </button>
        </div>
        {routes
          .filter(([, n]) => n.toLowerCase().includes(q.toLowerCase()))
          .map(([path, n, I]) => (
            <Link className="row" key={path} onClick={close} to={path}>
              <I size={16} />
              {n}
            </Link>
          ))}
        {q.trim() &&
          routes
            .slice(1, 4)
            .map(([path, n]) => (
              <Results
                key={path}
                path={path}
                name={n}
                q={q.trim()}
                close={close}
              />
            ))}
      </div>
    </dialog>
  );
}
function Results({ path, name, q, close }) {
  const r = useQuery({
    queryKey: ["find", path, q],
    queryFn: () => api("get", path, null, { q, limit: 5 }),
  });
  return (
    <>
      <small className="caption">{name}</small>
      {r.data?.items.map((x) => (
        <Link
          className="row"
          key={x._id}
          to={path + "/" + x._id}
          onClick={close}
        >
          {x.name || x.title || x.version} {x.environment}
          <ChevronRight size={14} />
        </Link>
      ))}
      {!r.data?.items.length && (
        <small>
          {r.isLoading
            ? "Searching…"
            : r.error
              ? "Search unavailable"
              : "No matches"}
        </small>
      )}
    </>
  );
}
export default function Shell({ user, logout, children }) {
  const [open, show] = useState(false),
    [search, find] = useState(false);
  const { pathname } = useLocation();
  const current =
    routes.find(([path]) => path === "/" + pathname.split("/")[1]) || routes[0];
  useEffect(() => {
    window.scrollTo(0, 0);
    show(false);
    document.title = current[1] + " · DeployTrack";
  }, [pathname]);
  useEffect(() => {
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        find(true);
      }
      if (e.key === "Escape") show(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="shell">
      <aside className={open ? "expanded" : ""}>
        <Link to="/">
          <Brand />
        </Link>
        <nav>
          {routes.map(([to, name, I], i) => (
            <div key={to}>
              {(i === 0 || i === 4) && (
                <small className="caption">
                  {i ? "Insights" : "Workspace"}
                </small>
              )}
              <NavLink to={to} end={!i} onClick={() => show(false)}>
                <I size={18} />
                {name}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="account">
          <b>
            {user.name
              .split(" ")
              .map((s) => s[0])
              .join("")
              .slice(0, 2)}
          </b>
          <div>
            <strong>{user.name}</strong>
            <small title={user.email}>{user.email}</small>
          </div>
          <button title="Logout" aria-label="Logout" onClick={logout}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      {open && (
        <button
          className="shade"
          onClick={() => show(false)}
          aria-label="Dismiss menu"
        />
      )}
      <div className="work">
        <header>
          <button
            className="mobile"
            aria-label="Toggle menu"
            onClick={() => show(!open)}
          >
            <Menu size={20} />
          </button>
          <PanelLeft size={17} className="desktop" />
          <span>Workspace</span>
          <ChevronRight size={14} />
          <Link to={current[0]}>{current[1]}</Link>
          <button className="find" onClick={() => find(true)}>
            <Search size={15} />
            Search<kbd>Ctrl K</kbd>
          </button>
        </header>
        <main>{children}</main>
      </div>
      {search && <Finder close={() => find(false)} />}
    </div>
  );
}
