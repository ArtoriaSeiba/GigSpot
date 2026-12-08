import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { GigSpotBrand } from "@/components/gigspot-brand";
import { AuthEntrance } from "@/components/auth-entrance";

export function AuthLayout({ title, description, children, registration = false }: {
  title: string; description?: string; children: ReactNode; registration?: boolean;
}) {

    return (
      <AuthEntrance className="front-shell front-login">
        <div className="front-login-wrap">
          <div className="front-login-brand"><GigSpotBrand href="/" /><Link href="/" className="front-login-back"><ArrowLeft aria-hidden="true" className="size-4" /> Home</Link></div>
          <div className="front-login-grid">
            <section className="front-login-main" aria-labelledby="auth-title">
              <header className="front-login-heading">
                <div>
                  <p className="front-kicker">Band workspace</p>
                  <h1 id="auth-title">{title}</h1>
                  {description && <p className="front-login-desc">{description}</p>}
                </div>
              </header>
              {children}
            </section>
            <aside className="front-login-art" aria-hidden="true">
              <p className="front-kicker">GigSpot &nbsp; / &nbsp; All access</p>
              <Image src="/soundcheck-art.svg" alt="" width={600} height={420} unoptimized />
              <div><p className="front-login-art-title">{registration ? "Start a band." : "Backstage."}</p><p>Gigs, setlists and rehearsals.</p></div>
            </aside>
          </div>
        </div>
      </AuthEntrance>
    );
}
