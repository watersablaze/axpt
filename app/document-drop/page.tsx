import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { institutionalDropEnabled } from "@/domains/institutions/french-ward/document-drop/contract";
import DropClient from "../french-ward/drop/DropClient";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"AXPT | Institutional Document Reception",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){if(!institutionalDropEnabled())notFound();return <DropClient institutional/>;}
