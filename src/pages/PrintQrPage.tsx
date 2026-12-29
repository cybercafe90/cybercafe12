import { useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, Printer, ShieldCheck } from "lucide-react";
import "./PrintQrPage.css";

export default function PrintQrPage() {
  const [copied, setCopied] = useState(false);
  const customerUrl = useMemo(() => "https://babacybercafe.in/print", []);
  const qrImage = useMemo(
    () => "https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=16&data=" + encodeURIComponent(customerUrl),
    [customerUrl],
  );

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(customerUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="print-qr-page">
      <section className="print-qr-card">
        <div className="print-qr-brand"><span><Printer size={21}/></span>BABA'S CYBER CAFE · DIGITAL PRINT DESK</div>
        <h1>Customer printing <em>QR code</em></h1>
        <p className="print-qr-lead">Scan this code using any phone camera. Customers can upload a PDF using their own mobile data; they do not need your shop Wi-Fi or a printing app.</p>
        <div className="print-qr-layout">
          <div>
            <ol>
              <li>Scan the QR code.</li>
              <li>Upload a PDF and choose print settings.</li>
              <li>Review the estimate and complete payment.</li>
              <li>Collect the printout at the counter.</li>
            </ol>
            <div className="print-qr-actions">
              <button type="button" onClick={() => window.print()}><Printer size={16}/> Print QR poster</button>
              <button type="button" className="secondary" onClick={() => void copyLink()}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? "Link copied" : "Copy customer link"}</button>
            </div>
            <p className="print-qr-privacy"><ShieldCheck size={15}/> Documents use the existing private print-jobs storage bucket and are removed after collection through the owner workflow.</p>
          </div>
          <div className="print-qr-image-wrap">
            <img src={qrImage} alt="QR code opening the BABA'S CYBER CAFE customer print portal" width="100%" height="auto"/>
            <strong>SCAN TO UPLOAD & PRINT</strong>
          </div>
        </div>
        <a className="print-qr-open" href={customerUrl} target="_blank" rel="noreferrer">Open customer print portal <ArrowUpRight size={15}/></a>
      </section>
    </main>
  );
}
