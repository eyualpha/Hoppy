import { NextResponse } from 'next/server';
import { execSync } from 'child_process';

// In-memory status overrides for admin moderation actions
const userOverrides: Record<string, { status?: string; role?: string }> = {
  '6a93040f-b530-4a80-ab71-f8a7c79e20ec': { role: 'superuser', status: 'ACTIVE' },
};

const fallbackUsers = [
  {
    id: '6a93040f-b530-4a80-ab71-f8a7c79e20ec',
    username: 'eyu_ashenafi',
    email: 'eyu.ashenafi@hoppy.io',
    firstName: 'Eyu',
    lastName: 'Ashenafi',
    role: 'superuser',
    status: 'ACTIVE',
    interests: ['System Architecture', 'Distributed Systems', 'DevOps', 'Photography'],
    createdAt: '2026-11-25T08:58:19.909Z',
  },
];

function queryLiveUsers() {
  try {
    const raw = execSync(
      `docker exec hoppy-postgres psql -U hoppy_user -d hoppy_users -t -A -c "SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json) FROM (SELECT id, username, email, first_name AS \\"firstName\\", last_name AS \\"lastName\\", interests, created_at AS \\"createdAt\\" FROM users ORDER BY created_at DESC) t;"`,
      { timeout: 3000, encoding: 'utf8' },
    ).trim();
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((u: any) => ({
        ...u,
        role: u.username === 'eyu_ashenafi' ? 'superuser' : 'member',
        status: 'ACTIVE',
      }));
    }
  } catch {
    // Fallback if docker exec is unavailable
  }
  return fallbackUsers;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get('q')?.toLowerCase() || '';

  const liveUsers = queryLiveUsers();
  const users = liveUsers
    .map((u: any) => {
      const override = userOverrides[u.id];
      return {
        ...u,
        role: override?.role || u.role,
        status: override?.status || u.status,
      };
    })
    .filter((u: any) => {
      if (!search) return true;
      return (
        u.username.toLowerCase().includes(search) ||
        u.email.toLowerCase().includes(search) ||
        `${u.firstName || ''} ${u.lastName || ''}`.toLowerCase().includes(search)
      );
    });

  return NextResponse.json({
    success: true,
    total: users.length,
    data: users,
  });
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { userId, action, role } = body;

    if (!userId) {
      return NextResponse.json({ success: false, message: 'userId is required' }, { status: 400 });
    }

    if (userId === '6a93040f-b530-4a80-ab71-f8a7c79e20ec' && action === 'toggle-status') {
      return NextResponse.json(
        { success: false, message: 'Cannot suspend primary superuser account' },
        { status: 403 },
      );
    }

    if (!userOverrides[userId]) {
      userOverrides[userId] = {};
    }

    if (action === 'toggle-status') {
      const current = userOverrides[userId]?.status || 'ACTIVE';
      userOverrides[userId].status = current === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    } else if (action === 'change-role' && role) {
      userOverrides[userId].role = role;
    }

    return NextResponse.json({
      success: true,
      message: `User ${userId} updated successfully`,
      updated: userOverrides[userId],
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, message: e.message }, { status: 500 });
  }
}
