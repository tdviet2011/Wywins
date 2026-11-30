/**
 * Bảng định tuyến: mỗi đường dẫn (URL) ứng với một trang.
 * Các trang trong AppShell yêu cầu đăng nhập; các trang soạn khóa học bọc thêm TeacherOnly (chỉ giảng viên).
 */
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useApp } from '@/services/store/AppStore';
import { AppShell } from '@/layout/AppShell';
import Login from '@/pages/Login';
import Home from '@/pages/Home';
import Terms from '@/pages/Terms';
import Profile from '@/pages/Profile';
import CourseNew from '@/pages/CourseNew';
import CourseList from '@/pages/CourseList';
import CourseHub from '@/pages/CourseHub';
import Documents from '@/pages/Documents';
import Videos from '@/pages/Videos';
import Publish from '@/pages/Publish';
import CourseAccess from '@/pages/CourseAccess';
import MyClasses from '@/pages/MyClasses';
import CourseUpload from '@/pages/CourseUpload';
import Review1 from '@/pages/Review1';
import LessonEditor from '@/pages/LessonEditor';
import QualityCheck from '@/pages/QualityCheck';
import Review2 from '@/pages/Review2';
import Recording from '@/pages/Recording';
import Player from '@/pages/Player';
import QuestionInbox from '@/pages/QuestionInbox';
import Notifications from '@/pages/Notifications';
import StudyTogether from '@/pages/StudyTogether';
import Polls from '@/pages/Polls';
import StudySummaries from '@/pages/StudySummaries';
import ContentReview from '@/pages/ContentReview';
import Reminders from '@/pages/Reminders';
import Calendar from '@/pages/Calendar';
import Messages from '@/pages/Messages';

/** Các trang soạn khóa học, kho tài liệu, bản thu chỉ dành cho giảng viên. Học viên gõ thẳng địa chỉ thì quay về Trang chủ. */
function TeacherOnly() {
  const { user } = useApp();
  return user?.role === 'giang-vien' ? <Outlet /> : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/dang-nhap" element={<Login />} />
      <Route path="/dang-ky" element={<Navigate to="/dang-nhap" replace />} /> {/* bỏ trang Đăng ký: người mới vào bằng Google (2026-11-28) */}
      <Route path="/dieu-khoan" element={<Terms />} />
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="ho-so" element={<Profile />} />
        <Route element={<TeacherOnly />}>
          <Route path="khoa-hoc" element={<CourseList />} />
          <Route path="khoa-hoc/moi" element={<CourseNew />} />
          <Route path="khoa-hoc/:id" element={<CourseHub />} />
          <Route path="khoa-hoc/:id/xuat-ban" element={<Publish />} />
          <Route path="khoa-hoc/:id/quyen-truy-cap" element={<CourseAccess />} /> {/* quyền xem từng khóa: công khai / theo lớp, thêm riêng, chặn */}
          <Route path="lop-hoc" element={<MyClasses />} /> {/* Lớp của tôi: gán học viên (Gmail) vào mã lớp */}
          <Route path="tai-lieu" element={<Documents />} />
          <Route path="video" element={<Videos />} />
          <Route path="khoa-hoc/:id/tai-lieu" element={<CourseUpload />} />
          <Route path="khoa-hoc/:id/duyet-1" element={<Review1 />} />
          <Route path="khoa-hoc/:id/soan-thao" element={<LessonEditor />} />
          <Route path="khoa-hoc/:id/kiem-tra" element={<QualityCheck />} />
          <Route path="khoa-hoc/:id/duyet-2" element={<Review2 />} />
          <Route path="khoa-hoc/:id/thu-am" element={<Recording />} />
          <Route path="tham-do" element={<Polls />} /> {/* Thăm dò nhanh: tổng hợp mọi thăm dò của giảng viên */}
          <Route path="khoa-hoc/:id/ra-soat" element={<ContentReview />} />
          <Route path="lich-gui-mail" element={<Reminders />} /> {/* Đặt lịch + gửi email cho học viên */}
        </Route>
        <Route path="hoc/:courseId/:lessonId" element={<Player />} />
        <Route path="hop-cau-hoi" element={<QuestionInbox />} />
        <Route path="thong-bao" element={<Notifications />} />
        <Route path="tin-nhan" element={<Messages />} /> {/* Nhắn tin trực tiếp */}
        <Route path="lich" element={<Calendar />} /> {/* Lịch tổng quát: giảng viên và học viên */}
        <Route path="hoc-chung" element={<StudyTogether />} />
        <Route path="hoc-chung/tong-ket" element={<StudySummaries />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
