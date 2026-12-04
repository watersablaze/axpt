import Image from "next/image";
import type { Metadata } from "next";
import { ChambersContact } from "./ChambersContact";
import styles from "./opening.module.css";

export const metadata: Metadata = {
  title: "Institutional Chambers · AXPT",
  description: "Dedicated institutional workspaces for shared coordination through AXPT.",
};

export default function ChambersOpeningPage() {
  return <main className={styles.opening}>
    <header className={styles.header}>
      <a href="/" className={styles.brand}>
        <Image src="/sigil/v4/axpt_sigil_V4_globe.png" alt="" width={42} height={42} />
        AXPT
      </a>
      <span>Institutional Chambers</span>
    </header>
    <section className={styles.hero} aria-labelledby="chambers-title">
      <div>
        <h1 id="chambers-title">Spaces for<br />shared vision.</h1>
        <p>Bring people, purpose and responsible initiatives into coordination.</p>
        <a href="#chambers-purpose">Explore Chambers <span aria-hidden="true">↓</span></a>
      </div>
      <div className={styles.assembly} aria-hidden="true">
        <div className={styles.foundation} />
        <div className={styles.frame} /><div className={styles.frame} />
        <div className={styles.frame} /><div className={styles.frame} />
        <div className={styles.axis} />
      </div>
    </section>
    <section id="chambers-purpose" className={styles.purpose}>
      <div>
        <h2>Distinct identities.<br />Coordinated work.</h2>
        <p>Chambers give institutions and their partners a dedicated place to develop relationships, coordinate initiatives and maintain a shared record. Each institution participates under its own identity and authority.</p>
      </div>
      <ChambersContact />
    </section>
  </main>;
}
