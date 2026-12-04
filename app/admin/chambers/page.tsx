import Link from "next/link";
import { requireChambersAdministrator } from "./requireChambersAdministrator";
import styles from "./chambers.module.css";

const chambers = [{
  name: "Komaas Chamber",
  institutions: "Komaas Group of Companies · French-Ward, Inc.",
  href: "/admin/chambers/komaas",
}];

export default async function ChambersAdminPage() {
  await requireChambersAdministrator();
  return <section className={styles.workspace}>
    <header className={styles.heading}>
      <h1>Chamber portfolio</h1>
      <p>Manage institutional participation, governing documents and presentation review.</p>
    </header>
    <ul className={styles.portfolio} aria-label="Established Chambers">
      {chambers.map(chamber => <li key={chamber.href}>
        <h2>{chamber.name}</h2><p>{chamber.institutions}</p>
        <Link className={styles.actionLink} href={chamber.href}>Manage Chamber <span aria-hidden="true">↗</span></Link>
      </li>)}
    </ul>
  </section>;
}
