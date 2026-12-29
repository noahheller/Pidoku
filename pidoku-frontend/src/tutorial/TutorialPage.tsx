import { useNavigate } from 'react-router';
import { Tutorial } from './Tutorial';

/** `/tutorial`: how to play, from the home screen, and back there when it's done. */
export function TutorialPage() {
  const navigate = useNavigate();
  const exit = () => void navigate('/');
  return <Tutorial onDone={exit} onBack={exit} doneLabel="Play today's puzzles" />;
}
