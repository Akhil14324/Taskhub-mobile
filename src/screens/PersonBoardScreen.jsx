import { BoardView } from './BoardScreen';
import PersonTaskList from '../components/monitor/PersonTaskList';

/**
 * The Team monitor's view of one person. It opens as a simple list of their tasks (`PersonTaskList`); "Open full board"
 * there opens this route again with `full`, which draws everything on their list as a board (table, kanban, calendar,
 * gantt, with the board's own search, filters, sort, hide and group by). Both are read-only; a task opens the manager's
 * window, where the manager comments and changes dates, reminder or priority (the person is told).
 * Route `PersonBoard`, params { personId, name, full }.
 */
export default function PersonBoardScreen({ route, navigation }) {
  const personId = Number(route?.params?.personId) || null;
  if (!personId) return null;
  const name = route.params.name || 'Person';
  if (!route.params.full) {
    return <PersonTaskList key={personId} personId={personId} name={name} onOpenBoard={() => navigation.push('PersonBoard', { personId, name, full: 1 })} />;
  }
  return <BoardView key={personId} boardId={`monitor-${personId}`} monitor={{ personId, name }} isTab={false} />;
}
