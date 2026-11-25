import { NextResponse } from 'next/server';

// In-memory status map for demo/admin operations (active, suspended, roles)
const userOverrides: Record<string, { status?: string; role?: string }> = {
  '6a93040f-b530-4a80-ab71-f8a7c79e20ec': { role: 'superuser', status: 'ACTIVE' },
};

const initialUsers = [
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
  {
    id: 'e686fca3-ef9b-4153-a34f-82cab8d25623',
    username: 'sarah_c',
    email: 'sarah.connor@example.com',
    firstName: 'Sarah',
    lastName: 'Connor',
    role: 'member',
    status: 'ACTIVE',
    interests: ['Robotics', 'Outdoor Activities', 'Martial Arts'],
    createdAt: '2026-11-25T08:58:48.169Z',
  },
  {
    id: 'bc752c3e-cf83-4499-afd9-fe595fc0ede2',
    username: 'alex_dev',
    email: 'alex.dev@example.com',
    firstName: 'Alex',
    lastName: 'Rivera',
    role: 'member',
    status: 'ACTIVE',
    interests: ['Coffee Brewing', 'Photography', 'TypeScript'],
    createdAt: '2026-11-25T08:58:48.575Z',
  },
  {
    id: 'dd3f7ac8-16fc-4d68-b525-0f9a41f6630a',
    username: 'marcus_a',
    email: 'marcus.a@example.com',
    firstName: 'Marcus',
    lastName: 'Aurelius',
    role: 'member',
    status: 'ACTIVE',
    interests: ['Trail Running', 'Reading', 'Meditation'],
    createdAt: '2026-11-25T08:58:48.986Z',
  },
  {
    id: '6bce4d46-c73b-4db4-a0a1-88fe845b65a4',
    username: 'elena_r',
    email: 'elena.r@example.com',
    firstName: 'Elena',
    lastName: 'Rostova',
    role: 'moderator',
    status: 'ACTIVE',
    interests: ['Pottery', 'Urban Gardening', 'Watercolor Painting'],
    createdAt: '2026-11-25T08:58:49.398Z',
  },
];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get('q')?.toLowerCase() || '';

  const users = initialUsers.map((u) => {
    const override = userOverrides[u.id];
    return {
      ...u,
      role: override?.role || u.role,
      status: override?.status || u.status,
    };
  }).filter((u) => {
    if (!search) return true;
    return (
      u.username.toLowerCase().includes(search) ||
      u.email.toLowerCase().includes(search) ||
      `${u.firstName} ${u.lastName}`.toLowerCase().includes(search)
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

    if (userId === '6a93040f-b530-4a80-ab71-f8a7c79e20ec' && action === 'suspend') {
      return NextResponse.json({ success: false, message: 'Cannot suspend primary superuser account' }, { status: 403 });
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
