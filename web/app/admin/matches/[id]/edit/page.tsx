"use client";
import { use } from "react";
import MatchForm from "@/components/MatchForm";

export default function EditMatch({ params }: { params: Promise<{ id: string }> }) { const { id } = use(params); return <MatchForm eventId={id} />; }
