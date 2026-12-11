import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './routes/ProtectedRoute';
import AdminLayout from './layouts/AdminLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import StudentProfile from './pages/StudentProfile';
import ImportStudents from './pages/ImportStudents';
import Colleges from './pages/Colleges';
import InternshipDays from './pages/InternshipDays';
import DayDetail from './pages/DayDetail';
import Users from './pages/Users';
import Account from './pages/Account';
import Reports from './pages/Reports';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="students" element={<Students />} />
          <Route path="students/:id" element={<StudentProfile />} />
          <Route path="colleges" element={<Colleges />} />
          <Route path="days" element={<InternshipDays />} />
          <Route path="days/:id" element={<DayDetail />} />
          <Route path="account" element={<Account />} />
          <Route path="reports" element={<Reports />} />
          <Route element={<ProtectedRoute adminOnly />}>
            <Route path="import" element={<ImportStudents />} />
            <Route path="users" element={<Users />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
