import Link from "next/link";
import { atelierRegister, atelierWorkspace } from "@/domains/instruments/atelier/paths";
import styles from "../atelier.module.css";

export default function WorkspaceNavigation({ id, edition, overview = false }: {
  id: string; edition: number; overview?: boolean;
}) {
  const workspace = atelierWorkspace(id, edition);
  return (
    <nav className={styles.workspaceNav} aria-label="Instrument workspace">
      <Link href={atelierRegister}>Instrument Register</Link>
      <Link href={workspace} aria-current={overview ? "page" : undefined}>Edition {edition} workspace</Link>
      <Link href={workspace + "#publication"}>Publication</Link>
      <Link href={workspace + "#circulation"}>Circulation</Link>
    </nav>
  );
}
