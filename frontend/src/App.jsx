import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { SystemProvider } from "./context/SystemContext";
import { ThemeProvider } from "./context/ThemeContext";
import AiSettings from "./pages/AiSettings";
import AiTutor from "./pages/AiTutor";
import Dashboard from "./pages/Dashboard";
import Documents from "./pages/Documents";
import Flashcards from "./pages/Flashcards";
import NotesGenerator from "./pages/NotesGenerator";
import QuizCenter from "./pages/QuizCenter";
import StudyAnalytics from "./pages/StudyAnalytics";
import Summarizer from "./pages/Summarizer";

export default function App() {
  return (
    <ThemeProvider>
      <SystemProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/tutor" element={<AiTutor />} />
              <Route path="/settings" element={<AiSettings />} />
              <Route path="/documents" element={<Documents />} />
              <Route path="/notes" element={<NotesGenerator />} />
              <Route path="/summarizer" element={<Summarizer />} />
              <Route path="/quizzes" element={<QuizCenter />} />
              <Route path="/flashcards" element={<Flashcards />} />
              <Route path="/analytics" element={<StudyAnalytics />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </SystemProvider>
    </ThemeProvider>
  );
}
