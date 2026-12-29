import { Printer, ShieldCheck } from "lucide-react";
import "./AutomaticPrint.css";

export default function PrintPortal() {
  return <main className="ap-page">
    <section className="ap-card ap-paused">
      <Printer />
      <span className="ap-kicker">BABA'S CYBER CAFE · PRINT DESK</span>
      <h1>Customer online print checkout is retired</h1>
      <p>Customer printing is paid directly at the shop counter using cash or the shop's own UPI. Scan the QR code displayed by your participating print shop to upload a document and receive a queue token.</p>
      <p><ShieldCheck size={16}/> Razorpay is reserved exclusively for shop-owner SaaS subscriptions.</p>
      <a href="/partner" className="ap-button">Shop owner login</a>
    </section>
  </main>;
}
