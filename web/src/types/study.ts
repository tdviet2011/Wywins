// Kiểu dữ liệu của bàn học nhóm (khớp JSON server trả về từ /api/study).
export interface StudyMember { userId: string; name: string; title: string; role: string; me: boolean; online: boolean; joinedAt: string }
export interface StudyTable {
  id: string; name: string; courseId: string | null; courseCode: string | null; courseTitle: string | null;
  ownerId: string; capacity: number; createdAt: string; members: StudyMember[]; onlineCount: number; joined: boolean; ageSec: number; pendingRequests: { id: number; name: string; title: string; unit: string }[]; memberCount: number; locked: boolean;
}
