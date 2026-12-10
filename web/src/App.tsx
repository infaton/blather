import { Route, Routes } from 'react-router-dom';
import CodeMode from './pages/CodeMode';
import Status from './pages/Status';
import Workplace from './Workplace';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Workplace />} />
      <Route path="/status" element={<Status />} />
      <Route path="/engineer" element={<CodeMode />} />
    </Routes>
  );
}
