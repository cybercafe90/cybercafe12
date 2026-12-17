export type PublicPage = {
  title: string;
  path: string;
  description: string;
};

export type PublicPageGroup = {
  id: "main" | "departments" | "instant" | "customer";
  title: string;
  description: string;
  color: string;
  icon: "book" | "building" | "zap" | "layers";
  entries: PublicPage[];
};

/**
 * Public, indexable pages only. Keep private, payment, tracking and account
 * routes out of this registry. Both the HTML directory and XML sitemap use it.
 */
export const PUBLIC_PAGE_GROUPS: PublicPageGroup[] = [
  {
    id: "main",
    title: "Main & information",
    description: "Learn about our service centre and find essential information.",
    color: "#147d55",
    icon: "book",
    entries: [
      { title: "Home", path: "/", description: "BABA'S CYBER CAFE homepage." },
      { title: "About us", path: "/about", description: "Our business and service approach." },
      { title: "FAQs & help", path: "/faq", description: "Answers to common customer questions." },
      { title: "Contact", path: "/contact", description: "Contact our Srinagar service desk." },
      { title: "Privacy policy", path: "/privacy", description: "How customer information is handled." },
      { title: "Terms & conditions", path: "/terms", description: "Website and service terms." },
    ],
  },
  {
    id: "departments",
    title: "Department directory",
    description: "Explore assistance by department and service area.",
    color: "#2876b9",
    icon: "building",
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
    id: "instant",
    title: "Instant digital services",
    description: "Online services with secure checkout and digital delivery.",
    color: "#a46b12",
    icon: "zap",
    entries: [
      { title: "Instant services", path: "/instant-services", description: "Browse available instant digital services." },
    ],
  },
  {
    id: "customer",
    title: "Customer services",
    description: "Useful portals for insurance, printing, challans and support.",
    color: "#7655a6",
    icon: "layers",
    entries: [
      { title: "Insurance portal", path: "/insurance", description: "Motor insurance quotation and assistance." },
      { title: "Print portal", path: "/print", description: "Prepare and manage document print requests." },
      { title: "Traffic challan", path: "/challan", description: "Access traffic challan assistance." },
      { title: "Grievance redressal", path: "/grievance", description: "Submit or follow up on a grievance." },
      { title: "Customer feedback", path: "/feedback", description: "Share feedback about your experience." },
    ],
  },
];

export const PUBLIC_PAGE_PATHS = PUBLIC_PAGE_GROUPS.flatMap((group) =>
  group.entries.map((entry) => entry.path),
);
