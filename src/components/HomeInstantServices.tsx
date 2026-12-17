import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, CarFront, CreditCard, FileCheck2, IdCard, LoaderCircle, Vote, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { callFunction } from "../lib/supabase";
import "./HomeInstantServices.css";

type InstantService = {
  slug: string;
  name: string;
  description: string;
  customer_price: number | null;
  is_enabled: boolean; authorization_verified?: boolean;
  is_featured?: boolean;
  sort_order?: number;
};

type CatalogResponse = { services?: InstantService[] };

const iconFor = (slug: string) => {
  if (slug.includes("voter")) return Vote;
  if (slug.includes("vehicle") || slug.includes("vahan") || slug.includes("rc")) return CarFront;
  if (slug.includes("pan") || slug.includes("aadhaar")) return CreditCard;
  if (slug.includes("licence") || slug.includes("license")) return IdCard;
  return FileCheck2;
};

const formatPrice = (price: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(price);

export default function HomeInstantServices() {
  const [services, setServices] = useState<InstantService[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    callFunction<CatalogResponse>("instant-api-gateway", { action: "catalog" })
      .then(response => {
        if (!active) return;
        const enabled = Array.isArray(response.services)
          ? response.services
              .sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || (a.sort_order ?? 999) - (b.sort_order ?? 999))
          : [];
        setServices(enabled);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const featured = useMemo(() => services.slice(0, 6), [services]);

  return (
    <section className="home-instant" aria-labelledby="home-instant-title">
      <div className="home-instant-heading">
        <div>
          <span className="home-instant-eyebrow"><Zap size={13}/> INSTANT DIGITAL SERVICES</span>
          <h2 id="home-instant-title">Popular services. <em>Ready when you are.</em></h2>
          <p>Choose a service, see the customer price upfront and continue through secure checkout.</p>
        </div>
        <Link className="home-instant-all" to="/instant-services">View all instant services <ArrowRight size={16}/></Link>
      </div>

      {loading && (
        <div className="home-instant-state" role="status">
          <LoaderCircle className="home-instant-spin" size={18}/> Loading available services…
        </div>
      )}
      {!loading && unavailable && (
        <div className="home-instant-state" role="status">
          The live service catalogue is temporarily unavailable. You can still open the full service page or contact our team.
          <Link to="/instant-services">Open instant services <ArrowRight size={15}/></Link>
        </div>
      )}
      {!loading && !unavailable && featured.length === 0 && (
        <div className="home-instant-state" role="status">
          No instant services are currently enabled. Please check again later.
          <Link to="/instant-services">View service updates <ArrowRight size={15}/></Link>
        </div>
      )}
      {!loading && !unavailable && featured.length > 0 && (
        <div className="home-instant-grid">
          {featured.map((service, index) => {
            const Icon = iconFor(service.slug);
            return (
              <article className="home-instant-card" key={service.slug}>
                <div className="home-instant-card-top">
                  <span className="home-instant-icon"><Icon size={21}/></span>
                  {service.is_featured && index < 3 && <span className="home-instant-popular"><BadgeCheck size={12}/> POPULAR</span>}
                </div>
                <h3>{service.name}</h3>
                <p>{!service.is_enabled || !service.authorization_verified ? "This service is being prepared and is not yet available for customer checkout." : service.slug === "pan-details" ? "Check the service information and provide the required details to continue." : service.slug === "learner-licence-pdf" ? "Request a Learner Licence document lookup where this service is available." : service.description}</p>
                {service.is_enabled && service.authorization_verified ? <><div className="home-instant-price"><small>Checkout</small><strong>Price before payment</strong></div><span className="home-instant-delivery">Digital result after successful processing</span><Link to={`/instant-services?service=${encodeURIComponent(service.slug)}`} className="home-instant-cta" aria-label={`Continue to ${service.name}`}>Continue <ArrowRight size={15}/></Link></> : <><div className="home-instant-price"><small>Service status</small><strong>Coming Soon</strong></div><span className="home-instant-delivery">Not yet available for checkout</span><span className="home-instant-cta home-instant-disabled" aria-disabled="true">Coming Soon</span></>}
              </article>
            );
          })}
        </div>
      )}
      <div className="home-instant-trust"><BadgeCheck size={15}/> Secure checkout · Clear pricing · Private result access <span>Independent digital assistance — not a government website.</span></div>
    </section>
  );
}
