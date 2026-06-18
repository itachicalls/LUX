import { NextResponse } from 'next/server';
import { getSmartFollowersData } from '@/lib/smartFollowers/serverResult';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q') ?? searchParams.get('handle') ?? '';
  const result = await getSmartFollowersData(q);
  if (!result.ok) {
    return NextResponse.json(result.body, { status: result.status });
  }
  return NextResponse.json(result.data);
}
