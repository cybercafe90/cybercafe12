import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownToLine, ArrowRight, BookOpen, Building2, FileSearch,
  Globe2, Layers3, Printer, Search, ShieldCheck, Zap, X,
  type LucideIcon,
} from "lucide-react";
import { PUBLIC_PAGE_GROUPS, type PublicPageGroup } from "../../shared/publicPages";
import "./SitemapDashboard.css";

const iconMap: Record<PublicPageGroup["icon"], LucideIcon> = {
  book: BookOpen,
  building: Building2,
  zap: Zap,
  layers: Layers3,
};

const totalPages = PUBLIC_PAGE_GROUPS.reduce((sum, group) => sum + group.entries.length, 0);
const departmentCount = PUBLIC_PAGE_GROUPS.find((group) => group.id === "departments")?.entries.length ?? 0;

export default function SitemapDashboard() {
  const [query, setQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState("all");

  const filteredGroups = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return PUBLIC_PAGE_GROUPS.map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => {
        const matchesGroup = activeGroup === "all" || group.id === activeGroup;
        const matchesQuery = !term || [entry.title, entry.path, entry.description, group.title]
          .some((value) => value.toLocaleLowerCase().includes(term));
        return matchesGroup && matchesQuery;
      }),
    })).filter((group) => group.entries.length > 0);
  }, [query, activeGroup]);

  const filteredCount = filteredGroups.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <main className="sitemap-page">
      <section className="sitemap-hero">
        <div className="sitemap-hero-orb sitemap-hero-orb-one" aria-hidden="true" />
        <div className="sitemap-hero-orb sitemap-hero-orb-two" aria-hidden="true" />
        <div className="sitemap-hero-content">
          <span className="sitemap-eyebrow"><ShieldCheck size={14} /> BABA'S CYBER CAFE · DIGITAL DIRECTORY</span>
          <h1>Every service.<br /><em>One clear direction.</em></h1>
          <p>Navigate our public website, explore departments and reach the right digital service without searching through menus.</p>
          <div className="sitemap-hero-actions">
            <a className="sitemap-xml-link" href="/sitemap.php">
              <ArrowDownToLine size={16} /> XML sitemap <span>Search engines</span>
            </a>
            <button className="sitemap-print-link" type="button" onClick={() => window.print()}>
              <Printer size={16} /> Print directory
            </button>
          </div>
        </div>
        <div className="sitemap-hero-art" aria-hidden="true">
          <div className="sitemap-art-ring ring-one" />
          <div className="sitemap-art-ring ring-two" />
          <div className="sitemap-art-core"><Globe2 size={54} strokeWidth={1.25} /></div>
          <span className="sitemap-art-node node-a"><Building2 size={18}/></span>
          <span className="sitemap-art-node node-b"><FileSearch size={18}/></span>
          <span className="sitemap-art-node node-c"><Zap size={18}/></span>
        </div>
      </section>

      <section className="sitemap-overview" aria-label="Website overview">
        <article className="sitemap-stat-card">
          <span className="sitemap-stat-icon"><Globe2 size={19}/></span>
          <div><strong>{totalPages}</strong><span>Public pages</span></div>
        </article>
        <article className="sitemap-stat-card">
          <span className="sitemap-stat-icon"><Building2 size={19}/></span>
          <div><strong>{PUBLIC_PAGE_GROUPS.length}</strong><span>Website sections</span></div>
        </article>
        <article className="sitemap-stat-card">
          <span className="sitemap-stat-icon"><Layers3 size={19}/></span>
          <div><strong>{departmentCount - 1}</strong><span>Department categories</span></div>
        </article>
        <article className="sitemap-stat-card">
          <span className="sitemap-stat-icon"><ShieldCheck size={19}/></span>
          <div><strong>Public only</strong><span>Private routes excluded</span></div>
        </article>
      </section>

      <section className="sitemap-analytics" aria-labelledby="sitemap-chart-title">
        <div className="sitemap-section-heading">
          <div><span className="sitemap-section-kicker">AT A GLANCE</span><h2 id="sitemap-chart-title">Website structure</h2></div>
          <span className="sitemap-chart-total">{totalPages} public URLs in the directory</span>
        </div>
        <div className="sitemap-chart-panel">
          <div className="sitemap-chart" role="img" aria-label={PUBLIC_PAGE_GROUPS.map((group) => group.title + ": " + group.entries.length + " pages").join("; ")}>
            {PUBLIC_PAGE_GROUPS.map((group) => {
              const Icon = iconMap[group.icon];
              const percent = (group.entries.length / totalPages) * 100;
              return (
                <div className="sitemap-chart-row" key={group.id}>
                  <div className="sitemap-chart-label">
                    <span style={{ backgroundColor: group.color }}><Icon size={15}/></span>
                    <b>{group.title}</b><strong>{group.entries.length}</strong>
                  </div>
                  <div className="sitemap-chart-track"><span style={{ width: percent + "%", backgroundColor: group.color }} /></div>
                  <small>{Math.round(percent)}%</small>
                </div>
              );
            })}
          </div>
          <div className="sitemap-chart-note"><span className="sitemap-chart-dot" /> Share of public pages by website section</div>
        </div>
      </section>

      <section className="sitemap-directory" aria-labelledby="sitemap-directory-title">
        <div className="sitemap-section-heading sitemap-directory-heading">
          <div><span className="sitemap-section-kicker">QUICK NAVIGATION</span><h2 id="sitemap-directory-title">Find the right page</h2><p>Search by service, department or website address.</p></div>
          <label className="sitemap-search">
            <Search size={18}/>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search pages or departments…" aria-label="Search sitemap pages"/>
            {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={15}/></button>}
          </label>
        </div>
        <div className="sitemap-filter-row" role="group" aria-label="Filter website sections">
          <button type="button" className={activeGroup === "all" ? "active" : ""} onClick={() => setActiveGroup("all")}>All pages <span>{totalPages}</span></button>
          {PUBLIC_PAGE_GROUPS.map((group) => (
            <button type="button" key={group.id} className={activeGroup === group.id ? "active" : ""} onClick={() => setActiveGroup(group.id)}>
              {group.title} <span>{group.entries.length}</span>
            </button>
          ))}
        </div>
        <p className="sitemap-result-count" aria-live="polite">Showing {filteredCount} of {totalPages} public pages</p>
        <div className="sitemap-groups">
          {filteredGroups.map((group) => {
            const Icon = iconMap[group.icon];
            return (
              <section className="sitemap-group" key={group.id}>
                <div className="sitemap-group-head">
                  <span className="sitemap-group-icon" style={{ color: group.color, backgroundColor: group.color + "14" }}><Icon size={20}/></span>
                  <div><h3>{group.title}</h3><p>{group.description}</p></div>
                  <span className="sitemap-group-count">{group.entries.length} {group.entries.length === 1 ? "page" : "pages"}</span>
                </div>
                <div className="sitemap-link-grid">
                  {group.entries.map((entry) => (
                    <Link className="sitemap-page-link" to={entry.path} key={entry.path}>
                      <span><b>{entry.title}</b><small>{entry.description}</small><code>{entry.path}</code></span>
                      <ArrowRight size={17}/>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
          {filteredCount === 0 && <div className="sitemap-no-results"><Search size={24}/><b>No matching pages</b><span>Try another page name or clear the selected section.</span><button type="button" onClick={() => { setQuery(""); setActiveGroup("all"); }}>Show all pages</button></div>}
        </div>
        <p className="sitemap-directory-footnote">This directory lists public website pages only. Private dashboards, payment flows, account pages and administrative routes are intentionally excluded.</p>
      </section>
    </main>
  );
}
