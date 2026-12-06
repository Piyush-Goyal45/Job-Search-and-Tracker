import { NextResponse } from "next/server";
import { newExtensionToken } from "@/lib/settings";
export async function POST() { return NextResponse.json({ token: await newExtensionToken() }); }
