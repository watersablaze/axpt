import Link from "next/link";
import { requireChambersAdministrator } from "./requireChambersAdministrator";
import styles from "./chambers.module.css";

export default async function ChambersAdminPage() {
  await requireChambersAdministrator();
  return <section className={styles.workspace}>
    <h1>Chambers</h1>
    <Link href="/admin/chambers/komaas">Manage Komaas Chamber</Link>
  </section>;
}
