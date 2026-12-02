import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { LoeDevelopmentEntrance } from "./LoeDevelopmentEntrance";
import styles from "./loe-entrance.module.css";

export const dynamic = "force-dynamic";

/**
 * Synthetic fixtures only.
 * Production must resolve institution identity from an authorized invitation.
 */
const previews = [
  { id: "asset-01", organization: "Lifestyle Mining Pty Ltd" },
  { id: "asset-02", organization: "Komaas Group of Companies Pty Ltd" },
  { id: "asset-03", organization: "Amsi Africa Investment Pty Ltd" },
  { id: "asset-04", organization: "Komaas Africa Development Private Limited" },
  { id: "asset-05", organization: "Bujumbura Mining Investment Limited" },
] as const;

export default async function FrenchWardLoePage({
  searchParams,
}: {
  searchParams: Promise<{ study?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();

  const params = await searchParams;
  const selected = previews.find(
    item => item.id === (params.study ?? "asset-01")
  );

  if (!selected) notFound();

  return <main className={styles.page}>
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
      </div>

      <details className={styles.preview}>
        <summary>Development controls · Select institution</summary>
        <span>No live access grant or submission authority.</span>
        <nav aria-label="Institutional preview selection">
          {previews.map(item =>
            <Link
              key={item.id}
              href={`/french-ward/loe-intake?study=${item.id}`}
              aria-current={selected.id === item.id ? "page" : undefined}
            >
              {item.organization}
            </Link>
          )}
        </nav>
      </details>

      <LoeDevelopmentEntrance
        key={selected.id}
        context={{
          ...selected,
          commodity: "Diamonds",
          coordinationSource: "Komaas Network",
          partnership: "the partnership between French-Ward, Inc. and King Komana of the Komaas Network",
          indicatedQuantity: 1000,
        }}
      />

      <footer className={styles.footer}>
        <Link href="/chambers/rehearsal/komaas">
          Return to Komaas coordination study
        </Link>
        <span>French-Ward · Commercial Intake</span>
      </footer>
    </div>
  </main>;
}
