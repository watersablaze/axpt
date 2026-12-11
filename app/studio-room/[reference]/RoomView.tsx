import Link from "next/link";
import styles from "./room.module.css";
import type { AuthorizedPublication } from "@/domains/instruments/studio-room/projectRoomLibrary";
import type { StudioRoom } from "@/domains/instruments/studio-room/room";

export default function RoomView({ room, library, recipient = false }: { room: StudioRoom; library: AuthorizedPublication[]; recipient?: boolean }) {
  return <main className={recipient
      ? `${styles.room} ${styles.recipientRoom}`
      : styles.room}>
      {recipient && <div className={styles.roomIdentity}>
        <span>AXPT / I—STUDIO</span>
        <span>PRIVATE INSTITUTIONAL REVIEW</span>
      </div>}
      <div className={styles.roomContent}>
    <header className={styles.masthead}>
      <p>{room.originLabel} · Private Institutional Review</p>
      <h1>{room.title}</h1>
      <p>{room.reference} · {room.audienceLabel}</p>
      <p>Preliminary · Non-Binding</p>
      <p>{room.purpose}</p>
    </header>
    <section className={styles.library} aria-labelledby="room-library">
      <h2 id="room-library">Document Library</h2>
      {library.length > 0 ? <ol>{library.map((item, index) =>
        <li key={item.readerPath}>
        <span className={styles.sequence} aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <div>
        <Link href={item.readerPath + (recipient ? "?studioRoom=" + encodeURIComponent(room.reference) : "")}>{item.title}</Link>
        <p>{item.reference} · Edition {item.edition.padStart(2, "0")}</p>
        </div>
      </li>)}</ol> : <p>No publications are available to this reviewer.</p>}
    </section>
    </div>
  </main>;
}
