import Link from "next/link";
import styles from "./room.module.css";
import type { Principal } from "@/domains/auth/types";
import { findStudioRoom, roomLibrary, roomPath } from "@/domains/instruments/studio-room/room";

export default async function RoomReturn({ reference, readerPath, principal }: {
  reference?: string; readerPath: string; principal: Principal;
}) {
  if (typeof reference !== "string") return null;
  const room = await findStudioRoom(reference);
  if (!room || !(await roomLibrary(room, principal))?.some(item => item.readerPath === readerPath)) return null;
  return <nav className={styles.returnNavigation} aria-label="Studio Room navigation">
      <div className={styles.returnInner}>
        <span>AXPT / I—STUDIO</span>
        <Link className={styles.returnLink} href={roomPath(reference)}>
          <span aria-hidden="true">←</span>
          Return to Studio Room
        </Link>
      </div>
    </nav>;
}
