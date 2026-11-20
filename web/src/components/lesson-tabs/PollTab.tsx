/**
 * TAB "THĂM DÒ" dưới trình phát: giảng viên (xem thử) tạo/mở/đóng và xem kết quả; học viên bỏ phiếu.
 * Khác "quiz nhanh" của bàn học nhóm: thăm dò gắn với buổi học và lưu database.
 */
import type { LessonTab } from './index';
import { LearnerLessonPolls, TeacherLessonPolls } from '@/components/polls/PollViews';

export const pollTab: LessonTab = {
  id: 'tham-do',
  label: 'Thăm dò',
  render: ({ course, lesson, learner }) => learner
    ? <LearnerLessonPolls key={lesson.id} lessonId={lesson.id} />
    // Buổi đang hiện cho học viên (isLive) của khóa đã xuất bản thì mới mở được thăm dò.
    : <TeacherLessonPolls key={lesson.id} courseId={course.id} lessonId={lesson.id} canOpen={course.status === 'da-xuat-ban' && !!lesson.isLive} />,
};
