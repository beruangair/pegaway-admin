import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CMS_ROLES, useAuth } from './lib/auth';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Platform from './pages/Platform';
import Invoice from './pages/Invoice';
import Dashboard from './pages/Dashboard';
import Attendance from './pages/Attendance';
import AttendanceDetail from './pages/AttendanceDetail';
import Approvals from './pages/Approvals';
import Monthly from './pages/Monthly';
import ClientVisits from './pages/ClientVisits';
import Leave from './pages/Leave';
import Reimbursements from './pages/Reimbursements';
import Employees from './pages/Employees';
import EmployeeDetail from './pages/EmployeeDetail';
import Locations from './pages/Locations';
import Schedule from './pages/Schedule';
import Holidays from './pages/Holidays';
import Announcements from './pages/Announcements';
import Security from './pages/Security';
import Settings from './pages/Settings';
import { Privacy, Terms } from './pages/Legal';

export default function App() {
  const { loading, session, role } = useAuth();
  const path = useLocation().pathname;
  if (path === '/privacy' || path === '/terms') {
    return (
      <Routes>
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
      </Routes>
    );
  }
  if (loading) return <Loading />;
  const isAdmin = !!session && !!role && CMS_ROLES.includes(role);
  if (!isAdmin) {
    return (
      <Routes>
        <Route path="/signup" element={<Signup />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route path="/invoice/:id" element={<Invoice />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="attendance/:sessionId" element={<AttendanceDetail />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="monthly" element={<Monthly />} />
        <Route path="visits" element={<ClientVisits />} />
        <Route path="leave" element={<Leave />} />
        <Route path="reimbursements" element={<Reimbursements />} />
        <Route path="employees" element={<Employees />} />
        <Route path="employees/:id" element={<EmployeeDetail />} />
        <Route path="locations" element={<Locations />} />
        <Route path="schedule" element={<Schedule />} />
        <Route path="holidays" element={<Holidays />} />
        <Route path="announcements" element={<Announcements />} />
        <Route path="security" element={<Security />} />
        <Route path="settings" element={<Settings />} />
        <Route path="platform" element={<Platform />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
