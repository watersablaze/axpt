import { recipientDropPost } from "@/domains/institutions/french-ward/document-drop/recipient-route";
export const runtime="nodejs";
export const maxDuration=300;
export async function POST(request:Request){return recipientDropPost(request,"AXPT_INSTITUTIONAL");}
