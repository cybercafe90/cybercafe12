import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownToLine, ArrowRight, BookOpen, Building2, FileSearch,
  Globe2, Layers3, Search, ShieldCheck, Zap,
} from "lucide-react";
import "./SitemapDashboard.css";

type SitemapEntry = { title: string; path: string; description: string };
type SitemapGroup = {
  title: string;
  description: string;
  color: string;
  icon: typeof Globe2;
  entries: SitemapEntry[];
};

const groups: SitemapGroup[] = [
  {
    title: "Main & information",
    description: "Learn about our service centre and find essential information.",
    color: "#147d55",
    icon: BookOpen,
    entries: [
      { title: "Home", path: "/", description: "BABA'S CYBER CAFE homepage." },
      { title: "About us", path: "/about", description: "Our business and service approach." },
      { title: "Service directory", path: "/services", description: "Browse the public service directory." },
      { title: "FAQs & help", path: "/faq", description: "Answers to common customer questions." },
      { title: "Contact", path: "/contact", description: "Contact our Srinagar service desk." },
      { title: "Privacy policy", path: "/privacy", description: "How customer information is handled." },
      { title: "Terms & conditions", path: "/terms", description: "Website and service terms." },
    ].filter((entry) => entry.path !== "/services"),
  },
  {
    title: "Department directory",
    description: "Explore assistance by department and service area.",
    color: "#2876b9",
    icon: Building2,
    entries: [
      { title: "All departments", path: "/services", description: "Open the complete service directory." },
      { title: "Insurance services", path: "/services/insurance", description: "Insurance-related assistance." },
      { title: "Revenue services", path: "/services/revenue", description: "Revenue and certificate services." },
      { title: "Srinagar Municipal Corporation", path: "/services/smc", description: "SMC-related service assistance." },
      { title: "Labour services", path: "/services/labour", description: "Labour and employment services." },
      { title: "Handloom services", path: "/services/handloom", description: "Handloom and handicraft assistance." },
      { title: "RTO & transport", path: "/services/rto", description: "Transport and vehicle services." },
      { title: "Central services", path: "/services/central", description: "Central government service assistance." },
    ],
  },
  {
    title: "Instant digital services",
    description: "Online services with secure checkout and digital delivery.",
    color: "#a46b12",
    icon: Zap,
    entries: [
      { title: "Instant services", path: "/instant-services", description: "Browse available instant digital services." },
    ],
  },
  {
    title: "Customer services",
    description: "Useful portals for insurance, printing, challans and support.",
    color: "#7655a6",
    icon: Layers3,
    entries: [
      { title: "Insurance portal", path: "/insurance", description: "Motor insurance quotation and assistance." },
      { title: "Print portal", path: "/print", description: "Prepare and manage document print requests." },
      { title: "Traffic challan", path: "/challan", description: "Access traffic challan assistance." },
      { title: "Grievance redressal", path: "/grievance", description: "Submit or follow up on a grievance." },
      { title: "Customer feedback", path: "/feedback", description: "Share feedback about your experience." },
    ],
  },
];

const totalPages = groups.reduce((sum, group) => sum + group.entries.length, 0);

export default function SitemapDashboard() {
  const [query, setQuery] = useState("");
  const filteredGroups = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return groups;
    return groups.map((group) => ({
      ...group,
      entries: group.entries.filter((entry) =>
        [entry.title, entry.path, entry.description, group.title].some((value) =>
          value.toLocaleLowerCase().includes(term),
        ),
      ),
    })).filter((group) => group.entries.length > 0);
  }, [query]);
  const filteredCount = filteredGroups.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <main className="sitemap-page">
      <section className="sitemap-hero">
        <div className="sitemap-hero-orb sitemap-hero-orb-one" aria-hidden="true" />
        <div className="sitemap-hero-orb sitemap-hero-orb-two" aria-hidden="true" />
        <div className="sitemap-hero-content">
          <span className="sitemap-eyebrow"><ShieldCheck size={14} /> BABA'S CYBER CAFE · WEBSITE DIRECTORY</span>
          <h1>Everything, <em>in one place.</em></h1>
          <p>Explore our website structure, browse service departments and jump directly to the page you need.</p>
          <a className="sitemap-xml-link" href="/sitemap.php">
            <ArrowDownToLine size={16} /> View XML sitemap <span>For search engines</span>
          </a>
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
          <div><strong>{groups.length}</strong><span>Website sections</span></div>
        </article>
        <article className="sitemap-stat-card">
          <span className="sitemap-stat-icon"><Layers3 size={19}/></span>
          <div><strong>{groups[1].entries.length - 1}</strong><span>Department categories</span></div>
        </article>
        <article className="sitemap-stat-card">
          <span className="sitemap-stat-icon"><ShieldCheck size={19}/></span>
          <div><strong>Public</strong><span>Allowlisted URLs only</span></div>
        </article>
      </section>

      <section className="sitemap-analytics" aria-labelledby="sitemap-chart-title">
        <div className="sitemap-section-heading">
          <div><span className="sitemap-section-kicker">AT A GLANCE</span><h2 id="sitemap-chart-title">Website structure</h2></div>
          <span className="sitemap-chart-total">{totalPages} indexed sitemap entries</span>
        </div>
        <div className="sitemap-chart-panel">
          <div className="sitemap-chart" role="img" aria-label={groups.map((group) => group.title + ": " + group.entries.length + " pages").join("; ")}>
            {groups.map((group) => {
              const Icon = group.icon;
              const percent = (group.entries.length / totalPages) * 100;
              return (
                <div className="sitemap-chart-row" key={group.title}>
                  <div className="sitemap-chart-label"><span style={{ backgroundColor: group.color }}><Icon size={15}/></span><b>{group.title}</b><strong>{group.entries.length}</strong></div>
                  <div className="sitemap-chart-track"><span style={{ width: percent + "%", backgroundColor: group.color }} /></div>
                  <small>{Math.round(percent)}%</small>
                </div>
              );
            })}
          </div>
          <div className="sitemap-chart-note"><span className="sitemap-chart-dot" /> Distribution of public URLs by website section</div>
        </div>
      </section>

      <section className="sitemap-directory" aria-labelledby="sitemap-directory-title">
        <div className="sitemap-section-heading sitemap-directory-heading">
          <div><span className="sitemap-section-kicker">FIND YOUR WAY</span><h2 id="sitemap-directory-title">Explore all pages</h2><p>Choose a section or search for a specific page.</p></div>
          <label className="sitemap-search"><Search size={18}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search pages or departments…" aria-label="Search sitemap pages"/>{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search">Clear</button>}</label>
        </div>
        <div className="sitemap-groups">
          {filteredGroups.map((group) => {
            const Icon = group.icon;
            return (
              <section className="sitemap-group" key={group.title}>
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
          {filteredCount === 0 && <div className="sitemap-no-results"><Search size={24}/><b>No matching pages</b><span>Try another page name or department.</span></div>}
        </div>
        <p className="sitemap-directory-footnote">This directory lists public website pages only. Private dashboards, payment flows and administrative routes are intentionally excluded.</p>
      </section>
    </main>
  );
}
