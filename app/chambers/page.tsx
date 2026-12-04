import type { Metadata } from "next";
import styles from "./opening.module.css";

export const metadata: Metadata = {
  title: "Institutional Chambers · AXPT",
  description: "Dedicated institutional workspaces for shared coordination through AXPT.",
};

export default function ChambersOpeningPage() {
  return (
    <main className={styles.opening}>
      <section className={styles.intro}>
        <p className={styles.brand}>AXPT</p>
        <h1>Institutional<br />Chambers</h1>
        <p>Chambers give institutions a dedicated place to coordinate shared work, review matters and maintain a common record.</p>
        <p>Each institution retains its own identity and authority as it works alongside its partners.</p>
        <a href="mailto:connect@axpt.io">Connect with AXPT <span>connect@axpt.io</span></a>
      </section>
    </main>
  );
}
