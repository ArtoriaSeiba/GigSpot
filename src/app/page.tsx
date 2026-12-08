import Link from "next/link";
import Image from "next/image";
import { ArrowRight, AudioLines, CalendarDays, Guitar, ListMusic, Menu, Users, Wallet, Wrench } from "lucide-react";
import { GigSpotBrand } from "@/components/gigspot-brand";

const features = [
  { Icon: CalendarDays, name: "Gig planning", detail: "Keep venue details, load-in times and the call sheet together." },
  { Icon: ListMusic, name: "Setlists", detail: "Build the running order and open it in Stage View." },
  { Icon: Guitar, name: "Rehearsal", detail: "Practice with the AR fretboard or tune up in your browser." },
  { Icon: Users, name: "Band members", detail: "Invite bandmates and keep track of who plays what." },
  { Icon: Wrench, name: "Gear", detail: "Track what you need and who’s bringing it." },
  { Icon: Wallet, name: "Finances", detail: "Record payouts and expenses after the show." },
];

const runSheet = [
  { time: "18:00", label: "Load in", note: "Gear and stage setup" },
  { time: "19:00", label: "Soundcheck", note: "Tune up and run the opening song" },
  { time: "20:30", label: "On stage", note: "Open the setlist in Stage View" },
];

export default function Home() {
  return (
    <div className="front-shell">
      <header className="front-top">
        <div className="front-container front-nav">
          <GigSpotBrand />
          <nav aria-label="Main navigation" className="front-nav-links">
            <a href="#features">Features</a>
            <a href="#workflow">Example gig</a>
          </nav>
          <div className="front-nav-actions">
            <Link className="front-sign-in" href="/login">Sign in</Link>
            <Link className="front-button front-button-primary front-nav-start" href="/register">Get started</Link>
            <details className="front-menu">
              <summary aria-label="Menu"><Menu aria-hidden="true" className="size-5" /></summary>
              <nav aria-label="Mobile navigation">
                <a href="#features">Features</a>
                <a href="#workflow">Example gig</a>
                <Link href="/register">Get started</Link>
              </nav>
            </details>
          </div>
        </div>
      </header>

      <main>
        <section className="front-container front-hero" aria-labelledby="front-title">
          <div className="front-hero-copy">
            <p className="front-kicker"><AudioLines aria-hidden="true" className="size-4" /> Band workspace</p>
            <h1 id="front-title">Less group chat.<br /><span>More soundcheck.</span></h1>
            <p className="front-lede">Plan the gig, share the setlist, and get everyone to the stage on time.</p>
            <div className="front-hero-actions">
              <Link href="/register" className="front-button front-button-primary">Get started <ArrowRight aria-hidden="true" className="size-4" /></Link>
            </div>
          </div>
          <figure className="front-show-card" id="workflow">
            <div className="front-illustration">
              <span className="front-art-index" aria-hidden="true">GS / 01</span>
              <Image src="/soundcheck-art.svg" alt="" width={600} height={420} priority unoptimized />
            </div>
            <figcaption><span>Sample call sheet</span><span>Show day</span></figcaption>
            <ol className="front-sheet">
              {runSheet.map(({ time, label, note }) => (
                <li key={time}><time dateTime={time}>{time}</time><span><strong>{label}</strong><small>{note}</small></span></li>
              ))}
            </ol>
          </figure>
        </section>

        <section id="features" className="front-features">
          <div className="front-container">
            <p className="front-kicker">Inside GigSpot</p>
            <h2>What the band needs.<br />All in one place.</h2>
            <ul className="front-feature-list">
              {features.map(({ Icon, name, detail }) => (
                <li key={name}><Icon aria-hidden="true" className="size-5" /><div><h3>{name}</h3><p>{detail}</p></div></li>
              ))}
            </ul>
          </div>
        </section>

        <section id="in-practice" className="front-container front-outro">
          <div><p className="front-kicker">Next up</p><h2>Get the band together.</h2></div>
          <Link href="/register" className="front-button front-button-primary">Create an account <ArrowRight aria-hidden="true" className="size-4" /></Link>
        </section>
      </main>

      <footer className="front-footer">
        <div className="front-container"><GigSpotBrand /><div><a href="https://getsongbpm.com/">Tempo data by GetSongBPM</a><a href="/data-sources.html">Data sources</a></div><p>© 2026 GigSpot</p></div>
      </footer>
    </div>
  );
}
