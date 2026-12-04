import Image from "next/image";
import type { ReactNode } from "react";
import styles from "./loe-entrance.module.css";

export function LoeInstrument({ children, embedded = false }: { children: ReactNode; embedded?: boolean }) {
  return <div className={styles.page} data-embedded={embedded ? "true" : undefined}>
    <header className={styles.masthead}>
      <div className={styles.issuer}>
        <Image
          src="/FW/french-ward_V3.2.png"
          alt=""
          width={44}
          height={44}
        />
        <div>
          <strong>French-Ward, Inc.</strong>
          <small>Commercial Relations & Resource Development</small>
        </div>
      </div>
      <span>COMMERCIAL INSTRUMENT · V1 / 2026</span>
    </header>

    <div className={styles.content}>
      <div className={styles.hero}>
        <p>FRENCH-WARD / COMMERCIAL INTAKE</p>
        <h1>Letter of Expression</h1>
        <h2>Ethical Commercialization & Resource Development</h2>
        <p className={styles.coordination}>Coordinated through the Komaas Network</p>
      </div>

      {children}
    </div>
  </div>;
}
