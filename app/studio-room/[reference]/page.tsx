import { notFound, redirect } from "next/navigation";
import { getPrincipal } from "@/domains/auth/getPrincipal";
import { findStudioRoom, roomLibrary, roomPath, roomReference } from "@/domains/instruments/studio-room/room";
import RoomView from "./RoomView";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function RecipientRoom({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  if (!roomReference.test(reference)) notFound();
  const principal = await getPrincipal();
  if (!principal?.email || !principal.userId) redirect("/login?next=" + encodeURIComponent(roomPath(reference)));
  const room = await findStudioRoom(reference);
  if (!room) notFound();
  const library = await roomLibrary(room, principal);
  if (!library) notFound();
  return <RoomView room={room} library={library} recipient />;
}
