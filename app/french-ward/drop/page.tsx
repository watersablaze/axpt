import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dropEnabled } from "@/domains/institutions/french-ward/document-drop/contract";
import DropClient from "./DropClient";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"French-Ward | Document Drop",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){if(!dropEnabled())notFound();return <DropClient/>;}
